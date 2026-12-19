import type { Volume } from "../physics/model.ts";
import type { Tissue } from "../physics/solver.ts";
import { clamp, smooth } from "../physics/motion.ts";

export const sites = 10;

const zones = [
  [10, -73, 28, 16, 14, 13],
  [45, -34, 9, 21, 24, 23],
  [8, -37, 37, 14, 16, 17],
  [33, 1, 14, 21, 22, 21],
  [34, -98, 12, 26, 20, 24],
];

export function lesion(region: number) {
  const side = region % 2 ? 1 : -1;
  return [
    [12.1 + side * 1.93, -76.8, 9, 6.4],
    [48, -29, 14, 15],
    [10.7 + side * 0.82, -46, 4, 2],
    [41.8 - side * 1.4, 8.45, 12, 5.7],
  ][region >> 1];
}
const bounds = Array.from({ length: 8 }, (_, i) => lesion(i));
export function pressureMap(tissue: Tissue, v: Volume) {
  const compression = new Float32Array(v.surface);

  const samples = new Float32Array((tissue.path.release + 13) * v.surface);
  const pressure = new Float64Array(v.surface);
  const shear = new Float64Array(v.surface);
  const peak = new Float32Array(v.surface);
  const first = new Uint8Array(v.surface).fill(255);
  const last = new Uint8Array(v.surface);
  const pinch = new Float32Array(2);
  tissue.onDentalContact = (i, t, depth) => {
    if (t < 0) return;
    const x = v.points[5 * i],
      y = v.points[5 * i + 1],
      z = v.points[5 * i + 2];
    if (z < 14 || Math.abs(y + 71) > 13) return;
    const k = x < 0 ? 0 : 1;
    pinch[k] = Math.max(pinch[k], depth);
  };
  tissue.onContact = (i, t, weight, load, slide) => {
    samples[t * v.surface + i] = load;
    compression[i] += load;
    pressure[i] += weight;
    shear[i] += weight * slide;
    peak[i] = Math.max(peak[i], load);
    if (load > 0.2) {
      first[i] = Math.min(t, first[i]);
      last[i] = t;
    }
  };
  return () => {
    const w = new Float32Array(sites);
    const moment = new Float64Array(24);
    const localMax = new Float32Array(sites),
      rubbing = new Float32Array(sites);
    let area = 0,
      drag = 0,
      x = 0,
      y = 0,
      z = 0;
    const p = v.points;
    for (let i = 0; i < v.surface; i++) {
      if (pressure[i] <= 0) continue;
      const u = p[i * 5],
        t = p[i * 5 + 1],
        s = p[i * 5 + 2];
      const weight = pressure[i];
      area += weight;
      drag += shear[i];
      x += u * weight;
      y += t * weight;
      z += s * weight;
      for (let region = 0; region < sites; region++) {
        const [a, b, c, dx, dy, dz] = zones[region >> 1];
        const dist = ((Math.abs(u) - a) / dx) ** 2 + ((t - b) / dy) ** 2 + ((s - c) / dz) ** 2;
        const sign = region % 2 ? 1 : -1;
        const side = smooth(-12, 12, u * sign);
        const share = Math.exp(-dist * 0.66) * (0.1 + 0.9 * side);
        w[region] += weight * share;
        localMax[region] = Math.max(localMax[region], peak[i] * share);
        rubbing[region] += shear[i] * share;
        if (region < 8 && u * sign > 0 && s > -20) {
          const [bx, by, rx, ry] = bounds[region];
          const m =
            weight *
            share *
            peak[i] *
            Math.exp(-(((Math.abs(u) - bx) / rx) ** 2 + ((t - by) / ry) ** 2));
          moment[3 * region] += m;
          moment[3 * region + 1] += m * (Math.abs(u) - bx);
          moment[3 * region + 2] += m * (t - by);
        }
      }
    }
    const denom = Math.max(area, 1);
    const maximum = Math.max(1, ...w);
    const { power, follow } = tissue.path;
    const duration = tissue.contact().release;

    const force = Math.max(...peak);
    const value =
      (0.06 + 0.94 * power ** 1.23) *
      (0.47 + 0.62 * follow + 0.15 * clamp(drag / denom)) *
      (0.37 + 0.63 * smooth(5, 43, duration)) *
      (0.62 + 0.4 * smooth(3.8, 13.4, force));
    for (let i = 0; i < sites; i++) {
      rubbing[i] /= Math.max(1, w[i]);
      w[i] = value * (w[i] / maximum) ** 1.16;
    }

    const shift = new Float32Array(16);

    for (let i = 0; i < 8; i++) {
      if (i >> 1 === 2) continue;
      const sum = moment[3 * i];
      if (sum < 0.01) continue;
      const [, , rx, ry] = bounds[i];
      const dx = moment[3 * i + 1] / sum,
        dy = moment[3 * i + 2] / sum;
      shift[2 * i] = 0.63 * rx * Math.tanh((1.72 * dx) / rx);
      shift[2 * i + 1] = (i < 2 ? 1.32 : 0.48 * ry) * Math.tanh((1.56 * dy) / ry);
    }
    const opening = new Float32Array(sites);
    for (let i = 0; i < 8; i++) {
      const focal = smooth(4.5, 12.4, localMax[i]);
      const scrape = smooth(0.087, 0.276, rubbing[i]);
      const pinchAtTeeth = i < 2 ? 0.55 * smooth(0.31, 2.1, pinch[i]) : 0;
      const shield = i < 2 && tissue.guarded ? 0.46 : 1;
      const doseScale = 0.57 + 0.5 * smooth(0.09, 0.87, w[i]);
      opening[i] = w[i] * doseScale * shield * (0.21 + 0.46 * focal + 0.44 * scrape + pinchAtTeeth);
    }

    const imprint = new Float32Array(v.surface);
    const longest = Math.max(78, ...compression);
    for (let i = 0; i < v.surface; i++) {
      if (first[i] === 255) continue;
      const scrape = clamp(shear[i] / Math.max(0.01, pressure[i]));
      const local =
        0.69 * Math.sqrt(compression[i] / longest) + (0.56 * peak[i]) / Math.max(5, force);
      imprint[i] = value * local * (0.84 + 0.48 * scrape);
    }
    return {
      dose: w,
      opening,
      shift,
      pinch,
      localMax,
      rubbing,
      center: [x / denom, y / denom, z / denom],
      samples,
      maxLoad: force,
      peak,
      first,
      last,
      value,
      imprint,
    };
  };
}
export type Patch = ReturnType<ReturnType<typeof pressureMap>>;

export function contactField(
  out: Float32Array,
  v: Volume,
  patch: Patch,
  ms: number,
  release: number,
) {
  out.fill(0);
  if (ms <= 0 || ms >= release || patch.maxLoad <= 0) return;
  const t = Math.floor(ms);
  const a = t * v.surface,
    b = a + v.surface;
  const { active, bind, weights } = v;
  const { samples, maxLoad } = patch;
  const u = ms - t;
  for (let i = 0; i < active.length; i++) {
    let load = 0;
    for (let j = i * 8; j < i * 8 + 8; j++) {
      const k = bind[j];
      if (k >= v.surface) continue;
      const first = samples[a + k],
        last = t + 1 < release ? samples[b + k] : 0;
      load += weights[j] * (first + u * (last - first));
    }
    out[active[i]] = load / maxLoad;
  }
}

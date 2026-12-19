import type { Piece } from "./anatomy-data.ts";
import { smooth } from "../physics/motion.ts";

const steps = 32;
const sphereX = Float32Array.from({ length: 16 * steps + 1 }, (_, i) => {
  let low = 0,
    high = 16;
  for (let j = 0; j < 16; j++) {
    const x = (low + high) * 0.5;
    if (x * (1 + 0.225 * smooth(3.6, 12, x)) < i / steps) low = x;
    else high = x;
  }
  return 0.5 * (low + high);
});
function sphericalX(u: number) {
  const address = Math.abs(u) * steps;
  const i = Math.floor(address);
  const a = sphereX[i] + (sphereX[i + 1] - sphereX[i]) * (address - i);
  return Math.sign(u) * a;
}

export function globeDistance(x: number, y: number, z: number) {
  const u = Math.abs(x) - 32.289;
  if (Math.abs(y) > 15 || Math.abs(u) >= 16) return Infinity;
  const a = sphericalX(u);
  return Math.sqrt(a * a + y * y + (z + 0.078 * a * smooth(3.6, 12, Math.abs(a))) ** 2) - 11.96;
}

function support(out: Float32Array, k: number, pad: number) {
  const x = out[k],
    y = out[k + 1],
    u = Math.abs(x) - 32.289;
  if (Math.abs(y) > 14 || Math.abs(u) >= 16) return;
  const a = sphericalX(u),
    z = out[k + 2] + 0.078 * a * smooth(3.6, 12, Math.abs(a));
  const d = Math.sqrt(a * a + y * y + z * z);
  if (d >= 11.96 + pad || d < 0.02) return;
  const ratio = (11.96 + pad) / d;
  const b = a * ratio,
    side = smooth(3.6, 12, Math.abs(b));
  out[k] = Math.sign(x) * (32.289 + b * (1 + 0.225 * side));
  out[k + 1] = y * ratio;
  out[k + 2] = z * ratio - 0.078 * b * side;
}

type Rim = { start: number; end: number };

export function orbitalBindings(parts: Piece[], rest: Float32Array) {
  if (!parts.some((p) => p.id === 46785 || p.id === 46786)) return;
  const regions = new Map<number, Rim>();
  let start = 0;
  for (const p of parts) {
    const end = start + 3 * p.count;
    regions.set(p.id, { start, end });
    start = end;
  }
  const lids: Rim[] = [],
    orbits: Rim[] = [];
  const neighbour = new Int32Array(rest.length / 3),
    seam = new Float32Array(neighbour.length);
  for (const id of [46785, 46786]) {
    const lid = regions.get(id),
      orbit = regions.get(id - 3);
    if (!lid) continue;
    lids.push(lid);
    if (!orbit) continue;
    orbits.push(orbit);
    for (let k = lid.start; k < lid.end; k += 3) {
      let best = 3.66 ** 2;
      for (let j = orbit.start; j < orbit.end; j += 3) {
        const dx = rest[k] - rest[j];
        if (Math.abs(dx) > 3.66) continue;
        const distance =
          dx * dx + (rest[k + 1] - rest[j + 1]) ** 2 + (rest[k + 2] - rest[j + 2]) ** 2;
        if (distance < best) {
          neighbour[k / 3] = j;
          best = distance;
        }
      }
      seam[k / 3] = smooth(3.66, 0.78, Math.sqrt(best));
    }
  }
  return (out: Float32Array, left: number, right: number) => {
    for (const { start, end } of orbits) for (let k = start; k < end; k += 3) support(out, k, 0.27);
    for (const { start, end } of lids)
      for (let k = start; k < end; k += 3) {
        const x = rest[k],
          y = rest[k + 1],
          z = rest[k + 2];
        const close = x < 0 ? left : right;
        const u = Math.abs(x) - 32.289;
        const width = smooth(16.8, 11.3, Math.abs(u));
        const fold = -2.74 + 0.009 * u * u;
        const top = y > -1.48;
        const opening = top ? 6.71 - 0.024 * u * u : -7.09 + 0.022 * u * u;
        const edge = smooth(6.45, 1.15, Math.abs(y - opening)) * width;
        const projected =
          fold + (top ? 1 : -1) * Math.max(-0.29, (y - opening) * (top ? 1 : -1) * 0.75 - 0.34);
        out[k + 1] += edge * close * close * (projected - out[k + 1]);
        const j = neighbour[k / 3],
          w = seam[k / 3];
        if (w > 0)
          for (let axis = 0; axis < 3; axis++) {
            const q = k + axis;
            const tied = rest[q] + out[j + axis] - rest[j + axis];
            out[q] += w * (tied - out[q]);
          }
        support(out, k, 0.22 + 0.063 * Math.max(0, z - 4));
      }
  };
}

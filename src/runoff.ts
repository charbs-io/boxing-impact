import { DataTexture, LinearFilter, RedFormat, Vector3 } from "three";
import { clamp, smooth, start, end } from "../physics/motion.ts";
import type { Path } from "./drops.ts";
import { Surface, randomStream } from "./surface.ts";

export const runoffStride = 3;
const vec = () => new Vector3();
const { sin, cos, max, min } = Math;
export type Flow = ReturnType<typeof streams>[number];
export function streams(surface: Surface) {
  const rnd = randomStream(68913);
  const xs = [-57, -50, -41, -34, -31, -23, -13, -4, 1, 12, 19, 26, 36, 44, 51, 55, 58];
  return xs.map((origin, k) => {
    const side = Math.sign(origin);
    const top = 54 + 6 * rnd();
    const length = Math.abs(origin) > 46 ? top + 28 : top - 12 - 6 * rnd();
    const seed = rnd() * 6.28;
    const rate = 0.0027 + 0.0093 * rnd() ** 1.3;

    const radius = 0.413 + 0.667 * rnd() ** 1.41 + ([2, 5, 10, 13].includes(k) ? 0.232 : 0);
    const turn = 1.33 * (rnd() - 0.5);
    const route = (d: number) => {
      const x =
        origin +
        0.57 * sin(d * 0.294 + seed) +
        0.192 * cos(d * 0.83 - seed) +
        0.079 * sin(1.48 * d + 2 * seed) +
        turn * 2.7 * sin(d * 0.119) +
        side * smooth(26, 50, d) * (Math.abs(origin) > 48 ? 2.38 : 1.17);
      return { x, y: top - d };
    };
    const small = Array.from({ length: 8 }, (_, i) => ({
      at: 3.8 + (length * (i + 0.34 * rnd())) / 8.4,
      r: 0.151 + 0.309 * rnd(),
    }));
    const phase = (0.043 + 0.73 * rnd()) * length;
    const startPoint = route(phase);
    const data = new Float32Array(end - start + 1);
    const speed = new Float32Array(end - start + 1);
    const reached = new Float32Array(end - start + 1);
    const probe = surface.front(startPoint.x, startPoint.y)!;
    const p = surface.sample(probe, vec(), surface.rest);
    const prev = vec(),
      now = vec(),
      next = vec(),
      down = vec();
    function downhill(position: number) {
      const ridge = 0.57 + 0.25 * cos(position * 0.69 + seed) + 0.15 * sin(1.49 * position + seed);
      return rate * (0.11 + 1.54 * smooth(0.08, 0.77, ridge));
    }

    const stop = phase + (length - phase) * (0.26 + 0.37 * (0.5 + 0.5 * sin(seed + 1.3)));
    function settle(ms: number) {
      let d = data[0],
        v = speed[0];
      if (d >= stop) return;
      while (ms > 0) {
        const dt = min(ms, 4);
        const mobile = smooth(0.47, 0.96, radius) * (0.54 + 0.46 * cos(seed + 0.32 * d));
        const approach = smooth(0, 3.4, stop - d);
        const target = downhill(d) * (0.074 + 1.13 * mobile) * approach;
        v += (target - v) * (1 - Math.exp(-0.082 * dt));
        d = min(stop, d + max(0, v) * dt);
        ms -= dt;
      }
      data[0] = d;
      reached[0] = max(d, reached[0]);
      speed[0] = v;
    }
    function prepare(path: Path, prior?: Float32Array) {
      let position = prior?.[runoffStride * k] ?? phase,
        v = prior?.[runoffStride * k + 1] ?? rate;
      let furthest = prior?.[runoffStride * k + 2] ?? phase;
      const local = route(position);
      const anchor = surface.front(local.x, local.y);
      if (anchor) surface.sample(anchor, p, surface.rest);
      for (let frame = 0; frame < data.length; frame++) {
        data[frame] = position;

        furthest = max(furthest, position);
        reached[frame] = furthest;
        speed[frame] = v;
        if (frame === data.length - 1) break;

        const pose = path.forward[frame];
        prev.copy(p).applyMatrix4(path.forward[max(0, frame - 1)]);
        now.copy(p).applyMatrix4(pose);
        next.copy(p).applyMatrix4(path.forward[frame + 1]);
        down.set(turn * 0.12, -1, 0.12).transformDirection(pose);
        const slip = prev.add(next).addScaledVector(now, -2).dot(down);
        const gravity = downhill(position) * max(0.18, -down.y);
        v +=
          0.082 * (gravity - v) - Math.max(-0.15, Math.min(0.15, slip)) * (0.046 + 0.068 * radius);
        v = max(-0.009, min(0.068, v));
        position = Math.max(0.1, Math.min(length, position + v));
        if (position === length) v = 0;
      }
    }
    function sample(values: Float32Array, t: number) {
      const raw = clamp((t - start) / (end - start)) * (end - start),
        j = Math.floor(raw);
      return values[j] + (values[min(values.length - 1, j + 1)] - values[j]) * (raw - j);
    }
    const along = (t: number) => sample(data, t);
    const extent = (t: number) => sample(reached, t);

    const merge = (at: number, d: number) => smooth(at - 1.96 * radius, at - 0.25 * radius, d);
    function size(t: number) {
      const d = extent(t);
      let volume = radius ** 3;
      for (const a of small) volume += a.r ** 3 * merge(a.at, d);
      return Math.cbrt(volume);
    }
    function locate(d: number, out: Vector3, n: Vector3) {
      const { x, y } = route(d);
      const anchor = surface.front(x, y) ?? probe;
      surface.sample(anchor, out);
      surface.normal(anchor, n);
      return out;
    }
    function carry(out: Float32Array, t: number, free: number) {
      const at = Math.min(free, t);
      out[runoffStride * k] = along(at);
      out[runoffStride * k + 1] = free < t ? 0 : sample(speed, at);
      out[runoffStride * k + 2] = extent(at);
    }
    return {
      k,
      length,
      small,
      rate,
      radius,
      phase,
      startPoint,
      prepare,
      settle,
      route,
      along,
      extent,
      size,
      merge,
      locate,
      carry,
    };
  });
}

export function streamFilm() {
  const width = 512,
    height = 384;
  const data = new Uint8Array(width * height);
  const map = new DataTexture(data, width, height, RedFormat);
  map.magFilter = map.minFilter = LinearFilter;

  const falloff = Float32Array.from({ length: 4097 }, (_, i) => 255 * (1 - i / 4096) ** 1.21);
  const stamp = (x: number, y: number, r: number, amount: number) => {
    const u = (x + 80) * 3.2 - 0.5,
      v = (y + 40) * 3.2 - 0.5;
    const a = Math.floor(u),
      b = Math.floor(v);
    const rad = r * 3.2;
    const half = Math.ceil(rad);
    const k = 4096 / (rad * rad);
    const left = Math.max(0, a - half),
      right = Math.min(width - 1, a + half);
    const last = Math.min(height - 1, b + half);
    for (let j = Math.max(0, b - half); j <= last; j++) {
      const dy2 = k * (j - v) * (j - v);
      for (let i = left; i <= right; i++) {
        const f = dy2 + k * (i - u) * (i - u);
        if (f >= 4096) continue;
        const ix = i + j * width;
        const value = amount * falloff[Math.round(f)];
        if (value > data[ix]) data[ix] = Math.round(value);
      }
    }
  };
  function line(flow: Flow, d: number, wet: number) {
    const until = Math.min(21, d);
    for (let j = 0.12; j < until; j += 0.21) {
      const { x, y } = flow.route(d - j);
      const alpha = (1 - smooth(until * 0.18, until, j)) * (0.73 + 0.25 * sin(j * 1.76 + flow.k));
      stamp(x, y, 0.44 + 0.61 * flow.radius + 0.075 * cos(2.3 * j), alpha * wet);
    }
  }
  return {
    map,
    line,
    clear() {
      data.fill(0);
      map.needsUpdate = true;
    },
  };
}

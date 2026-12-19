import * as T from "three";

export type Anchor = { i: number; j: number; k: number; u: number; v: number };
export function randomStream(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Surface {
  rest: Float32Array;
  points: Float32Array;
  normals: Float32Array;
  triangles: T.TypedArray;
  private buckets: number[][] = Array.from({ length: 48 * 56 }, () => []);
  constructor(geo: T.BufferGeometry) {
    this.rest = geo.getAttribute("neutral").array as Float32Array;
    this.points = geo.getAttribute("position").array as Float32Array;
    this.normals = geo.getAttribute("normal").array as Float32Array;
    const p = this.rest,
      id = (this.triangles = geo.index!.array);
    for (let t = 0; t < id.length; t += 3) {
      const i = id[t] * 3,
        j = id[t + 1] * 3,
        k = id[t + 2] * 3;
      if (Math.max(p[i + 2], p[j + 2], p[k + 2]) < -52) continue;
      const a = Math.max(0, 24 + Math.floor(Math.min(p[i], p[j], p[k]) / 4));
      const b = Math.min(47, 24 + Math.floor(Math.max(p[i], p[j], p[k]) / 4));
      const c = Math.max(0, 32 + Math.floor(Math.min(p[i + 1], p[j + 1], p[k + 1]) / 4));
      const d = Math.min(55, 32 + Math.floor(Math.max(p[i + 1], p[j + 1], p[k + 1]) / 4));
      for (let x = a; x <= b; x++) for (let y = c; y <= d; y++) this.buckets[x + y * 48].push(t);
    }
  }
  front(x: number, y: number): Anchor | undefined {
    const p = this.rest,
      ids = this.triangles;
    const bin = this.buckets[24 + Math.floor(x / 4) + (32 + Math.floor(y / 4)) * 48];
    let result: Anchor | undefined,
      best = -52;
    if (bin)
      for (const t of bin) {
        const i = 3 * ids[t],
          j = 3 * ids[t + 1],
          k = 3 * ids[t + 2];
        const ax = x - p[i],
          ay = y - p[i + 1];
        const bx = p[j] - p[i],
          by = p[j + 1] - p[i + 1],
          cx = p[k] - p[i],
          cy = p[k + 1] - p[i + 1];
        const det = bx * cy - by * cx;
        if (det <= 1e-6) continue;
        const u = (ax * cy - ay * cx) / det,
          v = (ay * bx - ax * by) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = p[i + 2] + u * (p[j + 2] - p[i + 2]) + v * (p[k + 2] - p[i + 2]);
        if (z > best) {
          best = z;
          result = { i, j, k, u, v };
        }
      }
    return result;
  }
  sample({ i, j, k, u, v }: Anchor, out: T.Vector3, src = this.points) {
    const w = 1 - u - v;
    return out.set(
      src[i] * w + src[j] * u + src[k] * v,
      src[i + 1] * w + src[j + 1] * u + src[k + 1] * v,
      src[i + 2] * w + src[j + 2] * u + src[k + 2] * v,
    );
  }
  normal(a: Anchor, out: T.Vector3) {
    return this.sample(a, out, this.normals).normalize();
  }
}

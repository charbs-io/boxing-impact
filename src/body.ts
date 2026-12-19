import * as T from "three";
import { Binary } from "../physics/model.ts";
import { smooth } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";

export function shoulders(array: ArrayBuffer) {
  const b = new Binary(array);
  const [offset, count, torso, pins, triangles, total] = b.uint(6);
  const steps = (count - torso) / pins + 1;
  const p = b.f(3 * count),
    rim = b.u(pins),
    extra = b.u(triangles * 3);
  const keep = new Uint8Array(array, array.byteLength - total);
  const seam = new Float32Array(rim.length * 3);
  const lift = new Float32Array(count);
  const side = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = p[3 * i],
      y = p[3 * i + 1],
      z = p[3 * i + 2];

    lift[i] =
      smooth(33, 116, Math.abs(x)) *
      smooth(-338, -184, y) *
      smooth(-126, -160, y + 0.205 * (z + 77));
    side[i] = smooth(-58, 58, x);
  }
  function join(geo: T.BufferGeometry) {
    const index = geo.index!.array;
    const combined = [];
    if (geo.getAttribute("neutral").count !== offset + count || total * 3 !== index.length)
      throw Error("Shoulders require matching head topology");
    for (let i = 0; i < total; i++)
      if (keep[i]) combined.push(index[i * 3], index[i * 3 + 1], index[i * 3 + 2]);
    for (const value of extra) combined.push(value);
    geo.setIndex(combined);
    const q = geo.getAttribute("neutral").array;
    q.set(p, offset * 3);
    for (let i = 0; i < pins; i++) seam.set(q.slice(rim[i] * 3, rim[i] * 3 + 3), i * 3);
    geo.getAttribute("tone").array.fill(1, offset);
    geo.getAttribute("occlusion").array.fill(1, offset);
    geo.getAttribute("uv")?.array.fill(0.5, offset * 2);
  }
  function pose(dst: Float32Array, f: Snapshot) {
    for (let i = 0, k = 0, j = offset * 3; i < count; i++, k += 3, j += 3) {
      const x = p[k],
        y = p[k + 1],
        z = p[k + 2];
      const shrug = f.tension * lift[i] * (0.32 + 0.68 * (0.5 + (side[i] - 0.5) * f.effortSide));
      dst[j] = x;
      dst[j + 1] = y + shrug * 8.45;
      dst[j + 2] = z + shrug * 2.5;
      if (i >= torso) {
        const pin = (i - torso) % pins,
          from = rim[pin] * 3;

        const mix = smooth(steps, 0, 1 + Math.floor((i - torso) / pins));
        for (let d = 0; d < 3; d++) dst[j + d] += mix * (dst[from + d] - seam[3 * pin + d]);
      }
    }
  }
  return { count, join, pose };
}

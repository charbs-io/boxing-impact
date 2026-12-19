import type { Piece } from "./anatomy-data.ts";
import { smooth } from "../physics/motion.ts";

export type Grid = { left: number; bottom: number; scale: number; width: number; rows: number };
type Bed = Grid & { samples: Uint16Array };

function rimHeight(v: Uint16Array, n: number, stride: number) {
  return Math.max(v[n - stride], v[n], v[n + stride]);
}
export function clearance(bed: Bed, x: number, y: number, z: number, orbital = false) {
  const u = (92 * Math.atan2(x, z + 78) - bed.left) * bed.scale;
  const h = (y - bed.bottom) * bed.scale;
  if (u < 0 || u >= bed.width - 1 || h < 0 || h >= bed.rows - 1) return Infinity;
  const i = Math.floor(u),
    j = Math.floor(h),
    k = j * bed.width + i;
  const f = u - i,
    g = h - j,
    v = bed.samples,
    b = k + bed.width;
  const low = v[k] + (v[k + 1] - v[k]) * f;
  const high = v[b] + (v[b + 1] - v[b]) * f;
  let wall = low + (high - low) * g;
  if (orbital && Math.abs(x) > 37 && Math.abs(x) < 59 && Math.abs(y) < 19) {
    const n = k + (x > 0 ? 3 : -3);
    const stride = bed.width;
    const bottom = rimHeight(v, n, stride) * (1 - f) + rimHeight(v, n + 1, stride) * f;
    const top =
      rimHeight(v, n + stride, stride) * (1 - f) + rimHeight(v, n + 1 + stride, stride) * f;
    const rim = bottom + (top - bottom) * g;
    wall +=
      Math.max(0, rim - wall) *
      smooth(37, 44, Math.abs(x)) *
      smooth(59, 54, Math.abs(x)) *
      smooth(19, 13, Math.abs(y));
  }
  return Math.sqrt(x * x + (z + 78) ** 2) - wall / 128;
}

function superficial(p: Piece) {
  return (
    p.kind === "fat" ||
    p.kind === "deepFat" ||
    (p.id >= 46759 && p.id <= 46824) ||
    p.id === 46841 ||
    p.id === 46835 ||
    p.id === 46836 ||
    (p.id >= 55606 && p.id <= 55611)
  );
}
export function cortexBindings(parts: Piece[], rest: Float32Array) {
  if (!parts.some(superficial)) return;
  const indices: number[] = [],
    spaces: number[] = [],
    rims: number[] = [];
  const bed = parts[0].bed;
  let k = 0;
  for (const part of parts) {
    const end = k + 3 * part.count;
    if (superficial(part)) {
      const orbital = part.id === 46782 || part.id === 46783;
      const mobile = orbital || part.kind === "deepFat" || part.kind === "fat";
      for (; k < end; k += 3) {
        const y = rest[k + 1];
        if (y < -56 || y > 82) continue;
        const gap = clearance(bed, rest[k], y, rest[k + 2]);

        if (gap < -3.8 || (gap > 15 && !mobile)) continue;
        indices.push(k);

        const zygomatic = part.id >= 46812 && part.id <= 46815;
        rims.push(+orbital);
        const allowance = orbital || zygomatic ? 0.75 : 0.29;
        spaces.push(allowance + 0.23 * Math.min(Math.max(gap, 0), 6));
      }
    }
    k = end;
  }
  if (!indices.length) return;
  const ids = Uint32Array.from(indices),
    padding = Float32Array.from(spaces),
    rim = Uint8Array.from(rims);
  return (p: Float32Array) => {
    for (let i = 0; i < ids.length; i++) {
      const k = ids[i],
        x = p[k],
        y = p[k + 1],
        z = p[k + 2];
      const gap = clearance(bed, x, y, z, !!rim[i]);
      const d = padding[i] - gap;
      if (d <= -0.32) continue;

      const lift = d > 0.32 ? d : (d + 0.32) ** 2 / 1.28;
      const r = Math.sqrt(x * x + (z + 78) ** 2);
      const w = (Math.min(lift, 9) * smooth(-65, -56, y) * smooth(91, 82, y)) / Math.max(r, 1);
      p[k] += x * w;
      p[k + 2] += (z + 78) * w;
    }
  };
}

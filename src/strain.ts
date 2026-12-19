import { DynamicDrawUsage } from "three";
import type { Face } from "../physics/model.ts";
import type { envelope } from "../physics/surface.ts";

export function skinStrain(face: Face, sculpt: ReturnType<typeof envelope>) {
  const field = new Float32Array(face.count * 2);
  const result = sculpt.attr(field, 2).setUsage(DynamicDrawUsage);
  sculpt.geo.setAttribute("strain", result);
  const bounds = new Float32Array(field.length);
  const pairs: number[] = [],
    factors: number[] = [];
  const p = sculpt.p;
  function pair(a: number, b: number, weight: number) {
    const i = 3 * a,
      j = 3 * b;
    if (p[i + 2] < -40 || p[i + 1] < -119 || p[i + 1] > 67) return;
    const dx = (p[i] - p[j]) ** 2,
      dy = (p[i + 1] - p[j + 1]) ** 2,
      dz = (p[i + 2] - p[j + 2]) ** 2;
    const size = dx + dy + dz;
    if (size < 0.032) return;

    const wx = weight * ((dx + 0.27 * dz) / size) ** 2,
      wy = weight * ((dy + 0.27 * dz) / size) ** 2;
    bounds[2 * a] += wx;
    bounds[2 * b] += wx;
    bounds[2 * a + 1] += wy;
    bounds[2 * b + 1] += wy;
    pairs.push(a, b);
    factors.push(1 / size, wx, wy);
  }
  const q = face.quads;
  for (let i = 0; i < q.length; i += 4) {
    for (let k = 0; k < 4; k++) {
      const a = q[i + k],
        b = q[i + ((k + 1) % 4)];
      if (a < b) pair(a, b, 1);
      if (k < 2) pair(a, q[i + k + 2], 0.58);
    }
  }
  const edge = Uint16Array.from(pairs),
    w = Float32Array.from(factors);
  for (let i = 0; i < bounds.length; i++) bounds[i] = 1 / Math.max(0.035, bounds[i]);
  function update() {
    field.fill(0);
    for (let k = 0, j = 0; k < edge.length; k += 2, j += 3) {
      const a = edge[k],
        b = edge[k + 1],
        m = 3 * a,
        n = 3 * b;
      const r = (p[m] - p[n]) ** 2 + (p[m + 1] - p[n + 1]) ** 2 + (p[m + 2] - p[n + 2]) ** 2;
      const change = Math.max(-0.48, Math.min(0.49, Math.sqrt(r * w[j]) - 1));
      const x = change * w[j + 1],
        y = change * w[j + 2];
      field[2 * a] += x;
      field[2 * b] += x;
      field[2 * a + 1] += y;
      field[2 * b + 1] += y;
    }
    for (let i = 0; i < field.length; i++) field[i] *= bounds[i];
    sculpt.refine(field, 2, result.array as Float32Array);
    result.needsUpdate = true;
    return field;
  }
  return { update };
}

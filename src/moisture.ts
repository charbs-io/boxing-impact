import { smooth } from "../physics/motion.ts";
import { WATER } from "./drops.ts";
import type { emitters } from "./spray.ts";

type Spray = ReturnType<typeof emitters>;

export function moisture({ seedsOnSkin, level }: Spray, lockCount: number) {
  const width = 64,
    height = 80;
  const coat = new Uint8Array(width * height);
  const ends = new Uint8Array(lockCount);
  const density = new Float32Array(coat.length);
  const total = new Float32Array(coat.length);
  const nodes: number[] = [],
    influence: number[] = [];
  const patches: { s: Spray["seedsOnSkin"][number]; first: number; last: number }[] = [];
  for (const s of seedsOnSkin) {
    if (s.fluid !== WATER) continue;
    const first = nodes.length;
    if (s.lock < 0) {
      const x = (s.local.x + 80) * 0.4 - 0.5,
        y = (s.local.y + 120) * 0.4 - 0.5;
      for (let j = Math.max(0, Math.ceil(y - 4)); j <= Math.min(height - 1, y + 4); j++) {
        for (let i = Math.max(0, Math.ceil(x - 4)); i <= Math.min(width - 1, x + 4); i++) {
          const distance = (x - i) ** 2 + (y - j) ** 2;
          if (distance > 16) continue;
          const weight = (0.081 + s.radius ** 2) * Math.exp(-distance * 0.226);
          const k = j * width + i;
          total[k] += weight;
          nodes.push(k);
          influence.push(weight);
        }
      }
    }
    patches.push({ s, first, last: nodes.length });
  }
  const index = Uint16Array.from(nodes),
    weights = Float32Array.from(influence);

  for (let i = 0; i < total.length; i++) total[i] = 255 / (0.083 + total[i]);
  function update(t: number, enabled: boolean) {
    if (!enabled) {
      ends.fill(0);
      coat.fill(0);
      return;
    }
    density.fill(0);
    ends.fill(216);
    for (const { s, first, last } of patches) {
      let coverage = level(s, t);

      if (t > s.free) {
        const loss = 1 - smooth(0, 10 + 14 * s.radius, t - s.free);
        coverage += (level(s, s.free) - coverage) * loss;
      }
      if (s.lock >= 0) ends[s.lock] = Math.round(255 * coverage);
      else for (let i = first; i < last; i++) density[index[i]] += weights[i] * coverage;
    }
    for (let i = 0; i < coat.length; i++)
      coat[i] = Math.min(255, Math.round(total[i] * density[i]));
  }
  return { coat, width, height, ends, update };
}

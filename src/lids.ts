import type { Surface } from "./surface.ts";

export const rimSamples = 37;
const first = 19,
  step = 0.75;

export function lidEdges(surface: Surface, side: number) {
  const rest = surface.rest,
    tri = surface.triangles;
  const edges: number[][] = [[], []];

  for (let f = 0; f < tri.length; f += 3)
    for (let j = 0; j < 3; j++) {
      const a = tri[f + j] * 3,
        b = tri[f + ((j + 1) % 3)] * 3;
      if (a > b) continue;
      const x = 0.5 * (rest[a] + rest[b]) * side;
      const y = 0.5 * (rest[a + 1] + rest[b + 1]);
      const z = 0.5 * (rest[a + 2] + rest[b + 2]);
      if (x < 16 || x > 49 || y < -8 || y > 6 || z < -0.5) continue;
      const dx = (x - 32.289) * 0.936;
      if (z < Math.sqrt(Math.max(0, 142.8 - dx * dx - y * y)) - 0.76) continue;
      const split = -1.34 - 0.012 * Math.max(0, 32 - x) ** 2;
      if ((rest[a + 1] - split) * (rest[b + 1] - split) < 0) continue;
      edges[Number(y >= split)].push(a, b);
    }
  const data = new Float32Array(rimSamples * 4);
  const p = surface.points;
  function update() {
    for (let i = 0; i < rimSamples; i++) {
      data[4 * i] = -20;
      data[4 * i + 1] = 20;
    }
    for (let row = 0; row < 2; row++) {
      const list = edges[row];
      for (let i = 0; i < list.length; i += 2) {
        const a = list[i],
          b = list[i + 1];
        const x0 = (side * p[a] - first) / step,
          x1 = (side * p[b] - first) / step;
        if (x0 === x1) continue;
        const left = Math.max(0, Math.ceil(Math.min(x0, x1)));
        const right = Math.min(rimSamples - 1, Math.max(x0, x1));
        for (let r = left; r <= right; r++) {
          const frac = (r - x0) / (x1 - x0);
          const k = 4 * r + row;
          const y = p[a + 1] + frac * (p[b + 1] - p[a + 1]);
          if (row ? y >= data[k] : y <= data[k]) continue;
          data[k] = y;
          data[k + 2] = p[a + 2] + frac * (p[b + 2] - p[a + 2]);
        }
      }
    }

    for (const row of [0, 1])
      for (const sign of [-1, 1]) {
        let last = 4 * ((rimSamples - 1) / 2) + row;
        for (let i = last; i >= 0 && i < data.length; i += 4 * sign) {
          if (Math.abs(data[i]) >= 19) {
            data[i] = data[last];
            data[i + 2] = data[last + 2];
          } else last = i;
        }
      }
    return data;
  }
  return { data, update };
}

import type { Face } from "../physics/model.ts";

export function mouthRim({ skin, quads }: Face) {
  const edges: number[][] = [[], []];
  const data = new Float32Array(33 * 2);
  const rim = new Float32Array(data.length);
  for (let f = 0; f < quads.length; f += 4) {
    for (let j = 0; j < 4; j++) {
      const a = quads[f + j],
        b = quads[f + ((j + 1) % 4)];
      if (a > b) continue;
      const x = 0.5 * (skin[7 * a] + skin[7 * b]);
      const y = 0.5 * (skin[7 * a + 1] + skin[7 * b + 1]);
      const z = 0.5 * (skin[7 * a + 2] + skin[7 * b + 2]);
      if (Math.abs(x) > 24 || Math.abs(y + 72) > 6.5 || z + 0.017 * x * x < 22.5) continue;
      const jaw = 0.5 * (skin[7 * a + 3] + skin[7 * b + 3]);
      if (jaw < 0.22 || jaw > 0.78) edges[+(jaw > 0.5)].push(a * 3, b * 3);
    }
  }
  function update(p: Float32Array) {
    for (let j = 0; j < data.length; j += 2) {
      data[j] = 0;
      data[j + 1] = -150;
    }
    for (const row of [0, 1]) {
      const list = edges[row];
      for (let i = 0; i < list.length; i += 2) {
        const a = list[i],
          b = list[i + 1];
        const x0 = 16 + 0.5 * p[a],
          x1 = 16 + 0.5 * p[b];
        if (x0 === x1) continue;
        const first = Math.max(0, Math.ceil(Math.min(x0, x1)));
        const last = Math.min(32, Math.max(x0, x1));
        for (let col = first; col <= last; col++) {
          const t = (col - x0) / (x1 - x0);
          const y = p[a + 1] + t * (p[b + 1] - p[a + 1]);
          const k = 2 * col + row;
          data[k] = row ? Math.max(data[k], y) : Math.min(data[k], y);
        }
      }
    }

    for (let j = 0; j < data.length; j += 2)
      if (data[j] === 0 || data[j + 1] === -150) data[j] = data[j + 1] = -72;

    for (let i = 0; i < data.length; i += 2) {
      const a = Math.max(0, i - 2),
        b = Math.min(data.length - 2, i + 2);
      rim[i] = Math.min(data[i], Math.max(data[a], data[b]));
      rim[i + 1] = Math.max(data[i + 1], Math.min(data[a + 1], data[b + 1]));
    }
    return rim;
  }
  return { data: rim, update };
}

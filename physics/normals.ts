import * as T from "three";

export function updateNormals(g: T.BufferGeometry) {
  const p = g.getAttribute("position").array as Float32Array;
  const idx = g.index!.array;
  let attribute = g.getAttribute("normal") as T.BufferAttribute;
  if (!attribute) {
    attribute = new T.BufferAttribute(new Float32Array(p.length), 3);
    g.setAttribute("normal", attribute);
  }
  const n = attribute.array as Float32Array;
  n.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i],
      b = 3 * idx[i + 1],
      c = 3 * idx[i + 2];
    const x1 = p[c] - p[b],
      y1 = p[c + 1] - p[b + 1],
      z1 = p[c + 2] - p[b + 2];
    const x2 = p[a] - p[b],
      y2 = p[a + 1] - p[b + 1],
      z2 = p[a + 2] - p[b + 2];
    const x = y1 * z2 - z1 * y2,
      y = z1 * x2 - x1 * z2,
      z = x1 * y2 - y1 * x2;
    n[a] += x;
    n[a + 1] += y;
    n[a + 2] += z;
    n[b] += x;
    n[b + 1] += y;
    n[b + 2] += z;
    n[c] += x;
    n[c + 1] += y;
    n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i],
      y = n[i + 1],
      z = n[i + 2],
      r = x * x + y * y + z * z;
    if (r === 0) continue;
    const factor = 1 / Math.sqrt(r);
    n[i] = x * factor;
    n[i + 1] = y * factor;
    n[i + 2] = z * factor;
  }
  attribute.setUsage(T.DynamicDrawUsage);
  attribute.needsUpdate = true;
}

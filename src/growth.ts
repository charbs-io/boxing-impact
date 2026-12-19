import * as T from "three";
import { smooth } from "../physics/motion.ts";
import { Surface, randomStream, type Anchor } from "./surface.ts";

const { cos, sin, abs, max, min, exp } = Math;
const bell = (x: number) => exp(-x * x);
function scalp(x: number, y: number, z: number) {
  const a = abs(x);
  const brow =
    58.4 +
    4 * bell((a - 41) / 11) -
    1.9 * bell((a - 14) / 9) +
    1.1 * sin(x * 0.148) +
    0.92 * cos(x * 0.62);
  const edge = brow - 44 * smooth(-5, -39, z) - 12 * smooth(-26, -45, z);
  const fade = smooth(-106, -139, z);
  const hairline = edge * (1 - fade) + fade * (-74 + 19 * smooth(15, 72, a));
  const cap = smooth(hairline - 6, hairline + 8, y);
  const taper =
    smooth(hairline - 5, hairline + 28, y) *
    (0.25 + 0.49 * smooth(-4, 47, y) + 0.22 * smooth(-53, -126, z) * smooth(-55, 15, y));
  const burn = smooth(-28, -47, z) * smooth(-69, -57, z) * smooth(-30, 0, y) * smooth(53, 68, a);
  const temple = smooth(-8, 21, y) * smooth(22, -30, z) * smooth(-75, -55, z) * smooth(58, 69, a);
  const ear = smooth(-48, -72, z) * smooth(-118, -97, z) * smooth(58, 79, a) * smooth(29, 12, y);
  const top = smooth(4, 81, y) * smooth(-147, -38, z) * smooth(74, 32, a);
  const cropped = smooth(28, 70, y) * smooth(-193, -142, z);
  const w = max(cap, burn * 0.76, temple) * (1 - ear);
  return w * min(1, 0.174 + 0.69 * taper + 0.36 * top + 0.12 * cropped);
}
function stubble(x: number, y: number, z: number) {
  if (y > -7 || z < -73 || y < -143) return 0;
  const a = abs(x);
  const guard = smooth(-22, -9, z + 0.012 * a * a) * smooth(-1, 9, z + 0.016 * a * a);
  const border =
    -42 - 19 * bell((a - 32) / 15) + 34 * smooth(43, 72, a) + 2.1 * sin(0.23 * x) + cos(y * 0.51);
  const cheek = smooth(24, 42, a) * smooth(border + 4, border - 16, y) * smooth(-81, -38, z);
  const jaw = smooth(-70, -98, y) * smooth(-138, -111, y) * smooth(-53, -20, z);
  const under = smooth(-12, 17, z) * smooth(-76, -86, y) * smooth(-130, -110, y);
  const beard =
    max(cheek * 0.93, jaw, under) *
    smooth(-123 + 0.34 * a, -116 + 0.31 * a, y + smooth(-54, 19, z) * 19);
  const rim = smooth(22, 28, a) + smooth(-81, -89, y);
  const patch = bell(a / 11) * bell((y + 88.5) / 5.4);
  const moustache =
    smooth(-46 - 0.016 * a * a, -55 - 0.019 * a * a, y) *
    smooth(-63 - 0.009 * a * a, -59.5 - 0.009 * a * a, y) *
    smooth(26, 19, a) *
    guard;
  const upper = moustache * (0.72 + 0.28 * smooth(0, 6, a));
  const join =
    bell((a - 28.8) / 5.4) * bell((y + 70) / 15) * smooth(11, 18, z) * smooth(-51, -62, y);

  const hollow = bell((a - 15) / 9.4) * bell((y + 88) / 5.31);
  return min(1, max(upper, beard * min(1, rim) * (1 - 0.76 * hollow), join * 0.73, patch * guard));
}
function brows(x: number, y: number, z: number) {
  const a = abs(x);
  const dy =
    y -
    (5.73 +
      4.75 * bell((a - 35) / 19) -
      4.11 * smooth(38, 56, a) +
      0.47 * sin(0.36 * x) +
      0.39 * Math.sign(x));
  return (
    smooth(-5, 11, z) *
    smooth(4.9, 12.8, a) *
    smooth(55, 42, a) *
    bell((dy + 0.23) / (3.53 - 1.64 * smooth(24, 51, a)))
  );
}
export type Hair = {
  anchor: Anchor;
  dir: T.Vector3;
  length: number;
  width: number;
  slope: number;
  curve: number;
  shade: number;
  kind: number;
};
const ROOT = 0,
  STUBBLE = 1,
  BROW = 2,
  LASH = 3,
  LOWER = 4;

export function follicles(geo: T.BufferGeometry, surface: Surface) {
  const rnd = randomStream(49106);
  const signed = () => rnd() * 2 - 1;
  const id = surface.triangles,
    p = surface.rest;
  const fields = new Float32Array(p.length);
  const fixed: Hair[] = [],
    moving: Hair[] = [];
  for (let i = 0; i < p.length; i += 3) {
    fields[i] = scalp(p[i], p[i + 1], p[i + 2]);
    fields[i + 1] = stubble(p[i], p[i + 1], p[i + 2]);
    fields[i + 2] = brows(p[i], p[i + 1], p[i + 2]);
  }
  geo.setAttribute("growth", new T.BufferAttribute(fields, 3));
  const A = new T.Vector3(),
    B = A.clone(),
    C = A.clone(),
    point = A.clone(),
    normal = A.clone();
  for (let t = 0; t < id.length; t += 3) {
    const i = id[t] * 3,
      j = id[t + 1] * 3,
      k = id[t + 2] * 3;
    const cap = max(fields[i], fields[j], fields[k]),
      beard = max(fields[i + 1], fields[j + 1], fields[k + 1]);
    const brow = max(fields[i + 2], fields[j + 2], fields[k + 2]);
    if (cap + beard + brow < 0.025) continue;
    A.fromArray(p, i);
    B.fromArray(p, j).sub(A);
    C.fromArray(p, k).sub(A);
    const area = B.cross(C).length() * 0.5;
    const n = Math.floor(area * max(cap * 2.18, beard * 1.69, brow * 2.64) + rnd());
    for (let l = 0; l < n; l++) {
      const s = Math.sqrt(rnd()),
        u = s * rnd(),
        v = s - u;
      const anchor = { i, j, k, u, v };
      const { x, y, z } = surface.sample(anchor, point, p);
      const a = abs(x),
        side = Math.sign(x);
      surface.normal(anchor, normal);
      const kind = cap > beard ? ROOT : brow > beard ? BROW : STUBBLE;
      const strength = (1 - s) * fields[i + kind] + u * fields[j + kind] + v * fields[k + kind];
      if (strength < 0.016 || rnd() > strength / max(cap, beard, brow)) continue;
      const tint = rnd() ** 2;
      if (kind === ROOT) {
        const top = smooth(27, 85, y) * smooth(-151, -35, z) * smooth(74, 31, a);
        const fringe = bell((y - 78) / 28) * smooth(-23, 11, z);
        const curl = sin(0.31 * x + 0.23 * y + 0.37 * z) + 0.55 * cos(0.86 * x + 0.2 * z);
        const length =
          (1.22 + strength * 2.41 + top * 3.8 + fringe * 3.9) *
          (0.92 + 0.29 * signed()) *
          (rnd() > 0.982 ? 1.48 : 1);
        const dir = new T.Vector3(
          -0.51 * top + 0.39 * curl + 0.32 * signed() - 0.18 * side,
          -0.98 + top * 1.37 + fringe * 0.39 + 0.25 * signed(),
          0.16 -
            top * 1.44 -
            0.71 * fringe +
            0.29 * curl +
            0.3 * signed() -
            0.87 * smooth(-102, -25, z),
        ).normalize();

        const fade = (1 - smooth(0.025, 0.42, strength)) * (1 - top);
        fixed.push({
          anchor,
          dir,
          length: length * (1 - 0.34 * fade),
          width: (0.111 + 0.079 * rnd()) * (1 - 0.43 * fade),
          slope: 0.28 + 0.16 * top + 0.14 * signed(),
          curve: 0.29 + 0.34 * top + 0.25 * signed(),
          shade: 0.18 + 1.4 * tint,
          kind,
        });
      } else if (kind === STUBBLE) {
        if ((z < 0 && normal.y > 0.26) || (z > 0 && normal.z < -0.01 && y > -100)) continue;
        const moustache = y > -71 && a < 27;

        const tuft = bell((x + 0.76) / 8.6) * bell((y + 88.15) / 4.37) * smooth(11, 20, z);
        const whisker = bell((a - 9) / 10.3) * bell((y + 56.3) / 5.97) * smooth(15, 21, z);
        const flow =
          (0.35 * cos(0.18 * x + 0.24 * z - 0.1 * y) + 0.21 * sin(x * 0.48 + y * 0.37)) *
          (1 - 0.89 * tuft);
        const grain =
          0.14 * cos(0.356 * x + 0.183 * z) +
          0.115 * cos(0.31 * y - 0.26 * z) +
          0.07 * cos(0.69 * x + 0.5 * y);
        const goatee = smooth(-80, -95, y) * smooth(46, 18, a);
        const angle = moustache ? 0.58 * side : (-0.47 + 0.63 * goatee + 0.24 * tuft) * side;
        const dir = new T.Vector3(
          angle + flow + 0.542 * signed() + 0.079 * cos(1.62 * x - 0.34 * y),
          -0.73 + 0.19 * cos(0.45 * z) + 0.24 * signed(),
          -0.24 + 0.44 * goatee + 0.41 * signed(),
        );
        moving.push({
          anchor,
          dir,
          length:
            (0.68 + rnd() ** 1.37 * 1.74) *
            (moustache ? 1.24 : 1 + 0.3 * goatee + 0.5 * tuft) *
            (1 + 0.215 * flow + grain),
          width: (0.071 + 0.074 * rnd()) * (0.96 + 0.52 * tuft + 0.39 * whisker + 0.56 * grain),
          slope: 0.44 + 0.29 * signed(),
          curve: 0.26 + 0.26 * rnd(),
          shade: (0.38 + 2.56 * tint) * (1 - 0.52 * tuft - 0.23 * whisker - 0.51 * grain),
          kind,
        });
      } else {
        if (normal.z < 0.32) continue;
        const dir = new T.Vector3(
          side * (0.83 + rnd() * 0.46),
          1.27 - 0.037 * a + 0.76 * signed(),
          0.05 + 0.1 * signed(),
        );
        moving.push({
          anchor,
          dir,
          length: 2.53 + 3.59 * rnd(),
          width: 0.086 + 0.071 * rnd(),
          slope: 0.24 + 0.14 * signed(),
          curve: 0.33 + 0.36 * rnd(),
          shade: 1.1 + 1.86 * tint,
          kind,
        });
      }
    }
  }

  for (const side of [-1, 1])
    for (const lower of [false, true]) {
      const count = lower ? 69 : 133;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.86 * signed()) / count;

        const x = 23.9 + 21.28 * t;
        const margin = lower
          ? -5.93 + 0.0131 * (x - 34.1) ** 2 + 0.015 * max(0, x - 38) ** 2
          : 3.1 - 0.0175 * (x - 35.2) ** 2 - 0.008 * max(0, 32 - x) ** 2;
        const y = margin + (lower ? -1 : 1) * (0.55 + 0.24 * signed());
        const anchor = surface.front(x * side, y);
        if (!anchor) continue;
        const dir = new T.Vector3(
          side * (0.56 * t + 0.21 * signed() + 0.129 * sin(1.36 * x + side)),
          (lower ? -0.262 : 0.131) + 0.11 * signed() + 0.094 * cos(0.942 * x + side),
          0.93,
        );
        moving.push({
          anchor,
          dir,
          length: (lower ? 3.04 : 5.67) * (0.88 + 0.24 * signed()) * (0.45 + 0.6 * sin(t * 2.76)),
          width: (0.092 + rnd() * 0.095) * (lower ? 0.36 : 0.896),
          slope: 0.16,
          curve: 0.32 + 0.13 * rnd(),
          shade: 0.17 + 0.62 * rnd(),
          kind: lower ? LOWER : LASH,
        });
      }
    }

  const lining = geo.getAttribute("lining").array;
  const outside = moving.filter((h) => {
    if (h.kind !== STUBBLE) return true;
    const { x, y, z } = surface.sample(h.anchor, point, p);

    const along = (z + 75) * 0.8660254 - (abs(x) - 79) * 0.5;
    const margin = 8.1 + 3.72 * bell((y + 39) / 9.8) - 4.16 * smooth(-46, -55, y);
    if (abs(x) > 57 && y > -53 && along < margin) return false;
    const temple = smooth(-52, -17, y) * smooth(47, 69, abs(x));
    h.width *= 1 - 0.21 * temple;
    h.length *= 1 - 0.25 * temple;
    const { i, j, k, u, v } = h.anchor;
    return (1 - u - v) * lining[i / 3] + u * lining[j / 3] + v * lining[k / 3] < 0.16;
  });
  return { fixed, moving: outside };
}

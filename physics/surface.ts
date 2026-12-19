import * as T from "three";
import { updateNormals } from "./normals.ts";
import { bindNeck } from "./neck.ts";
import type { Face, Volume } from "./model.ts";
import { jawMatrix } from "./response.ts";
import { bell, smooth, type Snapshot } from "./solver.ts";

export type Extension = {
  count: number;
  pose: (positions: Float32Array, frame: Snapshot) => void;
};
function subdivide(n: number, q: Uint16Array, extension?: Extension) {
  const m = q.length / 4,
    count = new Uint16Array(n);
  const ids = new Map<number, number>(),
    edges: number[] = [],
    faces: number[] = [],
    idx: number[] = [];
  const ring: number[][] = Array.from({ length: n }, () => []);
  const key = (a: number, b: number) => Math.min(a, b) * n + Math.max(a, b);
  for (let f = 0; f < m; f++) {
    const verts = q.subarray(4 * f, 4 * f + 4);
    for (let j = 0; j < 4; j++) {
      const a = verts[j],
        b = verts[(j + 1) % 4],
        h = key(a, b);
      if (!ids.has(h)) {
        ids.set(h, edges.length / 2);
        edges.push(a, b);
        faces.push(f, f);
        ring[a].push(b);
        ring[b].push(a);
      } else faces[2 * ids.get(h)! + 1] = f;
      count[a]++;
    }
    const center = n + f;
    for (let j = 0; j < 4; j++) {
      const a = verts[j],
        b = verts[(j + 1) % 4],
        c = verts[(j + 3) % 4];
      const v = n + m + ids.get(key(a, b))!,
        w = n + m + ids.get(key(c, a))!;
      idx.push(a, v, center, a, center, w);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(idx);
  const size = n + m + edges.length / 2 + (extension?.count ?? 0);
  function refine(src: Float32Array, d: number, dst: Float32Array) {
    dst.fill(0, 0, n * d);
    for (let i = 0; i < m; i++)
      for (let j = 0; j < d; j++) {
        const k = i * 4,
          a = q[k] * d + j,
          b = q[k + 1] * d + j,
          c = q[k + 2] * d + j,
          h = q[k + 3] * d + j;
        const mean = (src[a] + src[b] + src[c] + src[h]) * 0.25;
        dst[(n + i) * d + j] = mean;
        dst[a] += mean;
        dst[b] += mean;
        dst[c] += mean;
        dst[h] += mean;
      }
    for (let i = 0; i < edges.length; i += 2)
      for (let j = 0; j < d; j++) {
        const a = edges[i] * d + j,
          b = edges[i + 1] * d + j;
        dst[(n + m + i / 2) * d + j] =
          (src[a] + src[b] + dst[(n + faces[i]) * d + j] + dst[(n + faces[i + 1]) * d + j]) * 0.25;
        dst[a] += src[b];
        dst[b] += src[a];
      }
    for (let i = 0; i < n; i++) {
      const v = count[i];
      for (let j = i * d; j < i * d + d; j++) dst[j] = dst[j] / (v * v) + src[j] * (1 - 2 / v);
    }
    return dst;
  }
  const arr = new Float32Array(size * 3);
  const pos = new T.BufferAttribute(arr, 3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute("position", pos);
  let turn: ReturnType<typeof bindNeck> | undefined;
  const update = (src: Float32Array, body: T.Matrix4, frame: Snapshot) => {
    refine(src, 3, arr);
    extension?.pose(arr, frame);

    turn ??= bindNeck(geo.getAttribute("neutral").array as Float32Array);
    turn(arr, body, frame);
    pos.needsUpdate = true;
    updateNormals(geo);
  };
  return {
    geo,
    ring,
    refine,
    update,
    attr: (a: Float32Array, d: number) =>
      new T.BufferAttribute(refine(a, d, new Float32Array(d * size)), d),
  };
}

export function envelope(face: Face, vol: Volume, extension?: Extension) {
  const { skin, count, quads } = face;
  const { geo, update, attr, ring, refine } = subdivide(count, quads, extension);
  const rest = new Float32Array(count * 3),
    p = new Float32Array(count * 3);
  const ao = new Float32Array(count),
    tone = new Float32Array(count);
  const brace = new Float32Array(count * 3),
    orbit = new Float32Array(count);
  const fade = new Float32Array(count);

  const bias = new Float32Array(count),
    grimace = new Float32Array(3 * count);
  const rolled = new Float32Array(3 * count);
  const gathered = new Float32Array(3 * count);
  const lifted = new Float32Array(3 * count),
    wing = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    const h = i * 7,
      k = i * 3;
    const x = skin[h],
      y = skin[h + 1],
      z = skin[h + 2],
      a = Math.abs(x);
    rest.set(skin.subarray(h, h + 3), k);
    ao[i] = skin[h + 6];
    const front = smooth(-25, 5, z);
    const lip = bell(a / 23, (y + 73 + 0.003 * a * a) / 10) * smooth(9, 20, z);
    const lid = bell((a - 32) / 14, (y + 2) / 9) * front;
    const brow = bell((a - 23) / 22, (y - 15 - 0.114 * a) / 5) * front;
    tone[i] = 1 - 0.27 * lip - 0.12 * lid - 0.17 * brow;
    const lining =
      smooth(20, 12, z + 0.016 * x * x) * smooth(31, 22, a) * smooth(16, 7, Math.abs(y + 73));
    tone[i] *= 1 - 0.69 * lining;
    const cheek = bell((a - 36) / 19, (y + 28) / 20) * front;
    const fold = bell((a - 24 + (y + 52) * 0.28) / 3.7, (y + 52) / 15) * front;
    const wrink = bell((a - 11) / 9, (y + 14) / 8) * front;
    const sign = Math.tanh(x / 3);
    bias[i] = smooth(-10, 10, x);
    const frown = bell((a - 6.8) / 6.1, (y - 18) / 10) * front;
    const crease = bell((a - 4.7 - 0.11 * (y - 19)) / 2, (y - 22) / 10) * front;
    const trough = bell((a - 31) / 15, (y + 14 - 0.013 * (a - 30) ** 2) / 2.1) * front;
    const outerEye = bell((a - 47) / 6.7, (y + 2) / 6.4) * front;
    const lowerLid = bell((a - 33) / 15, (y + 10) / 5) * front;
    const corner = bell((a - 24) / 8, (y + 72) / 8) * front;
    const upperLip =
      (1 - skin[h + 3]) * bell((a - 10) / 12, (y + 69) / 9) * smooth(11, 23, z + 0.016 * a * a);
    const lowerLip = skin[h + 3] * bell(a / 19, (y + 79) / 8) * smooth(13, 25, z + 0.016 * a * a);
    const snarl = bell((a - 14) / 9, (y + 55) / 11) * front;
    const flare = bell((a - 14) / 5, (y + 41) / 7) * smooth(14, 25, z);
    const clench = bell((a - 52) / 12, (y + 72) / 19) * smooth(-47, -2, z);
    const chin = bell(a / 17, (y + 93) / 7) * front;
    brace[k] = -sign * (2.25 * brow + 1.15 * cheek + 0.56 * lip + 1.21 * frown);
    brace[k + 1] =
      -4.18 * brow - 1.26 * frown + 2.9 * cheek + 2.8 * fold + 0.99 * lip + 1.08 * lowerLid;
    brace[k + 2] =
      2.55 * brow +
      2 * cheek -
      1.71 * fold +
      wrink * (1 + Math.sin(0.94 * y - 0.32 * a)) +
      1.6 * frown -
      1.52 * crease -
      0.51 * trough;

    grimace[k] = sign * (3.9 * corner + 1.29 * snarl + 1.18 * flare - 0.85 * brow + 1.44 * clench);
    grimace[k + 1] =
      2.82 * upperLip +
      1.08 * lowerLip +
      2.17 * snarl +
      1.04 * flare -
      2.42 * corner +
      1.93 * chin +
      1.51 * cheek -
      1.21 * brow +
      0.73 * lowerLid;
    grimace[k + 2] =
      1.58 * snarl -
      2.08 * fold +
      1.38 * cheek -
      2.14 * corner +
      1.18 * chin +
      1.72 * clench -
      0.8 * trough -
      0.96 * upperLip +
      0.53 * lowerLip +
      0.68 * outerEye * Math.cos(1.54 * (y + 2) + 0.28 * (a - 46)) +
      0.5 * wrink;

    gathered[k] = -sign * (1.94 * corner + 0.67 * upperLip + 0.93 * lowerLip - 0.56 * clench);
    gathered[k + 1] = -0.56 * corner + 0.86 * chin + 0.47 * lowerLip - 0.32 * upperLip;
    gathered[k + 2] =
      1.62 * upperLip + 1.56 * lowerLip + 0.73 * corner + 0.62 * clench + 0.59 * chin - 0.64 * fold;

    const lower = skin[h + 3];
    const edge = bell(a / 20, (y + 73 + 0.003 * a * a) / 4.1) * smooth(12, 25, z + 0.017 * a * a);
    const vermilion =
      bell(a / 21, (y + (lower > 0.5 ? 79 : 67)) / 3.1) * smooth(16, 27, z + 0.015 * a * a);
    rolled[k + 1] = (2 * lower - 1) * (0.7 * edge - 0.31 * vermilion);
    rolled[k + 2] = -1.56 * edge + 0.81 * vermilion;
    const eyeRim = smooth(-4, -19, y);
    lifted[k] = -0.94 * sign * cheek * eyeRim;
    lifted[k + 1] = (1.78 * cheek + 0.66 * lowerLid + 0.91 * fold) * eyeRim;
    lifted[k + 2] = (1.82 * cheek - 1.38 * fold - 0.69 * trough + 0.6 * lowerLid) * eyeRim;
    wing[k] = -1.36 * sign * flare;
    wing[k + 1] = 1.32 * flare + 0.76 * snarl;
    wing[k + 2] = -1.5 * flare + 0.74 * wrink - 0.78 * fold;

    orbit[i] = smooth(-1, 4, z) * smooth(15, 11, Math.hypot(a - 32.289, y));
    fade[i] = smooth(71, 56, a) * smooth(36, 18, y) * smooth(-119, -100, y) * smooth(-34, -18, z);
  }
  geo.setAttribute("neutral", attr(rest, 3));
  const turnCage = bindNeck(rest);
  geo.setAttribute("occlusion", attr(ao, 1));
  geo.setAttribute("tone", attr(tone, 1));
  const { weights, bind, active } = vol;

  const delta = new Float32Array(3 * count),
    temp = delta.slice();
  const laplace = (inPos: Float32Array, out: Float32Array) => {
    for (let j = 0; j < active.length; j++) {
      const i = active[j],
        adj = ring[i];
      let a = 0,
        b = 0,
        c = 0;
      for (let m = 0; m < adj.length; m++) {
        const k = adj[m] * 3;
        a += inPos[k];
        b += inPos[k + 1];
        c += inPos[k + 2];
      }
      const f = 0.64 / adj.length;
      out[i * 3] = 0.36 * inPos[i * 3] + a * f;
      out[i * 3 + 1] = 0.36 * inPos[i * 3 + 1] + b * f;
      out[i * 3 + 2] = 0.36 * inPos[i * 3 + 2] + c * f;
    }
  };
  function pose(
    f: Snapshot & {
      restBrace?: number;
      movement?: (positions: Float32Array, elastic: Float32Array) => void;
      slide?: (positions: Float32Array, elastic: Float32Array) => void;
    },
    body: T.Matrix4,
    deform?: (positions: Float32Array) => void,
    elastic = true,
  ) {
    const { disp, blinkL, blinkR, restBrace = 0, movement } = f;

    const braceGain = (f.brace - restBrace) * (movement ? 0.34 : 1);
    const pullGain = f.grimace * (movement ? 0.23 : 1);
    const purseGain = f.purse * (movement ? 0.16 : 1);
    const jaw = jawMatrix(f).elements;
    const local = f.local;
    for (let i = 0; i < count; i++) {
      const h = 7 * i,
        k = 3 * i,
        x = rest[k],
        y = rest[k + 1],
        z = rest[k + 2];
      const w = skin[h + 3],
        blink = x > 0 ? blinkR : blinkL;
      const right = bias[i];
      const near = 0.5 + (right - 0.5) * f.effortSide;

      const tense = restBrace + braceGain * (0.69 + 0.31 * near);
      const pull = pullGain * (0.55 + 0.45 * near);
      const up = local[0] + right * (local[4] - local[0]);
      const low = local[1] + right * (local[5] - local[1]);
      const turn = up + (low - up) * w;
      const rise = local[2] + right * (local[6] - local[2]);
      const narrow = local[3] + right * (local[7] - local[3]);
      p[k] = x + w * (jaw[0] * x + jaw[4] * y + jaw[8] * z + jaw[12] - x);
      p[k + 1] = y + w * (jaw[1] * x + jaw[5] * y + jaw[9] * z + jaw[13] - y) + skin[h + 4] * blink;
      p[k + 2] =
        z + w * (jaw[2] * x + jaw[6] * y + jaw[10] * z + jaw[14] - z) + skin[h + 5] * blink;
      for (let j = k; j < k + 3; j++)
        p[j] +=
          brace[j] * tense +
          grimace[j] * pull +
          gathered[j] * purseGain * (0.81 + 0.19 * near) +
          rolled[j] * turn +
          lifted[j] * rise +
          wing[j] * narrow;
    }

    if (!elastic) delta.fill(0);
    else {
      for (let j = 0; j < active.length; j++) {
        const i = active[j],
          k = 3 * i;
        let dx = 0,
          dy = 0,
          dz = 0;
        for (let l = j * 8; l < j * 8 + 8; l++) {
          const r = bind[l] * 3,
            w = weights[l];
          dx += disp[r] * w;
          dy += disp[r + 1] * w;
          dz += disp[r + 2] * w;
        }

        const amp = fade[i] * (1 - 0.5 * orbit[i]);
        delta[k] = dx * amp;
        delta[k + 1] = dy * amp;
        delta[k + 2] = dz * amp;
      }
      laplace(delta, temp);
      laplace(temp, delta);
      laplace(delta, temp);
      laplace(temp, delta);
    }

    movement?.(p, delta);
    f.slide?.(p, delta);
    for (let j = 0; j < active.length; j++) {
      const i = active[j],
        k = 3 * i;
      p[k] += delta[k];
      p[k + 1] += delta[k + 1];
      p[k + 2] += delta[k + 2];
      if (orbit[i] > 0) {
        const a = Math.abs(p[k]) - 32.289,
          b = p[k + 1];
        const globe = 144.4 - a * a - b * b;
        if (globe > 0 && p[k + 2] > 3) p[k + 2] = Math.max(p[k + 2], Math.sqrt(globe) + 0.04);
      }
    }
    deform?.(p);
    update(p, body, f);

    turnCage(p, body, f);
  }
  return { geo, pose, p, attr, refine, elastic: delta };
}

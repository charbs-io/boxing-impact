import * as T from "three";
import { cortexBindings, type Grid } from "./cortex.ts";
import { orbitalBindings } from "./orbital.ts";
import { neckBindings } from "./cervical.ts";
import { vesselMotion } from "./vesselMotion.ts";
import { jawMatrix } from "../physics/response.ts";
import { updateNormals } from "../physics/normals.ts";
import type { Face } from "../physics/model.ts";
import type { Snapshot } from "../physics/solver.ts";

export type Part = {
  id: number;
  name: string;
  sourceId: number;
  kind:
    | "upper"
    | "lower"
    | "bone"
    | "jaw"
    | "muscle"
    | "fascia"
    | "fat"
    | "deepFat"
    | "vein"
    | "artery"
    | "spine"
    | "cartilage";
  count: number;
  triangles: number;
  dynamic: boolean;
  embedded: boolean;
};

export function readAnatomy(data: ArrayBuffer) {
  const [magic, length] = new Uint32Array(data, 0, 2);
  if (magic !== 0x33335042 || length > data.byteLength - 8) throw Error("Unknown anatomy format");
  const meta: { parts: Part[]; bed: Grid } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 8, length)),
  );
  let cursor = 8 + length;
  const take = (bytes: number) => {
    cursor += bytes;
    return cursor - bytes;
  };
  const size = meta.bed.width * meta.bed.rows;
  const bed = { ...meta.bed, samples: new Uint16Array(data, take(size * 2), size) };
  const pieces = meta.parts.map((part, number) => {
    const n = part.count;
    const points = new Int16Array(data, take(n * 6), n * 3);
    const tri = new Uint16Array(data, take(part.triangles * 6), 3 * part.triangles);
    const shade = new Uint8Array(data, take(n * 2), n * 2);
    const index = part.dynamic ? new Uint16Array(data, take(n * 8), n * 4) : null;
    const mass = part.dynamic ? new Uint8Array(data, take(n * 6), n * 6) : null;
    const nodes = part.embedded ? new Uint16Array(data, take(n * 8), n * 4) : null;
    const share = part.embedded ? new Uint8Array(data, take(n * 4), n * 4) : null;
    return { ...part, bed, number: number + 1, points, tri, shade, index, mass, nodes, share };
  });
  if (cursor !== data.byteLength) throw Error("Invalid anatomy data");
  return pieces;
}

export type Piece = ReturnType<typeof readAnatomy>[number];

const profile = [
  22.4, 22.3, 22.1, 21.8, 21.3, 20.8, 20.1, 19.2, 18.1, 16.9, 15.24, 13.18, 11.1, 7.8, 4.1, -1.1,
  -8.5, -17,
];
function front(x: number) {
  const r = Math.min(16.99, Math.abs(x) * 0.5),
    j = Math.floor(r);
  return profile[j] + (profile[j + 1] - profile[j]) * (r - j);
}
function shoulder(x: number) {
  const a = Math.max(0, Math.min(1, x));
  return a * a * (3 - 2 * a);
}
export function overArch(x: number, y: number, z: number, guard: boolean) {
  const a = Math.abs(x);
  if (a > 34 || y > -51 || y < -85) return z;
  const floor = (guard ? -75.22 : -72.73) + 0.014 * Math.max(0, a - 11) ** 2,
    rim = -59 + 0.025 * Math.max(0, a - 11) ** 2;
  const distance = Math.max(floor - y, y - rim, 0);
  const edge = front(x) - (guard ? 0 : 3.19) - 0.62 * distance ** 1.52;
  const delta = edge + 0.59 - z;

  return z + (delta + Math.sqrt(delta * delta + 0.42)) * 0.5;
}

export function anatomyMesh(parts: Piece[]) {
  const n = parts.reduce((s, p) => s + p.count, 0);
  const faces = parts.reduce((s, p) => s + p.triangles, 0);
  const geo = new T.BufferGeometry();
  const rest = new Float32Array(n * 3);
  const info = new Float32Array(n * 4);
  const index = new Uint32Array(faces * 3);
  const dynamic = parts.some((it) => it.dynamic);
  const embedded = parts.some((it) => it.embedded);
  const nodes = new Uint16Array(embedded ? n * 4 : 0);
  const share = new Float32Array(embedded ? n * 4 : 0);
  const mix = new Float32Array(embedded ? n : 0);
  const weights = new Float32Array(dynamic ? n * 6 : 0);
  const anchor = new Uint16Array(dynamic ? n * 4 : 0);
  let offset = 0,
    faceStart = 0;
  for (const p of parts) {
    for (let i = 0; i < p.tri.length; i++) index[faceStart + i] = p.tri[i] + offset;
    for (let i = 0; i < p.count; i++) {
      const k = i + offset;
      for (let j = 0; j < 3; j++) rest[3 * k + j] = p.points[3 * i + j] / 128;
      info[4 * k] = p.id;
      info[4 * k + 1] = p.number;
      info[4 * k + 2] = p.shade[2 * i] / 255;
      info[4 * k + 3] = p.shade[2 * i + 1] / 255;
      if (p.index && p.mass) {
        for (let j = 0; j < 4; j++) anchor[k * 4 + j] = p.index[i * 4 + j];
        for (let j = 0; j < 6; j++) weights[k * 6 + j] = p.mass[i * 6 + j] / 255;
        if (p.nodes && p.share) {
          const skinWeight =
            (p.mass[i * 6] + p.mass[i * 6 + 1] + p.mass[i * 6 + 2] + p.mass[i * 6 + 3]) / 255;
          for (let j = 0; j < 4; j++) {
            nodes[k * 4 + j] = p.nodes[i * 4 + j];
            const fraction = p.share[i * 4 + j] / 255;
            mix[k] += fraction;
            share[k * 4 + j] = fraction * skinWeight;
          }
        }
      }
    }
    faceStart += p.tri.length;
    offset += p.count;
  }
  geo.setIndex(new T.BufferAttribute(index, 1));
  const pos = new T.BufferAttribute(rest.slice(), 3);
  const vessels = vesselMotion(parts, rest);
  const cortex = cortexBindings(parts, rest);
  const cervical = neckBindings(parts, rest);
  const eyelids = orbitalBindings(parts, rest);
  geo.setAttribute("position", pos);
  geo.setAttribute("anatomicalRest", new T.BufferAttribute(rest, 3));
  geo.setAttribute("regionInfo", new T.BufferAttribute(info, 4));

  geo.boundingSphere = new T.Sphere(new T.Vector3(0, -49, -72), 380);
  updateNormals(geo);
  if (dynamic) {
    pos.setUsage(T.DynamicDrawUsage);
    (geo.getAttribute("normal") as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  }
  function drive(
    displacement: Float32Array,
    jaw: T.Matrix4,
    neck: T.Matrix4,
    guard = true,
    blinkL = 0,
    blinkR = 0,
    vol?: Float32Array,
    skin?: Float32Array,
  ) {
    if (!dynamic) return;
    const m = jaw.elements,
      b = neck.elements,
      out = pos.array;
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const x = rest[k],
        y = rest[k + 1],
        z = rest[k + 2];
      const f = i * 6,
        q = i * 4;
      const j = weights[f + 4],
        h = weights[f + 5];
      let X =
        x +
        j * (m[0] * x + m[4] * y + m[8] * z + m[12] - x) +
        h * (b[0] * x + b[4] * y + b[8] * z + b[12] - x);
      let Y =
        y +
        j * (m[1] * x + m[5] * y + m[9] * z + m[13] - y) +
        h * (b[1] * x + b[5] * y + b[9] * z + b[13] - y);
      let Z =
        z +
        j * (m[2] * x + m[6] * y + m[10] * z + m[14] - z) +
        h * (b[2] * x + b[6] * y + b[10] * z + b[14] - z);

      const blend = embedded ? mix[i] : 0;
      for (let l = 0; l < 4; l++) {
        const id = anchor[q + l] * 3,
          t = weights[f + l];
        X += displacement[id] * t;
        Y += displacement[id + 1] * t;
        Z += displacement[id + 2] * t;
        if (blend && vol && skin) {
          const node = 3 * nodes[q + l],
            w = share[q + l],
            surface = t * blend;
          X += w * vol[node] - surface * skin[id];
          Y += w * vol[node + 1] - surface * skin[id + 1];
          Z += w * vol[node + 2] - surface * skin[id + 2];
        }
      }
      const id = info[i * 4];
      if (id === 46841) {
        const wall = Math.max(0, z - front(x) + 0.56) * 0.28;
        const limit = overArch(X, Y, Z, guard);
        Z = limit + wall * shoulder((limit - Z + 0.58) / 1.51);
      }
      out[k] = X;
      out[k + 1] = Y;
      out[k + 2] = Z;
    }
    cortex?.(pos.array as Float32Array);
    eyelids?.(pos.array as Float32Array, blinkL, blinkR);
    cervical?.(pos.array as Float32Array, neck);
    vessels?.(pos.array as Float32Array);
    pos.needsUpdate = true;
    updateNormals(geo);
  }
  return { geo, drive };
}
export function cageMotion(face: Face) {
  const buffer = new Float32Array(3 * face.count);
  return (cage: Float32Array) => {
    for (let i = 0; i < face.count; i++) {
      for (let a = 0; a < 3; a++) buffer[3 * i + a] = cage[3 * i + a] - face.skin[7 * i + a];
    }
    return buffer;
  };
}

export const occlusion = (f: Snapshot, guard: boolean) =>
  jawMatrix({ jaw: f.jaw + (guard ? 0.068 : 0.003), jawX: f.jawX, jawYaw: f.jawYaw });

export function mouthguard(data: ArrayBuffer) {
  if (data.byteLength < 8) throw Error("Missing mouthguard");
  const [n, m] = new Uint32Array(data, 0, 2);
  if (8 + 6 * (n + m) !== data.byteLength || n < 3 || n > 65535)
    throw Error("Invalid mouthguard format");
  const coordinates = new Int16Array(data, 8, 3 * n);
  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(new Uint16Array(data, 8 + 6 * n, m * 3), 1));
  const rest = new T.BufferAttribute(
    Float32Array.from(coordinates, (x) => x / 128),
    3,
  );
  geo.setAttribute("position", rest);
  geo.setAttribute("anatomicalRest", rest);
  const params = new Float32Array(4 * n);
  for (let i = 0; i < params.length; i += 4) params[i + 2] = params[i + 3] = 0.89;
  geo.setAttribute("regionInfo", new T.BufferAttribute(params, 4));
  updateNormals(geo);
  return geo;
}

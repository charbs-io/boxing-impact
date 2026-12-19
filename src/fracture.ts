import * as T from "three";
import { smooth } from "../physics/motion.ts";
import { updateNormals } from "../physics/normals.ts";
import type { Track } from "./track.ts";
import type { History } from "./damage.ts";

export const examples = [
  "Intact",
  "Repeat contact",
  "Nasal bones",
  "Zygomatic arch",
  "Mandible",
  "Cranial vault",
];
export type Example = { pattern: number; side: number };
export function nextExample(base: History, tr: Track): Example | undefined {
  if (base.example) return base.example;

  if (!base.count) return;
  let best = 0,
    chosen: Example | undefined;
  for (let i = 0; i < base.trauma.length; i++) {
    const prior = base.trauma[i],
      current = tr.patch.dose[i];
    if (prior < 0.53 || current < 0.37) continue;
    const score = prior + current;
    if (score > 1.78 && score > best) {
      best = score;
      chosen = { side: i % 2 ? 1 : -1, pattern: [4, 3, 2, 3, 4][i >> 1] };
    }
  }
  return chosen;
}
export function studyState(mode: number, base: History, tr: Track, ms: number, half: number) {
  const story = mode === 1;
  const ex = story ? nextExample(base, tr) : { pattern: mode, side: half || tr.strike.side };
  if (!mode || !ex) return { pattern: 0, side: tr.strike.side, amount: 0 };
  const amount =
    (story && base.example) || mode === 5 ? 1 : smooth(Math.max(0, tr.peak - 4), tr.peak + 1, ms);
  return { ...ex, amount };
}

type Field = { d: number; gate: number; move: T.Vector3 };
function crossSection(pattern: number, side: number) {
  const joint = new T.Vector3(
    pattern === 2 ? 0 : pattern === 3 ? 0 : side,
    pattern === 2 ? 1 : 0,
    pattern === 3 ? 1 : 0,
  );
  function sample(id: number, x: number, y: number, z: number): Field | undefined {
    const u = x * side;

    if (pattern === 2 && (id === 53647 || id === 53648)) {
      const d =
        y +
        7.36 +
        0.23 * u +
        0.51 * Math.sin(x * 1.16) +
        0.42 * Math.sin(x * 0.53 + z * 0.74) +
        0.13 * Math.cos(z * 2.86);
      return {
        d,
        gate: 1,
        move: new T.Vector3(-side * 1.92, -0.26, -0.92 - 0.097 * u).multiplyScalar(d < 0 ? 1 : 0),
      };
    }
    if (pattern === 3 && (id === (side > 0 ? 52893 : 52892) || id === (side > 0 ? 52739 : 52738))) {
      const axis =
        z + 37.75 + 0.19 * (y + 21) + 0.43 * Math.sin(0.83 * y) + 0.26 * Math.cos(y * 1.43 + x);
      const gate = smooth(46, 55, u) * smooth(-4, -13, y) * smooth(-39, -30, y);
      const d = axis < -6 ? -12 - axis : axis > 6 ? 12 - axis : axis;
      const collapse = Math.max(0, 1 - Math.abs(axis) / 12);
      return {
        d,
        gate,
        move: new T.Vector3(-side * 4.92, -0.61, axis < 0 ? 0.31 : -0.31).multiplyScalar(
          collapse * gate,
        ),
      };
    }
    if (pattern === 4 && id === 52748) {
      const d =
        u -
        9.31 +
        0.169 * (y + 78) +
        0.52 * Math.sin(y * 0.66) +
        0.49 * Math.cos(y * 0.32 + 0.29 * z) +
        0.19 * Math.sin(1.85 * y);
      return { d, gate: smooth(-19, -2, z), move: new T.Vector3() };
    }
    if (pattern === 5 && id === 52734) {
      const d =
        u -
        29.7 -
        0.33 * (y - 45) -
        1.48 * Math.sin(y * 0.18) +
        0.73 * Math.cos(y * 0.54) +
        0.29 * Math.sin(0.07 * z + 1.23 * y);
      return {
        d,
        gate: smooth(19, 28, y) * smooth(77, 65, y) * smooth(-40, -26, z),
        move: new T.Vector3(),
      };
    }
  }
  function offset(f: Field, sign: number) {
    return f.move
      .clone()
      .addScaledVector(
        joint,
        sign *
          (pattern === 5 ? 0.24 : pattern === 4 ? 0.28 : 0.39) *
          f.gate *
          Math.exp(-Math.abs(f.d) / 2.45),
      );
  }
  return { sample, offset };
}

export function divide(base: T.BufferGeometry, pattern: number, side: number) {
  const { sample, offset } = crossSection(pattern, side);
  const pos = base.getAttribute("anatomicalRest"),
    info = base.getAttribute("regionInfo");
  const normals = base.getAttribute("normal");
  const tri = base.index!.array;
  const fields: (Field | undefined)[] = [];
  const points = Array.from(pos.array),
    region = Array.from(info.array),
    ns = Array.from(normals.array);
  const move: number[] = [],
    seam: number[] = [],
    index: number[] = [];
  const zero = new T.Vector3();
  function mark(f: Field | undefined) {
    fields.push(f);
    const delta = f ? offset(f, f.d < 0 ? -1 : 1) : zero;
    move.push(delta.x, delta.y, delta.z);
    seam.push(f ? Math.min(25, Math.abs(f.d)) : 25, f?.gate ?? 0);
  }
  for (let i = 0; i < pos.count; i++)
    mark(sample(info.getX(i), pos.getX(i), pos.getY(i), pos.getZ(i)));
  type Cut = { lip: number; wall: number; deep: number };
  const edges = new Map<number, Cut>();
  const normal = new T.Vector3();
  function slice(a: number, b: number, sign: number): Cut {
    const key = (Math.min(a, b) * pos.count + Math.max(a, b)) * 2 + Number(sign > 0);
    const existing = edges.get(key);
    if (existing) return existing;
    const A = fields[a]!,
      B = fields[b]!;
    const k = A.d / (A.d - B.d);
    const mix = (u: number, v: number) => u + (v - u) * k;
    const x = mix(pos.getX(a), pos.getX(b)),
      y = mix(pos.getY(a), pos.getY(b)),
      z = mix(pos.getZ(a), pos.getZ(b));
    const gate = mix(A.gate, B.gate);
    const inner = sample(info.getX(a), x, y, z)!;
    if (pattern === 2)
      inner.move
        .set(-side * 1.92, -0.26, -0.92 - 0.097 * x * side)
        .multiplyScalar(sign < 0 ? 1 : 0);
    inner.gate = gate;
    inner.d = 0;
    const delta = offset(inner, sign);
    normal
      .set(
        mix(normals.getX(a), normals.getX(b)),
        mix(normals.getY(a), normals.getY(b)),
        mix(normals.getZ(a), normals.getZ(b)),
      )
      .normalize();
    const lip = points.length / 3;
    for (let j = 0; j < 3; j++) {
      const d = j === 2 ? gate * (pattern === 2 ? 0.76 : 1.42) : 0;
      points.push(x, y, z);
      ns.push(normal.x, normal.y, normal.z);
      move.push(delta.x - d * normal.x, delta.y - d * normal.y, delta.z - d * normal.z);
      seam.push(j === 2 ? -1 : 0, gate);
      for (let l = 0; l < 4; l++) region.push(mix(info.array[4 * a + l], info.array[4 * b + l]));
    }
    const entry = { lip, wall: lip + 1, deep: lip + 2 };
    edges.set(key, entry);
    return entry;
  }
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k],
      b = tri[k + 1],
      c = tri[k + 2];
    const A = fields[a],
      B = fields[b],
      C = fields[c];
    if (
      !A ||
      !B ||
      !C ||
      !(A.gate || B.gate || C.gate) ||
      (A.d < 0 === B.d < 0 && A.d < 0 === C.d < 0)
    ) {
      index.push(a, b, c);
      continue;
    }
    const ids = [a, b, c];
    for (const sign of [-1, 1]) {
      const poly: number[] = [];
      let begin: Cut | undefined, finish: Cut | undefined;
      for (let j = 0; j < 3; j++) {
        const from = ids[j],
          to = ids[(j + 1) % 3];
        const keep = fields[from]!.d < 0 === sign < 0;
        if (keep) poly.push(from);
        if (keep === (fields[to]!.d < 0 === sign < 0)) continue;
        const e = slice(from, to, sign);
        if (keep) begin = e;
        else finish = e;
        poly.push(e.lip);
      }
      for (let j = 2; j < poly.length; j++) index.push(poly[0], poly[j - 1], poly[j]);
      if (begin && finish)
        index.push(finish.wall, begin.wall, begin.deep, finish.wall, begin.deep, finish.deep);
    }
  }
  const geo = new T.BufferGeometry();
  const rest = new T.Float32BufferAttribute(points, 3);
  const p = rest.clone();
  const normalRest = new Float32Array(ns);
  const n = new T.Float32BufferAttribute(normalRest, 3);
  const delta = new Float32Array(move);
  geo.setIndex(index);
  geo.setAttribute("position", p);
  geo.setAttribute("normal", n);
  geo.setAttribute("anatomicalRest", rest);
  geo.setAttribute("referencePoint", rest);
  geo.setAttribute("regionInfo", new T.Float32BufferAttribute(region, 4));
  geo.setAttribute("fault", new T.Float32BufferAttribute(seam, 2));
  geo.boundingSphere = base.boundingSphere?.clone() ?? null;
  const active: number[] = [];
  for (let i = 0; i < delta.length; i++) if (delta[i]) active.push(i);
  let previous = 0;
  function pose(amount: number) {
    if (amount === previous) return;
    previous = amount;
    for (const k of active) p.array[k] = rest.array[k] + delta[k] * amount;
    p.needsUpdate = true;
    if (amount > 0) updateNormals(geo);
    else {
      n.array.set(normalRest);
      n.needsUpdate = true;
    }
  }
  return { geo, pose, edges: edges.size };
}

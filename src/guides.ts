import * as T from "three";
import { Binary } from "../physics/model.ts";
import { smooth } from "../physics/motion.ts";
import { Surface, randomStream, type Anchor } from "./surface.ts";
export const steps = 12;
export type Lock = { points: T.Vector3[]; normal: T.Vector3; weight: number; wisp: boolean };
const vector = () => new T.Vector3();
const { sin, cos, abs } = Math;

export function readGuides(data: ArrayBuffer) {
  const binary = new Binary(data);
  const [magic, count, size] = binary.uint(3);
  if (
    magic !== 0x314d5247 ||
    size !== steps + 1 ||
    count < 1 ||
    data.byteLength !== 12 + 4 * count * (5 + 3 * size)
  )
    throw Error("Unsupported hair data");
  const values = binary.f(count * (5 + 3 * size));
  return Array.from({ length: count }, (_, i) => {
    const b = i * (5 + size * 3);

    const normal = vector().fromArray(values, b);
    if (!(Math.abs(normal.lengthSq() - 1) < 1e-5)) throw Error("Invalid scalp normal");
    const points = Array.from({ length: size }, (_, j) =>
      vector().fromArray(values, b + 5 + 3 * j),
    );
    return { normal, points, weight: values[b + 3], wisp: values[b + 4] > 0.5 };
  });
}

export function guides(surface: Surface, seeds: Anchor[]) {
  const rnd = randomStream(30204),
    signed = () => 2 * rnd() - 1;
  const locks: Lock[] = [];
  const position = vector(),
    normal = vector();
  for (const seed of seeds) {
    surface.sample(seed, position, surface.rest);
    const { x, y, z } = position;
    const fringe = smooth(-48, 8, z) * smooth(67, 34, abs(x));
    const crown = smooth(30, 72, y) * smooth(-185, -82, z);
    const margin = smooth(66, 30, abs(x)) * smooth(-68, 2, z) * smooth(51, 72, y);
    const weight = crown * (0.72 + 0.28 * margin);
    if (weight < 0.05 || rnd() > 0.0255 * weight) continue;
    surface.normal(seed, normal);
    const front = fringe * smooth(86, 63, y);
    const wave = sin(0.16 * x + 0.063 * z) + 0.38 * cos(0.21 * y - 0.21 * x);
    const drift = -0.83 + 0.54 * wave + 0.23 * signed();
    const cowlick = smooth(-81, -149, z);
    const direction = new T.Vector3(
      drift + 0.31 * cowlick,
      -0.23 - 0.59 * front - 0.58 * cowlick,
      0.86 + 0.31 * wave + 0.113 * signed() - 1.8 * cowlick,
    );
    direction.projectOnPlane(normal).normalize();
    const width = vector().crossVectors(direction, normal).normalize();
    const groomed = smooth(33, 67, abs(x)) * smooth(-111, -38, z);
    const size =
      (12.6 + 13.77 * weight + 2.1 * front) *
      (0.94 + 0.265 * signed()) *
      (1 - 0.21 * groomed) *
      (1 - 0.42 * front * smooth(79, 58, y));
    const high =
      (1.91 + 3.41 * weight + 1.68 * fringe) * (0.89 + 0.29 * signed()) * (1 - 0.32 * groomed);
    const curve = (1.98 + 3.71 * weight) * (0.89 + 0.32 * signed());
    const phase = wave * 1.93 + 0.7 * signed() + 1.6;
    const curl = 3.37 + 1.94 * rnd();
    const root = position.clone().addScaledVector(normal, -0.33);
    const points = [];
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const travel = size * t * (1 - 0.081 * sin(t * curl + phase));
      const lift = high * (sin(2.63 * t) + 0.34 * t + 0.19 * sin(5 * t)) - 0.0041 * travel * travel;
      const sweep = curve * (sin(t * curl + phase) - sin(phase)) * (0.41 + 0.71 * t);
      points.push(
        root
          .clone()
          .addScaledVector(direction, travel)
          .addScaledVector(normal, lift)
          .addScaledVector(width, sweep),
      );
    }
    locks.push({ points, normal: normal.clone(), wisp: false, weight: Math.min(1.36, size / 27) });
  }

  for (const [x, drop, dx, bend] of [
    [-49, 10, -3, -1],
    [-45, 15, 0, 1],
    [-41, 11, 5, 1],
    [-37, 15, 2, 1],
    [-34, 14, 1, 1],
    [-32, 14, -1, -1],
    [-28, 10, -4, -1],
    [-24, 23, -4, -1],
    [-20, 19, -4, -1],
    [-17, 17, -5, -1],
    [-11, 25, -6, 1],
    [-9, 27, -7, 1],
    [-4, 17, -7, 1],
    [6, 23, -4, -1],
    [9, 26, -5, -1],
    [15, 9, -1, 1],
    [19, 17, -6, 1],
    [22, 19, -5, 1],
    [27, 16, -7, 1],
    [33, 25, -3, 1],
    [36, 21, -2, 1],
    [42, 18, -1, -1],
    [47, 11, -2, -1],
  ]) {
    const y = 71.11 + rnd() * 3.4;
    const seed = surface.front(x, y);
    if (!seed) continue;
    surface.sample(seed, position, surface.rest);
    surface.normal(seed, normal);
    const points = [position.clone()];
    const turn = 0.51 + 0.49 * cos(0.51 * x + 0.174 * y);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const arc = t * t * t;
      const px =
        x +
        (dx - 3.05) * t +
        bend * ((4.42 + turn * 1.85) * sin((4.42 + 1.42 * turn) * t) + 2.12 * sin(2.06 * t));
      const py =
        y - (0.78 * drop + 0.84) * t + 1.54 * sin(4.25 * t) + (5.5 * turn + 0.82) * arc * arc;
      const point = surface.front(px, py);
      const loc = point ? surface.sample(point, vector(), surface.rest) : position.clone();
      loc.z += 6.81 * sin(t * 3.19) + 3.84 * t;
      points.push(loc);
    }
    locks.push({ points, weight: 0.94 + 0.34 * rnd(), normal: normal.clone(), wisp: true });
  }

  const fringe = [
    [
      [-34, 70],
      [-36, 61],
      [-32, 56],
      [-38, 49],
      [-36, 44],
    ],
    [
      [-24, 69],
      [-27, 64],
      [-25, 57],
      [-28, 50],
      [-24, 45],
    ],
    [
      [-13, 69],
      [-17, 57],
      [-21, 52],
      [-19, 46],
      [-21, 41],
    ],
    [
      [-1, 70],
      [-3, 59],
      [-14, 49],
      [-14, 41],
      [-9, 36],
    ],
    [
      [5, 68],
      [0, 59],
      [-10, 48],
      [-8, 39],
      [-4, 38],
    ],
    [
      [10, 70],
      [8, 57],
      [14, 47],
      [14, 39],
      [9, 36],
    ],
    [
      [19, 68],
      [23, 59],
      [24, 49],
      [20, 45],
      [16, 47],
    ],
    [
      [29, 70],
      [34, 59],
      [33, 51],
      [27, 41],
      [22, 43],
    ],
    [
      [34, 69],
      [38, 57],
      [36, 49],
      [32, 45],
      [32, 41],
    ],
    [
      [42, 69],
      [46, 59],
      [43, 49],
      [40, 47],
      [38, 49],
    ],
  ];
  for (const path of fringe) {
    const [x, y] = path[0];
    const seed = surface.front(x, y);
    if (!seed) continue;
    surface.normal(seed, normal);
    const outline = new T.CatmullRomCurve3(path.map(([u, v]) => vector().set(u, v, 0)));
    const points = outline.getSpacedPoints(steps).map(({ x, y }, j) => {
      const t = j / steps;
      const anchor = surface.front(x, y) ?? seed;
      const point = surface.sample(anchor, vector(), surface.rest);
      point.z += 8.2 * sin(t * 3.07) + 2.28 * t;
      return point;
    });
    locks.push({ points, weight: 1.08, normal: normal.clone(), wisp: true });
  }
  return locks;
}

export function weave(locks: Lock[]) {
  const PI = Math.PI;
  const rnd = randomStream(33751),
    signed = () => rnd() * 2 - 1;
  const buffer = new Float32Array((steps + 1) * 4 * locks.length);
  const feature: number[] = [],
    spread: number[] = [],
    coat: number[] = [];
  for (let i = 0; i < locks.length; i++) {
    const l = locks[i],
      n = l.normal;
    for (let k = 0; k <= steps; k++) {
      const j = (i * (steps + 1) + k) * 4;
      l.points[k].toArray(buffer, j);
      buffer[j + 3] = l.weight;
    }
    const stray = l.wisp;
    const fibers = stray ? Math.round(4 + rnd() * 7) : Math.round(13 + 8 * rnd());
    const clump = 0.52 + 0.9 * rnd();
    for (let f = 0; f < fibers; f++) {
      const a = rnd() * 2 * PI;
      const r = Math.sqrt(rnd()) * (stray ? 0.94 : 1.87) * (f === 0 ? 1.94 : 1);
      spread.push(cos(a) * r, sin(a) * r, signed() * 1.21, f === 1 ? 1.58 : 0.096 + 0.36 * rnd());

      if (f === 2) spread.fill(0, spread.length - 4);
      feature.push(
        i,
        f === 0 && !stray ? 1 : 0,
        f === 0 ? 0.092 : 0.121 + 0.061 * rnd(),
        (0.51 + 0.78 * rnd()) * clump,
      );
      coat.push(n.x, n.y, n.z, rnd() * 6.283);
    }
  }

  const frame = new Uint8Array(buffer.length);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    across = new T.Vector3();
  function transport() {
    for (let row = 0; row < locks.length; row++) {
      const origin = 4 * row * (steps + 1);
      const normal = locks[row].normal;
      for (let k = 0; k <= steps; k++) {
        const offset = origin + 4 * k;
        a.fromArray(buffer, k ? offset - 4 : offset);
        b.fromArray(buffer, k < steps ? offset + 4 : offset)
          .sub(a)
          .normalize();
        if (k === 0) across.crossVectors(normal, b);
        else across.addScaledVector(b, -across.dot(b));
        if (across.lengthSq() < 1e-7)
          across.set(Math.abs(b.y) > 0.97 ? 1 : 0, Math.abs(b.y) > 0.97 ? 0 : 1, 0).cross(b);
        across.normalize();
        frame[offset] = Math.round(127.5 * (1 + across.x));
        frame[offset + 1] = Math.round(127.5 * (1 + across.y));
        frame[offset + 2] = Math.round(127.5 * (1 + across.z));
      }
    }
  }
  return { buffer, feature, spread, coat, frame, transport };
}

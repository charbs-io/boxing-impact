import * as T from "three";
import { bell } from "../physics/layers.ts";
import { smooth, end, start } from "../physics/motion.ts";
import type { Face, Volume } from "../physics/model.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Drop } from "./drops.ts";
import { sites, lesion } from "./contact.ts";
import { nextExample, type Example } from "./fracture.ts";
import type { Track } from "./track.ts";

export type History = {
  count: number;
  example?: Example;
  settling?: { from: Float32Array; dose: Float32Array; ms: number; peak: number; release: number };
  trauma: Float32Array;
  disruption: Float32Array;
  flow: Float32Array;
  transfer: Float32Array;
  shift: Float32Array;

  scuff: Float32Array;

  smear: Float32Array;
  runoff?: Float32Array;
  airborne?: Drop[];
  moisture?: Float32Array;
  imprint?: Float32Array;
};
export const fresh = (): History => ({
  count: 0,
  trauma: new Float32Array(sites),
  disruption: new Float32Array(sites),
  flow: new Float32Array(sites),
  transfer: new Float32Array(2),
  shift: new Float32Array(16),
  scuff: new Float32Array(sites),
  smear: new Float32Array(sites),
});

const cuts = [1.095, 1.92, 0.8, 0.94, Infinity];

const settledAt = 280;
export function bleeding(region: number, amount: number) {
  const cut = cuts[region >> 1];
  return isFinite(cut) ? smooth(cut, cut + 0.68, amount) : 0;
}

function origin(base: History, track: Track, i: number, axis: number) {
  const prior = base.disruption[i];
  const k = 2 * i + axis;
  if (bleeding(i, prior) > 0) return base.shift[k];
  const dose = track.patch.opening[i];
  return (base.shift[k] * prior + track.patch.shift[k] * dose) / Math.max(0.000001, prior + dose);
}
function wound(base: History, track: Track, i: number, t: number) {
  const prior = base.disruption[i];
  const extra = track.patch.opening[i] * (1 + 0.174 * smooth(0.35, 2, base.trauma[i]));
  const damage = Math.min(4, prior + extra * smooth(-1, track.peak + 6, t));
  const old = bleeding(i, prior);
  const age = t - track.peak;

  const blood = old + (bleeding(i, damage) - old) * smooth(4, 89, age);
  const speed = [0.00031, 0.00018, 0.00051, 0.00033, 0][i >> 1];
  const run = Math.min(
    1,
    base.flow[i] +
      speed * (Math.min(t, 0) - start) * old +
      speed *
        (1 + track.patch.dose[i] * 0.32) *
        (Math.max(0, t) * old + Math.max(0, age - 43) * (blood - old)),
  );
  return { damage, blood, run };
}

export function contactStain(track: Track, history: History, t: number) {
  const side = Number(track.strike.side === 1);
  let stain = history.transfer[side];
  for (let i = 0; i < sites; i++) {
    const dose = track.patch.dose[i];
    if (!dose) continue;
    const wet = wound(history, track, i, Math.min(t, track.release)).blood;
    const reach = smooth(0.037, 0.43, dose) * smooth(0, track.peak, t);
    stain = Math.max(stain, wet * reach);
  }
  return stain;
}
export function advance(base: History, track: Track, moisture?: Float32Array, at = end): History {
  const next = fresh();
  next.count = base.count + 1;
  next.example = nextExample(base, track);
  next.moisture = moisture;

  if (at < settledAt)
    next.settling = {
      from: base.trauma,
      dose: track.patch.dose,
      ms: at,
      peak: track.peak,
      release: track.release,
    };
  next.imprint = track.patch.imprint.map((w, i) => Math.min(10, w + (base.imprint?.[i] ?? 0)));
  next.transfer.set(base.transfer);
  for (let i = 0; i < sites; i++) {
    next.scuff[i] = Math.min(4, (base.scuff?.[i] ?? 0) + scrape(track, i));
    next.smear[i] = Math.min(3, (base.smear?.[i] ?? 0) + wipe(base, track, i));
  }
  next.transfer[Number(track.strike.side === 1)] = contactStain(track, base, at);
  for (let i = 0; i < sites; i++) {
    next.trauma[i] = Math.min(5, base.trauma[i] + track.patch.dose[i]);
    const current = wound(base, track, i, at);
    next.disruption[i] = current.damage;
    next.flow[i] = current.run;
    if (i < 8) for (let j = 0; j < 2; j++) next.shift[2 * i + j] = origin(base, track, i, j);
  }
  return next;
}

export function footprint(count: number, volume: Volume, track: Track, base: History) {
  const result = new Float32Array(4 * count);
  const { active, bind, weights } = volume;
  const { first, last, imprint } = track.patch;
  for (let i = 0; i < active.length; i++) {
    const k = 4 * active[i];
    for (let j = i * 8; j < i * 8 + 8; j++) {
      const q = bind[j],
        weight = weights[j];
      const prior = base.imprint?.[q] ?? 0;
      const added = Math.min(10 - prior, imprint[q]) * weight;
      result[k] += weight * prior;
      result[k + 1] += added;
      result[k + 2] += added * first[q];
      result[k + 3] += added * last[q];
    }
  }
  return result;
}

function scrape(track: Track, i: number) {
  const dose = track.patch.dose[i];
  if (!dose) return 0;
  const rub = track.patch.rubbing?.[i] ?? 0;
  return dose * (0.04 + 0.62 * smooth(0.12, 0.3, rub));
}
function wipe(base: History, track: Track, i: number) {
  const dose = track.patch.dose[i];
  if (!dose) return 0;
  let open = 0;
  for (let j = 0; j < 8; j++)
    open = Math.max(open, bleeding(j, base.disruption[j]) * (j >> 1 === i >> 1 ? 1 : 0.45));
  const leather = base.transfer[Number(track.strike.side === 1)];
  return dose * (1.3 * open + 0.8 * leather);
}
function colourRamp(t: number, peak: number, release: number) {
  return 0.08 * smooth(peak, release, t) + 0.92 * smooth(release, release + 156, t);
}
const fillRamp = (t: number, release: number) => smooth(release + 12, settledAt, t);
export function damage(
  face: Face,
  marks: T.Vector4[],
  shift = Array.from({ length: 8 }, () => new T.Vector2()),
  injury = Array.from({ length: sites }, () => new T.Vector4()),
  smears: number[] = new Array(sites).fill(0),
) {
  const lips = [lesion(0), lesion(1)];
  const lipPoints: number[] = [];

  const nose: number[] = [];
  const deviation = { x: 0, sink: 0 };

  const coordinates: number[] = [],
    vectors: number[] = [];
  for (let i = 0; i < face.count; i++) {
    const k = i * 7,
      x = face.skin[k],
      y = face.skin[k + 1],
      z = face.skin[k + 2];
    if (z < -47 || y > 44 || y < -124) continue;
    const a = Math.abs(x),
      sign = Math.sign(x),
      front = smooth(-4, 15, z);
    const mouth = smooth(11, 27, z + 0.017 * a * a);
    const edge = face.skin[k + 3];
    if (a < 24 && y > -84 && y < -70 && mouth > 0.59) lipPoints.push(i);
    const side = smooth(-8, 8, x);
    function field(region: number, u: number, v: number, w: number) {
      if (u * u + v * v + w * w < 0.001) return;
      coordinates.push(i * 3, region * 2);
      vectors.push(side, u, v, w);
    }
    const upper = bell((a - 11) / 13, (y + 67) / 6.7) * mouth * (1 - edge);
    const lower = bell((a - 10) / 16, (y + 79) / 6.6) * mouth * edge;
    field(
      0,
      sign * 0.84 * (upper + lower),
      upper * 1.42 - lower * 1.71,
      3.32 * upper + 4.46 * lower,
    );
    const cheek = bell((a - 45) / 22, (y + 29) / 18) * smooth(-29, 5, z);
    const mound = bell((a - 48) / 19, (y + 48) / 22) * smooth(-44, -8, z);

    const knot = bell((a - 47) / 11, (y + 31) / 10) * smooth(-20, 6, z);
    field(
      1,
      sign * (2.7 * cheek + 2.2 * mound + 1.9 * knot),
      2.05 * cheek - 0.62 * mound + 0.7 * knot,
      4.5 * cheek + 3.2 * mound + 3.1 * knot,
    );
    const tip = bell((a - 10) / 10, (y + 34) / 18) * smooth(14, 31, z);

    const dorsum = bell((a - 7) / 9, (y + 14) / 15) * smooth(8, 22, z);
    field(2, sign * (1.43 * tip + 1.7 * dorsum), -0.49 * tip, 1.038 * tip + 1.5 * dorsum);

    const pyramid =
      Math.exp(-((a / 15) ** 2)) * smooth(9, -30, y) * smooth(-53, -41, y) * smooth(8, 26, z);
    if (pyramid > 0.01) nose.push(i, pyramid);
    const eye = bell((a - 34) / 16, (y + 12.75) / 7.6) * smooth(-4, 7, z);
    const brow = bell((a - 36) / 18, (y - 9) / 9) * front;

    const bag = bell((a - 33) / 14, (y + 17.5) / 5.2) * smooth(-4, 9, z);
    const hood = bell((a - 33) / 15, (y - 2.5) / 4.2) * smooth(-2, 9, z);
    const egg = bell((a - 40) / 12, (y - 9.5) / 6.5) * front;
    field(
      3,
      sign * (1.2 * eye + 0.9 * egg),
      1.05 * eye - 1.1 * brow + 0.9 * bag - 1.2 * hood + 0.8 * egg,
      4.9 * eye + 4.1 * brow + 2.6 * bag + 2.4 * hood + 4.2 * egg,
    );
    const chin = bell((a - 39) / 31, (y + 95) / 16) * smooth(-44, -3, z);
    field(4, sign * 2.51 * chin, -1.41 * chin, 1.92 * chin);
  }
  const index = new Uint16Array(coordinates),
    values = new Float32Array(vectors);
  const swelling = new Float32Array(sites);
  const apply = (p: Float32Array) => {
    for (let i = 0; i < index.length; i += 2) {
      const k = index[i],
        region = index[i + 1],
        o = 2 * i;
      const a = swelling[region],
        s = a + (swelling[region + 1] - a) * values[o];
      p[k] += values[o + 1] * s;
      p[k + 1] += values[o + 2] * s;
      p[k + 2] += values[o + 3] * s;
    }
    if (deviation.x || deviation.sink)
      for (let i = 0; i < nose.length; i += 2) {
        const k = 3 * nose[i];
        p[k] += deviation.x * nose[i + 1];
        p[k + 2] -= deviation.sink * nose[i + 1];
      }

    if (marks[0].z || marks[1].z)
      for (const i of lipPoints) {
        const x = face.skin[i * 7],
          y = face.skin[i * 7 + 1],
          k = x < 0 ? 0 : 1;
        const dh = y - lips[k][1] - shift[k].y;
        const dx = Math.abs(x) - lips[k][0] - shift[k].x + 0.21 * (dh - 1.8);
        const amount = marks[k].z * bell(0, dh / 3.84);
        p[3 * i] += Math.sign(x) * 0.36 * dx * bell(dx / 1.67, 0) * amount;
        p[3 * i + 2] +=
          (0.31 * bell((Math.abs(dx) - 1.48) / 1.18, 0) - 0.61 * bell(dx / 1.03, 0)) * amount;
      }
  };
  function pose(
    f: Snapshot,
    track: Track,
    t: number,
    base: History,
    enabled: boolean,
    later = false,
  ) {
    const release = colourRamp(t, track.peak, track.release);
    const relax = fillRamp(t, track.release);
    const prior = base.settling;
    const time = prior ? prior.ms + t - start : settledAt;
    const finish = prior && time < settledAt ? prior : undefined;
    const tint = finish ? colourRamp(time, finish.peak, finish.release) : 1;
    const fill = finish ? fillRamp(time, finish.release) : 1;
    const load = new Float32Array(sites);
    for (let i = 0; i < sites; i++) {
      if (!enabled) {
        marks[i].set(0, 0, 0, 0);
        injury[i].set(0, 0, 0, 0);
        smears[i] = 0;
        swelling[i] = 0;
        continue;
      }
      const old = base.trauma[i],
        dose = track.patch.dose[i];
      const flushedBefore = finish ? finish.from[i] + finish.dose[i] * tint : old;
      const accumulatedBefore = finish ? finish.from[i] + finish.dose[i] * fill : old;
      const flushed = 1 - Math.exp(-0.84 * Math.min(5, flushedBefore + dose * release));
      const accumulated = Math.min(5, accumulatedBefore + dose * relax);
      load[i] = accumulated;

      const bruised = later
        ? 1 - Math.exp(-1.07 * accumulated)
        : 0.27 * (1 - Math.exp(-0.36 * accumulated)) + 0.26 * smooth(1.55, 4.6, accumulated);
      const { blood, run } = wound(base, track, i, t);
      if (i < 8) shift[i].set(origin(base, track, i, 0), origin(base, track, i, 1));
      marks[i].set(flushed, bruised, blood, run);
      swelling[i] = later
        ? 1 - Math.exp(-0.77 * accumulated)
        : 0.7 * (1 - Math.exp(-0.32 * accumulated));

      const edema = (later ? 1 : 0.8) * (1 - Math.exp(-0.62 * accumulated));
      const graze =
        (base.scuff?.[i] ?? 0) + scrape(track, i) * smooth(track.peak, track.release + 30, t);
      const abrasion = 1 - Math.exp(-1.1 * graze);

      const maturity = later
        ? smooth(0.5, 3.2, accumulated) * (0.35 + 0.23 * smooth(0, 4, accumulated))
        : 0;
      const clot = smooth(0.12, 0.85, base.flow[i]) * (later ? 1 : 0.7);
      injury[i].set(edema, abrasion, maturity, clot);
      const wiped =
        (base.smear?.[i] ?? 0) + wipe(base, track, i) * smooth(track.peak - 4, track.release, t);
      smears[i] = 1 - Math.exp(-0.75 * wiped);
    }

    const displaced = (i: number) => smooth(2, 4.3, load[i]);
    deviation.x = 5.4 * (displaced(4) - displaced(5));
    deviation.sink = 1.5 * Math.max(displaced(4), displaced(5));
    const protection = (blink: number, left: number) => {
      const pinch = 0.58 * swelling[6 + left] + 0.15 * swelling[2 + left];
      return blink + pinch * (1 - blink);
    };
    f.blinkL = protection(f.blinkL, 0);
    f.blinkR = protection(f.blinkR, 1);
  }
  return {
    pose,
    apply,

    state: {
      marks,
      injury,
      shift,
      swelling,

      get deviation() {
        return deviation.x;
      },
    },
  };
}
export type Injuries = ReturnType<typeof damage>["state"];

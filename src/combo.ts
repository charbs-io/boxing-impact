import { end, smooth, start, type Pose, type V } from "../physics/motion.ts";
import { Track, type Strike } from "./track.ts";
import { continueHair } from "./fibres.ts";
import { handoff } from "./guard.ts";
import { joinExpressions } from "./expressions.ts";
import { withPosture } from "./stance.ts";

function unit(i: number, stream: number) {
  let n = Math.imul(i + 1, 0x83a64b) + Math.imul(stream + 13, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export type Tempo = 0 | 1 | 2;
export function combination(
  index: number,
  power: number,
  lead: number,
  guard: boolean,
  round = 0,
  tempo: Tempo = 1,
) {
  const seed = round * 7919 + 29;

  const bar = seed + Math.floor(index / 8);
  const split = 3 + Math.floor(3 * unit(bar, 1));
  const beat = index % 8;
  const slot = beat < split ? beat : beat - split;
  const beats = beat < split ? split : 8 - split;
  const i = seed * 379 + index;
  const draw = (n: number) => unit(i, n);
  const final = slot === beats - 1;
  const alternate = beats > 3 && unit(i - slot, 11) < 0.31 && index - slot > 0;
  const repeat = alternate && slot === 2;
  const side = lead * (index % 2 ? -1 : 1) * (alternate && slot >= 2 ? -1 : 1);
  const opening = [0, 2, 4, 1, 3][round % 5];
  const type =
    index === 0
      ? opening
      : !round && index < 3
        ? index
        : slot === 0
          ? [0, 0, 1, 2, 3, 4][Math.floor(6 * draw(3))]
          : slot === 1
            ? [1, 2, 1, 3, 4][Math.floor(5 * draw(2))]
            : final
              ? [2, 3, 1, 4][Math.floor(4 * draw(6))]
              : [0, 1, 2, 4, 3][Math.floor(5 * draw(0))];
  const themes = [
    [1, 2, 0, 1, 0],
    [0, 1, 2, 1, 3],
    [1, 1, 0, 4, 3],
    [3, 2, 1, 0, 1],
    [4, 0, 4, 1, 0],
  ];
  const shot = !round && index < 3 ? [1, 0, 1][index] : themes[type][Math.floor(draw(8) * 5)];
  const accent = final
    ? 0.98 + 0.02 * draw(1)
    : type === 0
      ? 0.67 + draw(1) * 0.17
      : 0.83 + 0.17 * draw(1);
  const strength = Math.min(power, Math.max(10, Math.round((power * accent) / 5) * 5));
  const interval =
    [238, 162, 134][tempo] +
    [54, 58, 42][tempo] * draw(5) +
    (final ? [30, 80, 84][tempo] : 0) +
    (type === 0 ? -10 : type === 3 ? 14 : 0) +
    (repeat ? 24 : 0);

  const recovery = Math.min(318, Math.max(134, 2 * Math.round(interval / 2)));
  const strike: Strike = {
    shot,
    type,
    side,
    strength,
    guard,
    take: 1 + Math.floor(draw(22) * 65534),
  };
  return { strike, recovery };
}

export class Sequence {
  count = 5;
  index = 0;
  power = 75;
  lead = 1;
  guard = true;
  round = 0;
  tempo: Tempo = 1;
  start(hit: Strike, count: number, round = 0, tempo: Tempo = 1) {
    this.round = round;
    this.tempo = tempo;
    this.index = 0;
    this.count = count;
    this.lead = hit.side;
    this.power = hit.strength;
    this.guard = hit.guard !== false;
    return this.step(0).strike;
  }
  step(offset = 0) {
    return combination(
      this.index + offset,
      this.power,
      this.lead,
      this.guard,
      this.round,
      this.tempo,
    );
  }
  get last() {
    return this.index + 1 >= this.count;
  }
  get end() {
    return this.last ? end : this.step().recovery;
  }
  next() {
    this.index++;
    return this.step().strike;
  }
}

export function overlap(current: Track, previous: Track, exit: number) {
  const tr = new Track(current);
  tr.frames = current.frames.slice();
  tr.overlap = true;
  tr.motion = joinExpressions(current.motion, previous.motion, exit);
  tr.handoff = handoff(previous, exit, current.strike.side !== previous.strike.side);
  tr.hair = continueHair(current.hair, previous.hair, exit);
  const old = previous.at(exit),
    prior = previous.at(exit - 1);
  const window = 226;
  for (let t = start; t < start + window; t++) {
    const u = (t - start) / window;
    const fall = (1 - u) ** 2;
    const cycle = fall * (1 + 2 * u);
    const momentum = window * u * fall * Math.exp(-2.1 * u);
    const raw = current.at(t);
    const next = {} as Pose;
    for (const key of ["head", "rotation", "body", "turn"] as const) {
      next[key] = raw[key].map(
        (v, j) => v + cycle * old[key][j] + momentum * (old[key][j] - prior[key][j]),
      ) as V;
    }
    const f = withPosture(raw, next, t, current.release);
    if (t < 0) {
      const residual = previous.at(exit + t - start);

      if (exit + t - start < 195) {
        f.disp = residual.disp;
        f.local = residual.local;
        for (const k of ["jaw", "jawX", "jawYaw"] as const) f[k] = residual[k];
      }
      const refix = 1 - smooth(start, -20, t);
      f.gazeY += (residual.gazeY + 0.086 * (f.side - residual.side) - f.gazeY) * refix;
      f.gazeX += (residual.gazeX - f.gazeX) * refix;
    }

    f.effortSide += (old.effortSide - f.effortSide) * (1 - smooth(start + 7, 15, t));
    const fade = 1 - smooth(start, 78, t);
    for (const key of ["blinkL", "blinkR", "brace", "grimace", "tension", "purse"] as const) {
      const residual = previous.at(exit + t - start)[key];
      f[key] += residual * fade * (1 - f[key]);
    }
    tr.frames[t - start] = f;
  }
  return tr;
}

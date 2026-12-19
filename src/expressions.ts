import { clamp, smooth, start } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Face } from "../physics/model.ts";
import type { Strike, Track } from "./track.ts";

const ids = [4, 16, 20, 21, 23, 27, 33, 35, 41, 42, 57, 58, 59, 62];
const channels = ids.length;

export function expressionTrack(frames: Snapshot[], strike: Strike, release: number) {
  const out = new Float32Array(frames.length * channels);
  const { side, strength, shot, type, take = 0 } = strike;
  const weight = Math.sqrt(strength / 100);
  const mouth = shot === 0,
    cheek = shot === 1,
    nose = shot === 2,
    eye = shot === 3;
  const sweep = [0.22, 0.45, 1, 0.82, 0.34][type];
  const manner = Math.sin(1.39 * take + type * 2.81);
  const bite = Math.cos(3.27 * take - type * 0.71);
  const guard = strike.guard !== false;
  for (let i = 0; i < frames.length; i++) {
    const t = start + i,
      f = frames[i];
    const blink = (f.blinkL + f.blinkR) * 0.5;
    const prepare = 1 - smooth(-7, 21, t);
    const inhale = smooth(release + 8, 109 + 19 * manner, t);
    const jaw = smooth(0, 0.052, f.jaw);
    const react = f.grimace;
    const wince = Math.min(1, 0.61 * f.brace + 0.47 * react) * (0.32 + 0.68 * blink);
    const firm = (0.18 + 0.82 * weight) * prepare;
    const turn = react * sweep * (0.4 + 0.6 * weight) * (mouth ? 0.25 : cheek ? 0.21 : 0.13);
    const j = i * channels;
    out[j] = (0.38 * jaw + 0.29 * react) * inhale;
    out[j + 1] = react * ((nose ? 0.7 : mouth ? 0.53 : 0.41) + 0.082 * manner);
    out[j + 2] = 0.43 * f.brace + 0.16 * react;
    out[j + 3] = (0.69 * blink + 0.61 * f.purse) * firm * (guard ? 1 : 0.8);
    out[j + 4] = (0.065 + 0.075 * weight + (mouth ? 0.051 : 0)) * f.purse * prepare;
    out[j + 5] = wince * ((eye ? 1 : 0.86) + 0.08 * bite);
    out[j + 6] = f.tension * (0.6 + (shot === 4 ? 0.3 : 0.11) + 0.12 * bite);
    out[j + 7] = f.purse * (0.27 + 0.07 * manner) * (1 - prepare);
    out[j + 8] = side > 0 ? turn : 0;
    out[j + 9] = side < 0 ? turn : 0;
    out[j + 10] = 0.145 * firm * (0.43 * blink + 0.8 * f.purse);

    const air =
      (cheek ? 0.22 : mouth ? 0.15 : 0.04) *
      sweep *
      weight *
      blink *
      (1 - jaw) *
      (1 - smooth(5, release + 14, t));
    out[j + 11] = side > 0 ? air : 0;
    out[j + 12] = side < 0 ? air : 0;
    out[j + 13] = (0.32 + 0.15 * bite) * react * inhale;
  }
  return out;
}

export function joinExpressions(next: Float32Array, prior: Float32Array, exit: number) {
  const joined = next.slice();
  for (let t = start; t < 78; t++) {
    const prev = (exit + t - 2 * start) * channels;
    if (prev >= prior.length) break;
    const fade = 1 - smooth(start, 78, t);
    for (let j = 0; j < channels; j++) {
      const k = (t - start) * channels + j;
      const incoming = next[k];
      joined[k] += prior[prev + j] * fade * (1 - incoming);
    }
  }
  return joined;
}

type Channel = { index: Uint16Array; xyz: Int16Array };

export function expressionRig(face: Face, data: ArrayBuffer) {
  const [magic, count, total, steps, scale] = new Uint32Array(data, 0, 5);
  if (magic !== 0x31544341 || count !== face.count || total !== channels || steps !== 8 || !scale)
    throw Error("Expression data does not match this sculpt");
  const curves = new Float32Array(data, 20, 4 * 33);
  let offset = 20 + curves.byteLength;
  const influence = new Float32Array(face.count);
  const fields: Channel[] = ids.map((expected) => {
    const [id, n] = new Uint32Array(data, offset, 2);
    if (id !== expected || !n || n > face.count) throw Error("Invalid expression " + id);
    const index = new Uint16Array(data, offset + 8, n);
    const xyz = new Int16Array(data, offset + 8 + 2 * n, 3 * n * steps);
    offset = (offset + 8 + index.byteLength + xyz.byteLength + 3) & ~3;
    for (const i of index) {
      if (i >= face.count) throw Error("Expression outside cage");
      influence[i] = 1;
    }
    return { index, xyz };
  });
  if (offset !== data.byteLength) throw Error("Incomplete motion bank");
  const active = Uint16Array.from(influence.keys()).filter((i) => influence[i] > 0);
  const sum = new Float32Array(face.count * 3);
  for (const i of active) influence[i] = Math.tanh(face.skin[i * 7] / 23);

  function curve(row: number, u: number) {
    const s = clamp(u) * 32,
      i = Math.min(31, Math.floor(s)),
      k = row * 33 + i;
    return curves[k] + (curves[k + 1] - curves[k]) * (s - i);
  }

  function lid(value: number, side: number, t: number) {
    if (value <= 0 || value >= 1) return value;
    const phase = 0.5 + Math.sin(Math.asin(2 * value - 1) / 3);
    const row = side < 0 ? 0 : 2;
    const opening = curve(row + 1, phase);
    const closing = curve(row, phase);
    const onset = smooth(start + 1, -48, t) * (1 - smooth(1, 25, t));
    return 0.26 * value + 0.74 * (opening + (closing - opening) * onset);
  }

  function accumulate({ index, xyz }: Channel, level: number) {
    if (level <= 0) return;
    const pos = Math.min(1, level) * steps;
    const k = Math.min(steps - 1, Math.floor(pos));
    const u = pos - k,
      v = 1 - u;
    const stride = 3 * index.length;
    let a = Math.max(0, k - 2) * stride,
      b = Math.max(0, k - 1) * stride;
    let c = k * stride,
      d = Math.min(k + 1, steps - 1) * stride;
    const wa = k < 2 ? 0 : (-0.5 * u * v * v) / scale;
    const wb = k < 1 ? 0 : (1 - u * u * (2.5 - 1.5 * u)) / scale;
    const wc = (u * (0.5 + u * (2 - 1.5 * u))) / scale;
    const wd = (-0.5 * u * u * v) / scale;
    for (let j = 0; j < index.length; j++) {
      const i = 3 * index[j];
      for (let l = i; l < i + 3; l++)
        sum[l] += wa * xyz[a++] + wb * xyz[b++] + wc * xyz[c++] + wd * xyz[d++];
    }
  }

  function movement(track: Track, ms: number, effortSide: number) {
    const samples = track.motion;
    const time = Math.min(track.frames.length - 1, Math.max(0, ms - start));
    const i = Math.min(track.frames.length - 2, Math.floor(time));
    const mix = time - i;
    return (points: Float32Array, elastic: Float32Array) => {
      sum.fill(0);
      for (let j = 0; j < channels; j++) {
        const k = i * channels + j;
        accumulate(fields[j], samples[k] + mix * (samples[k + channels] - samples[k]));
      }
      for (let k = 0; k < active.length; k++) {
        const id = active[k],
          j = 3 * id;

        const d2 = elastic[j] ** 2 + elastic[j + 1] ** 2 + elastic[j + 2] ** 2;
        const side = 0.85 + 0.15 * effortSide * influence[id];

        const excursion = sum[j] ** 2 + sum[j + 1] ** 2 + sum[j + 2] ** 2;
        const gain = side / ((1 + 0.0625 * d2) * Math.sqrt(1 + excursion / 320));
        points[j] += gain * sum[j];
        points[j + 1] += gain * sum[j + 1];
        points[j + 2] += gain * sum[j + 2];
      }
    };
  }
  return { movement, lid };
}

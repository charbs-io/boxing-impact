import { bell } from "../physics/layers.ts";
import { clamp, smooth, start } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Face } from "../physics/model.ts";
import type { Strike, Track } from "./track.ts";

const channels = 6;

export function expressionTrack(frames: Snapshot[], strike: Strike, release: number) {
  const result = new Float32Array(frames.length * channels);
  const { side, type, strength, shot } = strike;
  const lateral = [0.12, 0.42, 1, 0.8, 0.28][type];
  const effort = Math.sqrt(strength / 100);
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const time = start + i;
    const j = i * channels;
    const recoil = frame.grimace * effort;
    const squeeze = (frame.blinkL + frame.blinkR) / 2;
    const breath = smooth(release, release + 42, time) * recoil;
    result[j] = frame.brace * (0.7 + 0.3 * squeeze) + 0.42 * recoil;
    result[j + 1] = recoil * (shot === 2 ? 1.25 : 1);
    result[j + 2] = recoil * lateral;
    result[j + 3] = -side * lateral * breath;
    result[j + 4] = frame.purse * (1 - 0.55 * clamp(frame.jaw / 0.06));
    result[j + 5] = breath * (0.55 + 0.45 * clamp(frame.jaw / 0.04));
  }
  return result;
}

export function joinExpressions(next: Float32Array, prior: Float32Array, exit: number) {
  const joined = next.slice();
  for (let i = 0; i < next.length; i += channels) {
    const previous = (exit - start) * channels + i;
    const mix = smooth(start, 40, start + i / channels);
    if (previous >= prior.length || mix === 1) break;
    for (let j = 0; j < channels; j++) {
      joined[i + j] = prior[previous + j] * (1 - mix) + next[i + j] * mix;
    }
  }
  return joined;
}

export function expressionRig(face: Face) {
  const regions: {
    index: number;
    side: number;
    lower: number;
    brow: number;
    cheek: number;
    nose: number;
    lips: number;
    corner: number;
  }[] = [];
  for (let i = 0; i < face.count; i++) {
    const j = i * 7;
    const x = face.skin[j];
    const y = face.skin[j + 1];
    const z = face.skin[j + 2];
    const a = Math.abs(x);
    if (z < -16 || y < -114 || y > 58) continue;
    const front = smooth(-16, 7, z);
    const brow = front * bell((a - 26) / 23, (y - 16) / 11) * smooth(4, 11, y);
    const cheek = front * bell((a - 37) / 21, (y + 31) / 19) * smooth(-8, -19, y);
    const nose = smooth(10, 29, z) * bell(a / 21, (y + 35) / 18);
    const lips = smooth(9, 24, z + 0.016 * x * x) * bell(a / 27, (y + 73) / 14);
    const corner = front * bell((a - 23) / 12, (y + 70) / 13);
    if (brow + cheek + nose + lips + corner < 0.001) continue;
    const lower = face.skin[j + 3];
    regions.push({ index: i * 3, side: Math.tanh(x / 18), lower, brow, cheek, nose, lips, corner });
  }

  function movement(track: Track, ms: number, effortSide: number) {
    const sample = Math.max(0, Math.min(track.frames.length - 1, ms - start));
    const frame = Math.min(track.frames.length - 2, Math.floor(sample));
    const mix = sample - frame;
    const read = (channel: number) => {
      const j = frame * channels + channel;
      return track.motion[j] * (1 - mix) + track.motion[j + channels] * mix;
    };
    const frown = read(0);
    const flare = read(1);
    const sweep = read(2);
    const pull = read(3);
    const purse = read(4);
    const breath = read(5);
    return (points: Float32Array, elastic: Float32Array) => {
      for (const { index: j, side, lower, brow, cheek, nose, lips, corner } of regions) {
        const compression = elastic[j] ** 2 + elastic[j + 1] ** 2 + elastic[j + 2] ** 2;
        const gain = (1 + 0.12 * side * effortSide) / (1 + 0.065 * compression);
        const lift = (1.35 * flare + 4.4 * sweep) * cheek;
        const pucker = lips * purse;
        points[j] +=
          gain *
          (pull * (2.4 * lips + 0.9 * corner) +
            side * (0.52 * flare * nose - 0.92 * brow * frown - 0.23 * lift - 1.25 * pucker));
        points[j + 1] +=
          gain *
          (lift -
            3.5 * brow * frown +
            2.85 * nose * flare +
            1.35 * corner * flare +
            (1 - 2 * lower) * lips * 0.85 * breath);
        points[j + 2] +=
          gain *
          (0.42 * lift -
            0.58 * nose * flare +
            1.65 * pucker +
            0.64 * brow * frown +
            0.68 * lips * breath -
            0.52 * corner * flare);
      }
    };
  }
  return { movement };
}

import { Quaternion, Vector3 } from "three";
import { end, skullMatrix, smooth, start, type Pose, type V } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Strike } from "./track.ts";

export function withPosture(
  raw: Snapshot,
  next: Pose,
  t: number,
  release: number,
  sweep = 0,
): Snapshot {
  const frame = { ...raw, ...next };
  const free =
    1 - smooth(start + 8, -7, t) + smooth(release + 7 - 6 * sweep, release + 94 - 24 * sweep, t);
  if (free > 0) {
    const relative = skullMatrix(next).invert().multiply(skullMatrix(raw));
    const correction = new Quaternion().setFromRotationMatrix(relative);
    const center = new Vector3(...raw.center);
    frame.center = center.clone().lerp(center.applyMatrix4(relative), free).toArray();
    frame.wrist = raw.wrist.clone().slerp(raw.wrist.clone().premultiply(correction), free);
  }
  frame.gazeY -= (next.rotation[1] - raw.rotation[1]) * 0.63;
  frame.gazeX -= (next.rotation[0] - raw.rotation[0]) * 0.49;
  return frame;
}

export const returnFrom = 58,
  returnRate = 0.42;

export function stance(
  frames: Snapshot[],
  strike: Strike,
  release: number,
  contactHeight: number,
  lateral: number,
) {
  const { side, type, take = 0 } = strike;
  const sign = Math.sin(take * 4.31 + type * 1.89 + 0.72);
  const rise = Math.cos(take * 2.62 - type * 1.294);
  const recoil = frames[78 - start];
  const energy = Math.min(1, Math.hypot(...recoil.head) / 66);
  const flex = (strike.strength / 100) ** 0.68;
  const braceAt = -12 + 7 * rise;
  const weave = side * (0.7 * sign + 0.48);

  const whipScale = energy ** 0.85 * (0.45 + 0.55 * flex);
  const contactY = frames[10 - start].center[1];
  const lever = Math.max(-1, Math.min(1, (contactY + 64) / 46));
  const swing = Math.sign(recoil.rotation[1]) || -side;

  const oblique = smooth(0.55, 0.91, Math.abs(lateral)) * smooth(-7, -38, contactHeight);

  const lateralPass =
    oblique * smooth(0.72, 0.91, Math.abs(lateral)) * smooth(-92, -61, contactHeight);
  const yawFrom = (yaw: number, whip: number, progress: number) =>
    yaw * (1 + (0.72 - 0.16 * lateralPass) * whip) +
    0.31 * oblique * whip * progress * Math.tanh(5 * yaw);
  const excursion = Math.abs(yawFrom(recoil.rotation[1], whipScale, 1));
  const carry =
    lateralPass *
    swing *
    Math.max(0, 1.61 - excursion) *
    (1 - Math.exp(-((excursion / 0.75) ** 2)));

  const rigid = frames.map(({ head, rotation, body, turn }) => ({ head, rotation, body, turn }));
  const mix = (a: V, b: V, u: number): V => [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ];
  let held = start + 1;
  for (let t = start + 1; t <= end; t++) {
    const at = Math.min(end, held);
    held += 1 - (1 - returnRate) * smooth(returnFrom, returnFrom + 60, t);
    const i = Math.min(end - start - 1, Math.floor(at) - start),
      u = at - start - i;
    const g = {
      head: mix(rigid[i].head, rigid[i + 1].head, u),
      rotation: mix(rigid[i].rotation, rigid[i + 1].rotation, u),
      body: mix(rigid[i].body, rigid[i + 1].body, u),
      turn: mix(rigid[i].turn, rigid[i + 1].turn, u),
    };
    const f = frames[t - start];
    const whip = whipScale * smooth(0, 11, t);
    const roll =
      oblique *
      whipScale *
      smooth(0, Math.max(22, release - 2), t) *
      (1 - smooth(release, release + 53, t));

    const yaw = yawFrom(g.rotation[1], whip, smooth(9, release + 43, t));
    const glide = smooth(release + 8, release + 77, t) * (1 - smooth(107, 285, t));
    const pivot = lateralPass * smooth(6, release + 53, t) * (1 - smooth(130, end, t));
    const shoulders =
      lateralPass *
      swing *
      Math.min(0.42, 0.33 * excursion ** 1.5) *
      smooth(release - 8, release + 77, t) *
      (1 - smooth(131, end, t));
    const catchNeck =
      whipScale *
      Math.sin((Math.PI * (t - 146)) / 88) *
      smooth(146, 168, t) *
      (1 - smooth(236, end - 8, t));

    const drive = flex * smooth(-2, 26, t);
    const straight = drive * (1 - energy);
    const weight = Math.max(energy, 0.72 * flex);
    const sag = 17 * weight ** 1.5 * flex * smooth(30, 118, t) * (1 - smooth(176, end, t));
    const rock = weight * flex * smooth(36, 140, t) * (1 - smooth(204, end, t));

    const head = [
      g.head[0] * (1 + (0.16 - 0.26 * lateralPass) * whip) * (1 - 0.72 * pivot),
      g.head[1] - sag,
      g.head[2] * (1 + 0.2 * whip + 1.5 * straight) - 5 * rock,
    ];
    const body = [
      g.body[0] * (1 + 0.55 * whip) * (1 - 0.45 * pivot),
      g.body[1] - sag * 0.94,
      g.body[2] * (1 + 0.5 * whip + 1.1 * straight) - 9 * rock,
    ];
    const rotation = [
      g.rotation[0] * (1 + 0.5 * whip) +
        0.0058 * drive * head[2] * Math.max(0.3, lever) * (1 - 0.68 * oblique) -
        0.006 * whip * Math.max(0, g.head[1]) +
        0.02 * catchNeck +
        0.18 * pivot * whip,
      yaw + carry * glide - 0.03 * swing * catchNeck,
      g.rotation[2] -
        0.0052 * whip * lever * g.head[0] * (1 - 0.87 * oblique) +
        0.35 * swing * roll +
        0.02 * swing * lever * catchNeck,
    ];
    const turn = [
      g.turn[0] * (1 + 0.5 * whip) - 0.045 * rock,
      g.turn[1] * (1 + 0.65 * whip) + shoulders,
      g.turn[2],
    ];
    const anticipate = flex * smooth(start + 3, braceAt, t) * (1 - smooth(4, 65, t));
    const beat = energy * smooth(25, 123, t) * (1 - smooth(155 + 14 * rise, end, t));
    const torso = energy * smooth(29, 153, t) * (1 - smooth(184, end, t));
    const regather = energy * smooth(90, 195, t) * (1 - smooth(221, end, t));
    const brace = anticipate * (2.4 + rise);
    const dip = beat * (5 + 4.2 * sign) + regather * 6.9;
    const slip = weave * (7.6 * anticipate - 13.5 * regather);
    const posture: Pose = {
      head: [
        head[0] + slip - 0.91 * side * beat,
        head[1] - brace - dip,
        head[2] - 1.85 * brace - 9.6 * beat - 3.6 * regather,
      ],
      body: [
        body[0] + slip * 0.78 - 3.1 * side * torso,
        body[1] - brace * 0.58 - dip * 0.76,
        body[2] - brace - 10.66 * torso,
      ],
      rotation: [
        rotation[0] + 0.011 * brace + 0.052 * regather,
        rotation[1] + 0.055 * weave * anticipate + 0.082 * weave * regather,
        rotation[2] - 0.009 * weave * beat,
      ],
      turn: [
        turn[0] + 0.027 * torso,
        turn[1] + 0.067 * weave * anticipate - 0.097 * side * torso,
        turn[2] - 0.031 * weave * regather,
      ],
    };
    frames[t - start] = withPosture(f, posture, t, release, lateralPass * whipScale);
  }
}

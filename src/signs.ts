import { Quaternion, Vector3 } from "three";
import { skullMatrix, smooth } from "../physics/motion.ts";
import type { Injuries } from "./damage.ts";
import type { Track } from "./track.ts";

export type Eyes = {
  gaze: [number, number, number, number];

  pupil: [number, number];
};
export const steadyEyes = (): Eyes => ({ gaze: [0, 0, 0, 0], pupil: [0, 0] });

const beat = 3.2;

export function ocular(
  daze: number,
  clock: number,
  lean: number,
  exertion: number,
  swollen: [number, number],
): Eyes {
  const jerk = smooth(0.38, 0.8, daze);
  const phase = (clock * beat) % 1;
  const slow = Math.min(1, phase / 0.82);
  const flick = smooth(0.82, 1, phase);
  const sweep = 0.055 * jerk * lean * (slow - flick - 0.5);

  const drift = smooth(0.5, 0.92, daze) * (0.075 + 0.03 * Math.sin(1.3 * clock));
  const wandering = lean > 0 ? 0 : 1;

  const roll = -0.24 * smooth(0.82, 1, daze);
  const gaze: Eyes["gaze"] = [roll, sweep, roll, sweep];
  gaze[2 * wandering + 1] += wandering ? drift : -drift;

  const both = 0.035 * exertion + 0.045 * daze;
  const slack = (i: number) => 0.115 * smooth(0.3, 0.72, swollen[i]);
  return { gaze, pupil: [both + slack(0), both + slack(1)] };
}

export const pallor = (daze: number) => 0.85 * smooth(0.42, 0.9, daze);

export type Finding = {
  key: string;
  title: string;
  note: string;

  level: 1 | 2 | 3;

  at?: [number, number];

  region: number;
};
type Neuro = { daze: number; eyes: Eyes; pallor: number };

const LIPS = 0,
  CHEEK = 2,
  NOSE = 4,
  EYE = 6,
  JAW = 8;
const grade = (v: number, mild: number, severe: number) =>
  (v > severe ? 3 : v > mild ? 2 : 1) as 1 | 2 | 3;

export function findings(state: Injuries, neuro: Neuro): Finding[] {
  const list: Finding[] = [];
  const { marks, injury, swelling, shift } = state;

  const closed = 0.36;
  const hidden = [false, false];
  for (const k of [1, 0]) {
    const side = k ? "left" : "right",
      s = k ? 1 : -1;

    const eye = marks[EYE + k],
      orbit = injury[EYE + k];
    const shut = 0.58 * swelling[EYE + k] + 0.15 * swelling[CHEEK + k];
    if (eye.z > 0.04) {
      list.push({
        key: "brow" + k,
        region: 3,
        title: `Cut along the ${side} brow`,
        note:
          orbit.w > 0.35
            ? "The edges darken as the blood dries."
            : "A thin split follows the ridge above the eye.",
        level: grade(eye.z, 0.3, 0.75),
        at: [(41 + shift[EYE + k].x) * s, 9 + shift[EYE + k].y],
      });
    }
    if (eye.y > 0.1 || orbit.x > 0.28)
      list.push({
        key: "orbit" + k,
        region: 3,
        title: `Swelling around the ${side} eye`,
        note:
          shut > closed
            ? "The swollen lids cover the eye."
            : shut > 0.12
              ? "The gap between the lids has narrowed."
              : "The skin along the lower lid has darkened.",
        level: grade(shut, 0.2, closed),
        at: [33 * s, -13],
      });
    else if (eye.x > 0.24)
      list.push({
        key: "orbit" + k,
        region: 3,
        title: `Redness around the ${side} eye`,
        note: "The colour follows the rim of the eye socket.",
        level: 1,
        at: [33 * s, -13],
      });

    if (shut > closed) hidden[k] = true;
    else if (orbit.x > 0.7)
      list.push({
        key: "hyphaema" + k,
        region: 3,
        title: `Blood in the ${side} eye`,
        note: "A red level crosses the lower part of the iris.",
        level: 3,
        at: [32 * s, -4],
      });
    else if (1.25 * eye.y + 0.55 * orbit.x - 0.18 > 0.42)
      list.push({
        key: "sclera" + k,
        region: 3,
        title: `Red patch on the ${side} eye`,
        note: "A bright patch stands out against the white of the eye.",
        level: 1,
        at: [38 * s, -3],
      });

    const cheek = marks[CHEEK + k],
      malar = injury[CHEEK + k];
    if (cheek.z > 0.04)
      list.push({
        key: "zygoma" + k,
        region: 1,
        title: `Cut over the ${side} cheekbone`,
        note:
          malar.w > 0.35
            ? "The blood has darkened at the edges."
            : "A thin line of blood follows the split.",
        level: grade(cheek.z, 0.3, 0.75),
        at: [(48 + shift[CHEEK + k].x) * s, -29 + shift[CHEEK + k].y],
      });
    if (malar.x > 0.3)
      list.push({
        key: "malar" + k,
        region: 1,
        title: `Swelling on the ${side} cheek`,
        note:
          "The cheek looks fuller below the eye" +
          (malar.y > 0.45 ? ", with a graze across the raised skin." : "."),
        level: grade(malar.x, 0.5, 0.74),
        at: [46 * s, -40],
      });
    else if (cheek.x > 0.24)
      list.push({
        key: "malar" + k,
        region: 1,
        title: `Redness on the ${side} cheek`,
        note: "The skin looks warmer where the glove pressed into the cheek.",
        level: 1,
        at: [46 * s, -34],
      });

    const lip = marks[LIPS + k],
      labial = injury[LIPS + k];
    if (lip.z > 0.04)
      list.push({
        key: "lip" + k,
        region: 0,
        title: `Split lip on the ${side}`,
        note: "A break in the lip edge is visible near the mouth opening.",
        level: grade(lip.z, 0.4, 0.85),
        at: [(11 + shift[LIPS + k].x) * s, -76 + shift[LIPS + k].y],
      });
    else if (labial.x > 0.3 || lip.x > 0.24)
      list.push({
        key: "lip" + k,
        region: 0,
        title: `${labial.x > 0.3 ? "Swollen" : "Reddened"} lip on the ${side}`,
        note:
          labial.x > 0.3
            ? "The lip projects farther out on this side."
            : "The colour deepens along the lip edge.",
        level: 1,
        at: [11 * s, -76],
      });

    const jaw = marks[JAW + k],
      mandible = injury[JAW + k];
    if (mandible.x > 0.3 || jaw.x > 0.24)
      list.push({
        key: "jaw" + k,
        region: 4,
        title: `${mandible.x > 0.3 ? "Swelling" : "Redness"} along the ${side} jaw`,
        note:
          mandible.x > 0.3
            ? "The jawline looks fuller on this side."
            : "A darker patch extends toward the chin.",
        level: grade(mandible.x, 0.5, 0.76),
        at: [35 * s, -96],
      });
  }

  const bleeds = [marks[NOSE].z > 0.04, marks[NOSE + 1].z > 0.04];
  if (bleeds[0] || bleeds[1])
    list.push({
      key: "epistaxis",
      region: 2,
      title: "Nosebleed",
      note:
        "Blood is visible at " +
        (bleeds[0] && bleeds[1]
          ? "both nostrils."
          : "the " + (bleeds[1] ? "left" : "right") + " nostril."),
      level: grade(Math.max(marks[NOSE].w, marks[NOSE + 1].w), 0.45, 2),
      at: [bleeds[1] ? 10 : -10, -45],
    });
  if (Math.abs(state.deviation) > 1.2)
    list.push({
      key: "deviation",
      region: 2,
      title: `Nose shifted to the ${state.deviation > 0 ? "left" : "right"}`,
      note: "The bridge has moved away from the centre of the face.",
      level: grade(Math.abs(state.deviation), 1.2, 4),
      at: [0, -22],
    });
  const bridge = Math.max(injury[NOSE].x, injury[NOSE + 1].x);
  if (bridge > 0.3 || Math.max(marks[NOSE].x, marks[NOSE + 1].x) > 0.24)
    list.push({
      key: "bridge",
      region: 2,
      title: bridge > 0.3 ? "Swelling across the nose" : "Redness on the nose",
      note:
        bridge > 0.3 ? "The bridge looks wider." : "The colour deepens toward the tip of the nose.",
      level: grade(bridge, 0.5, 0.76),
      at: [0, -31],
    });
  const tears =
    1.15 * Math.max(marks[NOSE].x, marks[NOSE + 1].x) +
    0.4 * Math.max(marks[EYE].x, marks[EYE + 1].x) -
    0.2;
  if (tears > 0.35 && bridge <= 0.3)
    list.push({
      key: "tears",
      region: 2,
      title: "Watering eyes",
      note: "Moisture catches the light along the lower lids.",
      level: 1,
      at: [0, -9],
    });

  const [p0, p1] = neuro.eyes.pupil;
  if (Math.abs(p0 - p1) > 0.04 && !hidden[p1 > p0 ? 1 : 0])
    list.push({
      key: "pupils",
      region: 3,
      title: "Unequal pupils",
      note: `The ${p1 > p0 ? "left" : "right"} pupil is wider.`,
      level: 2,
      at: [p1 > p0 ? 29 : -29, 3],
    });

  const { daze } = neuro;
  if (daze > 0.22) {
    const seen = ["slow, heavy blinks"];
    if (daze > 0.4) seen.push("swaying shoulders");
    if (daze > 0.5) seen.push("repeating eye motion (nystagmus)");
    if (daze > 0.62) seen.push("eyes not tracking together");
    if (neuro.pallor > 0.3) seen.push("paler skin (pallor)");
    list.push({
      key: "neuro",
      region: 3,
      title: "Change in expression and posture",
      note: seen.join(", ").replace(/^./, (c) => c.toUpperCase()) + ".",
      level: grade(daze, 0.45, 0.68),
    });
  }

  return list.sort((a, b) => b.level - a.level || (b.at?.[1] ?? -200) - (a.at?.[1] ?? -200));
}

export const recoilWindow = 140;
export type Kinematics = {
  turn: number;
  turnAt: number;
  angles: number[];
  within: number;

  rate: number;
  spin: number;

  g: number;

  plane: string;
};
const cache = new WeakMap<Track, Kinematics>();
export function kinematics(track: Track): Kinematics {
  const known = cache.get(track);
  if (known) return known;
  const centre = new Vector3(0, -10, -72);
  const frames = Array.from({ length: recoilWindow + 1 }, (_, t) => {
    const m = skullMatrix(track.at(t));
    return { q: new Quaternion().setFromRotationMatrix(m), p: centre.clone().applyMatrix4(m) };
  });
  const angles = frames.map((f) => (f.q.angleTo(frames[0].q) * 180) / Math.PI);
  angles[0] = 0;
  const turn = Math.max(...angles);
  const turnAt = angles.indexOf(turn);

  const spin = frames.map((_, t) => {
    if (t < 2 || t > frames.length - 3) return new Vector3();
    const d = frames[t + 2].q.clone().multiply(frames[t - 2].q.clone().invert());
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const half = Math.acos(Math.min(1, d.w));
    const axis = new Vector3(d.x, d.y, d.z);
    return axis.lengthSq() < 1e-16
      ? axis.set(0, 0, 0)
      : axis.normalize().multiplyScalar(((2 * half) / 4) * 1000);
  });
  let rate = 0,
    surge = 0,
    g = 0;
  for (let t = 4; t < frames.length - 4; t++) {
    rate = Math.max(rate, spin[t].length());
    surge = Math.max(surge, (spin[t + 2].distanceTo(spin[t - 2]) / 4) * 1000);

    const a = frames[t + 2].p
      .clone()
      .add(frames[t - 2].p)
      .addScaledVector(frames[t].p, -2);
    g = Math.max(g, ((a.length() / 4) * 1000) / 9.81);
  }
  const within = angles.findIndex((a) => a >= 0.9 * turn);
  const delta = frames[turnAt].q.clone().multiply(frames[0].q.clone().invert());
  const peak = [delta.x, delta.y, delta.z].map(Math.abs);
  const plane =
    peak[1] >= peak[0] && peak[1] >= peak[2]
      ? "axial rotation"
      : peak[0] >= peak[2]
        ? delta.x < 0
          ? "extension"
          : "flexion"
        : "lateral flexion";
  const result = { turn, turnAt, angles, within, rate, spin: surge, g, plane };
  cache.set(track, result);
  return result;
}

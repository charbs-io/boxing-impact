import { Vector3 } from "three";
import { clamp, skullMatrix, smooth, start, type V } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Strike, Track } from "./track.ts";

function oscillator(stiffness: number, damping: number) {
  let x = 0,
    velocity = 0;
  return (force: number) => {
    velocity += force - stiffness * x - damping * velocity;
    x += velocity;
    return x;
  };
}

export const stride = 13;
export const settle = 132;
export const offset = (ms: number) => (ms - start) * stride;

export function sweepsGuard({ inertia, strike, release }: Track) {
  if (strike.guard === false) return false;
  let across = false;
  for (let t = 1; t < settle; t++) {
    const x = strike.side * inertia[offset(t) + 1];
    if (t < release && x > 5) across = true;
    if (across && t >= release && x < -5) return true;
  }
  return false;
}

export function inertiaTrack(frames: Snapshot[], strike: Strike, normal: V, peak: number) {
  const track = new Float32Array(offset(settle + 1));
  const upper = oscillator(0.022, 0.062),
    lower = oscillator(0.016, 0.058);
  const lift = oscillator(0.024, 0.086),
    pout = oscillator(0.026, 0.089);
  const open = oscillator(0.042, 0.26);
  const cheek = oscillator(0.017, 0.066),
    mass = oscillator(0.023, 0.069);
  const nose = oscillator(0.055, 0.097),
    ear = oscillator(0.037, 0.056);
  const ripple = oscillator(0.048, 0.072);
  const puff = oscillator(0.033, 0.11);
  const { strength, take = 0 } = strike;
  const lateral = strike.shot === 1 ? smooth(0.66, 0.91, Math.abs(normal[0])) : 0;
  const maxPressure = Math.max(1, frames[peak - start].pressure);
  const compliance = (0.67 + 0.33 * Math.sqrt(strength / 100)) * (1 - 0.12 * Math.sin(take * 4.24));
  const limit = (x: number, range: number) => range * Math.tanh(x / range);

  const anchor = new Vector3(0, -70, 23);
  let previous = anchor.clone().applyMatrix4(skullMatrix(frames[-start]));
  let speed = new Vector3();

  const breath = lateral * (0.24 + 0.18 * Math.cos(take * 3.27));
  for (let t = start + 1; t < settle; t++) {
    const j = offset(t);
    const parted = breath * smooth(start + 5, -21, t) * (1 - smooth(-1, peak + 5, t));
    if (t <= 0) {
      track[j + 4] = parted;
      continue;
    }
    const f = frames[t - start];
    const pose = skullMatrix(f);
    const current = anchor.clone().applyMatrix4(pose);
    const next = current.clone().sub(previous);
    const acceleration = speed.sub(next);

    const e = pose.elements;
    const { x, y, z } = acceleration;
    const ax = (e[0] * x + e[1] * y + e[2] * z) * compliance;
    const ay = (e[4] * x + e[5] * y + e[6] * z) * compliance;
    const az = (e[8] * x + e[9] * y + e[10] * z) * compliance;
    previous = current;
    speed = next;

    const u = limit(upper(ax * 0.78), 12);
    const l = limit(lower(ax * 0.85), 14);
    const v = limit(lift(ay * 0.44), 5);
    const zSlip = limit(pout(az * 0.56), 5.8);

    const caught = 1 - 0.67 * smooth(0, 7, -strike.side * u);
    const part = clamp(Math.hypot(u, l * 0.92, v, zSlip) / 8.8) * caught;
    const seal = Math.max(f.local[0], f.local[1], f.local[4], f.local[5]);

    const mobile = 1 - smooth(0.06, 0.83, seal);
    const aperture = clamp(open(0.042 * part)) * mobile;
    const squeeze = f.local[6] - f.local[2];
    const shear = Math.abs(normal[0]) * squeeze * Math.sqrt(strength / 75);

    const press = lateral * smooth(0, 0.6, Math.abs(shear)) * (f.pressure / maxPressure);
    const twist = Math.abs(f.rotation[1] - f.turn[1]);
    const tense = lateral * smooth(0.28, 0.88, twist) * smooth(22, 48, t);
    const hold = tense * smooth(35, 60, t);
    const pull = (x: number, extent: number) => x * (1 - 0.67 * hold) - strike.side * extent * hold;
    track[j] = pull(u, 3.4) * mobile;
    track[j + 1] = pull(l, 3.3) * mobile;
    track[j + 2] = v * mobile;
    track[j + 3] = zSlip * mobile;
    track[j + 4] = aperture + (1 - aperture) * (parted + 0.26 * press) * mobile;
    track[j + 5] = limit(cheek(ax * 0.51), 8);
    track[j + 6] = limit(mass(ay * 0.67), 6);
    track[j + 7] = limit(
      nose(0.18 * ax - 0.32 * shear) - 3.9 * shear - 6.8 * strike.side * press,
      6.5 + 3 * press,
    );
    track[j + 8] = limit(ear(0.88 * ax), 6.4);
    track[j + 9] = limit(puff(0.102 * shear) + 3.7 * shear, 6.5);
    track[j + 10] = limit(ripple(0.84 * ax), 6);
    track[j + 11] = press;
    track[j + 12] = tense;

    const fade = 1 - smooth(97, settle, t);
    for (let k = j; k < j + stride; k++) track[k] *= fade;
  }
  return track;
}

export function reaction(
  frames: Snapshot[],
  strike: Strike,
  normal: V,
  peak: number,
  release: number,
) {
  const { side, take = 0, shot } = strike;
  const glance = smooth(0.51, 0.9, Math.abs(normal[0])) * (shot === 3 ? 0 : 1);
  if (!glance) return;
  const late = glance * (take ? 0.65 + 0.35 * Math.cos(take * 1.94) : 1);
  for (let t = start; t < 145; t++) {
    const f = frames[t - start];
    const turn = smooth(0.24, 0.86, Math.abs(f.rotation[1] - f.turn[1]));
    for (const s of [-1, 1]) {
      const near = s === side;

      const aperture = s < 0 ? 0.93 : 1.07;
      const closing = smooth(near ? -1 : 1, peak, t);
      const crack = smooth(peak + (near ? 17 : 6), release + (near ? 21 : 5), t);
      const squeeze = smooth(release + (near ? 29 : 13), near ? 108 : 82, t);
      const hold = late * (near ? 0.69 : 0.8) * (1 - closing);
      const open =
        glance * (near ? 0.39 : 0.44) * crack * (1 - squeeze) * (1 - (near ? 0.25 : 0.42) * turn);
      f[s === 1 ? "blinkR" : "blinkL"] *= 1 - aperture * (hold + open);
    }
  }
}

import { Euler, Quaternion, Vector3 } from "three";
import { skullMatrix, smooth } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Strike } from "./track.ts";

export function advance(ms: number, elapsed: number, peak: number, deferred: number) {
  const payback = Math.min(elapsed * (ms >= peak ? 0.52 : 0.3), deferred);
  const next = ms + elapsed + payback;
  const remaining = Math.max(0, deferred - payback);
  if (ms < -55 && next > -21) return { time: -33, deferred: remaining + next + 33 };
  if (ms < peak * 0.55 && next > peak * 1.28) {
    return { time: peak, deferred: remaining + next - peak };
  }
  return { time: next, deferred: remaining };
}

export function ramp(ms: number, release = 28) {
  const crawl = Math.max(0.016, Math.min(0.061, release / 540));
  const approach = -Math.min(10, 0.4 * release);
  return (
    crawl +
    (1 - crawl) * (1 - smooth(-48, approach, ms)) +
    (0.5 - crawl) * smooth(release * 0.86, release + 68, ms) +
    0.5 * smooth(release + 68, 210, ms)
  );
}

export function rampTravel(ms: number, dt: number, release = 28) {
  let at = ms;
  for (let left = dt; left > 0; left -= 2) at += Math.min(2, left) * ramp(at, release);
  return at - ms;
}

export const windupTime = 260;
export const cocked: [number, number, number][] = [
  [-6, 10, 46],
  [16, 16, 78],
  [2, 46, 34],
  [14, 74, 44],
  [4, -58, 30],
];

export function windup(elapsed: number, ms: number) {
  return smooth(0, 0.72 * windupTime, elapsed) * (1 - smooth(-74, -30, ms));
}

export function drawBack(f: Snapshot, strike: Strike, w: number) {
  const [x, y, z] = cocked[strike.type];
  const reach = w * (0.55 + 0.45 * (strike.strength / 100));
  const skull = skullMatrix(f);
  const inverse = skull.clone().invert();
  const turn = new Quaternion().setFromRotationMatrix(skull);
  f.center = new Vector3(...f.center)
    .applyMatrix4(skull)
    .add(new Vector3(x * f.side * reach, y * reach, z * reach))
    .applyMatrix4(inverse)
    .toArray();
  const back = new Quaternion().setFromEuler(
    new Euler(-0.3 * reach, 0.34 * f.side * reach, -0.2 * f.side * reach),
  );
  f.wrist = f.wrist.clone().premultiply(turn).premultiply(back).premultiply(turn.invert());
  f.gazeY += 0.055 * f.side * w;
  f.brace = Math.min(1, f.brace + 0.2 * w * w);
  f.blinkL += 0.1 * w * (1 - f.blinkL);
  f.blinkR += 0.1 * w * (1 - f.blinkR);
}

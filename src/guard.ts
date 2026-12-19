import { Euler, Quaternion, Vector3 } from "three";
import { end, guardCentre, skullMatrix, smooth, start } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Track } from "./track.ts";

type Wrist = { p: Vector3; v: Vector3; q: Quaternion; spin: Quaternion };
export type Handoff = { active: Wrist; cover: Wrist };

function bridge(
  hand: Wrist,
  p: Vector3,
  q: Quaternion,
  t: number,
  until: number,
  side: number,
  rest: Quaternion,
) {
  if (t >= until) return;
  const u = (t - start) / (until - start);
  const h = (1 - u) ** 2 * (1 + 2 * u);
  const velocity = (until - start) * u * (1 - u) ** 2;
  p.addScaledVector(hand.p.clone().sub(guardCentre(side)), h).addScaledVector(hand.v, velocity);
  const correction = hand.q.clone().multiply(rest.clone().invert());
  const turn = new Quaternion().slerp(correction, h);
  if (velocity > 0) {
    const theta = 2 * Math.acos(Math.min(1, Math.abs(hand.spin.w)));
    const axis = new Vector3(hand.spin.x, hand.spin.y, hand.spin.z).normalize();
    turn.premultiply(
      new Quaternion().setFromAxisAngle(axis, theta * velocity * Math.sign(hand.spin.w)),
    );
  }
  q.premultiply(turn);
}

export function guards(frame: Snapshot, track: Track, ms: number, swap: boolean, until = end) {
  const toWorld = skullMatrix(frame);
  const inverse = toWorld.clone().invert();
  const rotate = new Quaternion().setFromRotationMatrix(inverse);
  const side = frame.side;
  const { type, take = 0 } = track.strike;
  const variation = Math.sin(take * 2.134 + type * 0.48);
  const winding = Math.cos(take * 0.889 - type * 0.63);
  const approach = smooth(start + 2, -49, ms) * (1 - smooth(-45, -16, ms));
  const rotateIn = smooth(start + 4, track.peak + 15, ms);
  const arm = rotateIn * (1 - smooth(track.release + 6, track.release + 121 + variation * 15, ms));
  const gather = smooth(track.release + 26, track.release + 123, ms) * (1 - smooth(207, end, ms));
  const chamber =
    (swap ? 1 : 0.29) *
    smooth(Math.max(track.release + 33, until - 122), until + 9, ms) *
    (1 - smooth(258, end, ms));
  const rhythm =
    Math.sin(0.028 * (ms - start) + winding) * smooth(start, -24, ms) * (1 - smooth(202, end, ms));
  const dip =
    smooth(track.release + 11, track.release + 53, ms) * (1 - smooth(track.release + 74, 190, ms));
  const center = new Vector3(...frame.center).applyMatrix4(toWorld);
  const wrist = frame.wrist.clone().premultiply(rotate.clone().invert());

  center.x += side * (5 * approach + (8 + 8 * variation) * dip + 7 * gather);
  center.y += 5 * winding * approach - 6 * dip - (15 + 9 * variation) * gather;
  center.z += 6 * approach + 10 * dip + (swap ? 15 : -25) * gather;
  wrist.multiply(
    new Quaternion().setFromEuler(
      new Euler(-0.125 * gather, 0.084 * side * dip, side * 0.18 * gather),
    ),
  );
  const guard = guardCentre(-side).add(
    new Vector3(
      -side * (11 * arm - 12 * gather + (17 + 16 * variation) * chamber + 9 * rhythm),
      (29 + 7 * variation) * arm + 8 * rhythm + 9 * gather + (3 + 22 * winding) * chamber,
      (29 - 8 * variation) * arm - 14 * gather - (66 + 20 * winding) * chamber + 7 * rhythm,
    ),
  );

  const last = track.at(end);
  const q = last.wrist
    .clone()
    .premultiply(new Quaternion().setFromRotationMatrix(skullMatrix(last)));
  const rest = new Quaternion(q.x, -q.y, -q.z, q.w);
  const other = rest
    .clone()
    .multiply(
      new Quaternion().setFromEuler(
        new Euler(
          -0.19 * arm + 0.23 * chamber,
          0.24 * side * arm,
          side * (0.29 * gather - 0.22 * chamber + 0.064 * rhythm),
        ),
      ),
    );
  if (track.handoff) {
    bridge(track.handoff.active, center, wrist, ms, -21, side, q);
    bridge(track.handoff.cover, guard, other, ms, 39, -side, rest);
  }
  return {
    center: center.applyMatrix4(inverse),
    guard: guard.applyMatrix4(inverse),
    wrist: wrist.premultiply(rotate),
    other: other.premultiply(rotate),
  };
}

export function handoff(previous: Track, exit: number, swap: boolean): Handoff {
  function world(t: number) {
    const f = previous.at(t);
    const m = skullMatrix(f);
    const q = new Quaternion().setFromRotationMatrix(m);
    const { center, wrist, guard, other } = guards(f, previous, t, swap, exit);
    return [
      { p: center.applyMatrix4(m), q: wrist.premultiply(q) },
      { p: guard.applyMatrix4(m), q: other.premultiply(q) },
    ];
  }
  const now = world(exit),
    prior = world(exit - 1);
  const motion = now.map(({ p, q }, i) => ({
    p,
    q,
    v: p.clone().sub(prior[i].p),
    spin: q.clone().multiply(prior[i].q.invert()),
  }));
  return { active: motion[+swap], cover: motion[+!swap] };
}

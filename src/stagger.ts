import { end, smooth, type Pose, type V } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import { withPosture } from "./stance.ts";
import type { Track } from "./track.ts";

export const rigid = (f: Pose) => [...f.head, ...f.rotation, ...f.body, ...f.turn];

const still = {
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  hx: 0,
  hz: 0,
  hvx: 0,
  hvz: 0,
  yaw: 0,
  yawV: 0,
  sag: 0,
  sagV: 0,
  daze: 0,
  lean: 0,
  effort: 0,
  pushX: 0,
  pushZ: 0,
  twist: 0,
  drop: 0,
  shock: 0,
  side: 0,
};

const carryRate = 6.2;
const soft = (v: number, limit: number) => limit * Math.tanh(v / limit);

export function createStagger() {
  const stagger = {
    live: false,
    breath: 0,

    wander: 0,

    ...still,

    carry: new Float64Array(12),
    carryV: new Float64Array(12),

    steady() {
      Object.assign(stagger, still, { live: false, breath: 0, wander: 0 });
      stagger.carry.fill(0);
      stagger.carryV.fill(0);
    },

    knock(track: Track, hurt: number) {
      const recoil = track.sample(78);
      const strength = Math.min(1.25, track.patch.value);
      const drive = strength * (0.78 + 0.3 * hurt);

      const lateral = recoil.head[0] + 42 * Math.sin(recoil.rotation[1]);
      stagger.pushX += 3.7 * drive * lateral;
      stagger.pushZ += 3.3 * drive * recoil.head[2];
      stagger.twist += 3.1 * drive * (recoil.rotation[1] - recoil.turn[1]);
      stagger.drop += 145 * drive;
      stagger.shock = Math.min(1, stagger.shock + 0.7 * drive ** 1.45);
      stagger.side = Math.sign(lateral) || stagger.side;
      stagger.live = true;
      return strength;
    },

    step(seconds: number, hurt: number, parked?: Pose) {
      let left = Math.min(0.25, seconds);
      const floor = 0.23 * hurt;
      const rest = parked && rigid(parked);
      while (left > 1e-6) {
        const h = Math.min(0.004, left);
        left -= h;
        const transfer = 1 - Math.exp(-h / 0.068);
        stagger.vx += transfer * stagger.pushX;
        stagger.vz += transfer * stagger.pushZ;
        stagger.yawV += transfer * stagger.twist;
        stagger.sagV += transfer * stagger.drop;
        stagger.pushX *= 1 - transfer;
        stagger.pushZ *= 1 - transfer;
        stagger.twist *= 1 - transfer;
        stagger.drop *= 1 - transfer;

        stagger.vx += h * (-28 * stagger.x - 3.2 * stagger.vx);
        stagger.vz += h * (-14.4 * stagger.z - 2.66 * stagger.vz);
        stagger.x += h * stagger.vx;
        stagger.z += h * stagger.vz;

        stagger.hvx +=
          h * (-72 * (stagger.hx - 1.5 * stagger.x) - 6.8 * (stagger.hvx - stagger.vx));
        stagger.hvz +=
          h * (-72 * (stagger.hz - 1.4 * stagger.z) - 6.8 * (stagger.hvz - stagger.vz));
        stagger.hx += h * stagger.hvx;
        stagger.hz += h * stagger.hvz;
        stagger.yawV += h * (-42 * stagger.yaw - 7.1 * stagger.yawV);
        stagger.yaw += h * stagger.yawV;

        stagger.sagV += h * (-17.6 * (stagger.sag - 9 * stagger.daze) - 4.6 * stagger.sagV);
        stagger.sag += h * stagger.sagV;

        stagger.shock += (floor - stagger.shock) * (1 - Math.exp(-h / 2.65));
        stagger.daze += (stagger.shock - stagger.daze) * (1 - Math.exp(-h / 0.19));
        stagger.lean += (stagger.side - stagger.lean) * (1 - Math.exp(-h / 0.21));
        stagger.effort += (1 - stagger.effort) * (1 - Math.exp(-h / 0.18));
        stagger.breath += h * 2 * Math.PI * (0.7 + 0.5 * stagger.daze);
        stagger.wander += h;
        for (let i = 0; i < 12; i++) {
          const goal = rest ? -rest[i] : 0;
          stagger.carryV[i] +=
            h *
            (-carryRate * carryRate * (stagger.carry[i] - goal) -
              2 * carryRate * stagger.carryV[i]);
          stagger.carry[i] += h * stagger.carryV[i];
        }
      }
    },

    settle(track: Track, speed: number) {
      const a = rigid(track.sample(end)),
        b = rigid(track.sample(end - 1));
      for (let i = 0; i < 12; i++) stagger.carryV[i] += (a[i] - b[i]) * 1000 * speed;
      stagger.live = true;
    },

    carryOver(leaving: number[], arriving: number[]) {
      for (let i = 0; i < 12; i++) stagger.carry[i] += leaving[i] - arriving[i];
      stagger.live = true;
    },

    pose(f: Snapshot, ms: number, track: Track, hits: number) {
      const level = stagger.daze;
      const depth =
        stagger.effort * Math.min(1, 0.18 + 0.28 * (1 - Math.exp(-hits / 10)) + 0.52 * level);
      const breath = Math.sin(stagger.breath);
      const x = soft(stagger.x, 75),
        z = soft(stagger.z, 75);
      const hx = soft(stagger.hx, 105),
        hz = soft(stagger.hz, 105);
      const sag = soft(stagger.sag, 40);
      const stir = stagger.effort * Math.min(1, Math.hypot(stagger.vx, stagger.vz) / 320);
      const c = stagger.carry;
      const pose = {
        body: [
          f.body[0] + c[6] + x,
          f.body[1] + c[7] - sag + 11 * depth * breath,
          f.body[2] + c[8] + z + 4 * depth * breath,
        ] as V,
        head: [
          f.head[0] + c[0] + hx,
          f.head[1] + c[1] - 1.08 * sag - 6 * level + 12 * depth * breath,
          f.head[2] + c[2] + hz + 3 * level + 3.4 * depth * breath,
        ] as V,
        turn: [
          f.turn[0] + c[9] + 0.02 * level + 0.0009 * z,
          f.turn[1] + c[10] + 0.0012 * x,
          f.turn[2] + c[11],
        ] as V,

        rotation: [
          f.rotation[0] + c[3] + 0.2 * level - 0.03 * depth * breath + 0.0021 * (hz - z),
          f.rotation[1] + c[4] + stagger.yaw,
          f.rotation[2] + c[5] - 0.005 * (hx - x) - 0.09 * level * stagger.lean,
        ] as V,
      };

      Object.assign(f, withPosture(f, pose, ms, track.release));

      f.jaw += 0.064 * depth * (0.72 + 0.28 * breath) + 0.022 * stir * level;
      const slow = stagger.wander % 3.4;
      const heavy = smooth(2.1, 2.26, slow) * (1 - smooth(2.42, 2.78, slow));
      const lids = Math.min(1, 0.55 * stir * level + 0.45 * level + level * heavy);
      f.blinkL += lids * (1 - f.blinkL);
      f.blinkR += lids * (1 - f.blinkR);
      f.gazeX += 0.08 * level + 0.02 * level * Math.sin(0.7 * stagger.wander);
      f.gazeY += 0.04 * level * Math.sin(0.43 * stagger.wander + 1);
      f.grimace = Math.min(
        1,
        f.grimace +
          0.35 * stir * level +
          0.16 * level * (0.6 + 0.4 * Math.sin(1.32 * stagger.wander)),
      );
      f.brace = Math.min(1, f.brace + 0.2 * stir + 0.1 * level);
    },
  };
  return stagger;
}
export type Stagger = ReturnType<typeof createStagger>;

import { Vector3, Matrix4 } from "three";
import { skullMatrix, smooth, start, end } from "../physics/motion.ts";
import type { Track } from "./track.ts";

export const WATER = 0,
  BLOOD = 1,
  SPIT = 2;
export type Drop = {
  position: Vector3;
  velocity: Vector3;
  radius: number;
  liquid: number;
  drag: number;
  start: number;
  end: number;
};

export function mistVolume(radius: number, speed: number) {
  const fine = smooth(0.39, 1.67, speed) * smooth(0.29, 0.89, radius);
  const fragments = Math.floor(9.6 * Math.sqrt(fine));
  const share = fragments ? Math.min(0.052, 0.019 * fragments) * fine : 0;
  return { fragments, share };
}
export function flight(
  position: Vector3,
  velocity: Vector3,
  radius: number,
  liquid: number,
  t: number,
): Drop {
  const drag = 0.00129 + 0.00115 / Math.max(0.084, radius);
  return {
    position: position.clone(),
    velocity: velocity.clone(),
    radius,
    liquid,
    drag,
    start: t,
    end,
  };
}
export function evaluate(d: Drop, ms: number, p: Vector3, v: Vector3) {
  const dt = Math.max(0, ms - d.start);
  const elapsed = -Math.expm1(-d.drag * dt) / d.drag;
  p.copy(d.position).addScaledVector(d.velocity, elapsed);
  p.y -= (0.00981 * (dt - elapsed)) / d.drag;
  v.copy(d.velocity).multiplyScalar(1 - d.drag * elapsed);
  v.y -= 0.00981 * elapsed;
  return p;
}
const vec = () => new Vector3();
export class Path {
  forward: Matrix4[];
  inverse: Matrix4[];
  track: Track;
  constructor(track: Track) {
    this.track = track;
    this.forward = track.frames.map((f) => skullMatrix(f));
    this.inverse = this.forward.map((m) => m.clone().invert());
  }

  collide(d: Drop) {
    const v = vec(),
      p = vec(),
      g = vec();
    let cleared = false;
    for (let ms = Math.ceil(d.start) + 2; ms < end; ms += 3) {
      evaluate(d, ms, p, v);
      if (p.y < -415 || p.lengthSq() > 440 * 440) {
        d.end = ms;
        break;
      }
      p.applyMatrix4(this.inverse[ms - start]);
      const x = p.x,
        y = p.y,
        z = p.z;
      g.fromArray(this.track.at(ms).center);
      const skull = (x / 75) ** 2 + ((y + 1) / 109) ** 2 + ((z + 76) / 94) ** 2;
      const face = (x / 69) ** 2 + ((y + 44) / 82) ** 2 + ((z + 48) / 68) ** 2;
      const neck = (x / 63) ** 2 + ((z + 98) / 69) ** 2;
      const inside =
        skull < 1 || face < 1 || (y < -77 && neck < 1) || p.distanceToSquared(g) < 61 ** 2;
      if (!inside) cleared = true;
      if ((inside && cleared) || (inside && ms - d.start > 19)) {
        d.end = ms;
        break;
      }
    }
  }
}

export function fade(d: Drop, t: number) {
  return smooth(d.end, d.end - 12, t) * smooth(d.start - 1.8, d.start + 1.2, t);
}

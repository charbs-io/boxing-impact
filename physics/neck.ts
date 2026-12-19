import { Quaternion, Vector3, type Matrix4 } from "three";
import { smooth } from "./motion.ts";
import type { Snapshot } from "./solver.ts";

export function bindNeck(rest: Float32Array) {
  const moving: number[] = [],
    amount: number[] = [],
    fixed: number[] = [];
  const tendon: number[] = [];
  for (let k = 0; k < rest.length; k += 3) {
    const x = rest[k],
      y = rest[k + 1],
      z = rest[k + 2];
    if (y >= -70) continue;
    const top = -70 - 33 * smooth(-155, -72, z);
    const reach = smooth(67, 184, Math.abs(x)) * smooth(-99, -176, y);
    const w = reach + (1 - reach) * smooth(top, -233, y);
    if (w === 1) fixed.push(k);
    else if (w > 0) {
      moving.push(k);
      amount.push(w);

      const theta = Math.atan2(Math.abs(x), z + 100);
      const d = theta - (0.76 + 0.0085 * (y + 142));
      const span =
        smooth(0, 0.055, w) * smooth(-78, -110, y) * smooth(-187, -158, y) * smooth(-27, -53, z);
      const side = Math.tanh(x / 9);
      const ridge =
        span * (Math.exp(-((d / 0.225) ** 2)) - 0.36 * Math.exp(-(((d + 0.275) / 0.16) ** 2)));
      tendon.push(side, side * ridge * Math.sin(theta), ridge * Math.cos(theta));
    }
  }
  const neck = Uint32Array.from(moving),
    weights = Float32Array.from(amount);
  const torso = Uint32Array.from(fixed);
  const muscle = Float32Array.from(tendon);

  const centre = new Vector3(0, -130, -91),
    shift = new Vector3();
  const turn = new Quaternion(),
    local = new Quaternion(),
    point = new Vector3();
  return (p: Float32Array, body: Matrix4, f: Snapshot) => {
    for (let i = 0; i < torso.length; i++) {
      const k = torso[i];
      point.fromArray(p, k).applyMatrix4(body).toArray(p, k);
    }

    turn.setFromRotationMatrix(body);
    shift.copy(centre).applyMatrix4(body).sub(centre);
    for (let i = 0; i < neck.length; i++) {
      const k = neck[i],
        w = weights[i];
      const side = muscle[i * 3];

      const flex =
        f.tension * (1.55 + 0.65 * side * f.effortSide) + 4.9 * Math.max(0, side * turn.y);
      local.identity().slerp(turn, w);
      point.fromArray(p, k).sub(centre);
      point.x += flex * muscle[i * 3 + 1];
      point.z += flex * muscle[i * 3 + 2];
      point.applyQuaternion(local);
      point.add(centre).addScaledVector(shift, w).toArray(p, k);
    }
  };
}

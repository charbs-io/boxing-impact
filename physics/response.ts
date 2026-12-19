import { Euler, Matrix4, Vector3 } from "three";
import { clamp, end, smooth, type Path, type Pad, type Pose } from "./motion.ts";

export type JawPose = { jaw: number; jawX: number; jawYaw: number };

export function jawMatrix({ jaw, jawX, jawYaw }: JawPose) {
  const m = new Matrix4().makeRotationFromEuler(new Euler(jaw, jawYaw, 0, "YXZ"));

  const pivot = new Vector3(0, -24, -75);
  const pos = new Vector3(jawX, -24, -75 + 15 * Math.max(0, jaw));
  return m.setPosition(pos.sub(pivot.applyMatrix4(m)));
}
export class Mandible {
  private angle = 0;
  private slide = 0;
  private yaw = 0;
  private angularV = 0;
  private lateralV = 0;
  private yawV = 0;
  advance(load: number, nx: number, ny: number, a: Vector3, grimace: number) {
    const inertia = Math.max(0, -a.z + 0.48 * a.y);
    this.angularV +=
      0.0000128 * load * (1 + 0.57 * ny) +
      0.00057 * inertia +
      0.000024 * grimace -
      0.00182 * this.angle -
      0.064 * this.angularV;
    this.angle = Math.max(-0.007, Math.min(0.102, this.angle + this.angularV));
    this.lateralV +=
      -0.00059 * load * nx - 0.33 * a.x - 0.0027 * this.slide - 0.077 * this.lateralV;
    this.slide += this.lateralV;
    this.yawV += -0.000008 * load * nx - 0.00051 * a.x - 0.0021 * this.yaw - 0.063 * this.yawV;
    this.yaw += this.yawV;
  }
  pose(fade: number): JawPose {
    if (!fade) return { jaw: 0, jawX: 0, jawYaw: 0 };
    return {
      jaw: this.angle * fade,
      jawX: 2.12 * Math.tanh(this.slide / 2.12) * fade,
      jawYaw: 0.042 * Math.tanh(this.yaw / 0.042) * fade,
    };
  }
}

export type Expression = {
  effortSide: number;
  purse: number;
  blinkL: number;
  blinkR: number;
  brace: number;
  grimace: number;
  tension: number;
  gazeX: number;
  gazeY: number;
};

export function expression(
  t: number,
  path: Path,
  side: number,
  pad: Pad,
  pose: Pose,
  impulse: number,
): Expression {
  const { peak, power, n, follow, take } = path;

  const early = take ? Math.sin(take * 5.7042) : 0;
  const linger = take ? Math.sin(take * 1.7473) : 0;
  const clenched = take ? Math.cos(take * 0.5577) : 0;
  const response = 1 - Math.exp(-0.84 * impulse);
  const lead = 27 + 11 * follow + 10 * power + 6 * n[1] + 4 * Math.abs(n[0]) + early * 9.8;
  const protect = smooth(-lead - 7, peak + 1, t) * (1 - smooth(peak + 12, peak + 74, t));
  const flinch =
    smooth(3, peak + 26, t) *
    (1 - smooth(peak + 51 + 9 * linger, 184 + 86 * response + 18 * linger, t));
  const brace = clamp((0.27 + 0.42 * power) * protect + 0.84 * response * flinch);
  const grimace =
    (0.16 + 0.84 * response) *
    (1 - 0.2 * Math.max(0, clenched)) *
    smooth(peak + 2, peak + 60 - 19 * clenched, t) *
    (1 -
      smooth(
        98 + 43 * response + 25 * linger,
        Math.min(end, 221 + 94 * response + 22 * linger),
        t,
      ));

  const purse = clamp(
    (0.46 + 0.22 * clenched) * smooth(-lead - 7, -8, t) * (1 - smooth(-8, 4, t)) +
      response *
        (0.63 + 0.33 * clenched) *
        smooth(path.release + 8, 136 + 22 * linger, t) *
        (1 - smooth(168 + 28 * linger, 312, t)),
  );
  const tension = clamp(0.32 * protect + response * smooth(9, 76, t) * (1 - smooth(132, 304, t)));
  function lid(s: number) {
    const near = s === side;
    const shut = smooth(-lead + (near ? 0 : 6 + 4 * follow), near ? 0 : 3.5, t);
    const onset =
      44 +
      peak * 0.79 +
      response * (near ? 78 : 44) +
      (near ? 8 : 0) +
      response * (24 * linger - 8 * early);
    const finish = 147 + response * (near ? 112 : 74) + peak + 25 * linger;
    const reopen = smooth(onset, finish, t);
    const squeeze = (near ? 0.22 : 0.1) * grimace * smooth(0.4, 1, reopen);
    return clamp(shut * (1 - reopen) + squeeze);
  }

  const tracking = smooth(-78, -30, t) * (1 - smooth(-14, 21, t));
  const regain = smooth(104 + response * 49 + 23 * linger, 191 + response * 64 + 19 * linger, t);
  const reset = smooth(212, end, t);
  const lateral = side * pad.center[0];
  const azimuth = Math.atan2(lateral, Math.max(96, pad.center[2] + 69));
  const elevation = Math.atan2(-pad.center[1], Math.max(140, pad.center[2] + 123));
  const glance = (0.09 + 0.31 * azimuth * tracking) * (1 - smooth(-4, 40, t)) + 0.09 * regain;
  const refocus =
    smooth(116 + 22 * linger, 176 + 19 * linger, t) * (1 - smooth(208 + 11 * early, 284, t));
  const gazeY =
    side * (glance + 0.059 * response * refocus * clenched) -
    pose.rotation[1] * (0.37 + 0.25 * regain);
  const gazeX =
    0.136 +
    0.34 * tracking * (elevation - 0.2) -
    0.145 * smooth(-9, 40, t) * (1 - regain) +
    0.072 * response * regain * (1 - reset) -
    0.32 * pose.rotation[0];
  return {
    effortSide: side,
    purse,
    blinkL: lid(-1),
    blinkR: lid(1),
    brace,
    grimace,
    tension,
    gazeX,
    gazeY,
  };
}

import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { Volume } from "./model.ts";

export type V = [number, number, number];
export const start = -80,
  end = 320,
  radius = 66;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function smooth(a: number, b: number, x: number) {
  const s = clamp((x - a) / (b - a));
  return s * s * (3 - 2 * s);
}
export const shots = [
  { name: "Lips", point: [6, -74, 30], axis: [0.36, -0.16, 0.92], depth: 22, slip: 13 },
  { name: "Cheek", point: [43, -42, 9], axis: [0.83, -0.05, 0.56], depth: 25, slip: 15 },
  { name: "Nose", point: [4, -37, 45], axis: [0.42, 0.05, 0.91], depth: 20, slip: 12 },
  { name: "Eye", point: [32, 2, 12], axis: [0.55, 0.055, 0.84], depth: 19, slip: 9 },
  { name: "Jaw", point: [28, -98, 14], axis: [0.6, -0.56, 0.57], depth: 24, slip: 11 },
];

export const punches = [
  {
    name: "Jab",
    axis: [0.08, -0.06, 1],
    peak: 5,
    plant: 0,
    out: 9,
    depth: 0.62,
    sweep: [-0.18, 0.08],
    bend: [0.04, 0],
    follow: 0.08,
    roll: 0.22,
    twist: 0.12,
  },
  {
    name: "Cross",
    axis: [0.33, 0, 1],
    peak: 9,
    plant: 3,
    out: 16,
    depth: 1.02,
    sweep: [-0.55, 0.1],
    bend: [0.16, 0.03],
    follow: 0.54,
    roll: 0.44,
    twist: 0.24,
  },
  {
    name: "Hook",
    axis: [1, 0, 0.21],
    peak: 12,
    plant: 7,
    out: 21,
    depth: 1.22,
    sweep: [-1.34, 0.33],
    bend: [0.93, 0.15],
    follow: 0.82,
    roll: 0.75,
    twist: 0.42,
  },
  {
    name: "Overhand",
    axis: [0.59, 0.74, 0.72],
    peak: 14,
    plant: 9,
    out: 23,
    depth: 1.31,
    sweep: [-0.79, -1.36],
    bend: [0.54, 1.12],
    follow: 0.89,
    roll: 0.66,
    twist: 0.47,
  },
  {
    name: "Uppercut",
    axis: [0.2, -1, 0.35],
    peak: 11,
    plant: 6,
    out: 20,
    depth: 1.17,
    sweep: [-0.35, 1.39],
    bend: [0.22, -0.86],
    follow: 0.77,
    roll: -0.38,
    twist: -0.31,
  },
];
export const defaultPunch = 2;
export const defaultStrength = 75;
const headPivot = new Vector3(0, -52, -79);
const shoulderPivot = new Vector3(0, -214, -91);

export type Pad = { center: V; wrist: Quaternion };
export type Pose = { head: V; rotation: V; body: V; turn: V };
function transform(shift: V, rotation: V, pivot: Vector3) {
  const m = new Matrix4().makeRotationFromEuler(new Euler(...rotation));
  return m.setPosition(new Vector3(...shift).add(pivot).sub(pivot.clone().applyMatrix4(m)));
}
export const skullMatrix = (p: Pose) => transform(p.head, p.rotation, headPivot);
export const shoulderMatrix = (p: Pose) => transform(p.body, p.turn, shoulderPivot);

export const guardCentre = (side: number) => new Vector3(148 * side, -57, 284);

export function approach(
  index: number,
  side: number,
  vol: Volume,
  type: number,
  strength: number,
  take = 0,
) {
  const shot = shots[index],
    punch = punches[type];
  const power = clamp(strength / 100);
  const n = new Vector3()
    .fromArray(shot.axis)
    .normalize()
    .lerp(new Vector3().fromArray(punch.axis).normalize(), 0.49)
    .normalize();

  const variation = take ? Math.sin(take * 2.334) : 0;
  const pitch = take ? Math.cos(take * 4.933) : 0;
  n.add(new Vector3(0.09 * variation, 0.087 * pitch, -0.037 * variation)).normalize();
  n.x *= side;
  const aim = new Vector3().fromArray(shot.point);
  aim.x += 2.37 * variation;
  aim.y += 3.22 * pitch;
  aim.x *= side;

  const facing = new Vector3().fromArray(shot.axis).normalize();
  facing.x *= side;
  aim.addScaledVector(facing.sub(n).projectOnPlane(n), radius * 0.78);

  const plant = index === 1 ? smooth(0.77, 0.93, Math.abs(n.x)) * smooth(0, 0.98, power) : 0;
  aim.z += 2.7 * plant;
  const depth = shot.depth * punch.depth * (0.32 + 0.68 * power) * (1 + 0.445 * plant);
  const peak = Math.round(punch.peak * (0.77 + 0.23 * power));
  const drive = peak + Math.round(punch.plant * power);
  const release = drive + Math.round(punch.out * (0.72 + 0.28 * power));
  const sweep = new Vector3(
    side * (punch.sweep[0] + 0.15 * pitch),
    punch.sweep[1] + 0.17 * variation,
    0,
  )
    .projectOnPlane(n)
    .multiplyScalar(shot.slip * (0.32 + 0.68 * power));
  const bend = new Vector3(
    side * (punch.bend[0] + 0.31 * variation),
    punch.bend[1] + 0.31 * pitch,
    0,
  );
  const guard = guardCentre(side);
  const restAxis = new Vector3(0.45 * side, -0.81, 0.39).normalize();

  function touch(offset: number) {
    const target = aim.clone().addScaledVector(sweep, offset);
    let distance = 0;
    for (let i = 0; i < vol.surface * 5; i += 5) {
      const x = vol.points[i] - target.x,
        y = vol.points[i + 1] - target.y,
        z = vol.points[i + 2] - target.z;
      const dot = n.x * x + n.y * y + n.z * z;
      const disc = radius * radius - x * x - y * y - z * z + dot * dot;
      if (disc > 0) distance = Math.max(distance, dot + Math.sqrt(disc));
    }
    return distance;
  }
  const samples = 12;
  const profile = Array.from({ length: samples + 1 }, (_, i) => touch(i / samples));

  const velocity = (0.28 + 0.72 * power) * [6.32, 7.79, 8.24, 7.71, 7.47][type];
  const slope = Math.min(4.9, (velocity * peak) / depth);
  const landing = (depth * slope) / peak;
  const contact = aim.clone().addScaledVector(n, profile[0]);
  const braking = 14;
  const shoulder = -start - braking;
  const extra = landing * (0.076 + 0.087 * punch.follow);
  const last = contact.clone().addScaledVector(n, (landing + extra * 0.5) * braking);

  const control = last.clone().addScaledVector(n, ((landing + extra) * shoulder) / 5);
  const lift = guard
    .clone()
    .lerp(last, 0.24)
    .addScaledVector(bend, 33 + 14 * power);
  lift.y += type === 4 ? -32 : 19 + 14 * punch.follow;
  lift.x += side * (8 + 16 * punch.follow);
  lift.z -= 22 + 14 * punch.follow + 29 * pitch;
  function windup(t: number) {
    if (t <= start) return guard.clone();
    if (t >= -braking)
      return contact.clone().addScaledVector(n, -t * (landing - (0.5 * extra * t) / braking));
    const s = (t - start) / shoulder;
    const j = (s * s * (4 - s)) / 3,
      k = 1 - j;
    return guard
      .clone()
      .multiplyScalar(k * k * k)
      .addScaledVector(lift, 3 * k * k * j)
      .addScaledVector(control, 3 * k * j * j)
      .addScaledVector(last, j * j * j);
  }

  const sample = (t: number, pose: Pose): Pad => {
    const incoming = t < 0;
    const flight = incoming ? -t : Math.max(0, t - release);
    const retreat = 117 + 1.5 * punch.out;
    const blend = smooth(0, incoming ? -start : retreat, flight);

    const u = clamp(t / peak),
      v = clamp((t - drive) / (release - drive));
    const ease = 0.11 * smooth(peak, release, t) * punch.follow;
    const push = (0.12 + 0.14 * punch.follow) * smooth(0, peak + 4, t);
    const stroke = u * (2 - u) + (slope - 2) * u * (1 - u) ** 5;
    const compression = depth * stroke * (1 - v * v) * (1 - ease + push);
    const speed = (2 * depth * (1 - 0.11 * punch.follow + push)) / (release - drive);
    const reach = (flight * speed) / (1 + flight / 43);
    const travel = smooth(0, drive + 0.46 * (release - drive), t);
    const j = Math.min(samples - 1, Math.floor(travel * samples));
    const distance = profile[j] + (profile[j + 1] - profile[j]) * (travel * samples - j);

    const arc = 4 * blend * (1 - blend);
    const center = incoming
      ? windup(t)
      : blend === 1
        ? guard.clone()
        : aim
            .clone()
            .addScaledVector(n, distance + reach - compression)
            .addScaledVector(sweep, travel)
            .lerp(guard, blend)
            .addScaledVector(bend, 22 * arc)
            .add(
              new Vector3(
                side * (11 + 24 * punch.follow),
                -17 - 20 * punch.follow,
                6,
              ).multiplyScalar(arc),
            );
    const turning = smooth(0, incoming ? -start : retreat, incoming ? flight : flight * 1.07);
    const axis =
      turning === 1
        ? restAxis.clone()
        : n
            .clone()
            .addScaledVector(bend, 0.18 * travel)
            .lerp(restAxis, turning)
            .addScaledVector(bend, (incoming ? 0.27 : -0.11) * 4 * turning * (1 - turning))
            .normalize();

    const free = 1 - punch.follow * (1 - smooth(drive + 3, release + 49, t));
    const inverse = skullMatrix(pose).invert();
    center.lerp(center.clone().applyMatrix4(inverse), free);

    const roll =
      (punch.roll + 0.13 * variation + punch.twist * (travel - 0.4)) * (1 - turning) +
      0.58 * turning +
      (incoming ? -0.19 : 0.145) * 4 * turning * (1 - turning);
    const tangent = new Vector3(0, 1, 0).cross(axis).normalize();
    const up = axis.clone().cross(tangent);
    const basis = new Matrix4().makeBasis(tangent, up, axis);
    const wrist = new Quaternion()
      .setFromRotationMatrix(basis)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), side * roll))
      .premultiply(new Quaternion().setFromRotationMatrix(inverse));
    return { center: center.toArray(), wrist };
  };
  return { n: n.toArray(), power, peak, drive, release, sample, follow: punch.follow, take };
}

export type Path = ReturnType<typeof approach>;
export type Contact = { load: number; pressure: number; point: Vector3; normal: Vector3 };

export function impulse(patch: Contact, path: Path, pose: Pose) {
  const force = new Vector3();
  if (patch.pressure > 0) {
    const amount =
      (0.54 * patch.load + 0.46 * Math.sqrt(patch.pressure / 100)) *
      (0.0057 + 0.00637 * path.power);
    force
      .fromArray(path.n)
      .negate()
      .lerp(patch.normal.clone().normalize(), 0.29)
      .normalize()
      .multiplyScalar(amount);
  }
  const world = new Quaternion().setFromEuler(new Euler(...pose.rotation));
  return { force: force.applyQuaternion(world), world };
}
type Impulse = ReturnType<typeof impulse>;

export class GloveMass {
  private offset = new Vector3();
  private speed = new Vector3();
  private rotation = new Vector3();
  private spin = new Vector3();
  private target = new Vector3();
  private inverse = new Quaternion();
  sample(t: number, path: Path, pose: Pose): Pad {
    const goal = path.sample(t, pose);
    if (t <= 0 || t >= path.release + 102) return goal;
    const weight = 1 - smooth(path.release + 54, path.release + 102, t);
    this.inverse.setFromEuler(new Euler(...pose.rotation)).invert();
    this.target.copy(this.offset).applyQuaternion(this.inverse);
    const center = new Vector3(...goal.center).addScaledVector(this.target, weight);
    const turn = this.rotation.clone().applyQuaternion(this.inverse);
    const twist = new Quaternion().setFromAxisAngle(
      turn.clone().normalize(),
      turn.length() * weight,
    );
    return { center: center.toArray(), wrist: goal.wrist.premultiply(twist) };
  }
  advance(pad: Pad, point: Vector3, { force, world }: Impulse, path: Path) {
    const reaction = force.clone().negate();
    const lever = point
      .clone()
      .sub(new Vector3(...pad.center))
      .applyQuaternion(world);
    const moment = lever.cross(reaction);

    this.speed
      .multiplyScalar(0.795)
      .addScaledVector(this.offset, -0.017)
      .addScaledVector(reaction, 2.09 - 0.98 * path.follow);
    this.offset.add(this.speed);
    this.spin
      .multiplyScalar(0.81)
      .addScaledVector(this.rotation, -0.014)
      .addScaledVector(moment, 0.00053);
    this.rotation.add(this.spin);
  }
}

export class Recoil {
  private head = new Vector3();
  private headSpeed = new Vector3();
  private shoulders = new Vector3();
  private shoulderSpeed = new Vector3();
  private rotation = new Vector3();
  private spin = new Vector3();
  private turn = new Vector3();
  private turnSpeed = new Vector3();
  readonly acceleration = new Vector3();
  readonly angularAcceleration = new Vector3();
  advance(point: Vector3, { force: push, world }: Impulse) {
    const force = push.clone();
    const torque = point.clone().sub(headPivot).applyQuaternion(world).cross(force);
    torque.multiply(new Vector3(0.000107, 0.000119, 0.000022));
    force.y *= 0.7;
    const neck = this.head
      .clone()
      .sub(this.shoulders)
      .multiplyScalar(0.00057)
      .addScaledVector(this.headSpeed, 0.033)
      .addScaledVector(this.shoulderSpeed, -0.033);
    this.acceleration.copy(force).sub(neck);
    this.head.add(this.headSpeed.add(this.acceleration));
    this.shoulders.add(
      this.shoulderSpeed
        .multiplyScalar(0.981)
        .addScaledVector(this.shoulders, -0.00015)
        .addScaledVector(neck, 0.24),
    );
    const twist = this.rotation
      .clone()
      .sub(this.turn)
      .multiplyScalar(0.00066)
      .addScaledVector(this.spin, 0.034)
      .addScaledVector(this.turnSpeed, -0.034);
    this.angularAcceleration.copy(torque).sub(twist);
    this.rotation.add(this.spin.add(this.angularAcceleration));

    const inverse = world.clone().invert();
    this.acceleration.applyQuaternion(inverse);
    this.angularAcceleration.applyQuaternion(inverse);
    this.turn.add(
      this.turnSpeed
        .multiplyScalar(0.978)
        .addScaledVector(this.turn, -0.00019)
        .addScaledVector(twist, 0.15),
    );
  }
  pose(t: number): Pose {
    const fade = t < 0 ? 0 : 1 - smooth(195, end, t);
    const offset = (p: Vector3, limit: number): V => {
      if (!fade) return [0, 0, 0];
      const u = p.length() / limit;
      return p
        .clone()
        .multiplyScalar(fade * (u ? Math.tanh(u) / u : 1))
        .toArray();
    };
    return {
      head: offset(this.head, 91),
      rotation: offset(this.rotation, 0.66),
      body: offset(this.shoulders, 51),
      turn: offset(this.turn, 0.19),
    };
  }
}

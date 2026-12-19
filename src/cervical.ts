import { Matrix4, Quaternion, Vector3 } from "three";
import type { Piece } from "./anatomy-data.ts";

export const joints = [
  [0, -43, -82],
  [0, -61, -78],
  [0, -81, -80],
  [0, -100, -79],
  [0, -119, -78],
  [0, -135, -79],
  [0, -149, -82],
  [0, -166, -82],
].map((p) => new Vector3(...p));

const rotation = [0.047, 0.609, 0.684, 0.76, 0.845, 0.922, 1];
const bend = [0.062, 0.208, 0.38, 0.562, 0.737, 0.884, 0.971];
const up = new Vector3(0, 1, 0);
const down = new Vector3(0, -1, 0);

export function neckChain() {
  const frames = Array.from({ length: 9 }, () => new Matrix4());
  const aim = new Vector3(),
    tangent = new Vector3(),
    axis = new Vector3(),
    pivot = new Vector3();
  const shoulder = new Quaternion(),
    local = new Quaternion(),
    spin = new Quaternion();
  const transform = (v: Vector3) => {
    axis.crossVectors(down, v);
    const length = axis.length();
    return axis.multiplyScalar(length > 1e-8 ? Math.atan2(length, -v.y) / length : 0);
  };
  return (neck: Matrix4) => {
    shoulder.setFromRotationMatrix(neck);

    aim.copy(joints[7]).applyMatrix4(neck).sub(joints[0]).normalize();
    aim.copy(transform(aim));
    tangent.copy(down).applyQuaternion(shoulder);
    tangent.copy(transform(tangent));
    aim.addScaledVector(tangent, -0.5).clampLength(0, 0.49);
    const yaw = 2 * Math.atan2(shoulder.y, shoulder.w);
    for (let i = 0; i < 7; i++) {
      const t = bend[i];
      axis
        .copy(tangent)
        .multiplyScalar(t)
        .addScaledVector(aim, 4.94 * t * (1 - t));
      const angle = axis.length();
      if (angle > 1e-8) local.setFromAxisAngle(axis.multiplyScalar(1 / angle), angle);
      else local.identity();
      local.multiply(spin.setFromAxisAngle(up, yaw * rotation[i]));

      pivot.copy(joints[i]).applyMatrix4(frames[i]);
      axis.copy(joints[i]).applyQuaternion(local);
      frames[i + 1].makeRotationFromQuaternion(local).setPosition(pivot.sub(axis));
    }
    frames[8].copy(neck);
    return frames;
  };
}

const levels = [-38, -52, -69, -91, -109, -127, -142, -157, -198];
function level(id: number, y: number) {
  if (id >= 12519 && id <= 12525) return id - 12518;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));

  if (id === 32530 || id === 32531) return 2 * clamp((-y - 39) / 40);
  if (id >= 32532 && id <= 32535) return clamp((-y - 35) / 17);
  if (id === 32536 || id === 32537) return 1 + clamp((-y - 55) / 28);
  const i = levels.findIndex((h) => h <= y);
  if (i === 0) return 0;
  if (i < 0) return 8;
  return i - 1 + (levels[i - 1] - y) / (levels[i - 1] - levels[i]);
}
const coupled = (id: number) =>
  id === 13408 ||
  id === 13409 ||
  (id >= 22728 && id <= 22877) ||
  (id >= 32530 && id <= 32537) ||
  id === 33586 ||
  id === 33587 ||
  (id >= 46309 && id <= 46318);

export function neckBindings(parts: Piece[], rest: Float32Array) {
  let offset = 0;
  const spans: { id: number; start: number; end: number }[] = [];
  for (const part of parts) {
    const end = offset + part.count * 3;
    if (part.kind === "spine" || coupled(part.id)) spans.push({ id: part.id, start: offset, end });
    offset = end;
  }
  if (!spans.length) return;
  const chain = neckChain();
  const weights = new Float32Array(rest.length / 3);
  for (const { id, start, end } of spans)
    for (let k = start; k < end; k += 3) weights[k / 3] = level(id, rest[k + 1]);
  return (out: Float32Array, neck: Matrix4) => {
    const frames = chain(neck);
    for (const { start, end } of spans)
      for (let k = start; k < end; k += 3) {
        const x = rest[k],
          y = rest[k + 1],
          z = rest[k + 2];
        const w = weights[k / 3],
          i = Math.min(7, Math.floor(w)),
          t = w - i;
        const a = frames[i].elements,
          b = frames[i + 1].elements;
        for (let j = 0; j < 3; j++) {
          const from = a[j] * x + a[j + 4] * y + a[j + 8] * z + a[j + 12];
          const to = b[j] * x + b[j + 4] * y + b[j + 8] * z + b[j + 12];
          out[k + j] = from + t * (to - from);
        }
      }
  };
}

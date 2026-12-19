import { smooth } from "../physics/motion.ts";
import type { Face } from "../physics/model.ts";

const landmarks = [
  [-177, 740],
  [-140, 679],
  [-121, 621],
  [-104, 568],
  [-90, 516],
  [-83, 496],
  [-73, 478],
  [-64, 461],
  [-48, 432],
  [-38, 403],
  [-15, 339],
  [-1, 304],
  [16, 267],
  [43, 205],
  [76, 142],
  [116, 56],
];
function latitude(y: number) {
  const end = landmarks.length - 1;
  if (y < landmarks[0][0]) return landmarks[0][1];
  for (let i = 1; i <= end; i++) {
    const [x0, y0] = landmarks[i - 1],
      [x1, y1] = landmarks[i];
    if (y > x1) continue;
    const before = landmarks[Math.max(0, i - 2)],
      after = landmarks[Math.min(end, i + 1)];
    const t = (y - x0) / (x1 - x0),
      m0 = ((y1 - before[1]) * (x1 - x0)) / (x1 - before[0]);
    const m1 = ((after[1] - y0) * (x1 - x0)) / (after[0] - x0);
    return y0 + t * (m0 + t * (3 * (y1 - y0) - 2 * m0 - m1 + t * (2 * (y0 - y1) + m0 + m1)));
  }
  return landmarks[end][1];
}
export function coordinates(face: Face) {
  const uv = new Float32Array(face.count * 2);
  for (let i = 0; i < face.count; i++) {
    const k = i * 7,
      x = face.skin[k],
      a = Math.abs(x),
      y = face.skin[k + 1],
      z = face.skin[k + 2];
    const side = smooth(36, 78, a) * smooth(26, -40, z);
    const ear = smooth(57, 74, a) * smooth(-28, -63, z);
    const mouth = smooth(-51, -68, y) * smooth(-104, -82, y);
    const u = (2.36 - 0.135 * mouth - 0.13 * smooth(5, 54, y)) * a;
    const longitude = u + (Math.atan2(a, z + 73) * 174 - u) * side;
    const chin = smooth(-70, -129, y) * (1 - smooth(0, 56, a));
    const frown =
      (8.31 - 3.35 * smooth(16, 43, a)) * smooth(-2, 7, y) * smooth(33, 15, y) * smooth(61, 41, a);
    const v = latitude(y + frown) - ear * 12 + chin * smooth(18, -19, z) * 24;
    uv[2 * i] = (320 + Math.sign(x) * longitude) / 640;
    uv[2 * i + 1] = (v - 48) / 704;
  }
  return uv;
}

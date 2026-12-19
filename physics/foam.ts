import { Matrix4 } from "three";
import { radius, type Pad } from "./motion.ts";

const pitch = 5,
  half = 14,
  width = half * 2 + 1;
export const flatFoam = new Float32Array(width * width);

const elasticity = 1.26;
export const retained = 0.34 / elasticity;
export function foamAt(field: Float32Array, x: number, y: number) {
  const u = x / pitch + half,
    v = y / pitch + half;
  const a = Math.floor(u),
    b = Math.floor(v);
  if (a < 0 || b < 0 || a >= width - 1 || b >= width - 1) return 0;
  const i = b * width + a,
    du = u - a,
    dv = v - b;
  return (
    ((1 - du) * field[i] + du * field[i + 1]) * (1 - dv) +
    ((1 - du) * field[i + width] + du * field[i + width + 1]) * dv
  );
}
export class Foam {
  private depth = flatFoam.slice();
  private speed = flatFoam.slice();
  private request = flatFoam.slice();
  private inverse = new Matrix4();
  private mirror = 1;
  private active = false;
  begin(pad: Pad, side: number) {
    this.inverse.makeRotationFromQuaternion(pad.wrist).transpose();
    this.mirror = side;
    this.request.fill(0);
  }
  contact(x: number, y: number, z: number, overlap: number) {
    const m = this.inverse.elements;
    const a = (m[0] * x + m[4] * y + m[8] * z) * this.mirror;
    const b = m[1] * x + m[5] * y + m[9] * z;
    const c = m[2] * x + m[6] * y + m[10] * z;
    if (c >= 0) return 0;

    const stored = foamAt(this.depth, a, b);
    const compression = elasticity * (overlap - retained * stored);
    if (compression <= 0) return 0;
    const u = a / pitch + half,
      v = b / pitch + half;
    for (let j = Math.max(1, Math.round(v) - 2); j <= Math.min(width - 2, Math.round(v) + 2); j++) {
      for (
        let i = Math.max(1, Math.round(u) - 2);
        i <= Math.min(width - 2, Math.round(u) + 2);
        i++
      ) {
        const k = j * width + i;

        this.request[k] = Math.max(this.request[k], overlap - 0.88 * ((i - u) ** 2 + (j - v) ** 2));
      }
    }
    this.active = true;
    return compression;
  }
  advance() {
    if (!this.active) return flatFoam;
    const d = this.depth,
      v = this.speed;
    let peak = 0;
    for (let j = 1; j < width - 1; j++)
      for (let i = 1; i < width - 1; i++) {
        const k = j * width + i;
        const spread = d[k - 1] + d[k + 1] + d[k - width] + d[k + width] - 4 * d[k];
        const gap = this.request[k] - d[k];
        v[k] = 0.59 * v[k] + (gap > 0 ? 0.23 : 0.043) * gap + 0.043 * spread;
      }
    for (let k = 0; k < d.length; k++) {
      d[k] = Math.max(0, Math.min(radius * 0.46, d[k] + v[k]));
      if (d[k] === 0) v[k] = 0;
      peak = Math.max(peak, d[k]);
    }
    if (peak < 0.001) {
      this.active = false;
      d.fill(0);
      v.fill(0);
      return flatFoam;
    }
    return d.slice();
  }
}

export function foamShape(field: Float32Array) {
  let sum = 0,
    depth = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < field.length; i++) {
    const d = field[i];
    sum += d;
    depth = Math.max(depth, d);
    x += d * ((i % width) - half);
    y += d * (Math.floor(i / width) - half);
  }
  const scale = pitch / Math.max(sum, 1e-6);
  return {
    x: x * scale,
    y: y * scale,
    depth,
    spread: 6 * Math.tanh((sum * pitch * pitch) / 34000),
  };
}

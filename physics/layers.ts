import type { Volume } from "./model.ts";
import { clamp, smooth } from "./motion.ts";

export const bell = (x: number, y: number) => Math.exp(-x * x - y * y);
const layers = new WeakMap<Volume, ReturnType<typeof prepare>>();

function prepare(v: Volume) {
  const { surface, count, points: p } = v;
  const depth = new Float32Array(count);
  const decay = new Float32Array(count);
  const masks = new Float32Array(count * 4);
  const modes = new Float32Array(count * 12);
  const bias = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const k = i * 5,
      x = p[k],
      y = p[k + 1],
      z = p[k + 2],
      a = Math.abs(x),
      sign = Math.tanh(x / 4);
    if (i >= surface) {
      let squared = Infinity,
        nearest = 0;
      for (let j = 0; j < surface * 5; j += 5) {
        const d = (p[j] - x) ** 2 + (p[j + 1] - y) ** 2 + (p[j + 2] - z) ** 2;
        if (d < squared) {
          squared = d;
          nearest = j;
        }
      }
      const ax = Math.abs(p[nearest]),
        h = p[nearest + 1];
      const thickness =
        ax < 24 && Math.abs(h + 74) < 16 ? 5.3 : ax > 24 && h < -20 && h > -74 ? 15 : 10;
      depth[i] = clamp(Math.sqrt(squared) / thickness);
    }
    const d = depth[i];

    decay[i] = i < surface ? 0.842 : 0.812 - 0.092 * smooth(0.52, 0.92, d);
    const lipSign = p[k + 3];
    const oral = bell(a / 22, (y + 73) / 12) * smooth(8, 24, z + 0.018 * a * a);
    const cheek = bell((a - 41) / 22, (y + 42) / 24) * smooth(-24, 4, z);
    const nose = bell((a - 10) / 13, (y + 38) / 11) * smooth(10, 28, z);
    const m = 4 * i;
    masks[m] = lipSign > 0 ? oral : 0;
    masks[m + 1] = lipSign < 0 ? oral : 0;
    masks[m + 2] = cheek;
    masks[m + 3] = nose;
    bias[i] = smooth(-9, 9, x);

    const j = 12 * i;
    const free = 1 - 0.72 * d;
    if (lipSign) {
      const angle = lipSign * 0.75;
      const yy = y + (lipSign > 0 ? 66.4 : 79);
      const zz = z - 26 + 0.017 * x * x;
      const slot = j + (lipSign > 0 ? 0 : 3);
      modes[slot + 1] = free * oral * ((Math.cos(angle) - 1) * yy - Math.sin(angle) * zz);
      modes[slot + 2] = free * oral * (Math.sin(angle) * yy + (Math.cos(angle) - 1) * zz);
    }
    const front = smooth(-14, 6, z);
    const rim = bell((a - 34) / 18, (y + 21) / 10) * front * smooth(-5, -18, y);
    const fold = bell((a - 24 + (y + 52) * 0.31) / 4.4, (y + 49) / 18) * front;
    const mass = bell((a - 34) / 16, (y + 32) / 18) * front;
    modes[j + 6] = -sign * free * (2.7 * mass + 1.1 * rim);
    modes[j + 7] = free * (4.3 * mass + 2.4 * rim + 1.6 * fold);
    modes[j + 8] = free * (3.9 * rim + 2.6 * mass - 3.9 * fold);
    const wing = bell((a - 13.4) / 6.9, (y + 41) / 6.8) * smooth(11, 24, z);
    const tip = bell(a / 12, (y + 36) / 11) * smooth(21, 36, z);
    modes[j + 9] = -sign * free * 4.4 * wing;
    modes[j + 10] = free * (2.5 * wing + 1.6 * tip);
    modes[j + 11] = -free * (2.9 * wing + 2.3 * tip);
  }
  return { depth, decay, masks, modes, bias };
}

export function material(v: Volume) {
  let field = layers.get(v);
  if (!field) {
    field = prepare(v);
    layers.set(v, field);
  }
  return field;
}

export class LocalResponse {
  private tissue: ReturnType<typeof prepare>;
  private sum = new Float32Array(8);
  private peak = new Float32Array(8);
  private speed = new Float32Array(8);
  readonly state = new Float32Array(8);
  readonly offsets: Float32Array;
  constructor(v: Volume) {
    this.tissue = material(v);
    this.offsets = new Float32Array(v.count * 3);
  }
  load(i: number, compression: number, area: number) {
    const { masks, bias } = this.tissue;
    const right = bias[i];
    for (let j = 0; j < 4; j++) {
      const amount = compression * masks[i * 4 + j];
      if (amount < 0.001) continue;
      this.sum[j] += amount * (1 - right) * area;
      this.sum[j + 4] += amount * right * area;
      this.peak[j] = Math.max(this.peak[j], amount * (1 - right));
      this.peak[j + 4] = Math.max(this.peak[j + 4], amount * right);
    }
  }
  advance() {
    const { speed, state, sum, peak, offsets } = this;
    const { modes, bias } = this.tissue;
    for (let j = 0; j < 8; j++) {
      const mode = j % 4;
      const norm = mode < 2 ? 1400 : mode === 2 ? 9400 : 2400;
      const target = Math.tanh((0.65 * peak[j]) / 11 + sum[j] / norm);
      const stiffness = mode === 2 ? 0.045 : mode === 3 ? 0.085 : 0.11;
      speed[j] = speed[j] * (mode === 2 ? 0.71 : 0.58) + stiffness * (target - state[j]);
      state[j] += speed[j];
    }
    sum.fill(0);
    peak.fill(0);
    for (let i = 0; i < bias.length; i++) {
      const o = 3 * i,
        k = 12 * i,
        right = bias[i];
      let x = 0,
        y = 0,
        z = 0;
      for (let j = 0; j < 4; j++) {
        const gain = state[j] + right * (state[j + 4] - state[j]);
        x += modes[k + 3 * j] * gain;
        y += modes[k + 3 * j + 1] * gain;
        z += modes[k + 3 * j + 2] * gain;
      }
      offsets[o] = x;
      offsets[o + 1] = y;
      offsets[o + 2] = z;
    }
  }
}

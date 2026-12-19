import { Matrix4, Vector3 } from "three";
import { skullMatrix, start, end, smooth } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Surface } from "./surface.ts";
import type { Lock } from "./guides.ts";

const nodes = 4,
  block = nodes * 3,
  stride = 7,
  row = (nodes + 1) * stride;
const dt = 2,
  unit = 256;
const steps = (end - start) / dt + 1;
export type Rig = { count: number; data: Float32Array; rates: Float32Array };

export function bindings(surface: Surface, locks: Lock[]): Rig {
  const p = surface.rest,
    bins = new Map<number, number[]>();
  function cell(x: number, y: number, z: number) {
    return Math.floor(x / 12) + 32 * Math.floor(y / 12) + 1024 * Math.floor(z / 12);
  }
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] < 18) continue;
    const k = cell(p[i], p[i + 1], p[i + 2]);
    const list = bins.get(k);
    if (list) list.push(i);
    else bins.set(k, [i]);
  }
  const data = new Float32Array(row * locks.length),
    rates = new Float32Array(locks.length);
  const normal = new Vector3(),
    gap = new Vector3();
  for (let i = 0; i < locks.length; i++) {
    const l = locks[i];
    let length = 0;
    for (let j = 0; j <= nodes; j++) {
      const q = l.points[j * 3],
        k = i * row + j * stride;
      q.toArray(data, k);
      if (j === 0) continue;
      length += q.distanceTo(l.points[(j - 1) * 3]);
      let best = Infinity,
        index = -1;
      const key = cell(q.x, q.y, q.z);
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++) {
            const list = bins.get(key + x + y * 32 + z * 1024);
            if (!list) continue;
            for (const f of list) {
              const d = (p[f] - q.x) ** 2 + (p[f + 1] - q.y) ** 2 + (p[f + 2] - q.z) ** 2;
              if (d < best) {
                best = d;
                index = f;
              }
            }
          }
      if (index < 0) normal.copy(l.normal);
      else normal.fromArray(surface.normals, index).normalize();
      normal.toArray(data, k + 3);
      gap.copy(q).sub(index < 0 ? l.points[0] : new Vector3().fromArray(p, index));
      data[k + 6] = Math.max(0, gap.dot(normal) - 0.34);
    }

    rates[i] =
      Math.min(0.11, Math.max(0.039, 1.49 / (length + 1.4))) *
      (0.99 + 0.143 * Math.sin(i * 4.73) + 0.076 * Math.cos(i * 8.19));
  }
  return { count: locks.length, data, rates };
}

function fields(frames: Snapshot[]) {
  const field = new Float64Array(steps * 12);
  const a = new Matrix4(),
    tmp = new Matrix4();
  let m1 = skullMatrix(frames[0]),
    m2 = m1;
  for (let i = 1; i < steps; i++) {
    const m = skullMatrix(frames[i * dt]);
    for (let j = 0; j < 16; j++)
      a.elements[j] = m.elements[j] - 2 * m1.elements[j] + m2.elements[j];
    tmp.copy(m).invert().multiply(a);
    for (let j = 0; j < 12; j++) field[i * 12 + j] = tmp.elements[(j % 4) * 4 + Math.floor(j / 4)];
    m2 = m1;
    m1 = m;
  }
  return field;
}

export function simulateLocks(frames: Snapshot[], rig?: Rig) {
  if (!rig || !rig.count) return new Int16Array();
  const { data, count, rates } = rig,
    field = fields(frames);
  const output = new Int16Array(steps * count * block);
  const p = new Float64Array((nodes + 1) * 3),
    prev = p.slice(),
    len = new Float64Array(nodes + 1);
  const fade = new Float64Array(steps);
  for (let s = 0; s < steps; s++) fade[s] = unit * (1 - smooth(241, end, start + s * dt));
  for (let lock = 0; lock < count; lock++) {
    const base = lock * row;
    for (let j = 0; j <= nodes; j++) {
      const k = j * 3,
        t = base + j * stride;
      p[k] = data[t];
      p[k + 1] = data[t + 1];
      p[k + 2] = data[t + 2];
      if (j) len[j] = Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
    }
    prev.set(p);
    const omega = rates[lock];
    const memory = 0.029 + omega * 0.53,
      rootFreedom = 1 - 0.84 * memory;
    for (let s = 1; s < steps; s++) {
      const b = s * 12;
      const center = frames[s * dt].center;

      for (let j = 1; j <= nodes; j++) {
        const k = j * 3,
          t = base + stride * j;
        const x = p[k],
          y = p[k + 1],
          z = p[k + 2];
        const bend = omega * (1 + 0.047 * (nodes - j) ** 2);
        const damping = 1 - 1.03 * bend * dt,
          stiffness = (bend * dt) ** 2;
        const inertia = 0.63 + 0.09 * j;
        for (let c = 0; c < 3; c++) {
          const a = b + 4 * c;
          const force = field[a] * x + field[a + 1] * y + field[a + 2] * z + field[a + 3];
          const position = p[k + c];
          p[k + c] +=
            damping * (position - prev[k + c]) -
            inertia * force +
            stiffness * (data[t + c] - position);
          prev[k + c] = position;
        }
      }

      for (let c = 0; c < 3; c++)
        p[3 + c] = p[3 + c] * rootFreedom + data[base + stride + c] * (1 - rootFreedom);
      for (let j = 1; j < nodes; j++) {
        const k = 3 * j,
          t = base + stride * j;
        for (let c = 0; c < 3; c++) {
          const error =
            p[k + c + 3] -
            data[t + stride + c] +
            (p[k + c - 3] - data[t - stride + c]) -
            2 * (p[k + c] - data[t + c]);
          const corr = memory * error;
          if (j > 1) p[k + c - 3] -= corr;
          p[k + c] += 2 * corr;
          p[k + c + 3] -= corr;
        }
      }

      for (let pass = 0; pass < 2; pass++)
        for (let j = 1; j <= nodes; j++) {
          const k = 3 * j,
            t = base + j * stride;
          let x = p[k],
            y = p[k + 1],
            z = p[k + 2];
          const nx = data[t + 3],
            ny = data[t + 4],
            nz = data[t + 5];
          const inset =
            (x - data[t]) * nx + (y - data[t + 1]) * ny + (z - data[t + 2]) * nz + data[t + 6];
          if (inset < 0) {
            x -= nx * inset;
            y -= ny * inset;
            z -= nz * inset;
          }
          const gx = x - center[0],
            gy = y - center[1],
            gz = z - center[2],
            d = gx * gx + gy * gy + gz * gz;
          if (d < 65 * 65 && d > 1e-6) {
            const lift = 65 / Math.sqrt(d) - 1;
            x += gx * lift;
            y += gy * lift;
            z += gz * lift;
          }
          const dx = x - p[k - 3],
            dy = y - p[k - 2],
            dz = z - p[k - 1];
          const scale = 1 - len[j] / Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-12);
          const w = pass === 0 && j > 1 ? 0.38 : 0;
          p[k - 3] += dx * scale * w;
          p[k - 2] += dy * scale * w;
          p[k - 1] += dz * scale * w;
          p[k] = x - dx * scale * (1 - w);
          p[k + 1] = y - dy * scale * (1 - w);
          p[k + 2] = z - dz * scale * (1 - w);
        }
      const dst = (s * count + lock) * block;
      for (let j = 0; j < nodes; j++) {
        const k = 3 * j + 3,
          t = base + stride * (j + 1);
        for (let c = 0; c < 3; c++)
          output[dst + k + c - 3] = Math.round(fade[s] * (p[k + c] - data[t + c]));
      }
    }
  }
  return output;
}
export function sampleTip(hair: Int16Array, index: number, time: number, out: Vector3) {
  const age = Math.max(0, Math.min((time - start) / dt, steps - 1));
  const i = Math.floor(age),
    t = age - i,
    span = hair.length / steps;
  const a = i * span + index * block + block - 3,
    b = i === steps - 1 ? a : a + span;
  const left = (1 - t) / unit,
    right = t / unit;
  return out.set(
    hair[a] * left + hair[b] * right,
    hair[a + 1] * left + hair[b + 1] * right,
    hair[a + 2] * left + hair[b + 2] * right,
  );
}

export function sampleLocks(
  hair: Int16Array,
  time: number,
  rest: Float32Array,
  buffer: Float32Array,
) {
  if (!hair.length) {
    buffer.set(rest);
    return;
  }
  const age = Math.max(0, Math.min((time - start) / dt, steps - 1));
  const i = Math.floor(age),
    t = age - i,
    span = hair.length / steps;
  const a = i * span,
    b = i === steps - 1 ? a : a + span;
  const left = (1 - t) / unit,
    right = t / unit;
  for (let h = 0, k = 0; h < span; h += block, k += 52) {
    for (let c = 0; c < 3; c++) {
      let f0 = 0,
        f1 = 0,
        f2 = hair[a + h + c] * left + hair[b + h + c] * right;
      for (let j = 0; j < nodes; j++) {
        const q = h + c + (j + 1) * 3;
        const f3 = j === nodes - 1 ? 2 * f2 - f1 : hair[a + q] * left + hair[b + q] * right;
        const v0 = (f2 - f0) * 0.5,
          v1 = (f3 - f1) * 0.5;
        const r = k + j * 12 + c;
        buffer[r + 4] = rest[r + 4] + (20 * f1 + 7 * f2 + 4 * v0 - 2 * v1) / 27;
        buffer[r + 8] = rest[r + 8] + (7 * f1 + 20 * f2 + 2 * v0 - 4 * v1) / 27;
        buffer[r + 12] = rest[r + 12] + f2;
        f0 = f1;
        f1 = f2;
        f2 = f3;
      }
    }
  }
}

export function continueHair(current: Int16Array, previous: Int16Array, exit: number) {
  if (!previous.length || !current.length || exit === end) return current;
  const result = current.slice();
  const span = previous.length / steps;
  for (let t = start; t < 30; t += dt) {
    const i = (t - start) / dt;
    const age = Math.min(steps - 1, (exit - start) / dt + i);
    const j = Math.floor(age),
      f = age - j;
    const fade = 1 - smooth(-60, 30, t);
    const a = (1 - f) * fade,
      b = f * fade;
    const first = j * span,
      second = Math.min(j + 1, steps - 1) * span,
      out = i * span;
    if (!b) {
      for (let k = 0; k < span; k++) result[out + k] += Math.round(previous[first + k] * a);
    } else {
      for (let k = 0; k < span; k++)
        result[out + k] += Math.round(previous[first + k] * a + previous[second + k] * b);
    }
  }
  return result;
}

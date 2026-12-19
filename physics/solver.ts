import { Vector3 } from "three";
import { expression, jawMatrix, Mandible, type Expression, type JawPose } from "./response.ts";
import { material, LocalResponse, bell } from "./layers.ts";
import { Foam, flatFoam } from "./foam.ts";
import type { Volume } from "./model.ts";
import {
  approach,
  GloveMass,
  impulse,
  clamp,
  defaultPunch,
  defaultStrength,
  end,
  radius,
  Recoil,
  smooth,
  start,
  type Pose,
  type Pad,
  type V,
} from "./motion.ts";
export { shots, start, end, radius, smooth } from "./motion.ts";
export { bell } from "./layers.ts";
export type Snapshot = Pose &
  JawPose &
  Expression &
  Pad & {
    pressure: number;
    foam: Float32Array;
    local: Float32Array;
    disp: Float32Array;
    side: number;
    load: number;
  };

export class Tissue {
  onContact?: (i: number, t: number, weight: number, crush: number, slide: number) => void;
  onDentalContact?: (i: number, t: number, penetration: number) => void;
  readonly guarded: boolean;
  volume: Volume;
  side: number;
  shot: number;
  path: ReturnType<typeof approach>;
  private x: Float32Array;
  private rest: Float32Array;
  private base: Float32Array;
  private prev: Float32Array;
  private edges: Uint16Array;
  private lengths: Float32Array;
  private stiffness: Float32Array;
  private decay: Float32Array;
  private response: LocalResponse;
  private v6: Float32Array;
  private alpha: Float32Array;
  private softness: Float32Array;
  private inertia: Float32Array;
  private tether: Float32Array;
  private slip: Float32Array;
  private delayed: Float32Array;
  private area: Float32Array;
  private recoil = new Recoil();
  private glove = new GloveMass();
  private foam = new Foam();
  private peakTime = 0;
  private lastContact = 0;
  private upper: number[] = [];
  private lower: number[] = [];
  private cache: Snapshot[] = [];
  private reached = -1;
  private mandible = new Mandible();
  private totalImpulse = 0;
  private empty: Float32Array;
  constructor(
    vol: Volume,
    shot = 0,
    side = 1,
    type = defaultPunch,
    strength = defaultStrength,
    guarded = false,
    includeInterior = false,
    take = 0,
  ) {
    this.guarded = guarded;
    this.volume = vol;
    this.shot = shot;
    this.side = side;
    this.path = approach(shot, side, vol, type, strength, take);
    const { points: p, count, tets: t, surface } = vol;
    const x = new Float32Array(3 * count);
    this.response = new LocalResponse(vol);
    const { depth, decay } = material(vol);
    this.decay = decay;
    this.empty = new Float32Array(3 * (includeInterior ? count : surface));
    this.softness = new Float32Array(count);
    this.inertia = new Float32Array(count);
    this.tether = new Float32Array(count);
    this.slip = new Float32Array(count);
    this.delayed = new Float32Array(x.length);
    this.area = new Float32Array(surface);
    for (let i = 0; i < count; i++) {
      const h = i * 5,
        a = Math.abs(p[h]),
        y = p[h + 1],
        z = p[h + 2];
      x.set(p.subarray(h, h + 3), 3 * i);
      const lip = bell(a / 24, (y + 73) / 14),
        cheek = bell((a - 40) / 21, (y + 46) / 28);
      const tip = bell(a / 18, (y + 37) / 13) * smooth(9, 28, z);
      const orbit = bell((a - 32) / 14, (y + 1) / 11);
      const border =
        smooth(72, 53, a) * smooth(36, 12, y) * smooth(-118, -97, y) * smooth(-35, -8, z);
      const chin = bell((a - 18) / 28, (y + 98) / 15) * smooth(-9, 8, z);
      const s = clamp(
        0.18 +
          0.225 * chin +
          0.71 * lip +
          0.65 * cheek +
          0.82 * tip +
          0.41 * bell((a - 32) / 21, y / 20) -
          0.34 * orbit,
      );

      if (i < surface) {
        const spacing =
          a < 26 && Math.abs(y + 72) < 15 && z > 3
            ? 2.3
            : a < 19 && y < -5 && y > -50 && z > 17
              ? 3.25
              : y < 10 && y > -15
                ? 4
                : 5.2;
        this.area[i] = spacing * spacing;
      }
      this.softness[i] = s * border;

      this.inertia[i] =
        this.softness[i] *
        (0.34 + 0.062 * cheek + 0.036 * lip - 0.21 * tip) *
        (1 - 0.43 * depth[i]);
      this.tether[i] =
        (0.027 + 0.106 * (1 - s) ** 2) * border + 0.55 * (1 - border) + 0.119 * depth[i] ** 2;
      if (i < surface && p[h + 3] && z > 20 - 0.021 * a * a && Math.abs(y + 73) < 6)
        (p[h + 3] > 0 ? this.upper : this.lower).push(i * 3);
    }
    this.x = x;
    this.rest = x.slice();
    this.prev = x.slice();
    this.base = x.slice();
    const ids = new Set<number>();
    this.v6 = new Float32Array(t.length / 4);
    this.alpha = new Float32Array(t.length / 4);
    for (let k = 0; k < t.length; k += 4) {
      for (let i = k; i < k + 3; i++)
        for (let j = i + 1; j < k + 4; j++) {
          const a = t[i],
            b = t[j];
          ids.add(Math.min(a, b) * count + Math.max(a, b));
        }
      const i = t[k] * 3,
        j = t[k + 1] * 3,
        l = t[k + 2] * 3,
        h = t[k + 3] * 3;
      const ax = x[j] - x[i],
        ay = x[j + 1] - x[i + 1],
        az = x[j + 2] - x[i + 2];
      const bx = x[l] - x[i],
        by = x[l + 1] - x[i + 1],
        bz = x[l + 2] - x[i + 2];
      const cx = x[h] - x[i],
        cy = x[h + 1] - x[i + 1],
        cz = x[h + 2] - x[i + 2];
      const v = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
      this.v6[k / 4] = v;
      this.alpha[k / 4] = 1.5 * Math.pow(Math.abs(v), 4 / 3);
    }
    this.edges = new Uint16Array(ids.size * 2);
    this.lengths = new Float32Array(ids.size);
    this.stiffness = new Float32Array(ids.size);
    let j = 0;
    for (const key of ids) {
      const a = Math.floor(key / count) * 3,
        b = (key % count) * 3;
      this.edges[j * 2] = a;
      this.edges[j * 2 + 1] = b;
      const da = depth[a / 3],
        db = depth[b / 3];

      this.stiffness[j] =
        da + db === 0 ? 0.102 : 0.056 + 0.071 * da * db - 0.018 * Math.abs(da - db);
      this.lengths[j++] = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]);
    }
  }
  private elasticity() {
    const x = this.x,
      e = this.edges,
      l = this.lengths;
    for (let k = 0; k < e.length; k += 2) {
      const i = e[k],
        j = e[k + 1],
        a = x[j] - x[i],
        b = x[j + 1] - x[i + 1],
        c = x[j + 2] - x[i + 2];
      const s = this.stiffness[k / 2] * (1 - l[k / 2] / Math.sqrt(a * a + b * b + c * c + 1e-12));
      x[i] += s * a;
      x[i + 1] += s * b;
      x[i + 2] += s * c;
      x[j] -= s * a;
      x[j + 1] -= s * b;
      x[j + 2] -= s * c;
    }
  }
  private constrainVolume(repair = false) {
    const x = this.x;
    let collapsed = false;

    const t = this.volume.tets;
    for (let k = 0; k < t.length; k += 4) {
      const i = t[k] * 3,
        j = t[k + 1] * 3,
        l = t[k + 2] * 3,
        h = t[k + 3] * 3;
      const ax = x[j] - x[i],
        ay = x[j + 1] - x[i + 1],
        az = x[j + 2] - x[i + 2];
      const bx = x[l] - x[i],
        by = x[l + 1] - x[i + 1],
        bz = x[l + 2] - x[i + 2];
      const cx = x[h] - x[i],
        cy = x[h + 1] - x[i + 1],
        cz = x[h + 2] - x[i + 2];
      const jx = by * cz - bz * cy,
        jy = bz * cx - bx * cz,
        jz = bx * cy - by * cx;
      const v = ax * jx + ay * jy + az * jz;
      const rest = this.v6[k / 4];
      const ratio = v / rest;
      if (repair && ratio > 0.56) continue;
      if (ratio < 0.56) collapsed = true;
      const lx = cy * az - cz * ay,
        ly = cz * ax - cx * az,
        lz = cx * ay - cy * ax;
      const hx = ay * bz - az * by,
        hy = az * bx - ax * bz,
        hz = ax * by - ay * bx;
      const ix = -jx - lx - hx,
        iy = -jy - ly - hy,
        iz = -jz - lz - hz;
      const recovery = repair ? 0.78 * rest - v : 0.69 * (rest - v);
      const d =
        recovery /
        (jx * jx +
          jy * jy +
          jz * jz +
          lx * lx +
          ly * ly +
          lz * lz +
          hx * hx +
          hy * hy +
          hz * hz +
          ix * ix +
          iy * iy +
          iz * iz +
          (repair ? 0.005 : 1) * this.alpha[k / 4]);
      x[i] += d * ix;
      x[i + 1] += d * iy;
      x[i + 2] += d * iz;
      x[j] += d * jx;
      x[j + 1] += d * jy;
      x[j + 2] += d * jz;
      x[l] += d * lx;
      x[l + 1] += d * ly;
      x[l + 2] += d * lz;
      x[h] += d * hx;
      x[h + 1] += d * hy;
      x[h + 2] += d * hz;
    }
    return collapsed;
  }
  private lips() {
    const x = this.x;
    for (const u of this.upper)
      for (const l of this.lower) {
        const dx = x[u] - x[l],
          dz = x[u + 2] - x[l + 2],
          dd = dx * dx + dz * dz;
        if (dd > 10) continue;
        const gap = x[u + 1] - x[l + 1];
        if (gap > 2) continue;

        const clearance = Math.max(0, Math.min(0.88, this.rest[u + 1] - this.rest[l + 1]));
        const d =
          (1 - dd * 0.1) *
          (gap < clearance ? 0.43 * (clearance - gap) : -0.006 * (gap - clearance));
        x[u + 1] += d;
        x[l + 1] -= d;
      }
  }
  private advance(t: number, pad: Pad, prior: Pad, jaw: JawPose) {
    const x = this.x,
      p = this.prev,
      r = this.rest,
      b = this.base,
      v = this.volume,
      vol = v.points;
    this.foam.begin(pad, this.side);
    const [gx, gy, gz] = pad.center;
    const point = new Vector3(),
      normal = new Vector3();
    const linear = this.recoil.acceleration;
    const spinAccel = this.recoil.angularAcceleration;
    const accel = [0, 0, 0];
    const dx = gx - prior.center[0],
      dy = gy - prior.center[1],
      dz = gz - prior.center[2];

    const dq = pad.wrist.clone().multiply(prior.wrist.clone().invert());
    const spin = 2 * Math.sign(dq.w);
    const wx = spin * dq.x,
      wy = spin * dq.y,
      wz = spin * dq.z;
    const hinge = jawMatrix(jaw);
    const m = hinge.elements;
    const inv = hinge.clone().invert().elements;
    let load = 0,
      pressure = 0,
      jawLoad = 0;
    for (let i = 0; i < v.count; i++) {
      const o = i * 3,
        j = vol[i * 5 + 4];
      const rx = r[o],
        y = r[o + 1],
        z = r[o + 2];
      b[o] = rx + j * (m[0] * rx + m[4] * y + m[8] * z + m[12] - rx);
      b[o + 1] = y + j * (m[1] * rx + m[5] * y + m[9] * z + m[13] - y);
      b[o + 2] = z + j * (m[2] * rx + m[6] * y + m[10] * z + m[14] - z);
      const k = this.tether[i],
        soft = this.softness[i];

      accel[0] = linear.x + spinAccel.y * (z + 79) - spinAccel.z * (y + 52);
      accel[1] = linear.y + spinAccel.z * r[o] - spinAccel.x * (z + 79);
      accel[2] = linear.z + spinAccel.x * (y + 52) - spinAccel.y * r[o];
      for (let h = o; h < o + 3; h++) {
        const pos = x[h];

        const strain = pos - b[h];
        this.delayed[h] += (strain - this.delayed[h]) * (this.slip[i] > 0 ? 0.065 : 0.032);
        x[h] =
          pos +
          (this.decay[i] + 0.044 * soft) * (pos - p[h]) +
          k * (0.37 * soft * this.delayed[h] - strain) +
          (0.031 + 0.037 * soft) * this.response.offsets[h] -
          this.inertia[i] * accel[h - o];
        p[h] = pos;
      }
      if (i >= v.surface || t > this.path.release + 12) continue;
      const a = x[o] - gx,
        f = x[o + 1] - gy,
        g = x[o + 2] - gz;
      const d = Math.sqrt(a * a + f * f + g * g);
      if (d >= radius) {
        this.slip[i] = 0;
        continue;
      }
      const crush = this.foam.contact(a, f, g, radius - d);
      if (!crush) {
        this.slip[i] = 0;
        continue;
      }
      this.response.load(i, crush, this.area[i]);
      const weight = crush * this.area[i];
      pressure += weight;
      point.x += x[o] * weight;
      point.y += x[o + 1] * weight;
      point.z += x[o + 2] * weight;
      normal.x += (a * weight) / d;
      normal.y += (f * weight) / d;
      normal.z += (g * weight) / d;
      const amount = crush * (0.011 + 0.118 * soft);
      const tangential = (dx * a + dy * f + dz * g) / (d * d);

      const tx = dx - a * tangential + 0.6 * (wy * g - wz * f);
      const ty = dy - f * tangential + 0.6 * (wz * a - wx * g);
      const tz = dz - g * tangential + 0.6 * (wx * f - wy * a);
      this.slip[i] = Math.min(0.49, this.slip[i] + 0.047 * crush);
      const friction = Math.min(
        this.slip[i],
        (0.083 * crush) / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-6),
      );
      const grip = friction * Math.sqrt(soft) * smooth(-1.05, 0.1, tangential * d);
      this.onContact?.(i, t, weight, crush, grip * Math.sqrt(tx * tx + ty * ty + tz * tz));
      x[o] += (a / d) * amount + grip * tx;
      x[o + 1] += (f / d) * amount + grip * ty;
      x[o + 2] += (g / d) * amount + grip * tz;
      load = Math.max(load, crush);
      jawLoad = Math.max(jawLoad, crush * j);
    }
    this.response.advance();
    this.elasticity();
    this.constrainVolume();
    this.lips();

    for (let i = 0; i < v.count; i++) {
      const k = 3 * i;
      if (!vol[5 * i + 3]) continue;
      const lower = vol[5 * i + 3] < 0;
      const a = x[k],
        f = x[k + 1],
        g = x[k + 2];
      const xx = lower ? inv[0] * a + inv[4] * f + inv[8] * g + inv[12] : a;
      const yy = (lower ? inv[1] * a + inv[5] * f + inv[9] * g + inv[13] : f) + 70;
      const zz = lower ? inv[2] * a + inv[6] * f + inv[10] * g + inv[14] : g;
      const outside = (lower ? 17.2 : 20.7) - 0.022 * xx * xx - 0.045 * yy * yy;

      const shell = 23.85 - 0.021 * a * a - 0.012 * (f + 67) ** 2;
      const height = this.guarded
        ? smooth(-77.2, -72.6, f) * smooth(-54, -60, f) * smooth(31, 23, Math.abs(a))
        : 0;
      const target = height > 0 ? Math.max(outside, zz + height * (shell - g)) : outside;
      const stop = Math.min(target, r[k + 2] - 0.05);
      if (zz < stop) {
        const dent = stop - zz;
        if (t <= this.path.release + 5) this.onDentalContact?.(i, t, dent);

        const friction = ((0.16 - 0.067 * height) * dent) / (1 + 0.002 * xx * xx + 0.008 * yy * yy);
        x[k] += friction * 0.044 * xx;
        x[k + 1] += friction * 0.09 * yy;
        x[k + 2] += dent;
      }
    }

    if (t < this.path.release + 55)
      for (let i = 0; i < 9; i++) if (!this.constrainVolume(true)) break;
    return { load, pressure, point, normal, jawLoad };
  }
  private frame(t: number): Snapshot {
    const pose = this.recoil.pose(t);
    const pad = this.glove.sample(t, this.path, pose);
    const dynamic = t >= 0 && t <= 195;
    const fade = dynamic ? 1 - smooth(148, 195, t) : 0;
    const jaw = this.mandible.pose(fade);
    const cues = expression(t, this.path, this.side, pad, pose, t < 0 ? 0 : this.totalImpulse);
    let load = 0,
      pressure = 0;
    if (t >= 0) {
      const prior = t === 0 ? this.path.sample(-1, pose) : this.cache[t - 1];
      const patch = dynamic
        ? this.advance(t, pad, prior, jaw)
        : { load: 0, pressure: 0, jawLoad: 0, point: new Vector3(), normal: new Vector3() };
      load = patch.load;
      pressure = patch.pressure;
      const push = impulse(patch, this.path, pose);
      if (pressure > 0) patch.point.divideScalar(pressure);
      this.glove.advance(pad, patch.point, push, this.path);
      this.recoil.advance(patch.point, push);
      this.totalImpulse += push.force.length();
      this.mandible.advance(
        patch.jawLoad,
        this.path.n[0],
        this.path.n[1],
        this.recoil.acceleration,
        cues.grimace,
      );
      if (load > 0.03) this.lastContact = t;
      if (pressure > (this.cache[this.peakTime]?.pressure ?? 0)) this.peakTime = t;
    }
    const disp = dynamic ? new Float32Array(this.empty.length) : this.empty;
    if (dynamic) for (let i = 0; i < disp.length; i++) disp[i] = (this.x[i] - this.base[i]) * fade;
    const side = this.side;
    return {
      ...pose,
      ...pad,
      foam: dynamic ? this.foam.advance() : flatFoam,
      local: dynamic ? this.response.state.map((v) => v * fade) : new Float32Array(8),
      disp,
      side,
      load,
      pressure,
      ...jaw,
      ...cues,
    };
  }

  get contactReady() {
    return this.reached >= this.path.release + 12;
  }
  contact() {
    this.at(this.path.release + 12);
    return { peak: this.peakTime, release: this.lastContact + 1 };
  }
  warm() {
    if (this.reached >= 195) return false;
    this.at(this.reached + 1);
    return true;
  }

  sample(ms: number): Snapshot {
    return sampleTrack((i) => this.at(i), ms);
  }
  at(ms: number) {
    const t = Math.max(start, Math.min(end, Math.round(ms)));
    if (t < 0) return this.frame(t);
    let cursor = this.reached;
    while (cursor < t) this.cache[++cursor] = this.frame(cursor);
    this.reached = Math.max(this.reached, t);
    return this.cache[t];
  }
}

export function sampleTrack(at: (index: number) => Snapshot, ms: number): Snapshot {
  const left = Math.floor(ms);
  const a = at(left);
  const u = ms - left;
  if (!u) return a;
  const b = at(left + 1);
  const mix = (x: number, y: number) => x + (y - x) * u;
  const vector = (x: V, y: V): V => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];
  const field = (x: Float32Array, y: Float32Array) => {
    if (x === y) return x;
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = mix(x[i], y[i]);
    return out;
  };
  return {
    disp: field(a.disp, b.disp),
    foam: field(a.foam, b.foam),
    local: field(a.local, b.local),
    side: a.side,
    effortSide: mix(a.effortSide, b.effortSide),
    purse: mix(a.purse, b.purse),
    wrist: a.wrist.clone().slerp(b.wrist, u),
    pressure: mix(a.pressure, b.pressure),
    body: vector(a.body, b.body),
    turn: vector(a.turn, b.turn),
    center: vector(a.center, b.center),
    load: mix(a.load, b.load),
    jaw: mix(a.jaw, b.jaw),
    jawX: mix(a.jawX, b.jawX),
    jawYaw: mix(a.jawYaw, b.jawYaw),
    grimace: mix(a.grimace, b.grimace),
    tension: mix(a.tension, b.tension),
    gazeX: mix(a.gazeX, b.gazeX),
    gazeY: mix(a.gazeY, b.gazeY),
    blinkL: mix(a.blinkL, b.blinkL),
    blinkR: mix(a.blinkR, b.blinkR),
    brace: mix(a.brace, b.brace),
    head: vector(a.head, b.head),
    rotation: vector(a.rotation, b.rotation),
  };
}

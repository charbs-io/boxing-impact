import * as T from "three";
import { smooth, start, clamp } from "../physics/motion.ts";
import type { Volume } from "../physics/model.ts";
import { Surface, randomStream, type Anchor } from "./surface.ts";
import { steps, type Lock } from "./guides.ts";
import { sampleTip } from "./fibres.ts";
import type { Track } from "./track.ts";
import { streams, runoffStride, type Flow } from "./runoff.ts";
import { bleeding, type History } from "./damage.ts";
import { mistVolume, BLOOD, SPIT, WATER, Path, flight, evaluate, type Drop } from "./drops.ts";

export type Launch = {
  drops: Drop[];
  releases: Float64Array;
  impulses: Float64Array;
};
export function releaseTimes(track: Track) {
  return [
    track.peak - 2,
    track.peak + 5,
    track.release - 4,
    track.release + 4,
    track.release + 14,
    track.release + 28,
    track.release + 48,
  ];
}
type Source = {
  anchor: Anchor;
  lock: number;
  region: number;
  home?: [number, number];
  particle: number;
  local: T.Vector3;
  fluid: number;
  radius: number;
  fullness: number;
  refill: number;
  index: number;
  free: number;
  outgoing?: T.Vector3;
  flow?: Flow;
};
const vec = () => new T.Vector3();
const { min, max, sin } = Math;
function closestParticle(vol: Volume, local: T.Vector3) {
  let best = Infinity,
    particle = 0;
  for (let j = 0; j < vol.surface; j++) {
    const k = j * 5;
    const d =
      (local.x - vol.points[k]) ** 2 +
      (local.y - vol.points[k + 1]) ** 2 +
      (local.z - vol.points[k + 2]) ** 2;
    if (d < best) {
      particle = j;
      best = d;
    }
  }
  return particle;
}
function seeds(surface: Surface, vol: Volume, locks: Lock[]) {
  const random = randomStream(6173),
    points: Source[] = [];
  const n = vec();
  function seed(
    x: number,
    y: number,
    r: number,
    fluid = WATER,
    region = -1,
    lock = -1,
    flow?: Flow,
  ) {
    const anchor = surface.front(x, y);
    if (!anchor) return;
    const local = surface.sample(anchor, vec(), surface.rest);
    surface.normal(anchor, n);
    if (fluid === WATER && lock < 0 && !flow && (n.z < 0.23 || local.z < -25)) return;
    if (fluid === WATER && lock < 0 && Math.abs(x) < 18 && y > -53 && y < -39) return;
    const particle = closestParticle(vol, local);
    const index = points.length;
    const refill = 0.00034 + 0.00065 * (0.5 + 0.5 * sin(17.82 * index));
    points.push({
      anchor,
      local,
      particle,
      fluid,
      region,
      home: fluid === BLOOD ? [x, y] : undefined,
      radius: r,
      index,
      refill,
      fullness: 1,
      lock,
      free: Infinity,
      flow,
    });
  }
  for (let i = 0; i < 1720; i++) {
    const x = (random() * 2 - 1) * 68,
      a = Math.abs(x),
      y = -109 + random() * 178;
    if ((a < 26 && Math.abs(y + 73) < 14) || (a > 16 && a < 49 && y > -10 && y < 9)) continue;
    const wetness = y > 21 ? 0.96 : y > 0 ? 0.61 : y > -41 ? 0.84 : y > -69 ? 0.36 : 0.22;
    if (random() > wetness) continue;
    const r =
      (0.082 + 0.513 * random() ** 3.06 + (random() > 0.966 ? 0.281 : 0)) * (y > 15 ? 1.43 : 0.93);
    seed(x, y, r);
  }
  for (let i = 0; i < locks.length; i++) {
    const lock = locks[i],
      tip = lock.points[lock.points.length - 1];
    if (!lock.wisp && random() > 0.137) continue;
    seed(0, 57, 0.223 + random() ** 2.08 * 0.818, WATER, -1, i);
    points[points.length - 1].local.copy(tip);
  }
  for (const s of [-1, 1]) {
    const sign = Number(s > 0);
    for (let j = 0; j < 14; j++) {
      seed(s * (7.4 + random() * 9.8), -74.8 - random() * 5.7, 0.29 + 0.73 * random(), BLOOD, sign);
      seed(
        s * (7.9 + random() * 4.5),
        -46.7 - random() * 2.4,
        0.27 + 0.73 * random(),
        BLOOD,
        sign + 4,
      );
      seed(
        s * (36 + random() * 9.5),
        9.8 - random() * 3.67,
        0.21 + 0.66 * random(),
        BLOOD,
        sign + 6,
      );
      seed(
        s * (44 + random() * 8.4),
        -27.1 - random() * 4.3,
        0.19 + 0.62 * random(),
        BLOOD,
        sign + 2,
      );
    }
    for (let j = 0; j < 20; j++)
      seed(s * (1 + random() * 19), -74.41 - random() * 1.34, 0.15 + random() * 0.54, SPIT);
  }
  for (const flow of streams(surface))
    seed(flow.startPoint.x, flow.startPoint.y, flow.radius, WATER, -1, -1, flow);

  for (const s of [-1, 1]) {
    const sign = Number(s > 0);
    for (let j = 0; j < 16; j++) {
      const r = () => 0.07 + 0.2 * random() ** 1.6;
      seed(s * (7.4 + random() * 9.8), -74.8 - random() * 5.7, r(), BLOOD, sign);
      seed(s * (7.9 + random() * 4.5), -46.7 - random() * 2.4, r(), BLOOD, sign + 4);
      seed(s * (36 + random() * 9.5), 9.8 - random() * 3.67, r(), BLOOD, sign + 6);
      seed(s * (44 + random() * 8.4), -27.1 - random() * 4.3, r(), BLOOD, sign + 2);
    }
  }
  return points;
}

export function emitters(surface: Surface, vol: Volume, locks: Lock[]) {
  const seedsOnSkin = seeds(surface, vol, locks);
  const state: { active?: Track; showBlood: boolean; showWater: boolean } = {
    showBlood: true,
    showWater: true,
  };
  let baseline: History;
  let delayed = false;
  let withExpressions = true;
  function tip(index: number, track: Track, t: number, out: T.Vector3) {
    return sampleTip(track.hair, index, t, out).add(locks[index].points[steps]);
  }
  const drops: Drop[] = [];
  const p = vec(),
    q = vec(),
    n = vec(),
    v = vec(),
    g = vec(),
    w = vec(),
    normal = vec(),
    tangent = vec();

  function level(s: Source, t: number) {
    return t > s.free
      ? min(1, (t - s.free) * s.refill)
      : min(1, s.fullness + (t - start) * s.refill);
  }
  function carry(t: number) {
    return Float32Array.from(seedsOnSkin, (s) => (s.fluid === WATER ? level(s, t) : 1));
  }
  function runoff(t: number) {
    const result = new Float32Array(runoffStride * flows.length);
    for (const s of flows) s.flow!.carry(result, t, s.free);
    return result;
  }
  const flows = seedsOnSkin.filter((s) => s.flow);
  function settle(ms: number) {
    for (const s of flows) s.flow!.settle(ms);
    return runoff(start);
  }
  function radius(s: Source, t: number) {
    return (s.flow?.size(min(s.free, t)) ?? s.radius) * level(s, t);
  }
  function root(s: Source, t: number, dst: T.Vector3, axis = n) {
    if (s.lock >= 0) return tip(s.lock, state.active!, t, dst);
    if (s.flow) s.flow.locate(s.flow.along(min(s.free, t)), dst, axis);
    else {
      surface.sample(s.anchor, dst);
      surface.normal(s.anchor, axis);
    }
    return dst.addScaledVector(
      axis,
      radius(s, min(s.free, t)) * (s.fluid === WATER ? -0.04 : 0.23),
    );
  }
  function capture(): Launch {
    const releases = Float64Array.from(seedsOnSkin, (s) => s.free);
    const impulses = new Float64Array(seedsOnSkin.length * 3);
    for (const s of seedsOnSkin) s.outgoing?.toArray(impulses, 3 * s.index);
    return { drops, releases, impulses };
  }
  function prepare(
    track: Track,
    base: History,
    blood: boolean,
    water: boolean,
    sample: (time: number) => void,
    launchData?: Launch,
    later = false,
    expressive = true,
  ) {
    if (
      state.active === track &&
      baseline === base &&
      state.showBlood === blood &&
      state.showWater === water &&
      delayed === later &&
      withExpressions === expressive
    )
      return;
    delayed = later;
    withExpressions = expressive;
    state.active = track;
    baseline = base;
    state.showBlood = blood;
    state.showWater = water;
    drops.length = 0;
    if (!blood && !water) return;
    const path = new Path(track);
    if (launchData && launchData.releases.length === seedsOnSkin.length) {
      const { releases, impulses } = launchData;

      for (const d of launchData.drops)
        drops.push({ ...d, position: vec().copy(d.position), velocity: vec().copy(d.velocity) });
      for (const s of seedsOnSkin) {
        s.free = releases[s.index];
        s.fullness = base.moisture?.[s.index] ?? 1;
        const k = s.index * 3;
        s.outgoing =
          impulses[k] || impulses[k + 1] || impulses[k + 2]
            ? vec().fromArray(impulses, k)
            : undefined;
        s.flow?.prepare(path, base.runoff);
      }
      return;
    }
    if (base.airborne) {
      for (const d of base.airborne) if (d.liquid === BLOOD ? blood : water) drops.push(d);
    }
    const sequence = 2331 + base.count * 443 + track.strike.type * 95 + track.strike.shot * 149;
    for (const s of flows) {
      const flow = s.flow!;
      flow.prepare(path, base.runoff);

      const loc = flow.route(flow.along(track.peak));
      const anchor = surface.front(loc.x, loc.y);
      if (anchor) {
        surface.sample(anchor, s.local, surface.rest);
        s.particle = closestParticle(vol, s.local);
      }
    }
    const center = vec().fromArray(track.patch.center);
    const { first, last, peak, dose, value } = track.patch;
    const times = releaseTimes(track);
    const batches = times.map(() => [] as Source[]);
    const motion = vec(),
      before = vec(),
      after = vec(),
      child = vec(),
      inherited = vec();
    const fromHair: Source[] = [];
    for (const s of seedsOnSkin) {
      s.free = Infinity;
      s.outgoing = undefined;
      s.fullness = base.moisture?.[s.index] ?? 1;
      const random = randomStream(sequence + 331991 * s.index);
      if (s.fluid === BLOOD ? !blood : !water) continue;
      if (s.home && s.fluid === BLOOD) {
        if (!bleeding(s.region, base.disruption[s.region])) continue;
        const k = 2 * s.region;
        const [x, y] = s.home;
        const anchor = surface.front(x + Math.sign(x) * base.shift[k], y + base.shift[k + 1]);
        if (!anchor) continue;
        s.anchor = anchor;
        surface.sample(anchor, s.local, surface.rest);
        s.particle = closestParticle(vol, s.local);
      }
      const j = s.particle;
      const direct = s.lock < 0 ? clamp(peak[j] / 10) : 0;
      const proximity = Math.exp(-s.local.distanceToSquared(center) / (2 * 36 ** 2));
      let index = 0,
        amount = 0,
        release = 0;
      if (s.lock >= 0) {
        const lock = s.lock;
        const limit = (0.024 + 0.04 * random()) / (0.32 + s.radius * level(s, track.peak));
        let strongest = 0;

        const threshold = 0.71 + random() * 0.42 + 2.4 * random() ** 2;
        for (let t = 2; t <= track.release + 81; t++) {
          tip(lock, track, t - 3, before).applyMatrix4(path.forward[t - start - 3]);
          tip(lock, track, t + 3, after).applyMatrix4(path.forward[t - start + 3]);
          tip(lock, track, t, motion).applyMatrix4(path.forward[t - start]);
          const acceleration = before.add(after).addScaledVector(motion, -2).length() / 9;
          if (acceleration > strongest) {
            strongest = acceleration;
            release = t;
          }
          if (acceleration > limit * threshold) break;
        }
        amount = smooth(0.4 * limit, 1.04 * limit, strongest) * (0.73 + 0.235 * value);
      } else if (s.fluid === BLOOD) {
        const saturated = bleeding(s.region, base.disruption[s.region]);

        amount =
          saturated *
          (0.091 * value + 0.58 * proximity + 0.47 * direct) *
          (s.radius < 0.3 ? 2.6 : 1.7);
        index = 1 + Math.floor(4 * random());
      } else if (s.fluid === SPIT) {
        const mouth = dose[0] + dose[1] + 0.57 * (dose[8] + dose[9]);
        amount = smooth(0.06, 0.73, mouth) * 0.71 + 0.035 * value;
        index = 3 + Math.floor(3 * random());
      } else {
        amount =
          (0.039 + 0.53 * direct + 0.37 * proximity + 0.05 * smooth(23, 67, Math.abs(s.local.x))) *
          (0.34 + 1.34 * s.radius) *
          (0.35 + 0.79 * value);
        index =
          first[j] === 255
            ? 1 + Math.floor(6 * random())
            : last[j] >= track.release - 7
              ? 3 + Math.floor(2 * random())
              : 1 + Math.floor(3 * random());
      }

      if (s.lock < 0) release = max(1, times[index] - 3 * random());
      if (s.fluid === WATER) amount *= smooth(0.13, 0.69, level(s, release));
      if (random() > amount) continue;
      s.free = release;
      if (s.lock >= 0) fromHair.push(s);
      else batches[index].push(s);
    }
    const add = (d: Drop) => {
      path.collide(d);
      if (d.end - d.start > 3) drops.push(d);
    };
    const rotation = new T.Quaternion(),
      faceCenter = vec();
    function launch(s: Source, now: number, prior: T.Vector3) {
      const t = s.free;
      const matrix = path.forward[now - start];
      rotation.setFromRotationMatrix(matrix);
      g.fromArray(track.at(now).center).applyMatrix4(matrix);
      faceCenter.copy(center).applyMatrix4(matrix);
      const random = randomStream(sequence + 98243 * s.index - 1541);
      const sign = () => random() * 2 - 1;
      root(s, now, p, normal).applyMatrix4(matrix);
      const fluid = s.fluid;
      v.subVectors(p, prior).multiplyScalar(1 / 3);
      p.addScaledVector(v, t - now);
      if (s.lock >= 0) normal.copy(locks[s.lock].normal);
      normal.applyQuaternion(rotation);
      const distance = p.distanceTo(faceCenter);
      const strength = Math.exp((-distance * distance) / (2 * 61 ** 2));
      const kick = (0.089 + value * 1.08) * (0.33 + 0.89 * strength);
      tangent.subVectors(p, faceCenter).projectOnPlane(normal);
      tangent.add(w.set(sign() * 18, sign() * 10, sign() * 8)).normalize();
      if (s.lock >= 0) {
        v.multiplyScalar(0.94 + 0.25 * random());
        v.addScaledVector(normal, 0.14 + 0.44 * random()).addScaledVector(tangent, 0.22 * sign());
      } else if (fluid === SPIT) {
        v.multiplyScalar(0.79);
        v.add(
          w
            .set(
              -track.strike.side * (0.9 + random()),
              0.61 * sign() - 0.13,
              0.54 + random() * 0.51,
            )
            .applyQuaternion(rotation)
            .multiplyScalar(kick),
        );
      } else {
        v.multiplyScalar(0.75 + random() * 0.44);
        v.addScaledVector(normal, kick * (0.19 + 0.91 * random()));
        v.addScaledVector(tangent, kick * (0.38 + 1.46 * random()));
      }
      v.addScaledVector(w.set(sign(), sign(), sign()), 0.15 * max(0.43, kick));

      q.subVectors(p, g);
      if (q.lengthSq() < 71 * 71) {
        q.normalize();
        v.addScaledVector(q, max(0, -v.dot(q)) + 0.04);
      }
      v.clampLength(0.085, 4.1);
      if (s.lock >= 0) s.outgoing = v.clone().applyQuaternion(rotation.invert()).normalize();
      const size = radius(s, t);

      const satellites = Math.floor(random() * min(5.2, 1.3 + size * kick * 6));
      const fraction = satellites ? 0.11 + 0.18 * random() : 0;
      const mist = fluid === WATER ? mistVolume(size, v.length()) : { fragments: 0, share: 0 };
      const drop = flight(p, v, size * Math.cbrt(1 - fraction - mist.share), fluid, t);
      add(drop);
      let remaining = fraction;
      for (let k = 0; k < satellites; k++) {
        const startTime = t + 0.27 + random() * 2.4;
        if (startTime >= drop.end) break;
        const share =
          k === satellites - 1
            ? remaining
            : (remaining * (0.5 + 0.96 * random())) / (satellites - k);
        remaining -= share;
        evaluate(drop, startTime, child, inherited);
        w.set(sign(), sign(), sign())
          .multiplyScalar(0.12 + 0.27 * kick)
          .add(inherited)
          .multiplyScalar(0.8 + random() * 0.51);
        add(flight(child, w, size * Math.cbrt(share), fluid, startTime));
      }

      remaining = mist.share;
      for (let k = 0; k < mist.fragments; k++) {
        const when = t + 0.43 + 0.41 * k + 0.43 * random();
        if (when >= drop.end) break;
        const left = mist.fragments - k;
        const share = left === 1 ? remaining : (remaining * (0.41 + 1.14 * random())) / left;
        remaining -= share;
        evaluate(drop, when, child, inherited);
        w.set(sign(), sign(), sign()).multiplyScalar(0.19 + 0.21 * kick);
        w.addScaledVector(inherited, 0.76 + 0.33 * random());
        add(flight(child, w, size * Math.cbrt(share), fluid, when));
      }
    }
    for (const s of fromHair) {
      const t = s.free;
      const prior = root(s, t - 3, before).applyMatrix4(path.forward[t - 3 - start]);
      launch(s, t, prior);
    }
    for (let i = 0; i < times.length; i++) {
      const t = times[i],
        items = batches[i];
      if (!items.length) continue;
      sample(t - 3);
      const previous = items.map((s) =>
        root(s, t - 3, vec()).applyMatrix4(path.forward[t - 3 - start]),
      );
      sample(t);
      for (let j = 0; j < items.length; j++) launch(items[j], t, previous[j]);
    }
  }

  return {
    capture,
    prepare,
    settle,
    carry,
    level,
    radius,
    runoff,
    root,
    drops,
    seedsOnSkin,
    state,
    flows,
  };
}

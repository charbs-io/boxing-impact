import assert from "node:assert/strict";
import { Quaternion, Ray, Vector3, Vector4 } from "three";
import { skinStrain } from "../src/strain.ts";
import { lidEdges, rimSamples } from "../src/lids.ts";
import { mouthRim } from "../src/mouth.ts";
import { planner, flightPacket } from "../src/launch.ts";
import { character } from "./character.mjs";
import { Track, compute } from "../src/track.ts";
import { flatFoam, foamShape } from "../physics/foam.ts";
import { glove } from "../physics/glove.ts";
import { updateNormals } from "../physics/normals.ts";
import { start, end, skullMatrix } from "../physics/motion.ts";
import { guardExpression, neckFrame } from "../src/rig.ts";
import { sampleLocks, sampleTip, simulateLocks } from "../src/fibres.ts";
import { overlap, Sequence, combination } from "../src/combo.ts";
import { guards } from "../src/guard.ts";
import {
  advance as advanceClock,
  drawBack,
  ramp,
  rampTravel,
  windup,
  windupTime,
} from "../src/playback.ts";
import { createStagger, rigid } from "../src/stagger.ts";
import { contactField } from "../src/contact.ts";
import { impact, impactPhase } from "../src/impact.ts";
import { cues, demo } from "../src/demo.ts";
import { findings, kinematics, ocular, pallor, steadyEyes } from "../src/signs.ts";
import { PlaybackQuality } from "../src/quality.ts";
import { fresh, advance, damage, bleeding, contactStain, footprint } from "../src/damage.ts";
import { emitters } from "../src/spray.ts";
import { streamFilm, runoffStride } from "../src/runoff.ts";
import { moisture as coating } from "../src/moisture.ts";
import { mistVolume, SPIT, BLOOD, WATER, evaluate, flight } from "../src/drops.ts";

const scales = [];
const resolution = new PlaybackQuality((w, h, ratio) => scales.push(w * h * ratio * ratio));
resolution.resize(1440, 900, 2);
resolution.playback(true);
for (let i = 0; i < 48; i++) resolution.observe(41);
assert(scales.at(-1) < scales[0] * 0.8);
const detailed = scales.at(-1);
resolution.playback(false);
assert.equal(scales.at(-1), scales[0]);
resolution.playback(true, true);
assert(resolution.rapid);
const initialFast = scales.length;
for (let i = 0; i < 58; i++) {
  resolution.observe(39);
  if (i % 10 === 0) resolution.playback(true, true);
}
assert.equal(scales.length, initialFast, "drawing buffer resized in the middle of a combination");
resolution.playback(true, false);
assert(!resolution.rapid);
assert.equal(scales.at(-1), detailed);
resolution.playback(true, true);
assert(scales.at(-1) < 1440 * 900, "did not remember the measured fast-play budget");
const flurryScale = scales.at(-1);
resolution.playback(false);
resolution.playback(true, true);
assert.equal(scales.at(-1), flurryScale);
resolution.playback(false, true);
assert(!resolution.rapid);
assert.equal(scales.at(-1), scales[0]);
const { vol, face, expressions, act, geo, sculpt, surface, moving, fixed, rig, locks, torsoData } =
  character();
const v = () => new Vector3();
const near = (a, b, tolerance = 0.0001, reason = "values differ") =>
  assert(Math.abs(a - b) <= tolerance, reason + " (" + a + " and " + b + ")");
const track = (type, shot, side = 1, strength = 90) =>
  new Track(compute(vol, { type, shot, side, strength }, rig));

const pos = surface.rest,
  tri = surface.triangles;
const edges = new Map();
for (let i = 0; i < tri.length; i += 3) {
  for (let j = 0; j < 3; j++) {
    const a = tri[i + j],
      b = tri[i + ((j + 1) % 3)];
    assert(a !== b && a * 3 < pos.length);
    const key = Math.min(a, b) * 65536 + Math.max(a, b);
    const prev = edges.get(key) ?? 0;
    assert(Math.abs(prev) <= 1 && prev !== Math.sign(a - b), "duplicate oriented edge");
    edges.set(key, prev === 0 ? Math.sign(a - b) : 2);
  }
}
for (const [key, count] of edges) {
  if (count === 2) continue;
  const k = Math.floor(key / 65536);
  assert(pos[3 * k + 1] < -190, "exposed seam at " + pos[3 * k + 1]);
}
const normals = surface.normals.slice();
updateNormals(geo);
let error = 0;
for (let i = 0; i < normals.length; i++)
  error = Math.max(error, Math.abs(normals[i] - surface.normals[i]));
assert(error < 1e-5);
assert(moving.length > 30000 && fixed.length > 90000 && locks.length > 900);
assert(locks.filter((l) => l.wisp).length > 24);
const inside = geo.getAttribute("lining").array;
assert(moving.filter((h) => h.kind === 3).length >= 170, "upper lashes");
for (const strand of [...moving, ...fixed]) {
  const { i, j, k, u, v } = strand.anchor;
  assert([i, j, k].every((id) => id >= 0 && id + 2 < pos.length));
  assert(u >= 0 && v >= 0 && u + v <= 1.00001 && strand.length > 0);
  if (strand.kind >= 3) {
    const { x, y, z } = surface.sample(strand.anchor, new Vector3(), surface.rest);
    assert(
      z > 3 && Math.abs(x) > 22.9 && Math.abs(x) < 46 && (strand.kind === 3 ? y > 0 : y < 0),
      "lash outside its lid margin",
    );
  }
  if (strand.kind === 1) {
    const { x, y, z } = surface.sample(strand.anchor, new Vector3(), surface.rest);
    const along = (z + 75) * 0.8660254 - (Math.abs(x) - 79) * 0.5;
    assert(!(Math.abs(x) > 62 && y > -47 && y < 0 && along < 8), "beard root on the pinna");
    assert(
      (1 - u - v) * inside[i / 3] + u * inside[j / 3] + v * inside[k / 3] < 0.16,
      "beard rooted inside mouth",
    );
  }
}
const spray = emitters(surface, vol, locks);
const marks = Array.from({ length: 10 }, () => new Vector4());
const hurt = damage(face, marks);
const initial = fresh();
const hook = track(2, 0),
  jab = track(0, 0),
  over = track(3, 3, -1);
function pose(tr, t, base = initial, on = true, later = false, captured = true) {
  const f = act(tr.sample(t), tr, t, captured);
  hurt.pose(f, tr, t, base, on, later);
  sculpt.pose(f, neckFrame(f), on ? hurt.apply : undefined);
  return f;
}

pose(hook, start);
const strain = skinStrain(face, sculpt);
assert(strain.update().every((v) => Math.abs(v) < 1e-5));
const savedCage = sculpt.p.slice();
for (let i = 0; i < sculpt.p.length; i += 3) {
  sculpt.p[i] = -savedCage[i + 2];
  sculpt.p[i + 1] = savedCage[i + 1] + 31;
  sculpt.p[i + 2] = savedCage[i];
}
assert(strain.update().every((v) => Math.abs(v) < 0.0002));
pose(hook, hook.peak);
const lengths = strain.update().slice();
assert(lengths.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.5));
assert(lengths.some((v) => v < -0.16) && lengths.some((v) => v > 0.16));
pose(hook, start);
assert(strain.update().every((v) => Math.abs(v) < 1e-5));
pose(hook, hook.peak);
assert.deepEqual(lengths, strain.update());
console.log("Passed local compression and stretch with rigid motion removed");

for (const side of [-1, 1]) {
  const rim = lidEdges(surface, side);
  const gap = () => rim.data[4 * 18 + 1] - rim.data[4 * 18];
  pose(over, start);
  const opened = rim.update().slice();
  assert.equal(opened.length, 4 * rimSamples);
  assert(gap() > 5.5 && gap() < 8.5);
  for (const at of [-18, 0, 22, 61, 154, 217, 285]) {
    pose(over, at);
    assert(rim.update().every((x) => Number.isFinite(x) && Math.abs(x) < 25));
    if (at === 0) assert(gap() < 0.35);
  }
  pose(over, start);
  assert.deepEqual(rim.update(), opened);
}
console.log("Passed lid-margin registration, protective blink and tear-line replay");

const zero = new Float32Array(face.count * 3);
function performanceField(tr, ms, elastic = zero) {
  const out = zero.slice();
  act(tr.sample(ms), tr, ms).movement(out, elastic);
  return out;
}
function meanOffset(offset, region, axis) {
  let sum = 0,
    count = 0;
  for (let i = 0; i < face.count; i++) {
    const j = 7 * i;
    if (!region(Math.abs(face.skin[j]), face.skin[j + 1], face.skin[j + 2])) continue;
    sum += offset[i * 3 + axis];
    count++;
  }
  assert(count > 2);
  return sum / count;
}
const lip = (x, y, z) => x < 10 && y > -71 && y < -65 && z > 27;
const cheek = (x, y, z) => x > 26 && x < 45 && y > -42 && y < -19 && z > 9;
const nose = (x, y, z) => x < 18 && y > -45 && y < -22 && z > 29;
const brow = (x, y, z) => x > 18 && x < 40 && y > 9 && y < 26 && z > 10;
const wince = performanceField(hook, 88);
assert.deepEqual(performanceField(hook, start), zero);
assert.deepEqual(performanceField(hook, end), zero);
assert(meanOffset(wince, lip, 0) < -0.5);
assert(meanOffset(performanceField(track(2, 0, -1), 88), lip, 0) > 0.5);
assert(meanOffset(wince, nose, 1) > 1 && meanOffset(wince, brow, 1) < -1);
assert(meanOffset(wince, cheek, 1) > meanOffset(performanceField(jab, 88), cheek, 1) + 1);
assert(meanOffset(performanceField(hook, -10), lip, 2) > 0.2);
assert(meanOffset(performanceField(hook, 88, zero.slice().fill(8)), cheek, 1) < 1);
const partial = performanceField(hook, 53.375);
assert(partial.every(Number.isFinite) && partial.some((n, k) => n !== wince[k]));
for (const ms of [start, 88, end]) {
  const f = pose(hook, ms, initial, false);
  const captured = sculpt.p.slice();
  const original = pose(hook, ms, initial, false, false, false);
  assert.strictEqual(f.disp, original.disp);
  assert.equal(f.jaw, original.jaw);
  if (ms === 88) assert(captured.some((n, k) => Math.abs(n - sculpt.p[k]) > 3));
  else assert.deepEqual(captured, sculpt.p);
}
assert.deepEqual(partial, performanceField(hook, 53.375));
console.log(
  "Passed stance identity, regional motion, hand reversal, elastic attenuation and subframe replay",
);

{
  const lips = mouthRim(face);
  const eyes = [-1, 1].map((side) => lidEdges(surface, side));
  const point = (x, y, z) => {
    let best = Infinity,
      id;
    for (let i = 0; i < face.count; i++) {
      const k = 7 * i;
      const d = (face.skin[k] - x) ** 2 + (face.skin[k + 1] - y) ** 2 + (face.skin[k + 2] - z) ** 2;
      if (d < best) {
        best = d;
        id = 3 * i;
      }
    }
    assert(best < 9);
    return id;
  };
  const upper = point(0, -70.5, 29),
    lower = point(0, -76, 28),
    noseTip = point(0, -34, 43);
  const mitt = glove(() => ({}), true);
  const knuckles = mitt.root.getObjectByName("Knuckles").geometry;
  const pad = knuckles.getAttribute("position");
  const unloaded = pad.array.slice();

  function contactGap(f, y, z) {
    const q = v(),
      closest = v(),
      centre = v().fromArray(f.center);
    let r = Infinity;
    for (let k = 0; k < surface.points.length; k += 3) {
      q.fromArray(surface.points, k);
      if (y !== undefined && (Math.abs(q.y - y) >= 1.8 || Math.abs(q.z - z) >= 2)) continue;
      q.sub(centre);
      if (q.lengthSq() >= r) continue;
      r = q.lengthSq();
      closest.copy(q);
    }
    assert(Number.isFinite(r), "empty skin sample");
    closest.applyQuaternion(f.wrist.clone().invert());
    closest.x *= f.side;
    const ray = new Ray(closest.clone().add(v().set(0, 0, -10)), v().set(0, 0, 1));
    const index = knuckles.index.array,
      a = v(),
      b = v(),
      c = v();
    let gap = Infinity;
    for (let k = 0; k < index.length; k += 3) {
      a.fromBufferAttribute(pad, index[k]);
      b.fromBufferAttribute(pad, index[k + 1]);
      c.fromBufferAttribute(pad, index[k + 2]);
      if (ray.intersectTriangle(a, b, c, false, q)) gap = Math.min(gap, q.z - closest.z);
    }
    return gap;
  }
  function read(tr, t) {
    pose(tr, t);
    const p = sculpt.p;
    const edges = lips.update(p);
    assert(edges.every(Number.isFinite));
    let gap = 0;
    for (let j = 0; j < edges.length; j += 2) gap = Math.max(gap, edges[j] - edges[j + 1]);
    const lids = eyes.map((eye) => {
      const rim = eye.update();
      return rim[73] - rim[72];
    });
    return { gap, lids, upper: p[upper], lower: p[lower], forward: p[lower + 2], tip: p[noseTip] };
  }
  for (const side of [-1, 1]) {
    const tr = new Track(compute(vol, { type: 2, shot: 1, side, strength: 75 }));
    const near = +(side > 0),
      far = 1 - near;
    const first = read(tr, 0),
      peak = read(tr, tr.peak);

    const loaded = tr.at(tr.peak);
    const plant = v()
      .fromArray(tr.at(0).center)
      .sub(v().fromArray(loaded.center))
      .dot(v().fromArray(tr.normal));
    assert(plant > 30 && plant < 36 && impact(tr).tissue > 14);
    assert(foamShape(loaded.foam).depth > 20);
    mitt.pose(loaded, surface.points);
    let band = 0,
      total = 0;
    for (let k = 2; k < unloaded.length; k += 3) {
      if (unloaded[k] < -49 || unloaded[k] > -40) continue;
      total++;
      if (pad.array[k] - unloaded[k] > 4) band++;
    }
    assert(band > 0.75 * total, "the pad stayed round outside the dent");
    const imprint = pad.array.slice();
    const peakGap = contactGap(loaded);
    assert(peakGap >= 0 && peakGap < 1, "the loaded pad missed the skin by " + peakGap);

    for (const z of [-12, -8, -4, 0, 4, 8, 12, 16]) {
      const gap = contactGap(loaded, tr.patch.center[1], z);
      assert(gap >= 0 && gap < 1.25, "leather gap at cheek depth " + z + " mm was " + gap);
    }
    const lifting = pose(tr, tr.release - 1);
    mitt.pose(lifting, surface.points);
    const lastGap = contactGap(lifting);
    assert(lastGap >= 0 && lastGap < 1, "the unloading pad missed the skin by " + lastGap);
    mitt.pose(tr.at(194), surface.points);
    assert.deepEqual(pad.array, unloaded);
    pose(tr, tr.peak);
    mitt.pose(loaded, surface.points);
    assert.deepEqual(pad.array, imprint, "the glove depends on seek order");
    const lag = read(tr, 20),
      open = read(tr, 26),
      back = read(tr, 45);
    assert(impact(tr).sweep);
    assert(first.lids[far] > first.lids[near] && first.lids[near] > 1);
    assert(first.gap > 5 && peak.gap > 6 && peak.gap < open.gap);
    assert(side * (peak.tip - first.tip) < -4);
    assert(peak.lids.every((v) => v < 0.35));
    assert(open.lids[far] > 1 && open.lids[near] < 0.35);
    assert(side * (lag.upper - first.upper) > 5 && side * (lag.lower - lag.upper) > 2);
    assert(side * (lag.tip - first.tip) < -1.5);
    assert(side * (back.lower - first.lower) < -6);
    assert(open.gap > 12 && open.gap < 24 && back.gap < open.gap * 0.7);
    const pass = read(tr, 30);
    assert(
      side * (pass.upper - first.upper) < 0 && side * (pass.lower - first.lower) > 0,
      "the upper lip should cross back before the lower lip",
    );
    assert(tr.at(25).rotation[2] * side < -0.1, "chin should lead the turn");

    const { angles, turnAt } = impact(tr).head;
    assert(turnAt > 84 && angles[78] - angles[52] > 16);
    assert(side * (tr.at(52).turn[1] - tr.at(78).turn[1]) > 0.13);
    for (let t = 52; t <= 84; t++) assert(angles[t] > angles[t - 1], "turn ended early at " + t);
    const taut = read(tr, 52),
      later = read(tr, 78);
    assert(taut.gap > 8 && later.gap > 10 && later.forward > first.forward + 3);
    assert(taut.lids[far] > 1 && later.lids[far] < 0.4 && later.lids[near] < 2);
    const middle = read(tr, 31.5),
      held = sculpt.p.slice();
    assert(middle.upper < Math.max(read(tr, 31).upper, read(tr, 32).upper));
    assert(middle.upper > Math.min(read(tr, 31).upper, read(tr, 32).upper));
    read(tr, 170);
    assert.deepEqual(read(tr, 31.5), middle);
    assert.deepEqual(sculpt.p, held, "skin slide depends on seek order");
    assert.deepEqual(read(tr, 20), lag);
  }
  const straight = new Track(compute(vol, { type: 0, shot: 1, side: 1, strength: 75 }));
  assert(!impact(straight).sweep);
  assert(Math.abs(read(straight, 20).lower - read(straight, 0).lower) < 4);

  const pinned = new Track(compute(vol, { type: 2, shot: 0, side: 1, strength: 100 }));
  assert(read(pinned, 12).gap < 2);
  for (let i = 0; i < face.quads.length; i++) {
    const a = face.quads[i],
      b = face.quads[i % 4 === 3 ? i - 3 : i + 1];
    const { x, y, z } = v().fromArray(face.skin, 7 * a);
    if (Math.abs(x) > 26 || Math.abs(y + 73) > 8 || z + 0.017 * x * x < 18) continue;
    const before = v()
      .fromArray(face.skin, 7 * a)
      .distanceTo(v().fromArray(face.skin, 7 * b));
    const now = v()
      .fromArray(sculpt.p, 3 * a)
      .distanceTo(v().fromArray(sculpt.p, 3 * b));
    assert(now < 2.5 * before, "the inner lip slipped out of the contact patch");
  }
  assert(read(pinned, 32).gap > 10);
}
console.log("Passed lip lag, opening, reversal, cheek-driven blink and mirrored subframe poses");

function at(tr, t, base = initial) {
  pose(tr, t, base);
  return surface.points.slice();
}

{
  const torsoStart = new Uint32Array(torsoData, 0, 1)[0] * 3;
  const a = v(),
    b = v(),
    neck = [];
  const distance = (p, i, j) => a.fromArray(p, i).distanceTo(b.fromArray(p, j));
  const angle = (n, i, j) => a.fromArray(n, i).angleTo(b.fromArray(n, j));
  for (const key of edges.keys()) {
    const i = Math.floor(key / 65536) * 3,
      j = (key % 65536) * 3;
    if (pos[i + 1] < -172 || pos[i + 1] > -76 || Math.max(pos[i + 2], pos[j + 2]) > -28) continue;
    neck.push({
      i,
      j,
      length: distance(pos, i, j),
      bend: angle(normals, i, j),
      seam: i < torsoStart && j >= torsoStart,
    });
  }
  assert(neck.filter((e) => e.seam).length > 200);
  for (const side of [-1, 1]) {
    for (const [type, shot, times] of [
      [2, 1, [38, 67, 87, 104, 153, 220]],
      [3, 0, [41, 54, 62, 80]],
    ]) {
      const tr = new Track(compute(vol, { type, shot, side, strength: 100 }));
      const profile = at(tr, 87);
      for (const t of times) {
        pose(tr, t);
        for (const { i, j, length, bend, seam } of neck) {
          const ratio = distance(surface.points, i, j) / length;
          const change = angle(surface.normals, i, j) - bend;
          assert(change < 0.48, "neck folded at +" + t + " ms");
          if (seam && type === 2)
            assert(ratio > 0.5 && ratio < 1.65, "collar step at +" + t + " ms");
        }
      }
      assert.deepEqual(at(tr, 87), profile, "neck moved on a reverse seek");
    }
  }
  console.log("Passed both full-strength neck turns, collar stretch and chin compression");
}
console.log(
  "Character",
  face.count,
  "cage vertices,",
  tri.length / 3,
  "triangles,",
  locks.length,
  "locks,",
  moving.length,
  "facial hairs",
);
assert.equal(hook.at(start).foam, flatFoam);
assert.equal(hook.at(end).foam, flatFoam);
assert.notEqual(hook.at(hook.peak).foam, flatFoam);
assert(hook.patch.dose[1] > hook.patch.dose[0] && over.patch.dose[6] > over.patch.dose[7]);
assert(hook.patch.value > jab.patch.value && hook.release > jab.release);
assert(hook.patch.first.some((t) => t < 10));
const full = new Track(compute(vol, { type: 2, shot: 0, side: 1, strength: 100, guard: true }));
const bare = new Track(compute(vol, { type: 2, shot: 0, side: 1, strength: 100, guard: false }));
assert(full.patch.opening[1] < bare.patch.opening[1]);
assert.notDeepEqual(
  full.at(full.peak).disp,
  bare.at(bare.peak).disp,
  "guard affects tissue collision",
);
assert(bleeding(1, full.patch.opening[1]) === 0);
assert(bleeding(1, bare.patch.opening[1]) > 0);
assert(bleeding(1, jab.patch.opening[1]) === 0 && bleeding(1, hook.patch.opening[1]) === 0);
let lightHistory = fresh();
for (let i = 0; i < 4; i++) lightHistory = advance(lightHistory, jab);
assert.equal(bleeding(1, lightHistory.disruption[1]), 0);
assert.equal(contactStain(full, initial, end), 0);
assert.equal(contactStain(hook, initial, -2), 0);
const after = advance(initial, hook);
assert.deepEqual([...after.transfer], [0, 0]);
assert.deepEqual(initial, fresh());
const stain = footprint(face.count, vol, hook, initial);
const saved = footprint(face.count, vol, over, after);
let touched = 0;
for (let i = 0; i < face.count; i++) {
  const j = i * 4;
  const amount = stain[j + 1];
  near(stain[j], 0);
  near(saved[j], amount);
  if (amount > 0.01) {
    touched++;
    assert(
      stain[j + 2] >= 0 &&
        stain[j + 3] >= stain[j + 2] &&
        stain[j + 3] <= amount * (hook.release + 0.01),
    );
  }
}
assert(touched > 12 && touched < face.count / 3);

{
  const opening = track(2, 1, 1, 75);
  const field = new Float32Array(face.count);
  for (const tr of [opening, hook, over, jab, track(4, 4, -1, 10)]) {
    const read = (ms) => {
      contactField(field, vol, tr.patch, ms, tr.release);
      return field.slice();
    };
    const study = impact(tr);
    const { head, times, load, tissue } = study;
    assert.equal(impact(tr), study);
    assert.deepEqual(times, [tr.peak, tr.release, head.turnAt, end]);
    assert(times.every((n, i) => n > (times[i - 1] ?? 0)));
    assert.equal(load.indexOf(Math.max(...load)), tr.peak);
    assert.equal(load[tr.peak], 1);
    assert(load.slice(tr.release).every((v) => v === 0));
    assert.equal(impactPhase(tr, -1), "Approach");
    assert.equal(impactPhase(tr, 0), "Contact");
    assert.equal(impactPhase(tr, tr.peak), "Peak load");
    for (let t = tr.peak + 1; t < tr.release; t++) assert.equal(impactPhase(tr, t), "Unloading");
    assert.equal(impactPhase(tr, tr.release), "Release");
    assert.equal(impactPhase(tr, head.turnAt), "Recoil");
    assert.equal(impactPhase(tr, head.turnAt + 1), "Recovery");
    assert.equal(impactPhase(tr, end), "Complete");
    assert.equal(head.angles[0], 0);
    assert.equal(head.angles[head.turnAt], Math.max(...head.angles));
    assert(head.angles[tr.release] < head.turn && tissue > 0);
    const peak = read(tr.peak);
    assert(peak.every((v) => v >= 0 && v <= 1.0001) && Math.max(...peak) > 0.1);
    const x = peak.reduce((sum, value, i) => sum + value * face.skin[i * 7], 0);
    assert(x * tr.strike.side > 0, "mapped pressure landed on the opposite hand");
    const next = read(tr.peak + 1);
    assert.notDeepEqual(peak, next);
    assert(
      read(tr.peak + 0.25).every((v, i) => Math.abs(v - 0.75 * peak[i] - 0.25 * next[i]) < 1e-6),
    );
    assert(read(tr.release).every((v) => v === 0) && read(-1).every((v) => v === 0));
    assert.deepEqual(peak, read(tr.peak));
    const script = cues(tr, true, false);
    assert.deepEqual(
      script.filter((c) => c.layer).map((c) => c.from),
      [tr.peak, tr.peak],
    );
    assert.deepEqual(
      script.filter((c) => c.to !== undefined).map((c) => c.to),
      [end, ...times],
    );
    assert(cues(tr, false, true).every((c) => c.skin === undefined && (c.rate ?? 0) <= 0.25));
  }
  const { times, tissue } = impact(opening);
  assert.deepEqual(times, [8, 28, 102, end]);
  near(tissue, 15.6, 0.01);
  const seen = [];
  const guide = demo(
    (c) => seen.push(c),
    () => seen.push("done"),
  );
  guide.start(opening, true, false);
  guide.hold(3000);
  guide.stop();
  guide.stop();
  assert(!guide.running && seen.length === 3 && seen.at(-1) === "done");
  guide.start(opening, true, false);
  for (let i = 0; i < 20 && guide.running; i++) guide.hold(5000);
  assert.deepEqual(seen.slice(3), [...cues(opening, true, false), "done"]);
  pose(opening, opening.release);
  assert.equal(hurt.state.swelling[3], 0);
  const fading = markAt(opening, 142);
  const shortHistory = advance(initial, opening, undefined, 142);
  pose(over, start, shortHistory);
  function markAt(tr, ms) {
    pose(tr, ms);
    return marks[3].clone();
  }
  near(fading.x, marks[3].x);
  near(fading.y, marks[3].y);
  const now = markAt(opening, end);
  const raised = hurt.state.swelling[3];
  pose(opening, end, initial, true, true);
  assert(raised > 0 && hurt.state.swelling[3] > raised);
  assert(marks[3].y > now.y * 2 && marks[3].x === now.x);
  assert.deepEqual(now, markAt(opening, end));
}
console.log(
  "Passed measured moments, pressure fields, guided replay and same-pose skin comparison",
);
const again = advance(after, hook);
assert.equal(again.count, 2);
assert(again.flow[1] > after.flow[1] && again.trauma[1] > after.trauma[1]);
assert(bleeding(1, again.disruption[1]) > 0);
assert(again.shift.slice(0, 4).some((v) => Math.abs(v) > 0.1));
assert.deepEqual(
  advance(again, over).shift.slice(2, 4),
  again.shift.slice(2, 4),
  "opened wound moved over skin",
);
assert(
  !full.patch.shift.every((v, i) => v === jab.patch.shift[i]),
  "the source should respond to the patch",
);
const third = advance(again, hook);
assert(third.transfer[1] > 0 && third.transfer[0] === 0);
assert(again.scuff[1] > after.scuff[1] && after.scuff[1] > 0, "glove grazes accumulate");
assert(third.smear[1] > again.smear[1], "an open wound is wiped across the skin");
assert.equal(after.smear[1], 0, "no smear before any wound or bloody leather");
assert.equal(advance(after, over).disruption[1] < again.disruption[1], true);
pose(hook, hook.peak, after);
assert.equal(marks[1].z, 0, "blood cannot precede the split");
pose(hook, end, after);
assert(marks[1].z > 0);
const br = marks[1].y;
hurt.pose(guardExpression(hook.sample(end)), hook, end, after, true, true);
assert(marks[1].y > br, "later bruising preview");
pose(hook, end, after);
assert.equal(marks[1].y, br);
const mark = () => marks.flatMap((m) => m.toArray());

function faceAt(tr, t, base = initial) {
  const f = act(tr.sample(t), tr, t, true);
  hurt.pose(f, tr, t, base, true, false);
  sculpt.pose(f, neckFrame(f, true), hurt.apply);
  return surface.points.slice();
}
const finished = faceAt(hook, end);
const previous = mark();
const beginning = faceAt(over, start, after);
const current = mark();
for (let i = 0; i < previous.length; i++) near(previous[i], current[i]);
let worst = 0;
for (let i = 0; i < finished.length; i++)
  worst = Math.max(worst, Math.abs(finished[i] - beginning[i]));
assert(worst < 0.0002, "rest expression changed with hand " + worst);
const open = pose(over, start);
const shut = pose(over, end);
assert(shut.blinkL > open.blinkL && shut.blinkL > shut.blinkR);
const contact = at(hook, hook.peak + 0.27);
pose(over, end, again);
pose(jab, 0);
assert.deepEqual(contact, at(hook, hook.peak + 0.27));
const anchor = moving.find((h) => {
  const point = surface.sample(h.anchor, v(), surface.rest);
  return Math.abs(point.x - 14) < 6 && Math.abs(point.y + 63) < 4;
}).anchor;
const compressed = surface.sample(anchor, v());
pose(hook, start);
assert(compressed.distanceTo(surface.sample(anchor, v())) > 1, "moustache must follow the lip");

const f = guards(hook.at(end), hook, end, true);
const g = guards(over.at(start), over, start, false);
const endSkull = skullMatrix(hook.at(end));
const endTurn = new Quaternion().setFromRotationMatrix(endSkull);
near(f.center.applyMatrix4(endSkull).distanceTo(g.guard), 0, 0.001);
near(f.guard.applyMatrix4(endSkull).distanceTo(g.center), 0, 0.001);
near(f.other.premultiply(endTurn).angleTo(over.at(start).wrist), 0, 0.0001);
near(g.other.angleTo(hook.at(end).wrist.clone().premultiply(endTurn)), 0, 0.0001);
console.log("Passed deterministic tissue, pressure history, eyelids and guard exchange");

for (const [prior, next, cut] of [
  [hook, over, 212],
  [over, hook, 238],
  [jab, hook, 202],
  [hook, jab, 266],
  [over, jab, 134],
  [over, hook, 152],
]) {
  const join = overlap(next, prior, cut);
  assert.deepEqual(performanceField(join, start), performanceField(prior, cut));
  const swap = next.strike.side !== prior.strike.side;
  const from = prior.at(cut),
    to = join.at(start);
  const before = guards(from, prior, cut, swap, cut);
  const after = guards(to, join, start, !swap, 242);
  near(before.center.distanceTo(swap ? after.guard : after.center), 0, 0.001);
  near(before.guard.distanceTo(swap ? after.center : after.guard), 0, 0.001);
  near(before.wrist.angleTo(swap ? after.other : after.wrist), 0, 0.0001);
  near(before.other.angleTo(swap ? after.wrist : after.other), 0, 0.0001);
  for (const key of ["head", "body", "turn", "rotation"]) assert.deepEqual(from[key], to[key]);
  for (const key of ["blinkL", "blinkR", "tension", "brace", "grimace"]) near(from[key], to[key]);

  const lastPose = at(prior, cut);
  const continued = at(join, start, advance(initial, prior, undefined, cut));
  let worstJoin = 0;
  for (let k = 0; k < lastPose.length; k++)
    worstJoin = Math.max(worstJoin, Math.abs(lastPose[k] - continued[k]));
  assert(worstJoin < 0.0001, "skin jump at " + cut + " ms: " + worstJoin);
  for (let l = 0; l < locks.length; l += 18)
    near(sampleTip(prior.hair, l, cut, v()).distanceTo(sampleTip(join.hair, l, start, v())), 0);

  for (const t of [0, next.peak, next.release]) {
    for (const name of ["center", "wrist", "disp", "foam", "load", "pressure"])
      assert.deepEqual(join.at(t)[name], next.at(t)[name]);
    if (cut < 180) assert.notDeepEqual(join.at(t).head, next.at(t).head);
  }
  const prev = guards(prior.at(cut - 1), prior, cut - 1, swap, cut);
  const later = guards(join.at(start + 1), join, start + 1, !swap, 242);
  for (const [k, l] of [
    ["center", swap ? "guard" : "center"],
    ["guard", swap ? "center" : "guard"],
  ]) {
    const old = before[k]
      .clone()
      .applyMatrix4(skullMatrix(from))
      .sub(prev[k].applyMatrix4(skullMatrix(prior.at(cut - 1))));
    const incoming = later[l]
      .clone()
      .applyMatrix4(skullMatrix(join.at(start + 1)))
      .sub(after[l].applyMatrix4(skullMatrix(to)));
    assert(
      old.distanceTo(incoming) < 0.55,
      "world hand velocity step at " + cut + " " + old.distanceTo(incoming),
    );
  }
  assert.deepEqual(next.at(start).head, [0, 0, 0]);
}

const cold = advanceClock(-75, 60, 3, 0);
assert.equal(cold.time, -33);
assert.equal(advanceClock(cold.time, 42, 3, cold.deferred).time, 3);

for (const peak of [3, 4, 6, 9, 14])
  for (const hz of [1000 / 60, 20, 24, 30, 50, 60, 90, 120, 144]) {
    const frame = 1000 / hz;
    for (let phase = 0; phase < frame; phase += 0.85) {
      let time = start,
        deferred = 0,
        elapsed = 0,
        swing = false,
        seen = false;
      for (let tick = 0; time < 134; tick++) {
        const delta = tick ? frame : phase;
        const next = advanceClock(time, delta, peak, deferred);
        assert(next.time >= time);
        time = next.time;
        deferred = next.deferred;
        elapsed += delta;
        if (time >= -55 && time <= -21) swing = true;
        if (time >= peak * 0.55 && time <= peak * 1.28) seen = true;
      }
      assert(swing, "the glove jumped straight from guard to contact");
      assert(seen, "a short impact fell between frames");
      near(time, start + elapsed, 0.00001, "elapsed time changed at " + hz + " Hz");
    }
  }

for (const hz of [15, 24, 30, 60, 120, 144]) {
  const frame = 1000 / hz;
  let time = start,
    real = 0;
  const reached = {};
  while (time < end) {
    time = advanceClock(time, rampTravel(time, frame), 9, 0).time;
    real += frame;
    for (const mark of [-48, -10, 22, 70, end])
      if (time >= mark && !(mark in reached)) reached[mark] = real;
  }
  const brake = reached[-10] - reached[-48],
    bury = reached[22] - reached[-10],
    whip = reached[70] - reached[22];
  console.log(
    "Ramp at",
    hz,
    "Hz: brake",
    Math.round(brake),
    "bury",
    Math.round(bury),
    "whip",
    Math.round(whip),
    "whole punch",
    Math.round(reached[end]),
  );
  assert(brake > 90 && brake < 320, "the glove closes in over " + brake + " ms at " + hz + " Hz");
  assert(bury > 480 && bury < 800, "the contact lasts " + bury + " ms at " + hz + " Hz");
  assert(whip > 220 && whip < 520, "the head whip takes " + whip + " ms at " + hz + " Hz");
  assert(reached[end] < 1800);
}
assert(ramp(start) === 1 && ramp(0) < 0.06 && ramp(end) === 1);
for (const release of [8, 13, 23, 28, 37]) {
  for (const hz of [15, 30, 60, 144]) {
    const dt = 1000 / hz;
    let ms = start,
      loaded = 0;
    while (ms < end) {
      if (ms >= 0 && ms < release) loaded += dt;
      ms += rampTravel(ms, dt, release);
    }
    assert(loaded >= 430 && loaded < 680, release + " ms contact took " + loaded + " ms on screen");
  }
}

assert(windup(0, start) === 0 && windup(windupTime, start) === 1 && windup(windupTime, -30) === 0);

{
  const hook = track(2, 1);
  const yaw = (t) => Math.abs(hook.at(t).rotation[1]);
  const furthest = Math.max(...Array.from({ length: end + 1 }, (_, t) => yaw(t)));
  const twist = Math.max(...hook.frames.map((f) => Math.abs(f.rotation[1] - f.turn[1])));
  assert(
    furthest > 1.3 && furthest < Math.PI / 2,
    "a strong hook turns the head " + furthest + " rad",
  );
  assert(twist > 0.5 && twist < 0.95, "neck twist relative to the shoulders " + twist + " rad");
  assert(yaw(120) > 0.78 * furthest, "the head sprang back by +120 ms: " + yaw(120) / furthest);
  assert(yaw(200) > 0.45 * furthest, "the head sprang back by +200 ms: " + yaw(200) / furthest);
  assert(
    yaw(end) > 0.2 * furthest && yaw(end) < 0.6 * furthest,
    "residual turn " + yaw(end) / furthest,
  );
  for (let t = 1; t <= end; t++)
    assert(Math.abs(yaw(t) - yaw(t - 1)) < 0.032, "the head jumped at " + t + " ms");

  const last = hook.at(end);
  const ring = new Vector3(...last.center).applyMatrix4(skullMatrix(last));
  near(ring.distanceTo(new Vector3(...hook.at(start).center)), 0, 0.01);
}
const sequence = new Sequence();
sequence.start({ shot: 0, type: 2, side: -1, strength: 90, guard: false }, 7);
for (let i = 0; i < 7; i++) {
  assert.equal(sequence.index, i);
  assert.equal(sequence.last, i === 6);
  assert.equal(sequence.step().strike.guard, false);
  assert.deepEqual(sequence.step(), combination(i, 90, -1, false));
  if (i < 6) sequence.next();
}
const firsts = new Set();
for (let round = 0; round < 5; round++) {
  const first = sequence.start({ type: 2, shot: 1, side: -1, strength: 85 }, 6, round);
  assert.equal(first.side, -1);
  firsts.add(first.type + " " + first.shot);
  for (let i = 0; i < 5; i++) assert(sequence.next().strength <= 85);
  assert(sequence.last);
}
assert(firsts.size > 3);
console.log("Passed same-hand and alternating combination joins with moving head, eyes and hair");

const rest = new Float32Array(locks.length * 13 * 4);
for (let i = 0; i < locks.length; i++)
  locks[i].points.forEach((p, k) => p.toArray(rest, (13 * i + k) * 4));
const buffer = rest.slice();
function inspect(tr) {
  let max = 0,
    avg = 0,
    stretch = 0,
    extra = 0;
  const tip = v(),
    point = v(),
    last = v();
  for (const time of [start, 0, 11.5, 20.5, 37, 46, 53.16, 79, 135, 199, 284, end]) {
    sampleLocks(tr.hair, time, rest, buffer);
    for (let i = 0; i < locks.length; i++) {
      const l = locks[i],
        s = i * 52;
      last.fromArray(buffer, s);
      near(last.distanceTo(l.points[0]), 0);
      for (let j = 3; j <= 12; j += 3) {
        point.fromArray(buffer, s + j * 4);
        stretch = Math.max(
          stretch,
          Math.abs(point.distanceTo(last) - l.points[j].distanceTo(l.points[j - 3])),
        );
        last.copy(point);
      }
      sampleTip(tr.hair, i, time, tip);
      if (time === start || time === end) near(tip.length(), 0);

      if (time === 0) assert(tip.length() < 8, "excessive hair motion during anticipation");
      max = Math.max(max, tip.length());
      avg += tip.length() / locks.length;
      extra = Math.max(extra, tip.add(l.points[12]).distanceTo(last));
    }
  }

  assert(stretch < 1 && extra < 0.00004, `lock stretch ${stretch}, tip error ${extra}`);
  return { max, avg };
}
const j = inspect(jab),
  h = inspect(hook),
  o = inspect(over);
console.log("Peak tip travel at sampled times", j.max, h.max, o.max);
assert(j.max > 0 && h.avg > 2 * j.avg && o.avg > 2 * j.avg);

assert(h.max < 75 && o.max < 75);
assert.deepEqual(simulateLocks(hook.frames, rig), hook.hair);
function launch(tr, base = initial, blood = true, water = true) {
  spray.prepare(tr, base, blood, water, (t) => pose(tr, t, base, blood));
  for (const d of spray.drops) {
    assert(d.start >= 0 && d.end > d.start);
    const p = v(),
      q = v();
    evaluate(d, d.start, p, q);
    near(p.distanceTo(d.position), 0);
    assert(Number.isFinite(d.velocity.length()));
  }
  const fired = spray.seedsOnSkin.filter((s) => Number.isFinite(s.free));
  const count = (kind) => spray.drops.filter((d) => d.liquid === kind).length;
  const hair = fired.filter((s) => s.lock >= 0);
  if (hair.length > 40)
    assert(new Set(hair.map((s) => s.free)).size >= 8, "all hair spray left in one burst");
  for (const s of hair) {
    near(s.outgoing.length(), 1);
    const p = spray.root(s, s.free, v()).applyMatrix4(skullMatrix(tr.at(s.free)));
    assert(
      spray.drops.some(
        (d) =>
          d.liquid === WATER &&
          d.position.distanceTo(p) < 0.0001 &&
          Math.abs(d.start - s.free) <= 1.71,
      ),
      "spray must originate on the moving curl",
    );
  }
  const result = {
    hair: hair.length,
    releases: new Set(hair.map((s) => s.free)).size,
    water: count(WATER),
    blood: count(BLOOD),
    saliva: count(SPIT),
  };
  console.log(tr.strike.type, base.count, "spray", result);
  return result;
}
assert.equal(mistVolume(0.89, 0.08).share, 0);
assert.equal(mistVolume(0.08, 3).fragments, 0);
const mist = mistVolume(0.92, 2.3);
assert(mist.share > 0 && mist.share < 0.06 && mist.fragments > 5);
const light = launch(jab),
  strong = launch(hook);
assert(light.blood === 0 && strong.blood === 0 && strong.saliva > 0);
assert(strong.hair > light.hair && strong.water > light.water);
const trail = streamFilm();
const { flows } = spray;
assert(flows.length >= 12);
const drawTrail = (t) => {
  trail.clear();
  for (const { flow, free } of flows) trail.line(flow, flow.extent(Math.min(t, free)), 1);
  return trail.map.image.data.slice();
};
const wetStart = drawTrail(start);
assert(wetStart.some((pixel) => pixel > 0));
assert.notDeepEqual(drawTrail(end), wetStart);
assert.deepEqual(drawTrail(start), wetStart);
for (const [index, { flow }] of flows.entries()) {
  assert.equal(index, flow.k);
  let far = flow.extent(start);
  const total = flow.radius ** 3 + flow.small.reduce((n, a) => n + a.r ** 3, 0);
  for (let time = start; time <= end; time += 1.25) {
    const extent = flow.extent(time);
    assert(extent >= far && extent >= flow.along(time) && extent <= flow.length + 0.00001);
    far = extent;
    let left = flow.size(time) ** 3;
    for (const a of flow.small) left += a.r ** 3 * (1 - flow.merge(a.at, extent));
    near(left, total, 1e-6, "volume balance at a merging drop");
  }
}
console.log(
  "Passed reversible runoff, irreversible coalescence within each shot, and droplet volume checks",
);

const film = coating(spray, locks.length);
const sample = (t, wet = true) => {
  film.update(t, wet);
  return [film.coat.slice(), film.ends.slice()];
};
const soaked = sample(start);
const hit = spray.seedsOnSkin.find((s) => s.lock >= 0 && Number.isFinite(s.free));
assert(hit);
const tipWater = (t) => sample(t)[1][hit.lock];
assert.equal(tipWater(hit.free), 255);
assert(tipWater(hit.free + 3) > tipWater(hit.free + 12));
assert(tipWater(hit.free + 3) < 255 && tipWater(hit.free + 26) < 12);
const shed = sample(end);
const sum = (data) => data.reduce((a, b) => a + b, 0);
assert(sum(shed[0]) < sum(soaked[0]) && sum(shed[1]) < sum(soaked[1]));
assert(sample(100, false).every((arr) => sum(arr) === 0));
assert.deepEqual(sample(start), soaked);
assert.deepEqual(sample(end), shed);
const moisture = spray.carry(end);
assert(moisture.some((v) => v < 1) && moisture.every((v) => v >= 0 && v <= 1));
const round = advance(initial, hook, moisture);
round.runoff = spray.runoff(end);
assert.equal(round.runoff.length, runoffStride * flows.length);
assert(round.runoff.every(Number.isFinite));
launch(over, round);
assert.deepEqual(spray.runoff(start), round.runoff);
assert.deepEqual(spray.carry(start), moisture);
assert.deepEqual(sample(start), shed);
console.log("Passed skin film, curl separation, recovery, reversal and continuity across strikes");
const bloody = launch(hook, again);
assert(bloody.blood > 0, "a repeat impact can dislodge an existing bead of blood");
const cleanAgain = launch(hook, again, false, true);
assert.equal(cleanAgain.blood, 0);
const repeated = launch(hook);
assert.deepEqual(repeated, strong);
const dry = launch(hook, initial, true, false);
assert(dry.blood === strong.blood && dry.saliva === 0 && dry.hair === 0 && dry.water === 0);
const clean = launch(hook, initial, false, true);
assert(clean.blood === 0 && clean.water === strong.water && clean.hair === strong.hair);
const p = v(),
  velocity = v();
const big = flight(v(), new Vector3(1, 0, 0), 0.8, WATER, 17),
  small = flight(v(), new Vector3(1, 0, 0), 0.13, WATER, 17);
const large = evaluate(big, 84, p, velocity).clone();
assert(large.y < 0 && velocity.y < 0 && large.x > evaluate(small, 84, p, velocity).x);
evaluate(big, 100, p, velocity);
assert.deepEqual(evaluate(big, 84, p, velocity), large);
console.log(
  "Passed spray origins, split effects, fluid retention, drag, gravity and reversible hair motion.",
);

const justLoaded = spray.runoff(start);
for (let i = 0; i < 85; i++) spray.settle(33);
const beforeTrigger = spray.runoff(start);
const mm = flows.map(
  ({ flow }, i) => beforeTrigger[i * runoffStride] - justLoaded[i * runoffStride],
);
assert(mm.every((d) => d >= 0) && Math.max(...mm) > 2 && Math.min(...mm) < 1);
const standby = { ...fresh(), runoff: beforeTrigger };
launch(hook, standby);
assert.deepEqual(spray.runoff(start), beforeTrigger);
const flightAt40 = spray.runoff(40);
spray.runoff(end);
assert.deepEqual(spray.runoff(40), flightAt40);
launch(over, { ...standby });
assert.deepEqual(spray.runoff(start), beforeTrigger);
console.log("Passed live sweat, continuity at trigger and repeatable replay");

const precompute = planner(
  structuredClone({ face, volume: vol, torso: torsoData, locks, expressions }),
);
pose(hook, start);
const cached = emitters(surface, vol, locks);
for (const [tr, base, blood, water, later = false, captured = true] of [
  [overlap(over, hook, 134), round, true, true],
  [hook, again, true, true, false, false],
  [hook, again, true, true],
  [hook, again, true, true, true],
  [jab, fresh(), false, true],
  [hook, again, true, false],
]) {
  const entry = structuredClone({
    packet: flightPacket(tr),
    base,
    blood,
    water,
    later,
    captured,
  });
  const prediction = structuredClone(precompute(entry));
  cached.prepare(
    tr,
    base,
    blood,
    water,
    () => assert.fail("discarded fluid forecast"),
    prediction,
    later,
    captured,
  );
  spray.prepare(
    tr,
    base,
    blood,
    water,
    (t) => pose(tr, t, base, blood, later, captured),
    undefined,
    later,
    captured,
  );
  const expected = spray.capture();
  const actual = cached.capture();
  assert.equal(actual.drops.length, expected.drops.length);
  assert.deepEqual(actual.releases, expected.releases);
  assert.deepEqual(actual.impulses, expected.impulses);
  for (let i = 0; i < actual.drops.length; i++) {
    const a = actual.drops[i],
      b = expected.drops[i];
    for (const key of ["liquid", "start", "end", "radius"]) near(a[key], b[key], 1e-7, key);
    near(a.position.distanceTo(b.position), 0, 1e-6, "start point");
    near(a.velocity.distanceTo(b.velocity), 0, 1e-6, "initial velocity");
  }
  for (const t of [start, 27.5, 147, 320]) {
    assert.deepEqual(cached.runoff(t), spray.runoff(t));
    assert.deepEqual(cached.carry(t), spray.carry(t));
  }
}
console.log(
  "Passed worker prediction of all droplet releases, positions, velocities and carried moisture.",
);

{
  const cheek = track(2, 1);
  const stagger = createStagger();
  assert(!stagger.live);
  const strength = stagger.knock(cheek, 0);
  assert(stagger.live && strength > 0.5 && strength <= 1.25);
  const contact = { ...cheek.at(0) };
  stagger.pose(contact, 0, cheek, 0);
  assert.deepEqual(contact, cheek.at(0), "a landing cannot change the pose instantaneously");
  assert.equal(stagger.daze, 0);
  assert(createStagger().knock(cheek, 1) === strength);
  const worse = createStagger();
  worse.knock(cheek, 1);
  for (let t = 0; t < 320; t += 4) {
    stagger.step(0.004, 0);
    worse.step(0.004, 1);
    if (t === 24) assert(stagger.daze < 0.09, "the delayed reaction overrode the contact");
  }
  assert(stagger.daze > 0.2 && stagger.daze < 0.55, "a strong hook leaves some delayed reaction");
  assert(worse.daze > stagger.daze, "a hurt fighter is dazed further by the same blow");
  const swaying = Math.hypot(stagger.x, stagger.hx);
  assert(swaying > 15 && swaying < 120, "sway at the end of the punch: " + swaying + " mm");

  const posed = (t) => {
    const f = { ...cheek.sample(t) };
    stagger.pose(f, t, cheek, 1);
    return f;
  };
  const before = posed(end);
  const changeHand = createStagger();
  changeHand.knock(cheek, 0);
  changeHand.step(0.18, 0);
  const opposite = track(2, 1, -1);
  const atSwitch = () => {
    const f = { ...opposite.sample(0) };
    changeHand.pose(f, 0, opposite, 1);
    return f;
  };
  const beforeSwitch = atSwitch();
  changeHand.knock(opposite, 0.4);
  assert.deepEqual(
    atSwitch(),
    beforeSwitch,
    "changing hands flipped neck roll before receiving the blow",
  );
  stagger.settle(cheek, 1);
  stagger.step(0.004, 0, cheek.sample(end));
  const next = posed(end);
  assert(
    Math.abs(next.rotation[1] - before.rotation[1]) < 0.012,
    "the head jumped at the end of the punch",
  );
  for (let i = 0; i < 2000; i++) stagger.step(0.004, 0, cheek.sample(end));
  const settled = posed(end);
  assert(Math.abs(settled.rotation[1]) < 0.02, "the head stayed turned by " + settled.rotation[1]);
  assert(
    Math.hypot(settled.head[0], settled.head[2]) < 6,
    "the head stayed out by " + settled.head,
  );
  assert(stagger.daze < 0.06);

  const leaving = rigid(cheek.sample(end));
  const carried = createStagger();
  carried.carryOver(leaving, rigid(cheek.sample(start)));
  const joined = { ...cheek.sample(start) };
  carried.pose(joined, start, cheek, 1);
  for (const [i, key] of ["head", "rotation", "body", "turn"].entries())
    for (let j = 0; j < 3; j++) near(joined[key][j], leaving[3 * i + j], 1e-9, key);
  stagger.steady();
  assert(!stagger.live && stagger.daze === 0 && stagger.carry.every((v) => v === 0));
}

{
  const cheek = track(2, 1);
  const rest = cheek.sample(start);
  const drawn = { ...rest };
  drawBack(drawn, cheek.strike, 1);
  const moved = new Vector3(...drawn.center).distanceTo(new Vector3(...rest.center));
  assert(moved > 30 && moved < 90, "the glove is drawn back " + moved + " mm");
  assert.deepEqual(rest.center, cheek.at(start).center);
  assert(drawn.brace > rest.brace && Math.sign(drawn.gazeY - rest.gazeY) === cheek.strike.side);
}
console.log("Passed sway, daze, the carried head pose and the wind-up");

{
  const rest = ocular(0, 3.1, 1, 0, [0, 0]);
  assert(
    [...rest.gaze, ...rest.pupil, ...steadyEyes().gaze, ...steadyEyes().pupil].every(
      (v) => v === 0,
    ),
  );
  let widest = 0,
    apart = 0;
  for (let clock = 0; clock < 1; clock += 0.01) {
    const eyes = ocular(0.9, clock, 1, 0.5, [0, 0]);

    widest = Math.max(widest, Math.abs(eyes.gaze[3]));
    apart = Math.max(apart, Math.abs(eyes.gaze[1] - eyes.gaze[3]));
    assert(eyes.gaze.every((v) => Math.abs(v) < 0.3) && eyes.pupil.every((p) => p > 0 && p < 0.25));
  }
  assert(widest > 0.015 && widest < 0.12, "nystagmus sweep " + widest);
  assert(apart > 0.04, "eyes still conjugate when badly dazed");
  const struck = ocular(0, 0, 1, 0, [0, 0.8]);
  assert(struck.pupil[1] > struck.pupil[0] + 0.08 && struck.pupil[0] === 0);
  assert(pallor(0) === 0 && pallor(0.3) === 0 && pallor(1) > 0.8);
}

{
  const blank = () => Array.from({ length: 10 }, () => new Vector4());
  const none = { marks: blank(), injury: blank(), swelling: new Float32Array(10), deviation: 0 };
  const calm = { daze: 0, eyes: steadyEyes(), pallor: 0 };
  assert.deepEqual(findings(none, calm), []);
  const exam = damage(face, marks);
  const state = exam.state;

  for (const [shot, key] of ["lip1", "malar1", "bridge", "orbit1", "jaw1"].entries()) {
    const one = track(2, shot, 1, 75);
    exam.pose(guardExpression(one.sample(end)), one, end, fresh(), true);
    assert(
      findings(state, calm).some((f) => f.key === key),
      "missing first-hit mark for " + key,
    );
  }
  const nose = track(2, 2),
    orbit = track(1, 3);
  let history = fresh();
  for (let i = 0; i < 6; i++) history = advance(history, nose);
  for (let i = 0; i < 6; i++) history = advance(history, orbit);
  exam.pose(guardExpression(orbit.sample(end)), orbit, end, history, true);
  const list = findings(state, calm);
  const keys = list.map((f) => f.key);
  for (const expected of ["epistaxis", "deviation", "bridge", "orbit1", "brow1"])
    assert(keys.includes(expected), "missing " + expected + " in " + keys);
  assert(
    state.deviation < -1.2,
    "blows from his left push the nose to his right: " + state.deviation,
  );
  assert(
    list.every((f, i) => !i || f.level <= list[i - 1].level),
    "findings are not worst first",
  );
  assert(list.every((f) => f.title && f.note.endsWith(".") && f.region >= 0 && f.region <= 4));

  const shut = {
    ...none,
    swelling: Float32Array.from({ length: 10 }, (_, i) => (i === 7 ? 0.74 : 0)),
  };
  shut.injury = blank();
  shut.injury[7].x = 0.78;
  const hidden = findings(shut, { ...calm, eyes: ocular(0, 0, 1, 0, [0, 0.78]) }).map((f) => f.key);
  assert(
    hidden.includes("orbit1") && !hidden.includes("hyphaema1") && !hidden.includes("pupils"),
    String(hidden),
  );

  exam.pose(guardExpression(orbit.sample(end)), orbit, end, history, false);
  assert.deepEqual(findings(state, calm), []);
  assert.equal(state.deviation, 0);
  const neuro = findings(none, {
    daze: 0.8,
    eyes: ocular(0.8, 0, 1, 0, [0, 0]),
    pallor: pallor(0.8),
  });
  assert(
    neuro.length === 1 &&
      neuro[0].level === 3 &&
      /nystagmus/.test(neuro[0].note) &&
      /pallor/.test(neuro[0].note),
  );

  const motion = kinematics(track(2, 1));
  assert(
    motion.plane === "axial rotation" && motion.turn > 75 && motion.turn < 90,
    JSON.stringify(motion),
  );
  assert(
    motion.within > 20 &&
      motion.within < 90 &&
      motion.rate > 8 &&
      motion.rate < 45 &&
      motion.g > 3 &&
      motion.g < 80,
  );
  assert(motion.spin > 300 && motion.spin < 8000, "rotational acceleration " + motion.spin);
  console.log(
    "Strong hook: turn",
    Math.round(motion.turn),
    "deg in",
    motion.turnAt,
    "ms, peak",
    Math.round(motion.rate),
    "rad/s,",
    Math.round(motion.spin),
    "rad/s2,",
    Math.round(motion.g),
    "g",
  );
  assert.equal(kinematics(track(4, 4)).plane, "extension");
}
console.log("Passed ocular signs, pallor, exam findings and head kinematics");

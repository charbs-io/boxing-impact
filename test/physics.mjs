import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { readFace, readVolume } from "../physics/model.ts";
import { Tissue, shots, start, end } from "../physics/solver.ts";
import { punches, skullMatrix, radius } from "../physics/motion.ts";
import { Vector3 } from "three";
import { foamShape } from "../physics/foam.ts";
import { material } from "../physics/layers.ts";
const assets = "../src/assets/";
const binary = (file) =>
  Uint8Array.from(gunzipSync(readFileSync(new URL(assets + file, import.meta.url)))).buffer;
const face = readFace(binary("face.bin.gz"));
const v = readVolume(binary("volume.bin.gz"));
assert.equal(v.tets.length % 4, 0);
assert(v.tets.every((i) => i < v.count));
assert(v.bind.every((i) => i < v.surface));
assert(v.active.every((i) => i < face.count));
for (const arch of [face.lower, face.upper])
  assert(arch.indices.every((i) => i * 3 < arch.vertices.length));
for (let i = 0; i < v.surface; i++)
  for (let j = 0; j < 3; j++) assert.equal(v.points[i * 5 + j], face.skin[v.source[i] * 7 + j]);
for (let i = 0; i < v.active.length; i++)
  assert(Math.abs(v.weights.subarray(i * 8, i * 8 + 8).reduce((a, b) => a + b) - 1) < 1e-5);
const { depth, decay } = material(v);
assert(depth.slice(0, v.surface).every((d) => d === 0));
assert(depth.some((d) => d > 0.35 && d < 0.62) && depth.some((d) => d > 0.8));
assert(Math.min(...decay) < decay[0]);

function minimumRatio(s) {
  const x = s.x,
    t = v.tets;
  let lowest = 1;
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
    const vol = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    lowest = Math.min(lowest, vol / s.v6[k / 4]);
  }
  return lowest;
}

const length = (v) => Math.hypot(...v);
const worldCenter = (f) => new Vector3(...f.center).applyMatrix4(skullMatrix(f));
function test(i, side, type, strength) {
  const key = [shots[i].name, side, punches[type].name, strength].join(" ");
  const s = new Tissue(v, i, side, type, strength, true);
  const neutral = s.at(start);
  let ratio = 1,
    max = 0,
    where = 0,
    head = 0,
    body = 0,
    headTime = 0,
    bodyTime = 0,
    travel = 0;
  const hit = worldCenter(s.at(-1));
  const vertex = new Vector3();
  let prev,
    previousVelocity,
    fastest = 0,
    peakVelocityAt = 0,
    released = false;
  for (let t = start; t <= end; t++) {
    const pose = s.at(t);
    for (const value of [
      pose.center,
      pose.wrist.toArray(),
      pose.head,
      pose.rotation,
      pose.body,
      pose.turn,
    ])
      assert(value.every(Number.isFinite), key);
    assert(
      [
        pose.jaw,
        pose.jawX,
        pose.jawYaw,
        pose.tension,
        pose.grimace,
        pose.gazeX,
        pose.gazeY,
        ...pose.local,
      ].every(Number.isFinite),
    );
    const glove = worldCenter(pose);
    if (prev) {
      const velocity = glove.clone().sub(prev);
      if (t === start + 1) assert(velocity.length() < 0.2, "glove jumped out of guard " + key);

      assert(velocity.length() < 10.7, "glove speed " + key + " " + t);
      if (t <= 0 && previousVelocity) {
        assert(
          velocity.distanceTo(previousVelocity) < 1.22,
          "glove discontinuity " + key + " " + t,
        );

        if (strength === 100 && t < -14)
          assert(fastest - velocity.length() < 2.5, "glove stalled mid-swing " + key);
        if (velocity.length() > fastest) {
          fastest = velocity.length();
          peakVelocityAt = t;
        }
        if (t === 0 && strength === 100) {
          assert(velocity.length() > 5.9 && velocity.length() < 8.9, "arrival speed " + key);
          assert(peakVelocityAt >= -21 && peakVelocityAt <= -8, "swing timing " + key);
        }
      }
      previousVelocity = velocity;
    }
    prev = glove;
    if (t <= 0) {
      let min = Infinity;
      for (let k = 0; k < v.surface; k++)
        min = Math.min(min, glove.distanceTo(vertex.fromArray(v.points, 5 * k)));
      assert(min >= radius - 0.001, key + " early contact");
      if (t === 0) assert(Math.abs(min - radius) < 0.001, key + " missed contact");
    }
    if (t > 0 && pose.load <= 0.03) released = true;
    if (pose.load > 0.03) {
      assert(!released, key + " second contact " + t);
      travel = Math.max(travel, glove.distanceTo(hit));
    }
    if (length(pose.head) > head) {
      head = length(pose.head);
      headTime = t;
    }
    if (length(pose.body) > body) {
      body = length(pose.body);
      bodyTime = t;
    }
    if (t >= 0 && t <= 195) {
      ratio = Math.min(ratio, minimumRatio(s));
      const d = pose.disp;
      for (let j = 0; j < d.length; j += 3) {
        const sq = d[j] ** 2 + d[j + 1] ** 2 + d[j + 2] ** 2;
        assert(Number.isFinite(sq));
        if (sq > max) {
          max = sq;
          where = j / 3;
        }
      }
    }
  }
  const { peak, release } = s.contact();
  console.log(
    key,
    "ratio",
    ratio.toFixed(2),
    "displacement",
    Math.sqrt(max).toFixed(1),
    "contact",
    release,
    "head",
    head.toFixed(1),
    "shoulders",
    body.toFixed(1),
  );
  assert(ratio > 0, key + " inverted");
  assert(max > 0.01 && max < 26 ** 2, key + " strain");
  assert(head > body && body > 0 && bodyTime > headTime && headTime > release, key + " recoil");
  const [x, y, z] = shots[i].point;
  assert(
    Math.hypot(
      v.points[5 * where] - x * side,
      v.points[5 * where + 1] - y,
      v.points[5 * where + 2] - z,
    ) < 58,
    key + " missed target",
  );
  const loaded = s.at(peak);

  const unresisted = s.path.sample(peak, loaded);
  const displacement = new Vector3(...loaded.center).sub(new Vector3(...unresisted.center));
  assert(displacement.dot(new Vector3(...s.path.n)) > 0, key + " missing glove resistance");
  assert(foamShape(loaded.foam).spread > 0, key + " foam did not expand");
  const rebound = Math.max(...s.at(release).foam);
  assert(rebound > 0 && Math.max(...s.at(release + 15).foam) < rebound, key + " foam recovery");
  assert.equal(Math.max(...s.at(195).foam), 0);
  assert(s.at(-16).blinkL !== s.at(-16).blinkR, key + " symmetric anticipation");
  assert(loaded.grimace < s.at(88).grimace && s.at(88).tension > 0, key + " delayed expression");
  if (strength === 100 && (type === 2 || type === 3)) {
    assert(loaded.wrist.angleTo(unresisted.wrist) > 0.001, key + " wrist deflection");
    const near = side > 0 ? 4 : 0,
      far = 4 - near;
    if (i === 0) {
      assert(loaded.local[near] > 0.25 && loaded.local[near + 1] > 0.25, key + " lip roll");
      assert(
        s.at(release).jaw > loaded.jaw && Math.abs(s.at(release).jawYaw) > 0.001,
        key + " jaw lag",
      );
    }
    if (i === 1)
      assert(loaded.local[near + 2] > loaded.local[far + 2], key + " cheek displacement");
    if (i === 2) assert(loaded.local[near + 3] > 0.2, key + " nasal compression");
    if (i === 3) assert(loaded.brace > 0.25, key + " eye protection");
    assert(s.at(174).blinkR !== s.at(174).blinkL, key + " asymmetric return");
  }
  assert(loaded.load > 0 && loaded.blinkL > 0.9 && loaded.blinkR > 0.9, key);
  for (let t = 0; t < release; t++) assert(loaded.pressure >= s.at(t).pressure);
  assert(s.at(release - 1).load > 0.03 && s.at(release).load <= 0.03);
  assert.deepEqual(s.at(start), neutral);
  assert.deepEqual(s.at(end), neutral);
  for (const t of [212, 256, 320])
    assert(worldCenter(s.at(t)).distanceTo(worldCenter(neutral)) < 0.001, key + " guard");
  const half = s.sample(peak + 0.5);
  assert(Math.abs(half.wrist.length() - 1) < 1e-6);
  for (const part of ["foam", "local", "disp"]) {
    const next = s.at(peak + 1)[part];
    assert(half[part].every((x, j) => Math.abs(x - (loaded[part][j] + next[j]) / 2) < 0.00001));
  }
  for (const part of ["gazeX", "gazeY", "tension", "brace", "grimace", "jawYaw"]) {
    assert(Math.abs(half[part] - (loaded[part] + s.at(peak + 1)[part]) / 2) < 1e-6);
  }
  for (const part of ["head", "rotation", "turn", "body", "center"]) {
    loaded[part].forEach((a, i) =>
      assert(Math.abs(half[part][i] - (a + s.at(peak + 1)[part][i]) / 2) < 1e-6),
    );
  }
  if (strength === 100)
    assert.deepEqual(loaded, new Tissue(v, i, side, type, strength, true).at(peak));
  return { release, head, body, max, travel };
}
let count = 0;
for (let i = 0; i < shots.length; i++)
  for (const side of [-1, 1]) {
    const full = punches.map((_, type) => {
      const low = test(i, side, type, 10),
        high = test(i, side, type, 100);
      for (const key of ["head", "body", "max", "travel"])
        assert(high[key] > low[key], key + " should increase with strength");
      assert(high.release >= low.release);
      count += 2;
      return high;
    });
    const [jab, , hook, overhand] = full;
    for (const drive of [hook, overhand]) {
      for (const key of ["release", "head", "body", "travel"])
        assert(drive[key] > jab[key] * 2, key + " drive vs jab");
      assert(drive.max > jab.max, "stronger local deformation");
    }
  }
console.log("All " + count + " motion paths passed");

import assert from "node:assert/strict";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { structureChecks, checkRims, checkVessels, checkExample } from "./sections.mjs";
import { character } from "./character.mjs";
import { biteChecks, jawAttachments } from "./bite.mjs";
import { loadParts, loadGuard } from "./parts.mjs";
import { anatomyMesh, cageMotion, occlusion } from "../src/anatomy-data.ts";
import { neckFrame } from "../src/rig.ts";
import { compute, Track } from "../src/track.ts";
import { joints, neckChain } from "../src/cervical.ts";
import { start, end } from "../physics/motion.ts";

const { face, geo, vol, sculpt, act } = character();
const pieces = loadParts();
const ids = new Set();
const elements = new Set();
for (let i = 0; i < vol.tets.length; i += 4) elements.add(vol.tets.subarray(i, i + 4).join(","));
let embedded = 0;
const count = (kind) => pieces.filter((p) => p.kind === kind).length;
const select = (...kinds) => anatomyMesh(pieces.filter((p) => kinds.includes(p.kind)));
const sum = (a, b) => a + b;
for (const part of pieces) {
  const { id, kind, name, points, count, tri, index, mass, shade } = part;
  if (id) {
    assert(!ids.has(id) && kind !== "fat", name);
    ids.add(id);
  } else assert(["fat", "deepFat", "vein", "artery"].includes(kind));
  assert(name.length > 1);
  assert(points.length === count * 3 && shade.length === count * 2);
  assert(tri.every((i) => i < count) && tri.length % 3 === 0 && tri.length > 0);
  if (part.embedded) {
    const { nodes, share } = part;
    assert(nodes.length === count * 4 && share.length === count * 4);
    for (let i = 0; i < count; i++) {
      const factors = share.subarray(i * 4, i * 4 + 4);
      const w = factors.reduce(sum, 0);
      if (!w) continue;
      embedded++;
      const corners = nodes.subarray(4 * i, 4 * i + 4);
      assert(elements.has(corners.join(",")), "anchor tetrahedron missing");
      assert(w <= 255);
      const point = new Vector3();
      for (const [j, node] of corners.entries())
        point.addScaledVector(new Vector3().fromArray(vol.points, node * 5), factors[j] / w);
      const target = new Vector3().fromArray(points, i * 3).divideScalar(128);
      if (w > 80) assert(target.distanceTo(point) < 2.9, name + " outside element tolerance");
    }
  }
  if (part.dynamic) {
    assert(index.length === count * 4 && mass.length === count * 6);
    assert(
      index.every((i) => i < face.count),
      "invalid anchor " + name,
    );
    for (let j = 0; j < count; j++) {
      const total = mass.subarray(j * 6, j * 6 + 6).reduce(sum, 0);

      assert(total <= 258, "weights exceed unity " + name);
    }
  }
}
console.log("Vertices with volumetric bindings", embedded);
assert(embedded > 63000);
assert.equal(ids.size, 149);
assert.equal(count("muscle"), 89);
assert.equal(count("fat"), 22);
assert.equal(count("deepFat"), 13);
assert.equal(count("vein"), 28);
assert.equal(count("artery"), 22);
assert.equal(count("upper"), 14);
assert.equal(count("lower"), 14);
assert.equal(count("spine"), 7);
assert.equal(count("jaw"), 1);
for (const id of [52748, 46841, 46782, 46783, 55606, 55607, 49001, 49002, 71704])
  assert(ids.has(id));
console.log(
  "Anatomy",
  pieces.length,
  "parts",
  ids.size,
  "atlas entries",
  pieces.reduce((n, p) => n + p.count, 0),
  "vertices",
  pieces.reduce((n, p) => n + p.triangles, 0),
  "triangles",
);

const cloud = (...ids) =>
  pieces
    .filter((p) => ids.includes(p.id))
    .flatMap((p) =>
      Array.from({ length: p.count }, (_, i) =>
        new Vector3().fromArray(p.points, 3 * i).divideScalar(128),
      ),
    );
const central = (p) => Math.abs(p.x) < 4;
const extreme = (pts, metric) => pts.reduce((best, p) => (metric(p) > metric(best) ? p : best));
const glabella = extreme(
  cloud(52734).filter((p) => central(p) && p.y >= 6 && p.y <= 19),
  (p) => p.z,
);
const back = extreme(cloud(52735).filter(central), (p) => p.distanceTo(glabella));
const vault = cloud(52788, 52789);
const arches = cloud(52892, 52893, 52738, 52739).filter((p) => p.z > -51 && p.y < 0);
const span = (pts) => extreme(pts, (p) => p.x).x - extreme(pts, (p) => -p.x).x;
const sizes = [glabella.distanceTo(back), span(vault), span(arches)];
console.log(
  "Cranial length / parietal span / arch span (mm):",
  sizes.map((v) => v.toFixed(1)).join(" / "),
);
for (const [i, value] of sizes.entries())
  assert(Math.abs(value - [185.4, 137.6, 129.1][i]) < 1, "Cranial proportion drift, axis " + i);

const rigid = select("bone", "jaw");
const mat = new MeshBasicMaterial({ side: DoubleSide });
const surfaces = [geo, rigid.geo].map((g) => new Mesh(g, mat));
const ray = new Raycaster();

const checks = [
  ["Vertex", 5, [2, 240, -75], [52788, 52789]],
  ["Occiput", 6, [2, 21, -240], [52735]],
  ["Glabella", 5.5, [1.5, 15, 240], [52734]],
  ["Nasal root", 6, [1.5, 5, 240], [53647, 53648]],
  ["Mid-nasal", 4.5, [1.5, -3, 240], [53647, 53648]],
  ["Lower nasal bridge", 3, [1.5, -12, 240], [53647, 53648]],
  ["Subspinale", 13.5, [1.5, -51, 240], [53649, 53650]],
  ["Upper lip region", 12, [1.5, -54, 240], [53649, 53650]],
  ["Lower lip region", 13.5, [1.5, -83, 240], [52748]],
  ["Chin", 11, [1.5, -100, 240], [52748]],
  ["Inferior chin", 7, [2, -240, 11], [52748]],
  ["Supraorbital rim", 7, [32, 25, 240], [52734]],
  ["Infraorbital rim", 6.5, [32, -23, 240], [53649, 53650]],
  ["Cheekbone", 7.5, [240, -18, -29], [52892, 52893]],

  ["Jaw angle", 12.5, [240, -80, -59], [52748]],
  ["Opposite angle", 12.5, [-240, -80, -59], [52748]],
];
const ready = [];
for (const [label, reference, origin, expected] of checks) {
  const p = new Vector3(...origin);
  ray.set(p, new Vector3(...origin.map((x) => (Math.abs(x) === 240 ? -Math.sign(x) : 0))));
  const [s, b] = surfaces.map((mesh) => ray.intersectObject(mesh, false)[0]);
  assert(s && b, label);
  const id = rigid.geo.getAttribute("regionInfo").getX(b.face.a);
  assert(expected.includes(id), label + " wrong underlying bone FMA " + id);
  const gap = b.distance - s.distance;

  assert(gap > 1.5 && Math.abs(gap - reference) < 4, label + " fit drift " + gap);
  ready.push(
    "| " +
      label +
      " | " +
      origin.join(", ") +
      " | " +
      id +
      " | " +
      gap.toFixed(1) +
      " | " +
      reference.toFixed(1) +
      " |",
  );
}
console.log(ready.join("\n"));
const guard = loadGuard();
const clearance = biteChecks(pieces, guard);
const upper = select("upper").geo;
const teeth = [guard, upper].map((g) => new Mesh(g, mat));
const edgeSet = new Map(),
  tri = guard.index.array;
for (let i = 0; i < tri.length; i += 3)
  for (let j = 0; j < 3; j++) {
    const a = tri[i + j],
      b = tri[i + ((j + 1) % 3)];
    const k = Math.min(a, b) * 65536 + Math.max(a, b);
    edgeSet.set(k, (edgeSet.get(k) ?? 0) + (a < b ? 1 : -1));
  }
assert(
  [...edgeSet.values()].every((n) => n === 0),
  "mouthguard has a boundary or flipped faces",
);
for (const x of [-13, -9, -4, 4, 9, 13]) {
  ray.set(new Vector3(x, -67, 120), new Vector3(0, 0, -1));
  const [wall, crown] = teeth.map((mesh) => ray.intersectObject(mesh, false)[0]);
  assert(wall && crown && wall.distance < crown.distance, "guard misses anterior crowns at " + x);
}
const head = select("bone", "upper");
const lower = select("jaw", "lower");
structureChecks(pieces);
const tissues = pieces.filter((p) =>
  ["muscle", "cartilage", "fat", "deepFat", "vein", "artery"].includes(p.kind),
);
const muscle = anatomyMesh(tissues);
const attachment = jawAttachments(pieces, tissues);
const spine = select("spine");
const delta = cageMotion(face);
const positions = (m) => m.geo.getAttribute("position").array;
const rest = (m) => m.geo.getAttribute("anatomicalRest").array;
const fixed = positions(head).slice();
const index = head.geo.getAttribute("regionInfo");
const regions = muscle.geo.getAttribute("regionInfo");
const sample = (array, k) => new Vector3().fromArray(array, k);
const column = neckChain();
function checkColumn(neck) {
  const frames = column(neck);

  for (let i = 0; i < 7; i++) {
    const a = joints[i].clone().applyMatrix4(frames[i]);
    const b = joints[i].clone().applyMatrix4(frames[i + 1]);
    assert(a.distanceTo(b) < 1e-6, "cervical joint separation C" + (i + 1));
    assert(Math.abs(frames[i + 1].determinant() - 1) < 1e-6);
  }
  const regions = spine.geo.getAttribute("regionInfo");
  const active = positions(spine),
    initial = rest(spine);
  for (let i = 0; i < regions.count; i++) {
    const frame = frames[regions.getX(i) - 12518];
    const expected = sample(initial, i * 3).applyMatrix4(frame);
    assert(expected.distanceTo(sample(active, i * 3)) < 0.00003, "non-rigid cervical vertebra");
  }
}
for (const [type, shot, side] of [
  [2, 0, 1],
  [1, 1, -1],
  [3, 2, 1],
  [3, 3, -1],
  [4, 4, 1],
]) {
  const track = new Track(compute(vol, { type, shot, side, strength: 100, guard: true }));
  for (const tick of [0, track.peak, 24, 47, 65, 90]) {
    const f = track.at(tick);
    clearance(f, true, [type, shot, tick].join("/"));
    clearance(f, false, [type, shot, tick].join("/"));
  }
  function pose(t, held = false) {
    const f = act(track.at(t), track, t);
    const neck = neckFrame(f, held);
    sculpt.pose(f, neck);
    const displacement = delta(sculpt.p);
    const jaw = occlusion(f, true);
    assert.equal(f.disp.length, 3 * vol.count);
    for (const group of [head, lower, muscle, spine])
      group.drive(displacement, jaw, neck, true, f.blinkL, f.blinkR, f.disp, sculpt.elastic);
    checkColumn(neck);
    checkRims(tissues, positions(muscle));
    attachment(positions(muscle), jaw, [type, shot, t].join("/"));
    return jaw;
  }
  pose(76);
  pose(127);
  const neutral = pose(start);
  const reference = positions(muscle).slice();
  const peak = pose(track.peak);
  const motion = new Map();
  const active = positions(muscle).slice();
  checkVessels(tissues, active, reference);
  checkExample(track);
  const raw = act(track.at(track.peak), track, track.peak);
  const outerOnly = raw.disp.slice();
  outerOnly.fill(0, vol.surface * 3);
  muscle.drive(
    delta(sculpt.p),
    peak,
    neckFrame(raw),
    true,
    raw.blinkL,
    raw.blinkR,
    outerOnly,
    sculpt.elastic,
  );
  assert(
    positions(muscle).some((v, i) => Math.abs(v - active[i]) > 0.01),
    "interior nodes had no effect",
  );
  assert(active.every(Number.isFinite));
  for (let k = 0; k < active.length; k += 3) {
    const id = regions.getX(k / 3);
    const d = Math.hypot(
      active[k] - reference[k],
      active[k + 1] - reference[k + 1],
      active[k + 2] - reference[k + 2],
    );
    motion.set(id, Math.max(motion.get(id) ?? 0, d));
  }
  const part = [46841, 0, 71704, side === 1 ? 46786 : 46785, 46841][shot];
  assert(motion.get(part) > 0.14, "a local response is expected at " + part);
  assert(Math.max(...motion.values()) < 42, "unstable soft tissue");

  const jaw = pose(track.release + 4);
  const a = sample(rest(lower), 0),
    b = sample(rest(lower), rest(lower).length - 3);
  assert(Math.abs(jaw.determinant() - 1) < 1e-5 && Math.abs(peak.determinant() - 1) < 1e-5);
  assert(
    Math.abs(
      a.distanceTo(b) - a.clone().applyMatrix4(jaw).distanceTo(b.clone().applyMatrix4(jaw)),
    ) < 1e-5,
  );
  assert(b.clone().applyMatrix4(jaw).distanceTo(b.clone().applyMatrix4(neutral)) > 0.03);
  assert(!positions(spine).every((v, k) => v === rest(spine)[k]), "neck did not respond");
  for (let i = 0; i < index.count; i++) {
    if (index.getX(i) === 52749) continue;
    for (let j = 0; j < 3; j++) assert.equal(positions(head)[i * 3 + j], fixed[i * 3 + j]);
  }

  pose(end, true);
  assert(
    positions(muscle).every((v, k) => v === reference[k]),
    "muscles failed to settle",
  );
  pose(track.peak);
  for (let i = 0; i < active.length; i += 3) assert(Math.abs(active[i]) < 150);
  assert(positions(lower).every((v, k) => v === rest(lower)[k]));
  assert(
    positions(muscle).every((v, k) => v === active[k]),
    "reverse seek changed the anatomy",
  );
}

for (const [type, shot] of [
  [0, 2],
  [1, 0],
  [2, 1],
  [3, 3],
  [4, 4],
]) {
  const tr = new Track(
    compute(vol, { type, shot, side: -1, strength: 100, guard: false, take: 491 }),
  );
  for (const ms of [start, tr.peak, 18, tr.release, 47, 75]) {
    const raw = act(tr.at(ms), tr, ms),
      neck = neckFrame(raw),
      jaw = occlusion(raw, false);
    sculpt.pose(raw, neck);
    muscle.drive(
      delta(sculpt.p),
      jaw,
      neck,
      false,
      raw.blinkL,
      raw.blinkR,
      raw.disp,
      sculpt.elastic,
    );
    checkRims(tissues, positions(muscle));
    attachment(positions(muscle), jaw, [type, shot, ms, "unguarded"].join("/"));
  }
}
console.log("Passed eyelid and orbital clearance and upper facial pad support checks");
console.log(
  "Passed seven rigid cervical frames and shared joint checks at contact and through recoil",
);
console.log("Passed 18 muscle-to-mandible surface checks in guarded and unguarded poses");
console.log(
  "Passed tissue depth, guard geometry, skull rigidity, jaw, soft tissue motion and recovery",
);

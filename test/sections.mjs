import assert from "node:assert/strict";
import { Vector3 } from "three";
import { globeDistance } from "../src/orbital.ts";
import { clearance } from "../src/cortex.ts";
import { anatomyMesh } from "../src/anatomy-data.ts";
import { divide, nextExample, studyState } from "../src/fracture.ts";
import { fresh, advance } from "../src/damage.ts";

function closed(part) {
  const edges = new Map();
  const { tri, count, name } = part;
  for (let i = 0; i < tri.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = tri[i + j],
        b = tri[i + ((j + 1) % 3)];
      assert(a !== b, name + " repeated vertex");
      const k = Math.min(a, b) * count + Math.max(a, b);
      const n = edges.get(k) ?? 0;
      assert(n !== 2 && n !== Math.sign(a - b), name + " winding");
      edges.set(k, n ? 2 : Math.sign(a - b));
    }
  }
  assert(
    [...edges.values()].every((n) => n === 2),
    name + " has an opening",
  );
}
export function structureChecks(parts) {
  for (const p of parts) if (!p.id || p.kind === "jaw") closed(p);
  const sourceIds = new Set();
  for (const p of parts) {
    if (!p.id) continue;
    assert(p.sourceId && !sourceIds.has(p.sourceId), "ambiguous source mesh " + p.name);
    sourceIds.add(p.sourceId);
    const sign = p.name.includes("left") ? 1 : p.name.includes("right") ? -1 : 0;
    if (sign) {
      let total = 0;
      for (let k = 0; k < p.points.length; k += 3) total += p.points[k];
      assert(sign * total > 0, "side mismatch " + p.name);
    }
  }
  for (const side of ["Left", "Right"]) {
    const offset = Number(side === "Left");
    const bounds = (id) => {
      const part = parts.find((p) => p.id === id + offset);
      const pts = Array.from({ length: part.count }, (_, j) =>
        new Vector3().fromArray(part.points, j * 3).divideScalar(128),
      );
      return {
        low: Math.min(...pts.map((v) => v.y)),
        high: Math.max(...pts.map((v) => v.y)),
        front: Math.max(...pts.filter((v) => v.y > -37).map((v) => v.z)),
        lateral: Math.max(...pts.filter((v) => v.y < -42).map((v) => Math.abs(v.x))),
      };
    };
    const lid = bounds(46785),
      orbit = bounds(46782);
    assert(
      orbit.high > lid.high + 6 && orbit.low < lid.low - 6,
      side + " eyelid and orbital ring reversed",
    );
    const outer = bounds(49001),
      deep = bounds(49004);
    assert(
      outer.low < deep.low - 9 && outer.front > deep.front + 8 && outer.lateral > deep.lateral,
      side + " masseter attachments reversed",
    );
    function line(vessel) {
      const p = parts.find((p) => p.name === side + " facial " + vessel);
      const centres = [];
      for (let i = 0; i < p.count - 2; i += 10) {
        const q = new Vector3();
        for (let j = 0; j < 10; j++) q.add(new Vector3().fromArray(p.points, (i + j) * 3));
        centres.push(q.divideScalar(1280));
      }
      return centres;
    }
    const a = line("artery"),
      v = line("vein");
    const at = (line, y) => line.reduce((p, q) => (Math.abs(p.y - y) < Math.abs(q.y - y) ? p : q));

    const A = at(a, -99),
      V = at(v, -97);
    assert(A.z > V.z && A.distanceTo(V) > 3 && A.distanceTo(V) < 12, "mandibular crossing");
    assert(Math.abs(at(v, -44).x) > Math.abs(at(a, -44).x), "buccal routing");
    assert(Math.abs(at(v, -45).x) > 35, "facial vein should clear buccinator");
  }
  console.log("Passed closed compartments, mandible, vessel surfaces and mandibular crossings");
  for (const mode of [2, 3, 4, 5]) {
    const list = parts.filter((p) => p.kind === (mode === 4 ? "jaw" : "bone") && !p.dynamic);
    const { geo } = anatomyMesh(list);
    for (const side of [-1, 1]) {
      const d = divide(geo, mode, side);
      assert(d.edges > 16, "missing cut " + mode + " " + side);
      const view = d.geo.getAttribute("position");
      const rest = view.array.slice();
      assert(d.geo.index.array.every((i) => i < view.count));
      d.pose(1);
      const open = view.array.slice();
      let motion = 0;
      for (let j = 0; j < open.length; j += 3)
        motion = Math.max(
          motion,
          Math.hypot(open[j] - rest[j], open[j + 1] - rest[j + 1], open[j + 2] - rest[j + 2]),
        );
      assert(motion > 0.25 && motion < 7, "unexpected fragment movement " + motion);
      d.pose(0.1);
      d.pose(0);
      assert.deepEqual(view.array, rest);
      d.pose(1);
      assert.deepEqual(view.array, open);
    }
  }
  console.log("Passed reversible geometry for eight fracture examples");
}

export function checkRims(parts, positions) {
  let offset = 0;
  for (const { id, kind, count, bed, name, points } of parts) {
    const eyes = id === 46782 || id === 46783 || id === 46785 || id === 46786;
    if (eyes || kind === "fat" || kind === "deepFat" || id === 46812 || id === 46813) {
      for (let k = 0; k < 3 * count; k += 3) {
        const x = positions[offset + k],
          y = positions[offset + k + 1],
          z = positions[offset + k + 2];
        if (eyes) assert(globeDistance(x, y, z) > 0.14, name + " inside eye");
        if (points[k + 1] > -48 * 128 && points[k + 1] < 68 * 128)
          assert(clearance(bed, x, y, z) > 0.04, name + " inside fixed skull");
      }
    }
    offset += 3 * count;
  }
}

export function checkVessels(parts, active, reference) {
  let offset = 0,
    moving = 0;
  for (const part of parts) {
    if (part.kind === "artery" || part.kind === "vein") {
      for (let j = 0; j < part.count - 2; j += 10) {
        for (let side = 0; side < 5; side++) {
          const k = 3 * (offset + j + side);
          const chord = (a) =>
            Math.hypot(a[k] - a[k + 15], a[k + 1] - a[k + 16], a[k + 2] - a[k + 17]);
          const relative = chord(active) / chord(reference);
          assert(relative > 0.82 && relative < 1.22, part.name + " collapsed or stretched");
          moving = Math.max(
            moving,
            Math.abs(active[k] - reference[k]),
            Math.abs(active[k + 1] - reference[k + 1]),
            Math.abs(active[k + 2] - reference[k + 2]),
          );
        }
      }
    }
    offset += part.count;
  }
  assert(moving > 0.1 && moving < 30, "vessels should follow the animated tissue");
}

export function checkExample(track) {
  let base = fresh();
  assert.equal(nextExample(base, track), undefined);
  for (let n = 0; n < 10 && !base.example; n++) {
    if (nextExample(base, track)) {
      assert.equal(studyState(1, base, track, -80, 0).amount, 0);
      assert.equal(studyState(1, base, track, track.peak + 2, 0).amount, 1);
    }
    base = advance(base, track);
  }
  if (base.example) {
    assert.notEqual(base.example.pattern, 5);
    assert.equal(studyState(1, base, track, -80, 0).amount, 1);
    assert.deepEqual(advance(base, track).example, base.example);
    assert.equal(studyState(0, base, track, 320, 0).amount, 0);
  } else assert.fail("repeat demonstration missing on high-load track");
}

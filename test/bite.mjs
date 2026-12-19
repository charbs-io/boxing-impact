import assert from "node:assert/strict";
import { Box3, Matrix4, Triangle, Vector3 } from "three";
import { occlusion } from "../src/anatomy-data.ts";
import { Tissue } from "../physics/solver.ts";
import { loadGuard, loadParts } from "./parts.mjs";
import { character } from "./character.mjs";

function surface(elements, posed) {
  const faces = [];
  for (const element of elements) {
    const geometry = element.isBufferGeometry;
    const p = posed ?? (geometry ? element.attributes.position.array : element.points);
    const t = geometry ? element.index.array : element.tri;
    const points = Array.from({ length: p.length / 3 }, (_, i) =>
      new Vector3().fromArray(p, 3 * i).multiplyScalar(geometry || posed ? 1 : 1 / 128),
    );
    for (let k = 0; k < t.length; k += 3) {
      const tri = new Triangle(points[t[k]], points[t[k + 1]], points[t[k + 2]]);
      faces.push({ tri, mid: tri.getMidpoint(new Vector3()) });
    }
  }
  function build(items) {
    const box = new Box3();
    for (const { tri } of items) box.expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
    const e = box.getSize(new Vector3());
    const axis = e.x > e.y && e.x > e.z ? "x" : e.y > e.z ? "y" : "z";
    if (items.length === 1) return { box, tri: items[0].tri };
    items.sort((a, b) => a.mid[axis] - b.mid[axis]);
    const k = Math.floor(items.length / 2);
    return { box, l: build(items.slice(0, k)), r: build(items.slice(k)), count: items.length };
  }
  return build(faces);
}

const axis = new Vector3(),
  na = new Vector3(),
  nb = new Vector3(),
  e = new Vector3(),
  v = new Vector3();
function separated(a, b, margin) {
  function gap(n) {
    const x = a.a.dot(n),
      y = a.b.dot(n),
      z = a.c.dot(n);
    const u = b.a.dot(n),
      v = b.b.dot(n),
      w = b.c.dot(n);
    const d = Math.max(
      Math.min(x, y, z) - Math.max(u, v, w),
      Math.min(u, v, w) - Math.max(x, y, z),
    );
    return d > 0 && d * d > margin * margin * n.lengthSq();
  }
  if (gap(a.getNormal(na)) || gap(b.getNormal(nb))) return true;
  const A = [a.a, a.b, a.c],
    B = [b.a, b.b, b.c];
  for (let j = 0; j < 3; j++) {
    e.subVectors(A[(j + 1) % 3], A[j]);
    if (gap(axis.crossVectors(e, na))) return true;
    for (let k = 0; k < 3; k++) {
      v.subVectors(B[(k + 1) % 3], B[k]);
      if (gap(axis.crossVectors(e, v)) || (!j && gap(axis.crossVectors(v, nb)))) return true;
    }
  }
  return false;
}
function clearance(moving, fixed, matrix, margin) {
  const tri = new Triangle();
  const bounds = new Box3();
  function pair(a, b) {
    bounds.copy(a.box).applyMatrix4(matrix).expandByScalar(margin);
    if (!bounds.intersectsBox(b.box)) return true;
    if (a.tri && b.tri) {
      tri.copy(a.tri);
      for (const p of [tri.a, tri.b, tri.c]) p.applyMatrix4(matrix);
      return separated(tri, b.tri, margin);
    }
    if (b.tri || a.count > b.count) return pair(a.l, b) && pair(a.r, b);
    return pair(a, b.l) && pair(a, b.r);
  }
  return pair(moving, fixed);
}

function sweep(moving, fixed, label) {
  const boxes = [];
  function corners(a) {
    if (a.tri || a.count <= 8000) {
      const { min, max } = a.box;
      for (let i = 0; i < 8; i++)
        boxes.push(
          new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z),
        );
    } else {
      corners(a.l);
      corners(a.r);
    }
  }
  corners(moving);
  const certificates = [];
  return (matrix, reason) => {
    for (const { pose, epsilon } of certificates) {
      const a = matrix.elements,
        b = pose.elements;
      let k = 0;
      for (const { x, y, z } of boxes) {
        let d = 0;
        for (let j = 0; j < 3; j++) {
          const p =
            x * (a[j] - b[j]) +
            y * (a[j + 4] - b[j + 4]) +
            z * (a[j + 8] - b[j + 8]) +
            a[j + 12] -
            b[j + 12];
          d += p * p;
        }
        if (d >= epsilon * epsilon) break;
        k++;
      }
      if (k === boxes.length) return;
    }
    for (const epsilon of [0.72, 0.32, 0.125, 0.044, 0.01, 0]) {
      if (clearance(moving, fixed, matrix, epsilon)) {
        certificates.push({ pose: matrix, epsilon });
        return;
      }
    }
    assert.fail(label + " intersection at " + reason);
  };
}

export function jawAttachments(parts, tissues) {
  const jaw = surface(parts.filter((p) => p.kind === "jaw"));
  const fitted = new Set([
    45739, 45740, 46304, 46305, 46321, 46322, 46326, 46327, 46835, 46836, 49001, 49002, 49004,
    49005, 49007, 49008, 49012, 49013,
  ]);
  const offsets = [];
  let cursor = 0;
  for (const part of tissues) {
    if (fitted.has(part.id)) offsets.push([part, cursor]);
    cursor += 3 * part.count;
  }
  assert.equal(offsets.length, fitted.size);
  return (xyz, matrix, reason) => {
    const inverse = matrix.clone().invert();
    for (const [part, start] of offsets) {
      const active = surface([part], xyz.subarray(start, start + 3 * part.count));
      assert(clearance(active, jaw, inverse, 0), part.name + " crosses the mandible at " + reason);
    }
  };
}

export function biteChecks(parts, guard) {
  const mount = surface([guard]);
  const upper = surface(parts.filter((p) => p.kind === "upper"));
  const lower = surface(parts.filter((p) => p.kind === "lower"));
  const jaw = surface(parts.filter((p) => p.kind === "jaw"));
  const fossae = surface(parts.filter((p) => [52738, 52739].includes(p.id)));
  const maxilla = surface(parts.filter((p) => [53649, 53650].includes(p.id)));
  assert(clearance(mount, upper, new Matrix4(), 0), "guard enters an upper crown");
  assert(clearance(mount, maxilla, new Matrix4(), 0), "guard enters the bony maxilla");
  const joint = sweep(jaw, fossae, "jaw and temporal bone");
  const bare = sweep(lower, upper, "opposed teeth");
  const protectedBite = sweep(lower, mount, "guard and lower teeth");
  return (pose, guarded, reason) => {
    const m = occlusion(pose, guarded);
    joint(m, reason);
    if (guarded) protectedBite(m, reason);
    else bare(m, reason);
  };
}

if (process.argv.includes("--sweep")) {
  const { vol } = character();
  const check = biteChecks(loadParts(), loadGuard());
  let passes = 0;
  for (const guard of [true, false]) {
    for (const side of [1, -1])
      for (let type = 0; type < 5; type++)
        for (let shot = 0; shot < 5; shot++)
          for (const force of [100, 57]) {
            const solve = new Tissue(
              vol,
              shot,
              side,
              type,
              force,
              guard,
              true,
              force === 100 ? 0 : 1043,
            );
            for (let t = 0; t <= 195; t++) {
              check(solve.at(t), guard, [side, type, shot, force, t].join("/"));
              passes++;
            }
          }
    console.log("Checked", passes, "cumulative jaw poses");
  }
}

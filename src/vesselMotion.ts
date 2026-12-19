import { Quaternion, Vector3 } from "three";
import type { Piece } from "./anatomy-data.ts";

const sides = 10;
function section(index: number, rest: Float32Array) {
  const centre = new Vector3();
  for (let j = 0; j < sides; j++) {
    const k = index + 3 * j;
    centre.x += rest[k];
    centre.y += rest[k + 1];
    centre.z += rest[k + 2];
  }
  centre.multiplyScalar(1 / sides);
  return {
    index,
    centre,
    p: centre.clone(),
    delta: new Vector3(),
    smooth: new Vector3(),
    restAxis: new Vector3(),
    length: 0,
  };
}
type Ring = ReturnType<typeof section>;
type Path = { rings: Ring[]; caps: number; kind: string };

export function vesselMotion(parts: Piece[], rest: Float32Array) {
  const paths: Path[] = [];
  let start = 0;
  for (const part of parts) {
    if (part.kind === "artery" || part.kind === "vein") {
      const n = (part.count - 2) / sides;
      if (n < 3 || !Number.isInteger(n)) throw new Error("Invalid vascular cross sections");
      const rings = Array.from({ length: n }, (_, i) => section(start + i * sides * 3, rest));
      for (const [i, r] of rings.entries()) {
        r.restAxis
          .subVectors(rings[Math.min(n - 1, i + 1)].centre, rings[Math.max(0, i - 1)].centre)
          .normalize();
        if (i > 0) r.length = r.centre.distanceTo(rings[i - 1].centre);
      }
      paths.push({ rings, kind: part.kind, caps: start + n * sides * 3 });
    }
    start += part.count * 3;
  }
  if (!paths.length) return;

  const joins: { ring: Ring; root: Ring; offset: Vector3 }[] = [];
  const shift = new Vector3(),
    tangent = new Vector3(),
    q = new Quaternion();
  for (const path of paths) {
    for (const ring of [path.rings[0], path.rings.at(-1)!]) {
      let root: Ring | undefined;
      let best = 1.11;
      for (const other of paths)
        if (other !== path && other.kind === path.kind) {
          for (const r of other.rings) {
            const distance = ring.centre.distanceToSquared(r.centre);
            if (distance < best) {
              best = distance;
              root = r;
            }
          }
        }
      if (root) joins.push({ ring, root, offset: ring.centre.clone().sub(root.centre) });
    }
  }
  return (coordinates: Float32Array) => {
    for (const { rings } of paths) {
      const last = rings.length - 1;
      for (const r of rings) {
        let x = 0,
          y = 0,
          z = 0;
        for (let k = r.index; k < r.index + 3 * sides; k += 3) {
          x += coordinates[k] - rest[k];
          y += coordinates[k + 1] - rest[k + 1];
          z += coordinates[k + 2] - rest[k + 2];
        }
        r.delta.set(x / sides, y / sides, z / sides);
      }
      for (let i = 0; i <= last; i++) {
        const r = rings[i];
        r.smooth.copy(r.delta).multiplyScalar(0.4);
        for (const dir of [-1, 1]) {
          r.smooth.addScaledVector(rings[Math.max(0, Math.min(last, i + dir))].delta, 0.225);
          r.smooth.addScaledVector(rings[Math.max(0, Math.min(last, i + 2 * dir))].delta, 0.075);
        }
        r.p.copy(r.centre).add(r.smooth);
      }
    }

    for (let pass = 0; pass < 5; pass++) {
      for (const { rings } of paths) {
        for (let i = 1; i < rings.length; i++) {
          const r = rings[i],
            previous = rings[i - 1];
          shift.subVectors(r.p, previous.p);
          const length = Math.max(0.001, shift.length());
          const goal = Math.min(1.18 * r.length, Math.max(0.78 * r.length, length));
          if (length === goal) continue;
          shift.multiplyScalar((0.46 * (length - goal)) / length);
          r.p.sub(shift);
          previous.p.add(shift);
        }
      }
      for (const { ring, root, offset } of joins) {
        shift.subVectors(ring.p, root.p).sub(offset).multiplyScalar(0.45);
        ring.p.sub(shift);
        root.p.add(shift);
      }
    }
    for (const { rings, caps } of paths) {
      const last = rings.length - 1;
      for (let i = 0; i <= last; i++) {
        const r = rings[i];
        const before = rings[Math.max(0, i - 1)],
          after = rings[Math.min(last, i + 1)];
        tangent.subVectors(after.p, before.p);
        const scale = Math.min(
          1.08,
          Math.max(
            0.9,
            Math.sqrt(before.centre.distanceTo(after.centre) / Math.max(0.01, tangent.length())),
          ),
        );
        q.setFromUnitVectors(r.restAxis, tangent.normalize());
        for (let k = r.index; k < r.index + 3 * sides; k += 3) {
          shift
            .fromArray(rest, k)
            .sub(r.centre)
            .multiplyScalar(scale)
            .applyQuaternion(q)
            .add(r.p)
            .toArray(coordinates, k);
        }
      }
      rings[0].p.toArray(coordinates, caps);
      rings[last].p.toArray(coordinates, caps + 3);
    }
  };
}

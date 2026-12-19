import * as T from "three";
import { divide } from "./fracture.ts";
import { unpack, type Face } from "../physics/model.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Materials } from "./material.ts";
import { mouthRim } from "./mouth.ts";
import {
  readAnatomy,
  anatomyMesh,
  cageMotion,
  mouthguard,
  occlusion,
  type Piece,
} from "./anatomy-data.ts";
import guardURL from "./assets/guard.bin.gz?url&inline";
import anatomyURL from "./assets/anatomy.bin.gz?url&inline";

export const layers = ["Skin", "Tissue", "Muscles", "Skull", "Vessels", "Deep fat"];
export const softLayers = new Set([
  "muscle",
  "cartilage",
  "fascia",
  "fat",
  "deepFat",
  "vein",
  "artery",
]);
export const loadAnatomy = () =>
  Promise.all([unpack(anatomyURL).then(readAnatomy), unpack(guardURL).then(mouthguard)]);
export function skinRetained(cut: T.Vector2, x: number, y: number, z: number) {
  return !cut.x || (cut.y !== 0 && (x * cut.y < 0 || y + 0.15 * (z + 31) < -128));
}
export type Landmark = {
  name: string;
  kind: string;
  id: number;
  sourceId: number;
  number: number;
  motion: number;
  shift: T.Vector3;
};

export function anatomy(
  [parts, guardMesh]: Awaited<ReturnType<typeof loadAnatomy>>,
  lights: Materials,
  face: Face,
) {
  const root = new T.Group(),
    jaw = new T.Group();
  const cut = lights.shared.cutaway.value;
  const selection = lights.shared.selectedPart;
  const delta = cageMotion(face);
  const lips = mouthRim(face);
  const relative = new T.Matrix4(),
    identity = new T.Matrix4();
  const meshes: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = [];
  const bindings: { mesh: T.Mesh; drive: ReturnType<typeof anatomyMesh>["drive"] }[] = [];
  root.add(jaw);
  function add(
    geo: T.BufferGeometry,
    kind: string,
    structure: number,
    tint: number,
    lower = false,
  ) {
    const mat = lights.make("ANATOMY", tint);
    mat.uniforms.structure = { value: structure };
    mat.uniforms.toReference = { value: lower ? relative : identity };
    if (structure === 1 || structure === 6) {
      mat.defines.DENTAL = 1;
      mat.uniforms.archToHead = { value: lower ? jaw.matrix : identity };
      mat.uniforms.mouthRim = { value: lips.data };
    }
    geo.setAttribute("referencePoint", geo.getAttribute("anatomicalRest"));
    const mesh = new T.Mesh(geo, mat);
    mesh.name = kind;
    (lower ? jaw : root).add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const materialIndex = {
    bone: 0,
    spine: 0,
    jaw: 0,
    upper: 1,
    lower: 1,
    muscle: 2,
    cartilage: 3,
    fascia: 4,
    fat: 5,
    deepFat: 7,
    vein: 8,
    artery: 9,
  };
  for (const key of Object.keys(materialIndex) as Piece["kind"][]) {
    const list = parts.filter((s) => s.kind === key && s.id !== 52749);
    const { geo, drive } = anatomyMesh(list);
    const index = materialIndex[key];
    const mesh = add(
      geo,
      key,
      index,
      [
        0xd1ccc3, 0xece9dc, 0x988b84, 0xbfb9af, 0xcfcac3, 0xa79986, 0xb7b8bc, 0xad8250, 0x445e94,
        0xad392f,
      ][index],
      key === "jaw" || key === "lower",
    );
    if (key === "jaw" || key === "bone") {
      mesh.material.defines.CORTEX = 1;
      mesh.material.uniforms.opening = { value: 0 };
      geo.setAttribute(
        "fault",
        new T.BufferAttribute(new Float32Array(geo.getAttribute("position").count * 2), 2),
      );
    }
    if (list.some((s) => s.dynamic)) bindings.push({ mesh, drive });
  }

  const hyoid = anatomyMesh(parts.filter((s) => s.id === 52749));
  bindings.push({ mesh: add(hyoid.geo, "hyoid", 0, 0xd1ccc3), drive: hyoid.drive });
  const bones = meshes.filter((m) => m.name === "jaw" || m.name === "bone");
  let split: ReturnType<typeof divide> | undefined;
  let target: (typeof bones)[number] | undefined;
  let original: T.BufferGeometry | undefined;
  let model = 0;
  function illustrate(pattern: number, side: number, amount: number) {
    if (pattern * side !== model) {
      if (target && original) {
        if (picked?.mesh === target) reset();
        target.geometry = original;
        target.material.uniforms.opening.value = 0;
        split?.geo.dispose();
        split = undefined;
      }
      model = pattern * side;
      target = pattern ? bones.find((m) => m.name === (pattern === 4 ? "jaw" : "bone")) : undefined;
      if (target) {
        if (picked?.mesh === target) reset();
        original = target.geometry;
        split = divide(original, pattern, side);
        target.geometry = split.geo;
      }
    }
    if (split && target) {
      split.pose(amount);
      target.material.uniforms.opening.value = amount;
    }
  }

  const sectioned = new Set(["spine", ...softLayers]);
  const sectionMeshes = meshes
    .filter((m) => sectioned.has(m.name))
    .map((mesh) => ({ mesh, material: mesh.material }));
  const clippedDepth = new T.ShaderMaterial({
    colorWrite: false,
    uniforms: { cutaway: lights.shared.cutaway },
    vertexShader: `
      varying vec3 local;
      void main() {
        local = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 local;
      uniform vec2 cutaway;
      void main() {
        if (cutaway.y == 0.) {
          gl_FragColor = vec4(1.);
          return;
        }
        if (local.x * cutaway.y < 0. || local.y + .15 * (local.z + 31.) < -128.) discard;
        gl_FragColor = vec4(1.);
      }
    `,
  });
  clippedDepth.allowOverride = false;
  function shadow(enabled: boolean) {
    for (const { mesh, material } of sectionMeshes)
      mesh.material = enabled ? clippedDepth : material;
  }
  const guard = add(guardMesh, "guard", 6, 0xb7b8bc);
  let solo = false;
  let vascular = 0;
  let context = false;
  function displayed(name: string) {
    if (name === "fat") return cut.x === 1;
    if (name === "deepFat") return cut.x === 1 || cut.x === 5;
    if (name === "vein" || name === "artery")
      return cut.x === 4 && (vascular === 0 || vascular === (name === "vein" ? 1 : 2));
    if (softLayers.has(name)) return (cut.x > 0 && cut.x < 3) || (cut.x === 4 && context);
    return cut.x > 0;
  }

  function range(geo: T.BufferGeometry, number: number) {
    const indices = geo.getIndex()!;
    const parts = geo.getAttribute("regionInfo");
    let first = 0;
    while (first < indices.count && parts.getY(indices.getX(first)) !== number) first += 3;
    let end = first;
    while (end < indices.count && parts.getY(indices.getX(end)) === number) end += 3;
    return { first, end, indices };
  }
  function visibility() {
    const boneOnly = solo && cut.x === 3;
    for (const m of meshes) {
      m.geometry.setDrawRange(0, Infinity);
      if (solo && (boneOnly || softLayers.has(m.name))) {
        m.visible = picked?.mesh === m;
        if (m.visible && picked) {
          const { first, end } = range(m.geometry, picked.item.number);
          m.geometry.setDrawRange(first, end - first);
        }
        continue;
      }
      if (m.name === "lower" || m.name === "upper") m.visible = true;
      else if (m.name === "guard") m.visible = equipped;
      else m.visible = displayed(m.name);
    }
  }
  function isolate(on: boolean) {
    solo = on && !!picked;
    visibility();
  }
  function reset() {
    picked = null;
    selection.value = -1;
    if (solo) isolate(false);
  }
  function show(level: number, half: number) {
    cut.set(level, level ? half : 0);
    reset();
    visibility();
  }

  let picked: { mesh: T.Mesh; tri: number[]; weights: number[]; item: Landmark } | null = null;
  const canFind = (p: Piece) =>
    (cut.x === 3 ? !softLayers.has(p.kind) : softLayers.has(p.kind) && displayed(p.kind)) &&
    (!cut.y || !p.name.toLowerCase().includes(cut.y > 0 ? "right" : "left"));
  function available() {
    return parts.filter(canFind).map(({ number, name, kind }) => ({
      number,
      name: name[0].toUpperCase() + name.slice(1),
      kind: kind === "jaw" ? "bone" : kind,
    }));
  }

  function choosePart(number: number) {
    reset();
    const part = parts[number - 1];
    if (!part || !canFind(part)) return;
    const mesh = meshes.find((m) => m.name === (part.id === 52749 ? "hyoid" : part.kind))!;
    const geo = mesh.geometry;
    const { first, end, indices } = range(geo, number);
    const rest = geo.getAttribute("anatomicalRest");
    const centre = new T.Vector3();
    const v = new T.Vector3();
    for (let i = 0; i < part.count; i++) centre.add(v.fromArray(part.points, 3 * i));
    centre.multiplyScalar(1 / (128 * part.count));
    let best = Infinity,
      chosen = -1;
    for (let j = first; j < end; j += 3) {
      v.fromBufferAttribute(rest, indices.getX(j));
      if (skinRetained(cut, v.x, v.y, v.z)) continue;
      const cost =
        v.distanceToSquared(centre) - (cut.x === 3 ? 20 : 0.83) * v.z - 0.33 * Math.abs(v.x);
      if (cost < best) {
        best = cost;
        chosen = j;
      }
    }
    if (chosen === -1) return;
    const tri = [0, 1, 2].map((k) => indices.getX(chosen + k));
    const item = {
      name: part.name[0].toUpperCase() + part.name.slice(1),
      kind: part.kind,
      id: part.id,
      sourceId: part.sourceId,
      number,
      motion: 0,
      shift: new T.Vector3(),
    };
    picked = { mesh, tri, weights: [1 / 3, 1 / 3, 1 / 3], item };
    selection.value = number;
    isolate(cut.x !== 3);
  }
  function probe(ray: T.Raycaster, skin: T.Mesh, choose: boolean) {
    const skinHit = !skin.visible
      ? undefined
      : ray.intersectObject(skin, false).find((hit) => {
          const p = root.worldToLocal(hit.point.clone());
          return skinRetained(cut, p.x, p.y, p.z);
        });
    if (!cut.x) return skinHit;
    const hit = ray
      .intersectObjects(
        meshes.filter((m) => m.visible),
        false,
      )
      .find((h) => {
        if (!sectioned.has(h.object.name)) return true;
        const p = root.worldToLocal(h.point.clone());
        return !skinRetained(cut, p.x, p.y, p.z);
      });
    if (!hit || !hit.face || (skinHit && skinHit.distance < hit.distance)) {
      if (choose) reset();
      return skinHit;
    }
    if (choose) {
      const mesh = hit.object as T.Mesh;
      const vertex = hit.face.a;
      const num = mesh.geometry.getAttribute("regionInfo").getY(vertex);
      const part = parts[num - 1];
      const name = part?.name ?? "Upper mouthguard";
      const { a, b, c } = hit.face;
      picked = {
        mesh,
        tri: [a, b, c],
        weights: hit.barycoord?.toArray() ?? [1, 0, 0],
        item: {
          name: name[0].toUpperCase() + name.slice(1),
          kind: part?.kind ?? "guard",
          id: part?.id ?? 0,
          sourceId: part?.sourceId ?? 0,
          number: num,
          motion: 0,
          shift: new T.Vector3(),
        },
      };
      if (num !== selection.value && solo) isolate(false);
      selection.value = num;
    }
    return hit;
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    sample = new T.Vector3();
  const closed = new T.Matrix4();
  const atRest = new Map<T.Mesh, { on: T.BufferAttribute; off: T.BufferAttribute }>();
  let equipped = true;
  function register(f: Snapshot, cage: Float32Array, neck: T.Matrix4) {
    const move = delta(cage);
    for (const { mesh, drive } of bindings) {
      function capture(worn: boolean) {
        drive(move, occlusion(f, worn), neck, worn, f.blinkL, f.blinkR);
        return mesh.geometry.getAttribute("position").clone() as T.BufferAttribute;
      }
      const off = capture(false);
      const on = mesh.name === "spine" ? off : capture(true);
      atRest.set(mesh, { on, off });
    }
  }
  function measure() {
    if (!picked) return null;
    const { mesh, tri, weights, item } = picked;
    const geo = mesh.geometry;
    const initial =
      atRest.get(mesh)?.[equipped ? "on" : "off"] ?? geo.getAttribute("anatomicalRest");
    a.set(0, 0, 0);
    b.set(0, 0, 0);
    for (let j = 0; j < 3; j++) {
      a.addScaledVector(
        sample.fromBufferAttribute(geo.getAttribute("position"), tri[j]),
        weights[j],
      );
      b.addScaledVector(sample.fromBufferAttribute(initial, tri[j]), weights[j]);
    }
    if (mesh.parent === jaw) {
      a.applyMatrix4(jaw.matrix);
      b.applyMatrix4(closed);
    }
    item.motion = item.shift.subVectors(a, b).length();
    return item;
  }
  const tip = new T.Vector3(),
    origin = new T.Vector3(),
    toward = new T.Vector3();
  function project(camera: T.Camera) {
    if (!picked || !measure()) return;

    tip.copy(a);
    origin.copy(b);
    const { mesh, tri } = picked;
    sample.fromBufferAttribute(mesh.geometry.getAttribute("normal"), tri[0]);
    if (mesh.parent === jaw) sample.transformDirection(jaw.matrix);
    if (sectioned.has(mesh.name) && skinRetained(cut, a.x, a.y, a.z)) return;
    toward.copy(camera.position).applyMatrix4(root.matrixWorld.clone().invert()).sub(a);
    if (toward.normalize().dot(sample) < -0.12) return;
    tip.applyMatrix4(root.matrixWorld).project(camera);
    origin.applyMatrix4(root.matrixWorld).project(camera);
    if (Math.abs(tip.z) > 1 || Math.abs(tip.x) > 1 || Math.abs(tip.y) > 1) return;
    return { tip, origin };
  }
  function pose(
    frame: Snapshot,
    upperGuard: boolean,
    cage: Float32Array,
    neck: T.Matrix4,
    elastic: Float32Array,
  ) {
    equipped = upperGuard;
    lips.update(cage);
    const opening = occlusion(frame, upperGuard);
    opening.decompose(jaw.position, jaw.quaternion, jaw.scale);
    jaw.updateMatrix();
    closed.copy(occlusion({ ...frame, jaw: 0, jawX: 0, jawYaw: 0 }, upperGuard));
    guard.visible = upperGuard && !(solo && cut.x === 3);
    if (!upperGuard && picked?.mesh === guard) reset();
    relative.copy(closed).invert().multiply(jaw.matrix);
    if (!cut.x) return;
    const move = delta(cage);
    for (const [mesh, reference] of atRest) {
      const attr = equipped ? reference.on : reference.off;
      if (mesh.geometry.getAttribute("referencePoint") !== attr)
        mesh.geometry.setAttribute("referencePoint", attr);
    }
    for (const binding of bindings)
      if (binding.mesh.visible)
        binding.drive(
          move,
          opening,
          neck,
          upperGuard,
          frame.blinkL,
          frame.blinkR,
          frame.disp,
          elastic,
        );
  }
  show(0, 0);
  return {
    root,
    show,
    register,
    pose,
    probe,
    measure,
    reset,
    shadow,
    project,
    isolate,
    available,
    choosePart,
    illustrate,
    get context() {
      return context;
    },
    get retainSkin() {
      return !cut.x || !!cut.y;
    },
    vessels: (mode: number, muscles: boolean) => {
      reset();
      vascular = mode;
      context = muscles;
      visibility();
    },
    get solo() {
      return solo;
    },
  };
}

import * as T from "three";
import { smooth, skullMatrix, start } from "../physics/motion.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { Volume } from "../physics/model.ts";
import type { Materials } from "./material.ts";
import type { Surface } from "./surface.ts";
import type { Curls } from "./curls.ts";
import { BLOOD, SPIT, WATER, evaluate, fade } from "./drops.ts";
import { emitters } from "./spray.ts";
import { streamFilm } from "./runoff.ts";
import { moisture } from "./moisture.ts";
import type { Track } from "./track.ts";
import vertexShader from "./liquid.vert.glsl?raw";
import fragmentShader from "./liquid.frag.glsl?raw";

const vec = () => new T.Vector3();
const { min, max, sin, cos } = Math;
const capacity = 5120;

function beadMesh(lights: Materials) {
  const geometry = new T.SphereGeometry(1, 14, 10);
  const fluid = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    T.DynamicDrawUsage,
  );
  geometry.setAttribute("fluid", fluid);

  const sceneColor = { value: null as T.FramebufferTexture | null };
  const refraction = { value: 0 },
    screenHeight = { value: 900 };
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...lights.shared, sceneColor, refraction, screenHeight },
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.renderOrder = -1;
  mesh.onBeforeRender = (renderer, _, camera) => {
    const { width, height } = renderer.domElement;
    screenHeight.value = height;
    const scale = 0.5 * camera.projectionMatrix.elements[5] * height;
    const mm = scale / Math.max(1, camera.position.length());

    refraction.value = smooth(2.7, 3.82, mm);
    if (!mesh.count || !refraction.value) return;
    let screen = sceneColor.value;
    if (!screen || screen.image.width !== width || screen.image.height !== height) {
      screen?.dispose();
      screen = sceneColor.value = new T.FramebufferTexture(width, height);
      screen.minFilter = screen.magFilter = T.LinearFilter;
    }
    renderer.copyFramebufferToTexture(screen);
  };
  mesh.frustumCulled = false;
  mesh.count = 0;
  const m = new T.Matrix4(),
    x = vec(),
    y = vec(),
    z = vec();
  function put(
    p: T.Vector3,
    r: number,
    axis: T.Vector3,
    stretch: number,
    sink: number,
    type: number,
    alpha: number,
    shape = 0,
  ) {
    if (r <= 0.025 || alpha <= 0.01 || mesh.count >= capacity) return;
    z.copy(axis);
    if (z.lengthSq() < 0.000001) z.set(0, 0, 1);
    else z.normalize();
    if (Math.abs(z.y) > 0.98) x.set(1, 0, 0);
    else x.set(z.z, 0, -z.x).normalize();
    y.crossVectors(z, x).normalize();
    const width = sink ? 1 : 1 / Math.sqrt(stretch);
    m.makeBasis(
      x.multiplyScalar(r * width),
      y.multiplyScalar(r * width * (1 + (0.076 + 0.19 * smooth(0.29, 0.86, r)) * sink)),
      z.multiplyScalar(r * stretch),
    );
    m.setPosition(p);
    mesh.setMatrixAt(mesh.count, m);
    fluid.setXYZW(mesh.count++, type, sink, alpha, shape);
  }
  function endFrame() {
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
    fluid.clearUpdateRanges();
    fluid.addUpdateRange(0, mesh.count * 4);
    mesh.instanceMatrix.needsUpdate = fluid.needsUpdate = true;
  }
  return { mesh, put, endFrame };
}

function saliva(surface: Surface, lights: Materials) {
  const strands = [-18.1, -11.6, -5.32, 7.85, 13.4, 17.9]
    .map((x, i) => ({
      upper: surface.front(x, -71.47)!,
      lower: surface.front(x - 0.9 + sin(i * 2.13) * 1.59, -74.86)!,
      top: vec(),
      bottom: vec(),
      side: Math.sign(x),
      slot: i < 3 ? i : 5 - i,
      cut: 0.41 + 0.143 * sin(i * 2.7),
      limit: 9.47 + 2.78 * cos(i * 4.3),
    }))
    .filter((s) => s.upper && s.lower);
  const segments = 11,
    sides = 6,
    half = segments + 1,
    capacity = strands.length * 2 * half * sides;
  const geometry = new T.BufferGeometry();
  function attr(name: string) {
    const a = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  }
  const points = attr("position"),
    normals = attr("normal"),
    opacity = attr("fluid");
  const faces: number[] = [];
  for (let i = 0; i < strands.length * 2; i++)
    for (let j = 0; j < segments; j++)
      for (let k = 0; k < sides; k++) {
        const base = (half * i + j) * sides;
        const a = base + k,
          b = base + ((k + 1) % sides);
        faces.push(a, b, a + sides, b, b + sides, a + sides);
      }
  geometry.setIndex(faces);
  const mat = new T.ShaderMaterial({
    uniforms: lights.shared,
    vertexShader,
    fragmentShader,
    defines: { FILAMENT: 1 },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.95;
  const axis = vec(),
    right = vec(),
    normal = vec(),
    radial = vec(),
    curve = vec(),
    p = vec(),
    delta = vec();
  function draw(t: number, f: Snapshot, track: Track, put: ReturnType<typeof beadMesh>["put"]) {
    if (t < track.peak || t > track.release + 73) return;
    const dose = track.patch.dose;
    const power = smooth(0.046, 0.26, dose[0] + dose[1] + 0.38 * (dose[8] + dose[9]));
    const opening = t - track.peak;
    const choice = 1 + ((track.strike.shot + track.strike.type) % 2);
    let used = 0;
    for (const s of strands) {
      const near = s.side === f.side;
      if (near ? s.slot !== choice : s.slot !== 0) continue;
      surface.sample(s.upper, s.top);
      surface.sample(s.lower, s.bottom);
      delta.subVectors(s.bottom, s.top);
      const gap = delta.length();
      const opacityAt =
        power * smooth(4.3, 6.8, gap) * smooth(3, 14, opening) * (1 - smooth(56, 85, opening));
      if (opacityAt < 0.035) continue;
      const tear = near ? 28 : 39;
      const split = max(smooth(tear, tear + 12, opening), smooth(s.limit + 1, s.limit + 6, gap));
      if (split >= 0.999) continue;
      const sag = 0.27 + 0.0146 * opening;
      curve.set(-f.side * (0.47 + 0.027 * opening) * (near ? 1 : 0.42), -sag, 0.52 + 0.49 * power);
      for (let part = 0; part < 2; part++) {
        const start = part,
          finish = start + (s.cut - start) * (1 - split);
        for (let i = 0; i <= segments; i++) {
          const h = i / segments;
          const q = start + (finish - start) * h,
            u = 4 * q * (1 - q);
          p.lerpVectors(s.top, s.bottom, q).addScaledVector(curve, u);
          axis
            .copy(delta)
            .addScaledVector(curve, 4 - 8 * q)
            .normalize();
          right.set(-axis.y, axis.x, 0).normalize();
          normal.crossVectors(axis, right);
          const root = (1 - h) ** 3;
          const radius =
            (0.074 + 0.15 * root + 0.013 * part) * min(1, 8.8 / gap) * (1 - 0.82 * h * h * split);
          const alpha = opacityAt * (near ? 0.57 : 0.43) * min(1, (1 - split) * 3.8);
          for (let k = 0; k < sides; k++) {
            const angle = (2 * Math.PI * k) / sides;
            radial.copy(normal).multiplyScalar(cos(angle)).addScaledVector(right, sin(angle));
            const id = (used * half + i) * sides + k;
            points.setXYZ(
              id,
              p.x + radial.x * radius,
              p.y + radial.y * radius,
              p.z + radial.z * radius,
            );
            normals.setXYZ(id, radial.x, radial.y, radial.z);
            opacity.setXYZ(id, SPIT, 0.12, alpha);
          }
        }
        if (split > 0.003)
          put(p, 0.174, axis, 1.31, 0, SPIT, opacityAt * 0.7 * sin(Math.PI * split));
        used++;
      }
    }
    geometry.setDrawRange(0, used * segments * sides * 6);
    if (used) points.needsUpdate = normals.needsUpdate = opacity.needsUpdate = true;
  }
  return { draw, mesh };
}
export function liquids(surface: Surface, vol: Volume, hair: Curls, lights: Materials) {
  const threads = saliva(surface, lights);
  const { mesh, put, endFrame } = beadMesh(lights);
  mesh.add(threads.mesh);
  const spray = emitters(surface, vol, hair.locks);
  const film = moisture(spray, hair.locks.length);
  const trail = streamFilm();
  lights.shared.filmTrails.value = trail.map;
  const tip = vec(),
    strand = vec(),
    pin = vec(),
    slope = vec();
  const map = new T.DataTexture(film.coat, film.width, film.height, T.RedFormat);
  map.magFilter = map.minFilter = T.LinearFilter;
  lights.shared.moistureMap.value = map;
  const { prepare, carry, level, radius, root, drops, seedsOnSkin, state, flows, runoff } = spray;
  const p = vec(),
    n = vec(),
    v = vec(),
    g = vec();

  function rivulets() {
    const marks = lights.shared.marks.value;
    for (let i = 0; i < 8; i++) {
      const region = i >> 1,
        blood = marks[i].z,
        run = marks[i].w;
      if (blood < 0.16 || run < 0.038) continue;
      const side = i % 2 ? 1 : -1;
      const d = run * [33, 38, 56, 58][region];
      const offset = lights.shared.woundShift.value[i];
      const y = [-79, -29, -46, 7.8][region] + offset.y - d;
      const bend = [
        12.1 + side * 1.93 + 0.107 * d,
        48.41 + 0.147 * d,
        10.7 + 0.82 * side + 0.209 * d + 1.4 * sin(0.135 * d),
        41.8 - side * 1.4 + 1.85 + 6.97 * smooth(-1, 13, d) + 0.082 * d,
      ][region];
      const angle = 3.1 * side + 0.51 + [0, 0, 0.73, 0.25][region];
      const x =
        bend +
        offset.x +
        (0.62 * sin(0.31 * d + angle) + 0.39 * sin(0.58 * d + 1.71 * angle)) * smooth(-0.6, 5, d);
      const anchor = surface.front(x * side, y);
      if (!anchor) continue;
      surface.sample(anchor, p);
      surface.normal(anchor, n);
      const r = (0.5 + 0.95 * blood) * smooth(0, 0.16, run);
      put(p.addScaledVector(n, 0.16 * r), r, n, 0.78, 1, BLOOD, blood);
    }
  }
  function draw(ms: number, f: Snapshot) {
    mesh.count = 0;

    threads.mesh.geometry.setDrawRange(0, 0);
    const { active, showWater, showBlood } = state;
    if (!mesh.visible || !active) return;
    film.update(ms, showWater);
    trail.clear();
    map.needsUpdate = true;
    hair.moisture(film.ends);
    const inverse = skullMatrix(f).invert();
    const rotation = new T.Quaternion().setFromRotationMatrix(inverse);
    g.fromArray(f.center);
    if (showWater) {
      for (const s of flows) {
        const run = s.flow!,
          d = run.along(min(ms, s.free));
        const wet = level(s, ms);
        const reached = run.extent(min(ms, s.free));
        trail.line(run, reached, Math.min(1, 0.16 + wet));
        for (const a of run.small) {
          const merged = run.merge(a.at, reached);
          if (merged >= 1) continue;
          run.locate(a.at + (d - a.at) * merged, p, n);
          put(
            p,
            a.r * Math.cbrt(1 - merged),
            n,
            0.57,
            1,
            WATER,
            0.78 * (1 - 0.7 * merged),
            sin(a.at * 2.17),
          );
        }
      }
      for (const s of seedsOnSkin) {
        if (s.fluid !== WATER) continue;
        const r = radius(s, ms);
        if (r < 0.06) continue;
        root(s, ms, p, n);
        if (s.lock >= 0) n.copy(hair.locks[s.lock].normal);
        const squeeze =
          ms <= s.free && Number.isFinite(s.free) ? smooth(s.free - 3.4, s.free, ms) : 0;
        const visible = smooth(59, 68, p.distanceTo(g)) * (1 - 0.31 * squeeze);
        if (s.lock >= 0) {
          const fraction = level(s, ms);
          const lock = s.lock;
          const time = ms - s.free;
          const wick = 1 - smooth(0.7, 1, fraction) * (1 - squeeze);
          hair.point(lock, 10.68 + 0.83 * fraction, pin);
          hair.point(lock, 12, tip);
          slope.subVectors(tip, pin).normalize();
          n.y -= 0.68;
          n.addScaledVector(slope, 0.61);
          if (squeeze > 0 && s.outgoing) n.lerp(s.outgoing, squeeze);
          n.normalize();
          if (time > 0) p.lerp(pin, wick * 0.8);
          p.addScaledVector(n, r * (0.41 + 0.22 * squeeze));
          put(p, r * 0.914, n, 1.09 + 0.67 * squeeze, 0.29, WATER, visible);
          if (r > 0.23 && visible > 0.01) {
            strand.lerpVectors(p, pin, 0.51);
            slope.subVectors(p, pin);
            const span = slope.length() * 0.52;
            const neck = r * (0.51 - 0.26 * squeeze);
            if (span > 0.03) put(strand, neck, slope, span / neck, 0.15, WATER, visible * 0.74);
            const gather = 8.1 + 0.84 * sin(s.index * 6.34) + 1.21 * fraction;
            hair.point(lock, gather, strand);
            hair.point(lock, gather - 0.65, pin);
            slope.subVectors(strand, pin);
            put(strand, 0.51 * r, slope, 1.62, 0.17, WATER, 0.81 * visible);
          }
        } else {
          const height = 0.49 + 0.145 * sin(s.index * 15.09) + 0.099 * smooth(0.27, 0.72, r);

          const drift = s.flow
            ? Math.abs(s.flow.along(min(s.free, ms)) - s.flow.along(min(s.free, ms - 9)))
            : 0;
          const shape = s.flow
            ? 1.25 + 0.45 * sin(s.index * 6.17) + 0.96 * smooth(0.012, 0.26, drift)
            : 0.92 * sin(s.index * 39.71);
          put(p, r, n, height + 0.35 * squeeze, 1, WATER, visible, shape);
        }
      }
      threads.draw(ms, f, active, put);
    }
    if (showBlood) rivulets();
    for (const d of drops) {
      if (ms < d.start || ms >= d.end) continue;
      evaluate(d, ms, p, v);
      p.applyMatrix4(inverse);
      v.applyQuaternion(rotation);
      const speed = v.length();

      const age = ms - d.start;
      const relaxation = Math.exp(-age / (4.2 + 11.2 * d.radius));
      const wobble = Math.cos(age / (0.13 + 1.21 * d.radius ** 1.5));
      const stretch =
        1 +
        min(
          d.liquid === SPIT ? 2.1 : 1.14,
          (speed * (d.liquid === SPIT ? 0.68 : 0.39)) / (d.radius + 0.39),
        ) *
          (0.21 + (0.47 + 0.57 * wobble) * relaxation);
      put(p, d.radius, v, stretch, 0, d.liquid, fade(d, ms), -speed);
    }
    endFrame();
  }
  function airborne(at: number) {
    const delta = at - start;
    return drops
      .filter((d) => d.start <= at && d.end > at)
      .map((d) => ({ ...d, start: d.start - delta, end: d.end - delta }));
  }
  return { mesh, prepare, draw, carry, airborne, runoff, settle: spray.settle };
}

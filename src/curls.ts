import * as T from "three";
import { type Lock, steps, weave } from "./guides.ts";
import type { Materials } from "./material.ts";
import type { Surface } from "./surface.ts";
import type { Track } from "./track.ts";
import { bindings, sampleLocks } from "./fibres.ts";
import vertexShader from "./curl.vert.glsl?raw";
import fragmentShader from "./curl.frag.glsl?raw";

export function curls(surface: Surface, locks: Lock[], lights: Materials) {
  const rig = bindings(surface, locks);
  const { buffer, feature, spread, coat, frame, transport } = weave(locks);
  const geometry = new T.InstancedBufferGeometry();
  const verts: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    verts.push(-1, i, 0, 1, i, 0);
    const j = i * 2;
    if (i) idx.push(j - 2, j - 1, j, j - 1, j + 1, j);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geometry.setIndex(idx);
  const carried = new T.DataTexture(
    frame,
    steps + 1,
    locks.length,
    T.RGBAFormat,
    T.UnsignedByteType,
  );
  function frames() {
    transport();
    carried.needsUpdate = true;
  }

  function moisture(ends: Uint8Array) {
    let dirty = false;
    for (let row = 0; row < ends.length; row++) {
      const first = 4 * row * (steps + 1) + 3;
      if (frame[first] === ends[row]) continue;
      dirty = true;
      for (let k = 0; k <= steps; k++) frame[first + 4 * k] = ends[row];
    }
    if (dirty) carried.needsUpdate = true;
  }
  frames();
  const curves = new T.DataTexture(buffer, steps + 1, locks.length, T.RGBAFormat, T.FloatType);
  curves.needsUpdate = true;
  geometry.setAttribute("feature", new T.InstancedBufferAttribute(Float32Array.from(feature), 4));
  geometry.setAttribute("spread", new T.InstancedBufferAttribute(Float32Array.from(spread), 4));
  geometry.setAttribute("coat", new T.InstancedBufferAttribute(Float32Array.from(coat), 4));
  geometry.instanceCount = feature.length / 4;

  const proxy = new T.InstancedBufferGeometry();
  proxy.setIndex(geometry.index);
  proxy.setAttribute("position", geometry.getAttribute("position"));
  const extent = new Float32Array(locks.length * 2);
  for (let i = 0; i < locks.length; i++) {
    extent[2 * i] = i;
    extent[2 * i + 1] = locks[i].wisp ? 0.65 : 1.31;
  }
  proxy.setAttribute("lockInfo", new T.InstancedBufferAttribute(extent, 2));
  proxy.instanceCount = locks.length;

  const fine = geometry.clone();
  const segments = steps * 2;
  const points = [],
    index = [];
  for (let i = 0; i <= segments; i++) {
    points.push(-1, i * 0.5, 0, 1, i * 0.5, 0);
    const j = 2 * i;
    if (i) index.push(j - 2, j - 1, j, j - 1, j + 1, j);
  }
  fine.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  fine.setIndex(index);
  for (const key of ["feature", "spread", "coat"])
    fine.setAttribute(key, geometry.getAttribute(key));
  const shadowMat = new T.ShaderMaterial({
    uniforms: { curves: { value: curves }, cutaway: lights.shared.cutaway },
    defines: { STEPS: steps },
    colorWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec2 lockInfo;
      uniform vec2 cutaway;
      uniform highp sampler2D curves;
      void main() {
        int row = int(lockInfo.x), i = int(position.y);
        if (cutaway.x > .5 && cutaway.y * texelFetch(curves, ivec2(0, row), 0).x >= 0.) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        vec3 p = texelFetch(curves, ivec2(i, row), 0).xyz;
        vec3 a = texelFetch(curves, ivec2(max(0, i - 1), row), 0).xyz;
        vec3 b = texelFetch(curves, ivec2(min(STEPS, i + 1), row), 0).xyz;
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        vec2 d = (normalMatrix * (b - a)).xy;
        float taper = 1. - .96 * pow(position.y / float(STEPS), 2.);
        eye.xy += vec2(-d.y, d.x) * inversesqrt(max(.00001, dot(d, d))) * lockInfo.y * taper * position.x;
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: "void main(){gl_FragColor=vec4(1.);}",
  });
  shadowMat.allowOverride = false;
  const shadow = new T.Mesh(proxy, shadowMat);
  shadow.frustumCulled = false;
  shadow.visible = false;
  const rest = buffer.slice();
  const mat = new T.ShaderMaterial({
    uniforms: { ...lights.shared, curves: { value: curves }, carried: { value: carried } },
    defines: { STEPS: steps },
    side: T.DoubleSide,
    vertexShader,
    fragmentShader,
  });
  const mesh = new T.Mesh(geometry, mat);
  mesh.frustumCulled = false;
  let atRest = true;
  function pose(track: Track, t: number) {
    if (atRest && t <= 0 && !track.overlap) return;
    sampleLocks(track.hair, t, rest, buffer);
    frames();
    curves.needsUpdate = true;
    atRest = t <= 0 && !track.overlap;
  }

  function point(lock: number, along: number, out: T.Vector3) {
    const at = Math.max(0, Math.min(steps, along)),
      i = Math.min(steps - 1, Math.floor(at));
    const base = (lock * (steps + 1) + i) * 4,
      t = at - i;
    return out.set(
      buffer[base] + t * (buffer[base + 4] - buffer[base]),
      buffer[base + 1] + t * (buffer[base + 5] - buffer[base + 1]),
      buffer[base + 2] + t * (buffer[base + 6] - buffer[base + 2]),
    );
  }
  const detail = (high: boolean) => {
    mesh.geometry = high ? fine : geometry;
  };
  return { mesh, shadow, pose, locks, rig, moisture, point, detail };
}
export type Curls = ReturnType<typeof curls>;

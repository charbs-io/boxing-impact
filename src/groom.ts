import * as T from "three";
import { curls } from "./curls.ts";
import type { Lock } from "./guides.ts";
import { follicles, type Hair } from "./growth.ts";
import { Surface } from "./surface.ts";
import vertexShader from "./strand.vert.glsl?raw";
import fragmentShader from "./strand.frag.glsl?raw";
import type { Materials } from "./material.ts";

export function groom(geo: T.BufferGeometry, surface: Surface, lights: Materials, guides: Lock[]) {
  const { fixed, moving } = follicles(geo, surface);
  const point = new T.Vector3(),
    normal = new T.Vector3();
  const group = new T.Group();
  const eyelids = { value: new T.Vector2() },
    height = { value: 900 };
  function mesh(strands: Hair[], segments: number, dynamic: boolean) {
    const n = strands.length,
      g = new T.InstancedBufferGeometry();
    const points: number[] = [],
      indices: number[] = [];
    for (let k = 0; k <= segments; k++) {
      const b = k * 2;
      points.push(-1, k / segments, 0, 1, k / segments, 0);
      if (k) indices.push(b - 2, b - 1, b, b - 1, b + 1, b);
    }
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    g.instanceCount = n;
    function add(name: string, size: number) {
      const data = new T.InstancedBufferAttribute(new Float32Array(n * size), size);
      g.setAttribute(name, data);
      return data;
    }
    const origins = add("root", 3),
      normals = add("outward", 3),
      params = add("params", 4),
      style = add("comb", 4),
      pigment = add("pigment", 1);
    const bind = dynamic ? add("bindNormal", 3) : null;
    const region = dynamic ? add("region", 2) : null;
    if (dynamic) {
      origins.setUsage(T.DynamicDrawUsage);
      normals.setUsage(T.DynamicDrawUsage);
    }
    for (let i = 0; i < n; i++) {
      const h = strands[i];
      if (bind && region) {
        surface.normal(h.anchor, normal).toArray(bind.array, 3 * i);
        surface.sample(h.anchor, point, surface.rest);
        region.setXY(i, 0.5 + point.x / 160, 0.6 + point.y / 200);
      }
      params.setXYZW(i, h.length, h.width, h.slope, h.curve);
      style.setXYZW(i, h.dir.x, h.dir.y, h.dir.z, h.kind);
      pigment.setX(i, h.shade);
    }

    const reduced = new T.InstancedBufferGeometry();
    const sparse: number[] = [];
    for (let i = 0; i < 2 * segments; i += 4) {
      sparse.push(i, i + 1, i + 4, i + 1, i + 5, i + 4);
    }
    reduced.setIndex(sparse);
    for (const [key, attr] of Object.entries(g.attributes)) reduced.setAttribute(key, attr);
    reduced.instanceCount = n;

    function area(count: number, lash: boolean) {
      let sum = 0;
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const taper = lash ? Math.sqrt(1 - t) : 1 - 0.87 * t ** 3;
        sum += taper * (i && i < count ? 1 : 0.5);
      }
      return sum / count;
    }
    const gain = (lash: boolean) => area(segments, lash) / area(segments / 2, lash);
    const coverage = new T.Vector2(gain(false), gain(true));
    const strandScale = { value: new T.Vector2(1, 1) };
    const shader = new T.ShaderMaterial({
      uniforms: { ...lights.shared, eyelids, height, strandScale },
      vertexShader,
      fragmentShader,
      defines: dynamic ? { MOBILE: 1 } : {},
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    });
    const o = new T.Mesh(g, shader);
    o.frustumCulled = false;
    o.renderOrder = dynamic ? -2 : -4;
    group.add(o);
    if (dynamic) {
      const roots = new T.InstancedBufferGeometry();
      for (const [name, attribute] of Object.entries(g.attributes))
        roots.setAttribute(name, attribute);
      roots.setIndex([0, 1, segments * 2, 1, segments * 2 + 1, segments * 2]);
      roots.instanceCount = n;
      const shadow = new T.Mesh(
        roots,
        new T.ShaderMaterial({
          uniforms: shader.uniforms,
          defines: { MOBILE: 1, FOLLICLE: 1 },
          vertexShader,
          fragmentShader,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
          forceSinglePass: true,
        }),
      );
      shadow.frustumCulled = false;
      shadow.renderOrder = -3;
      group.add(shadow);
    }

    const ids = new Uint32Array(n * 3),
      weights = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = strands[i].anchor;
      ids[3 * i] = a.i;
      ids[3 * i + 1] = a.j;
      ids[3 * i + 2] = a.k;
      weights[3 * i] = 1 - a.u - a.v;
      weights[3 * i + 1] = a.u;
      weights[3 * i + 2] = a.v;
    }
    function update() {
      const p = surface.points,
        dir = surface.normals;
      const xyz = origins.array as Float32Array,
        axis = normals.array as Float32Array;
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i],
          b = ids[i + 1],
          c = ids[i + 2];
        const w = weights[i],
          u = weights[i + 1],
          v = weights[i + 2];
        xyz[i] = p[a] * w + p[b] * u + p[c] * v;
        xyz[i + 1] = p[a + 1] * w + p[b + 1] * u + p[c + 1] * v;
        xyz[i + 2] = p[a + 2] * w + p[b + 2] * u + p[c + 2] * v;
        const x = dir[a] * w + dir[b] * u + dir[c] * v;
        const y = dir[a + 1] * w + dir[b + 1] * u + dir[c + 1] * v;
        const z = dir[a + 2] * w + dir[b + 2] * u + dir[c + 2] * v;
        const f = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
        axis[i] = x * f;
        axis[i + 1] = y * f;
        axis[i + 2] = z * f;
      }
      origins.needsUpdate = normals.needsUpdate = true;
    }
    update();
    return {
      update,
      detail(fast: boolean) {
        o.geometry = fast ? reduced : g;
        if (fast) strandScale.value.copy(coverage);
        else strandScale.value.set(1, 1);
      },
    };
  }
  const locks = curls(surface, guides, lights);
  group.add(locks.mesh);
  const crop = mesh(fixed, 2, false);
  const face = mesh(moving, 4, true);
  function detail(fast: boolean) {
    crop.detail(fast);
    face.detail(fast);
  }
  function update(left: number, right: number) {
    eyelids.value.set(left, right);
    if (group.visible) face.update();
  }
  return { group, update, height, locks, detail };
}

import * as T from "three";
import type { Materials } from "./material.ts";

export function sectionBoundary(geo: T.BufferGeometry, lights: Materials) {
  const p = geo.getAttribute("position").array;
  const normals = geo.getAttribute("normal").array;
  const triangles = geo.index!.array;
  const cut = lights.shared.cutaway.value;
  const g = new T.BufferGeometry();
  const position = new T.BufferAttribute(new Float32Array(24576 * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const distance = new T.BufferAttribute(new Float32Array(24576), 1).setUsage(T.DynamicDrawUsage);
  g.setAttribute("position", position);
  g.setAttribute("distanceFromEdge", distance);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: lights.shared,
    vertexShader: `
      attribute float distanceFromEdge;
      uniform mat4 keyVP;
      varying vec3 light;
      varying float band;
      varying vec3 local;
      void main() {
        band = distanceFromEdge;
        local = position;
        light = (keyVP * modelMatrix * vec4(position, 1.)).xyz * .5 + .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform vec2 cutaway;
      uniform highp sampler3D lattice;
      uniform sampler2D keyDepth;
      varying vec3 light;
      varying float band;
      varying vec3 local;
      void main() {
        bool base = band < 0.;
        if (base && cutaway.y * local.x < 0.) discard;
        if (!base && local.y + .15 * (local.z + 31.) < -128.) discard;
        float a = abs(band);
        float variation = texture(lattice, local * 1.39 / vec3(textureSize(lattice, 0))).r - .5;
        float illumination = 1.;
        for (int k = 0; k < 12; k++) {
          float phi = float(k) * 2.39996323;
          vec2 offset = vec2(cos(phi), sin(phi)) * sqrt(float(k) + .37) * .0055;
          float dz = light.z - texture2D(keyDepth, light.xy + offset).r;
          illumination -= .065 * smoothstep(.001, .009, dz);
        }
        vec3 tissue = mix(vec3(.21, .069, .041), vec3(.34, .196, .098), smoothstep(.22, .34, a));
        vec3 backing = mix(vec3(.079, .025, .018), vec3(.018, .008, .006), smoothstep(.19, .65, a));
        vec3 c = mix(tissue, backing, smoothstep(.28, .97, a));
        if (base) {
          float r = a * (1. + .045 * variation);
          c = mix(vec3(.34, .165, .109), vec3(.21, .074, .056), smoothstep(.023, .044, r));
          c = mix(c, vec3(.029, .012, .011), smoothstep(.064, .39, r));
          c += vec3(.142, .09, .033) * exp(-pow(abs(r - .035) / .016, 2.));
        }
        c *= (.895 + .27 * variation) * (.11 + .89 * illumination);
        gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0;
  const level = new Float32Array(p.length / 3);
  const a = new T.Vector3(),
    b = a.clone(),
    innerA = a.clone(),
    innerB = a.clone(),
    centre = a.clone();
  function write(v: T.Vector3, k: number) {
    position.setXYZ(count, v.x, v.y, v.z);
    distance.setX(count++, k);
  }
  function edge(i: number, j: number, out: T.Vector3, inner: T.Vector3) {
    const t = level[i] / (level[i] - level[j]);
    i *= 3;
    j *= 3;
    out.set(
      p[i] + t * (p[j] - p[i]),
      p[i + 1] + t * (p[j + 1] - p[i + 1]),
      p[i + 2] + t * (p[j + 2] - p[i + 2]),
    );
    inner.set(
      0,
      normals[i + 1] + t * (normals[j + 1] - normals[i + 1]),
      normals[i + 2] + t * (normals[j + 2] - normals[i + 2]),
    );
    const thickness = out.z > 15 && out.y < -19 ? 2.55 : 4.37;
    inner.normalize().multiplyScalar(-thickness).add(out);
  }
  function section(base: boolean) {
    const from = count;
    centre.set(0, 0, 0);
    for (let i = 0; i < level.length; i++)
      level[i] = base ? p[3 * i + 1] + 0.15 * (p[3 * i + 2] + 31) + 128 : p[3 * i];
    for (let i = 0; i < triangles.length; i += 3) {
      let u = triangles[i],
        v = triangles[i + 1],
        w = triangles[i + 2];
      const x = level[u] >= 0,
        y = level[v] >= 0,
        z = level[w] >= 0;
      if (x === y && y === z) continue;
      if (x === y) [u, w] = [w, u];
      else if (x === z) [u, v] = [v, u];
      edge(u, v, a, innerA);
      edge(u, w, b, innerB);
      if (base) {
        centre.add(a).add(b);
        write(a, -0.001);
        write(b, -0.001);
        write(a, -1);
      } else {
        if (Math.max(a.y, b.y) < -159) continue;
        write(a, 0);
        write(b, 0);
        write(innerA, 1);
        write(innerA, 1);
        write(b, 0);
        write(innerB, 1);
      }
    }
    if (base && count > from) {
      centre.multiplyScalar(1.5 / (count - from));
      for (let i = from + 2; i < count; i += 3) position.setXYZ(i, centre.x, centre.y, centre.z);
    }
  }
  function update() {
    mesh.visible = !!cut.x;
    if (!cut.x) return;
    count = 0;
    section(true);
    if (cut.y) section(false);
    if (count > position.count) throw Error("Surface section exceeds capacity");
    for (const attr of [position, distance]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * attr.itemSize);
      attr.needsUpdate = true;
    }
    g.setDrawRange(0, count);
  }
  return { mesh, update };
}

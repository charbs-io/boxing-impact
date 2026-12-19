import * as T from "three";
import { updateNormals } from "./normals.ts";
import { flatFoam, foamAt, foamShape, retained } from "./foam.ts";
import { radius, smooth, type Snapshot } from "./solver.ts";

const { sin, cos, PI, exp } = Math;
const V = T.Vector3;
type Loft = (u: number, t: number) => T.Vector3;
function loft(shape: Loft, m = 100, n = 68) {
  const positions = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= m; i++) {
      const v = shape(i / m, j / n);
      positions.push(v.x, v.y, v.z);
      uv.push(i / m, j / n);
      if (i && j) {
        const a = j * (m + 1) + i;
        indices.push(a - m - 2, a - m - 1, a, a - m - 2, a, a - 1);
      }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  updateNormals(geo);
  return geo;
}
function piecewise(a: number[], s: number) {
  const x = s * (a.length - 1),
    i = Math.min(a.length - 2, Math.floor(x)),
    t = x - i;
  const b = a[i],
    c = a[i + 1],
    p = (c - (a[i - 1] ?? b)) * 0.5,
    q = ((a[i + 2] ?? c) - b) * 0.5;
  return b + t * (p + t * (3 * (c - b) - 2 * p - q + t * (2 * (b - c) + p + q)));
}
const padding: Loft = (u, t) => {
  const a = u * PI * 2,
    c = cos(a),
    s = sin(a);
  if (t < 0.5) {
    const angle = 0.001 + t * (PI - 0.002);
    return new V(radius * sin(angle) * c, radius * sin(angle) * s, -radius * cos(angle));
  }
  const k = (t - 0.5) * 2;
  const z = k * 103;
  const crease = Math.max(0, -c) * smooth(0, 0.6, k);
  const fold = exp(-Math.pow((z - 43 - 8 * s) / 6, 2)) * 10;
  const wrinkle =
    (sin(z * 0.39 + 3 * s) + 0.45 * sin(z * 0.93 + 9 * s)) *
    exp(-Math.pow((z - 80 + 8 * c) / 15, 2));
  const r = piecewise([66, 65, 61, 58, 55, 49, 44], k) - crease * (9 + fold) + 1.45 * wrinkle;
  return new V(c * r + 9 * k, s * (r + 4 * k), z);
};
const thumb: Loft = (u, t) => {
  const a = 2 * PI * u;
  const x = piecewise([-49, -58, -64, -63, -56, -44, -30], t);
  const y = piecewise([-39, -35, -29, -23, -20, -20, -18], t);
  const z = piecewise([-26, -16, 1, 26, 48, 67, 83], t);
  const w = piecewise([0.4, 16, 22, 23.5, 23, 19, 10], t);
  return new V(x + w * cos(a), y + 1.12 * w * sin(a), z + w * (-0.23 * sin(a) + 0.15 * cos(a)));
};
function thread(fn: (t: number) => T.Vector3, r: number, closed = false) {
  const path = new T.CatmullRomCurve3(
    Array.from({ length: closed ? 96 : 97 }, (_, i) => fn(i / 96)),
    closed,
  );
  return new T.TubeGeometry(path, 144, r, 6, closed);
}
function wrist(z: number, r: number, depth: number): Loft {
  return (u, t) => {
    const a = u * 2 * PI,
      b = r + piecewise([-5, -0.25, 0, 0, 0, 0, -0.25, depth > 60 ? -15 : -5], t);
    return new V(8 + b * cos(a), (b + 3) * sin(a), z + t * depth);
  };
}

function padResponse(geo: T.BufferGeometry, seams: T.BufferGeometry[]) {
  const stitch = seams.map((g) => {
    const attribute = g.getAttribute("position") as T.BufferAttribute;
    return { g, attribute, rest: attribute.array.slice() };
  });
  const attr = geo.getAttribute("position") as T.BufferAttribute;
  const src = attr.array.slice();
  const half = 41,
    width = 2 * half + 1;

  const base = (r2: number) => r2 / (2.8 * radius) - radius;
  const map = new Float32Array(width * width);
  const vec = new V(),
    inv = new T.Quaternion();
  let dirty = false;
  return (f: Snapshot, skin: Float32Array, root: T.Group) => {
    const touching = f.load > 0.001 || (f.foam !== flatFoam && Math.hypot(...f.center) < 150);
    if (!touching && f.foam === flatFoam && !dirty) return;
    dirty = touching || f.foam !== flatFoam;

    const shape = foamShape(f.foam);

    const elastic = smooth(2, 20, f.load);
    const memory = retained + (0.77 - retained) * elastic;
    const expand = (dst: Float32Array, rest: Float32Array) => {
      dst.set(rest);
      if (shape.spread < 0.001) return;
      for (let i = 0; i < rest.length; i += 3) {
        const a = rest[i],
          b = rest[i + 1],
          c = rest[i + 2];
        if (c < -48 || c > 62) continue;
        const contour = smooth(-48, -14, c) * smooth(62, -2, c);
        const facing = Math.max(0.24, 1 + (a * shape.x + b * shape.y) / 2800);
        const scale = (shape.spread * contour * facing) / radius;
        dst[i] += a * scale;
        dst[i + 1] += b * scale;
        dst[i + 2] += scale * 5;
      }
    };
    expand(attr.array as Float32Array, src as Float32Array);
    for (const { g, attribute, rest } of stitch) {
      expand(attribute.array as Float32Array, rest as Float32Array);
      attribute.needsUpdate = true;
      updateNormals(g);
    }
    map.fill(0);
    if (touching) {
      inv.copy(root.quaternion).invert();
      const flip = root.scale.x;
      for (let i = 0; i < skin.length; i += 3) {
        vec.fromArray(skin, i).sub(root.position);
        if (vec.lengthSq() > 82 ** 2) continue;
        vec.applyQuaternion(inv);
        const a = vec.x * flip,
          b = vec.y;
        const r2 = a * a + b * b;
        if (vec.z > 0 || r2 > 72 ** 2) continue;
        const delta = vec.z - base(r2);
        if (delta <= 0) continue;

        const x = a * 0.5 + half,
          y = b * 0.5 + half;
        const midX = Math.round(x),
          midY = Math.round(y);
        for (let k = midY - 4; k <= midY + 4; k++) {
          const row = delta - 0.56 * (y - k) ** 2;
          if (row <= 0) continue;
          const offset = k * width;
          for (let j = midX - 4; j <= midX + 4; j++) {
            const depth = row - 0.56 * (x - j) ** 2;
            if (depth > map[offset + j]) map[offset + j] = depth;
          }
        }
      }
      for (let i = width + 1; i < map.length - width - 1; i++)
        map[i] = (map[i] * 3 + map[i + 1] + map[i - 1] + map[i + width] + map[i - width]) / 7;
    }
    if (dirty) {
      for (let i = 0; i < src.length; i += 3) {
        if (src[i + 2] >= -7) continue;

        const u = attr.array[i],
          v = attr.array[i + 1];
        const x = u / 2 + half,
          y = v / 2 + half;
        const a = Math.floor(x),
          b = Math.floor(y),
          k = a + b * width;
        const d =
          (map[k] * (1 - x + a) + map[k + 1] * (x - a)) * (1 - y + b) +
          (map[k + width] * (1 - x + a) + map[k + width + 1] * (x - a)) * (y - b);
        const material = foamAt(f.foam, src[i], src[i + 1]);
        const dent = (material * radius) / Math.max(45, -src[i + 2]);

        const tilt = (src[i] * shape.x + src[i + 1] * shape.y) / (radius * radius);
        const cap =
          shape.depth *
          (0.405 + 0.47 * tilt) *
          smooth(-18, -58, src[i + 2]) *
          (0.54 + 0.46 * elastic);

        const surface = d + base(u * u + v * v) - attr.array[i + 2] + Math.min(0.48, 0.25 * d);
        attr.array[i + 2] += Math.max(
          surface * smooth(-7, -18, src[i + 2]),
          Math.max(memory * dent, cap) * smooth(-7, -29, src[i + 2]),
        );
      }
    }
    attr.needsUpdate = true;
    updateNormals(geo);
  };
}

export function glove(
  material: (kind: string, tint: number) => T.ShaderMaterial,
  tailored = false,
) {
  const root = new T.Group();
  const leather = material("LEATHER", 0x4d5055),
    cuff = material("LEATHER", 0x383a3f),
    piping = material("TRIM", 0x212227),
    seam = material("TRIM", 0x707276);
  const shell: Loft = tailored
    ? (u, t) => {
        const p = padding(u, t);
        if (t < 0.46) return p;
        const z = p.z;
        const a = 2 * PI * u;
        const palm = exp(-(((u - 0.436) / 0.115) ** 2));
        const side = sin(a);

        const hinge = z - 26 + 8 * side + 7 * cos(a);
        const hem = z - 78 + 7 * cos(a) - 5 * side;
        const gather =
          palm *
            (2.2 * sin(0.57 * hinge + a) + 1.37 * sin(hinge * 1.16 - a)) *
            exp(-((hinge / 21) ** 2)) +
          (0.47 * sin(hem * 1.34) + 0.83 * sin(hem * 0.51 + side)) * exp(-((hem / 17) ** 2));
        const seam = exp(-(((u - 0.234 - 0.017 * sin(z * 0.082)) / 0.036) ** 2));
        const offset = (gather - 1.83 * seam * exp(-(((z - 37) / 44) ** 2))) * smooth(-8, 13, z);
        p.x += cos(a) * offset;
        p.y += sin(a) * offset;
        return p;
      }
    : padding;
  const pad = loft(shell, tailored ? 156 : 120, tailored ? 124 : 96);
  const padSeams: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, m: T.Material) {
    const o = new T.Mesh(g, m);
    root.add(o);
    return o;
  }
  add(pad, leather).name = "Knuckles";
  add(loft(thumb, 68, 58), tailored ? material("LEATHER", 0x4d5055) : leather).name = "Thumb";
  for (const u of tailored ? [0.234, 0.752] : [0.292, 0.691]) {
    for (let i = 0; i < 2; i++) {
      const strip = thread(
        (t) => {
          const q = 0.95 + 0.053 * smooth(0, 0.13, t);
          if (tailored) {
            const z = -9 + t * 103;
            return shell(u + 0.017 * sin(z * 0.082) + 0.007 * i, 0.456 + t * 0.501).multiply(
              new V(q, q, 1),
            );
          }
          return padding(u + i * 0.007 + 0.024 * cos(t * 4), 0.408 + t * 0.582).multiply(
            new V(q, q, 1),
          );
        },
        i ? 0.34 : tailored ? 0.89 : 1.23,
      );
      padSeams.push(strip);
      add(strip, i ? seam : piping);
    }
  }
  add(
    thread((t) => thumb(0.505, 0.06 + 0.89 * t), 0.86),
    piping,
  );
  const contact = padResponse(pad, padSeams);
  const rim = wrist(88, 52, 71),
    strap = wrist(96, 54, 53);
  add(loft(rim), cuff);
  add(loft(strap), tailored ? material("LEATHER", 0x4d5055) : leather).name = "Strap";
  for (const z of [92, 98, 147, 155])
    add(
      thread(
        (t) => (z < 96 || z > 150 ? rim(t, (z - 88) / 71) : strap(t, (z - 96) / 53)),
        1.07,
        true,
      ),
      piping,
    );
  for (const z of [102, 143])
    add(
      thread((t) => strap(t, (z - 96) / 53), 0.39, true),
      seam,
    );
  let texture: T.CanvasTexture | undefined;
  if (!tailored) {
    const label = document.createElement("canvas");
    label.width = 480;
    label.height = 240;
    const ctx = label.getContext("2d")!;
    ctx.fillStyle = "#282a2e";
    ctx.fillRect(0, 0, 480, 240);
    ctx.strokeStyle = "#696a6c";
    ctx.setLineDash([10, 7]);
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 460, 220);
    ctx.fillStyle = "#dbdada";
    ctx.font = "italic 900 106px Arial";
    ctx.textAlign = "center";
    ctx.fillText("12 OZ", 240, 157);
    texture = new T.CanvasTexture(label);
    texture.colorSpace = T.SRGBColorSpace;
    texture.flipY = false;
    add(
      loft((u, t) => wrist(105, 54.42, 35)(0.39 + 0.21 * t, u), 40, 16),
      new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide, color: 0xbababd }),
    );
  }
  add(
    loft((u, t) => {
      const a = 2 * PI * u,
        r = 41 + 1.6 * t + sin(t * 50) * 0.7;
      return new V(8 + r * cos(a), r * sin(a), 150 + t * 53);
    }),
    cuff,
  );
  add(
    loft((u, t) => {
      const a = 2 * PI * u,
        r = 41 + 12 * smooth(0, 0.41, t) - 7 * smooth(0.5, 1, t);
      return new V(8 + r * cos(a), r * sin(a), 200 + t * 405);
    }),
    material("WRAP", 0x787878),
  );
  let display = 0;
  function mode(id: number) {
    display = id;
    root.visible = id !== 2;
    root.children.forEach((o) => {
      const m = (o as T.Mesh).material as T.ShaderMaterial;
      m.transparent = id === 1;
      m.depthWrite = id !== 1;
      m.opacity = id === 1 ? 0.19 : 1;
      if (m.uniforms) m.uniforms.opacity.value = m.opacity;
      m.needsUpdate = true;
    });
  }
  function pose(f: Snapshot, p: Float32Array) {
    root.position.fromArray(f.center);
    root.quaternion.copy(f.wrist);
    root.scale.x = f.side;
    if (texture) {
      texture.repeat.x = f.side;
      texture.offset.x = f.side < 0 ? 1 : 0;
    }
    if (display !== 2) contact(f, p, root);
  }
  return { root, mode, pose };
}

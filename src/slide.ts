import type { Face } from "../physics/model.ts";
import { bell } from "../physics/layers.ts";
import { smooth, start } from "../physics/motion.ts";
import { overArch } from "./anatomy-data.ts";
import { offset, settle, stride } from "./inertia.ts";
import type { Track } from "./track.ts";

function bind({ count, skin, quads }: Face) {
  const ring: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < quads.length; i += 4)
    for (let j = 0; j < 4; j++) ring[quads[i + j]].push(3 * quads[i + ((j + 1) % 4)]);
  const points = [];
  for (let i = 0; i < count; i++) {
    const h = 7 * i,
      x = skin[h],
      y = skin[h + 1],
      z = skin[h + 2];
    const a = Math.abs(x),
      sign = Math.sign(x);
    if (y < -123 || y > 29 || z < -113) continue;
    const lower = skin[h + 3];
    const front = smooth(-32, 6, z);
    const arch = z + 0.017 * a * a;
    const face = smooth(-1, 21, arch) * smooth(-15, 12, z);
    const oral = face * bell(a / 36, (y + 73) / 21);
    const seam = face * bell((a / 21) ** 2, (y + 72 + 0.004 * x * x) / 14);

    const separate = smooth(23, 10, a);
    const lip = face * bell(a / 22, (y + 67 + 12 * lower) / 7);
    const fold = front * bell((a - 23 + (y + 50) * 0.34) / 4.6, (y + 49) / 16);
    const pad = front * bell((a - 40) / 22, (y + 43) / 27);
    const jowl = smooth(-40, 0, z) * bell((a - 44) / 20, (y + 69) / 25);
    const chin = front * bell(a / 31, (y + 98) / 14);

    const cheek = y - 0.38 * (a - 39);
    const shell = smooth(-23, 8, z);
    const mound = shell * bell((a - 40) / 18, (cheek + 31) / 11);
    const trough = shell * bell((a - 42) / 21, (cheek + 44) / 6);
    const loose = shell * bell((a - 46) / 15, (cheek + 59) / 16);
    const cornerPad = face * bell((a - 23) / 15, (y + 71) / 16);
    const ridge = front * bell((a - 34) / 18, (y + 20) / 10);
    const lid = front * bell((a - 38) / 17, (y + 6) / 9);
    const canthus = front * bell((a - 46) / 12, (y + 1) / 11);
    const bridge = smooth(10, 30, z) * bell(a / 19, (y + 36) / 15);
    const wing = smooth(9, 23, z) * bell((a - 15) / 8, (y + 40) / 8);
    const ear =
      smooth(62, 80, a) *
      smooth(-36, -60, z) *
      smooth(-115, -95, z) *
      smooth(10, -6, y) *
      smooth(-54, -40, y);
    if (oral + fold + pad + jowl + chin + ridge + lid + canthus + bridge + wing + ear < 0.002)
      continue;
    points.push({
      k: 3 * i,
      ring: ring[i],
      lower: 0.5 + (lower - 0.5) * separate,
      sign,
      ear,
      pad,
      jowl,
      ridge,
      lid,
      canthus,
      chin,
      mound,
      trough,
      loose,
      cornerPad,
      bridge,
      wing,
      fold,
      oral,
      lip,
      seam,
      corner: Math.tanh(x / 14),
      wall: smooth(17, 24, arch),
    });
  }
  return points;
}

export function skinSlide(face: Face) {
  const points = bind(face);
  const shift = new Float32Array(3 * face.count),
    temp = new Float32Array(shift.length);

  function diffuse(source: Float32Array, dest: Float32Array) {
    for (const { k, ring } of points) {
      let x = 0,
        y = 0,
        z = 0;
      for (let j = 0; j < ring.length; j++) {
        const r = ring[j];
        x += source[r];
        y += source[r + 1];
        z += source[r + 2];
      }
      const w = 0.72 / ring.length;
      dest[k] = source[k] * 0.28 + x * w;
      dest[k + 1] = source[k + 1] * 0.28 + y * w;
      dest[k + 2] = source[k + 2] * 0.28 + z * w;
    }
  }
  return (track: Track, ms: number) => {
    if (ms <= start || ms >= settle) return;
    const j = offset(Math.floor(ms)),
      u = ms - Math.floor(ms);
    const mix = (channel: number, delay = 0) => {
      const k = j + channel - delay * stride;
      return k < 0 ? 0 : track.inertia[k] * (1 - u) + track.inertia[k + stride] * u;
    };
    const upper = mix(0),
      lower = mix(1),
      heave = mix(2),
      protrusion = mix(3);
    const gap = mix(4),
      slide = mix(5),
      vertical = mix(6),
      tip = mix(7),
      flutter = mix(8),
      bunch = mix(9);
    if (ms <= 0 && gap === 0) return;
    const wave = mix(10),
      late = mix(10, 5) * (1 - smooth(settle - 12, settle, ms));
    const press = mix(11),
      tense = mix(12);
    const guard = track.strike.guard !== false;
    const seated =
      Math.max(smooth(0, 3, ms), smooth(0, 0.28, gap)) * (1 - smooth(settle - 20, settle, ms));
    const roll = smooth(0, 10.5, -lower * track.strike.side);
    return (p: Float32Array, delta: Float32Array) => {
      for (const a of points) {
        const { k, sign, ear, pad, jowl, ridge, lid, bridge, wing, fold, oral, lip, seam } = a;
        const x = p[k] + delta[k];

        const crush = Math.max(0, sign * bunch);
        const packed = sign === track.strike.side ? press : 0;
        const free = 1 / (1 + 0.061 * (delta[k] ** 2 + delta[k + 1] ** 2 + delta[k + 2] ** 2));
        let dx = (0.82 * pad + 0.69 * jowl + 0.22 * ridge) * slide * free;
        let dy =
          vertical * (pad + 0.8 * jowl) * free +
          crush * (0.63 * ridge + 0.43 * pad + 0.48 * lid + 0.65 * a.canthus);
        let dz = -0.75 * sign * dx + crush * (0.65 * ridge + 0.24 * pad - 0.65 * fold);

        const ripple = free * (sign === track.strike.side ? 0.35 : 1);
        const buckle = ripple * (wave * (0.56 * a.mound - 0.39 * a.trough) + 0.71 * late * a.loose);
        dx += 0.5 * buckle + a.chin * (0.36 * lower + 0.28 * late) * free;
        dy += sign * ripple * (0.31 * wave * a.mound - 0.43 * late * a.loose);
        dz -= sign * buckle * 1.15;
        dz += free * a.chin * (gap * 1.3 - 0.31 * lower * a.corner);
        dx += (bridge + 0.5 * wing) * tip * free - crush * sign * (0.27 * ridge + 0.34 * wing);
        dy += crush * (0.75 * wing + 0.65 * fold) + bridge * Math.abs(tip) * 0.22;
        dz -= crush * 0.48 * wing;

        dx -= sign * packed * (3.4 * ridge + 2.8 * wing + 1.3 * pad);
        dy += packed * (3.1 * ridge + 1.6 * lid + 3 * wing + 2 * fold);
        dz += packed * (3.7 * ridge + 1.6 * a.mound - 2.6 * fold - 1.2 * wing);
        const gather = press - packed;
        dy += gather * (1.6 * ridge + 1.8 * a.mound - 1.6 * a.loose);
        dz += gather * (2.6 * a.mound - 2.2 * a.trough + 2.1 * a.loose);

        dy += tense * (3.5 * a.mound + 1.8 * ridge + 1.3 * wing);
        dz += tense * (2.9 * a.mound - 2.4 * a.trough + 2.1 * a.loose - 1.8 * fold);

        if (oral > 0.0001) {
          const tilt = a.lower * 2 - 1;
          const drift = upper + a.lower * (lower - upper);
          const travel =
            free *
            (oral * (drift - a.corner * (gap * 8.2 + roll * 4.5 - 4 * tense)) +
              a.cornerPad * 0.39 * drift);

          dx += travel;
          const peel = gap * (0.72 * seam + 0.28 * oral) * (1 + (0.34 * a.corner * drift) / 11);
          dy +=
            free *
            (heave * oral -
              (tilt * 7.85 + 1.05) * peel +
              0.4 * crush * oral -
              a.cornerPad * a.corner * drift * 0.32 +
              roll * (3.2 * seam - 1.7 * lip) * a.lower -
              tense * (3.6 * tilt + 1) * (seam + 0.49 * a.cornerPad) * (1 - 0.95 * gap));
          dz +=
            free *
              ((protrusion + 1.8 * gap) * oral +
                gap * (3.7 + tilt) * lip +
                roll * (2.15 * oral + (1.5 + 6.4 * a.lower) * seam) +
                tense * (2.6 * oral + 0.6 * seam + 0.5 * lip)) -
            0.015 * travel * (2 * x + travel);
        }
        shift[k] = dx + ear * flutter;
        shift[k + 1] = dy + ear * vertical * 0.37;
        shift[k + 2] = dz - sign * ear * flutter * 0.86;
      }
      diffuse(shift, temp);
      diffuse(temp, shift);
      for (const { k, wall, oral } of points) {
        p[k] += shift[k];
        p[k + 1] += shift[k + 1];
        p[k + 2] += shift[k + 2];
        if (wall && oral > 0.01) {
          const x = p[k] + delta[k],
            y = p[k + 1] + delta[k + 1],
            z = p[k + 2] + delta[k + 2];
          const stop = overArch(x, y, z, guard);
          p[k + 2] += wall * (stop - z) * seated;
        }
      }
    };
  };
}

import * as T from "three";
import { envelope } from "../physics/surface.ts";
import { smooth, skullMatrix, shoulderMatrix } from "../physics/motion.ts";
import type { Face, Volume } from "../physics/model.ts";
import type { Snapshot } from "../physics/solver.ts";
import type { shoulders } from "./body.ts";
import { coordinates } from "./atlas.ts";
import type { Track } from "./track.ts";
import { expressionRig } from "./expressions.ts";
import { skinSlide } from "./slide.ts";
import { Surface } from "./surface.ts";

export function characterSurface(face: Face, vol: Volume, torso: ReturnType<typeof shoulders>) {
  const sculpt = envelope(face, vol, torso);
  const { geo } = sculpt;
  geo.setAttribute("uv", sculpt.attr(coordinates(face), 2));
  torso.join(geo);
  geo.getAttribute("position").array.set(geo.getAttribute("neutral").array);
  geo.computeVertexNormals();
  const surface = new Surface(geo);
  const lining = new Float32Array(surface.rest.length / 3);
  for (let i = 0; i < lining.length; i++) {
    const x = Math.abs(surface.rest[3 * i]),
      y = surface.rest[3 * i + 1],
      z = surface.rest[3 * i + 2];

    const palate = smooth(-97, -85, y) * smooth(-41, -57, y);
    const cheeks = smooth(48, 41, x) * smooth(-93, -65, z);
    const arch = smooth(24.8, 18, z + 0.0168 * x * x);
    lining[i] = cheeks * palate * arch;
  }
  geo.setAttribute("lining", new T.BufferAttribute(lining, 1));
  return { sculpt, geo, surface };
}
export function guardExpression(raw: Snapshot) {
  return {
    ...raw,
    blinkL: 0.124 + 0.876 * raw.blinkL,
    blinkR: 0.167 + 0.833 * raw.blinkR,
    brace: 0.22 + 0.78 * raw.brace,
    restBrace: 0.22,
  };
}

export function performer(face: Face, data: ArrayBuffer) {
  const rig = expressionRig(face, data);
  const skin = skinSlide(face);
  return (raw: Snapshot, track: Track, ms: number, enabled = true) => {
    const slide = skin(track, ms);
    if (!enabled) return { ...guardExpression(raw), slide };
    return {
      slide,
      ...guardExpression({
        ...raw,
        blinkL: rig.lid(raw.blinkL, -1, ms),
        blinkR: rig.lid(raw.blinkR, 1, ms),
      }),
      movement: rig.movement(track, ms, raw.effortSide),
    };
  };
}
export function neckFrame(f: Snapshot, locked = false) {
  return locked ? new T.Matrix4() : skullMatrix(f).invert().multiply(shoulderMatrix(f));
}
export function sclera(side: number) {
  const globe = new T.SphereGeometry(11.96, 96, 72);
  const p = globe.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const sidewall = smooth(3.6, 12, Math.abs(x));
    p.setX(i, x * (1 + 0.225 * sidewall));
    p.setZ(i, z - 0.078 * x * side * sidewall);
  }
  globe.computeVertexNormals();
  return globe;
}

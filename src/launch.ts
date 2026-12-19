import { Vector4 } from "three";
import type { Face, Volume } from "../physics/model.ts";
import { start } from "../physics/motion.ts";
import { damage, type History } from "./damage.ts";
import { characterSurface, performer, neckFrame } from "./rig.ts";
import { shoulders } from "./body.ts";
import type { Lock } from "./guides.ts";
import { Track, type Packet } from "./track.ts";
import { emitters, releaseTimes } from "./spray.ts";
export type Resources = {
  face: Face;
  volume: Volume;
  torso: ArrayBuffer;
  locks: Lock[];
  expressions: ArrayBuffer;
};
export type Forecast = {
  packet: Packet;
  base: History;
  blood: boolean;
  water: boolean;
  later: boolean;
  captured: boolean;
};

export function flightPacket(tr: Track): Packet {
  const frames = new Set(releaseTimes(tr).flatMap((t) => [t - 3, t]));
  const empty = new Float32Array();
  const wire: Packet["wire"] = tr.frames.map((f, i) => ({
    ...f,
    wrist: f.wrist.toArray(),
    foam: null,
    disp: frames.has(i + start) ? f.disp : empty,
  }));
  return {
    strike: tr.strike,

    patch: { ...tr.patch, samples: empty },
    interval: { peak: tr.peak, release: tr.release },
    normal: tr.normal,
    drive: tr.drive,
    hair: tr.hair,
    motion: tr.motion,
    inertia: tr.inertia,
    wire,
  };
}

export function planner({ face, volume, torso, locks, expressions }: Resources) {
  const act = performer(face, expressions);
  const { surface, sculpt } = characterSurface(face, volume, shoulders(torso));
  const marks = Array.from({ length: 10 }, () => new Vector4());
  const injuries = damage(face, marks);
  const preview = emitters(surface, volume, locks);
  return ({ packet, base, blood, water, later, captured }: Forecast) => {
    const track = new Track(packet);
    preview.prepare(
      track,
      base,
      blood,
      water,
      (t) => {
        const f = act(track.at(t), track, t, captured);
        injuries.pose(f, track, t, base, blood, later);
        sculpt.pose(f, neckFrame(f), blood ? injuries.apply : undefined);
      },
      undefined,
      later,
      captured,
    );
    return preview.capture();
  };
}

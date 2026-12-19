import { expressionTrack } from "./expressions.ts";
import { inertiaTrack, reaction } from "./inertia.ts";
import { stance } from "./stance.ts";
import type { Handoff } from "./guard.ts";
import { Quaternion } from "three";
import { flatFoam } from "../physics/foam.ts";
import { pressureMap, type Patch } from "./contact.ts";
import type { Volume } from "../physics/model.ts";
import { start, end, type V } from "../physics/motion.ts";
import { Tissue, sampleTrack, type Snapshot } from "../physics/solver.ts";
export type Strike = {
  shot: number;
  side: number;
  type: number;
  strength: number;
  guard?: boolean;
  take?: number;
};
export const keyFor = (s: Strike) =>
  [s.shot, s.side, s.type, s.strength, Number(s.guard !== false), s.take ?? 0].join("/");
export const same = (a: Strike, b: Strike) => keyFor(a) === keyFor(b);
import { simulateLocks, type Rig } from "./fibres.ts";
type WireFrame = Omit<Snapshot, "wrist" | "foam"> & {
  wrist: [number, number, number, number];
  foam: Float32Array | null;
};
export function compute(volume: Volume, strike: Strike, rig?: Rig) {
  const { shot, side, type, strength } = strike;
  const tissue = new Tissue(
    volume,
    shot,
    side,
    type,
    strength,
    strike.guard !== false,
    true,
    strike.take,
  );
  const collect = pressureMap(tissue, volume);
  const frames = Array.from({ length: end - start + 1 }, (_, i) => tissue.at(start + i));
  const interval = tissue.contact();
  const patch = collect();
  stance(frames, strike, interval.release, patch.center[1], tissue.path.n[0]);
  reaction(frames, strike, tissue.path.n, interval.peak, interval.release);
  const inertia = inertiaTrack(frames, strike, tissue.path.n, interval.peak);
  const motion = expressionTrack(frames, strike, interval.release);
  const hair = simulateLocks(frames, rig);

  const wire: WireFrame[] = frames.map((f) => ({
    ...f,
    foam: f.foam === flatFoam ? null : f.foam,
    wrist: f.wrist.toArray(),
  }));
  return {
    strike,
    interval,
    hair,
    wire,
    motion,
    inertia,
    patch,
    normal: tissue.path.n,
    drive: tissue.path.drive,
  };
}
export type Packet = Omit<ReturnType<typeof compute>, "hair"> & { hair: Int16Array };
export class Track {
  patch: Patch;
  strike: Strike;
  frames: Snapshot[];
  peak: number;
  release: number;
  drive: number;
  normal: V;
  motion: Packet["motion"];
  inertia: Packet["inertia"];
  hair: Int16Array;
  overlap = false;
  handoff?: Handoff;
  constructor(source: Packet | Track) {
    this.motion = source.motion;
    this.inertia = source.inertia;
    if ("frames" in source) {
      this.patch = source.patch;
      this.strike = source.strike;
      this.frames = source.frames;
      this.peak = source.peak;
      this.release = source.release;
      this.normal = source.normal;
      this.hair = source.hair;
      this.drive = source.drive;
      return;
    }
    const { wire, interval, strike, hair, normal, drive, patch } = source;
    this.patch = patch;
    this.strike = strike;
    this.frames = wire.map((f) => ({
      ...f,
      foam: f.foam ?? flatFoam,
      wrist: new Quaternion().fromArray(f.wrist),
    }));
    this.peak = interval.peak;
    this.release = interval.release;
    this.drive = drive;
    this.normal = normal;
    this.hair = hair;
  }
  at = (t: number) => this.frames[Math.max(0, Math.min(end - start, Math.round(t) - start))];
  sample(t: number) {
    return sampleTrack(this.at, t);
  }
}

import { end } from "../physics/motion.ts";
import { sweepsGuard } from "./inertia.ts";
import { kinematics, recoilWindow } from "./signs.ts";
import type { Track } from "./track.ts";

const measured = new WeakMap<Track, Impact>();
export type Impact = {
  load: number[];
  head: ReturnType<typeof kinematics>;
  tissue: number;
  sweep: boolean;
  times: number[];
};

export function impact(track: Track): Impact {
  const known = measured.get(track);
  if (known) return known;
  const head = kinematics(track);
  const peak = track.at(track.peak);
  const load = Array.from({ length: recoilWindow + 1 }, (_, t) =>
    t < track.release && peak.pressure > 0 ? track.at(t).pressure / peak.pressure : 0,
  );

  const { samples, peak: nodes } = track.patch;
  const offset = track.peak * nodes.length;
  let tissue = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (samples[offset + i] <= 0.03) continue;
    const k = i * 3;
    tissue = Math.max(tissue, Math.hypot(peak.disp[k], peak.disp[k + 1], peak.disp[k + 2]));
  }
  const times = [track.peak, track.release, head.turnAt, end];
  const result = { head, load, tissue, times, sweep: sweepsGuard(track) };
  measured.set(track, result);
  return result;
}

export const moment = (ms: number) => (ms > 0 ? "+" : ms < 0 ? "−" : "") + Math.abs(ms) + " ms";
export const angle = (degrees: number) =>
  (degrees < 10 ? degrees.toFixed(1) : Math.round(degrees)) + "°";

export function impactPhase(track: Track, t: number) {
  if (t < 0) return "Approach";
  if (t < track.peak) return "Contact";
  if (t === track.peak) return "Peak load";
  if (t < track.release) return "Unloading";
  if (t === track.release) return "Release";
  if (t <= impact(track).head.turnAt) return "Recoil";
  return t < end ? "Recovery" : "Complete";
}

export function describeTurn({ head }: Impact) {
  const verb =
    head.plane === "extension"
      ? "tips back"
      : head.plane === "flexion"
        ? "tips forward"
        : head.plane === "lateral flexion"
          ? "tilts sideways"
          : "turns";
  return `The head ${verb} ${angle(head.turn)} from first contact.`;
}

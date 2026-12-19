import { end, punches, shots, start } from "../physics/motion.ts";
import { angle, impact } from "./impact.ts";
import type { Track } from "./track.ts";

type Cue = {
  title: string;
  note: string;
  from: number;
  to?: number;
  rate?: number;
  hold: number;
  layer?: 2 | 3;
  guides?: boolean;
  glove?: 0 | 1 | 2;
  skin?: 0 | 1 | 2;
};

export function cues(track: Track, damage: boolean, reduced: boolean): Cue[] {
  const { peak, release, strike } = track;
  const measured = impact(track);
  const { head, tissue } = measured;
  const target = shots[strike.shot].name.toLowerCase();
  const punch = punches[strike.type].name;
  const script: Cue[] = [
    {
      title: punch + " to the " + target,
      note: `Contact lasts ${release} ms. Watch the head after release.`,
      from: start,
      glove: 0,
      hold: 2600,
    },
    {
      title: "One impact",
      note: reduced ? "Quarter speed" : "Normal speed",
      from: start,
      to: end,
      rate: reduced ? 0.25 : 1,
      glove: 0,
      hold: 900,
    },
    {
      title: "Slow replay",
      note: "Gold shows where the glove presses into the skin.",
      from: -36,
      to: peak,
      rate: 0.025,
      guides: true,
      hold: 950,
    },
    {
      title: "Peak load",
      note: `At ${peak} ms the glove presses hardest. Brighter gold means more pressure.`,
      from: peak,
      guides: true,
      hold: 3350,
    },
    {
      title: "Beneath the skin",
      note: `Tissue under the glove shifts up to ${tissue.toFixed(1)} mm relative to bone.`,
      from: peak,
      layer: 2,
      hold: 3300,
    },
    {
      title: "Down to bone",
      note: "The same frame with the muscles hidden and bone exposed.",
      from: peak,
      layer: 3,
      hold: 2750,
    },
    {
      title: "Pressure falls",
      note: measured.sweep
        ? "The lips lag behind the turn. Watch the blue edge of the guard appear."
        : "Watch the gold patch shrink as the glove lifts.",
      from: peak,
      to: release,
      rate: 0.01,
      guides: true,
      hold: Math.max(550, 2500 - 100 * (release - peak)),
    },
    {
      title: "Release",
      note: `Contact ends at ${release} ms. The head has already rotated ${angle(head.angles[release])}.`,
      from: release,
      guides: true,
      hold: 3050,
    },
    {
      title: "The head keeps moving",
      note: measured.sweep
        ? "The lower lip sweeps back across the guard as the head turns."
        : "Blue traces a point fixed to the skull near the bridge of the nose.",
      from: release,
      to: head.turnAt,
      rate: 0.025,
      guides: true,
      glove: 2,
      hold: 550,
    },
    {
      title: "Peak rotation",
      note: `The head reaches ${angle(head.turn)} of rotation, ${head.turnAt - release} ms after release.`,
      from: head.turnAt,
      guides: true,
      glove: 2,
      hold: 3050,
    },
    {
      title: "Recovery",
      note: "Watch the shoulders follow as the head returns.",
      from: head.turnAt,
      to: end,
      rate: 0.1,
      guides: true,
      glove: 2,
      hold: 300,
    },
  ];
  if (damage)
    script.push(
      {
        title: "Fresh skin",
        note: "The pose stays fixed. All marks are hidden.",
        from: end,
        glove: 2,
        skin: 0,
        hold: 2150,
      },
      {
        title: "Just after impact",
        note: `Look for a change in colour on the ${target}.`,
        from: end,
        glove: 2,
        skin: 1,
        hold: 2600,
      },
      {
        title: "Later · illustration",
        note: "Time is compressed to show possible bruising and swelling. No new hit.",
        from: end,
        glove: 2,
        skin: 2,
        hold: 3200,
      },
    );
  script.push({
    title: "Explore this impact",
    note: "Choose Breakdown to replay these moments or step through the frames.",
    from: end,
    glove: 2,
    hold: 2500,
  });
  return script;
}

export function demo(present: (cue: Cue) => void, finish: () => void) {
  let script: Cue[] = [];
  let remaining = 0;
  function stop() {
    if (!script.length) return;
    script = [];
    finish();
  }
  function show() {
    remaining = script[0].hold;
    present(script[0]);
  }
  return {
    get running() {
      return script.length > 0;
    },
    get until() {
      return script[0]?.to ?? end;
    },
    start(track: Track, damage: boolean, reduced: boolean) {
      script = cues(track, damage, reduced);
      show();
    },
    hold(dt: number) {
      remaining -= dt;
      if (remaining > 0) return;
      if (script.length === 1) return stop();
      script.shift();
      show();
    },
    stop,
  };
}

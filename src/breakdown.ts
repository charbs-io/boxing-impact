import { Vector3 } from "three";
import { end, skullMatrix, smooth } from "../physics/motion.ts";
import { angle, describeTurn, impact, moment } from "./impact.ts";
import { recoilWindow } from "./signs.ts";
import type { Track } from "./track.ts";

const el = (id: string) => document.getElementById(id)!;
const write = (node: Element, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};

function curve(samples: number[], peak = 1) {
  return samples
    .map(
      (v, i) => (i ? "L" : "M") + 2 * i + "," + (68 - (64 * v) / Math.max(peak, 1e-6)).toFixed(2),
    )
    .join("");
}

export function breakdown(controls: {
  seek(ms: number, stop?: number): void;
  replay(): void;
  toggle(): void;
  guides(on: boolean): void;
  compare(index: number): void;
}) {
  const panel = el("breakdown"),
    prompt = el("reviewHit");
  const buttons = [...el("moments").querySelectorAll("button")];
  const compare = el("skinCompare");
  const options = [...compare.querySelectorAll("button")];
  const slider = el("chartTime") as HTMLInputElement;
  const guide = el("studyMap");
  let current: Track | undefined,
    marked = true;
  slider.oninput = () => controls.seek(slider.valueAsNumber);
  slider.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) e.stopPropagation();
  };
  for (const [i, button] of buttons.entries())
    button.onclick = () => {
      if (current) controls.seek(impact(current).times[i], i);
    };
  for (const [i, button] of options.entries()) button.onclick = () => controls.compare(i);
  prompt.onclick = el("closeReview").onclick = controls.toggle;
  el("studyReplay").onclick = controls.replay;
  guide.onclick = () => {
    marked = !marked;
    guide.setAttribute("aria-pressed", String(marked));
    controls.guides(marked);
  };
  function show(on: boolean) {
    el("app").classList.toggle("reviewing", on);
    el("review").setAttribute("aria-expanded", String(on));
    panel.hidden = !on;
    prompt.hidden = true;
    controls.guides(on && marked);
  }
  function update(
    track: Track,
    ms: number,
    finished: boolean,
    skin: number,
    stable: boolean,
    skinHidden: string,
  ) {
    prompt.hidden = !panel.hidden || !finished;
    if (panel.hidden && prompt.hidden) return;
    const { release } = track;
    const measured = impact(track);
    const { times, head, load, tissue } = measured;
    if (!prompt.hidden) {
      write(el("hitSummary"), `${release} ms contact · ${angle(head.turn)} rotation`);
      return;
    }
    if (current !== track) {
      current = track;
      const path = curve(load);
      el("loadTrace").setAttribute("d", path);
      el("loadArea").setAttribute("d", path + "L280,68H0Z");
      el("turnTrace").setAttribute("d", curve(head.angles, head.turn));
      for (const [i, button] of buttons.entries())
        write(button.querySelector("small")!, moment(times[i]));
    }
    const t = Math.round(ms);
    const at = Math.min(recoilWindow, Math.max(0, t));
    const inRange = t >= 0 && t <= recoilWindow;
    const loadText = Math.round(load[at] * 100) + "%";
    const turnText = angle(head.angles[at]);
    write(el("loadValue"), inRange ? loadText : "");
    write(el("turnValue"), inRange ? turnText : "");
    slider.valueAsNumber = at;
    slider.setAttribute(
      "aria-valuetext",
      `${at} ms, ${loadText} of peak load, ${turnText} rotation`,
    );
    const cursor = el("timeCursor");
    cursor.style.visibility = inRange ? "visible" : "hidden";
    cursor.setAttribute("x1", String(at * 2));
    cursor.setAttribute("x2", String(at * 2));
    for (const [i, button] of buttons.entries())
      button.setAttribute("aria-pressed", String(t === times[i]));
    compare.hidden = t !== end || !!skinHidden;
    for (const [i, button] of options.entries())
      button.setAttribute("aria-pressed", String(i === skin));

    const note =
      t < 0
        ? "Watch each eyelid as the glove approaches."
        : measured.sweep && t > track.peak + 3 && t < release
          ? "The lips lag behind the turn. Look for the blue edge of the mouthguard."
          : t < release
            ? (marked ? "Gold marks contact. " : "") +
              `At peak load, tissue under the glove shifts up to ${tissue.toFixed(1)} mm relative to bone.`
            : measured.sweep && t < head.turnAt && stable
              ? "The guard stays fixed to the upper teeth. The lower lip sweeps across it."
              : t < head.turnAt
                ? `Contact ends at ${release} ms. ` +
                  (marked && !stable
                    ? "Blue follows the bridge of the nose as the head keeps moving."
                    : `The head has rotated ${angle(head.angles[release])} and keeps moving.`)
                : t <= recoilWindow
                  ? describeTurn(measured) +
                    ` Rotation peaks ${head.turnAt - release} ms after release.`
                  : t < end
                    ? "The head starts to come back as the facial muscles relax."
                    : skinHidden
                      ? skinHidden
                      : skin === 2
                        ? "Later shows a time-compressed illustration of bruising and swelling."
                        : "Compare the skin before this round, just after impact and later in the same pose.";
    write(el("momentNote"), note);
    write(
      el("chartNote"),
      stable
        ? "Head held still. The graph shows the original motion."
        : "Each curve is scaled to its own peak in this animation.",
    );
  }
  return { show, update };
}

export function headPath(project: (p: Vector3) => Vector3) {
  const layer = el("headPath");
  const path = layer.querySelector("path")!;
  const dots = [...layer.querySelectorAll("circle")];
  let previous: Track | undefined;
  let samples: Vector3[] = [];
  const anchor = new Vector3(0, 6, 19);
  return (track: Track, ms: number, enabled: boolean) => {
    layer.hidden = !enabled || ms <= track.peak || ms >= recoilWindow;
    if (layer.hidden) return;
    layer.style.opacity = String(
      smooth(track.peak, track.release, ms) * smooth(recoilWindow, recoilWindow - 30, ms),
    );
    if (track !== previous) {
      previous = track;
      samples = Array.from({ length: recoilWindow + 1 }, (_, t) =>
        anchor.clone().applyMatrix4(skullMatrix(track.at(t))),
      );
    }
    const points = samples.slice(0, Math.floor(ms)).map((p) => project(p.clone()));
    points.push(project(anchor.clone().applyMatrix4(skullMatrix(track.sample(ms)))));
    if (points.some((p) => Math.abs(p.z) > 1)) {
      layer.hidden = true;
      return;
    }
    path.setAttribute(
      "d",
      points.map((p, i) => (i ? "L" : "M") + p.x.toFixed(1) + "," + p.y.toFixed(1)).join(""),
    );
    for (const [i, dot] of dots.entries()) {
      const p = i ? points[points.length - 1] : points[0];
      dot.setAttribute("cx", String(p.x));
      dot.setAttribute("cy", String(p.y));
    }
  };
}

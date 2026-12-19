import type { Finding } from "./signs.ts";
import { angle, impact, moment } from "./impact.ts";
import type { Track } from "./track.ts";

export function examPanel(icon: (name: string) => string, refresh: () => void) {
  const el = (id: string) => document.getElementById(id)!;
  const panel = el("exam"),
    toggle = el("examToggle"),
    list = el("findings"),
    summary = el("examSummary"),
    motion = el("headMotion"),
    pins = el("examPins");
  el("closeExam").innerHTML = icon("close");
  let shown = "",
    pinned: Finding[] = [];
  function show(on: boolean) {
    panel.hidden = pins.hidden = !on;
    el("app").classList.toggle("examining", on);
    toggle.setAttribute("aria-pressed", String(on));
    toggle.classList.toggle("showing", on);
    shown = "";
    if (on) refresh();
  }
  toggle.onclick = () => show(panel.hidden !== false);
  el("closeExam").onclick = () => show(false);
  function render(findings: Finding[], track: Track, ms: number, hiddenReason = "") {
    const shot = ms >= 0 ? impact(track) : undefined;
    const description =
      hiddenReason ||
      (findings.length
        ? "Left and right refer to the boxer."
        : ms >= 0 && ms < track.release
          ? "The glove is still pressing into the face. Look again after release."
          : "No distinct marks are visible on this frame.");
    const signature =
      description +
      findings.map((f) => f.key + f.level + f.note + f.at).join("|") +
      (shot ? [shot.tissue, shot.head.turn, ...shot.times].join("/") : "");
    if (signature === shown) return;
    shown = signature;
    pinned = findings.filter((f) => f.at);
    summary.textContent = description;
    list.replaceChildren(
      ...findings.map((f) => {
        const row = document.createElement("li");
        row.dataset.level = String(f.level);
        const mark = document.createElement("b");
        const number = pinned.indexOf(f);
        mark.textContent = number < 0 ? "•" : String(number + 1);
        const text = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = f.title;
        const note = document.createElement("span");
        note.textContent = f.note;
        text.append(title, note);
        row.append(mark, text);
        return row;
      }),
    );
    pins.replaceChildren(
      ...pinned.map((f, i) => {
        const pin = document.createElement("b");
        pin.textContent = String(i + 1);
        pin.dataset.level = String(f.level);
        return pin;
      }),
    );
    motion.hidden = !shot;
    if (shot) {
      const { head, tissue } = shot;
      const cells = motion.querySelectorAll("dd");
      cells[0].textContent = moment(track.peak);
      cells[1].textContent = `up to ${tissue.toFixed(1)} mm`;
      cells[2].textContent = moment(track.release);
      cells[3].textContent = `${angle(head.turn)} at ${moment(head.turnAt)}`;
    }
  }

  function place(points: { x: number; y: number; shown: boolean }[]) {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < pins.children.length; i++) {
      const pin = pins.children[i] as HTMLElement,
        at = points[i];
      pin.hidden = !at?.shown;
      if (!at?.shown) continue;

      let x = at.x,
        y = at.y;
      for (let j = 0; j < 32 && placed.some((p) => Math.hypot(p.x - x, p.y - y) < 23); j++) {
        const r = 23 * (1 + Math.floor(j / 8));
        x = at.x + r * Math.cos((j * Math.PI) / 4);
        y = at.y + r * Math.sin((j * Math.PI) / 4);
      }
      placed.push({ x, y });
      pin.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      pin.style.setProperty("--line", Math.hypot(at.x - x, at.y - y) + "px");
      pin.style.setProperty("--angle", Math.atan2(at.y - y, at.x - x) + "rad");
    }
  }
  return {
    show,
    render,
    place,
    get open() {
      return !panel.hidden;
    },
    get anchors() {
      return pinned.map((f) => f.at!);
    },
  };
}

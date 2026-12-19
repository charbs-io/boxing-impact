import "./style.css";
import "./breakdown.css";
import faceURL from "./assets/face.bin.gz?url&inline";
import volURL from "./assets/volume.bin.gz?url&inline";
import { readFace, readVolume, unpack } from "../physics/model.ts";
import { countControls } from "./batch.ts";
import { Sequence, overlap, combination } from "./combo.ts";
import { sectionControls } from "./section.ts";
import { scene, type Live } from "./scene.ts";
import { findings, ocular, pallor, steadyEyes } from "./signs.ts";
import { examPanel } from "./exam.ts";
import { breakdown, headPath } from "./breakdown.ts";
import { impact, impactPhase, moment } from "./impact.ts";
import { demo } from "./demo.ts";
import { start, end, shots, smooth } from "../physics/solver.ts";
import { playbackCache } from "./cache.ts";
import { advance, drawBack, ramp, rampTravel, windup, windupTime } from "./playback.ts";
import { fresh } from "./damage.ts";
import { same, type Track, type Strike } from "./track.ts";
import { FightAudio } from "./audio.ts";
import { defaultPunch, defaultStrength, punches } from "../physics/motion.ts";
import { createStagger, rigid } from "./stagger.ts";

const glyphs: Record<string, string> = {
  settings:
    '<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.35"/><circle cx="15" cy="17" r="2.35"/>',
  close: "M5 5l14 14M19 5 5 19",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14",
  muted: "M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6",
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.25 4.25l2 2m11.5 11.5 2 2m0-15.5-2 2m-11.5 11.5-2 2"/>',
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  whole: '<circle cx="12" cy="12" r="9" fill="currentColor"/>',
  leftHalf: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  rightHalf: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.5"/>',
  auto: "M3 5l9 7-9 7zM13 5l9 7-9 7z",
  replay: "M4 5v5h5M4 10a8.5 8.5 0 1 1 1 7M11 9l4 3-4 3z",
  play: '<path d="M6 4.4a1 1 0 0 1 1.5-.9l12 7.6a1 1 0 0 1 0 1.8l-12 7.6a1 1 0 0 1-1.5-.9Z" fill="currentColor"/>',
  pause: '<path d="M7.8 5v14M16.2 5v14" stroke-width="4"/>',
  prev: "M5 5v14M19 5l-10 7 10 7z",
  next: "M19 5v14M5 5l10 7-10 7z",
  arrow: "M3 12h17M13 5l7 7-7 7",
  down: "m5 9 7 7 7-7",
  check: "m4 12 5 5L20 6",
  expand: "M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5",
  restore: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
  reset: "M4 4v6h6M4 10a8.2 8.2 0 1 1 1.4 7",
  cube: "M12 2 21 7v10l-9 5-9-5V7Zm0 20V12M3 7l9 5 9-5",
  orbit:
    '<ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-29 12 12)"/><path d="M18 15a7.2 7.2 0 0 1-12 .6M5 10a7.2 7.2 0 0 1 12-3"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  focus: '<circle cx="12" cy="12" r="4"/><path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5"/>',
  switch: "M4 7h16l-4-4M20 17H4l4 4",
  chart: "M3 3v18h18M4 16l4-11 3 10 5-6 5 3",
  contact: "M4 5v14M20 5v14M8 9l3 3-3 3m8-6-3 3 3 3",
  loop: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3",
  speed: "M4 18a10 10 0 1 1 16 0H4ZM12 14l4-5M5 12h1m6-6v1m6 5h1",
  lips: "M1.5 12C5 11 8 5 12 8c4-3 7 3 10.5 4C17 20 7 20 1.5 12Zm0 0c4 1 6-1 10.5 0 4.5-1 6.5 1 10.5 0",
  cheek:
    "M10 2c-2 1-4 4-4 7l-3 4 3 1 1 5c.2 2 3 2 6 2m5-2c2-4 4-9 1-14M7 8l2 1M13 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  nose: "M10 3c0 4-1 8-4 10-2 2-1 5 1 5 2.5 0 3 2 5 2s2.5-2 5-2c2 0 3-3 1-5M8 16h1m6 0h1",
  eye: '<path d="M1.5 12Q12-3 22.5 12 12 27 1.5 12Z"/><circle cx="12" cy="12" r="3.5"/>',
  ghost:
    '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 6l2-2m-2 7 5-6m-5 11 8-8m-8 13 9-9"/>',
  hidden: "M3 3l18 18M9 6q7-3 13 6l-3 3M5 9l-3 3q6 9 13 6",
  jab: "M5 12h14m-5-5 5 5-5 5",
  cross: "M2 17 21 8m-7-2 7 2-2 7M3 11l6-3",
  hook: "M4 17c1-10 8-11 16-9m-5-5 5 5-6 4",
  overhand: "M2 12c6-11 16-7 18 6m-6-3 6 4 2-7",
  uppercut: "M3 17c8 4 15-1 16-13m-6 4 6-4 3 6",
  jaw: "M4 5v6q0 2 2 4l4 5q2 2 4 0l4-5q2-2 2-4V5M8 10l1 3 3 3 3-3 1-3",
  pulse: "M2 12h4l2.5-7 4 14 2.5-7h7",
  film: "M4 4h16v16H4zM8 4v16m8-16v16M4 9h4m8 0h4M4 15h4m8 0h4",
};
const el = (id: string) => document.getElementById(id)!;
function icon(name: string) {
  const p = glyphs[name];
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (p[0] === "<" ? p : '<path d="' + p + '"/>') +
    "</svg>"
  );
}
for (const i of document.querySelectorAll<HTMLElement>("[data-icon]"))
  i.innerHTML = icon(i.dataset.icon!);
const timeline = el("timeline") as HTMLInputElement;
const play = el("punch");
const menus: HTMLElement[] = [];
function close() {
  menus.forEach((m) => m.setAttribute("aria-expanded", "false"));
}
function menu(btn: string, id: string, choices: string[], fn: (i: number) => void) {
  const b = el(btn),
    list = el(id);
  menus.push(b);
  b.setAttribute("aria-expanded", "false");
  b.setAttribute("aria-controls", id);
  if (!b.hasAttribute("aria-label")) b.setAttribute("aria-label", b.title);
  const radio = id !== "views";
  b.onclick = (event) => {
    const expanded = b.getAttribute("aria-expanded") === "true";
    close();
    if (!expanded) {
      b.setAttribute("aria-expanded", "true");
      if (event.detail === 0)
        (list.querySelector<HTMLElement>("[aria-checked=true]") ?? items[0]).focus();
    }
  };
  const items = choices.map((name, i) => {
    const item = document.createElement("button");
    item.innerHTML = name;
    item.setAttribute("role", radio ? "menuitemradio" : "menuitem");
    item.onclick = () => {
      fn(i);
      close();
      b.focus({ preventScroll: true });
    };
    list.append(item);
    return item;
  });
  const pick = b.parentElement!;
  pick.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && b.getAttribute("aria-expanded") === "true") {
      e.stopPropagation();
      e.preventDefault();
      close();
      b.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    if (b.getAttribute("aria-expanded") !== "true") {
      if (e.key === "Home" || e.key === "End") return;
      close();
      b.setAttribute("aria-expanded", "true");
    }
    e.stopPropagation();
    e.preventDefault();
    const available = items.filter((item) => item.offsetHeight > 0);
    const index = available.findIndex((item) => item === document.activeElement);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? available.length - 1
          : e.key === "ArrowUp"
            ? index < 0
              ? -1
              : index - 1
            : index + 1;
    available[(next + available.length) % available.length]?.focus();
  });
  pick.addEventListener("focusout", (event) => {
    if (!event.relatedTarget || pick.contains(event.relatedTarget as Node)) return;
    b.setAttribute("aria-expanded", "false");
  });
  return (i: number) =>
    items.forEach((b, j) => {
      b.setAttribute("aria-checked", String(i === j));
      b.innerHTML = choices[j] + (i === j ? icon("check") : "");
    });
}
document.addEventListener("pointerdown", (e) => {
  if (!(e.target as HTMLElement).closest(".pick")) close();
});

const hairStrike: Strike = { type: 3, shot: 3, side: -1, strength: 95 };
function openingStrike(hash: string): Strike {
  if (hash === "#hair") return hairStrike;
  let strength = hash === "#flurry" ? 95 : defaultStrength;
  if (hash === "#recoil" || hash === "#deformation") {
    const value = Number(new URLSearchParams(location.search).get("strength"));
    if (value >= 10 && value <= 100 && value % 5 === 0) strength = value;
  }
  return {
    shot:
      !hash || ["#demo", "#breakdown", "#deformation", "#recoil", "#fracture"].includes(hash)
        ? 1
        : 0,
    side: 1,
    type: defaultPunch,
    strength,
    guard: !["#tissue", "#muscles", "#skull", "#vessels", "#deep-fat", "#fracture"].includes(hash),
  };
}
const initial = openingStrike(location.hash);
async function init() {
  const [face, vol] = await Promise.all([
    unpack(faceURL).then(readFace),
    unpack(volURL).then(readVolume),
  ]);

  const canvas = el("sculpt") as HTMLCanvasElement;
  const sound = new FightAudio();
  let dirty = true,
    playing = false,
    loop = false,
    auto = false,
    rate = 0.05,
    ms = start,
    last = 0;
  const world = await scene(canvas, face, vol, () => (dirty = true));
  const cache = playbackCache(vol, world.rig);
  let track = await new Promise<Track>((resolve) => {
    const off = cache.subscribe((t) => {
      off();
      resolve(t);
    });
    cache.request(initial);
  });
  let strike = { ...initial },
    base = fresh(),
    loading = false;
  let pendingPeak = false;
  let portrait = !location.hash,
    collecting = false;
  let prevShown = -Infinity,
    mode = 0,
    look = 0;
  const sequence = new Sequence();
  let manual: Strike = strike;
  let keepPair = false,
    round = 0;
  let incoming: { track: Track; ms: number } | undefined;
  let selectedSpeed = false;
  let deferred = 0,
    manualCount = 0;
  const batch = countControls(menus, close, startBatch);
  const power = el("strength") as HTMLInputElement;
  const damage = el("damage") as HTMLInputElement;
  const later = el("later") as HTMLInputElement;
  const spray = el("spray") as HTMLInputElement;
  const adaptive = el("adaptive") as HTMLInputElement;
  const band = el("band"),
    phase = el("phase"),
    time = el("time");
  const panel = el("panel") as HTMLDialogElement;
  const app = el("app");

  let review: { at: number; mode: number; rate: number; skin: number } | undefined;
  let pendingReview = false;
  let pendingMoment = -1;
  let guides = false;
  const trace = headPath(world.project);
  function setGuides(on: boolean) {
    guides = on;
    world.contactMap(on && !app.classList.contains("clean"));
  }
  function clean(on = !app.classList.contains("clean")) {
    app.classList.toggle("clean", on);
    setGuides(guides);
  }
  const study = breakdown({
    seek,
    replay,
    toggle: toggleReview,
    guides(on) {
      setGuides(on);
      updateStudy();
    },
    compare(index) {
      if (!review || !damage.checked) return;
      review.skin = index;
      appearance(look);
    },
  });
  const exam = examPanel(icon, () => {
    prevShown = -Infinity;
    sync(true);
  });
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let gazeX = 0,
    gazeY = 0,
    trackX = 0,
    trackY = 0,
    idleTime = 0,
    idleUpdate = 0,
    blink = 0,
    idleMix = 0;

  const stagger = createStagger();

  let staggerShown = 0;
  let leaving: number[] | undefined;
  let pendingDemo = false;

  let windupElapsed = 0,
    armed = false;
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons || e.pointerType === "touch") return;
    trackX = (e.clientX / canvas.clientWidth - 0.5) * 0.34;
    trackY = (e.clientY / canvas.clientHeight - 0.5) * 0.21;
  });
  canvas.addEventListener("pointerleave", () => {
    trackX = trackY = 0;
  });
  const anatomy = sectionControls(
    world,
    (guard) => {
      sequence.guard = guard;

      stage({ ...strike, guard }, ms, playing, false, false);
    },
    (pattern, side) => {
      if (el("stable").getAttribute("aria-pressed") !== "true") el("stable").click();
      if (!selectedSpeed) setSpeed(rates.indexOf(0.01));
      visibility(2);
      if (pattern === 5) seek(start);
      else if (loading) {
        playing = false;
        pendingPeak = true;
      } else seek(Math.max(ms, track.peak + 1));
      world.view("fracture", side, pattern);
    },
  );
  function showInterval() {
    const { peak, release } = track;
    el("duration").textContent = loading ? "…" : release + " ms";
    band.style.width = (release * 100) / (end - start) + "%";
    band.style.setProperty("--peak", (peak * 100) / release + "%");
    band.style.visibility = loading ? "hidden" : "visible";
  }
  function powerLabel() {
    el("percent").textContent = power.value + "%";
    power.setAttribute("aria-valuetext", power.value + " percent");
    power.style.setProperty("--value", (100 * (+power.value - 10)) / 90 + "%");
  }
  function settings() {
    anatomy.setGuard(strike.guard !== false);
    power.value = String(strike.strength);
    powerLabel();
    const name = punches[strike.type].name;
    el("type").querySelector("i")!.innerHTML = icon(name.toLowerCase());
    el("type").querySelector("span")!.textContent = name;
    el("type").setAttribute("aria-label", "Punch type, " + name);
    typeMenu(strike.type);
    const side = strike.side === 1 ? "Right" : "Left";
    app.dataset.hand = side.toLowerCase();
    el("side").querySelector("span")!.textContent = side;
    el("side").setAttribute("aria-label", side + " side, switch side");
    targets.forEach((b, j) => b.setAttribute("aria-pressed", String(j === strike.shot)));
    showInterval();
  }
  function adapt() {
    world.quality.playback(playing && adaptive.checked, rate >= 0.5);
  }
  adaptive.onchange = adapt;
  const lens = el("lens") as HTMLInputElement;
  lens.onchange = () => world.lens(lens.checked);
  function controls() {
    adapt();
    const label = playing
      ? "Pause"
      : review && ms >= end
        ? "Replay"
        : !review && (ms === start || ms >= end)
          ? "Punch"
          : "Play";
    play.innerHTML = icon(playing ? "pause" : "play") + "<span>" + label + "</span>";
    el("auto").setAttribute("aria-pressed", String(auto));
    batch.caption(auto, sequence);
    el("loop").setAttribute("aria-pressed", String(loop));
    app.classList.toggle("running", playing);
    app.classList.toggle("waiting", loading);
    updateStudy();
  }
  const stable = () => el("stable").getAttribute("aria-pressed") === "true";
  function updateStudy() {
    const finished = ms >= end && !loading && !playing;
    study.update(track, ms, finished, review?.skin ?? 1, stable(), skinHidden());
  }
  function skinHidden() {
    if (!damage.checked) return "Skin effects are off in Settings.";
    return look === 2 ? "Switch from Clay to Arena or Studio to compare skin colour." : "";
  }
  function replaceText(node: HTMLElement, value: string) {
    if (node.textContent !== value) node.textContent = value;
  }
  let displayedHits = -1;
  function sync(idle = false) {
    if (loading || (!idle && prevShown === ms)) return;
    if (!idle && collecting) {
      base = { ...base };
      collecting = false;
    }
    if (ms !== start || auto || loop) portrait = false;
    const t = Math.round(ms);
    prevShown = ms;
    const f: Live = { ...track.sample(ms) };
    if (idleMix > 0) {
      const w = idleMix * (1 - smooth(start, start + 25, ms));

      const phase = idleTime % 7.43;
      const glance = (a: number, b: number) =>
        smooth(a, a + 0.048, phase) * (1 - smooth(b, b + 0.061, phase));
      const watch = glance(1.52, 1.94) + 0.67 * glance(5.26, 6.11);
      f.gazeY += w * (gazeX + 0.009 * Math.sin(idleTime * 3.1) + f.side * 0.076 * watch);
      f.gazeX += w * (gazeY + 0.005 * Math.cos(idleTime * 2.2) + 0.042 * watch);
      f.blinkL += w * blink * (1 - f.blinkL);
      f.blinkR += w * blink * (1 - f.blinkR);
      f.brace += w * 0.046 * (1 + Math.sin(idleTime * 1.52));
      const lift = Math.sin(idleTime * 1.9) * w;
      f.head = [0, lift * 1.16, 0.46 * lift];
      f.body = [0, lift * 2.67, 0.49 * lift];
      f.center = [
        f.center[0],
        f.center[1] + w * 3.1 * Math.sin(2.38 * idleTime),
        f.center[2] + lift * 1.8,
      ];
    }
    if (stagger.live && !world.inspecting) stagger.pose(f, ms, track, base.count);
    const drawn = windupElapsed ? windup(windupElapsed, ms) : 0;
    if (drawn > 0) drawBack(f, track.strike, drawn);
    if (!world.inspecting) {
      const swollen = (i: number) => 0.8 * (1 - Math.exp(-0.62 * base.trauma[6 + i]));
      f.eyes = ocular(stagger.daze, stagger.wander, stagger.lean, 1 - Math.exp(-base.count / 13), [
        swollen(0),
        swollen(1),
      ]);
      f.pallor = pallor(stagger.daze);
    }
    const swap = auto && !sequence.last && sequence.step(1).strike.side !== strike.side;
    const handoff = swap ? 2 : auto || keepPair ? 1 : 0;
    world.pose(f, track, ms, base, handoff, auto ? sequence.end : end);
    anatomy.update();
    if (exam.open) {
      const reason = skinHidden();
      const changes = reason
        ? []
        : findings(world.injuries, {
            daze: stagger.daze,
            eyes: f.eyes ?? steadyEyes(),
            pallor: f.pallor ?? 0,
          });
      exam.render(changes, track, ms, reason);
    }
    if (idle) return;
    updateStudy();
    const contact = f.load > 0.03;
    replaceText(phase, impactPhase(track, t));
    phase.parentElement!.classList.toggle("hitting", contact);
    replaceText(time, moment(t));
    if (tour.running) replaceText(el("demoTime"), moment(t));
    if (timeline.valueAsNumber !== t) timeline.valueAsNumber = t;
    timeline.parentElement!.style.setProperty("--play", (100 * (ms - start)) / (end - start) + "%");
    const hits = base.count + Number(ms >= track.peak);
    if (displayedHits !== hits) {
      const value = hits + (hits === 1 ? " hit" : " hits");
      el("hits").textContent = value;
      el("fresh").setAttribute("aria-label", "Reset damage, " + value);
      displayedHits = hits;
    }
  }

  function hurt() {
    let load = 0;
    for (const v of base.trauma) load += v;
    return 1 - Math.exp(-load / 6.5);
  }
  function steady() {
    stagger.steady();
    leaving = undefined;
    windupElapsed = 0;
    armed = false;
  }

  function arm() {
    windupElapsed = 0;
    armed =
      !review && !reduced.matches && !loop && !world.inspecting && (rate === 0 || rate >= 0.25);
  }
  function knock() {
    if (review || tour.running || reduced.matches) return;
    stagger.knock(track, hurt());
    if (stagger.shock > 0.5) sound.stun(stagger.shock);
  }
  function advanceBody(from: number, to: number) {
    if (from < 0 && to >= 0) {
      if (stagger.live) stagger.step(-from * 0.001, hurt());
      knock();
      from = 0;
    }
    if (!stagger.live) return;
    if (from < end) stagger.step((Math.min(end, to) - from) * 0.001, hurt());
    if (to > end) stagger.step((to - Math.max(end, from)) * 0.001, hurt(), track.at(end));
  }
  function reeling(dt: number) {
    if (
      !stagger.live ||
      (ms > start && ms < end) ||
      world.inspecting ||
      app.classList.contains("detail") ||
      panel.open
    )
      return;
    stagger.step(dt * 0.001, hurt(), ms >= end ? track.at(end) : undefined);
    staggerShown += dt;
    if (staggerShown < 15) return;
    staggerShown = 0;
    sync(true);
  }
  let handover:
    | {
        previous: Track;
        source: typeof base;
        at: number;
        look: string;
        track: Track;
        base: typeof base;
      }
    | undefined;
  function ahead() {
    const plan: Strike[] = [];
    if (auto)
      for (let i = 1; i <= 4 && i + sequence.index < sequence.count; i++)
        plan.push(sequence.step(i).strike);
    return plan;
  }
  function warmRound() {
    if (auto || loading || playing || !cache.concurrent || navigator.hardwareConcurrency < 4)
      return;

    const input = keepPair ? manual : strike;
    const preview = Array.from(
      { length: Math.min(batch.length, 3) },
      (_, i) =>
        combination(i, input.strength, input.side, strike.guard !== false, round, batch.pace)
          .strike,
    );
    cache.request(strike, preview);
    world.warm();
  }
  el("count").addEventListener("click", warmRound);
  function prepareJoin() {
    if (loading || !auto || sequence.last || !playing) return;
    const wanted = sequence.step(1).strike;
    const next = cache.peek(wanted);
    if (
      !next ||
      (handover?.previous === track &&
        same(handover.track.strike, wanted) &&
        handover.look === world.wetState)
    )
      return;
    const at = sequence.end;
    const joined = overlap(next, track, at);
    const history = world.nextHit(track, base, at);
    handover = {
      previous: track,
      source: base,
      at,
      look: world.wetState,
      track: joined,
      base: history,
    };
    world.anticipate(joined, history);
  }
  function preload() {
    if (auto && !loading) {
      cache.request(strike, ahead());
      prepareJoin();
    }
  }
  function readyTrack() {
    const current = cache.peek(strike);
    if (!current) return;

    if (
      auto &&
      sequence.index === 0 &&
      rate >= 0.5 &&
      cache.concurrent > 1 &&
      ahead()
        .slice(0, cache.concurrent - 1)
        .some((s) => !cache.peek(s))
    )
      return;
    return current;
  }
  function install(next: Track) {
    track = incoming ? overlap(next, incoming.track, incoming.ms) : next;
    incoming = undefined;
    loading = false;
    if (leaving) {
      stagger.carryOver(leaving, rigid(track.sample(ms)));
      leaving = undefined;
    }
    if (pendingPeak) {
      ms = track.peak;
      pendingPeak = false;
    } else if (review && pendingMoment >= 0) {
      ms = impact(track).times[pendingMoment];
    }
    pendingMoment = -1;
    prevShown = -Infinity;
    last = performance.now();
    settings();
    controls();
    sync();
    preload();
    if (pendingDemo) startDemo();
    else if (pendingReview) toggleReview();
  }
  cache.subscribe(() => {
    if (loading) {
      const ready = readyTrack();
      if (ready) install(ready);
    } else prepareJoin();
  });
  function stage(
    next: Strike,
    t: number,
    on: boolean,
    addHit: boolean,
    retarget = true,
    joining = false,
  ) {
    if (!joining) deferred = 0;

    if (review && !playing && !loading) pendingMoment = impact(track).times.indexOf(t);
    const ready =
      joining &&
      handover &&
      handover.previous === track &&
      handover.source === base &&
      handover.at === ms &&
      handover.look === world.wetState &&
      same(handover.track.strike, next)
        ? handover
        : undefined;
    handover = undefined;
    incoming = joining && !ready ? { track, ms } : undefined;

    if (!reduced.matches && !joining && !loading && addHit && t === start && ms > start)
      leaving = rigid(track.sample(ms));
    if (ready) base = ready.base;
    else if (!loading && addHit && ms >= track.peak) base = world.nextHit(track, base, ms);
    if (retarget && (next.shot !== strike.shot || strike.side !== next.side))
      world.retarget(next.shot, next.side);
    strike = next;
    ms = t;
    playing = on;
    idleMix = 0;
    cache.request(next, ahead());
    const stored = ready?.track ?? readyTrack();
    if (stored) install(stored);
    else {
      loading = true;
      settings();
      controls();
      phase.textContent = "Preparing";
    }
  }
  function playPause() {
    pendingPeak = false;
    if (playing) {
      playing = false;
    } else if (review && ms >= end) {
      return replay();
    } else if (ms >= (auto ? sequence.end : end)) {
      if (auto && !sequence.last) nextPunch();
      else {
        auto = false;
        keepPair = false;
        stage({ ...strike, take: 1 + ((++manualCount * 4451) % 65534) }, start, true, true);
        arm();
      }
      return;
    } else {
      playing = true;
      if (ms === start) arm();
    }
    last = performance.now();
    controls();
    sync();
    preload();
  }
  function seek(t: number, stop = -1) {
    deferred = 0;
    pendingMoment = loading ? stop : -1;
    pendingReview = pendingPeak = false;
    ms = Math.max(start, Math.min(end, Math.round(t)));
    playing = false;
    idleMix = 0;
    steady();
    prevShown = -Infinity;
    controls();
    sync();
    if (review && ms < end && review.skin !== 1) {
      review.skin = 1;
      appearance(look);
    }
  }
  function replay() {
    if (loading) return;
    auto = false;

    ms = start;
    deferred = idleMix = 0;
    steady();
    portrait = false;
    if (review && review.skin !== 1) {
      review.skin = 1;
      appearance(look);
    }
    playing = true;
    last = performance.now();
    prevShown = -Infinity;
    controls();
    sync();
  }
  function select(next: Strike) {
    if (same(next, strike)) return;
    auto = keepPair = false;
    const restart = !review && (playing || ms >= end);
    stage(next, restart ? start : ms, playing, restart);
  }
  const typeMenu = menu(
    "type",
    "types",
    punches.map((p) => p.name),
    (type) => select({ ...strike, type }),
  );
  const targets = shots.map(({ name }, i) => {
    const b = document.createElement("button");
    b.innerHTML = "<i>" + icon(name.toLowerCase()) + "</i><span>" + name + "</span>";
    b.title = name + " (" + (i + 1) + ")";
    b.setAttribute("aria-label", name);
    b.onclick = () => select({ ...strike, shot: i });
    el("targets").appendChild(b);
    return b;
  });
  const vis = menu("glove", "visibility", ["Solid", "Ghost", "Hidden"], visibility);
  function visibility(i: number) {
    mode = i;
    world.setGlove(i);
    vis(i);
    el("glove").querySelector("i")!.innerHTML = icon(["eye", "ghost", "hidden"][i]);
    el("glove").querySelector("span")!.textContent = ["Glove", "Ghost", "Hidden"][i];
  }
  const looks = ["Arena", "Studio", "Clay"];
  const lookMenu = menu("look", "looks", looks, appearance);
  function appearance(i: number) {
    look = i;
    later.disabled = !damage.checked || !!review;
    world.appearance(
      i,
      damage.checked && review?.skin !== 0,
      spray.checked,
      review ? review.skin === 2 : later.checked,
    );
    if (exam.open) sync(true);
    updateStudy();
    lookMenu(i);
    el("look").querySelector("span")!.textContent = looks[i];
    el("look").querySelector("i")!.innerHTML = icon(["sun", "focus", "cube"][i]);
  }
  later.onchange = damage.onchange = spray.onchange = () => appearance(look);
  const expressions = el("expressions") as HTMLInputElement;
  let compareTimer = 0;
  function useExpressions(on: boolean) {
    expressions.checked = on;
    el("captured").setAttribute("aria-pressed", String(on));
    el("original").setAttribute("aria-pressed", String(!on));
    world.expressions(on);
    anatomy.update();
    preload();
    if (!panel.open && !app.classList.contains("reacting")) {
      app.classList.add("comparing");
      clearTimeout(compareTimer);
      compareTimer = window.setTimeout(() => app.classList.remove("comparing"), 1600);
    }
  }
  expressions.onchange = () => useExpressions(expressions.checked);
  el("original").onclick = () => useExpressions(false);
  el("captured").onclick = () => useExpressions(true);
  const rates = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 0];
  function setSpeed(i: number) {
    rate = rates[i];
    adapt();
    speed(i);
    el("speed").querySelector("span")!.textContent = rate === 0 ? "Ramp" : rate + "×";
    el("speed").setAttribute(
      "aria-label",
      "Playback speed, " + (rate === 0 ? "impact ramp" : rate + "×"),
    );
  }
  const speed = menu(
    "speed",
    "speeds",
    rates.map((r) => (r === 1 ? "1× · Normal" : r === 0 ? "Impact ramp" : r + "×")),
    (i) => {
      if (!review) selectedSpeed = true;
      setSpeed(i);
    },
  );
  function showRecoil(view: string) {
    if (el("stable").getAttribute("aria-pressed") === "true") el("stable").click();
    world.view(view, strike.side, strike.shot);
  }
  function inspect(hair = false, time = -8) {
    leaveReview();
    seek(time);
    setSpeed(rates.indexOf(0.01));
    visibility(1);
    if (hair && look === 2) appearance(0);
    if (el("stable").getAttribute("aria-pressed") !== "true") el("stable").click();
    world.view(hair ? "hair" : "detail", strike.side, strike.shot);
  }
  function isolateFace(time: number, compare = false) {
    leaveReview();
    seek(time);
    setSpeed(rates.indexOf(compare ? 0.05 : 0.025));
    visibility(2);
    if (el("stable").getAttribute("aria-pressed") !== "true") el("stable").click();
    world.view(compare ? "reaction" : "deformation", strike.side);
  }

  const views: [string, () => void, string?][] = [
    ["Three-quarter", () => world.view("home", strike.side)],
    ["Front", () => world.view("front", strike.side)],
    ["Left profile", () => world.view("left", strike.side)],
    ["Right profile", () => world.view("right", strike.side)],
    ["From below", () => world.view("below", strike.side)],
    ["Target close-up", () => world.view("detail", strike.side, strike.shot)],
    ["Inspect contact", () => inspect()],
    ["Hair & sweat", () => inspect(true)],
    ["Facial response", () => isolateFace(88, true)],
    ["Isolate face", () => isolateFace(ms)],
    ["Head and shoulders", () => showRecoil("bust")],
    ["Guided demo", () => el("demo").click(), "compact"],
    ["Ringside exam", () => el("examToggle").click(), "compact"],
    ["Hide controls", () => clean(true)],
    ["Stabilize head", () => el("stable").click(), "compact"],
    ["Replay punch", () => el("again").click(), "phone"],
    ["Loop replay", () => el("loop").click(), "phone"],
    ["Reset camera", () => el("reset").click(), "compact"],
  ];
  if (document.fullscreenEnabled) views.push(["Fullscreen", () => el("full").click(), "compact"]);
  menu(
    "camera",
    "views",
    views.map((v) => v[0]),
    (i) => views[i][1](),
  );
  views.forEach(([, , limit], i) => {
    if (limit) el("views").children[i].classList.add(limit);
  });
  function toggleSound() {
    sound.toggle();
    el("sound").innerHTML = icon(sound.enabled ? "sound" : "muted");
    el("sound").setAttribute("aria-pressed", String(sound.enabled));
  }
  el("sound").onclick = toggleSound;
  el("help").onclick = () => {
    if (playing) playPause();
    panel.showModal();
  };
  panel.addEventListener("click", (e) => {
    const box = panel.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      panel.close();
  });
  el("reveal").onclick = () => clean(false);
  el("stable").onclick = () => {
    const on = el("stable").getAttribute("aria-pressed") !== "true";
    world.lock(on);
    el("stable").setAttribute("aria-pressed", String(on));
    el("stable").title = on ? "Show head recoil (T)" : "Stabilize head (T)";
    updateStudy();
  };
  el("reset").onclick = () => showRecoil("home");
  function toPeak() {
    if (loading) {
      playing = false;
      pendingPeak = true;
      controls();
    } else seek(track.peak);
  }
  function leaveReview(restore = false) {
    pendingReview = false;
    if (!review) return;
    const prior = review;
    review = undefined;
    study.show(false);
    if (restore) seek(prior.at);
    else seek(ms);
    visibility(prior.mode);
    setSpeed(rates.indexOf(prior.rate));
    appearance(look);
  }
  function toggleReview() {
    if (review) {
      leaveReview(true);
      el("review").focus({ preventScroll: true });
      return;
    }
    if (loading) {
      pendingReview = !pendingReview;
      return;
    }
    exam.show(false);
    anatomy.expand(false);
    if (world.inspecting) anatomy.set(0);
    auto = loop = false;
    review = { at: ms, mode, rate, skin: 1 };
    study.show(true);
    visibility(1);
    setSpeed(rates.indexOf(0.05));
    toPeak();
    appearance(look);
  }
  el("contact").onclick = toPeak;
  el("review").onclick = toggleReview;
  el("anatomy").addEventListener(
    "click",
    () => {
      leaveReview();
      exam.show(false);
    },
    true,
  );
  el("examToggle").addEventListener(
    "click",
    () => {
      leaveReview();
      anatomy.escape();
      if (world.inspecting) anatomy.set(0);
    },
    true,
  );
  el("side").onclick = () => select({ ...strike, side: -strike.side });
  el("loop").onclick = () => {
    loop = !loop;
    auto = false;
    prevShown = -Infinity;
    if (loop && !playing) replay();
    controls();
    sync();
  };
  function nextPunch(overshoot = 0) {
    const next = sequence.next();

    const elapsed = Math.min(29, overshoot);
    deferred += overshoot - elapsed;
    stage(next, start + elapsed, true, true, false, true);
  }
  function startBatch() {
    leaveReview(true);
    pendingPeak = false;
    loop = false;

    if (!keepPair) manual = strike;
    const settings = { ...manual, guard: strike.guard };
    auto = keepPair = true;
    if (!selectedSpeed) setSpeed(rates.indexOf(1));
    world.warm();
    const next = sequence.start(settings, batch.length, round++, batch.pace);
    stage(next, start, true, true, false);
    arm();
  }
  el("auto").onclick = () => {
    if (auto) {
      auto = false;
      playing = false;
      prevShown = -Infinity;
      controls();
      sync();
    } else startBatch();
  };
  el("fresh").onclick = () => {
    leaveReview();
    const next = keepPair ? { ...manual, guard: strike.guard } : strike;
    pendingPeak = auto = loop = keepPair = false;
    base = fresh();
    steady();
    portrait = true;
    collecting = false;
    round = manualCount = 0;

    stage({ ...next, take: 0 }, start, false, false);
  };
  play.onclick = playPause;
  el("again").onclick = replay;
  el("prev").onclick = () => seek(ms - 1);
  el("next").onclick = () => seek(ms + 1);
  timeline.oninput = () => seek(+timeline.value);
  let timer = 0;
  const apply = () => {
    clearTimeout(timer);
    select({ ...strike, strength: +power.value });
  };
  power.oninput = () => {
    powerLabel();
    clearTimeout(timer);
    if (!playing) timer = window.setTimeout(apply, 145);
  };
  power.onchange = apply;
  el("full").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      clean();
    }
  };
  if (!document.fullscreenEnabled) el("full").hidden = true;
  document.onfullscreenchange = () => {
    el("full").innerHTML = icon(document.fullscreenElement ? "restore" : "expand");
  };
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || panel.open || e.target instanceof HTMLSelectElement)
      return;
    const k = e.key.toLowerCase();
    if (
      e.target === power &&
      ["arrowleft", "arrowright", "arrowup", "arrowdown", "home", "end"].includes(k)
    )
      return;
    if (k === "escape") {
      pendingPeak = pendingReview = false;
      if (review && !app.classList.contains("clean")) return toggleReview();
      close();
      anatomy.escape();
      clean(false);
      return;
    }
    if (
      document.activeElement?.closest(".menu") &&
      [" ", "home", "end", "arrowleft", "arrowright"].includes(k)
    )
      return;
    if (k === " ") {
      if (!e.repeat) playPause();
    } else if (k === "arrowleft" || k === ",") seek(ms - (e.shiftKey ? 10 : 1));
    else if (k === "arrowright" || k === ".") seek(ms + (e.shiftKey ? 10 : 1));
    else if (k === "home") seek(start);
    else if (k === "end") seek(end);
    else if (k === "h") clean();
    else if (k === "i") inspect();
    else if (k === "w") inspect(true);
    else if (k === "b") {
      leaveReview();
      exam.show(false);
      anatomy.toggle();
    } else if (k === "c") toPeak();
    else if (k === "u") anatomy.toggleGuard();
    else if (k === "g") visibility((mode + 1) % 3);
    else if (k === "v") appearance((look + 1) % looks.length);
    else if (k === "+" || k === "=") world.zoom(0.83);
    else if (k === "-") world.zoom(1.2);
    else if (/^[1-5]$/.test(k)) select({ ...strike, shot: +k - 1 });
    else {
      const btn = (
        {
          k: "review",
          d: "examToggle",
          e: "expressions",
          s: "side",
          l: "loop",
          r: "reset",
          f: "full",
          t: "stable",
          n: "fresh",
          o: "demo",
          p: "again",
          a: "auto",
          m: "sound",
          "?": "help",
        } as Record<string, string>
      )[k];
      if (!btn) return;
      if (!e.repeat) el(btn).click();
    }
    e.preventDefault();
  });

  const caption = el("caption");
  const boneStudy = el("boneStudy") as HTMLSelectElement;
  let beforeTour: { mode: number; rate: number; look: number; stable: boolean; study: number };
  const tour = demo(
    (cue) => {
      caption.hidden = false;
      caption.querySelector("strong")!.textContent = cue.title;
      caption.querySelector("span")!.textContent = cue.note;
      caption.style.animation = "none";
      void caption.offsetWidth;
      caption.style.animation = "";
      visibility(cue.glove ?? 1);
      if (cue.layer || world.inspecting) anatomy.set(cue.layer ?? 0, strike.side);
      setGuides(!!cue.guides);
      world.appearance(look, damage.checked && cue.skin !== 0, spray.checked, cue.skin === 2);
      seek(cue.from);
      if (cue.skin === 0) replaceText(el("demoTime"), "Reference");
      if (cue.skin === 2) replaceText(el("demoTime"), "Later");
      if (cue.to !== undefined) {
        setSpeed(rates.indexOf(cue.rate!));
        playPause();
      }
    },
    () => {
      app.classList.remove("touring");
      el("stopDemo").hidden = caption.hidden = true;
      setGuides(false);
      anatomy.set(0, strike.side);
      anatomy.study(beforeTour.study);
      if (beforeTour.stable !== stable()) el("stable").click();
      visibility(beforeTour.mode);
      setSpeed(rates.indexOf(beforeTour.rate));
      appearance(beforeTour.look);
      seek(ms);
    },
  );
  function startDemo() {
    if (tour.running) return;
    if (loading) {
      pendingReview = false;
      pendingDemo = true;
      return;
    }
    pendingDemo = false;
    leaveReview();
    beforeTour = { mode, rate, look, stable: stable(), study: +boneStudy.value };
    auto = loop = portrait = false;
    clean(false);
    exam.show(false);
    anatomy.escape();
    anatomy.set(0, strike.side);
    anatomy.study(0);
    showRecoil("home");
    if (look === 2) appearance(0);
    app.classList.add("touring");
    el("stopDemo").hidden = false;
    tour.start(track, damage.checked, reduced.matches);
  }
  el("demo").onclick = startDemo;
  function stopDemo() {
    pendingDemo = false;
    tour.stop();
  }
  el("stopDemo").onclick = stopDemo;

  window.addEventListener(
    "keydown",
    (e) => {
      if ((!tour.running && !pendingDemo) || e.metaKey || e.ctrlKey || e.altKey) return;
      stopDemo();
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
  canvas.addEventListener("pointerdown", stopDemo);
  function idle(dt: number) {
    if (
      !portrait ||
      reduced.matches ||
      ms !== start ||
      world.inspecting ||
      app.classList.contains("detail") ||
      panel.open
    )
      return;
    idleTime += dt * 0.001;
    idleUpdate += dt;
    if (idleUpdate < 30) return;
    const drops = world.settle(idleUpdate);
    if (drops) {
      base.runoff = drops;
      collecting = true;
    }
    const alpha = 1 - Math.exp(-idleUpdate * 0.014);
    gazeX += (trackX - gazeX) * alpha;
    gazeY += (trackY - gazeY) * alpha;
    idleMix = Math.min(1, idleMix + idleUpdate * 0.0034);
    const pulse = idleTime % 19.41;
    const eye = (at: number) =>
      smooth(at - 0.06, at, pulse) * (1 - smooth(at + 0.02, at + 0.153, pulse));
    blink = eye(3.87) + eye(7.29) + 0.68 * eye(7.61) + eye(12.35) + eye(16.13);
    idleUpdate = 0;
    sync(true);
  }

  function paint(shutter: number) {
    world.render(shutter);
    trace(track, ms, guides && !stable() && !world.inspecting);
    anatomy.locate();
    if (exam.open) exam.place(world.locate(exam.anchors));
  }
  function tick(now: number) {
    const dt = Math.min(60, Math.max(0, now - last));
    let shutterSpeed = 0;
    if (tour.running && !playing && !loading) tour.hold(dt);
    if (!loading && playing && armed) {
      windupElapsed += dt;
      if (windupElapsed >= windupTime) armed = false;
      sync(true);
    } else if (!loading && playing) {
      world.quality.observe(now - last);
      const prev = ms;
      const velocity =
        rate || (dt ? rampTravel(ms, dt, track.release) / dt : ramp(ms, track.release));
      shutterSpeed = velocity;
      const stop = auto ? sequence.end : tour.until;

      const next = advance(ms, dt * velocity, track.peak, rate ? deferred : 0);
      deferred = rate ? next.deferred : 0;
      ms = Math.min(stop, next.time);
      const swing = prev < -49 && ms >= -49,
        land = prev < 0 && ms >= 0;
      if (land) windupElapsed = 0;
      advanceBody(prev, ms);

      const heard = rate ? velocity : 0.6;
      if (sound.enabled && (swing || land)) {
        const move = {
          side: strike.side as -1 | 1,
          x: track.patch.center[0] * 4.6,
          weight: 0.76 + 0.5 * track.patch.value,
          outward: track.normal,
          approach: 0.082,
        };
        if (swing) sound.play("swing", Math.max(0.045, rate ? velocity : 1), move, 0);

        const open = base.flow.some((f) => f > 0.05) ? 0.45 : 0;
        const wet = Math.min(1, 0.22 + 0.045 * base.count + open);
        if (land)
          sound.play("land", Math.max(0.045, heard), move, Math.sin(base.count * 4.14), wet);
      }

      if (!(ms >= stop && auto && !loop && !sequence.last && handover)) sync();
      if (ms >= stop) {
        if (loop) replay();
        else if (auto && !sequence.last) nextPunch(next.time - stop);
        else {
          auto = false;
          playing = false;
          if (!review && !tour.running && !reduced.matches) stagger.settle(track, velocity);
          controls();
        }
      }
    } else if (!loading) {
      idle(dt);
      reeling(dt);
    }
    last = now;
    if (dirty) {
      dirty = false;
      paint(playing && !loading ? shutterSpeed : 0);
    }
    requestAnimationFrame(tick);
  }
  vis(0);

  setSpeed(rates.indexOf(reduced.matches ? rate : 0));
  settings();
  controls();
  sync();
  function preset() {
    pendingDemo = false;
    tour.stop();
    exam.show(false);
    leaveReview();
    steady();
    auto = loop = keepPair = false;
    pendingPeak = false;
    anatomy.resetFilters();
    const anatomyLink = [
      "#anatomy",
      "#tissue",
      "#muscles",
      "#skull",
      "#vessels",
      "#deep-fat",
    ].indexOf(location.hash);

    appearance(anatomyLink > 0 || location.hash === "#fracture" ? 1 : 0);
    const flurry = location.hash === "#flurry";
    if (location.hash === "#combo" || flurry) {
      strike = openingStrike(location.hash);
      round = 0;
      base = fresh();
      ms = start;
      anatomy.set(0, 1);
      anatomy.expand(false);
      showRecoil("front");
      visibility(0);
      batch.tempo(flurry ? 2 : 1);
      batch.change(flurry ? 8 : 6);
      setSpeed(rates.indexOf(1));
      startBatch();
      return;
    }

    if (
      ["#fracture", "#reaction", "#deformation", "#recoil"].includes(location.hash) ||
      anatomyLink >= 0
    ) {
      base = fresh();
      round = manualCount = 0;
      portrait = collecting = false;
      stage(openingStrike(location.hash), start, false, false, false);
      setSpeed(rates.indexOf(0.01));
    }
    if (location.hash === "#fracture") {
      anatomy.set(3, 0);
      anatomy.study(3, true);
      anatomy.expand(innerWidth > 940 && innerHeight > 585);
      return;
    }
    if (anatomyLink >= 0) {
      anatomy.set(anatomyLink || 2, anatomyLink === 0 ? 1 : 0);
      if (anatomyLink === 3) anatomy.study(1);
      anatomy.expand(innerWidth > 940 && innerHeight > 570);
      world.view(anatomyLink === 3 ? "home" : "front", strike.side);
      setSpeed(rates.indexOf(0.01));
      visibility(1);
      if (el("stable").getAttribute("aria-pressed") !== "true") el("stable").click();
      if (anatomyLink === 0 && loading) pendingPeak = true;
      else seek(anatomyLink === 0 ? track.peak : start);
      return;
    }
    anatomy.set(0, 1);
    anatomy.expand(false);
    if (location.hash === "#breakdown") {
      base = fresh();
      portrait = collecting = false;
      showRecoil("home");
      visibility(0);
      stage(openingStrike(location.hash), start, false, false);
      return toggleReview();
    }
    if (location.hash === "#reaction") {
      if (!expressions.checked) useExpressions(true);
      return isolateFace(88, true);
    }
    if (location.hash === "#deformation" || location.hash === "#recoil") {
      if (!expressions.checked) useExpressions(true);
      const locked = location.hash === "#deformation";
      const fallback = locked ? 20 : 8;
      const at = Number(new URLSearchParams(location.search).get("ms") || fallback);
      const time = Number.isInteger(at) && at >= start && at <= end ? at : fallback;
      if (locked) return isolateFace(time);
      seek(time);
      setSpeed(rates.indexOf(0.05));
      visibility(0);
      return showRecoil("home");
    }
    if (location.hash === "#inspect") return inspect();
    if (location.hash === "#hair") {
      const hair = { ...hairStrike, guard: strike.guard };
      if (!same(strike, hair)) {
        stage(hair, 36, false, false);
      }
      return inspect(true, 36);
    }
    const type = punches.findIndex((p) => "#" + p.name.toLowerCase() === location.hash);
    if (type >= 0) {
      stage({ shot: 1, side: 1, type, strength: 90, guard: strike.guard }, -24, false, false);
      showRecoil("home");
      setSpeed(rates.indexOf(0.05));
      visibility(1);
    } else {
      showRecoil("home");
      visibility(0);
      seek(start);
      if (location.hash === "#demo") startDemo();
    }
  }
  preset();
  window.addEventListener("hashchange", preset);
  world.render();
  dirty = false;
  el("status").remove();
  if (!location.hash)
    window.setTimeout(() => {
      if (ms === start && !world.inspecting) warmRound();
    }, 520);
  last = performance.now();
  requestAnimationFrame(tick);
}
init().catch((e) => {
  console.error(e);
  el("status").textContent =
    "Unable to load the scene. Use a browser with WebGL 2 and hardware acceleration.";
});

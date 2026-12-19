import { examples } from "./fracture.ts";
import type { scene } from "./scene.ts";
import { layers, softLayers } from "./anatomy.ts";
const el = (id: string) => document.getElementById(id)!;
const toggle = (node: HTMLElement, on: boolean) => node.setAttribute("aria-pressed", String(on));

export function sectionControls(
  world: Awaited<ReturnType<typeof scene>>,
  changeGuard: (on: boolean) => void,
  focusPattern: (pattern: number, side: number) => void,
) {
  let level = 0,
    previous = 2,
    half = 1,
    present = -1;
  let network = 0;
  const mode = el("boneStudy") as HTMLSelectElement;
  const inspect = el("inspectPattern") as HTMLButtonElement;
  const status = el("studyStatus");
  for (const [i, label] of examples.entries()) mode.add(new Option(label, String(i)));
  mode.value = "1";
  function describe() {
    if (level !== 3) return;
    const { pattern, amount, side } = world.example;
    const text =
      +mode.value === 0
        ? "Intact reference."
        : +mode.value === 5
          ? "Linear fracture of the frontal bone. Standalone illustration."
          : +mode.value === 1
            ? pattern && amount > 0
              ? examples[pattern] +
                (pattern === 2 ? "" : side > 0 ? " · Left" : " · Right") +
                " · Illustrative only."
              : "Intact. Repeat contact can reveal a staged example. No injury prediction."
            : "Illustration timed to contact. Scrub to compare with the intact bone.";
    if (status.textContent !== text) status.textContent = text;
    inspect.disabled = !pattern;
  }
  function focus() {
    const { pattern, side } = world.example;
    if (!pattern) return;
    if (half && side !== half) set(level, 0);
    focusPattern(pattern, side);
    if (compact.matches) expand(false);
  }
  function study(value: number, detail = false) {
    mode.value = String(value);
    world.study(value);
    update();
    if (detail && value > 1) focus();
  }
  mode.onchange = () => {
    study(+mode.value, +mode.value > 1);
    if (+mode.value <= 1) world.view("front");
    mode.blur();
  };
  inspect.onclick = focus;
  const context = el("vascularContext") as HTMLInputElement;
  const list = el("findPart") as HTMLSelectElement;
  const button = el("anatomy"),
    popup = el("layers"),
    box = el("profile");
  const compact = matchMedia("(max-width: 940px), (max-height:570px)");
  const singlePane = matchMedia("(max-width: 940px), (max-height: 613px)");
  const guard = [el("upperGuard"), el("guardSetting")] as HTMLInputElement[];
  const canvas = el("sculpt");
  const pin = el("pin"),
    solo = el("isolate");
  const line = el("shiftLine"),
    tip = el("selectedPoint"),
    origin = el("restPoint");
  function locate() {
    const screen = box.hidden ? null : world.locator();
    if (!screen) {
      pin.hidden = true;
      return;
    }
    const w = canvas.clientWidth / 2,
      h = canvas.clientHeight / 2;
    const x1 = (1 + screen.origin.x) * w,
      y1 = (1 - screen.origin.y) * h;
    const x2 = (1 + screen.tip.x) * w,
      y2 = (1 - screen.tip.y) * h;
    pin.hidden = false;
    for (const [key, value] of Object.entries({ x1, y1, x2, y2 }))
      line.setAttribute(key, value.toFixed(2));
    origin.setAttribute("cx", String(x1));
    origin.setAttribute("cy", String(y1));
    tip.setAttribute("cx", String(x2));
    tip.setAttribute("cy", String(y2));
    origin.style.visibility = Math.hypot(x1 - x2, y1 - y2) > 8 ? "visible" : "hidden";
  }
  function isolated(on: boolean) {
    toggle(solo, on);
    solo.textContent =
      level === 3
        ? on
          ? "Show whole skull"
          : "Isolate structure"
        : on
          ? "Show surrounding tissue"
          : "Isolate on skull";
  }
  solo.onclick = () => {
    const on = solo.getAttribute("aria-pressed") !== "true";
    world.isolate(on);
    isolated(on);
  };
  const movement = el("motionMap") as HTMLInputElement;
  movement.onchange = () => world.motionMap(movement.checked);
  const info = el("references") as HTMLDetailsElement;

  compact.onchange = () => {
    if (compact.matches) expand(false);
  };
  singlePane.onchange = () => {
    if (singlePane.matches && !box.hidden) expand(false);
  };
  function expand(open: boolean) {
    popup.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open && singlePane.matches) unselect();
  }
  const resize = new ResizeObserver(() => {
    if (!popup.hidden) box.style.setProperty("--list-height", popup.offsetHeight + "px");
  });
  resize.observe(popup);
  function refreshList() {
    const prompt = level === 3 ? "Find a bone or tooth" : "Isolate a structure";
    list.setAttribute("aria-label", prompt);
    list.replaceChildren(new Option(prompt + "…", "0"));
    const choices = world
      .available()
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    let row: HTMLOptGroupElement | undefined;
    for (const { kind, name, number } of choices) {
      const label =
        kind === "deepFat"
          ? "Deep fat"
          : kind === "upper"
            ? "Upper teeth"
            : kind === "lower"
              ? "Lower teeth"
              : kind === "bone"
                ? "Bones"
                : kind === "spine"
                  ? "Cervical spine"
                  : kind[0].toUpperCase() + kind.slice(1);
      if (!row || row.label !== label) {
        row = document.createElement("optgroup");
        row.label = label;
        list.append(row);
      }
      row.append(new Option(name, String(number)));
    }
    el("pickerLine").hidden = choices.length === 0;
  }
  list.onchange = () => {
    world.choosePart(+list.value);
    update();
    list.blur();
  };
  function vessels() {
    world.vessels(network, context.checked);
    document
      .querySelectorAll<HTMLElement>("[data-network]")
      .forEach((o) => toggle(o, Number(o.dataset.network) === network));
    box.hidden = true;
    present = -1;
    refreshList();
  }
  document.querySelectorAll<HTMLElement>("[data-network]").forEach(
    (o) =>
      (o.onclick = () => {
        network = Number(o.dataset.network);
        vessels();
      }),
  );
  context.onchange = vessels;
  function set(depth: number, side = half) {
    level = depth;
    half = side;
    if (depth) previous = depth;
    world.section(level, half);
    el("vesselTools").hidden = level !== 4;
    el("studyControls").hidden = level !== 3;
    describe();
    refreshList();
    box.hidden = true;
    movement.disabled = !level;
    present = -1;
    button.querySelector("span")!.textContent = level ? layers[level] : "Anatomy";
    button.classList.toggle("showing", !!level);
    el("cameraHelp").hidden = !!level && !half;
    button.title = level
      ? layers[level] +
        (half ? " · " + (half < 0 ? "Left half" : "Right half") : " · Full head") +
        " (B)"
      : "Anatomy layers (B)";
    document
      .querySelectorAll<HTMLElement>("[data-depth]")
      .forEach((o) => toggle(o, Number(o.dataset.depth) === level));
    document
      .querySelectorAll<HTMLElement>("[data-half]")
      .forEach((o) => toggle(o, Number(o.dataset.half) === half));
    el("probeHint").textContent =
      level === 4
        ? "Illustrative routes. Select a vessel to follow its motion."
        : level === 5 || level === 1
          ? "Modeled compartments. Select one to follow its motion."
          : level
            ? "Select a structure to follow its motion."
            : "Select a layer to see beneath the skin.";
  }
  function unselect() {
    world.unselect();
    list.value = "0";
    present = -1;
    box.hidden = true;
  }
  const direction = el("direction") as HTMLDetailsElement;
  const axes = [...direction.querySelectorAll(".axes div")].map((row) => ({
    label: row.querySelector("dt")!,
    value: row.querySelector("dd")!,
  }));
  const labels = [
    ["Lateral", "Right", "Left"],
    ["Vertical", "Down", "Up"],
    ["Depth", "Back", "Forward"],
  ];
  function showAxes(shift: { getComponent(i: number): number }) {
    for (const [i, row] of axes.entries()) {
      const d = shift.getComponent(i);
      const label = labels[i][Math.abs(d) < 0.05 ? 0 : d < 0 ? 1 : 2];
      const value = Math.abs(d).toFixed(1) + " mm";
      if (row.label.textContent !== label) row.label.textContent = label;
      if (row.value.textContent !== value) row.value.textContent = value;
    }
  }
  direction.ontoggle = () => {
    if (direction.open && innerHeight < 821) expand(false);
  };
  function update() {
    if (!level) return;
    describe();
    const item = world.measure();
    if (!item) {
      if (present !== -1) unselect();
      return;
    }
    const value = item.motion.toFixed(1) + " mm";
    const out = el("displacement");
    if (out.textContent !== value) out.textContent = value;

    showAxes(item.shift);
    if (present === item.number) return;
    present = item.number;
    el("structureName").textContent = item.name;
    const kind = item.kind;
    const category =
      kind === "jaw" || kind === "spine"
        ? "bone"
        : kind === "upper" || kind === "lower"
          ? "tooth"
          : kind;
    el("structureType").textContent = item.id
      ? category + " · FMA " + item.id
      : kind === "guard"
        ? "Fitted equipment"
        : kind === "vein" || kind === "artery"
          ? "Modeled " + kind
          : kind === "deepFat"
            ? "Modeled deep fat"
            : "Modeled soft tissue";
    el("structureType").title =
      item.sourceId && item.sourceId !== item.id
        ? "Fitted by anatomical location. Source mesh FMA" + item.sourceId + ".obj"
        : "";
    solo.hidden = !softLayers.has(kind) && !(level === 3 && !half && kind !== "guard");
    list.value = Array.from(list.options).some((o) => o.value === String(item.number))
      ? String(item.number)
      : "0";
    isolated(world.isolated);
    box.hidden = false;
    if (
      singlePane.matches ||
      (!popup.hidden && popup.offsetHeight + box.offsetHeight + 215 > innerHeight)
    )
      expand(false);
  }
  function setGuard(on: boolean) {
    for (const input of guard) input.checked = on;
  }
  for (const input of guard)
    input.onchange = () => {
      setGuard(input.checked);
      changeGuard(input.checked);
    };
  button.onclick = () => {
    if (popup.hidden && !level) set(previous);
    expand(!!popup.hidden);
  };
  el("dismissLayers").onclick = () => {
    expand(false);
    button.focus();
  };
  el("deselect").onclick = unselect;
  el("atlasNotes").onclick = () => {
    info.open = true;
    el("help").click();
    info.scrollIntoView({ block: "start" });
  };
  document
    .querySelectorAll<HTMLElement>("[data-depth]")
    .forEach((o) => (o.onclick = () => set(Number(o.dataset.depth))));
  document
    .querySelectorAll<HTMLElement>("[data-half]")
    .forEach((o) => (o.onclick = () => set(level || previous, Number(o.dataset.half))));
  document.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("#layers,#anatomy,#profile")) return;
    if (compact.matches || target.closest("nav")) expand(false);
  });
  let x = 0,
    y = 0,
    dragged = false;
  canvas.addEventListener("pointerdown", (e) => {
    x = e.clientX;
    y = e.clientY;
    dragged = !e.isPrimary || e.button !== 0;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons && Math.hypot(x - e.clientX, y - e.clientY) > 5) dragged = true;
  });
  canvas.addEventListener("click", (e) => {
    if (!level || dragged || e.detail > 1 || el("app").classList.contains("clean")) return;
    world.pick(e);
    update();
  });
  return {
    set,
    expand,
    update,
    setGuard,
    locate,
    study,

    resetFilters() {
      if (movement.checked) {
        movement.checked = false;
        world.motionMap(false);
      }
      if (network || context.checked) {
        network = 0;
        context.checked = false;
        vessels();
      }
    },
    toggle: () => {
      set(level ? 0 : previous);
      expand(!!level && !compact.matches);
    },
    toggleGuard: () => guard[0].click(),
    escape: () => {
      expand(false);
      unselect();
    },
  };
}

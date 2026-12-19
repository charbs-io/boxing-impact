import type { Sequence, Tempo } from "./combo.ts";

export function countControls(menus: HTMLElement[], close: () => void, begin: () => void) {
  const get = (id: string) => document.getElementById(id)!;
  const pick = get("count"),
    box = get("roundSize") as HTMLInputElement;
  const choices = document.querySelectorAll<HTMLButtonElement>("[data-count]");
  let length = 5;
  let pace: Tempo = 1;
  const tempos = document.querySelectorAll<HTMLButtonElement>("[data-tempo]");
  function tempo(value: Tempo) {
    pace = value;
    for (const item of tempos)
      item.setAttribute("aria-pressed", String(Number(item.dataset.tempo) === pace));
  }
  for (const choice of tempos) choice.onclick = () => tempo(Number(choice.dataset.tempo) as Tempo);

  function label(node: HTMLElement, text: string) {
    if (node.textContent !== text) node.textContent = text;
  }
  menus.push(pick);
  function caption(active = false, sequence?: Sequence) {
    const n = active && sequence ? sequence.count : length;
    const count = isFinite(n) ? String(n) : "∞";
    label(
      pick,
      active && sequence ? sequence.index + 1 + "/" + count : isFinite(n) ? "×" + count : count,
    );
    pick.setAttribute(
      "aria-label",
      "Combination length, " +
        (isFinite(n) ? count + (n === 1 ? " punch" : " punches") : "continuous"),
    );
    const btn = get("auto");
    label(btn.querySelector("span")!, active ? "Stop" : "Auto");
    btn.title = active ? "Stop combination (A)" : "Auto punches (A)";
    btn.setAttribute("aria-label", active ? "Stop combination" : "Auto punches");
    label(get("startBatch"), active ? "Start new combination" : "Start combination");
  }
  function change(n: number, editing = false) {
    length = n === Infinity ? n : Math.min(50, Math.max(1, Math.round(n || 1)));
    if (!editing) box.value = isFinite(length) ? String(length) : "";
    box.placeholder = length === Infinity ? "∞" : "";
    for (const b of choices)
      b.setAttribute("aria-pressed", String((Number(b.dataset.count) || Infinity) === length));
    if (get("auto").getAttribute("aria-pressed") !== "true") caption();
  }
  function start() {
    if (box.value !== "") change(box.valueAsNumber);
    close();
    begin();
    get("auto").focus({ preventScroll: true });
  }
  pick.onclick = (event) => {
    const opened = pick.getAttribute("aria-expanded") === "true";
    close();
    if (opened) return;
    pick.setAttribute("aria-expanded", "true");
    if (!event.detail) {
      box.focus();
      box.select();
    }
  };
  for (const b of choices) b.onclick = () => change(Number(b.dataset.count) || Infinity);
  get("less").onclick = () => change(isFinite(length) ? length - 1 : 50);
  get("more").onclick = () => change(isFinite(length) ? length + 1 : 1);
  box.oninput = () => {
    if (box.validity.valid && box.value !== "") change(box.valueAsNumber, true);
  };
  box.onchange = () => change(box.value === "" ? length : box.valueAsNumber);
  box.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) start();
    }
    if (e.key === "Escape") {
      close();
      pick.focus();
    }
  };
  get("startBatch").onclick = start;
  return {
    caption,
    tempo,
    change,
    get pace() {
      return pace;
    },
    get length() {
      return length;
    },
  };
}

import WorkerURL from "./compute.ts?worker&inline";
import type { Rig } from "./fibres.ts";
import type { Volume } from "../physics/model.ts";
import { Track, keyFor, compute, type Packet, type Strike } from "./track.ts";

const capacity =
  navigator.hardwareConcurrency >= 8 ? 3 : navigator.hardwareConcurrency >= 4 ? 2 : 1;
export function playbackCache(volume: Volume, rig: Rig) {
  type Slot = { worker?: Worker; pending?: Strike };
  const slots: Slot[] = [];
  const cache = new Map<string, Track>();
  const subscribers = new Set<(track: Track) => void>();
  let plan: Strike[] = [];
  const busy = (s: Strike) => slots.some(({ pending }) => pending && keyFor(pending) === keyFor(s));
  function complete(slot: Slot, packet: Packet) {
    slot.pending = undefined;
    const track = new Track(packet);
    cache.set(keyFor(packet.strike), track);
    while (cache.size > 6) {
      const key = [...cache.keys()].find((k) => !plan.some((s) => keyFor(s) === k));
      if (key === undefined) break;
      cache.delete(key);
    }

    dispatch();
    for (const notify of subscribers) notify(track);
  }
  function fallback(slot: Slot) {
    slot.worker?.terminate();
    slot.worker = undefined;
    if (slot.pending) run(slot, slot.pending);
  }
  function run(slot: Slot, s: Strike) {
    slot.pending = s;
    if (slot.worker) slot.worker.postMessage({ strike: s });
    else setTimeout(() => complete(slot, compute(volume, s, rig)), 0);
  }
  function addWorker() {
    const slot: Slot = {};
    slots.push(slot);
    try {
      const worker = (slot.worker = new WorkerURL());
      worker.onmessage = (e) => complete(slot, e.data);
      worker.onerror = () => fallback(slot);
      worker.postMessage({ volume, rig });
    } catch {
      fallback(slot);
    }
  }
  function dispatch() {
    for (const slot of slots) {
      if (slot.pending) continue;
      const next = plan.find((s) => !cache.has(keyFor(s)) && !busy(s));
      if (!next) return;

      if (!slot.worker && (slots.some((other) => other.worker) || next !== plan[0])) continue;
      run(slot, next);
    }
  }
  addWorker();
  function request(s: Strike, ahead: Strike[] = []) {
    const k = keyFor(s);
    plan = [s, ...ahead.slice(0, 4)];
    const cached = cache.get(k);
    if (cached) {
      cache.delete(k);
      cache.set(k, cached);
    }
    while (slots.length < Math.min(capacity, plan.length) && slots.every((slot) => slot.worker))
      addWorker();
    dispatch();
    return cached;
  }
  return {
    request,
    get concurrent() {
      return slots.filter((slot) => slot.worker).length;
    },
    peek: (s: Strike) => cache.get(keyFor(s)),
    subscribe: (fn: (track: Track) => void) => {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

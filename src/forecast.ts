import FlightWorker from "./flight-worker.ts?worker&inline";
import type { Track } from "./track.ts";
import type { History } from "./damage.ts";
import { flightPacket, type Resources } from "./launch.ts";
import type { Launch } from "./spray.ts";

export function predictions(resources: Resources) {
  type Entry = {
    track: Track;
    base: History;
    blood: boolean;
    water: boolean;
    later: boolean;
    expressive: boolean;
    launch?: Launch;
  };
  let current: Entry | undefined,
    job = 0,
    worker: Worker | undefined;
  let blocked = navigator.hardwareConcurrency < 4;
  function fail() {
    blocked = true;
    worker?.terminate();
    worker = undefined;
    current = undefined;
  }
  function wake() {
    if (blocked || worker) return;
    try {
      const w = (worker = new FlightWorker());
      w.onerror = (event) => {
        event.preventDefault();
        fail();
      };
      w.onmessage = ({ data }) => {
        if (current && data.job === job) current.launch = data.launch;
      };
      w.postMessage(resources);
    } catch {
      fail();
    }
  }
  function anticipate(entry: Entry) {
    wake();
    if (!worker) return;
    current = entry;
    const { base, track, blood, water, later, expressive } = entry;
    try {
      worker.postMessage({
        job: ++job,
        packet: flightPacket(track),
        base,
        blood,
        water,
        later,
        expressive,
      });
    } catch {
      fail();
    }
  }
  function take(
    track: Track,
    base: History,
    blood: boolean,
    water: boolean,
    later: boolean,
    expressive: boolean,
  ) {
    if (current?.track !== track || current.base !== base) return;
    const prediction = current;
    current = undefined;
    if (
      prediction.blood === blood &&
      prediction.water === water &&
      prediction.later === later &&
      prediction.expressive === expressive
    )
      return prediction.launch;
  }
  return { wake, anticipate, take };
}

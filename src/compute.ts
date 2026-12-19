import { compute, type Strike } from "./track.ts";
import type { Volume } from "../physics/model.ts";
import type { Rig } from "./fibres.ts";
let volume: Volume, rig: Rig;
self.onmessage = ({ data }: { data: { volume?: Volume; rig?: Rig; strike?: Strike } }) => {
  if (data.volume) volume = data.volume;
  if (data.rig) rig = data.rig;
  if (!data.strike) return;
  const packet = compute(volume, data.strike, rig);
  const buffers = new Set<ArrayBuffer>();
  buffers.add(packet.hair.buffer as ArrayBuffer);
  buffers.add(packet.motion.buffer as ArrayBuffer);
  buffers.add(packet.inertia.buffer as ArrayBuffer);
  buffers.add(packet.patch.samples.buffer as ArrayBuffer);
  for (const f of packet.wire) {
    buffers.add(f.disp.buffer as ArrayBuffer);
    if (f.foam) buffers.add(f.foam.buffer as ArrayBuffer);
  }
  postMessage(packet, { transfer: [...buffers] });
};

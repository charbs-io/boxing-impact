import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { readAnatomy, mouthguard } from "../src/anatomy-data.ts";

export function loadGuard() {
  const data = readFileSync(new URL("../src/assets/guard.bin.gz", import.meta.url));
  return mouthguard(Uint8Array.from(gunzipSync(data)).buffer);
}
export function loadParts() {
  const packed = readFileSync(new URL("../src/assets/anatomy.bin.gz", import.meta.url));
  return readAnatomy(Uint8Array.from(gunzipSync(packed)).buffer);
}

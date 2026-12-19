import { readFace, readVolume } from "../physics/model.ts";
import { characterSurface, performer } from "../src/rig.ts";
import { shoulders } from "../src/body.ts";
import { follicles } from "../src/growth.ts";
import { guides, readGuides } from "../src/guides.ts";
import { bindings } from "../src/fibres.ts";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

function read(name) {
  return Uint8Array.from(
    gunzipSync(readFileSync(new URL("../src/assets/" + name + ".bin.gz", import.meta.url))),
  ).buffer;
}
export function character({ regrow = false } = {}) {
  const face = readFace(read("face")),
    expressions = read("expressions"),
    act = performer(face, expressions),
    vol = readVolume(read("volume")),
    torsoData = read("shoulders"),
    torso = shoulders(torsoData);
  const { sculpt, geo, surface } = characterSurface(face, vol, torso);
  const { moving, fixed } = follicles(geo, surface);
  const locks = regrow
    ? guides(
        surface,
        fixed.map((f) => f.anchor),
      )
    : readGuides(read("locks"));
  const rig = bindings(surface, locks);
  return {
    face,
    vol,
    expressions,
    act,
    torso,
    torsoData,
    sculpt,
    geo,
    surface,
    moving,
    fixed,
    locks,
    rig,
  };
}

import * as T from "three";
import { glove } from "../physics/glove.ts";
import type { Materials } from "./material.ts";
import { labelCanvas } from "./lettering.ts";

function lettering(strap: boolean) {
  const label = labelCanvas(strap);
  const texture = new T.CanvasTexture(label);
  texture.anisotropy = 8;
  texture.flipY = false;
  return texture;
}
export function mitt(lights: Materials) {
  const model = glove(lights.make, true);
  const stamp = lettering(false),
    patch = lettering(true);
  model.root.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    const m = child.material as T.ShaderMaterial;
    if (m.defines?.LEATHER) {
      const g = child.geometry as T.BufferGeometry;
      g.setAttribute("leatherRest", g.getAttribute("position").clone());
      if (child.name === "Knuckles" || child.name === "Strap") {
        const strap = child.name === "Strap";
        m.uniforms.print = { value: strap ? patch : stamp };
        m.defines[strap ? "STRAP" : "PAD"] = 1;
      }
      if (child.name === "Thumb") m.defines.THUMB = 1;
    }
  });
  return model;
}

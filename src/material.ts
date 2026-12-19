import * as T from "three";
import { unpack } from "../physics/model.ts";
import venousURL from "./assets/venous.bin.gz?url&inline";
import colorURL from "./assets/skin.webp?url&inline";
import normalURL from "./assets/dermis.webp?url&inline";
import vertexShader from "./light.vert.glsl?raw";
import fragment from "./light.frag.glsl?raw";
import anatomy from "./anatomy.glsl?raw";
import eyes from "./eyes.glsl?raw";
import stains from "./wounds.glsl?raw";
import leather from "./leather.glsl?raw";
const fragmentShader = fragment.replace(
  "#include <surface_effects>",
  stains + "\n" + leather + "\n" + eyes + "\n" + anatomy,
);
async function load(url: string) {
  const tex = await new T.TextureLoader().loadAsync(url);
  tex.flipY = false;
  tex.anisotropy = 4;
  return tex;
}

function microstructure() {
  const width = 96;
  const data = new Uint8Array(width ** 3);
  const f = Math.fround;
  const lattice = Array.from({ length: width }, (_, j) => {
    const v = f((j < width / 2 ? j : j - width) * f(0.1031));
    return f(v - Math.floor(v));
  });
  let i = 0;
  for (const z of lattice)
    for (const y of lattice)
      for (const x of lattice) {
        const h = f(f(x * f(y + 33.33)) + f(y * f(z + 33.33)) + f(z * f(x + 33.33)));
        const value = f(f(f(x + h) + f(y + h)) * f(z + h));
        data[i++] = Math.round(255 * (value - Math.floor(value)));
      }
  const field = new T.Data3DTexture(data, width, width, width);
  field.format = T.RedFormat;
  field.minFilter = field.magFilter = T.LinearFilter;
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping;
  field.needsUpdate = true;
  return field;
}

export async function materials() {
  const [skinMap, normalMap, signal] = await Promise.all([
    load(colorURL),
    load(normalURL),
    unpack(venousURL),
  ]);
  if (signal.byteLength !== 800 * 448 * 2) throw Error("Unknown vascular map dimensions");
  const venousMap = new T.DataTexture(new Uint8Array(signal), 800, 448, T.RGFormat);
  venousMap.minFilter = venousMap.magFilter = T.LinearFilter;
  venousMap.needsUpdate = true;
  const shared = {
    scatterMap: { value: null as T.Texture | null },
    drawingSize: { value: new T.Vector2() },
    focusDepth: { value: 0 },
    cutaway: { value: new T.Vector2() },
    selectedPart: { value: -1 },
    showMotion: { value: 0 },
    skinMap: { value: skinMap },
    normalMap: { value: normalMap },
    lattice: { value: microstructure() },
    venousMap: { value: venousMap },
    filmTrails: { value: null as T.DataTexture | null },
    moistureMap: { value: null as T.DataTexture | null },
    keyVP: { value: new T.Matrix4() },
    keyDepth: { value: null as T.Texture | null },
    padTravel: { value: new T.Vector3() },
    padLocal: { value: new T.Vector3(0, 0, 900) },
    ball: { value: new T.Vector3(0, 0, 900) },
    secondBall: { value: new T.Vector4() },
    gloveShadow: { value: 1 },
    expression: { value: new T.Vector4() },
    woundShift: { value: Array.from({ length: 8 }, () => new T.Vector2()) },
    marks: { value: Array.from({ length: 10 }, () => new T.Vector4()) },
    injury: { value: Array.from({ length: 10 }, () => new T.Vector4()) },
    delayed: { value: 0 },
    wiping: { value: new Array(10).fill(0) as number[] },
    ripple: { value: new T.Vector4() },
    rippleTime: { value: -1 },
    exertion: { value: 0 },
    pallor: { value: 0 },
    transfer: { value: new T.Vector2() },
    clay: { value: 0 },
    lightMode: { value: 0 },
  };
  function make(kind: string, tint: number) {
    const color =
      kind === "LEATHER"
        ? tint === 0x4d5055
          ? 0x970e17
          : 0x1f1a19
        : kind === "TRIM"
          ? tint === 0x707276
            ? 0x984336
            : 0x4f0d11
          : kind === "WRAP"
            ? 0xbb7961
            : tint;
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { [kind]: 1 },
      uniforms: {
        ...shared,
        color: { value: new T.Color(color) },
        matte: { value: new T.Color(tint) },
        opacity: { value: 1 },
        closed: { value: 0 },
        eyeFrame: { value: new T.Matrix3() },
        eyeSide: { value: 1 },
        pupil: { value: 0 },
      },
    });
  }
  return { make, shared };
}
export type Materials = Awaited<ReturnType<typeof materials>>;

import * as T from "three";
import { skullMatrix } from "../physics/motion.ts";
import { guards } from "./guard.ts";
import type { Track } from "./track.ts";

type Tick = { ms: number; track: Track; handoff: number; until: number };
export function shutter(head: T.Group, pad: T.Group, spare: T.Group) {
  const first = new Map<T.Object3D, number>();
  pad.traverse((o) => first.set(o, 1));
  spare.traverse((o) => first.set(o, 2));
  const frames = [head, pad, spare].map((root) => ({
    root,
    a: new T.Matrix4(),
    b: new T.Matrix4(),
  }));
  const gain = { value: 0 };
  const open = { value: new T.Matrix4() },
    close = { value: new T.Matrix4() };
  const material = new T.ShaderMaterial({
    uniforms: { gain, shutterOpen: open, shutterClose: close },
    vertexShader: `
      uniform mat4 shutterOpen, shutterClose;
      uniform float gain;
      varying vec2 velocity;
      void main() {
        vec4 here = modelMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * viewMatrix * here;
        vec4 a = shutterOpen * here, b = shutterClose * here;
        velocity = gain * (b.xy / max(1., b.w) - a.xy / max(1., a.w));
      }
    `,
    fragmentShader: `
      varying vec2 velocity;
      void main() {
        gl_FragColor = vec4((128. + clamp(velocity * 2100., -127., 127.)) / 255., 0., 1.);
      }
    `,
  });
  material.onBeforeRender = (_r, _s, _c, _g, object) => {
    const pair = frames[first.get(object) ?? 0];
    open.value = pair.a;
    close.value = pair.b;
    material.uniformsNeedUpdate = true;
  };
  const vp = new T.Matrix4(),
    inv = new T.Matrix4(),
    p = new T.Vector3(),
    scale = new T.Vector3(1, 1, 1);
  function sample({ track, handoff, until }: Tick, t: number, locked: boolean) {
    const f = track.at(t);
    const skull = locked ? new T.Matrix4() : skullMatrix(f);
    const pair = handoff ? guards(f, track, t, handoff === 2, until) : null;
    const hand = (point: T.Vector3, q: T.Quaternion, side: number) =>
      new T.Matrix4().compose(point, q, scale.set(side, 1, 1)).premultiply(skull);
    return [
      skull,
      hand(pair?.center ?? p.fromArray(f.center), pair?.wrist ?? f.wrist, f.side),
      pair ? hand(pair.guard, pair.other, -f.side) : skull,
    ];
  }
  function update(camera: T.Camera, tick: Tick, rate: number, locked: boolean) {
    if (rate === 0) {
      gain.value = 0;
      return material;
    }

    const t = Math.round(tick.ms);
    const a = sample(tick, t - 2, locked),
      b = sample(tick, t + 2, locked);
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const [index, pair] of frames.entries()) {
      inv.copy(pair.root.matrixWorld).invert();
      pair.a.multiplyMatrices(vp, a[index]).multiply(inv);
      pair.b.multiplyMatrices(vp, b[index]).multiply(inv);
    }

    gain.value = ((1000 / 125) * Math.min(1, rate)) / 16;
    return material;
  }
  return { update };
}

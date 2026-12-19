import * as T from "three";
import type { Materials } from "./material.ts";
import blur from "./scatter.glsl?raw";

export function diffusion(renderer: T.WebGLRenderer, skin: T.Mesh, lights: Materials) {
  const pass = new T.Scene();
  const pre = lights.make("SKIN", 0);
  pre.defines.DIFFUSE_PASS = 1;
  const shell = new T.Mesh(skin.geometry, pre);
  shell.matrixAutoUpdate = false;
  shell.frustumCulled = false;
  pass.add(shell);
  const floating =
    renderer.extensions.has("EXT_color_buffer_float") ||
    renderer.extensions.has("EXT_color_buffer_half_float");
  const type = floating ? T.HalfFloatType : T.UnsignedByteType;
  const a = new T.WebGLRenderTarget(1, 1, { type });
  const b = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const tap = {
    inputMap: { value: a.texture },
    axis: { value: new T.Vector2() },
    centre: lights.shared.focusDepth,
  };
  const kernel = new T.ShaderMaterial({
    uniforms: tap,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = vec4(position.xy, 1., 1.);
      }
    `,
    fragmentShader: blur,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), kernel);
  quad.frustumCulled = false;
  const filter = new T.Scene();
  filter.add(quad);
  function render(camera: T.PerspectiveCamera, distance: number, enabled: boolean, rapid: boolean) {
    const { scatterMap, drawingSize, focusDepth } = lights.shared;
    const { width, height } = renderer.domElement;
    drawingSize.value.set(width, height);
    focusDepth.value = distance;
    scatterMap.value = null;
    if (!enabled) return;

    const fraction = Math.min(rapid ? 0.45 : 0.61, Math.sqrt(940000 / (width * height)));
    const w = Math.ceil(width * fraction),
      h = Math.ceil(height * fraction);
    a.setSize(w, h);
    b.setSize(w, h);
    shell.matrix.copy(skin.matrixWorld);
    shell.matrixWorldNeedsUpdate = true;
    renderer.setRenderTarget(a);
    renderer.render(pass, camera);
    const scale = camera.projectionMatrix.elements[5] * 0.5;
    tap.axis.value.set(scale / camera.aspect, 0);
    tap.inputMap.value = a.texture;
    renderer.setRenderTarget(b);
    renderer.render(filter, camera);
    tap.axis.value.set(0, scale);
    tap.inputMap.value = b.texture;
    renderer.setRenderTarget(a);
    renderer.render(filter, camera);
    renderer.setRenderTarget(null);
    scatterMap.value = a.texture;
  }
  return { render };
}

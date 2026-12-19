import * as T from "three";
import sky from "./arena.frag.glsl?raw";

export function arena(camera: T.PerspectiveCamera) {
  const rays = new T.Matrix4(),
    previous = new T.Matrix4().makeScale(0, 0, 0);
  const screen = new T.PlaneGeometry(2, 2);
  const stage = new T.Scene();
  const plate = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const projection = new T.Mesh(
    screen,
    new T.ShaderMaterial({
      uniforms: { rays: { value: rays }, aspect: { value: 1 } },
      vertexShader: `
        varying vec3 ray;
        varying vec2 screen;
        uniform mat4 rays;
        void main() {
          screen = position.xy;
          ray = (rays * vec4(position.xy, 1., 1.)).xyz;
          gl_Position = vec4(position.xy, 1., 1.);
        }
      `,
      fragmentShader: sky,
      depthTest: false,
      depthWrite: false,
    }),
  );
  projection.frustumCulled = false;
  stage.add(projection);
  const mesh = new T.Mesh(
    screen,
    new T.ShaderMaterial({
      uniforms: { image: { value: plate.texture } },
      vertexShader: `
        varying vec2 st;
        void main() {
          st = uv;
          gl_Position = vec4(position.xy, 1., 1.);
        }
      `,
      fragmentShader: `
        varying vec2 st;
        uniform sampler2D image;
        void main() {
          vec3 p = fract(gl_FragCoord.xyx * vec3(.1031, .103, .0973));
          p += dot(p, p.yzx + 33.33);
          float grain = fract((p.x + p.y) * p.z) - .5;
          gl_FragColor = vec4(texture2D(image, st).rgb + grain * .015, 1.);
        }
      `,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  function draw(renderer: T.WebGLRenderer) {
    rays.makeRotationFromQuaternion(camera.quaternion).multiply(camera.projectionMatrixInverse);
    const aspect = camera.aspect;
    const width = Math.round(1024 * Math.min(1, aspect)),
      height = Math.round(1024 * Math.min(1, 1 / aspect));
    if (
      plate.width === width &&
      plate.height === height &&
      rays.elements.every((v, i) => Math.abs(v - previous.elements[i]) < 1e-8)
    )
      return;
    previous.copy(rays);
    projection.material.uniforms.aspect.value = aspect;
    plate.setSize(width, height);
    renderer.setRenderTarget(plate);
    renderer.render(stage, camera);
    renderer.setRenderTarget(null);
  }
  return { mesh, draw };
}

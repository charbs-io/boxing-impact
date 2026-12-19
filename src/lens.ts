import * as T from "three";
import shader from "./lens.glsl?raw";

export function portraitLens(renderer: T.WebGLRenderer) {
  const depth = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) });
  const field = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, count: 2 });
  const moving = { value: false };
  depth.texture.minFilter = depth.texture.magFilter = T.NearestFilter;
  const image = { value: null as T.FramebufferTexture | null };
  const optics = new T.Vector4();
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: `
        varying vec2 st;
        void main() {
          st = uv;
          gl_Position = vec4(position.xy, 1., 1.);
        }
      `,
      fragmentShader: shader,
      uniforms: {
        image,
        footprint: { value: field.textures[0] },
        flow: { value: depth.texture },
        nearby: { value: field.textures[1] },
        moving,
        depthMap: { value: depth.depthTexture },
        optics: { value: optics },
      },
      depthWrite: false,
      depthTest: false,
    }),
  );
  mesh.frustumCulled = false;

  const spread = new T.Scene();
  const group = new T.Mesh(
    mesh.geometry,
    new T.ShaderMaterial({
      vertexShader: mesh.material.vertexShader,
      uniforms: mesh.material.uniforms,
      depthWrite: false,
      depthTest: false,
      fragmentShader: `
        uniform highp sampler2D depthMap;
        uniform sampler2D flow;
        uniform bool moving;
        layout(location = 1) out vec4 closest;
        uniform vec4 optics;
        varying vec2 st;
        void main() {
          float behind = 0., ahead = 0., weight = 0., longest = 0.;
          closest = vec4(128. / 255., 128. / 255., 0., 1.);
          vec2 stepUV = 2.69 / vec2(textureSize(depthMap, 0));
          for (int j = -2; j <= 2; j++)
            for (int i = -2; i <= 2; i++) {
              vec2 p = vec2(i, j);
              float depth = textureLod(depthMap, st + stepUV * p, 0.).r;
              if (depth >= .999999) continue;
              float radius = optics.y * (1. - optics.x * mix(1. / optics.z, 1. / optics.w, depth));
              float w = 1. - .088 * dot(p, p);
              behind += clamp(radius, 0., 8.) * w;
              ahead += clamp(-radius, 0., 8.) * w;
              weight += w;
            }
          if (moving) {
            vec2 stride = .0098 * float(textureSize(flow, 0).y) / vec2(textureSize(flow, 0));
            for (int j = -2; j <= 2; j++)
              for (int i = -2; i <= 2; i++) {
                vec4 shutter = textureLod(flow, st + stride * vec2(i, j), 0.);
                vec2 v = shutter.rg - 128. / 255.;
                float m = dot(v, v) * shutter.a;
                if (m > longest) {
                  longest = m;
                  closest = shutter;
                }
              }
          }
          gl_FragColor = vec4(vec2(behind, ahead) / (8. * max(1., weight)), min(1., weight * .22), 1.);
        }
      `,
    }),
  );
  group.frustumCulled = false;
  spread.add(group);
  const screen = new T.Scene();
  screen.add(mesh);
  let enabled = true;
  const local = new T.Vector3(),
    forward = new T.Vector3(),
    center = new T.Vector3();
  const inverse = new T.Quaternion();
  function measure(
    world: T.Scene,
    camera: T.PerspectiveCamera,
    head: T.Object3D,
    subject: T.Vector3,
    blur = false,
  ) {
    moving.value = blur;
    const { width, height } = renderer.domElement;
    const k = Math.min(0.65, Math.sqrt(824000 / (width * height)));
    depth.setSize(Math.ceil(k * width), Math.ceil(k * height));
    renderer.setRenderTarget(depth);
    renderer.render(world, camera);

    center.set(0, -10, -72).applyMatrix4(head.matrixWorld);
    forward.set(0, 0, 1).applyQuaternion(camera.quaternion);
    local.copy(forward).applyQuaternion(inverse.copy(head.quaternion).invert());
    const support = Math.hypot(64 * local.x, 107 * local.y, 86 * local.z);
    const front = center.subVectors(camera.position, center).dot(forward) - support;
    const target = local.subVectors(camera.position, subject).dot(forward);
    const distance = T.MathUtils.lerp(
      T.MathUtils.clamp(target, front - 28, front + 28),
      front,
      T.MathUtils.smoothstep(target, 236, 473),
    );

    const focal = camera.projectionMatrix.elements[5] * 11.5;
    const pupil = focal / T.MathUtils.lerp(28, 5.6, T.MathUtils.smoothstep(distance, 345, 605));
    const circle = (((0.5 * height) / 23) * pupil * focal) / Math.max(distance - focal, 120);
    optics.set(distance, circle, camera.near, camera.far);
    field.setSize(Math.ceil(width / 6), Math.ceil(height / 6));
    renderer.setRenderTarget(field);
    renderer.render(spread, camera);
  }
  function resolve(camera: T.PerspectiveCamera) {
    const { width, height } = renderer.domElement;
    if (!image.value || image.value.image.width !== width || image.value.image.height !== height) {
      image.value?.dispose();
      const tex = (image.value = new T.FramebufferTexture(width, height));
      tex.minFilter = tex.magFilter = T.LinearFilter;
    }
    renderer.copyFramebufferToTexture(image.value);
    renderer.render(screen, camera);
  }
  return {
    measure,
    resolve,
    get enabled() {
      return enabled;
    },
    set enabled(v: boolean) {
      enabled = v;
    },
  };
}

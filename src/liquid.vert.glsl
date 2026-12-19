#ifdef FILAMENT
attribute vec3 fluid;
#else
attribute vec4 fluid;
uniform float screenHeight;
varying vec2 droplet;
#endif
uniform vec2 cutaway;
varying vec3 V, N, info;
varying float radius;
#ifndef FILAMENT
varying vec3 localDrop;
#endif
void main() {
#ifdef FILAMENT
  vec4 v = modelViewMatrix * vec4(position, 1.);
  V = -v.xyz;
  N = normalMatrix * normal;
  radius = 0.;
#else

  vec3 point = position;
  float skin = (1. - step(.5, fluid.x)) * smoothstep(.81, 1., fluid.y);
  float mass = smoothstep(.28, .91, length(instanceMatrix[0].xyz));
  float shape = fluid.w * skin;
  float lengthen = 1. + .174 * shape;
  float taper = skin * mass * (.131 + .071 * shape);
  float lean = skin * mass * .127 * sin(6.14 * shape);
  float width = (1. - taper * position.y) * inversesqrt(lengthen);
  point.x = position.x * width + lean * position.y;
  point.z *= width;
  point.y = lengthen * position.y - taper * .47;
  localDrop = vec3(position.xy, point.z);

  vec4 center = modelViewMatrix * instanceMatrix[3];
  float px = length(instanceMatrix[0].xyz) * screenHeight * .5 * projectionMatrix[1][1] /
             max(.1, -center.z);
  float freeWater = step(.001, -fluid.w) * (1. - step(.5, fluid.x));
  float diameter = 2. * max(.01, length(instanceMatrix[2].xyz));
  float streak = clamp(-.164 * fluid.w / diameter, 0., 2.4) * freeWater;
  float resolve = max(1., freeWater * .68 / max(px, .04));
  point *= resolve;
  point.z *= 1. + streak / resolve;
  droplet = vec2(px, 1. / (resolve * resolve + .64 * streak * resolve));
  vec4 v = modelViewMatrix * instanceMatrix * vec4(point, 1.);
  V = -v.xyz;
  vec3 x = instanceMatrix[0].xyz, y = instanceMatrix[1].xyz, z = instanceMatrix[2].xyz;
  radius = length(x) * .5 * projectionMatrix[1][1] / max(.01, -v.z);
  vec3 cap = normal / width;
  cap.y = (normal.y + taper * inversesqrt(lengthen) * (1. - normal.y * normal.y) / width -
           lean * cap.x) /
          lengthen;
  N = normalMatrix * (x * cap.x / max(1.e-6, dot(x, x)) + y * cap.y / max(1.e-6, dot(y, y)) +
                      z * cap.z / max(1.e-6, dot(z, z)));
#endif
#ifdef FILAMENT
  float x0 = position.x;
#else
  float x0 = instanceMatrix[3].x;
#endif
  if (cutaway.x > .5 && cutaway.y * x0 >= 0.) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  info = fluid.xyz;
  gl_Position = projectionMatrix * v;
}

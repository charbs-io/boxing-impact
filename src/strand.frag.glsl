uniform vec3 ball;
uniform float gloveShadow;
varying vec3 axis, viewNormal, location;
varying vec4 hair;
#ifndef FOLLICLE
varying vec2 crossSection;
#endif
#if defined(MOBILE) && !defined(FOLLICLE)
varying float film;
#endif
float lobe(vec3 l, vec3 v, vec3 a, float offset, float p) {
  float d = dot(normalize(l + v), a) + offset;
  return pow(max(0., 1. - d * d), p);
}
void main() {
#ifdef FOLLICLE
  float d = hair.y - .243;
  float root = exp(-4.71 * hair.x * hair.x - 37. * d * d);
  float penumbra = exp(-3.1 * hair.x * hair.x - 3.7 * d * d);
  float density = (.23 * root + .156 * hair.z * penumbra) * hair.w;
  gl_FragColor = vec4(.082, .033, .021, density);
  return;
#endif
#ifndef FOLLICLE

  vec2 edgePx = crossSection.x + vec2(1., -1.) * crossSection.y;
  vec2 weight = smoothstep(vec2(-.82), vec2(.82), edgePx);
  float coverage = max(0., weight.x - weight.y);
  vec3 n = normalize(viewNormal), v = normalize(-location), a = normalize(axis);
  vec3 key = normalize(vec3(-.72, .81, .69)), rim = normalize(vec3(.78, .43, -.73));
  float x = max(dot(n, key), 0.), edge = max(dot(n, rim), 0.);
  vec3 base = vec3(.023, .011, .007) * hair.z;
  float fade = .37 + .63 * hair.x;
  float shine = lobe(key, v, a, .19, 36.);
  float glow = lobe(rim, v, a, -.13, 27.);
  float visible = 1. - gloveShadow * .86 * (1. - smoothstep(63., 112., length(ball - location)));
  vec3 c = base * (.52 + 1.25 * x + edge) * fade;
  if (hair.y < 2.5) {
#if defined(MOBILE) && !defined(FOLLICLE)
    c *= 1.2 - .29 * film;
    c += vec3(.144, .116, .082) * lobe(key, v, a, -.03, 57. + 48. * film) * x *
         (.37 + .58 * hair.z) * fade * (.56 + .66 * film);
#endif
    c += vec3(.048, .04, .03) * x * shine * fade;
    c += vec3(.18, .254, .36) * glow * edge * (.54 + .46 * hair.z) * fade;
    c += vec3(.057, .035, .023) * pow(max(0., 1. - abs(dot(v, n))), 3.) * x;
  }
  c *= visible;
  gl_FragColor = vec4(c, hair.w * coverage);
#include <colorspace_fragment>
#endif
}

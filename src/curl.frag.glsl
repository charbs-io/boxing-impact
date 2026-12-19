varying vec3 flow, pt, bn;
varying vec3 pigment;
uniform float gloveShadow;
uniform vec3 ball;
uniform sampler2D keyDepth;
varying vec3 lightSpace;
float glint(vec3 d, vec3 l, vec3 v, float bias, float gloss) {
  float a = dot(d, normalize(l + v)) + bias;
  return pow(max(1. - a * a, 0.), gloss);
}
void main() {
  vec3 v = normalize(-pt), n = normalize(bn), d = normalize(flow);
  vec3 l = normalize(vec3(-.57, .84, .63)), r = normalize(vec3(.74, .52, -.74)),
       k = normalize(vec3(-.89, .47, -.64));
  float x = max(0., dot(n, l));
  float edge = max(0., dot(n, r)), b = max(0., dot(n, k));
  vec2 uv = lightSpace.xy;
  float separation = (lightSpace.z - texture2D(keyDepth, uv).r) * 1160.;
  float visible = 1. - .78 * smoothstep(1.6, 9.6, separation);
  float gloss = .24 + .76 * pigment.x;
  float wet = pigment.z;
  float ao = .31 + .69 * smoothstep(0., .41, pigment.y);
  vec3 c = vec3(.011, .0053, .0032) * pigment.x * (.49 + x * 1.22 * visible) * (1.21 - .25 * wet);
  c += vec3(.43, .217, .099) * x * glint(d, l, v, .16, 72.) * .206 * visible;
  c += vec3(.65, .543, .403) * x * glint(d, l, v, -.045, 218. + 395. * wet) * visible *
       (.34 + .72 * wet);

  c += vec3(.078, .044, .018) * x * glint(d, l, v, .07, 41.) * visible * (.69 - .37 * wet);
  c += vec3(.41, .68, .99) * (edge * glint(d, r, v, .11, 98.) + b * glint(d, k, v, -.06, 152.)) *
       (1.27 + 1.19 * wet);
  float rim = pow(1. - clamp(dot(n, v), 0., 1.), 4.);
  c += vec3(.17, .36, .63) * rim * (edge + b) * (.037 + glint(d, k, v, -.11, 109.));
  c *= gloss * ao * (1. - .83 * gloveShadow * (1. - smoothstep(61., 117., length(ball - pt))));
  gl_FragColor = vec4(c, 1.);
#include <colorspace_fragment>
}

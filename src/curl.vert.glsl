uniform highp sampler2D curves, carried;
uniform mat4 keyVP;
uniform vec2 cutaway;
varying vec3 lightSpace;

attribute vec4 feature, spread, coat;
varying vec3 flow, pt, bn;
varying vec3 pigment;
void main() {
  int i = int(position.y);
  int index = int(feature.x);
  if (cutaway.x > .5 && cutaway.y * texelFetch(curves, ivec2(0, index), 0).x >= 0.) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  float t = position.y / float(STEPS);
  vec4 p = texelFetch(curves, ivec2(i, index), 0);
  vec3 next = texelFetch(curves, ivec2(min(STEPS, i + 1), index), 0).xyz;
  vec3 prior = texelFetch(curves, ivec2(max(0, i - 1), index), 0).xyz;
  vec3 tangent = next - prior;
  vec4 frame = texelFetch(carried, ivec2(i, index), 0);
  if (fract(position.y) > .25) {
    vec3 endT = texelFetch(curves, ivec2(min(STEPS, i + 2), index), 0).xyz;

    tangent = 11. * (next - p.xyz) - (endT - prior);
    p.xyz = (9. * (p.xyz + next) - prior - endT) * .0625;
    frame = .5 * (frame + texelFetch(carried, ivec2(i + 1, index), 0));
  }
  vec3 axis = normalize(tangent);
  vec3 side = normalize(frame.xyz * 2. - 1.);
  vec3 normal = normalize(cross(axis, side));

  float spreadLoss = .32 * (1. - frame.w);
  float gather = mix(1.17, .21, t) + spreadLoss * t * t;
  vec3 v = p.xyz;
  v += side * (spread.x * gather + spread.w * sin(8. * t + coat.w)) +
       normal * (spread.y * gather + spread.w * cos(7. * t + coat.w));
  v += axis * t * spread.z;
  float fly = feature.y * (1.1 + .68 * sin(coat.w * 17.));
  v += fly * (normal * (2.74 * sin(3.52 * t) + 1.73 * t) +
              side * 1.37 * sin(5.73 * t + coat.w) * t + axis * (2.01 * t));
  lightSpace = (keyVP * modelMatrix * vec4(v, 1.)).xyz * .5 + .5;

  vec4 c = modelViewMatrix * vec4(v, 1.);

  float change = -.96 + 2. * spreadLoss * t;
  vec3 slope = side * (change * spread.x + spread.w * 8. * cos(8. * t + coat.w)) +
               normal * (change * spread.y - spread.w * 7. * sin(7. * t + coat.w));
  float span = max(13., length(next - prior) * float(STEPS) * .5);
  flow = normalMatrix * normalize(axis + slope / span);
  pt = c.xyz;
  bn = normalMatrix * coat.xyz;
  vec3 left = normalize(cross(flow, -c.xyz));
  float taper = 1. - .94 * t * t * t * t * t;
  c.xyz += left * position.x * feature.z * taper * .5;
  pigment = vec3(feature.w, t, mix(.76, frame.w, t * t));
  gl_Position = projectionMatrix * c;
}

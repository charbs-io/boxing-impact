attribute vec3 root, outward;
attribute vec4 params, comb;
attribute float pigment;
#ifdef MOBILE
attribute vec3 bindNormal;
attribute vec2 region;
uniform sampler2D moistureMap;
varying float film;
uniform vec3 padTravel;
#endif
uniform vec2 eyelids, cutaway, strandScale;
uniform vec3 padLocal;
uniform float height;
varying vec3 axis, viewNormal, location;
varying vec4 hair;
#ifndef FOLLICLE
varying vec2 crossSection;
#endif
void main() {
  if (cutaway.x > .5 && root.x * cutaway.y >= 0.) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  float t = position.y, kind = comb.w;
#ifdef MOBILE

  vec3 combT = comb.xyz - bindNormal * dot(comb.xyz, bindNormal);
  vec3 axisOfTurn = cross(bindNormal, outward);
  vec3 turn = cross(axisOfTurn, combT);
  vec3 flow = combT + turn + cross(axisOfTurn, turn) / max(.01, 1. + dot(bindNormal, outward));
  flow -= outward * dot(outward, flow);
  vec3 gap = padLocal - root;
  float pressed = (1. - smoothstep(64.5, 71., length(gap)));
  vec3 brush = padTravel - outward * dot(outward, padTravel);
  flow += brush * min(.47, length(flow) * .4) * pressed;
#else
  vec3 flow = comb.xyz - outward * dot(outward, comb.xyz);
#endif
  vec3 forward = normalize(flow + vec3(0., .0001, 0.));
#if defined(MOBILE) && !defined(FOLLICLE)
  film = textureLod(moistureMap, region, 0.).r;
#endif
#ifdef FOLLICLE
  vec3 key = normalize(vec3(-.72, .81, .69)) * normalMatrix;
  vec3 parallel = key - outward * dot(key, outward);
  vec3 trail = forward * .64 - parallel * (params.z + .19) * (1. - pressed);
  vec3 baseWidth = normalize(cross(trail, outward) + vec3(.0001));
  vec3 point = root + .054 * outward + position.x * baseWidth * (.19 + params.y) +
               trail * min(2.55, params.x) * (t - .243);
  vec4 view = modelViewMatrix * vec4(point, 1.);
  vec3 normalView = normalMatrix * outward;
  float fade = smoothstep(.03, .52, dot(normalView, normalize(-view.xyz)));
  float facing = smoothstep(-.27, .42, dot(key, outward));
  hair = vec4(position.x, t, facing, fade * (1. - step(2.5, kind)));
  gl_Position = projectionMatrix * view;
  return;
#endif
#ifndef FOLLICLE
  vec3 tangent = forward + outward * (params.z + params.w * (1. - 2. * t));
  vec3 arc = forward + outward * (params.z + params.w * (1. - t));
  if (kind > 2.5) {
    float blink = root.x < 0. ? eyelids.x : eyelids.y;
    float slope = kind > 3.5 ? -.19 : -.57 * blink;
    float lift = kind > 3.5 ? -params.w : params.w * (1. - blink * .78);
    arc = comb.xyz + vec3(0., slope + lift * (t - .38), 0.);
    tangent = arc + vec3(0., lift * t, 0.);
  }
  vec3 origin = root - outward * min(.13, params.x * .043);
#ifdef MOBILE
  vec3 bend = cross(outward, forward) * (.29 * sin(320. * pigment + comb.x));
  if (kind < 2.5) {
#ifndef FOLLICLE
    arc += outward * (1. - film) * .087;
    tangent += outward * (1. - film) * .087;
#endif
    arc += bend * (1. - t);
    tangent += bend * (1. - 2. * t);
  }

  vec3 pressedTangent = forward * .97 + outward * .092;
  arc = mix(arc, pressedTangent, .94 * pressed);
  tangent = mix(tangent, pressedTangent, .94 * pressed);
#endif
  vec3 p = origin + params.x * t * arc;
  vec4 v = modelViewMatrix * vec4(p, 1.);
  axis = normalMatrix * tangent;
  viewNormal = normalMatrix * outward;
  location = v.xyz;
  vec3 lateral = normalize(cross(axis, -location));
  float footprint = -2. * v.z / (height * projectionMatrix[1][1]);
  float taper = kind > 2.5 ? sqrt(max(0., 1. - t)) : 1. - .87 * t * t * t;
  float width = params.y * taper * (kind > 2.5 ? strandScale.y : strandScale.x);

  float diameter = width / max(footprint, .0001);
  float span = diameter + 1.64;
  v.xyz += lateral * position.x * .5 * span * footprint;
  crossSection = vec2(position.x * span, diameter) * .5;
  float opacity = kind > .5 && kind < 1.5 ? .82 : (kind < 2.5 ? .87 : 1.);
  hair = vec4(t, kind, pigment, opacity);
  gl_Position = projectionMatrix * v;
#endif
}

varying vec3 P, N, Q, lightP;
varying vec2 atlas;
varying float ao, shade;
uniform mat4 keyVP;
#ifdef ANATOMY
#ifdef CORTEX
attribute vec2 fault;
varying vec2 fractureLine;
#endif
attribute vec3 anatomicalRest, referencePoint;
uniform mat4 toReference;
#ifdef DENTAL
uniform mat4 archToHead;
#endif
varying vec3 travel;
attribute vec4 regionInfo;
varying vec4 region;
varying vec3 exposedPoint;
#endif
#ifdef EYE
varying vec3 eyeRay, corneaAxis;
uniform mat3 eyeFrame;
#endif
#ifdef LEATHER
attribute vec3 leatherRest;
#ifdef PAD
varying float padDent;
#endif
#endif
#ifdef SKIN
attribute float occlusion, tone;
attribute vec3 neutral;
attribute vec3 growth;
attribute vec4 imprint;
attribute float contactLoad;
varying float padLoad;
varying vec4 loaded;
attribute float lining;
attribute vec2 strain;
varying vec2 change;
varying float inner;
varying vec3 density, radial, actual;

uniform vec4 ripple;
uniform float rippleTime;
#endif
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.);
  P = v.xyz;
#ifdef EYE
  eyeRay = v.xyz * mat3(modelViewMatrix);
  corneaAxis = normalMatrix * (vec3(0., 0., 1.) * eyeFrame);
#endif
  N = normalMatrix * normal;
  Q = position;
  ao = 1.;
  shade = 1.;
  atlas = uv;
#ifdef SKIN
  actual = position;
  change = strain;
  ao = occlusion;
  shade = tone;
  Q = neutral;
  density = growth;
  inner = lining;
  loaded = imprint;
  padLoad = contactLoad;

  if (ripple.w > 0. && rippleTime > 0. && rippleTime < 80.) {
    vec3 dq = neutral - ripple.xyz;
    float r = length(dq);
    float rim = 13. + 4. * ripple.w;
    float dist = r - rim - 3.55 * rippleTime;
    float width = 4.4 + .09 * rippleTime;
    float lead = dist / width, lag = (dist + 9.) / (1.48 * width);
    float crest = exp(-lead * lead), hollow = .46 * exp(-lag * lag);
    float spread = exp(-max(0., r - rim) / 63.) * smoothstep(rim - 9., rim + 7., r);
    float fade = exp(-rippleTime / 25.) * smoothstep(0., 5., rippleTime);
    float mobile = smoothstep(-45., -16., neutral.z) * (1. - smoothstep(-34., 1., neutral.y));
    float bridge = (1. - smoothstep(6., 21., abs(neutral.x))) * smoothstep(-64., -40., neutral.y);
    float soft = mix(.16, 1., mobile) * (1. - .82 * bridge) * (1. - smoothstep(5., 32., neutral.y));
    float amp = 1.35 * min(1.2, ripple.w) * spread * fade * soft;
    float h = amp * (crest - hollow);
    vec3 across = dq - normal * dot(dq, normal);
    across /= max(r, .001);

    float slope = 2. * amp * (lead * crest - lag * hollow / 1.48) / width;
    vec3 bent = normalize(normal + across * slope);
    N = normalMatrix * bent;
    v = modelViewMatrix * vec4(position + normal * h, 1.);
    P = v.xyz;
  }
  radial = normalMatrix * vec3(Q.x * 1.52, Q.y * .61, (Q.z + 76.) * .78);
#endif
#ifdef LEATHER
  Q = leatherRest;
#ifdef PAD
  padDent = max(0., position.z - leatherRest.z);
#endif
#endif
#ifdef ANATOMY
#ifdef CORTEX
  fractureLine = fault;
#endif
  exposedPoint = position;
#ifdef DENTAL
  exposedPoint = (archToHead * vec4(position, 1.)).xyz;
#endif
  travel = (toReference * vec4(position, 1.)).xyz - referencePoint;
  Q = anatomicalRest;
  region = regionInfo;
#endif
  lightP = (keyVP * modelMatrix * vec4(position, 1.)).xyz * .5 + .5;
  gl_Position = projectionMatrix * v;
}

#ifdef EYE

uniform mat3 eyeFrame;
uniform vec4 secondBall;
varying vec3 eyeRay, corneaAxis;
uniform float eyeSide;

uniform float pupil;
uniform vec4 lidEdge[RIM_SAMPLES];

vec2 opening(vec3 q) {
  float x = q.x * eyeSide + 32.289;
  vec3 slope = eyeRay / min(-.1, eyeRay.z);
  slope.xy = clamp(slope.xy, vec2(-1.), vec2(1.));
  float cell = clamp((x - 19. + eyeSide * slope.x * 1.06) / .75, 0., float(RIM_SAMPLES - 1));
  int i = min(RIM_SAMPLES - 2, int(cell));
  vec4 rim = mix(lidEdge[i], lidEdge[i + 1], cell - float(i));
  return rim.xy - slope.y * clamp(rim.zw - q.z, vec2(0.), vec2(2.7));
}

vec3 cornealNormal(vec3 n) {
  vec3 axis = normalize(corneaAxis);
  float z = dot(n, axis);
  vec3 radial = n - z * axis;
  float transition = smoothstep(.815, .906, z);
  return normalize(n + .35 * transition * radial);
}

vec3 iris(vec2 p, float pupil) {
  float r = length(p);
  vec2 direction = p / max(.001, r);
  float phase = eyeSide * 16.32;
  float ray = noise(vec3(direction * 10., phase + r * 3.6));
  float tilt = .073 * (ray - .47) + .05 * cos(3.8 * r);
  direction += vec2(-direction.y, direction.x) * tilt;
  float spokes = noise(vec3(direction * 34., phase + r * 6.));
  float fine = noise(vec3(direction * 79., phase + r * 8.2));
  float crypt = noise(vec3(17. * p, phase));
  float corona = noise(vec3(direction * 13., r * 8. + phase));
  float collarette = r + .115 * (spokes - .5) + .093 * (ray - .5) + .072 * (crypt - .5);
  vec3 slate = vec3(.066, .086, .093);
  vec3 ice = vec3(.201, .248, .248);
  vec3 tint = mix(slate, ice, sat(.81 * ray + .36 * corona + .37 * crypt - .23));
  tint = mix(tint, vec3(.224, .157, .086), .59 * (1. - smoothstep(.36, .68, collarette)));
  tint *= .37 + .49 * spokes + .56 * fine + .41 * crypt;
  tint *= 1. - .43 * ridge(collarette - .565, .039) - .21 * ridge(collarette - .786, .027);
  tint *= 1. - .79 * smoothstep(.76, 1.02, r + .093 * spokes - .04);
  tint *= 1. + .11 * cos(7. * atan(direction.y, direction.x) + 1.6 * corona);
  tint *= 1. - .23 * ridge(r - .43 - .029 * ray, .038);
  float fringe = r - .009 * spokes - .015 * ray;
  float flecks = smoothstep(.72, .89, crypt) * smoothstep(.34, .61, r);
  tint = mix(tint, vec3(.126, .065, .037), .57 * flecks);
  tint *= .93 + .16 * noise(vec3(4.1 * p, phase)) - .39 * ridge(fringe - pupil - .038, .042);
  return mix(vec3(.0039, .0031, .0028), tint, smoothstep(pupil - .028, pupil + .026, fringe));
}
vec3 ocular(vec3 q, float shut, out float filmMask, out float meniscus) {
  vec3 axis = eyeFrame * q;
  vec3 dir = eyeFrame * normalize(eyeRay);
  vec3 ray = refract(dir, normalize(vec3(axis.xy * 1.31, axis.z)), .727);
  vec2 hit = axis.xy + ray.xy * clamp((axis.z - 9.73) / max(.25, -ray.z), 0., 3.);
  vec2 p = hit / 5.5;
  float r = length(p);
  float limbus = (1. - smoothstep(.914, 1.061, r + .04 * (noise(vec3(hit * 1.7, 3.)) - .5))) *
                 smoothstep(.0, 4., axis.z);
  float x = q.x * eyeSide, y = q.y;

  float dilation = .345 + .006 * eyeSide + .033 * expression.y + pupil;
  float rim = smoothstep(.45, 1., abs(x - .7) * .077);
  float inner = 1. - smoothstep(-11.33, -7.53, x);
  vec2 gap = opening(q);
  float lower = gap.x, upper = gap.y;
  float contact = min(upper - y, y - lower);
  float edge = 1. - smoothstep(-.35, 1.07, contact);
  float shadow = .128 + .872 * smoothstep(-1.07, 5.44, upper - y + .23 * eyeSide);
  shadow *= 1. - .21 * ridge(upper - y - .43, .99);
  shadow *= .91 + .09 * smoothstep(-.6, 1.8, y - lower);
  float vein = noise(vec3(x * .5, y * 1.17, eyeSide * 14.));

  float flow = noise(vec3(x * .19, y * .29, 53. * eyeSide));
  float span = y * 1.93 - .21 * x + 1.16 * vein + 3.76 * flow;
  float vessels = (ridge(sin(span), .103) + .48 * ridge(sin(span + .27 * x + 1.63 * flow), .071)) *
                  smoothstep(.39, .66, flow) * smoothstep(4.92, 8.7, abs(x));
  float redness = eyeSide > 0. ? marks[7].x : marks[6].x;

  float tears =
      clamp(1.15 * max(marks[4].x, marks[5].x) + .4 * max(marks[6].x, marks[7].x) - .2, 0., 1.);
  redness = clamp(redness + .3 * exertion + .35 * tears, 0., 1.);
  vessels *= 1. + 1.6 * exertion + 1.2 * tears + 1.4 * redness;
  vec3 white = vec3(.459, .394, .359) * (.8 + .251 * noise(q * 1.45) + .093 * flow);
  white *= mix(vec3(1.), vec3(.71, .33, .32), sat(inner + .32 * rim + .21 * edge + .42 * redness));
  white *= vec3(1., max(.18, 1. - .35 * vessels), max(.2, 1. - .32 * vessels));
  white *= mix(vec3(1.), vec3(1.01, .69, .61), sat(.96 * rim + .32 * edge));
  white *= mix(vec3(1.), vec3(.75, .85, .995), ridge(r - 1., .235));

  vec4 bruise = eyeSide > 0. ? marks[7] : marks[6];
  vec4 swell = eyeSide > 0. ? injury[7] : injury[6];
  float severity = sat(1.25 * bruise.y + .55 * swell.x - .18);
  float sheet = .9 * severity + .32 * smoothstep(-2., 10., x) + .22 * smoothstep(4., -6., y) -
                .62 * noise(q * .42 + vec3(eyeSide * 7., 2., 0.)) - .2 * noise(q * 1.3);
  float bleed = smoothstep(.5, .6, sheet) * smoothstep(.97, 1.18, r) * step(.08, severity);
  white = mix(white, vec3(.27, .018, .016) * (.85 + .3 * flow), bleed * .92);
  float absorption = 1. - .56 * rim - .24 * inner;

  float caruncle =
      (1. - smoothstep(-11.91, -9.36, x + .21 * y + flow * .48)) * smoothstep(-4.6, -3.44, y);
  float fold = ridge(x + 10.87 + .26 * y - .11 * vein, .23);
  white = mix(white, vec3(.355, .125, .114) * (.73 + .35 * flow), caruncle);
  white *= 1. - .32 * fold * inner;
  vec3 detail = iris(p, dilation) * (.741 + .686 * sat(-p.y + .14));

  float hyphaema = smoothstep(.66, .8, swell.x);
  float level = -1. + 1.05 * hyphaema + .035 * (noise(vec3(hit * 2.3, eyeSide)) - .5);
  float pooled = (1. - smoothstep(level - .035, level + .035, p.y)) * step(.01, hyphaema);
  detail = mix(detail, vec3(.105, .006, .005) * (.75 + .5 * sat(.3 - p.y)), .93 * pooled);

  detail = mix(detail, vec3(.16, .03, .024), .3 * hyphaema * (1. - pooled));
  white *= 1. - .26 * ridge(r - 1., .162);
  vec3 eye = mix(white * absorption, detail, limbus);
  filmMask = (1. - .77 * shut) * (1. - .87 * rim) * smoothstep(-.32, 1.21, upper - y) *
             smoothstep(.09, 1.36, upper - lower);
  float line = lower + .119 + .04 * flow;
  meniscus = ridge(y - line, .092) * smoothstep(-11., -8., x) * (1. - smoothstep(8., 11., x));
  meniscus *= .12 + .7 * smoothstep(.28, .74, .55 * vein + .66 * flow) + .47 * ridge(x - 5.5, .7);
  meniscus += .67 * caruncle * ridge(y + 2.47, .28) * smoothstep(.29, .61, vein);

  meniscus *= 1. + 2.6 * tears;
  meniscus += 1.1 * tears * ridge(y - line - .18, .22) * (1. - smoothstep(8., 12., abs(x)));
  return eye * shadow * (1. - .39 * edge) + vec3(.038, .006, .004) * edge;
}

vec3 reflectPad(vec3 radiance, vec3 r, vec3 centre) {
  vec3 d = centre - P;
  float t = dot(d, r);
  if (t < 0.) return radiance;
  vec3 offset = (t * r - d) / 63.;
  float h = dot(offset, offset);
  float cover = (1. - smoothstep(.72, 1.23, h)) * gloveShadow * (1. - clay);
  vec3 m = offset - r * sqrt(max(.0, 1. - h));
  float light = max(0., dot(m, vec3(-.51, .65, .55)));
  float gloss = pow(max(0., dot(m, normalize(vec3(-.51, .65, .55) - r))), 23.);
  return mix(radiance, vec3(.052, .003, .006) * (.25 + .73 * light) + vec3(.19, .122, .108) * gloss,
             cover);
}
vec3 tearFilm(vec3 n, vec3 v, float mask, float meniscus) {
  vec3 r = reflect(-v, n);
  vec3 bank = mat3(viewMatrix) * normalize(vec3(-.229, .116, 1.));
  vec2 q = r.xy - bank.xy;
  q.y += q.x * .21;

  vec3 specular = vec3(0.);
  for (int k = 0; k < 3; k++) {
    vec2 e = q + vec2(.056 * (float(k) - 1.), .006 * float(k));
    specular += vec3(1.77, 1.82, 1.88) * gauss(e / vec2(.039, .042));
  }
  vec2 highlight = r.xy - vec2(-.122, .063);
  float softbox = gauss(vec2(highlight.x / .042, (highlight.y + .17 * highlight.x) / .036));
  specular += vec3(.69, .72, .74) * softbox;
  specular += vec3(.47, .52, .61) * gauss((r.xy - vec2(.279, .09)) / vec2(.042, .032));
  specular += vec3(.031, .041, .056) * gauss(q / vec2(.38, .212));

  float wash = smoothstep(-.18, .29, r.y + .054 * sin(5. * r.x + .61));
  float opening = 1. - .52 * ridge(r.x + .02, .112);
  specular += opening * wash * vec3(.027, .039, .065);
  specular += vec3(.042, .027, .015) * ridge(r.y + .165, .027) * ridge(r.x - .29, .26);
  specular += vec3(.171, .188, .217) * gauss((r.xy - vec2(-.612, -.124)) / vec2(.055, .026));
  specular += vec3(.013, .022, .039) * ridge(r.y - .172, .056) * ridge(r.x, .75);
  specular = reflectPad(specular, r, ball);
  if (secondBall.w > .5) specular = reflectPad(specular, r, secondBall.xyz);
  vec3 low = vec3(.62, .63, .645) * meniscus * (.25 + .75 * ridge(r.x + .14, .57));
  return (specular * smoothstep(.23, .62, r.z) * smoothstep(.13, .45, bank.z) + low) * mask;
}
#endif

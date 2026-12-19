uniform vec3 color, matte, ball;
uniform vec2 cutaway;
uniform float opacity, gloveShadow, closed, clay, lightMode;
uniform vec4 expression;

uniform float exertion;

uniform float pallor;
varying vec3 P, N, Q, lightP;
varying float ao, shade;
varying vec2 atlas;
#ifdef SKIN
varying vec3 density, radial, actual;
varying vec2 change;
varying float inner;
varying float padLoad;
uniform sampler2D moistureMap, filmTrails, venousMap;
uniform float focusDepth;
#ifndef DIFFUSE_PASS
uniform sampler2D scatterMap;
uniform vec2 drawingSize;
#endif
#endif
uniform sampler2D keyDepth, skinMap, normalMap;

float sat(float t) {
  return clamp(t, 0., 1.);
}
float gauss(vec2 v) {
  return exp(-dot(v, v));
}
float ridge(float v, float width) {
  float a = v / width;
  return exp(-a * a);
}
float hash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
uniform highp sampler3D lattice;
float noise(vec3 p) {
  vec3 f = fract(p);
  vec3 v = floor(p) + .5 + f * f * (3. - 2. * f);
  return textureLod(lattice, v / vec3(textureSize(lattice, 0)), 0.).r;
}
float shadow(float cosine) {
  if (any(greaterThan(abs(lightP - .5), vec3(.5)))) return 1.;
  float separation = max(0., lightP.z - texture2D(keyDepth, lightP.xy).r) * 1160.;

  float total = separation, hits = step(4., separation);
  for (int i = 0; i < 8; i++) {
    float angle = float(i) * 2.399963;
    vec2 offset = vec2(cos(angle), sin(angle)) * (.013 + .002 * float(i));
    float dz = (lightP.z - texture2D(keyDepth, lightP.xy + offset).r) * 1160.;
    total += max(0., dz) * step(9., dz);
    hits += step(9., dz);
  }
  float radius = clamp(total * .213 / max(1.5, hits), 1.55, 13.);
  float bias = .52 + (.93 - clamp(cosine, .0, .93)) * 1.24;
  float f = 0.;
  for (int k = 0; k < 16; k++) {
    float a = float(k) * 2.39996323;
    vec2 off = vec2(cos(a), sin(a)) * sqrt((float(k) + .5) / 16.) * radius;
    float depth = texture2D(keyDepth, lightP.xy + off / 420.).r;
    f += smoothstep(bias, bias + 1.65 + .7 * radius, (lightP.z - depth) * 1160.);
  }
  return 1. - .78 * f / 16.;
}
float spec(vec3 n, vec3 v, vec3 l, float gloss) {
  return pow(max(dot(normalize(l + v), n), 0.), gloss);
}
vec3 bump(vec3 n, float h) {
  vec3 a = dFdx(P), b = dFdy(P);
  vec3 du = cross(b, n), dv = cross(n, a);
  float det = dot(du, a);
  vec3 grad = du * dFdx(h) + dv * dFdy(h);
  return normalize(n - sign(det) * grad / max(abs(det), .0001));
}
vec3 tangentNormal(vec3 n, vec2 uv, vec2 normal) {
  vec3 d1 = cross(dFdy(P), n), d2 = cross(n, dFdx(P));
  vec2 a = dFdx(uv), b = dFdy(uv);
  vec3 T = d1 * a.x + d2 * b.x, B = d1 * a.y + d2 * b.y;
  return normalize(n + normal.x * T * inversesqrt(max(1.e-12, dot(T, T))) +
                   normal.y * B * inversesqrt(max(1.e-12, dot(B, B))));
}
vec3 film(vec3 c) {
  c = max(c, vec3(0.));
  return (c * (1.66 * c + .075)) / (c * (1.58 * c + .61) + .125);
}
vec3 area(vec3 n, vec3 v, vec3 loc, vec2 size, vec3 tint) {
  vec3 r = reflect(-v, n);
  vec2 d = abs(r.xy - loc.xy) / size;
  float rect = max(d.x, d.y);
  return tint * (1. - smoothstep(.65, 1.23, rect)) * step(0., r.z);
}
#include <surface_effects>
void main() {
  vec3 geometric = normalize(N), n = geometric, v = normalize(-P);
  vec3 mainL = normalize(vec3(-.72, .81, .69));
  vec3 fillL = normalize(vec3(.86, .13, .51));
  vec3 rimL = normalize(vec3(.78, .43, -.73));
  vec3 kicker = normalize(vec3(-.95, .30, -.81));
  vec3 keyColor = vec3(1.23, 1.155, 1.067);
  vec3 rimColor = vec3(.711, 1.153, 1.62);
  vec3 fillColor = vec3(.115, .155, .227);
  vec3 sky = vec3(.054, .068, .097);
  if (lightMode > .5) {
    keyColor = vec3(1.21, 1.2, 1.19);
    fillColor = vec3(.31, .34, .38);
    sky = vec3(.102, .118, .164);
    rimColor = vec3(1., 1.08, 1.16);
  }
  float shine = .041, tight = .031, gloss = 42., visibility = 1., wet = 0., translucency = 0.;
  vec3 base = color;
  float air = sat(ao);
  float oil = 1.;
#if defined(SKIN) || defined(EYE) || defined(ANATOMY)
  vec3 delta = ball - P;
  float len = length(delta);
  float pen = length(delta - mainL * max(0., dot(delta, mainL)));
  float occ = 1. - smoothstep(46., 78. + .13 * len, pen);
  visibility = 1. - gloveShadow * occ * .89 * smoothstep(0., 46., dot(delta, mainL));
  air *= 1. - .71 * gloveShadow * (1. - smoothstep(58., 114., len)) *
                  smoothstep(-.34, .64, dot(delta, n) / max(len, 1.));
#endif
#ifdef SKIN
  if (cutaway.x > .5 && actual.x * cutaway.y >= 0. && actual.y + .15 * (actual.z + 31.) >= -128.)
    discard;
  float x = Q.x, a = abs(x), y = Q.y, z = Q.z;
  float face = smoothstep(-15., 8., z);
  float side = smoothstep(58., 72., a);
  float scan = smoothstep(-124., -97., y + .205 * (z + 77.)) * (1. - smoothstep(69., 104., y)) *
               smoothstep(-117., -86., z);
  scan *= 1. - smoothstep(.46, .50, abs(atlas.x - .5));
  scan *= 1. - smoothstep(.46, .5, abs(atlas.y - .5));
  float lips = (1. - smoothstep(23., 29., a)) * smoothstep(7., 18., z + .018 * a * a);
  float ring = smoothstep(-89., -83., y) * (1. - smoothstep(-64., -60., y)) * lips;
  float oral = (1. - smoothstep(17., 24., z + .016 * a * a)) * lips * ridge(y + 73., 10.);
  float trough =
      gauss(vec2((a - 31.) / 16., (y + 12. - .012 * (a - 31.) * (a - 31.)) / 5.1)) * face;
  float eye = gauss(vec2((a - 32.) / 17., (y + 2.) / 8.)) * face;
  float lid = smoothstep(-9., -4., y) * (1. - smoothstep(4., 8., y)) * smoothstep(11., 19., a) *
              (1. - smoothstep(42., 50., a)) * face;
  float nose = gauss(vec2(a / 17., (y + 33.) / 19.)) * face;
  float cheek = gauss(vec2((a - 42.) / 22., (y + 27.) / 13.)) * face;
  float temple = gauss(vec2((a - 43.) / 27., (y - 30.) / 24.)) * face;
  float ear = side * smoothstep(-52., -36., y) * (1. - smoothstep(8., 23., y)) *
              smoothstep(-113., -90., z) * (1. - smoothstep(-65., -44., z));

  float auricleU = (z + 75.) * .8660254 - .5 * (a - 79.);
  float auricleD = (a - 79.) * .8660254 + .5 * (z + 75.);
  float bowl = gauss(vec2((auricleU + 3.) / 10.8, (y + 21.) / 10.4)) *
               (1. - smoothstep(-11., -1., auricleD));
  float opening = gauss(vec2((auricleU - 2.86) / 5.4, (y + 21.6) / 5.8)) *
                  (1. - smoothstep(-12., -3., auricleD));

  vec3 grainFrame = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6) * Q;
  float cloud = noise(grainFrame * .126);
  float soft = .62 * noise(Q * .096) + .38 * cloud;
  float freckle = .57 * noise(grainFrame * .45 + .29 * cloud) + .43 * noise(.82 * Q.zxy);
  float fine = noise(grainFrame * 3.43 + .51 * freckle);
  vec3 raw = texture2D(skinMap, atlas).rgb;

  vec2 reg = vec2((a - 20.4) / 4.3, (y + .4) / 3.75);
  float lacrimal = gauss(reg) * face;
  float bridge = gauss(vec2(x / 9.19, (y - 8.8) / 7.33)) * face;
  raw = mix(raw, vec3(.733, .532, .439), sat(lacrimal * 2.6 + .34 * lid + 1.49 * bridge));
  raw = mix(vec3(.73, .526, .435), raw, scan);

  float arch = gauss(vec2((a - 27.) / 23., (y - 7.2 - .163 * (a - 20.)) / 6.15)) * face;
  float browTint = sat(.48 * arch + .54 * density.z);
  raw = mix(raw, vec3(.682, .49, .37), browTint);
  raw = mix(raw, vec3(.737, .516, .437), .36 * trough);
  base = pow(raw, vec3(2.18));
  base *= vec3(.502, .497, .45);
  base *= 1. + .226 * (fine - .5) + .397 * (freckle - .5) + .373 * (soft - .5);

  float sunExposed =
      sat(.54 * temple + .78 * cheek + .51 * nose + .36 * face * ridge(y - 35., 29.));
  float melanin = clamp(
      .83 * noise(grainFrame * .217 + .06 * cloud) + .29 * noise(.34 * Q.zxy) + .14 * cloud - .38,
      0., 1.);
  base *= mix(vec3(1.), vec3(.77, .723, .583), sunExposed * melanin);
  base *=
      mix(vec3(1.), vec3(1.05, .792, .74), sat(.75 * nose + .45 * cheek + .72 * ear + .46 * eye));
  float speck =
      smoothstep(.748, .915, freckle + .045 * (fine - .5)) * smoothstep(.28, .74, cloud) * face;
  float spot =
      smoothstep(.69, .91, noise(grainFrame * 1.02 + .7 * soft)) * smoothstep(.59, .78, freckle);
  base *= mix(vec3(1.), vec3(.59, .41, .362), sat(.74 * speck + .54 * spot));
  base *= 1. - ear * (.45 * bowl + .46 * opening);
  float vermilion = ring * smoothstep(.19, .354, raw.r - raw.g);
  float lipZone = gauss(vec2(a / 22., (y + 73.) / 8.8)) * lips;
  float lip = sat(.42 * lipZone + .72 * vermilion + .6 * oral);
  float mouthLine = -72.86 - .51 * cos(.31 * x + .14) + .013 * x - .058 * max(0., a - 12.);
  float edgeTop = mouthLine + 6.36 - 1.47 * ridge(x - .71, 3.27) - .012 * a * a + .34 * freckle;
  float edgeBottom = mouthLine - 9.52 + .018 * a * a + .42 * freckle;
  float topLip = ridge(y - edgeTop, .63) * lipZone;
  float lowerLip = ridge(y - mouthLine + 4.87, 4.7) * lipZone;
  float seal = ridge(y - mouthLine, .74) * lipZone;
  float rolledLip = smoothstep(edgeBottom - 1., edgeBottom + .81, y) *
                    (1. - smoothstep(edgeTop - .52, edgeTop + .88, y)) * lipZone;
  lip = sat(.71 * lip + .49 * rolledLip);
  base = mix(base, vec3(.175, .060, .055) * (.73 + .49 * freckle), lip * .59 + oral * .31);
  base = mix(base, vec3(.209, .069, .072) * (.78 + .53 * freckle), lowerLip * .46);
  base *= 1. + .14 * topLip - .51 * seal;
  base *= 1. - .72 * oral;
  base *= 1. - .184 * eye - .17 * lacrimal - .24 * lid;
  float flush = noise(vec3(.71, .68, .72) * Q + 13.5);
  float capillary = (.57 * flush + .21 * freckle + .21 * soft - .49) *
                    (.52 + .45 * nose + .42 * cheek + .28 * temple);
  base *= 1. + vec3(.52, -.54, -.56) * capillary;

  float flushZone = sat(.75 * cheek + .55 * nose + .8 * ear + .4 * temple + .22 * face +
                        .3 * smoothstep(-150., -110., -y) * (1. - face));
  base *= mix(vec3(1.), vec3(1.075, .85, .83),
              exertion * .6 * flushZone * (.6 + .8 * flush) * (1. - .85 * pallor));

  float drained = pallor * face * (.55 + .45 * flushZone);
  base = mix(base, dot(base, vec3(.3, .5, .2)) * vec3(1.2, 1.04, .9), .38 * drained);
  base = mix(base, vec3(.2, .118, .108) * (.8 + .4 * freckle), .42 * pallor * lip);
  float vessel = noise(Q * .146 + .38 * cloud);
  float pigment = gauss(vec2((a - 34.) / 22., (y - 32.) / 19.)) + cheek * .84 + .62 * nose;
  base *= mix(vec3(1.), vec3(1.048, .768, .72),
              sat((.4 * vessel + .46 * cloud + .35 * freckle - .43) * 2.4) * pigment * face);
  base *= mix(vec3(1.), vec3(.87, .66, .66), trough * .74);

  base *= mix(vec3(1.), vec3(.864, .96, 1.023), density.y * (.48 + .49 * soft));
  base *= vec3(.966, .987, 1.031);
  float orbitalTint = gauss(vec2((a - 29.) / 17., (y + 5.1) / 5.41)) * face;
  base *= mix(vec3(1.), vec3(.93, .736, .724), orbitalTint);
  float freckled = smoothstep(.64, .869, freckle + .086 * (cloud - .41)) * sunExposed;
  base *= mix(vec3(1.), vec3(.758, .671, .537), freckled);
  base *= mix(.77, 1., smoothstep(-213., -125., y));
  air = pow(air, 1.075);
  air = mix(air, .948, min(1., bridge * 1.16 + .27 * trough + .13 * arch));
  float hood = gauss(vec2((a - 30.) / 21., (y - 3.4 - .06 * (a - 24.)) / 5.5)) * face;
  air *= 1. - .091 * hood - .043 * arch;

  float crease = 0.;
  for (int i = 0; i < 3; i++) {
    float j = float(i);
    float yr = 39. + 10.5 * j - 4. * sin(.070 * a) + 1.1 * sin(a * .172 + j) + .45 * soft;
    crease += ridge(y - yr, .43 + .15 * j) * ridge(a - 12., 31.);
    float yr2 = -6.1 - 2.6 * j + .029 * (a - 33.) * (a - 33.) + .42 * sin(a * .27 + j);
    crease += ridge(y - yr2, .39 + .09 * j) * ridge(a - 34., 13.);
  }
  float corrugator = abs(x + .54 + .55 * sin(.31 * y + .034 * x));
  float furrow = ridge(corrugator - 4.69 - .229 * (y - 13.), 1.06) * ridge(y - 13.5, 9.6);
  float furrow2 = ridge(corrugator - 11.62 - .25 * (y - 18.), .77) * ridge(y - 16.6, 8.31);
  crease += (1.69 * furrow + .91 * furrow2) * (.94 + 1.74 * expression.x);
  float bridgeCrease = ridge(y - 5.2 + .34 * sin(x * .58), .91) * ridge(x - 1., 7.41);
  crease += .87 * bridgeCrease + .57 * ridge(y - 8.9 - .83 * cos(x * .46), .74) * ridge(x, 5.2);
  crease +=
      .55 * ridge(y - 3.45 - .31 * abs(a - 54.) - .21 * sin(x * .71), .63) * ridge(a - 54., 6.74);

  float radialLine = (a - 46.);
  float limb =
      ridge(radialLine - 5.8, 6.38) * smoothstep(0., 4., radialLine) * smoothstep(-9., 2., z);
  float tail = y + 1.2 + .61 * cloud + .42 * sin(.79 * x + .35 * y) + .26 * freckle;
  float fan = ridge(tail - .18 * radialLine, .29) +
              .79 * ridge(tail + 1.41 + .136 * radialLine, .35) +
              .69 * ridge(tail + 2.72 + .391 * radialLine, .33);
  crease += fan * limb * (.43 + 1.07 * expression.y);
  float fold =
      ridge(a - 22. + .31 * (y + 50.) + .004 * (y + 50.) * (y + 50.), .89) * ridge(y + 52., 18.);
  crease = (crease + fold * (.72 + expression.y * 2.4)) * face;
  float helix = ridge(auricleU + 20.6 - .013 * (y + 12.) * (y + 12.) + .41 * freckle, 1.67) *
                ridge(y + 16., 14.5);
  float crus =
      ridge(y + 17. - .41 * (auricleU + 3.) + .52 * soft, 1.39) * ridge(auricleU + 2.55, 6.7);
  float notch = ridge(auricleU - .7 + .46 * soft, 1.25) * ridge(y + 32., 3.45);
  float foldEar = ear * (.72 * helix - 1.5 * crus + 1.09 * notch);
  crease += foldEar;
  base *= 1. - .19 * foldEar;
  vec2 detail = (texture2D(normalMap, atlas).rg - vec2(.498, .498)) * 2.;

  vec4 hurt = softTissue(Q, soft, freckle, fine) * (1. - clay);
  float taut = hurt.x;
  n = tangentNormal(n, atlas, detail * scan * (.91 - .39 * lid - .19 * side) * (1. - .68 * taut));
  float pore = ridge(noise(Q * 2.04 + freckle * .43) - .83, .098);

  vec2 compressed = smoothstep(vec2(.041), vec2(.27), -change);
  float stretch = smoothstep(.047, .39, max(change.x, change.y));
  float rush = sat(.71 * compressed.x + .74 * compressed.y);

  float gathered = smoothstep(2., 7., actual.y - y) * ridge(a - 34., 17.) * face;
  float eyeFold = y + 10.8 - .015 * (a - 32.) * (a - 32.) + .78 * cloud + .26 * freckle;
  float pleat = (ridge(eyeFold, .69) + .65 * ridge(eyeFold + 3.1 - .084 * (a - 29.), .58)) *
                gathered * (.46 + .54 * rush);
  crease += 1.76 * pleat;
  base *= 1. - .32 * pleat;

  vec2 uvVessel = (vec2(92. * atan(x, z + 78.), y) + vec2(200., 124.)) / vec2(400., 224.);
  vec2 superficial = texture2D(venousMap, uvVessel).rg;
  float exposed = (1. - .8 * lid) * (1. - .89 * inner) * (1. - .81 * ear) * (1. - .78 * lip) *
                  (1. - .84 * rush);

  float veinZone = sat(temple + .7 * ridge(y - 36., 20.) * face);
  float effort = (.9 + .36 * expression.x + .29 * expression.y) * (1. + 1.5 * exertion * veinZone);
  superficial *= exposed * effort * (.69 + .46 * cloud + .19 * soft);
  base *= 1. - vec3(.208, .045, .027) * superficial.r;
  float micro = .19 * superficial.g +
                (.065 * (fine - .5) + .105 * (freckle - .5) - .036 * pore + .031 * spot) *
                    (1. - .57 * stretch);
  float oblique = y + .18 * abs(x) + .43 * cloud + .09 * freckle;
  float tissue = ridge(noise(vec3(.201 * x, .677 * oblique, .152 * z)) - .4, .099);
  float verticalFold = ridge(noise(vec3(.59 * x + .29 * cloud, .172 * y, .124 * z)) - .59, .091);
  float fineFold = (tissue * compressed.y + verticalFold * compressed.x) * face * (1. - .77 * lid);
  crease *= (1. + rush * .59 - .49 * stretch) * (1. - .74 * taut);
  fineFold *= 1. - .8 * taut;
  micro *= 1. - .62 * taut;
  crease += (.51 + .43 * lip) * fineFold;
  base *= 1. + vec3(.013, -.022, -.027) * rush;
  base *= 1. - .048 * fineFold;
  float line = noise(vec3((Q.x - .008 * Q.x * (Q.y + 73.)) * 1.68, Q.y * .194, Q.z * .22));
  float lipFolds = sin(4.17 * x + .26 * y + line * 4.7 + 1.32 * soft);
  float stria = ridge(lipFolds - .91, .214) * smoothstep(.3, .8, line) * lip;
  float vertical = noise(vec3(.71 * Q.x + .14 * cloud + .05 * Q.y, .164 * Q.y, Q.z * .18));
  float channel = ridge(vertical - .52, .072) * lowerLip * smoothstep(.32, .67, freckle);
  stria += .87 * channel + .51 * ridge(line - .61, .098) * lip;
  micro += .16 * topLip - .17 * seal + .3 * exertion * veinZone * superficial.g;
  n = bump(n, micro + lip * .131 * (line - .5) - (.064 + .068 * compressed.x) * stria -
                  (.12 + .066 * expression.x) * crease);
  base *= 1. - .282 * stria - .084 * pore * (1. - taut);

  base *= mix(vec3(1.), vec3(1.05, .955, .94), taut);

  vec3 dermis = base * vec3(1.22, .74, .7) * (.86 + .3 * hurt.z);
  float flakes = hurt.y * (1. - hurt.y) * 4. * smoothstep(.45, .75, hurt.z / max(hurt.y, .01));
  float puncta = smoothstep(.8, .92, noise(Q * 3.3 + 5.) + .1 * (fine - .5)) * hurt.y;
  base = mix(base, dermis, .6 * hurt.y);
  base = mix(base, base * 1.28 + vec3(.018, .015, .013), .45 * flakes);
  base *= 1. - .6 * puncta * vec3(.25, .9, .9);
  base *= 1. - .173 * min(1.71, crease);
  oil = sat(.32 + .52 * nose + .37 * lip + .31 * cheek + .27 * temple + .31 * lid + .26 * ear +
            .52 * ridge(y - 39., 22.) + .61 * (soft - .5));
  float clear = (1. + .33 * stretch - .29 * rush) * (.39 + .51 * cloud + .50 * freckle) *
                (1. - .29 * lip) * (1. - .22 * pore);
  shine = (.028 + .051 * oil) * clear;
  tight = (.013 + .104 * oil) * clear;
  gloss = 39. + 30. * oil + 34. * taut;
  shine += .03 * taut;
  tight += .075 * taut;

  shine *= 1. - .55 * hurt.y;
  tight *= 1. - .72 * hurt.y;
  translucency = 1.;
  wet = .101 * lip + .053 * face + .184 * lid + .064 * temple;
  float wetRim = lip * ridge(y - mouthLine, 3.4) * (1. - inner) * (.48 + .52 * freckle);
  float turned = wetRim * smoothstep(2.4, 8.8, length(actual - Q));
  base *= 1. + vec3(.39, .048, .02) * turned;
  wet += .48 * wetRim;
  tight += .096 * wetRim;

  float pores = smoothstep(.659, .868, .56 * flush + .64 * fine - .09 * soft);
  float filmDepth = texture2D(moistureMap, Q.xy / vec2(160., 200.) + vec2(.5, .6)).r;
  float hydration = (.31 + .48 * oil + .37 * pores) * filmDepth * face * (1. - .73 * density.y) *
                    (1. - .93 * lip) * (1. + .85 * exertion);

  float tearing = sat(1.15 * max(marks[4].x, marks[5].x) + .4 * max(marks[6].x, marks[7].x) - .2);
  float sideTear = x < 0. ? max(marks[4].x, marks[6].x) : max(marks[5].x, marks[7].x);
  float tearY = -9. - y;
  float tear = rivulet(vec2(a - 22.6 - .17 * max(tearY, 0.) - .6 * sin(.21 * tearY), tearY),
                       tearing * sideTear * 46., .42, 3.7, .3 * (fine - .5)) *
               smoothstep(.05, .3, tearing) * face;
  wet += .85 * tear;
  tight += .33 * tear;
  shine += .04 * tear;
  base *= 1. - .1 * tear;
  float trackFilm = texture2D(filmTrails, Q.xy / vec2(160., 120.) + vec2(.5, .333333)).r *
                    smoothstep(-32., -5., z);
  n = bump(n, .112 * trackFilm);
  base *= 1. - .216 * trackFilm;
  n = normalize(mix(n, geometric, .24 * trackFilm));
  wet += .36 * hydration + .34 * trackFilm + .55 * hurt.w;
  tight += .18 * hurt.w;
  n = bump(n, -.21 * hurt.z + .05 * taut * soft + .1 * tear);
  tight += .061 * hydration + .229 * trackFilm;
  shine += .051 * trackFilm;
  float hairline = smoothstep(.02, .91, density.x + .12 * (freckle - .5) + .1 * (soft - .5));
  float shave = density.y * (.88 + .26 * freckle);
  float tuft = gauss(vec2((x + .72) / 8.25, (y + 87.34) / 5.12)) * face;
  float shortRoots = smoothstep(.012, .36, density.x) * (1. - hairline);
  base *= 1. - .195 * shave - .085 * density.z - .391 * tuft - .47 * shortRoots;
  base = mix(base, vec3(.023, .013, .009) * (.42 + .76 * freckle + .4 * fine), pow(hairline, .53));
  shine *= 1. - .7 * hairline - .34 * shave;
  tight *= 1. - .87 * hairline - .45 * shave;

  float collar = y + 222. - 53. * smoothstep(0., 95., a) - 63. * (1. - smoothstep(-172., -45., z));
  float shirt = 1. - smoothstep(-.47, .22, collar);
  float band = 1. - smoothstep(9.8, 10.4, -collar);
  float thread = ridge(collar + 1.7, .41) + ridge(collar + 8.8, .34);
  float stitch = thread * smoothstep(.1, .44, cos(2.81 * x + 1.16 * z));
  float grain = sin(6.1 * y + 1.4 * x + .47 * z) * sin(4.9 * x - 1.35 * y + 3.1 * z);
  float ledge = ridge(collar + .96, 1.22) - ridge(collar + 10.4, .79);
  float foldHeight = sin(.182 * x + .135 * z + .064 * y + soft * .38) * ridge(a - 120., 58.);
  float width = a + .11 * (y + 206.) + .035 * z;
  float tape = ridge(width - 139., 3.71) + ridge(width - 130., 1.7);
  vec3 cloth = mix(vec3(.011, .016, .026), vec3(.022, .033, .049), .39 + .48 * band + .16 * soft);
  cloth *= .72 + .35 * fine + .16 * grain + .34 * stitch;
  cloth = mix(cloth, vec3(.41, .045, .021), tape);
  vec3 weave = bump(
      geometric, .078 * grain + .08 * (fine - .5) + .73 * ledge + .11 * thread + 1.47 * foldHeight);
  base = mix(base, cloth, shirt);
  n = normalize(mix(n, weave, shirt));
  shine = mix(shine, .019, shirt);
  tight *= 1. - .97 * shirt;
  air *= 1. - .31 * ridge(collar - .41, 1.92);
  woundWater = sat(.85 * hydration + trackFilm);
  vec4 pools = stains(Q, freckle, fine, soft, base);
  n = bump(n, .09 * pools.x + .17 * pools.y - .49 * pools.w - 1.35 * woundGape + .5 * woundRim);

  air *= 1. - .55 * woundGape;
  tight = mix(tight, .41, pools.x);
  wet = mix(wet, 1.08, pools.x) * (1. - .68 * pools.w);

  wet *= 1. - .72 * woundClot;
  tight *= 1. - .58 * woundClot;
  n = bump(n, .16 * woundClot * (fine + .6 * freckle));
  shine = mix(shine, .057, pools.x);
  translucency *= 1. - .89 * pools.x;
  if (clay > .5) {
    base = matte * shade;
    n = bump(geometric, .011 * fine);
    shine = .038;
    tight = .005;
    gloss = 19.;
    wet = 0.;
  }
#endif
#ifdef LEATHER
  float lacquer;
  n = hideNormal(n, base, lacquer);
  shine = .052 * lacquer;
  tight = .218 * lacquer;
  gloss = 36.;
  vec3 specular = area(n, v, vec3(-.42, .81, .5), vec2(.37, .125), vec3(.12, .116, .103));
  base += specular * .77 * lacquer;
#endif
#ifdef WRAP
  float weave = noise(Q * 1.8) + .23 * cos(Q.z * 5.);
  n = bump(n, .024 * weave);
  base *= .91 + .12 * weave;
  translucency = 1.;
#endif
#ifdef TRIM
  tight = .052;
#endif
#ifdef INTERIOR
  if (cutaway.x > .5 && Q.x * cutaway.y >= 0.) discard;
  base = vec3(.026, .0011, .003);
  shine = 0.;
  tight = 0.;
#endif
#ifdef ANATOMY
  anatomyMaterial(base, n, shine, tight, gloss, wet, air, translucency);
#endif
#ifdef EYE
  float tear, margin;
  base = ocular(Q, closed, tear, margin);
  n = cornealNormal(n);
  shine = .003;
  tight = .002;
  gloss = 42.;
#endif
  if (clay > .5) {
#if !defined(SKIN) && !defined(EYE)
    base = matte;
#ifndef LEATHER
    tight = .015;
#endif
#else
#ifdef EYE
    base = vec3(dot(base, vec3(.333)));
#endif
#endif
    keyColor = vec3(1.24, 1.21, 1.17);
    rimColor = vec3(1.53, 1.68, 1.88);
    fillColor = vec3(.18, .194, .215);
    sky = vec3(.077, .087, .106);
  }
  visibility = min(visibility, shadow(dot(geometric, mainL)));
  vec3 normalD = mix(n, geometric, translucency * .56);
#ifdef SKIN
  vec3 orbital = normalize(radial);
  normalD = mix(normalD, orbital, .44 * trough * (1. - clay));
#endif
  float mu = dot(normalD, mainL);
  float edgeL = max(dot(mix(n, geometric, .39), rimL), 0.);
  float opposite = max(0., dot(geometric, kicker));
#ifdef SKIN
  float rimVisible = mix(1., .57 + .43 * smoothstep(38., 69., a), face * (1. - clay));
  rimColor *= rimVisible;
  opposite *= rimVisible;
#endif
  float NoV = sat(dot(n, v)), fres = pow(1. - NoV, 3.);
  vec3 wrap = vec3(.36, .21, .155) * translucency;
  vec3 diffuse = max(vec3(0.), (mu + wrap) / (1. + wrap));
  vec3 bounce = sky * (1. + .36 * n.y);
  vec3 lighting = bounce + keyColor * diffuse * visibility + fillColor * max(0., dot(n, fillL)) +
                  rimColor * edgeL * edgeL + vec3(.56, .425, .34) * opposite;
#if defined(SKIN) || defined(EYE) || defined(ANATOMY)

  float facing = sat(.29 + .71 * dot(delta, normalD) / max(1., len));
  float padBounce = gloveShadow * pow(59. / max(59., len), 2.) * facing * (1. - clay);
  lighting += vec3(.226, .015, .009) * padBounce;
#endif
#ifdef DIFFUSE_PASS
  if (Q.y < -160. || inner > .5) discard;
  float layerDepth = clamp(.5 + (-P.z - focusDepth) / 448., .04, .985);
  vec3 excitation = lighting * sqrt(max(base, vec3(.00001))) * pow(max(air, .001), .87);
  gl_FragColor = vec4(.59 * excitation, layerDepth);
  return;
#endif
  float gloss2 = 118. + 146. * wet;
  float clarity = 1.;
#ifdef SKIN

  vec3 dx = dFdx(n), dy = dFdy(n);
  float variation = dot(dx, dx) + dot(dy, dy);
  clarity = 1. / (1. + min(.91, variation * 4.6));
#endif
  float H = shine * spec(n, v, mainL, gloss) + tight * spec(n, v, mainL, gloss2) +
            wet * .52 * clarity * spec(n, v, mainL, 536. * clarity);
  vec3 sheen = keyColor * H * visibility;
  sheen += rimColor * (shine * spec(n, v, rimL, 27.) + tight * spec(n, v, rimL, 97.)) *
           (1.16 + fres * 2.);
  sheen += fillColor * (shine * spec(n, v, fillL, 30.) + .57 * tight * spec(n, v, fillL, 149.));
  sheen += vec3(1., .74, .64) *
           (.76 * shine * spec(n, v, kicker, 41.) + .88 * tight * spec(n, v, kicker, 135.));
  vec3 rgb = base * lighting + sheen + fres * (.011 + .126 * edgeL * rimColor);
#ifdef SKIN
#ifndef DIFFUSE_PASS
  if (clay < .5 && (cutaway.x < .5 || abs(cutaway.y) > .5)) {
    vec4 irradiance = texture2D(scatterMap, gl_FragCoord.xy / drawingSize);
    float z = clamp(.5 + (-P.z - focusDepth) / 448., .04, .985);
    float inside = 1. - smoothstep(.005, .019, abs(z - irradiance.w));
    float useScatter = inside * (1. - .94 * hairline) * (1. - .79 * pools.x) * (1. - shirt);
    vec3 through = irradiance.rgb * sqrt(max(base, vec3(.00001))) / (.59 * pow(max(.15, air), .87));
    rgb += (through - base * lighting) * vec3(.78, .56, .41) * useScatter;
  }
#endif
  float browLift = gauss(vec2(Q.x / 8.1, (Q.y - 6.9) / 6.5)) * face;
  vec3 warm = vec3(.058, .027, .019) * browLift * (.63 + .7 * freckle);
  vec3 thin = vec3(.45, .059, .026) * ear * (edgeL + .78 * opposite + .052) * (1. - .73 * bowl) *
              (.64 + .44 * soft + .35 * freckle);

  float grazing = 1. - smoothstep(.27, .59, dot(v, normalize(radial)));
  float outline = pow(1. - sat(dot(geometric, v)), 4.3) * max(ear * .86, grazing);
  outline *= smoothstep(.09, .45, abs(geometric.x) + max(0., geometric.y) * .31);
  vec3 backlight = vec3(.43, .911, 1.49) * outline * (.26 + .85 * edgeL + .68 * opposite);

  vec3 orbitScatter =
      base * vec3(.137, .092, .066) * (.54 * trough + .49 * arch + .16 * eye + .81 * bridge);
  float lower =
      -5.93 + .0131 * (a - 34.1) * (a - 34.1) + .015 * max(0., a - 38.) * max(0., a - 38.);
  float canthus = smoothstep(21.8, 24.2, a) * (1. - smoothstep(42., 46., a)) * face;
  float rimWet = (ridge(y - lower + .19, .157) + .154 * ridge(y - lower + .49, .36)) * canthus;
  vec3 wetEdge = vec3(.63, .72, .79) * rimWet * (.04 + .56 * smoothstep(.49, .9, flush)) *
                 smoothstep(.13, .72, dot(v, geometric)) * visibility;
  float catches = .18 + .82 * spec(n, v, mainL, 4.) + .74 * spec(n, v, rimL, 4.);
  vec3 pinlights = vec3(.95, .94, .91) * (.021 * pores + .016 * ridge(fine - .89, .09)) *
                   hydration * catches * (.19 + .81 * oil) * (.35 + .65 * visibility) *
                   (1. - .9 * hairline) * (1. - pools.x);

  float fuzz = pow(1. - sat(dot(v, geometric)), 3.2) * (1. - .93 * hairline) * (1. - .85 * lip) *
               (1. - .9 * lid);
  vec3 peach = fuzz * (.33 + .67 * freckle) * (.45 + .55 * fine) * vec3(.124, .084, .049) *
               (.27 + 1.6 * opposite + .86 * edgeL);
  rgb += (warm + orbitScatter + wetEdge + pinlights + thin +
          (peach + backlight * (1. - .67 * hairline)) * (1. - shirt)) *
         (1. - clay);
  vec3 inside =
      mix(vec3(.013, .00065, .0013), vec3(.0027, .00018, .00037), smoothstep(-22., 18., -Q.z));
  vec3 glints = area(n, v, vec3(.52, .42, .74), vec2(.14, .059), vec3(.51, .63, .8)) +
                area(n, v, vec3(-.37, .61, .69), vec2(.33, .045), vec3(.79, .72, .58));
  rgb += glints * turned * visibility * clarity * (1. - clay);
  rgb = mix(rgb, inside + .017 * sheen, inner * (1. - .76 * clay));
  rgb *= smoothstep(-462., -268., Q.y);
#endif
#ifdef EYE
  rgb = mix(rgb, base * vec3(.45, .46, .489), .62);
  rgb += tearFilm(n, v, tear, margin) * (.54 + .46 * visibility);
  rgb *= 1. - .72 * closed;
#endif
#ifdef ANATOMY
#ifdef DENTAL

  if (cutaway.x < .5 || Q.x * cutaway.y < 0.) {
    vec3 lights = area(n, v, vec3(-.25, .48, .79), vec2(.20, .029), vec3(.91, .81, .69)) +
                  area(n, v, vec3(.54, .19, .73), vec2(.092, .043), vec3(.51, .66, .88)) +
                  area(n, v, vec3(.37, -.31, .84), vec2(.21, .046), vec3(1.38, 1.4, 1.45)) +
                  area(n, v, vec3(-.15, -.14, .92), vec2(.105, .035), vec3(1.1, .96, .82));
    rgb += (lights + vec3(.29, .195, .12) * spec(n, v, vec3(.03, -.18, .94), 26.)) * wet * 1.03;
  }
#endif
  if (abs(region.y - selectedPart) < .25)
    rgb = mix(rgb, vec3(.044, .46, .55), .20 + fres * .38) + vec3(.008, .037, .044);
#endif
  rgb *= pow(air, 1.59);
  rgb = film(rgb * 1.22);
#ifdef SKIN

  float contourWidth = max(.002, fwidth(padLoad));
  if (padLoad > .018) {
    vec3 tone = mix(vec3(1., .19, .025), vec3(1., .89, .34), smoothstep(.09, .86, padLoad));
    float edge = min(abs(padLoad - .08), min(abs(padLoad - .36), abs(padLoad - .64)));
    float lines = 1. - smoothstep(.35 * contourWidth, 1.35 * contourWidth, edge);
    rgb = mix(rgb, tone, (.26 + .48 * padLoad) * smoothstep(.018, .12, padLoad));
    rgb = mix(rgb, vec3(1., .87, .54), lines * .81 * smoothstep(.018, .075, padLoad));
  }
#endif
  gl_FragColor = vec4(rgb, opacity);
#include <colorspace_fragment>
  gl_FragColor.rgb += (hash(vec3(gl_FragCoord.xy, .31)) - .5) / 230.;
}

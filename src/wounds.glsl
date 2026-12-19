uniform vec4 marks[10];

uniform vec4 injury[10];

uniform float wiping[10];
uniform vec2 transfer;
#ifdef SKIN
varying vec4 loaded;
uniform float delayed;
uniform vec2 woundShift[8];

float woundWater = 0.;
float woundClot = 0.;

float woundGape = 0.;
float woundRim = 0.;

vec3 gash(float t, float d, float halfLength, float gape, float jag) {
  if (gape <= 0.) return vec3(0.);
  float l = t / halfLength;
  float lens = sqrt(max(0., 1. - l * l));
  float h = (gape * (.72 + .28 * cos(2.7 * l + 3. * jag)) + .03) * lens + .001;
  float dd = d + .22 * jag * lens;
  float inside = (1. - smoothstep(h * .78, h, abs(dd))) * step(abs(l), 1.);
  float depth = inside * sat(1. - .75 * dd * dd / (h * h + .0001));
  float rim = (abs(dd) - h - .5) / .8;
  float margin = exp(-rim * rim) * lens * smoothstep(.08, .7, gape);
  float fat = inside * smoothstep(.85, 1.7, gape) * smoothstep(.3, .75, abs(dd) / max(h, .01));
  return vec3(depth, margin, fat) * smoothstep(0., .14, gape);
}
vec4 injuryAt(int region, float side) {
  return mix(injury[region], injury[region + 1], side);
}

vec4 softTissue(vec3 p, float soft, float freckle, float fine) {
  float x = p.x, y = p.y, z = p.z, a = abs(x);
  float warp = .9 * (soft - .5) + .5 * (freckle - .5);
  float side = smoothstep(-11., 11., x + 6. * warp);
  vec4 mouth = injuryAt(0, side), cheek = injuryAt(2, side), nose = injuryAt(4, side);
  vec4 eye = injuryAt(6, side), jaw = injuryAt(8, side);
  float face = smoothstep(-19., 4., z);
  float lip = smoothstep(8., 22., z + .017 * x * x);
  vec2 q = vec2(a, y) + vec2(2.6, 2.1) * warp;

  float lids = gauss((q - vec2(33., -4.)) / vec2(19., 13.)) * smoothstep(-6., 7., z);
  float knot = gauss((q - vec2(47., -31.)) / vec2(17., 15.)) * smoothstep(-26., 6., z);
  float ridgeBrow = gauss((q - vec2(39., 9.)) / vec2(15., 7.)) * face;
  float lips = gauss((q - vec2(10., -74.)) / vec2(19., 10.)) * lip;
  float bridge = gauss((q - vec2(6., -30.)) / vec2(10., 17.)) * smoothstep(10., 24., z);
  float chin = gauss((q - vec2(33., -95.)) / vec2(26., 17.)) * smoothstep(-46., -6., z);
  float edema = max(max((lids + .8 * ridgeBrow) * eye.x, knot * cheek.x),
                    max(max(lips * mouth.x, bridge * nose.x), chin * jaw.x));

  float tipNose = gauss((q - vec2(5., -36.)) / vec2(9., 12.)) * smoothstep(14., 30., z);
  float scrapeZone = max(
      max(ridgeBrow * eye.y, (knot + .4 * gauss((q - vec2(50., -20.)) / vec2(12., 9.))) * cheek.y),
      max(max((bridge + tipNose) * nose.y, chin * jaw.y), lips * .55 * mouth.y));

  float printed = 1. - exp(-1.15 * (loaded.x + loaded.y * smoothstep(0., 30., expression.w)));
  scrapeZone *= .25 + .75 * printed;

  vec3 streak = vec3(.085 * x + .4 * warp, .95 * y + .3 * z, .11 * z);
  float fibres = noise(streak * vec3(1., 1.6, 1.)) * .6 + .4 * noise(streak * vec3(2.1, 3.7, 2.));
  float islands = noise(p * .29 + 3.1);
  float graze = smoothstep(.25, .62, scrapeZone * (.7 + .6 * islands) + .35 * (fibres - .5) - .12);
  float relief = fibres * .7 + .3 * fine;
  float serum = graze * smoothstep(.45, .85, fibres + .25 * (fine - .5));
  return vec4(sat(edema), graze, relief * graze, serum);
}
float rivulet(vec2 q, float lengthMm, float width, float seed, float crackle) {
  width *= 1.7;
  float y = q.y, run = max(0., lengthMm);
  float drift = (.62 * sin(.31 * y + seed) + .39 * sin(.58 * y + 1.71 * seed) + .44 * crackle) *
                smoothstep(-.6, 5., y);
  float x = q.x - drift;
  float wander = .71 + .16 * sin(.86 * y + seed) + .095 * sin(1.41 * y) + .072 * crackle;
  float channel = (1. - smoothstep(.18, .89, abs(x) / (width * wander + .0001))) *
                  smoothstep(-1., .3, y) * (1. - smoothstep(run - .51, run + .86, y));
  float drop = gauss(vec2(x / (width * .82 + .16), (y - run) / (1.3 * width + .01)));
  return max(channel, min(1., drop * 1.59)) * smoothstep(0., 1.44, run);
}
vec4 marksAt(int region, float side) {
  return mix(marks[region], marks[region + 1], side);
}
vec4 stains(vec3 p, float freckle, float fine, float soft, inout vec3 pigment) {
  float x = p.x, y = p.y, z = p.z, a = abs(x);
  float side = smoothstep(-3., 3., x);
  float s = side * 2. - 1.;
  vec4 mouth = marksAt(0, side);
  vec4 cheek = marksAt(2, side);
  vec4 nose = marksAt(4, side);
  vec4 eye = marksAt(6, side);
  vec4 jaw = marksAt(8, side);
  float face = smoothstep(-19., 4., z);
  float lip = smoothstep(8., 22., z + .017 * x * x);
  float random = 1.18 * (soft - .5) + .69 * (freckle - .5) + .38 * (fine - .5);
  float clots = noise(p * .18 + 4.5);
  float edges = .55 * random + .32 * (clots - .5);
  vec2 q = vec2(a, y) + vec2(3.4 * edges, 2.6 * edges);

  float sideB = smoothstep(-6., 6., x + 5. * edges);
  mouth = marksAt(0, sideB);
  nose = marksAt(4, sideB);
  float orbit = gauss((q - vec2(35., -5.)) / vec2(22., 16.)) * smoothstep(-9., 6., z);
  float shiner = gauss((q - vec2(35., -12.5)) / vec2(17., 6.5)) * face;
  float pin = gauss((q - vec2(39., 8.)) / vec2(14., 7.)) * face;
  float malar = gauss((q - vec2(46., -32.)) / vec2(21., 24.)) * smoothstep(-29., 5., z);
  float below = gauss((q - vec2(53., -46.)) / vec2(14., 21.)) * smoothstep(-37., 0., z);
  float bridge = gauss((q - vec2(8., -29.)) / vec2(12., 19.)) * smoothstep(10., 24., z);
  float nares = gauss((q - vec2(11., -43.)) / vec2(9., 8.)) * smoothstep(14., 23., z);
  float vermilion = gauss((q - vec2(10., -73.)) / vec2(17., 12.)) * lip;
  float chin = gauss((q - vec2(37., -94.)) / vec2(28., 18.)) * smoothstep(-46., -6., z);

  float sideC = smoothstep(-11., 11., x + 5. * edges);
  vec4 mouthC = marksAt(0, sideC), noseC = marksAt(4, sideC), jawC = marksAt(8, sideC);
  float irritation =
      max(max(mouthC.x * vermilion, (.8 * bridge + nares * .6) * noseC.x),
          max((orbit + .4 * pin) * eye.x, max((malar + .54 * below) * cheek.x, chin * jawC.x)));

  float medial = gauss((q - vec2(19., -11.)) / vec2(11., 6.5)) * face;
  float nasal = max(noseC.y, .75 * max(marks[4].y, marks[5].y));
  float purple = max(max((orbit * .65 + .81 * shiner + .64 * pin) * eye.y, chin * jawC.y),
                     max(max((malar * .63 + below * .65 + .36 * shiner) * cheek.y,
                             max(bridge * 1.05 * noseC.y, 1.15 * medial * nasal)),
                         mouthC.y * vermilion));

  float time = expression.w;
  vec2 touch = loaded.zw / max(loaded.y, .0001);
  float flush = smoothstep(touch.y, touch.y + 128., time);
  float overlap =
      smoothstep(touch.x, touch.x + 6., time) * (1. - smoothstep(touch.y, touch.y + 17., time));
  float blanch = (1. - exp(-2.9 * loaded.y)) * overlap;
  float printStrength = (1. - exp(-1.92 * (loaded.x + flush * loaded.y))) * step(-100., time);

  vec3 wq = p * .105 + vec3(1.7 * clots, 1.3 * random, .9 * soft);
  float blot = .56 * noise(wq) + .29 * noise(wq * 2.3 + 7.1) + .15 * fine;
  float mottle = sat(.5 + 1.5 * (blot - .5) + .55 * (clots - .5) + .4 * random);

  float mask = sat(irritation * (.22 + .58 * mottle) + printStrength * (.25 + .6 * mottle));

  purple += delayed * .29 * printStrength * smoothstep(.01, .23, purple);
  float purpleEdge = sat(purple * (.55 + .46 * clots + .67 * edges + .52 * printStrength));

  float lobes = noise(p * .047 + vec3(3., 1., 7.) + .6 * blot);
  float depth =
      smoothstep(.04, .42, purpleEdge - .36 * (blot - .5) - .3 * (lobes - .5)) * sat(purple * 2.3);

  float core = smoothstep(.35, 1.05, purpleEdge * (.55 + .85 * blot) - .3 * (lobes - .5));
  depth *= .42 + .68 * core;

  pigment = mix(pigment, pigment * vec3(1.11, 1.38, 1.54) + vec3(.046, .021, .01), blanch * .51);

  vec3 oxy = vec3(.16, 1., .86);
  vec3 deoxy = vec3(.84, 1., .42);
  pigment *= exp(-oxy * mask * (.63 - .36 * delayed));
  float pinpricks =
      smoothstep(.7, .86, freckle) * smoothstep(.46, .68, soft) * smoothstep(.38, .72, fine);

  float stipple = smoothstep(.79, .9, noise(p * 2.9 + 11.) + .12 * (fine - .5)) *
                  smoothstep(.35, .7, noise(p * .7));
  pigment *= exp(-oxy * (1.34 - .64 * delayed) * printStrength *
                 max(pinpricks, stipple * (.4 + .6 * mask)));

  float maturity =
      max(max(injuryAt(6, sideC).z * (orbit + shiner), injuryAt(2, sideC).z * (malar + below)),
          max(injuryAt(0, sideC).z * vermilion,
              max(injuryAt(4, sideC).z * (bridge + medial), injuryAt(8, sideC).z * chin)));
  float margin = sat(smoothstep(.02, .4, purpleEdge) - smoothstep(.5, 1., core));
  vec3 biliverdin = vec3(.62, .08, .4), bilirubin = vec3(.02, .13, .9);
  vec3 broken = mix(biliverdin, bilirubin, smoothstep(.3, .9, maturity + .25 * (blot - .5)));
  pigment *= exp(-broken * margin * maturity * .85);
  pigment *= exp(-deoxy * depth * (1.55 - .45 * maturity));

  pigment += vec3(.009, .0015, .012) * depth;

  float seed = 3.1 * s + .51;
  vec2 lm = mix(woundShift[0], woundShift[1], side);
  vec2 brow = mix(woundShift[6], woundShift[7], side);
  vec2 cheekShift = mix(woundShift[2], woundShift[3], side);
  float lx = a - (12.1 + s * 1.93) - lm.x;
  float my = y - lm.y;
  float split = lx + .21 * (my + 75.) + .56 * random + .21 * sin(y * 2.5);

  float scale = sqrt(sat(mouth.z));
  float aperture = (.14 + .25 * scale) * clamp(1. + 2.13 * change.x, .37, 1.65);
  float span = 1.03 + 2.5 * scale;
  float gap = ridge(split, aperture) * ridge(my + 76.8, span);
  float notch = gap * smoothstep(.0, .2, mouth.z) * lip;
  float m = ridge(split, aperture + .18) * ridge(my + 76.8, span + .3);
  float smear =
      gauss(vec2((lx + 1.8) / 7.2, (my + 75.) / 3.9)) * (.42 + .71 * clots + .39 * random);
  m = max(m * 1.74, smear * .83);
  m = max(m, rivulet(vec2(lx - .107 * (-79. - my), -79. - my), mouth.w * 33., 1.06, seed, edges));
  m = max(m, .41 * rivulet(vec2(lx - 2.1 - .141 * (-79. - my), -78. - my),
                           max(0., mouth.w - .2) * 17., .59, seed + .8, edges));
  m = m * mouth.z * lip + .26 * notch * (1. - scale);
  float nx = a - 10.7 - .82 * s;
  float dripY = -46. - y;
  float n = gauss(vec2(nx / 4.2, (y + 46.9) / 2.31)) * (1.12 + .45 * random);
  float noseX = nx - .209 * max(dripY, 0.) - 1.4 * sin(.135 * dripY);
  n = max(n, rivulet(vec2(noseX, dripY), nose.w * 56., 1.17, seed + .73, edges));
  n = max(n, .42 * rivulet(vec2(nx + 1.9 - .041 * dripY, dripY), max(0., nose.w - .22) * 29., .89,
                           seed, edges));
  n *= nose.z * lip;
  float ex = a - 41.8 + s * 1.4 - brow.x;
  float cut = 8.45 + brow.y - .218 * ex + .42 * random + .64 * sin(ex * .39);
  float e = ridge(y - cut, .91) * ridge(ex, 6.1) * (1.56 + .82 * random);
  e += gauss(vec2(ex / 7.5, (y - cut) / 2.9)) * (.22 + .56 * clots + .44 * edges);
  float browY = 7.8 + brow.y - y;
  float browX = ex - 1.85 - 6.97 * smoothstep(-1., 13., browY) - .082 * browY;
  e = max(e, rivulet(vec2(browX, browY), eye.w * 58., .91, seed + .25, edges));
  e = max(e, .52 * rivulet(vec2(browX - 2.87, browY), max(0., eye.w - .29) * 23., .72, seed + .17,
                           edges));
  e *= eye.z * smoothstep(-17., 6., z);
  float cx = a - 48. - cheekShift.x;
  float cy = y - cheekShift.y;
  float c = gauss(vec2(cx / 7., (cy + 29. - .5 * cx) / 2.96)) * (.34 + freckle + .58 * random);
  c = max(c,
          rivulet(vec2(cx - .41 - .147 * (-29. - cy), -29. - cy), cheek.w * 38., .9, seed, edges));
  c *= cheek.z * smoothstep(-34., 4., z);

  float jag = .9 * (fine - .5) + .6 * (freckle - .5);
  vec3 gb =
      gash(ex, y - cut, 5.2 + 3.4 * eye.z, (.12 + 1.55 * eye.z) * smoothstep(.02, .3, eye.z), jag) *
      smoothstep(-17., 6., z);
  vec3 gc = gash(cx, (cy + 29. - .5 * cx) * .894, 3.6 + 2.2 * cheek.z,
                 (.1 + .95 * cheek.z) * smoothstep(.02, .3, cheek.z), jag) *
            smoothstep(-34., 4., z);
  woundGape = max(gb.x, gc.x);
  woundRim = max(gb.y, gc.y);
  float fatty = max(gb.z, gc.z);

  float pool = sat(max(max(m, n), max(e, c)));

  float diluted = woundWater * (1. - smoothstep(.45, .9, pool));
  float spread = pool * (1. + .55 * diluted);
  float edge = smoothstep(.03 - .02 * diluted, .61, spread);
  float depthRed = smoothstep(.38, .91, pool);

  float thick = pow(pool, 1.35) * (1.75 - .95 * diluted) * (.88 + .24 * random);

  vec3 transmit = exp(-thick * vec3(.14, 7., 8.5));
  vec3 body = vec3(.135, .0042, .005) * (.9 + .2 * clots);
  vec3 blood =
      mix(pigment * transmit * transmit * vec3(1.12, 1., 1.), body, smoothstep(.3, 1.25, thick));

  vec4 mouthI = injuryAt(0, side), cheekI = injuryAt(2, side), noseI = injuryAt(4, side),
       eyeI = injuryAt(6, side);
  float dry = max(max(m * mouthI.w, n * noseI.w), max(e * eyeI.w, c * cheekI.w)) / max(pool, .001);
  woundClot = sat(dry * (1.15 - .8 * depthRed) + .25 * dry * (clots - .5)) * edge;

  float dense = thick * 1.6 + .05;
  vec3 dried = mix(pigment * exp(-dense * vec3(.9, 6., 7.)),
                   vec3(.07, .016, .01) * (.8 + .4 * clots), smoothstep(.5, 1.4, dense));
  blood = mix(blood, dried, woundClot * .8);
  pigment = mix(pigment, blood, edge);

  float smM = mix(wiping[0], wiping[1], sideC), smC = mix(wiping[2], wiping[3], side);
  float smN = mix(wiping[4], wiping[5], sideC), smE = mix(wiping[6], wiping[7], side),
        smJ = mix(wiping[8], wiping[9], sideC);
  float smearZone = max(max(smM * (.9 * vermilion + .4 * chin), smN * (.75 * bridge + .8 * nares)),
                        max(smE * (.8 * orbit + .5 * pin + .35 * malar),
                            max(smC * (malar + .6 * below), smJ * chin)));
  vec3 dq = vec3(.042 * x + .6 * edges, .34 * y + .12 * z + .9 * edges, .07 * z);
  float drag = .5 * noise(dq) + .25 * noise(dq * 2.3 + 5.) + .25 * noise(p * .15 + 2.);
  float wiped = smearZone * smoothstep(.45, .82, drag + .3 * smearZone - .22);
  float filmThick = wiped * (.1 + .22 * clots) * (1. - .6 * woundWater);
  vec3 tint = exp(-filmThick * vec3(.5, 6., 7.));
  vec3 driedTint = exp(-filmThick * vec3(1.4, 5.2, 6.2));
  pigment *= mix(tint, driedTint, .55 * smoothstep(.3, .7, clots + .2 * (fine - .5)));
  edge = max(edge, .3 * smoothstep(.15, .6, wiped) * (1. - .6 * smoothstep(.3, .7, clots)));

  pigment *= mix(vec3(1.), vec3(.78, .5, .52), sat(woundRim * 1.3));
  vec3 raw = mix(vec3(.21, .022, .018), vec3(.04, .0025, .003), woundGape * woundGape);
  float lobule = smoothstep(.45, .72, noise(p * 1.9 + 9.)) * fatty;
  raw = mix(raw, vec3(.36, .24, .075) * (.75 + .4 * clots), .8 * lobule);
  pigment = mix(pigment, raw, smoothstep(0., .25, woundGape));
  woundClot *= 1. - smoothstep(0., .3, woundGape);
  edge = max(edge, smoothstep(0., .2, woundGape));
  pigment *= 1. - .74 * notch;
  return vec4(edge, depthRed, mask, notch);
}
#endif

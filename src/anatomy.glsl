#ifdef ANATOMY
varying vec4 region;
varying vec3 exposedPoint, travel;
uniform float showMotion;
uniform float selectedPart, structure;
#ifdef DENTAL
uniform vec2 mouthRim[33];
float apertureLight(vec3 p) {
  float column = clamp(16. + .5 * p.x, 0., 31.999);
  int i = int(column);
  vec2 rim = mix(mouthRim[i], mouthRim[i + 1], fract(column));
  float gap = smoothstep(-.8, 11., rim.x - rim.y);

  float top = smoothstep(-1.8, 6.7, rim.x - p.y);
  float bottom = smoothstep(-2.5, 3.9, p.y - rim.y);
  return gap * top * bottom;
}
#endif
#ifdef CORTEX
uniform float opening;
varying vec2 fractureLine;
#endif

vec2 fascicle(int id, vec3 p) {
  float x = abs(p.x), y = p.y, z = p.z;
  if (id >= 46782 && id <= 46786) {
    vec2 r = vec2(x - 32., (y + 1.) * 1.52);
    return vec2(length(r), atan(r.y, r.x) * 16.);
  }
  if (id == 46841) {
    vec2 r = vec2(x, (y + 72.3) * 1.77);
    return vec2(length(r), atan(r.y, r.x) * 19.);
  }
  if (id >= 46812 && id <= 46815)
    return vec2(.77 * x - .53 * y + .36 * z, .65 * y + .55 * x - .57 * z);
  if (id >= 46835 && id <= 46840) return vec2(y + .11 * x + .05 * z, x - .83 * z);
  if (id >= 46829 && id <= 46830) return vec2(x + .39 * y - .37 * z, y);
  if (id == 49007 || id == 49008)
    return vec2(atan(z + 55., y + 31.) * 38., length(vec2(z + 55., y + 31.)));
  if (id == 49001 || id == 49002) return vec2(.86 * z - .34 * y + .21 * x, y + .28 * z);
  if (id == 49004 || id == 49005) return vec2(.87 * z + .4 * y - .09 * x, y - .33 * z);
  if (id == 13408 || id == 13409) return vec2(x - .22 * y - .43 * z, y);
  if (id == 33586 || id == 33587) return vec2(.67 * x + .53 * y + .26 * z, .58 * x - .8 * y);
  if (id == 22728 || id == 22729) return vec2(x - .26 * y - .18 * z, .32 * x + y);
  if (id == 45739 || id == 45740) return vec2(x + .39 * y + .09 * z, y - .32 * x);
  if (id >= 32530 && id <= 32537) return vec2(x - .58 * y + .13 * z, y + .28 * x);
  if (id == 55606 || id == 55607) return vec2(.5 * x - .77 * y, x + z);
  if (id == 46763 || id == 46764) return vec2(z - .36 * y + .19 * x, y + .39 * z);
  if (id == 46768) return vec2(x - .23 * y, y + .46 * z);
  return vec2(x - .16 * z + .21 * sin(y * .23), y + .24 * z);
}

vec2 lobules(vec3 p) {
  vec3 g = floor(p);
  vec3 f = fract(p);
  vec2 best = vec2(9.);
  for (int j = 0; j < 8; j++) {
    vec3 k = vec3(j % 2, (j / 2) % 2, j / 4);
    vec3 q = g + k;
    vec3 jitter = fract(vec3(.1031, .1030, .0973) * q);
    jitter += dot(jitter, jitter.yzx + 33.33);
    vec3 delta = f - k - .55 * (fract((jitter.xxy + jitter.yzz) * jitter.zyx) - .5);
    float d = dot(delta, delta);
    best = vec2(min(d, best.x), min(best.y, max(best.x, d)));
  }
  return sqrt(best);
}

void anatomyMaterial(inout vec3 c, inout vec3 n, inout float shine, inout float tight,
                     inout float gloss, inout float wet, inout float air, inout float scatter) {
  int kind = int(structure + .5), id = int(region.x + .5);
  bool sectioned = (kind >= 2 && kind != 6) || (id >= 12519 && id <= 12525);
  if (sectioned && cutaway.y != 0. &&
      (exposedPoint.x * cutaway.y < 0. || exposedPoint.y + .15 * (exposedPoint.z + 31.) < -128.))
    discard;
  float large = noise(Q * .086);
  float grain = noise(Q * 1.35);
  float fine = noise(Q * 3.6);
  float vis = cutaway.x > 2.5 ? region.z : region.w;
  air = .43 + .57 * vis;
  float height = .048 * (grain - .5) + .037 * (fine - .5);
  if (kind == 0) {
    float cavity = 1. - smoothstep(.05, .72, vis);
    float fleck = noise(.31 * Q + vec3(.31, .71, .01) * grain);
    float pits = smoothstep(.70, .91, grain) * (.48 + 1.12 * fine) * (.65 + .60 * fleck);
    air = mix(.21, 1., pow(sat(vis * 1.17), .74));
    float channels = smoothstep(.65, .86, noise(Q * .38));
    c = mix(vec3(.29, .172, .093), vec3(.739, .629, .456),
            sat(.51 + large * .31 + .19 * fleck - .58 * cavity));
    c *= mix(vec3(1.), vec3(.82, .72, .64), channels * .45 + .42 * cavity);
    c *= .84 + .25 * fine + .14 * grain - .27 * pits - .106 * channels;
    height += .091 * noise(Q * .37) - .136 * pits + .04 * fleck - .036 * channels;
    shine = .021;
    tight = .008;
    gloss = 29.;
    scatter = .19;
#ifdef CORTEX
    float distanceToCut = fractureLine.x;
    float fracture = opening * fractureLine.y;
    float width = clamp(fwidth(distanceToCut), .045, .36);
    float line = fracture * (1. - smoothstep(.1 - width * .3, .24 + width, distanceToCut));
    float lip = fracture * ridge(distanceToCut - .48, .245) * (.54 + .46 * grain);
    height += .084 * lip - .22 * line;
    air *= 1. - .41 * line;
    c = mix(c, vec3(.129, .062, .031) * (.42 + .86 * grain), line);
    c = mix(c, vec3(.88, .794, .585), lip * .27);
#endif
  } else if (kind == 1 || kind == 6) {
    float edge = 1. - smoothstep(.1, 1.9, abs(Q.y + 73.39 - .0069 * Q.x * Q.x));
    float inside = (cutaway.x < .5 || (Q.x * cutaway.y < 0. && abs(cutaway.y) > .5)) ? 1. : 0.;
    if (kind == 1) {
      float bite = Q.y + 71.75 - .0038 * Q.x * Q.x;
      float enamel = 1. - smoothstep(7.3, 13.15, abs(bite) + .79 * (.5 - grain));
      float edgeTranslucency = 1. - smoothstep(.4, 3., abs(bite));
      c = mix(vec3(.52, .398, .246), vec3(.775, .702, .572), enamel);
      c = mix(c, vec3(.565, .551, .494), edgeTranslucency * .63);
      c *= .937 + .066 * grain + .04 * large;
    } else {
      float line = ridge(Q.y + 71.56 - .0069 * Q.x * Q.x, .48);
      float border = abs(Q.x) + .12 * (Q.y + 69.) + .066 * pow(abs(Q.y + 68.), 2.);
      float panel = smoothstep(7.24, 8.71, border);
      float flute = ridge(sin(Q.x * .37 + .018 * Q.y + .98), .32);
      float meniscus = ridge(Q.y + 69.7 - .0069 * Q.x * Q.x + .25 * large, 1.65);
      c = mix(vec3(.85, .702, .481), vec3(.012, .077, .295), panel);
      c *= 1. - .17 * line - .21 * flute;
      c = mix(c, vec3(.43, .53, .63), .28 * edge + .09 * meniscus);
      height += .33 * line - .63 * flute + .36 * edge + .081 * large + .42 * meniscus;
    }
    height *= .27;
    gloss = 43.;
    shine = .051;
    tight = .182;
    wet = .57;
    scatter = .6;
    air = mix(.71 + .29 * vis, .39 + .17 * smoothstep(5., 22., Q.z), inside);
    c *= 1. - inside * .21;
    tight *= 1. - inside * .78;
    wet *= 1. - inside * .76;
#ifdef DENTAL
    float lit = apertureLight(exposedPoint);
    air = mix(air, (.18 + .77 * lit) * smoothstep(-12., 17., exposedPoint.z), inside);
    c *= mix(vec3(1.), vec3(1.06, .73, .62), inside * (1. - lit));
    wet += inside * .48 * lit;
    tight += inside * .21 * lit;
#endif
  } else if (kind == 2 || kind == 4) {
    vec2 f = fascicle(id, Q);
    float phase = f.x + 1.23 * large + .24 * noise(Q * .25);
    float bands = noise(vec3(phase * 1.81, f.y * .112, float(id % 19)));
    float crossBand = noise(vec3(phase * .57, f.y * .046, float(id % 7)));
    float thread = .5 + .5 * sin(phase * 7.4 + bands * 2.);
    float ivory = smoothstep(.73, .929, crossBand * .55 + .28 * bands + .17 * thread);
    c = mix(vec3(.225, .034, .024), vec3(.456, .105, .069), large);
    c = mix(c, vec3(.73, .468, .306), .82 * ivory);
    if (kind == 4) c = vec3(.63, .522, .386) * (.89 + .24 * large);
    c *= .68 + .16 * grain + .18 * thread + .30 * bands;
    height += .056 * bands + .016 * thread + .105 * crossBand;
    shine = .039;
    tight = .058;
    wet = .12;
    gloss = 33.;
    scatter = .48;
    air = .57 + .43 * vis;
  } else if (kind == 5 || kind == 7) {
    vec3 rotated = mat3(.48, .80, -.36, -.64, .60, .48, .60, 0., .80) * Q;
    vec2 cells = lobules(rotated * vec3(.415, .473, .381) +
                         vec3(.74 * large, .57 * noise(.38 * Q), .49 * noise(.32 * Q.zxy)));

    float dome = 1. - smoothstep(.10, .77, cells.x);
    float thread = ridge(cells.y - cells.x, .106);
    float fascia = noise(Q * vec3(.117, .202, .183) + .41 * grain);
    float rim = smoothstep(.53, .93, region.z);
    float septum = thread * (.32 + .68 * grain);
    float thin = ridge(noise(.255 * Q + .35 * large + .1 * grain) - .42, .056);
    air = .69 + .31 * region.w;
    c = mix(vec3(.416, .171, .049), vec3(.758, .476, .165), .35 * large + .4 * dome + .25 * grain);
    float veil = smoothstep(.35, .93, fascia + .21 * thread + .17 * rim);
    c = mix(c, vec3(.705, .567, .411), .52 * veil + .22 * thin);
    c *= .857 + .17 * fine + .21 * grain - .15 * septum - .04 * rim;
    if (kind == 7) c *= vec3(.99, .89, .81);
    height += .21 * dome - .099 * septum + .059 * thin + .06 * fascia;
    shine = .057;
    tight = .1;
    wet = .36;
    gloss = 36.;
    scatter = .53;
  } else if (kind == 8 || kind == 9) {
    vec3 vessel = kind == 8 ? vec3(.026, .179, .455) : vec3(.61, .044, .024);
    c = vessel * (.84 + large * .26 + .13 * grain);
    height *= .37;
    air = .93;
    shine = .057;
    tight = .126;
    wet = .31;
    gloss = 46.;
    scatter = .32;
  } else {
    c = vec3(.573, .523, .444) * (.78 + .31 * large + .12 * grain);
    shine = .053;
    tight = .077;
    wet = .37;
    scatter = .55;
  }
  if (cutaway.x == 4. && (kind <= 1 || kind == 6)) {
    c = mix(c * .39, vec3(.145, .134, .12), .37);
    tight *= .08;
    wet *= .1;
    shine *= .35;
  }
  if (showMotion > .5 && cutaway.x > .5) {
    float mm = length(travel);
    vec3 tint = mix(vec3(.043, .066, .111), vec3(.015, .353, .51), smoothstep(.05, 3.6, mm));
    tint = mix(tint, vec3(.27, .772, .551), smoothstep(3.6, 6.6, mm));
    tint = mix(tint, vec3(1., .67, .096), smoothstep(6.6, 12., mm));
    c = tint * (.84 + .3 * grain);
    shine *= .45;
    tight *= .46;
    wet *= .22;
    air = max(air, .73);
  }
  n = bump(n, height);
}
#endif

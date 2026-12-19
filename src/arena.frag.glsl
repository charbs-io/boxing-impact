varying vec3 ray;
varying vec2 screen;
uniform float aspect;
float hash(vec2 i) {
  vec3 p = fract(i.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hill(float x) {
  return exp(-x * x);
}
float cloud(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x),
             f.y);
}

vec3 seats(vec2 uv, float seed) {
  vec2 cell = floor(uv), loc = fract(uv);
  float pick = hash(cell + seed);
  vec2 p = loc - .5 - .47 * (vec2(hash(cell - 6.13), hash(cell + 11.3)) - .5);
  float radius = .063 + .19 * hash(cell + 19.);
  float b = 1. - smoothstep(radius * .29, radius * 1.41, length(p));
  float br = pow(pick, 8.) * .35 * b + pow(pick, 11.) * .115 * hill(length(p) * 3.);
  return br * mix(vec3(.49, .72, 1.), vec3(1., .46, .19), smoothstep(.45, .61, hash(cell - 92.)));
}
void main() {
  vec3 d = normalize(ray);
  float azimuth = atan(d.x, -d.z);
  float elevation = asin(clamp(d.y, -1., 1.));
  float x = azimuth * 2.2281692;
  float y = elevation * 1.97 + .143;

  float sector = x - .5;
  vec2 lamp = vec2(fract(sector) - .5, y - .228);
  float w = length(lamp);
  vec2 s = vec2(x, y);
  float mist = .58 + .28 * cloud(vec2(x * 7., y * 6.)) + .16 * cloud(s * 21.);
  vec3 c = vec3(.014, .023, .032) + vec3(.036, .063, .082) * hill((y - .081) * 4.26);
  float bank = 0.;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 u = lamp + vec2((float(i) - 1.5) * .039, (float(j) - .5) * .038 + .077 * lamp.x);
      float h = length(u * vec2(.95, 1.));
      bank += .65 * (1. - smoothstep(.009, .027, h)) + .23 * hill(h / .026);
    }
  }
  float halo = .25 * hill(w / .125) + .16 * hill(w / .235);
  float beam = hill((lamp.x - .17 * lamp.y) / (.036 + .44 * abs(lamp.y))) *
               hill((lamp.y + .086) * 5.4) * (1. - smoothstep(-.079, 0., lamp.y));
  float shaft = hill((lamp.x - .5 * lamp.y) / .056) + .42 * hill((lamp.x + .2 * lamp.y) / .027);
  vec3 teal = vec3(.58, .785, .97);
  c += teal * (halo + mist * beam * (.092 + .057 * shaft));
  c += vec3(.88, .949, 1.) * bank * .79 +
       vec3(.096, .136, .155) * hill(lamp.y * 53.) * hill(lamp.x * 3.2);
  float tier = hill((y + .143) * 9.);
  c += tier * (seats(s * vec2(14., 14.), 6.2) + .46 * seats(s * vec2(32., 35.), 2.7));
  float band = y + .212 + .019 * cos(azimuth * 4. + .9);
  float rope = hill(band / .014) + .19 * hill(band / .03);
  c += vec3(.33, .025, .023) * rope * (.55 + .45 * mist);
  c += vec3(.123, .122, .11) * hill((band + .147) / .021);
  c += vec3(.017, .029, .038) * mist;
  vec2 frame = screen * vec2(min(aspect * .75, 1.), .97);
  float vignette = 1. - .56 * smoothstep(.52, 1.48, length(frame));
  c *= vignette * (1. - .66 * smoothstep(.16, .58, -y));

  gl_FragColor = vec4(c, 1.);
}

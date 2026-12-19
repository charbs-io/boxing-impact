#if defined(PAD) || defined(STRAP)
uniform sampler2D print;
#endif
#ifdef PAD
varying float padDent;
#endif
#ifdef LEATHER

vec3 hideNormal(vec3 n, inout vec3 albedo, out float lacquer) {
  float scale = 1.;
  float grain = noise(Q * 2.7), pebble = noise(Q * 1.39), cell = noise(Q * .684);
  float wash = noise(Q * .081), streak = noise(Q * .31);
  float fine = .45 * grain + .32 * pebble + .23 * cell;
  float groove = 1. - smoothstep(0., .132, abs(pebble - .48 + .18 * (cell - .5)));
  float bumpHeight = .058 * grain + .048 * pebble + .041 * cell - .034 * groove;
  float cuff = ridge((Q.z - 81. + Q.x * .093) / 19., 1.);
  float edge = 0.;
  float seam = 0.;
#ifdef PAD
  float x = (atlas.x - .38) * 355., z = Q.z;

  float load = smoothstep(1., 11., padDent);
  float rolled = load * ridge(Q.z + 42., 17.);
  float hem = Q.z + 4.2 * sin(.084 * Q.x) + 2.3 * wash + 1.4 * streak;
  float pinch = ridge(hem + 42., 1.5) + .57 * ridge(hem + 35., 1.35);
  bumpHeight += rolled * (.31 * sin(.61 * hem) - .62 * pinch);
  scale *= 1. - .5 * load - .22 * rolled * pinch;
  float fold = 0.;
  for (int i = 0; i < 7; i++) {
    float j = float(i) - 3.;
    float angle = .245 * j + .024 * sin(j * 42.467);
    float height = z - 21. - j * 5.47 + (x - 21.) * angle + 3.35 * sin(.031 * x + j) + .52 * wash;
    float reach = ridge(x - 11. - j, 28. - 3. * cos(j));
    float shape = 1. - .48 * expression.z / 20.;
    fold += reach * (ridge(height - .68, 1.34) - ridge(height, 1.11)) * shape;
    seam += reach * ridge(height, .92);
  }
  float border = abs(atlas.x - .234 - .017 * sin(z * .082)) * 345.;
  float trench = ridge(border, 2.02) * smoothstep(-7., 14., z);
  float creases =
      (sin(z * 1.53 + .21 * Q.x + 3. * wash) + .57 * sin(.73 * z + .26 * Q.x + wash)) * cuff;
  bumpHeight += .45 * fold + .21 * creases - .64 * trench;
  scale *= 1. - .39 * trench - .14 * seam;
  float leatherDip = gauss(vec2((x - 13.) / 48., (z - 16.) / 35.));
  scale *= 1. - .46 * leatherDip - .28 * cuff;
  vec2 uv = vec2(.5 - (atlas.x - .353) * transfer.y * 9.4, .5 + (z - 60.) / 17.6);
  float ink = texture2D(print, clamp(uv, 0., 1.)).a;
  ink *= smoothstep(.205, .51, grain * .27 + cell * .52 + wash * .21);
  albedo = mix(albedo, vec3(.83, .555, .286), ink * .85);
  float smear =
      transfer.x * gauss((Q.xy - vec2(-4., -6.)) / vec2(26., 15.)) * smoothstep(25., 52., -Q.z);
  smear *= smoothstep(.25, .61, grain * .57 + wash * .49 + .21 * cell);
  albedo = mix(albedo, vec3(.097, .001, .003), smear);
#elif defined(THUMB)
  float fold = sin(1.31 * Q.z + .41 * Q.x + .12 * Q.y + 1.5 * wash);
  bumpHeight += .18 * fold * ridge(Q.z - 50., 19.);
  scale *= .77 + .186 * sin(3.14159 * atlas.y);
#elif defined(STRAP)
  vec2 uv = vec2(.5 - (atlas.x - .35) * transfer.y * 4.84, .5 + (Q.z - 122.5) / 41.);
  float area = 1. - smoothstep(.493, .502, max(abs(uv.x - .5), abs(uv.y - .5)));
  float ink = texture2D(print, clamp(uv, 0., 1.)).a;
  float stitches = abs(fract((uv.x + uv.y) * 29.4) - .49);
  float offset = max(abs(uv.x - .5), abs(uv.y - .5));
  float stitch = ridge(offset - .455, .0086) * smoothstep(.041, .14, stitches);
  vec3 label = mix(vec3(.0046, .0053, .006), vec3(.85, .77, .641), ink);
  albedo = mix(albedo, label + vec3(.22, .15, .109) * stitch, area);
  edge = area;
  bumpHeight += (.035 * sin(Q.y * 4.4 + 1.7 * Q.z) + .043 * sin(Q.z * 6.37) + .14 * stitch) * area +
                .47 * area;
#endif
  albedo *= scale * (.74 + .27 * wash + .26 * fine - .087 * groove);
  lacquer = .78 + streak * .48 - .68 * edge;
  return bump(n, bumpHeight);
}
#endif

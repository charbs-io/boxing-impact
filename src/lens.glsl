uniform sampler2D image, footprint, flow, nearby;
uniform bool moving;
vec2 sweep(vec4 encoded, vec2 size) {
  vec2 d = (encoded.rg * 255. - 128.) * encoded.a * size / 2100.;
  return d * min(1., size.y * .05 / max(.01, length(d)));
}
uniform highp sampler2D depthMap;
uniform vec4 optics;
varying vec2 st;
float coc(vec2 uv) {
  float d = textureLod(depthMap, uv, 0.).r;
  float inv = mix(1. / optics.z, 1. / optics.w, d);
  return d >= .999999 ? 0. : optics.y * (1. - optics.x * inv);
}
void main() {
  vec4 pixel = texture2D(image, st);
  vec2 size = vec2(textureSize(image, 0));
  vec3 grain = texture2D(footprint, st).rgb;
  float center = coc(st);
  float local = 8. * (grain.r >= grain.g ? grain.r : -grain.g);
  float radius = mix(local, center, .57 * smoothstep(.74, 1., grain.b));
  float r = min(abs(radius), min(7., size.y * .0054));

  if (moving) {
    vec2 own = sweep(textureLod(flow, st, 0.), size);
    vec2 other = sweep(textureLod(nearby, st, 0.), size);
    vec2 stepPx = length(own) > max(.8, length(other) * .66) ? own : other;
    float halfLength = length(stepPx);
    if (halfLength > 1. && pixel.a > .98) {
      vec3 sum = pixel.rgb * pixel.rgb;
      float count = 1.;
      vec2 axis = vec2(.71, .71);
      float ownLen = abs(dot(own, stepPx)) / halfLength;

      vec3 h = fract(gl_FragCoord.xyx * vec3(.1031, .103, .0973));
      h += dot(h, h.yzx + 33.33);
      float jitter = fract((h.x + h.y) * h.z) - .5;
      for (int j = 0; j < 12; j++) {
        float u = (float(j) + .5 + jitter) / 6. - 1.;
        vec2 disk = axis * r * sqrt(fract((float(j) + .7) * .41));
        vec2 uv = st + (u * stepPx + disk) / size;
        float d = abs(u) * halfLength;
        float w = 1. - .28 * u * u;
        vec3 c = textureLod(image, uv, 0.).rgb;
        if (d > ownLen) {
          vec2 tap = sweep(textureLod(flow, uv, 0.), size);
          float reaches = 1. - smoothstep(-.45, .86, d - abs(dot(tap, stepPx)) / halfLength);

          c = mix(pixel.rgb, c, reaches);
        }
        sum += c * c * w;
        count += w;
        axis = mat2(-.7373689, .6754903, -.6754903, -.7373689) * axis;
      }
      gl_FragColor =
          vec4(mix(pixel.rgb, sqrt(sum / count), smoothstep(1., 2.65, halfLength)), pixel.a);
      return;
    }
  }
  if (r < .58 || pixel.a < .99) {
    gl_FragColor = pixel;
    return;
  }
  vec3 light = pixel.rgb * pixel.rgb;
  float weight = 1.;
  vec2 axis = vec2(1., 0.);

  for (int j = 0; j < 16; j++) {
    float span = sqrt((float(j) + .43) / 16.);
    vec2 uv = st + axis * (span * r) / size;
    float other = coc(uv);
    float w = 1. - smoothstep(.76, r + 1.8, abs(other - radius)) * mix(.19, 1., grain.b);
    vec3 c = textureLod(image, uv, 0.).rgb;
    light += c * c * w;
    weight += w;
    axis = mat2(-.7373689, .6754903, -.6754903, -.7373689) * axis;
  }
  vec3 result = sqrt(light / weight);
  float blend = smoothstep(.58, 1.32, r);
  gl_FragColor = vec4(mix(pixel.rgb, result, blend), pixel.a);
}

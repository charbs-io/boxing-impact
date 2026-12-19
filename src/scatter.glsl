uniform sampler2D inputMap;
uniform vec2 axis;
uniform float centre;
varying vec2 st;

void main() {
  vec4 point = texture2D(inputMap, st);
  if (point.a < .01) {
    gl_FragColor = vec4(0.);
    return;
  }
  float z = max(2., centre + 448. * (point.a - .5));
  vec2 scale = axis / z;

  vec3 total = vec3(.17, .38, .49);
  vec3 accum = point.rgb * total;
  for (int i = 0; i < 6; i++) {
    float j = float(i);
    float d = .28 + .21 * j + .133 * j * j;
    vec3 w =
        .148 * exp(-d * d * vec3(.34, 1.55, 2.72)) + .048 * exp(-d * d * vec3(.077, .68, 1.24));
    for (int direction = -1; direction <= 1; direction += 2) {
      vec4 other = texture2D(inputMap, st + float(direction) * d * scale);
      float dz = 448. * abs(point.a - other.a);
      float visible = step(.01, other.a) * (1. - smoothstep(1.41 + 1.42 * d, 4.1 + d * 2.52, dz));
      accum += w * visible * other.rgb;
      total += w * visible;
    }
  }
  gl_FragColor = vec4(accum / total, point.a);
}

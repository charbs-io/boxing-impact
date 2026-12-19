varying vec3 V, N, info;
uniform vec3 ball;
#ifndef FILAMENT
uniform sampler2D sceneColor;
uniform float refraction;
varying float radius;
varying vec3 localDrop;
varying vec2 droplet;
#endif
uniform float gloveShadow;
uniform vec4 marks[10];
float lobe(vec3 n, vec3 l, float p) {
  return pow(max(0., dot(n, normalize(l))), p);
}
void main() {
  vec3 n = normalize(N), v = normalize(V), r = reflect(-v, n);
  float blood = step(.5, info.x) * (1. - step(1.5, info.x));
  float saliva = step(1.5, info.x);
  float clinging = info.y;
  float fres = pow(max(0., 1. - abs(dot(n, v))), 3.1);
  float box = lobe(r, vec3(-.53, .81, .72), 30.);
  float far = lobe(r, vec3(.72, .49, -.6), 13.) + lobe(r, vec3(-.83, .16, -.75), 22.);
  float glint = lobe(r, vec3(.14, .31, .79), 41.);
  float strip = lobe(r, vec3(-.38, -.73, .52), 9.);
  float bounce = lobe(r, vec3(.73, -.27, .54), 20.);
  float occ = 1. - .73 * gloveShadow * (1. - smoothstep(60., 106., length(ball + V)));
  float light = box + far + glint * .41;
  float shine = (1.33 * light + .51 * strip + .33 * bounce) * occ;
  vec3 reflection =
      (vec3(1., .94, .84) * (2.74 * box + .68 * glint) + vec3(.56, .77, 1.) * far * 1.82) * occ;
  vec3 body = mix(vec3(.084, .122, .168), vec3(.045, .021, .011), clinging);
  body += vec3(.031, .045, .053) * saliva;
  body += .096 * vec3(.53, .74, .94) * fres * (.31 + .69 * light);
  body += vec3(.79, .71, .63) * (strip * .53 + bounce * .39) * (1. - .49 * clinging);
  vec3 water = body + reflection;
  vec3 red = vec3(.161, .001, .0022) * (.38 + .68 * max(n.y, 0.)) +
             vec3(.327, .004, .0006) * (strip + .45 * fres) + reflection * .73;
  float alpha = mix(.41 + .44 * fres, .12 + .43 * fres, clinging) + 1.2 * shine + .065 * saliva;
#ifndef FILAMENT
  float pinned = step(.88, clinging) * (1. - blood);
  float onHair = smoothstep(.045, .13, clinging) * (1. - pinned) * (1. - blood);

  alpha *= 1. - onHair * smoothstep(.07, .81, fres) * .42;
  water *= 1. - .25 * onHair;
  float film = 1. - smoothstep(.06, .48, localDrop.z);
  float gleam = lobe(r, vec3(-.55, .85, .72), 32.) + .46 * lobe(r, vec3(.57, .33, .76), 83.);
  float flank = lobe(r, vec3(-.89, .16, -.26), 18.) + .73 * lobe(r, vec3(.65, .41, -.3), 13.);

  vec2 uv = localDrop.xy;
  float caustic =
      exp(-dot((uv - vec2(.19, -.61)) * vec2(2.7, 8.3), (uv - vec2(.19, -.61)) * vec2(2.7, 8.3)));
  float ring = smoothstep(.04, .51, -uv.y) * exp(-62. * pow(abs(length(uv) - .844), 2.));
  vec3 sun = vec3(1., .947, .824) * (gleam * 1.79 + .29 * caustic + .067 * ring + .054 * strip);
  sun += vec3(.67, .79, .93) * (.11 * far + .053 * flank + .016 * bounce);
  sun *= occ;
  float lit = smoothstep(.03, .63, localDrop.z);
  water = mix(water, vec3(.037, .024, .014) + sun * lit, pinned);
  alpha = mix(alpha,
              .163 + .221 * film + lit * (1.6 * gleam + .57 * caustic + .091 * far + .17 * flank),
              pinned);
  if (refraction > 0. && blood < .5) {
    vec2 size = vec2(textureSize(sceneColor, 0));
    float px = radius * size.y;
    vec3 refracted = refract(-v, n, .751);
    float thickness = mix(8.9, 1.7, clinging);
    vec2 offset = (refracted.xy + v.xy) * min(29., thickness * px);
    vec4 sampleColor = texture2D(sceneColor, (gl_FragCoord.xy + offset) / size);
    vec3 transmission = pow(max(sampleColor.rgb, vec3(0.)), vec3(2.2));
    float edge = pow(1. - max(0., min(1., dot(n, v))), .86);
    vec3 lens =
        transmission * (1. - .47 * edge) + reflection +
        vec3(.67, .53, .35) * (.35 * strip + .16 * bounce) +
        vec3(.16, .21, .31) * fres * (1. - .86 * onHair) * (.11 + .76 * smoothstep(.17, .66, r.y));

    float occlusion = smoothstep(-.51, .77, uv.y + .34 * uv.x);
    vec3 meniscus =
        transmission * (.988 - .332 * film - .121 * occlusion - .048 * uv.y) + sun * lit;
    lens = mix(lens, meniscus, pinned);
    float resolve = refraction * smoothstep(.78, 2.6, px) * sampleColor.a;
    water = mix(water, lens, resolve);
    alpha = mix(alpha, .86 + .074 * edge, resolve);
  }
  if (clinging < .01 && blood < .5) {
    float resolved = smoothstep(.74, 3.44, droplet.x);
    vec3 ray = normalize(vec3(-v.xy, 1.));
    float spark = .26 + .32 * max(0., ray.y) + .46 * occ;
    vec3 cold = vec3(.41, .61, .78) * (spark + .69 * shine);
    water = mix(cold, water, resolved);
    float opposite = pow(max(0., dot(n, normalize(vec3(.63, -.32, .43)))), 7.);
    water += vec3(.34, .39, .47) * opposite * resolved;
    float area = smoothstep(.03, .83, droplet.x);
    float coverage = mix(.53 + .4 * area, alpha * (.69 + .28 * light), resolved);
    alpha = min(1., coverage * sqrt(droplet.y) * 1.19);
  }
#endif

  float bleeding =
      clamp(1.6 * max(marks[0].z, marks[1].z) + .5 * max(marks[4].z, marks[5].z), 0., 1.);
  float streak = saliva * bleeding;
  vec3 pink = vec3(.19, .011, .009) * (.55 + .6 * max(n.y, 0.)) + reflection * .8 +
              vec3(.42, .02, .015) * fres;
  water = mix(water, pink, .82 * streak);
  alpha = mix(alpha, max(alpha, .62 + .3 * fres), streak * .7);
  gl_FragColor = vec4(mix(water, red, blood), clamp(mix(alpha, .986, blood) * info.z, 0., 1.));
#include <colorspace_fragment>
}

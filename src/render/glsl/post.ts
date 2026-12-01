// The grade pass: the picture in linear light in, the graded picture in linear light out.
// OutputPass after it does the sRGB encoding, so there is no toSRGB here.
// Order: shadows violet / highlights cream -> lift -> S curve -> midtone
// saturation -> paper grain -> vignette -> ordered dither. No tonemap, no bloom, no FXAA.
// All constants come from ../grade.ts (one definition).
import { GRADE, LUMA } from '../grade';
import type { Rgb } from '../grade';

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);
const v3 = (c: Rgb): string => `vec3(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;

export const postVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const postFragment = /* glsl */ `
uniform sampler2D tDiffuse;
// Drawing-buffer size in device pixels, and device pixels per CSS pixel.
uniform vec2 uRes;
uniform float uDpr;
uniform float uShadow;
uniform float uHigh;
uniform float uLift;
uniform vec3 uLiftColor;
uniform float uCurve;
uniform float uSat;
uniform float uGrain;
uniform float uVignette;
uniform vec3 uVigColor;
// inner, outer, power (distance 1 = a corner)
uniform vec3 uVigShape;
uniform float uDither;
varying vec2 vUv;

float ppLuma(vec3 c) { return dot(c, ${v3(LUMA)}); }

// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
float ppHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// gradient noise for the paper grain, adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md)
vec2 ppGrad(vec2 i) {
  float a = ppHash12(i) * 6.2831853;
  return vec2(cos(a), sin(a));
}
float ppNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 g = fract(p);
  vec2 u = g * g * g * (g * (g * 6.0 - 15.0) + 10.0);
  float a = dot(ppGrad(i), g);
  float b = dot(ppGrad(i + vec2(1.0, 0.0)), g - vec2(1.0, 0.0));
  float c = dot(ppGrad(i + vec2(0.0, 1.0)), g - vec2(0.0, 1.0));
  float d = dot(ppGrad(i + vec2(1.0, 1.0)), g - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.42;
}

// The grade steps are adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md).
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  vec3 c = src.rgb;

  // shadows to violet, highlights to cream
  float l = ppLuma(c);
  vec3 shadowPush = mix(${v3(GRADE.shadowTint)}, vec3(1.0), smoothstep(0.0, ${f(GRADE.shadowTo)}, l));
  vec3 highPush = mix(vec3(1.0), ${v3(GRADE.highTint)}, smoothstep(${f(GRADE.highFrom)}, ${f(GRADE.highTo)}, l));
  c *= mix(vec3(1.0), shadowPush, ${f(GRADE.shadowAmount)} * uShadow) * mix(vec3(1.0), highPush, ${f(GRADE.highAmount)} * uHigh);

  // lift
  vec3 lift = uLiftColor * uLift;
  c = c * (1.0 - lift) + lift;

  // gentle S; clamped so a value above 1 is not bent back down
  vec3 k = clamp(c, 0.0, 1.0);
  c = mix(c, k * k * (3.0 - 2.0 * k), ${f(GRADE.curve)} * uCurve);

  // midtone saturation
  l = ppLuma(c);
  float sat = 1.0 + ${f(GRADE.saturation)} * uSat * smoothstep(${f(GRADE.satIn[0])}, ${f(GRADE.satIn[1])}, l)
    * (1.0 - smoothstep(${f(GRADE.satOut[0])}, ${f(GRADE.satOut[1])}, l));
  c = mix(vec3(l), c, sat);

  // paper grain, in CSS pixels so it is the same size at any devicePixelRatio
  if (uGrain > 0.0) {
    vec2 px = gl_FragCoord.xy / uDpr;
    vec2 gp = px / ${f(GRADE.grainScale)};
    float grain = ppNoise(gp * ${f(GRADE.grainFine)}) * ${f(GRADE.grainMix[0])}
      + ppNoise(gp * ${f(GRADE.grainCoarse)} + 11.0) * ${f(GRADE.grainMix[1])};
    float fibre = ppNoise(vec2(px.x * ${f(GRADE.fibreX)}, px.y * ${f(GRADE.fibreY)}));
    c *= 1.0 + (grain * ${f(GRADE.grain)} + fibre * ${f(GRADE.fibre)}) * uGrain;
  }

  // vignette towards a colour (the paper at the corners), round, 1 = a corner
  vec2 mid = 0.5 * uRes;
  float r = length(gl_FragCoord.xy - mid) / length(mid);
  float vig = pow(clamp((r - uVigShape.x) / max(1e-6, uVigShape.y - uVigShape.x), 0.0, 1.0), uVigShape.z);
  c *= mix(vec3(1.0), uVigColor, vig * uVignette);

  // ordered dither: +/-0.5 of an 8-bit level after encoding. One sRGB level is about
  // 2.2 / 255 * c^(1 - 1/2.2) in linear light; this only sizes the step, the encoding itself is
  // OutputPass's.
  float dth = fract(dot(gl_FragCoord.xy, vec2(${f(GRADE.ditherR2[0])}, ${f(GRADE.ditherR2[1])}))) - 0.5;
  c += dth * uDither * (2.2 / 255.0) * pow(max(c, vec3(0.0)), vec3(0.5455));

  gl_FragColor = vec4(c, 1.0);
}
`;

// GLSL for the lens look (../lens.ts). ASCII only in this whole file (tests/glsl-ascii.test.ts).

/** Taps on each side of the middle one in each direction of the blur. */
export const LENS_TAPS = 8;

export const lensVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** A triangle given in clip space: it covers the whole picture whatever the camera. */
export const lensClipVertex = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Sets alpha to 0 (with blending that keeps the colour: see ../lens.ts). */
export const lensClearAlphaFragment = /* glsl */ `
void main() {
  gl_FragColor = vec4(0.0);
}
`;

/** 0 in the clear middle, 1 at the very top / bottom edge (as ../lens.ts lensAmount). */
const amount = /* glsl */ `
uniform vec4 uShape;   // x = clear share from the top, y = clear share from the bottom, z = curve
float lensAmount(float y) {
  float top = uShape.x > 0.0 ? clamp((y - (1.0 - uShape.x)) / uShape.x, 0.0, 1.0) : 0.0;
  float bottom = uShape.y > 0.0 ? clamp((uShape.y - y) / uShape.y, 0.0, 1.0) : 0.0;
  return pow(max(top, bottom), uShape.z);
}
`;

/**
 * One direction of a gaussian whose radius (half-size texels) grows towards the top and bottom.
 * Alpha in = how much of a texel is overlay: that part is left out (so the counter and the strip
 * do not smear into the blur). Alpha out = the same for the result.
 */
export const lensBlurFragment = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uStep;     // one texel of the half-size target, as a share of uv
uniform float uRadius;  // radius at the very edge, half-size texels
varying vec2 vUv;
${amount}
void main() {
  float r = uRadius * lensAmount(vUv.y);
  vec4 mid = texture2D(tSrc, vUv);
  float keep = 1.0 - clamp(mid.a, 0.0, 1.0);
  vec3 sum = mid.rgb * keep;
  float kept = keep;
  float total = 1.0;
  if (r > 0.05) {
    float step = r / ${LENS_TAPS}.0;
    // sigma = r / 2: the last tap weighs exp(-2)
    float fall = 2.0 / float(${LENS_TAPS * LENS_TAPS});
    for (int i = 1; i <= ${LENS_TAPS}; i++) {
      float w = exp(-fall * float(i * i));
      vec2 d = uStep * step * float(i);
      vec4 a = texture2D(tSrc, vUv + d);
      vec4 b = texture2D(tSrc, vUv - d);
      float ka = w * (1.0 - clamp(a.a, 0.0, 1.0));
      float kb = w * (1.0 - clamp(b.a, 0.0, 1.0));
      sum += a.rgb * ka + b.rgb * kb;
      kept += ka + kb;
      total += 2.0 * w;
    }
  }
  gl_FragColor = vec4(kept > 1e-4 ? sum / kept : mid.rgb, 1.0 - kept / total);
}
`;

/** The sharp picture and the blurred one mixed by height, times the vignette; the overlay (alpha of the sharp one) over it. */
export const lensMixFragment = /* glsl */ `
uniform sampler2D tSharp;      // the whole picture; a = how much of it is overlay
uniform sampler2D tBlur;
uniform vec2 uRes;       // device pixels
uniform vec4 uVig;       // strength, inner, outer (1 = a corner), power
uniform vec3 uVigColor;  // what a corner is multiplied by (linear)
varying vec2 vUv;
${amount}
void main() {
  vec4 top = texture2D(tSharp, vUv);
  vec3 sharp = top.rgb;
  vec3 soft = texture2D(tBlur, vUv).rgb;
  // the half-size picture takes over while the blur is still small, so the step does not show
  vec3 c = mix(sharp, soft, clamp(3.0 * lensAmount(vUv.y), 0.0, 1.0));
  vec2 mid = 0.5 * uRes;
  float r = length(gl_FragCoord.xy - mid) / length(mid);
  float v = pow(clamp((r - uVig.y) / max(1e-4, uVig.z - uVig.y), 0.0, 1.0), uVig.w);
  c *= mix(vec3(1.0), uVigColor, v * uVig.x);
  c = mix(c, sharp, clamp(top.a, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
}
`;

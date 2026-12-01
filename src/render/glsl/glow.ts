// GLSL for the soft light over the picture (../glow.ts). ASCII only in this whole file (tests/glsl-ascii.test.ts).

export const glowVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * One direction of a wide soft blur: nine taps, uStep apart (in uv). With uCut.y above 0 (the
 * first of the two passes) only what is lighter than uCut.x gives light, all of it from
 * uCut.x + uCut.y on: the lightest things of the picture, not its paper.
 */
export const glowBlurFragment = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uStep;
uniform vec2 uCut;
varying vec2 vUv;
vec3 lit(vec2 uv) {
  vec3 c = texture2D(tDiffuse, uv).rgb;
  if (uCut.y <= 0.0) return c;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c * smoothstep(uCut.x, uCut.x + uCut.y, l);
}
void main() {
  vec3 sum = lit(vUv) * 0.2270;
  sum += (lit(vUv + uStep) + lit(vUv - uStep)) * 0.1946;
  sum += (lit(vUv + 2.0 * uStep) + lit(vUv - 2.0 * uStep)) * 0.1216;
  sum += (lit(vUv + 3.0 * uStep) + lit(vUv - 3.0 * uStep)) * 0.0541;
  sum += (lit(vUv + 4.0 * uStep) + lit(vUv - 4.0 * uStep)) * 0.0162;
  gl_FragColor = vec4(sum, 1.0);
}
`;

/**
 * The picture with the light of its lightest things laid over it (times uAmount: they glow out
 * a little over what is next to them), its own edges a touch softer first (uSoften of the mean
 * of four neighbours, uTexel away): nothing is smeared, nothing is washed out.
 */
export const glowMixFragment = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tGlow;
uniform float uAmount;
uniform float uSoften;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 round = (texture2D(tDiffuse, vUv + uTexel).rgb + texture2D(tDiffuse, vUv - uTexel).rgb
    + texture2D(tDiffuse, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tDiffuse, vUv + vec2(-uTexel.x, uTexel.y)).rgb) * 0.25;
  vec3 soft = mix(base.rgb, round, uSoften);
  gl_FragColor = vec4(soft + texture2D(tGlow, vUv).rgb * uAmount, base.a);
}
`;

// GLSL for the seed shop: cut-out pictures that can be greyed out, a seed, and the glow of a
// patch just sown. ASCII only in this whole file (tests/glsl-ascii.test.ts).

/**
 * A cut-out picture on a quad, tinted. uDim.x takes that share of its colour out, towards a warm
 * grey (the veil's hue, never a cold one); uDim.y lays a sheet of thin warm paper over it, in
 * uVeil, with a little fibre in it (a slot that cannot be paid for yet). With uFlat.a = 1 only
 * its outline, in one colour, blurred by uBlur mip levels: the shade it throws on the sheet.
 */
export const shopPartFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uTint;
uniform vec4 uFlat;
uniform float uBlur;
uniform float uOpacity;
uniform vec2 uDim;
uniform vec3 uPaper;
uniform vec3 uVeil;
varying vec2 vUv;

// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
float spHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float spVal(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(spHash(i), spHash(i + vec2(1.0, 0.0)), f.x), mix(spHash(i + vec2(0.0, 1.0)), spHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec4 t = texture2D(uMap, vUv, uBlur);
  float a = t.a * uOpacity;
  if (a < 0.004) discard;
  vec3 c = t.rgb * uTint;
  vec3 lw = vec3(0.299, 0.587, 0.114);
  float l = dot(c, lw);
  vec3 warm = uVeil / max(dot(uVeil, lw), 0.05);
  c = mix(c, l * warm, uDim.x);
  // thin paper: a fibre of streaks along x and a soft mottle
  float fibre = 0.7 * spVal(vUv * vec2(9.0, 60.0)) + 0.3 * spVal(vUv * 23.0 + 7.0);
  c = mix(c, uVeil, clamp(uDim.y * (0.82 + 0.36 * fibre), 0.0, 1.0));
  gl_FragColor = vec4(mix(c, uFlat.rgb, uFlat.a), a);
  #include <colorspace_fragment>
}
`;

/** A seed: a small oval, darker towards one side; instanced, the colour and fade per instance. */
export const seedVertex = /* glsl */ `
attribute vec4 aSeed;   // r, g, b, opacity
varying vec2 vUv;
varying vec4 vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const seedFragment = /* glsl */ `
varying vec2 vUv;
varying vec4 vSeed;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p * vec2(1.0, 1.45));
  float a = (1.0 - smoothstep(0.75, 1.0, d)) * vSeed.a;
  if (a < 0.004) discard;
  float shade = 0.78 + 0.3 * clamp(0.5 - 0.5 * (p.x + p.y), 0.0, 1.0);
  gl_FragColor = vec4(vSeed.rgb * shade, a);
  #include <colorspace_fragment>
}
`;

/** The patch just sown lights up: a soft wobbly blot of colour on the ground, fading out. */
export const glowVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const glowFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uSeed;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float ang = atan(p.y, p.x);
  float wob = 0.08 * sin(3.0 * ang + uSeed) + 0.05 * sin(5.0 * ang + 2.1 * uSeed) + 0.03 * sin(8.0 * ang + 0.7 * uSeed);
  float d = length(p) / (0.82 + wob);
  float a = (1.0 - smoothstep(0.45, 1.0, d)) * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

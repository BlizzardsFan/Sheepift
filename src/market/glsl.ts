// GLSL for the first level's shop. ASCII only in this whole file (tests/glsl-ascii.test.ts).

/** A groove with a twisted two-coloured cord lying in it up to uShare of its length. */
export const barFragment = /* glsl */ `
uniform vec2 uSize;     // card pixels
uniform float uShare;
uniform float uTwist;   // length of one twist, card pixels
uniform vec3 uRed;
uniform vec3 uWhite;
uniform vec3 uGroove;
uniform float uOpacity;
varying vec2 vUv;

float mbCapsule(vec2 p, float len, float r) {
  float x = clamp(p.x, r, max(r, len - r));
  return length(vec2(p.x - x, p.y)) - r;
}

void main() {
  vec2 p = vec2(vUv.x * uSize.x, (vUv.y - 0.5) * uSize.y);
  float r = 0.5 * uSize.y;
  float px = max(fwidth(p.x), 1e-4);
  // the groove: a thin line pressed into the paper, darker along its upper rim
  float groove = mbCapsule(p, uSize.x, r * 0.8);
  float aGroove = 1.0 - smoothstep(-px, px, groove);
  vec3 c = uGroove * (1.0 - 0.18 * smoothstep(-0.2, 0.8, p.y / r));
  float a = aGroove * 0.6;
  // the cord
  float len = uShare * uSize.x;
  if (len > 0.5) {
    float lump = 0.07 * r * sin(6.2832 * (2.0 * p.x / uTwist + p.y / r * 0.3));
    float cord = mbCapsule(p, max(len, 2.0 * r), r - 0.08 * r + lump);
    float aCord = 1.0 - smoothstep(-px, px, cord);
    float w = fract((p.x - 0.8 * p.y) / uTwist);
    float edge = px / uTwist;
    float red = smoothstep(0.0, edge, w) - smoothstep(0.5, 0.5 + edge, w);
    vec3 cc = mix(uWhite, uRed, red);
    // round: light above, shade below, a dark seam between the two strands
    float seam = min(abs(fract(w * 2.0 + 0.5) - 0.5) * 2.0, 1.0);
    cc *= 0.82 + 0.22 * smoothstep(-0.9, 0.6, p.y / r);
    cc *= mix(0.86, 1.0, smoothstep(0.0, 0.4, seam));
    c = mix(c, cc, aCord);
    a = max(a, aCord);
  }
  a *= uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`;

/** A bit of paper in the air (a petal, confetti): an oval or a strip; instanced, its colour and fade per instance. */
export const bitVertex = /* glsl */ `
attribute vec4 aBit;   // r, g, b, opacity
varying vec2 vUv;
varying vec4 vBit;
void main() {
  vUv = uv;
  vBit = aBit;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const bitFragment = /* glsl */ `
varying vec2 vUv;
varying vec4 vBit;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p * vec2(1.0, 1.25));
  float a = (1.0 - smoothstep(0.82, 1.0, d)) * vBit.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vBit.rgb * (0.86 + 0.18 * p.y), a);
  #include <colorspace_fragment>
}
`;

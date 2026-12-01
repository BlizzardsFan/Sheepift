// GLSL for the stamped tickets (cards, counters, the note under the pointer): a paper ticket with
// its corners cut off, a thin stamped frame inside its edge, a thick ink edge behind it at its
// bottom right, a soft shadow on the sheet, and round it (under the pointer) a band of the level's
// colour. All worked out from the ticket's shape, so it is as sharp at any size.
// ASCII only in this whole file (tests/glsl-ascii.test.ts).

export const ticketFragment = /* glsl */ `
uniform vec2 uSize;        // the face, counter pixels
uniform float uCut;        // how much of each corner is cut off
uniform vec3 uPaper;
uniform float uFill;       // the paper's own opacity (0: only its frame)
uniform vec4 uFrame;       // in from the edge, line width, opacity, unevenness of the ink
uniform vec3 uInk;
uniform vec3 uEdge;        // the thick edge: offset x, y (up), opacity
uniform vec3 uEdgeColor;
uniform vec4 uShadow;      // offset x, y (up), softness, opacity
uniform vec3 uShadowColor;
uniform vec2 uRing;        // the band round it: width, opacity
uniform vec3 uRingColor;
uniform float uOpacity;
varying vec2 vP;

float tkShape(vec2 p, vec2 hs, float cut) {
  vec2 q = abs(p) - hs;
  float box = max(q.x, q.y);
  float corner = (abs(p.x) + abs(p.y) - (hs.x + hs.y - cut)) * 0.70710678;
  return max(box, corner);
}

float tkHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float tkNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tkHash(i), tkHash(i + vec2(1.0, 0.0)), f.x), mix(tkHash(i + vec2(0.0, 1.0)), tkHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void tkOver(inout vec4 acc, vec3 c, float a) {
  acc.rgb = c * a + acc.rgb * (1.0 - a);
  acc.a = a + acc.a * (1.0 - a);
}

void main() {
  vec2 hs = uSize * 0.5;
  float d = tkShape(vP, hs, uCut);
  float aa = max(fwidth(d), 1e-3);
  vec4 acc = vec4(0.0);
  if (uShadow.w > 0.0) {
    float ds = tkShape(vP - uShadow.xy, hs, uCut);
    float s = max(uShadow.z, 0.5);
    tkOver(acc, uShadowColor, uShadow.w * (1.0 - smoothstep(-s, s, ds)));
  }
  if (uEdge.z > 0.0) {
    float de = tkShape(vP - uEdge.xy, hs, uCut);
    tkOver(acc, uEdgeColor, uEdge.z * clamp(0.5 - de / aa, 0.0, 1.0));
  }
  if (uRing.y > 0.0) {
    tkOver(acc, uRingColor, uRing.y * clamp(0.5 - (d - uRing.x) / aa, 0.0, 1.0));
  }
  float face = clamp(0.5 - d / aa, 0.0, 1.0);
  tkOver(acc, uPaper, uFill * face);
  if (uFrame.z > 0.0) {
    float band = abs(d + uFrame.x) - uFrame.y * 0.5;
    float ink = 1.0 - uFrame.w * tkNoise(vP * 0.9) * tkNoise(vP * 0.23 + 3.1);
    tkOver(acc, uInk, uFrame.z * ink * clamp(0.5 - band / aa, 0.0, 1.0));
  }
  float a = acc.a * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(acc.rgb / max(acc.a, 1e-4), a);
  #include <colorspace_fragment>
}
`;

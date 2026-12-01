// GLSL for the farm things (src/props/farm.ts). ASCII only in this whole file
// (tests/glsl-ascii.test.ts).

/** Goes in front of the vertex shader: every thing grows in about its own foot. */
export const growVertexPars = /* glsl */ `
attribute vec3 propGrow;   // foot of the thing (x, z) on the map, and how late it starts growing (s)
uniform vec4 uPropGrow;    // seconds since the things arrived, growing time, start size, overshoot
varying float vPropFade;
float pgSize(float t) {
  // ease out with a little overshoot ("back" easing), from uPropGrow.z to 1
  float s = uPropGrow.w;
  float u = t - 1.0;
  return mix(uPropGrow.z, 1.0, 1.0 + (s + 1.0) * u * u * u + s * u * u);
}
`;

/** Replaces #include <begin_vertex>. */
export const growVertexMain = /* glsl */ `
#include <begin_vertex>
float pgT = clamp((uPropGrow.x - propGrow.z) / max(uPropGrow.y, 1e-3), 0.0, 1.0);
float pgS = pgSize(pgT);
transformed.xz = propGrow.xy + (transformed.xz - propGrow.xy) * pgS;
transformed.y *= pgS;
vPropFade = clamp(pgT * 2.5, 0.0, 1.0);
`;

/** Goes in front of the fragment shader. */
export const growFragmentPars = /* glsl */ `
varying float vPropFade;
// 4 x 4 ordered dither, 0 .. 1: fading in without blending (the things stay opaque and sorted).
float pgDither(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  float i = c.x + c.y * 4.0;
  float b = mod(i, 2.0) * 8.0 + mod(floor(i / 2.0), 2.0) * 2.0 + mod(floor(i / 4.0), 2.0) * 4.0 + floor(i / 8.0);
  return (b + 0.5) / 16.0;
}
`;

/** Goes at the start of the fragment main. */
export const growFragmentMain = /* glsl */ `
if (vPropFade < 1.0 && vPropFade <= pgDither(gl_FragCoord.xy)) discard;
`;

/** Goes in front of the fragment shader of a thing that has a colour picture. */
export const gradeFragmentPars = /* glsl */ `
uniform vec4 uPropGrade;   // grey taken in, pull towards the tint, brightness
uniform vec3 uPropTint;
uniform vec3 uPropGrain;   // paper grain: strength of its fibres, strength of its specks, fibre size (m)
vec3 pgGrade(vec3 c) {
  vec3 w = vec3(0.2126, 0.7152, 0.0722);
  float l = dot(c, w);
  c = mix(c, vec3(l), uPropGrade.x);
  vec3 t = uPropTint * (l / max(dot(uPropTint, w), 1e-4));
  c = mix(c, t, uPropGrade.y);
  return c * uPropGrade.z;
}
// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
float pgHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float pgNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pgHash(i), pgHash(i + vec2(1.0, 0.0)), f.x), mix(pgHash(i + vec2(0.0, 1.0)), pgHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The paper the things are cut from: short fibres lying mostly one way, and fine specks. p in
// metres across the picture (the camera never moves, so view space is fixed on the thing).
// About 1 on average.
float pgGrain(vec2 p) {
  float s = max(uPropGrain.z, 1e-3);
  vec2 q = vec2(p.x * 0.8 + p.y * 0.35, p.y - p.x * 0.35) / s;
  float fibre = pgNoise(q * vec2(1.0, 6.0)) * 0.65 + pgNoise(q * vec2(2.3, 11.0) + 17.0) * 0.35;
  float speck = pgNoise(p / s * 9.0 + 41.0);
  return 1.0 + uPropGrain.x * (fibre - 0.5) * 2.0 + uPropGrain.y * (speck - 0.5) * 2.0;
}
`;

/** The toon colour line of src/props/glsl/toon.ts, and what it becomes: the ramp colours multiply the graded picture, on paper. */
export const TOON_COLOUR_LINE = 'gl_FragColor = vec4(mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB), 1.0);';
export const gradedColourLine = /* glsl */ `gl_FragColor = vec4(pgGrade(diffuseColor.rgb) * mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB) * pgGrain(vViewPosition.xy), 1.0);`;

/**
 * The soft shadow under things on the white paper: one quad each, multiplied onto what is below.
 * The shadow is the thing's footprint (an ellipse) swept the way the shadows fall, with a soft edge,
 * fading out along the sweep.
 */
export const blobVertex = /* glsl */ `
attribute vec3 propGrow;
attribute vec4 blobBox;      // middle of the footprint (x, z), its half width and half depth, metres
attribute vec4 blobSpin;     // cos and sin of its turn, the sweep (x, z) in metres
attribute float blobStrength;
uniform vec4 uPropGrow;
varying vec2 vBlobP;         // where on the ground, before the grow-in scaling
varying vec4 vBlobBox;
varying vec4 vBlobSpin;
varying float vBlobStrength;
void main() {
  float t = clamp((uPropGrow.x - propGrow.z) / max(uPropGrow.y, 1e-3), 0.0, 1.0);
  vec3 p = position;
  vBlobP = p.xz;
  p.xz = propGrow.xy + (p.xz - propGrow.xy) * mix(uPropGrow.z, 1.0, t);
  vBlobBox = blobBox;
  vBlobSpin = blobSpin;
  vBlobStrength = blobStrength * t;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const blobFragment = /* glsl */ `
uniform vec3 uBlobColour;  // what the paper is multiplied by at full strength
uniform vec3 uBlob;        // strength, soft edge (metres), how much weaker the far end of the sweep is
uniform vec3 uMapShape;    // half width, half depth and corner radius of the map's outline, metres
uniform vec2 uOnPaper;     // it fades in from .x to .y metres outside the outline (the ground's own shadow is inside)
varying vec2 vBlobP;
varying vec4 vBlobBox;
varying vec4 vBlobSpin;
varying float vBlobStrength;
// Roughly how far outside an ellipse through the middles of the footprint box's sides, grown by
// \`grow\` metres, a point is, metres.
float blobBoxDist(vec2 q, float grow) {
  vec2 r = vec2(q.x * vBlobSpin.x - q.y * vBlobSpin.y, q.x * vBlobSpin.y + q.y * vBlobSpin.x);
  vec2 h = vBlobBox.zw + grow;
  return (length(r / h) - 1.0) * min(h.x, h.y);
}
float blobMapSdf(vec2 p) {
  float r = min(uMapShape.z, min(uMapShape.x, uMapShape.y));
  vec2 q = abs(p) - uMapShape.xy + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float onPaper = smoothstep(uOnPaper.x, uOnPaper.y, blobMapSdf(vBlobP)) * vBlobStrength;
  // The shadow: the footprint swept the way the shadows fall.
  float a = 0.0;
  for (int i = 0; i <= 6; i++) {
    float k = float(i) / 6.0;
    float d = blobBoxDist(vBlobP - vBlobBox.xy - vBlobSpin.zw * k, 0.0);
    a = max(a, (1.0 - smoothstep(-0.5 * uBlob.y, uBlob.y, d)) * (1.0 - uBlob.z * k));
  }
  gl_FragColor = vec4(mix(vec3(1.0), uBlobColour, a * uBlob.x * onPaper), 1.0);
}
`;

/**
 * The patch of soil under each thing (same quads as the shadow), drawn before the shadows with
 * the smaller of it and what is there kept, channel by channel: the paper turns to soil, the
 * soil stays soil (so the specks of the map's own ragged edge underneath merge into it instead
 * of showing the paper between them). Its edge runs out into the paper in specks, as the map's.
 */
export const patchFragment = /* glsl */ `
uniform vec3 uPatchSoil;   // the soil's colour
uniform vec4 uPatch;       // strength, metres round the foot, width of the ragged edge (m), blotches per metre
uniform vec2 uPatchSpeck;  // speck cell (m), how big a speck is (share of its cell at the inner end of the edge)
uniform vec3 uMapShape;
uniform vec2 uPatchFrom;   // it fades in from .x to .y metres outside the map's outline
uniform float uPatchBridge; // share of the way from the thing to the map's outline the patch also covers
uniform sampler2D uLevels;  // the grass on the map (src/world/glsl/turf.ts): r = grade / 5
uniform vec4 uLevelGrid;
varying vec2 vBlobP;
varying vec4 vBlobBox;
varying vec4 vBlobSpin;
varying float vBlobStrength;
float blobBoxDist(vec2 q, float grow) {
  vec2 r = vec2(q.x * vBlobSpin.x - q.y * vBlobSpin.y, q.x * vBlobSpin.y + q.y * vBlobSpin.x);
  vec2 h = vBlobBox.zw + grow;
  return (length(r / h) - 1.0) * min(h.x, h.y);
}
// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
float ptHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float ptNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ptHash(i), ptHash(i + vec2(1.0, 0.0)), f.x), mix(ptHash(i + vec2(0.0, 1.0)), ptHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float ptMapSdf(vec2 p) {
  float r = min(uMapShape.z, min(uMapShape.x, uMapShape.y));
  vec2 q = abs(p) - uMapShape.xy + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float sdf = ptMapSdf(vBlobP);
  float on = smoothstep(uPatchFrom.x, uPatchFrom.y, sdf) * vBlobStrength * uPatch.x;
  // never over grass that has grown out to the edge
  on *= 1.0 - smoothstep(0.1, 0.5, texture2D(uLevels, (vBlobP - uLevelGrid.xy) * uLevelGrid.zw).r * 5.0);
  // The patch reaches back to the map: a point between the thing and the outline is measured as
  // if it were moved out to the thing's distance (along the outline's normal), so the soil runs
  // on from the map's edge to the thing's foot and the map's own specks there sink into it.
  float e = 0.05;
  vec2 n = normalize(vec2(ptMapSdf(vBlobP + vec2(e, 0.0)) - ptMapSdf(vBlobP - vec2(e, 0.0)), ptMapSdf(vBlobP + vec2(0.0, e)) - ptMapSdf(vBlobP - vec2(0.0, e))) + 1e-6);
  float foot = ptMapSdf(vBlobBox.xy);
  vec2 q = vBlobP + n * max(0.0, foot - sdf) * uPatchBridge;
  // 1 well inside the patch, 0 at the outer end of its ragged edge; the edge wobbles in blotches.
  float pd = blobBoxDist(q - vBlobBox.xy, uPatch.y);
  float wob = 0.6 * ptNoise(vBlobP * uPatch.w) + 0.4 * ptNoise(vBlobP * uPatch.w * 2.7 + 13.0) - 0.5;
  float keep = clamp(0.5 - pd / max(uPatch.z, 1e-3) + 0.6 * wob, 0.0, 1.0);
  // Specks: one soft dot per cell, there with the chance keep, smaller further out.
  vec2 g = vBlobP / max(uPatchSpeck.x, 1e-3);
  vec2 cell = floor(g);
  vec2 off = vec2(ptHash(cell + 3.1), ptHash(cell + 7.7)) - 0.5;
  float r = length(fract(g) - 0.5 - 0.4 * off);
  float rad = uPatchSpeck.y * (0.45 + 0.55 * keep);
  float aa = max(fwidth(g.x), 1e-3);
  float speck = step(ptHash(cell), keep) * (1.0 - smoothstep(rad - aa, rad + aa, r));
  float cover = max(smoothstep(0.85, 0.95, keep), speck) * on;
  gl_FragColor = vec4(mix(vec3(1.0), uPatchSoil, cover), 1.0);
}
`;

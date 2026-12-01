// GLSL for the shadow layer of the ground (../shade.ts). ASCII only in this whole file
// (tests/glsl-ascii.test.ts).
//
// The shadow edge is painted, not filtered: a soft layer laid on the ground, drawn from three's
// own shadow map.

import { CLOUD_LOBES } from '../sun';

/** Most taps a blur takes on each side of the middle one. */
export const SHADE_MAX_TAPS = 16;

/** One triangle that covers the whole target. */
export const shadeVertex = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Step 1: three's shadow map, read on the ground plane. Each texel is a spot on the ground
 * (vUv 0..1 across uSize, centred on the origin).
 *   r = how much of the sun is hidden there, by anything
 *   g = the part of r that is hidden by something low: all of it when the thing ends below
 *       uContact, none when it reaches twice that (tree trunks, legs)
 *   b = hidden by something high: the sun ray is blocked even uHigh metres up (clouds; no
 *       tree or sheep is that tall). It is taken out of r and blurred and weighed on its own.
 * The map only answers "is there something nearer to the sun than this point"; asking it for
 * the same sun ray at three heights tells how high the thing in the way reaches.
 */
export const shadeMaskFragment = /* glsl */ `
uniform sampler2DShadow uMap;   // the sun's shadow map (depth, compared by the sampler)
uniform mat4 uToMap;            // world -> xy in the map, z = depth as the map stores it
uniform vec2 uSize;             // the ground rectangle, metres along x and z
uniform vec2 uTexel;            // one texel of this target, metres along x and z
uniform vec3 uRay;              // one metre up along a sun ray: (x, 1, z) metres
uniform float uBias;            // added to the depth before it is compared (three's shadow.bias)
uniform float uContact;         // metres
uniform float uHigh;            // metres: whatever blocks the sun above this is high (clouds)
uniform float uSpots;           // spots read inside each texel: 1, or 4 when the shadow map is much finer than this target
uniform float uOn;              // 0 = there is no shadow map: draw nothing
varying vec2 vUv;

void main() {
  vec2 at = (vUv - 0.5) * uSize;
  vec3 c0 = (uToMap * vec4(at.x, 0.0, at.y, 1.0)).xyz + vec3(0.0, 0.0, uBias);
  vec3 alongX = uToMap[0].xyz * uTexel.x;
  vec3 alongZ = uToMap[2].xyz * uTexel.y;
  vec3 rise = (uToMap * vec4(uRay, 0.0)).xyz;   // one metre up the sun ray, as the map sees it
  float hidden = 0.0;
  float high = 0.0;
  float sky = 0.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uSpots) break;
    // one spot: the middle of the texel; four: a rotated square, so that thin things are not missed
    vec2 o = uSpots < 1.5 ? vec2(0.0) : i == 0 ? vec2(-0.125, -0.375) : i == 1 ? vec2(0.375, -0.125) : i == 2 ? vec2(0.125, 0.375) : vec2(-0.375, 0.125);
    vec3 c = c0 + alongX * o.x + alongZ * o.y;
    hidden += 1.0 - texture(uMap, c);
    high += 1.0 - 0.5 * (texture(uMap, c + rise * uContact) + texture(uMap, c + rise * (2.0 * uContact)));
    sky += 1.0 - texture(uMap, c + rise * uHigh);
  }
  hidden *= uOn / uSpots;
  high *= uOn / uSpots;
  sky *= uOn / uSpots;
  gl_FragColor = vec4(max(hidden - sky, 0.0), max(hidden - high, 0.0), sky, 1.0);
}
`;

/**
 * Steps 2 and 3: one direction of a gaussian blur; run once along the sun's direction on the
 * ground and once across it. r and g go through the same taps with their own widths: r wide
 * (the soft edge of every shadow), g narrow (the crisp shadow of low things). b (high things)
 * is much wider and has taps of its own.
 */
export const shadeBlurFragment = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uStep;    // from one tap to the next, as a share of vUv
uniform float uTaps;   // taps on each side of the middle one
uniform vec2 uFall;    // weight of tap i = exp(-uFall * i * i): x for r, y for g
uniform vec2 uStepB;   // the same three for b
uniform float uTapsB;
uniform float uFallB;
// Cloud shadows (../sun.ts), written to a by the last pass while the sun look is on (0 = none).
uniform float uCloudOn;
uniform vec2 uCloudSize;                 // the ground rectangle this layer covers, metres
uniform vec4 uCloudLobes[${CLOUD_LOBES}];   // xy = middle (m), z = radius (m), w = 1 when the lobe is there
uniform vec4 uCloudShape;                // x = width of the soft edge (m), y = warp (m), z = 1 / warp size (1/m), w = strength
uniform vec2 uCloudDrift;                // how far the clouds have moved (m): the warp moves with them
uniform vec3 uCloudAxis;                 // xy = the way they drift (unit), z = 1 / how much longer a lobe is that way
varying vec2 vUv;

// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
float cdHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float cdNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cdHash(i), cdHash(i + vec2(1.0, 0.0)), u.x), mix(cdHash(i + vec2(0.0, 1.0)), cdHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// How much of the sun the clouds take away here, 0 .. strength.
float cdCloud(vec2 at) {
  vec2 q = (at - uCloudDrift) * uCloudShape.z;
  vec2 warp = vec2(cdNoise(q) + 0.5 * cdNoise(q * 2.3 + 7.1), cdNoise(q + vec2(17.3, -9.1)) + 0.5 * cdNoise(q * 2.3 - 3.7)) / 1.5 - 0.5;
  vec2 p = at + 2.0 * warp * uCloudShape.y;
  float clear = 1.0;
  float h = 0.5 * uCloudShape.x;
  for (int i = 0; i < ${CLOUD_LOBES}; i++) {
    vec4 lobe = uCloudLobes[i];
    vec2 d = p - lobe.xy;
    float dist = length(vec2(dot(d, uCloudAxis.xy) * uCloudAxis.z, dot(d, vec2(-uCloudAxis.y, uCloudAxis.x))));
    if (lobe.w > 0.0) clear *= smoothstep(lobe.z - h, lobe.z + h, dist);
  }
  return (1.0 - clear) * uCloudShape.w;
}

void main() {
  vec3 mid = texture2D(uSrc, vUv).rgb;
  vec2 sum = mid.rg;
  vec2 total = vec2(1.0);
  float sumB = mid.b;
  float totalB = 1.0;
  for (int i = 1; i <= ${SHADE_MAX_TAPS}; i++) {
    if (float(i) > max(uTaps, uTapsB)) break;
    if (float(i) <= uTaps) {
      vec2 w = exp(-uFall * float(i * i));
      vec2 d = uStep * float(i);
      sum += w * (texture2D(uSrc, vUv + d).rg + texture2D(uSrc, vUv - d).rg);
      total += 2.0 * w;
    }
    if (float(i) <= uTapsB) {
      float w = exp(-uFallB * float(i * i));
      vec2 d = uStepB * float(i);
      sumB += w * (texture2D(uSrc, vUv + d).b + texture2D(uSrc, vUv - d).b);
      totalB += 2.0 * w;
    }
  }
  float cloud = uCloudOn > 0.5 ? cdCloud((vUv - 0.5) * uCloudSize) : 0.0;
  gl_FragColor = vec4(sum / total, sumB / totalB, cloud);
}
`;

/**
 * The sun look (../sun.ts): grass and soil take one colour in the sun and another in the shade,
 * instead of the shade being the sunlit colour multiplied by shadow.color. uSunLook 0 = off (the
 * caller keeps its own colour and never calls this).
 */
export const sunLookGlsl = /* glsl */ `
uniform float uSunLook;      // how much of the sun look: 0 = off
uniform vec3 uSunLit;        // grass in the sun is multiplied by this ...
uniform vec3 uSunLitAdd;     // ... and this is added (linear)
uniform vec3 uSunShade;      // grass in the shade is multiplied by this ...
uniform vec3 uSunShadeAdd;   // ... and this is added (linear)
uniform vec3 uSunSoilLit;    // bare soil in the sun / in the shade, multiplied
uniform vec3 uSunSoilShade;
uniform vec3 uSunSoilShadeAdd;   // ... and in the shade this is added (linear), as on grass
uniform float uSunFlash;     // how far the light of a paste (and of its pour) lifts the shade it falls in towards the sun, per unit of that light (at most all the way)
uniform float uSunThingAdd;  // how much of the added shade colour on grass the shadow of a thing takes (a cloud's takes all of it)
uniform float uSunGrazed;    // how much of the shade grass grazed to stubble takes (1 = as any grass, 0 = none: it keeps its painted colour)
uniform vec3 uSunPaper;      // the paper between the specks of the ragged edge, in a shadow
uniform float uSunPaperShadow;   // how much the paper round the map takes the shadows of things (not of clouds)
uniform vec4 uSunTrunk;      // a tree trunk's shadow from its foot: xy = the way shadows fall (unit), z = length, w = half width (both per metre of the foot radius)
uniform float uSunTrunkShade;    // its strength (0 = none)
// col: the colour of grass (grass = 1) or soil (grass = 0) as painted, sun: 1 = in the sun, 0 = in
// shadow, cloud: how much of that shadow is a cloud's (1) rather than a thing's (0). On grass the
// shadow of a sheep or a tree takes less of the added colour, so a small one reads as a deeper
// shade of the grass, not as a pool of another colour; on soil every shadow takes all of it.
vec3 sunLookOf(vec3 col, float sun, float grass, float cloud) {
  vec3 lit = mix(col * uSunSoilLit, col * uSunLit + uSunLitAdd, grass);
  vec3 shade = mix(col * uSunSoilShade + uSunSoilShadeAdd, col * uSunShade + uSunShadeAdd * mix(uSunThingAdd, 1.0, cloud), grass);
  return mix(shade, lit, sun);
}
// The same on grass grazed short (grazed: 0 = full .. 1 = stubble): it takes less of the shade, by
// uSunGrazed, so a pale grazed patch still shows inside a shadow. Soil is left as sunLookOf has it.
vec3 sunLookGrazed(vec3 col, float sun, float grass, float cloud, float grazed) {
  float off = (1.0 - uSunGrazed) * clamp(grazed, 0.0, 1.0) * grass;
  if (off <= 0.0) return sunLookOf(col, sun, grass, cloud);
  vec3 lit = col * uSunLit + uSunLitAdd;
  vec3 shade = mix(col * uSunShade + uSunShadeAdd * mix(uSunThingAdd, 1.0, cloud), col, off);
  return mix(shade, lit, sun);
}
// The same with the whole shadow taken as a cloud's.
vec3 sunLook(vec3 col, float sun, float grass) {
  return sunLookOf(col, sun, grass, 1.0);
}
// How much of the shade is a cloud's, from how much sun the clouds let through and how much
// the things do (1 = no shade of that kind).
float sunCloudShare(float cloudSun, float thingSun) {
  float c = 1.0 - cloudSun;
  float t = 1.0 - thingSun;
  return c / max(c + t, 1e-4);
}
`;

/** Goes in front of the ground's fragment shader. */
export const shadeGroundPars = /* glsl */ `
uniform sampler2D uShadeMap;   // r = sun hidden by anything, blurred wide; g = sun hidden by low things, blurred a little; a = by a cloud (../sun.ts)
uniform vec3 uShade;           // xy = the ground rectangle the map covers (metres), z = strength of the contact layer
uniform float uShadeHigh;      // strength of the shadow of high things (b)
${sunLookGlsl}`;

/** In the ground's fragment shader: sets grSun (1 = in the sun, 0 = in shadow) from grP. */
export const shadeGroundMain = /* glsl */ `
vec4 grShadeAll = texture2D(uShadeMap, grP / uShade.xy + 0.5);
vec3 grShade = grShadeAll.rgb;
float grSun = (1.0 - grShade.r) * (1.0 - uShade.z * grShade.g) * (1.0 - uShadeHigh * grShade.b) * (1.0 - grShadeAll.a);
`;

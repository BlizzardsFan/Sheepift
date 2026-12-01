// GLSL for the tufts of grass and the flowers among them. ASCII only in this whole file
// (tests/glsl-ascii.test.ts).
//
// One vertex shader, four ways (defines): TUFT_ACCENT = a flower / clover head / ear instead of
// a tuft; TUFT_PIECE = on the piece of grass in hand (it reads the piece's own map and moves with
// it) instead of on the ground. Every tuft decides once, at its root, whether it shows, how tall
// it is, what colour, whether it stands in a shadow: all of that is the same for each of its
// vertices, so a tuft is lit as one round mass and never flickers blade by blade.
// The rules for which tufts show are the ones in ./field.ts (tuftAt), written again here.
import { noiseGlsl } from '../../world/glsl/ground';
import { shadeGroundPars } from '../../world/glsl/shade';
import { levelsPars } from '../../world/glsl/turf';
import { FIELD_TOP } from './field';

const pars = /* glsl */ `
#define FIELD_TOP ${FIELD_TOP.toFixed(1)}
attribute vec4 aRoot;    // x, z of the root (m), rank (which level it needs), a random number
attribute vec4 aLook;    // turn (radians), height, reach and colour jitter (0..1 each)
attribute float aT;      // 0 at the root .. 1 at the tip
attribute float aBlade;  // a random number of the blade (tufts); 0 = stem, 1 = head (accents)
#ifndef TUFT_ACCENT
attribute vec3 aSide;    // from the middle of the blade to its edge, in blade widths
#endif
#ifdef TUFT_ACCENT
attribute vec3 aHead;    // where on the head (unit sphere)
#endif

uniform sampler2D uField;   // the soft field (./field.ts): r = layers / FIELD_TOP blurred, g = near a cut, b = fresh, a = on the paper
uniform vec4 uFieldGrid;    // xy = its corner on the ground (m), zw = 1 / its size (1/m)
uniform float uDensity[5];  // share of tufts shown at levels 0 .. 4
uniform float uHeight[5];   // height of a tuft (m)
uniform float uReach[5];    // how far its blades reach out from the root (m)
uniform vec3 uTip[5];       // colour of the tips
uniform vec3 uRoot[5];      // colour at the root
uniform vec4 uShow;         // x = the band over which a tuft swells into view (in density); y = smallest size on the way in; z = share of the ground's flash taken; w = how much more than the ground the loop being drawn lights them
uniform vec4 uStubs;        // share of tufts left as stubs inside a cut, their height (m), their reach as a share, unused
uniform vec3 uStubTip;      // colour of the cut ends
uniform vec4 uJitter;       // height, reach, colour (each +- share), unused
uniform vec4 uBlade;        // x = width of a blade (m) at level 0 .. y = at level 4; z = clump size (m), w = how much clumps differ in height (+- share)
uniform vec4 uPatch;        // big patches of lighter and darker grass: size (m), strength; warmer patches: size (m), strength
uniform vec3 uWarm;         // what a warmer patch shifts the colour towards
uniform vec3 uSun;          // unit vector towards the sun
uniform vec4 uToonRamp;     // as toon.* : the two borders of the three colours, their softness, light left in a cast shadow
uniform vec2 uToonWrap;     // half-lambert scale and offset
uniform vec4 uRound;        // x = how much of the tuft's dome normal is mixed in (0 = straight up); y = how deep its centre lies (share of the height); z = shift of the ramp; w = how much darker than on the ground the piece in hand shades them
uniform vec4 uWind;         // sway of the tips: metres, waves per metre, speed, game time
uniform vec4 uFresh;        // just laid down: seconds since, how long it takes to stand, size it starts at, spread of the start (s)
uniform vec4 uGrazed;       // grazed to stubble: x = share of its height a tuft keeps, y = share of the tufts gone, z = fullness flowers and ears need, w = how far its tips turn the colour of cut ends
uniform vec2 uSeedShift;
#ifdef TUFT_ACCENT
uniform vec4 uAccentAt;     // levels at which flowers come in (from, to), clover heads and ears (from, to)
uniform vec4 uAccentShare;  // share of the accent spots that are flowers, clover heads, ears; their size as a share of the tallest
uniform vec4 uFlowerShape;  // head radius (m), flatness, stem height over the grass; stem width (m)
uniform vec4 uCloverShape;
uniform vec4 uEarShape;
uniform vec3 uFlowerColor;
uniform vec3 uFlowerEye;
uniform vec3 uCloverColor;
uniform vec3 uEarColor;
uniform vec3 uStemColor;
#endif
#ifdef TUFT_PIECE
uniform sampler2D uPieceMap;   // r = how much of the top sheet came off here, g = the grade that lay here
uniform vec4 uPieceGrid;
uniform vec2 uPieceMiddle;
uniform sampler2D uPieceFull;  // r = how full the grass on the piece is
#else
// From the ground: the cast shadows, the loop being drawn, a flash after a paste, the piece's shadow.
uniform sampler2D uLoopMask;
uniform vec4 uLoopGrid;
uniform vec4 uLoopTint;
uniform sampler2D uHeldSoft;
uniform mat3 uHeldAt;
uniform float uHeldShade;
uniform sampler2D uFlashMask;
uniform vec4 uFlashGrid;
uniform vec4 uFlash;
${shadeGroundPars}
${levelsPars}
#endif

varying vec3 vTip;
varying vec3 vRootCol;
varying float vT;
varying float vRamp;     // where on the toon ramp (0 = shade .. 1 = sun)
varying vec4 vOver;      // rgb = what the colour is washed towards, a = how much
varying float vCast;     // 0 = in a cast shadow .. 1 = in the sun

${noiseGlsl}
float tuCurve(float c[5], float L) {
  float x = clamp(L, 0.0, 4.0);
  int i = int(min(floor(x), 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
vec3 tuCurve3(vec3 c[5], float L) {
  float x = clamp(L, 0.0, 4.0);
  int i = int(min(floor(x), 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
`;

const main = /* glsl */ `
void main() {
  vec2 root = aRoot.xy;
  float rank = aRoot.z;

  // --- what lies at the root
#ifdef TUFT_PIECE
  vec4 pm = texture2D(uPieceMap, (root - uPieceGrid.xy) * uPieceGrid.zw);
  float sharp = pm.g * step(0.5, pm.r);
  float soft = sharp;
  float cutNear = 0.0;
  float fresh = 0.0;
  float keep = 1.0;
  float full = texture2D(uPieceFull, (root - uPieceGrid.xy) * uPieceGrid.zw).r;
#else
  float sharp = grLevels(root);
  float full = grFull(root);
  vec4 fd = texture2D(uField, (root - uFieldGrid.xy) * uFieldGrid.zw);
  float soft = fd.r * FIELD_TOP;
  float cutNear = fd.g;
  float fresh = fd.b;
  float keep = fd.a;
#endif
  // (./field.ts tuftAt) Next to a cut the grass keeps the level at its root; elsewhere it reads
  // the soft field, so it thins and shortens out into the soil.
  float clean = smoothstep(0.05, 0.35, cutNear);
  float level = mix(soft, max(sharp, soft), clean);
  float bare = 1.0 - smoothstep(0.35, 0.65, sharp);

#ifdef TUFT_ACCENT
  // A flower from level 3, a clover head or an ear from level 4; only on grass, not on strays.
  float isFlower = step(rank, uAccentShare.x);
  float isClover = step(uAccentShare.x, rank) * step(rank, uAccentShare.x + uAccentShare.y);
  float isEar = step(uAccentShare.x + uAccentShare.y, rank) * step(rank, uAccentShare.x + uAccentShare.y + uAccentShare.z);
  float show = isFlower * smoothstep(uAccentAt.x, uAccentAt.y, level) + (isClover + isEar) * smoothstep(uAccentAt.z, uAccentAt.w, level);
  show *= (1.0 - bare) * keep * smoothstep(uGrazed.z - 0.15, uGrazed.z + 0.15, full);
  float stub = 0.0;
#else
  // Grazed short, some tufts are gone and the ground under them shows.
  float grow = (tuCurve(uDensity, level) * mix(1.0 - uGrazed.y, 1.0, full) - rank) / max(uShow.x, 1e-4);
  float show = smoothstep(0.0, 1.0, grow) * (1.0 - bare * clean) * keep;
  float ring = smoothstep(0.35, 0.5, cutNear) * (1.0 - smoothstep(0.75, 0.92, cutNear));
  float stub = bare * ring * smoothstep(0.04, 0.2, soft) * step(rank, uStubs.x) * keep;
#endif
  if (show <= 0.0 && stub < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // not there: off the screen
    return;
  }
  float isStub = show <= 0.0 ? 1.0 : 0.0;
  float size = mix(uShow.y, 1.0, show);

  // Just laid down: it shoots up from small, a little past its height, and settles.
  float rise = 1.0;
  if (fresh > 0.5) {
    float t = clamp((uFresh.x - aRoot.w * uFresh.w) / max(uFresh.y, 1e-3), 0.0, 1.0);
    rise = 1.0 + (uFresh.z - 1.0) * (1.0 - t) * (1.0 - t) * cos(t * 9.0);
  }

  float h = tuCurve(uHeight, level) * (1.0 + uJitter.x * (2.0 * aLook.y - 1.0));
  float r = tuCurve(uReach, level) * (1.0 + uJitter.y * (2.0 * aLook.z - 1.0));
  // tufts stand in clumps: some groups a little taller than the next
  float clump = 1.0 + uBlade.w * (2.0 * grNoise((root + uSeedShift) / uBlade.z + 17.0) - 1.0);
  // Grazed grass is shorter by how much was eaten; it grows back to its full height.
  float tallness = mix(uGrazed.x, 1.0, clamp(full, 0.0, 1.0));
  h *= clump * tallness;
  h = mix(h * size, uStubs.y * (0.75 + 0.5 * aLook.y), isStub) * rise;
  r = mix(r * mix(0.6, 1.0, size), r * uStubs.z, isStub) * mix(0.7, 1.0, rise);
  // grazed tufts are cropped: they spread less too
  r *= mix(0.6, 1.0, tallness);

  // --- the colour: by level, then big patches of lighter, darker and warmer grass, then a little per tuft
  vec3 tip = tuCurve3(uTip, level);
  vec3 rootCol = tuCurve3(uRoot, level);
  vec2 q = root + uSeedShift;
  float pa = grNoise(q / uPatch.x + 3.0) - 0.5;
  float pw = smoothstep(0.35, 0.75, grNoise(q / uPatch.z + 41.0));
  float own = 1.0 + uJitter.z * (2.0 * aLook.w - 1.0);
  tip *= (1.0 + uPatch.y * 2.0 * pa) * own;
  tip = mix(tip, uWarm, uPatch.w * pw);
  rootCol *= (1.0 + 0.5 * uPatch.y * 2.0 * pa);
  tip = mix(tip, uStubTip, isStub);
#ifndef TUFT_ACCENT
  // cropped tips show the pale cut ends
  tip = mix(tip, uStubTip, uGrazed.w * (1.0 - clamp(full, 0.0, 1.0)));
#endif

  // --- the shape
  float ca = cos(aLook.x);
  float sa = sin(aLook.x);
#ifdef TUFT_ACCENT
  // the kind decides the head and how far above the grass it stands
  vec4 shape = isFlower > 0.5 ? uFlowerShape : (isClover > 0.5 ? uCloverShape : uEarShape);
  vec3 headCol = isFlower > 0.5 ? uFlowerColor : (isClover > 0.5 ? uCloverColor : uEarColor);
  float tall = (tuCurve(uHeight, level) * mix(uGrazed.x, 1.0, clamp(full, 0.0, 1.0)) + shape.z) * (0.85 + 0.3 * aLook.y) * size;
  vec2 leanDir = vec2(ca, sa) * 0.12 * tall;
  vec3 local;
  vec3 n;
  if (aBlade < 0.5) {
    // the stem, a strip turned to the camera, leaning a little
    local = vec3(position.x * shape.w + leanDir.x * aT, aT * tall, leanDir.y * aT);
    n = vec3(0.0, 0.6, 0.8);
    tip = uStemColor;
    rootCol = uStemColor * 0.8;
  } else {
    float hr = shape.x * size;
    vec3 hs = vec3(hr, hr * shape.y, hr);
    local = vec3(leanDir.x, tall, leanDir.y) + aHead * hs;
    n = normalize(aHead / max(vec3(1.0, shape.y, 1.0), 1e-3));
    // a flower: white petals round a yellow middle (the top of the head)
    float eye = isFlower * smoothstep(0.75, 0.95, aHead.y);
    tip = mix(headCol, uFlowerEye, eye);
    rootCol = tip * 0.92;
  }
  float along = aBlade < 0.5 ? aT * 0.6 : 1.0;
#else
  vec3 p = position;
  mat2 turn = mat2(ca, sa, -sa, ca);
  p.xz = turn * p.xz;
  float bw = mix(uBlade.x, uBlade.y, clamp(level / 4.0, 0.0, 1.0)) * mix(0.6, 1.0, size) * mix(1.0, 0.8, isStub);
  vec3 local = vec3(p.x * r, p.y * h, p.z * r);
  local.xz += turn * aSide.xz * bw;
  // The tuft is lit as a dome: the normal points from a centre a little below its root.
  vec3 dome = normalize(vec3(p.x * r, p.y * h + uRound.y * h, p.z * r));
  vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), dome, uRound.x));
  float along = aT;
  // the tips sway; the root stays
  float sway = uWind.x * aT * aT * (sin(dot(root, vec2(0.83, 0.37)) * uWind.y + uWind.w * uWind.z)
    + 0.5 * sin(dot(root, vec2(-0.29, 0.91)) * uWind.y * 2.3 + uWind.w * uWind.z * 1.7));
  local.xz += vec2(sway, 0.4 * sway) * (1.0 - isStub);
#endif

  // --- light: the angle to the sun, and whether something stands between
  float ndl = dot(n, uSun);
  float sunLit = 1.0;
  vec4 over = vec4(0.0);
#ifndef TUFT_PIECE
  vec3 sh = texture2D(uShadeMap, root / uShade.xy + 0.5).rgb;
  sunLit = (1.0 - sh.r) * (1.0 - uShade.z * sh.g) * (1.0 - uShadeHigh * sh.b);
  sunLit *= 1.0 - min(1.0, uHeldShade * uRound.w) * texture2D(uHeldSoft, (uHeldAt * vec3(root, 1.0)).xy).r;
  // the loop being drawn lights up the grass it would take; a piece just laid down flashes
  float loop = texture2D(uLoopMask, (root - uLoopGrid.xy) * uLoopGrid.zw).r * step(0.5, sharp) * min(1.0, uLoopTint.a * uShow.w);
  float flash = smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a * uShow.z;
  over = flash > loop ? vec4(uFlash.rgb, flash) : vec4(uLoopTint.rgb, loop);
#endif
  vRamp = clamp(ndl * uToonWrap.x + uToonWrap.y + uRound.z, 0.0, 1.0) * mix(uToonRamp.w, 1.0, sunLit);
  vCast = sunLit;
  vOver = over;
  vTip = tip;
  vRootCol = rootCol;
  vT = along;

#ifdef TUFT_PIECE
  vec3 world = vec3(root.x - uPieceMiddle.x, 0.0, root.y - uPieceMiddle.y) + local;
#else
  vec3 world = vec3(root.x, 0.0, root.y) + local;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;

export const tuftVertex = pars + main;

export const tuftFragment = /* glsl */ `
uniform vec4 uToonRamp;
uniform vec3 uShadeTint;    // the shaded colour is the base colour times this
uniform vec4 uLightTint;    // rgb = the sunny colour is washed towards this, a = how much
uniform vec4 uRootDark;     // x = how far up the root colour reaches (share of the height); y = shadow tint strength; zw unused
uniform vec3 uCastColor;    // a cast shadow multiplies the colour by this (as on the ground)
varying vec3 vTip;
varying vec3 vRootCol;
varying float vT;
varying float vRamp;
varying vec4 vOver;
varying float vCast;

void main() {
  vec3 base = mix(vRootCol, vTip, smoothstep(0.0, uRootDark.x, vT));
  float a = smoothstep(uToonRamp.x - uToonRamp.z, uToonRamp.x + uToonRamp.z, vRamp);
  float b = smoothstep(uToonRamp.y - uToonRamp.z, uToonRamp.y + uToonRamp.z, vRamp);
  vec3 col = mix(mix(base * uShadeTint, base, a), mix(base, uLightTint.rgb, uLightTint.a), b);
  col *= mix(mix(vec3(1.0), uCastColor, uRootDark.y), vec3(1.0), vCast);
  col = mix(col, vOver.rgb, vOver.a);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The ground the tufts on the piece in hand stand on: the same colour as the ground under tufts
 * of that level, over the piece's cover blurred a little and broken up by noise, so its edge
 * frays out like the edge of grass on the ground instead of ending in a clean rim.
 */
export const pieceBaseVertex = /* glsl */ `
uniform vec4 uPieceRect;     // where the piece lay when it was cut: xy = corner on the ground (m), zw = size (m)
uniform vec2 uPieceMiddle;   // its middle then (m)
varying vec2 vAt;

void main() {
  vAt = uPieceRect.xy + position.xz * uPieceRect.zw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt.x - uPieceMiddle.x, 0.0, vAt.y - uPieceMiddle.y, 1.0);
}
`;

export const pieceBaseFragment = /* glsl */ `
varying vec2 vAt;
uniform sampler2D uPieceMap;  // r = how much of the top sheet came off here, g = the layers that lay here
uniform vec4 uPieceGrid;
uniform vec3 uUnder[5];       // the ground under tufts, by level
uniform vec4 uBaseEdge;       // reach of the blur (m), strength and size (m) of the breaking up, unused
uniform vec2 uSeedShift;
${noiseGlsl}
vec4 pbAt(vec2 p) {
  return texture2D(uPieceMap, (p - uPieceGrid.xy) * uPieceGrid.zw);
}

void main() {
  vec4 mid = pbAt(vAt);
  float r = uBaseEdge.x;
  float cover = 0.4 * mid.r;
  for (int i = 0; i < 6; i++) {
    float a = 1.0472 * float(i);
    cover += 0.1 * pbAt(vAt + r * vec2(cos(a), sin(a))).r;
  }
  float n = grNoise((vAt + uSeedShift) / uBaseEdge.z) - 0.5;
  float a = smoothstep(0.35, 0.8, cover + uBaseEdge.y * n);
  if (a <= 0.0) discard;
  float lv = clamp(max(mid.g, 1.0), 1.0, 4.0);
  int i = int(min(floor(lv), 3.0));
  vec3 col = mix(uUnder[i], uUnder[i + 1], lv - float(i));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

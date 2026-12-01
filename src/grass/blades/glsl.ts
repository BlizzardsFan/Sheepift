// GLSL for the blade grass. ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// The ground under it is the cards' painted ground (../cards/glsl.ts cardsGroundMain). On it
// stand thin pointed blades, a few to a clump, thousands of clumps: each blade is one triangle,
// two feet on the ground and a tip, and takes the colour of the ground at its root, only its tip
// a step lighter. So from afar the meadow reads as one soft fur in the ground's colour.
//
// What a blade needs to know about the grass at its root (grade, how full it looks, how far
// inside the grass, on the paper or not) takes a dozen texture reads to work out. That is done
// once a cell into a small texture (the state, stateFragment), and each corner of a blade reads
// it once (bladeVertex).
import { blastPars } from '../blast';
import { edgeTufts } from '../bank';
import { earthEdge, earthPars } from '../earth';
import { noiseGlsl } from '../../world/glsl/ground';
import { shadeGroundPars, sunLookGlsl } from '../../world/glsl/shade';
import { levelsPars } from '../../world/glsl/turf';
import { cardsCommon, cardsGroundPars } from '../cards/glsl';
import { underPars } from '../under';

/** The state pass: one full-target quad. */
export const stateVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * One texel a cell of the grass: r = grade / 4, g = how full it looks (0 stubble .. 1), b = how far
 * inside the grass / 2 (edge value: 0.5 = on its edge), a = on the paper (0..1).
 */
export const stateFragment = /* glsl */ `
uniform vec2 uSeedShift;
uniform vec4 uBladeStateGrid;  // xy = corner of the grid on the ground (m), zw = its size (m)
uniform float uBladeReach;     // the blades read a grazed patch this many times wider than the ground
${noiseGlsl}
${levelsPars}
${cardsGroundPars}
${edgeTufts}
varying vec2 vUv;

void main() {
  vec2 p = uBladeStateGrid.xy + vUv * uBladeStateGrid.zw;
  vec2 q = p + uSeedShift;
  float sharp = grLevels(p);
  vec2 wob = cgWobble(p, q);
  vec4 fd = grFieldGrown(texture2D(uField, (p - uFieldGrid.xy) * uFieldGrid.zw), (p - uFieldGrid.xy) * uFieldGrid.zw, p);
  // (no blade stands under paving)
  float edge = cgBare(cgEdgeCut(sharp, fd.r * CG_FIELD_TOP, fd.g, q, cgCutSoft(p)), grFull(mix(p, wob, uCardWobbleFull)), q) * (1.0 - grTiled(p));
#ifdef GRASS_BANK
  // along its edge the grass stands in tufts
  edge += uBankTufts.x * bkTuft(q) * smoothstep(0.44, 0.58, edge) * (1.0 - smoothstep(0.9, 1.5, edge));
#endif
  float level = max(grLevels(wob), 1.0);
  float full = sharp > 0.02 || edge > 0.2 ? cgSeenFull(mix(p, wob, uCardWobbleFull), q, uCardGrazed.x * uBladeReach) : 1.0;
  gl_FragColor = vec4(level / 4.0, full, clamp(edge * 0.5, 0.0, 1.0), fd.a);
}
`;

/**
 * The second texture of a cell, from the state: rgb = the ground's grass colour there (linear),
 * a = the height-patch noise (0..1). Neither moves with time or light; drawn with the state.
 */
export const lookFragment = /* glsl */ `
uniform vec2 uSeedShift;
uniform sampler2D uBladeState;
uniform vec4 uBladeStateGrid;  // xy = corner of the grid on the ground (m), zw = its size (m)
uniform vec4 uBladePatch;
${noiseGlsl}
${cardsCommon}
${edgeTufts}
varying vec2 vUv;

void main() {
  vec4 st = texture2D(uBladeState, vUv);
  vec2 q = uBladeStateGrid.xy + vUv * uBladeStateGrid.zw + uSeedShift;
  vec3 col = cgDry(cgGrassCol(max(st.r * 4.0, 1.0), st.g, q), st.b * 2.0);
  float pn = 0.65 * grNoise(q / uBladePatch.x + 517.0) + 0.35 * grNoise(q * 2.7 / uBladePatch.x + 541.0);
#ifdef GRASS_BANK
  pn = mix(pn, 1.0, uBankTufts.w * bkTuft(q) * (1.0 - smoothstep(1.1, 1.8, st.b * 2.0)));
#endif
  gl_FragColor = vec4(col, pn);
}
`;

const bladePars = /* glsl */ `
attribute vec4 aRoot;   // middle of the clump: x, z (m), rank, a random number
attribute vec4 aLook;   // (as the cards plant them) size row, lean -1..1, mirrored, colour jitter -1..1
attribute vec4 aBlade;  // which corner (-1 left foot, 1 right foot, 0 tip), three random numbers of the blade

uniform float uBladeDensity[5]; // share of the blades shown at grades 0 .. 4
uniform float uBladeTall[5];    // height of a full blade at grades 0 .. 4 (m)
uniform vec4 uBladeRule;        // edge value over which blades thin out (from, to), and get shorter (from, to)
uniform vec4 uBladeRule2;       // swell band (density), smallest size, share kept at stubble, height kept at stubble
uniform vec4 uBladeShape;       // clump radius (m), blade width at its foot (m), narrowest (CSS px), height +- share
uniform vec4 uBladeLean;        // lean (share of the height), +- share, its way (radians, 0 = to the right), +- radians
uniform vec4 uBladeWind;        // sway at the tip (share of the height), waves per metre (radians), speed (radians a second), game time
uniform float uBladeSheen;      // tips this much lighter where a wave bends them over
uniform vec4 uBladeGust;        // flutter of each blade (share of the height), its speed; gusts: size (m), strength (times the sway)
uniform vec4 uBladeWindWay;     // xy = the way the wind blows (unit); z = thick patches darker at the foot (+- share), w = lawns lighter (share)
uniform vec4 uBladePatch;       // height patches: size (m), strength (+- share); lawn patches: share of the grass, height there (share)
uniform vec4 uBladeTuft;        // the tall patches are thicker: density +- share with the height patches; bright tips in patches: size (m), +- share of the tip light, share of the blades whose tips stay dark in the dullest patches
uniform vec4 uBladeEar;         // tall pale ears: share of the blades, times taller, grade they start at, how full the grass must be
uniform vec4 uBladeTone;        // foot brightness, tip brightness, tip towards uBladeTipColor, colour jitter (+- share)
uniform float uBladeStubbleLight; // grazed blades are multiplied by this at stubble (1 = as the ground's colour)
uniform vec3 uBladeTipColor;
uniform vec3 uBladeEarColor;
uniform vec4 uBladeView;        // drawing buffer height (px), pixels per CSS pixel; z = loop light taken, w = flash taken
uniform vec4 uFresh;            // just laid down: seconds since, how long it takes to stand, size it starts at, spread of the start (s)
uniform vec2 uSeedShift;
#ifdef BLADE_PIECE
uniform sampler2D uPieceMap;    // r = how much of the grass came off here, g = its grade
uniform vec4 uPieceGrid;
uniform vec2 uPieceMiddle;
uniform sampler2D uPieceFull;   // r = how full the grass on the piece is
#else
uniform sampler2D uBladeState;  // stateFragment
uniform sampler2D uBladeLook;   // lookFragment
uniform vec4 uBladeStateGrid;
uniform float uBladeFreshOn;    // 1 = read the field's just-laid-down mark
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
#endif

varying vec3 vBase;
varying vec3 vTip;
varying float vT;
varying float vSun;
varying float vSunCloud;
varying vec4 vOver;
varying float vShort;

${noiseGlsl}
${cardsCommon}
${underPars}
${earthPars}${earthEdge}${blastPars}

float blCurve(float c[5], float L) {
  float x = clamp(L, 0.0, 4.0);
  int i = int(min(floor(x), 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
`;

const bladeMain = /* glsl */ `
void main() {
  // --- where this blade stands: its clump turned about its middle
  float turn = aRoot.w * 6.2832;
  vec2 off = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xz * uBladeShape.x;
  vec2 root = aRoot.xy + off;
  vec2 q = root + uSeedShift;
  float rank = fract(aRoot.z + aBlade.y * 0.618034 + aBlade.z * 0.381966);
  float own = fract(aBlade.w + aRoot.w * 7.31);

  // --- the grass at the root
#ifdef BLADE_PIECE
  vec2 pUv = (root - uPieceGrid.xy) * uPieceGrid.zw;
  vec4 pm = texture2D(uPieceMap, pUv);
  float edge = cgEdge(pm.r, pm.r, 0.0, q);
  float level = max(pm.g, 1.0);
  float full = cgCurveFull(texture2D(uPieceFull, pUv).r);
  float keep = 1.0;
  float fresh = 0.0;
#else
  vec2 sUv = (root - uBladeStateGrid.xy) * uBladeStateGrid.zw;
  vec4 st = texture2D(uBladeState, sUv);
  vec4 lk = texture2D(uBladeLook, sUv);
  float level = max(st.r * 4.0, 1.0);
  float full = st.g;
  float edge = st.b * 2.0;
  float keep = st.a;
  float fresh = uBladeFreshOn > 0.5 ? texture2D(uField, (root - uFieldGrid.xy) * uFieldGrid.zw).b : 0.0;
#ifdef GRASS_EARTH
  // trodden earth: a blade whose foot is on it is not there at all; any other is whole, up to the edge
  if (cgEarth(root, q) < 0.52) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
#endif
#endif

  // --- does it show: by grade; thinner towards an edge; fewer where grazed
  float f = clamp(full, 0.0, 1.0);
  vShort = 1.0 - f;
  // height patches (some places taller and thicker, some short as a lawn), read before the density
#ifdef BLADE_PIECE
  float pn = 0.65 * grNoise(q / uBladePatch.x + 517.0) + 0.35 * grNoise(q * 2.7 / uBladePatch.x + 541.0);
#else
  float pn = lk.a;
#endif
  float lawn = smoothstep(1.0 - uBladePatch.z - 0.08, 1.0 - uBladePatch.z + 0.08, grNoise(q / (1.7 * uBladePatch.x) + 577.0));
  float density = blCurve(uBladeDensity, level) * smoothstep(uBladeRule.x, uBladeRule.y, edge) * mix(uBladeRule2.z, 1.0, f) * keep
    * (1.0 + uBladeTuft.x * (2.0 * pn - 1.0));
  float show = smoothstep(0.0, 1.0, (density - rank) / max(uBladeRule2.x, 1e-4));
  if (show <= 0.0 || edge <= uBladeRule.z) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // not there: off the screen
    return;
  }

  // --- how tall: by grade, how full, near an edge, in patches, and each blade its own
  float near = smoothstep(uBladeRule.z, uBladeRule.w, edge);
  float h = blCurve(uBladeTall, level) * mix(uBladeRule2.w, 1.0, f) * near * mix(uBladeRule2.y, 1.0, show);
  h *= 1.0 + uBladePatch.y * (2.0 * pn - 1.0);
  h *= mix(1.0, uBladePatch.w, lawn);
  h *= 1.0 + uBladeShape.w * (2.0 * aBlade.y - 1.0);
  float ear = step(own, uBladeEar.x) * step(uBladeEar.z - 0.5, level) * smoothstep(uBladeEar.w, 1.0, f) * (1.0 - lawn);
  h *= mix(1.0, uBladeEar.y, ear);
  // Just laid down: it shoots up from small, a little past its height, and settles.
  if (fresh > 0.5) {
    float ft = clamp((uFresh.x - aRoot.w * uFresh.w) / max(uFresh.y, 1e-3), 0.0, 1.0);
    h *= 1.0 + (uFresh.z - 1.0) * (1.0 - ft) * (1.0 - ft) * cos(ft * 9.0);
  }

#ifdef GRASS_UNDER
  h *= grUnder(root);
#endif

  // --- the wind: waves running over the field, stronger and weaker in gusts (-1.5 .. 1.5 times the gust)
  vec2 way = uBladeWindWay.xy;
  float wt = uBladeWind.w * uBladeWind.z;
  float gust = 1.0 + uBladeGust.w * (grNoise(q / max(uBladeGust.z, 1e-3) - way * wt * 0.35 + 601.0) - 0.5) * 2.0;
  float wave = gust * (sin(dot(root, way) * uBladeWind.y - wt) + 0.5 * sin(dot(root, vec2(-way.y, way.x) * 0.4 + way) * uBladeWind.y * 2.3 - wt * 1.7));

  // --- colour: the ground's at the root, the tip a step lighter and warmer
#ifdef BLADE_PIECE
  vec3 groundCol = cgDry(cgGrassCol(level, full, q), edge);
#else
  vec3 groundCol = lk.rgb;
#endif
  float jit = 1.0 + uBladeTone.w * (2.0 * aBlade.z - 1.0);
  // thick patches are a little darker down in the grass, lawns a little lighter
  float deep = 1.0 - uBladeWindWay.z * (2.0 * pn - 1.0) + uBladeWindWay.w * lawn;
  vBase = groundCol * uBladeTone.x * deep * jit;
  // the tips catch the light in patches: in some most tips are bright, in others few, so from
  // afar the grass has a fine light and dark grain
  float tn = 0.6 * grNoise(q / uBladeTuft.y + 613.0) + 0.4 * grNoise(q * 2.3 / uBladeTuft.y + 631.0);
  float lit = step(aBlade.w, mix(1.0 - uBladeTuft.w, 1.0, smoothstep(0.3, 0.7, tn)));
  float tipLight = mix(1.0, uBladeTone.y * (1.0 + uBladeTuft.z * (2.0 * tn - 1.0)), lit);
  // where a wave bends the blades over, their tips catch the light: the wind shows from afar
  tipLight *= 1.0 + uBladeSheen * max(wave, 0.0) / 1.5;
  vTip = mix(groundCol * tipLight, uBladeTipColor, uBladeTone.z) * jit;
  vTip = mix(vTip, uBladeEarColor, ear);
  // grazed: lighter or darker by stubbleLight, the shorter the more (the ground under it too)
  if (uBladeStubbleLight != 1.0) {
    float sl = mix(1.0, uBladeStubbleLight, 1.0 - f);
    vBase *= sl;
    vTip *= sl;
  }
  vT = aBlade.x == 0.0 ? 1.0 : 0.0;

  // --- light and the cutting tool's marks, as on the ground under it
  float sun = 1.0;
  float sunCloud = 1.0;
  vec4 over = vec4(0.0);
#ifndef BLADE_PIECE
  vec4 shAll = texture2D(uShadeMap, root / uShade.xy + 0.5);
  sun = (1.0 - shAll.r) * (1.0 - uShade.z * shAll.g) * (1.0 - uShadeHigh * shAll.b) * (1.0 - shAll.a);
  float held = 1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(root, 1.0)).xy).r;
  sun *= held;
  // (the sun look: how much of the shade is a cloud's; the small shadows of things take less of its colour)
  if (uSunLook > 0.0) sunCloud = sunCloudShare((1.0 - uShadeHigh * shAll.b) * (1.0 - shAll.a), (1.0 - shAll.r) * (1.0 - uShade.z * shAll.g) * held);
  float loop = texture2D(uLoopMask, (root - uLoopGrid.xy) * uLoopGrid.zw).r * step(0.25, edge) * min(1.0, uLoopTint.a * uBladeView.z);
  float flash = smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a * uBladeView.w;
  over = flash > loop ? vec4(uFlash.rgb, flash) : vec4(uLoopTint.rgb, loop);
  // (the sun look: the light of a paste lifts the shade it falls in, as on the ground)
  if (uSunLook > 0.0) sun = mix(sun, 1.0, min(1.0, smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a * uSunFlash));
#endif
  vSun = sun;
  vSunCloud = sunCloud;
  vOver = over;

  // --- the triangle: two feet across the view, the tip up, leaning and swaying
#ifdef BLADE_PIECE
  vec3 foot = vec3(root.x - uPieceMiddle.x, 0.0, root.y - uPieceMiddle.y);
#else
  vec3 foot = vec3(root.x, 0.0, root.y);
#endif
#if defined(LEVEL_BLAST) && !defined(BLADE_PIECE)
  // the front of the wind: a band of light over the grass, in the sun and in the shade
  float crest = uBlastTail.w * grassCrest(root);
  vTip *= 1.0 + 1.1 * crest;
  vBase *= 1.0 + 0.6 * crest;
  vSun = mix(vSun, 1.0, min(1.0, 0.75 * crest));
#endif
  vec4 mv;
  if (aBlade.x == 0.0) {
    float la = uBladeLean.z + uBladeLean.w * (2.0 * aBlade.w - 1.0);
    float lean = uBladeLean.x * (1.0 + uBladeLean.y * aLook.y) * h * mix(1.0, 0.3, ear);   // ears stand up straight
    float sway = uBladeWind.x * h * wave;
    float flutter = uBladeGust.x * h * sin(uBladeWind.w * uBladeGust.y + aBlade.w * 6.2832);
    vec2 tip = vec2(cos(la), sin(la)) * lean + way * (sway + flutter);
#if defined(LEVEL_BLAST) && !defined(BLADE_PIECE)
    vec2 blast = grassBlast(root, aBlade.w);
    float bent = length(blast);
    tip = mix(tip, vec2(0.0), min(1.0, bent)) + blast * h * 1.35;
    h *= 1.0 - 0.6 * min(1.0, bent);
    vTip *= 1.0 + 0.35 * uBlastTail.w * bent;
#endif
    mv = modelViewMatrix * vec4(foot + vec3(tip.x, h, tip.y), 1.0);
  } else {
    mv = modelViewMatrix * vec4(foot, 1.0);
    // a foot never narrower than uBladeShape.z CSS pixels
    float pxPerMetre = projectionMatrix[1][1] * 0.5 * uBladeView.x / max(-mv.z, 1e-3);
    float w = max(uBladeShape.y, uBladeShape.z * uBladeView.y / pxPerMetre) * mix(0.6, 1.0, near);
    mv.x += 0.5 * aBlade.x * w;
  }
  gl_Position = projectionMatrix * mv;
}
`;

export const bladeVertex = bladePars + bladeMain;

export const bladeFragment = /* glsl */ `
uniform float uBladeTipCurve;  // how far up the blade the tip colour takes over (power on the height)
uniform vec4 uShadowColor;     // as the ground: rgb = what a colour is multiplied by in shadow, a = strength
${sunLookGlsl}
varying vec3 vBase;
varying vec3 vTip;
varying float vT;
varying float vSun;
varying float vSunCloud;       // how much of the shade is a cloud's (glsl/shade.ts sunCloudShare)
varying vec4 vOver;
varying float vShort;          // how short the grass is grazed: 0 = full .. 1 = stubble

void main() {
  vec3 col = mix(vBase, vTip, pow(clamp(vT, 0.0, 1.0), uBladeTipCurve));
  // in the sun / in the shade: as the ground under it (the sun look takes the place of shadow.color)
  vec3 lit = col;
  col = mix(col * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a), col, vSun);
  if (uSunLook > 0.0) col = mix(col, sunLookGrazed(lit, vSun, 1.0, vSunCloud, vShort), uSunLook);
  col = mix(col, vOver.rgb, vOver.a);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

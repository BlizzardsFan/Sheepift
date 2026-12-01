// GLSL for the grass cards. ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// Two layers make the grass:
//   - the ground paints it (cardsGroundMain, pasted into the ground shader in place of the
//     painted sheets): a colour by grade that changes in big slow patches, lighter, flatter and
//     stubbly where it is grazed short (with a soft rim), and an edge that breaks up into
//     patches and specks before it runs out into the soil;
//   - sparse tufts stand on it (cardVertex / cardFragment): one quad each, always facing the
//     camera, with the tuft's picture from an atlas (4 columns = grades 1..4, 3 rows = small,
//     middle, large). A tuft takes the ground's colour at its root, so the bottom of the quad
//     cannot be seen, and its picture is tinted by the same patches.
// Both read the same functions (cardsCommon), so where the ground shows soil no tuft stands.
// The rules for which tufts show are written once more in ./logic.ts (cardAt, edgeValue).
import { noiseGlsl } from '../../world/glsl/ground';
import { shadeGroundPars, sunLookGlsl } from '../../world/glsl/shade';
import { levelsPars } from '../../world/glsl/turf';
import { bankLip, bankPars, bankRim, bankSlope } from '../bank';
import { earthEdge, earthPars } from '../earth';
import { FIELD_TOP } from '../tufts/field';

/** Uniforms and functions shared by the ground and the tufts. Wants grNoise (noiseGlsl) in front. */
export const cardsCommon = /* glsl */ `
#define CG_FIELD_TOP ${FIELD_TOP.toFixed(1)}
uniform sampler2D uField;    // r = grass here, blurred wide (/ CG_FIELD_TOP); g = near a cut; b = just laid down; a = on the paper (0..1)
uniform vec4 uFieldGrid;     // xy = its corner on the ground (m), zw = 1 / its size (1/m)
uniform vec3 uCardBase[5];   // the grass colour of grades 1 .. 4 (index 0 unused)
uniform vec4 uCardPatch;     // big lighter and darker patches: size (m), strength; warmer patches: size (m), strength
uniform vec3 uCardWarm;      // what a warm patch shifts full grass towards
uniform vec4 uCardMottle;    // smaller patches: size (m), strength; smaller still: size (m), strength
uniform vec3 uCardStubble;   // grass grazed to stubble goes towards this
uniform vec4 uCardShort;     // at stubble: x = how far towards uCardStubble, y = how much lighter, z = soil showing through, w = size of the bare spots (m)
uniform float uCardWobbleFull; // share of uCardWobble that moves where fullness is read (a bite is small: a full wobble smears it)
uniform vec4 uCardRim;       // the rim of a grazed patch wanders with the grass's lumps: x = how far (in shortness), y = frequency (1/m); z = share of the colour lost (drier), w = how much darker the stubble of a better grade is (at grade 4)
uniform vec4 uCardGrazed;    // x = reach of the blur that softens grazed patches (m), y = gain on it (a bite's middle stays short), z = power on how full it looks, w = how far its patches flatten
uniform vec3 uCardSoil;      // the soil that shows through grazed grass
uniform vec4 uCardEdge;      // the edge's noise: coarse strength, frequency (1/m); fine strength, frequency (1/m)
uniform float uCardHole;     // share of that noise along a cut
uniform vec2 uCardBand;      // x = half width of the edge (in edge value), y = how dry (towards uCardStubble) the grass gets towards its edge
uniform float uCardWobble;   // grade and fullness are read this far (m) off the spot, by noise: their borders wander instead of following the cells
uniform vec4 uCardClump;     // tufts gather in clumps: size (m), share of the ground they cover, how much darker the ground is under them, how much warmer
uniform sampler2D uCutEdge;  // the blade grass only (../blades/cut-edge.ts): r = grass here, blurred a short way; g = the newest cut, blurred
uniform vec4 uCutEdgeGrid;   // xy = its corner on the ground (m), zw = 1 / its size (1/m)
uniform vec4 uCutEdgeOn;     // x = how soft the edge along a cut is (0 = as cut: the cards), y = share of the edge noise there, z = specks there (share), w = how far the newest cut has loosened (0 .. 1)
uniform vec4 uCutEdgeShape;  // along a softened cut: x = the edge moved this far (edge value) into the grass, so the soil left is as big as what was cut; y = the fine noise this many times finer; z = share of the coarse noise; w = a small patch on soil (its field lifted steep) thins out as fast as this times the short blur, no faster (0 = as lifted)
uniform vec4 uCardBare;      // grass eaten bare is soil: x = below this fullness (0 = it stays stubble), y = over this much fullness the grass runs out, z = how far that strays (share of x), w = in lumps of 1 / w m
#ifdef CG_CARPET
uniform vec4 uCardTint;      // big soft warm and cool patches: size (m), strength of the warm ones, of the cool ones, softness of their border
uniform vec4 uCardTintHue;   // hue turn of a warm patch, of a cool one (radians, + = towards yellow); how much more saturated each is (times)
uniform vec2 uCardTintLight; // brightness of a warm and of a cool patch, times the grass's own
#endif

// How far inside the grass a spot is: 0.5 = on its edge, about 1 deep inside (./logic.ts edgeValue).
float cgEdge(float sharp, float soft, float cutNear, vec2 q) {
  float clean = smoothstep(0.05, 0.35, cutNear);
  float pres = mix(soft, clamp(sharp, 0.0, 1.0), clean);
  float amp = mix(1.0, uCardHole, clean);
#ifdef GRASS_BANK
  // (broken up in a wide band along its edge, and whole inside it)
  amp *= mix(1.0, 0.3, smoothstep(0.8, 0.98, pres));
#endif
  // the fine layer is two lattices at an angle to each other, so its blobs come out round, not square
  float fine = 0.5 * (grNoise(q * uCardEdge.w + 23.0) + grNoise(mat2(0.8, 0.6, -0.6, 0.8) * q * uCardEdge.w * 1.37 + 5.0));
  return pres + amp * (uCardEdge.x * (grNoise(q * uCardEdge.y + 7.0) - 0.5) + 1.6 * uCardEdge.z * (fine - 0.5));
}

// The soft edge along a cut (the blade grass only): x = how soft it is here (0 = as cut), y = the
// grass blurred a short way round p. Off (uCutEdgeOn.x 0): vec2(0.0), and cgEdgeCut is cgEdge.
vec2 cgCutSoft(vec2 p) {
  if (uCutEdgeOn.x <= 0.0) return vec2(0.0);
  vec4 ce = texture2D(uCutEdge, (p - uCutEdgeGrid.xy) * uCutEdgeGrid.zw);
  return vec2(uCutEdgeOn.x * mix(1.0, uCutEdgeOn.w, smoothstep(0.02, 0.2, ce.g)), ce.r);
}

// cgEdge, but along a cut the grass is read blurred a short way (cs = cgCutSoft): the edge stays
// on the cut line, the grass thins out over the last few tens of centimetres and its line is
// broken up by more of the noise, so a hole's rim breaks up as the meadow's own edge does.
float cgEdgeCut(float sharp, float soft, float cutNear, vec2 q, vec2 cs) {
  if (cs.x <= 0.0) return cgEdge(sharp, soft, cutNear, q);
  float clean = smoothstep(0.05, 0.35, cutNear);
  // a piece laid on bare soil: its field climbs steeply through its outline (../cards/edge.ts),
  // so inside it the grass thins out as over a cut; the outline stays where it is
  if (uCutEdgeShape.w > 0.0 && soft > 0.5) soft = max(0.5, min(soft, 0.5 + uCutEdgeShape.w * (cs.y - 0.5)));
  float pres = mix(soft, mix(clamp(sharp, 0.0, 1.0), cs.y - uCutEdgeShape.x, cs.x), clean);
  float amp = mix(1.0, mix(uCardHole, uCutEdgeOn.y, cs.x), clean);
#ifdef GRASS_BANK
  amp *= mix(1.0, 0.3, smoothstep(0.8, 0.98, pres));
#endif
  // along the cut the broken bits are finer: the fine noise finer still, less of the coarse one
  float grain = clean * cs.x;
  float ff = uCardEdge.w * mix(1.0, uCutEdgeShape.y, grain);
  float fine = 0.5 * (grNoise(q * ff + 23.0) + grNoise(mat2(0.8, 0.6, -0.6, 0.8) * q * ff * 1.37 + 5.0));
  float coarse = uCardEdge.x * mix(1.0, uCutEdgeShape.z, grain);
  return pres + amp * (coarse * (grNoise(q * uCardEdge.y + 7.0) - 0.5) + 1.6 * uCardEdge.z * (fine - 0.5));
}

// The edge value (as cgEdge) with the grass that is eaten bare taken out of it (full = how full it
// is there, 1 on soil). Off (uCardBare.x 0): edge as it is.
float cgBare(float edge, float full, vec2 q) {
  if (uCardBare.x <= 0.0 || full >= 1.0) return edge;
  float n = 0.6 * grNoise(q * uCardBare.w + 401.0) + 0.4 * grNoise(mat2(0.8, 0.6, -0.6, 0.8) * q * uCardBare.w * 2.9 + 433.0) - 0.5;
  return min(edge, 0.5 + (full - uCardBare.x * (1.0 + 3.0 * uCardBare.z * n)) / uCardBare.y);
}

// Where to read the grade and fullness for the colour of a spot (q = moved by the seed).
vec2 cgWobble(vec2 p, vec2 q) {
  return p + uCardWobble * ((grNoise2(q * 2.1 + 3.0) - 0.5) + 0.35 * (grNoise2(q * 6.3 + 17.0) - 0.5));
}

// Grass thins out and dries a little towards its edge.
vec3 cgDry(vec3 col, float edge) {
  return mix(col, uCardStubble, uCardBand.y * (1.0 - smoothstep(0.5, 0.85, edge)));
}

// 0..1: how much a spot lies in a clump of tufts (the same noise for the ground and the tufts).
float cgClump(vec2 q) {
  float n = 0.7 * grNoise(q / uCardClump.x + 71.0) + 0.3 * grNoise(q * 2.3 / uCardClump.x + 13.0);
  float k = 1.0 - uCardClump.y;
  return smoothstep(k - 0.12, k + 0.12, n);
}

// How full grass looks for how full it is: full^power (power over 1: grass half grown back still
// reads short; the curve stays smooth where grazing begins, so a bite has no outline). ./logic.ts seenFull.
float cgCurveFull(float full) {
  return pow(clamp(full, 0.0, 1.0), uCardGrazed.z);
}

// The colour of the grass at a spot (q = ground position moved by the seed): by grade, then the
// big patches, then how full it is. Fixed to the ground; no pixel size, no time.
vec3 cgGrassCol(float level, float full, vec2 q) {
  float x = clamp(level, 1.0, 4.0);
  int i = int(min(floor(x), 3.0));
  vec3 col = mix(uCardBase[i], uCardBase[i + 1], x - float(i));
  float f = clamp(full, 0.0, 1.0);
  float pa = grNoise(q / uCardPatch.x + 3.0) - 0.5;
  float pw = smoothstep(0.35, 0.75, grNoise(q / uCardPatch.z + 41.0));
  float m = (grNoise(q / uCardMottle.x + 11.0) - 0.5) * uCardMottle.y + (grNoise(q / uCardMottle.z + 29.0) - 0.5) * uCardMottle.w;
  float s = 1.0 - f;
  // grazed short it is flat: its big patches and mottle fade
  col *= 1.0 + (2.0 * uCardPatch.y * pa + 2.0 * m) * (1.0 - uCardGrazed.w * s);
  col = mix(col, uCardWarm, uCardPatch.w * pw * f);
  // big soft patches, some turned towards a warmer yellow green and some towards a cooler blue
  // green, a little lighter or darker; the hue turns round the grey axis (YIQ), so the colour
  // keeps its saturation and the grades stay apart (only in the carpet look)
#ifdef CG_CARPET
  {
    float tn = 0.6 * grNoise(q / uCardTint.x + 131.0) + 0.4 * grNoise(q * 2.3 / uCardTint.x + 157.0);
    float tf = 1.0 - uCardGrazed.w * s;
    float aw = uCardTint.y * tf * smoothstep(0.5, 0.5 + uCardTint.w, tn);
    float ac = uCardTint.z * tf * (1.0 - smoothstep(0.5 - uCardTint.w, 0.5, tn));
    float ty = dot(col, vec3(0.299, 0.587, 0.114));
    vec2 tiq = vec2(dot(col, vec3(0.596, -0.274, -0.322)), dot(col, vec3(0.211, -0.523, 0.312)));
    float ta = aw * uCardTintHue.x + ac * uCardTintHue.y;
    tiq = mat2(cos(ta), sin(ta), -sin(ta), cos(ta)) * tiq * mix(1.0, uCardTintHue.z, aw) * mix(1.0, uCardTintHue.w, ac);
    ty *= mix(1.0, uCardTintLight.x, aw) * mix(1.0, uCardTintLight.y, ac);
    col = max(vec3(ty + 0.956 * tiq.x + 0.621 * tiq.y, ty - 0.272 * tiq.x - 0.647 * tiq.y, ty - 1.106 * tiq.x + 1.703 * tiq.y), vec3(0.0));
  }
#endif
  // under the clumps of tufts the grass is thicker: a little darker and warmer
  float cl = cgClump(q) * f;
  col *= 1.0 - uCardClump.z * cl;
  col = mix(col, col * vec3(1.06, 1.0, 0.86), uCardClump.w * cl);
  // short grass: a drier, yellower green a step lighter (still grass, not soil); it reads by being
  // flat and short, not by its brightness. Towards stubble only part of the way, so each grade
  // keeps something of its own colour, and the stubble of a better grade is a little deeper.
  col = mix(col, uCardStubble, uCardShort.x * s);
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), uCardRim.z * s);
  col *= (1.0 + uCardShort.y * s) * (1.0 - uCardRim.w * s * (x - 1.0) / 3.0);
  float bare = uCardShort.z * s * smoothstep(0.45, 0.7, grNoise(q / uCardShort.w + 61.0));
  return mix(col, uCardSoil, bare);
}
`;

/**
 * How full the grass looks at a spot (wants grFull, from levelsPars): how short it is, blurred over
 * two rings of six (uCardGrazed.x and half that) and times a gain, but never shorter than the
 * shortest of those spots. So a grazed patch has a soft rim that reaches a little onto the grass
 * round it, a bite's middle stays short, and an evenly half-grazed patch stays half. Then on the
 * curve (cgCurveFull). ./logic.ts seenFull.
 */
const seenFullGlsl = /* glsl */ `
float cgSeenFull(vec2 p, vec2 q, float reach) {
  float s0 = 1.0 - grFull(p);
  float sum = 2.0 * s0;
  float most = s0;
  float least = s0;
  for (int i = 0; i < 6; i++) {
    float a = 1.0472 * float(i);
    float s1 = 1.0 - grFull(p + reach * vec2(cos(a), sin(a)));
    sum += s1;
    most = max(most, s1);
    least = min(least, s1);
  }
  // Nothing grazed here or on the outer ring (most of the meadow): full, without the inner ring.
  if (most <= 0.002) return 1.0;
  for (int i = 0; i < 6; i++) {
    float a = 1.0472 * float(i) + 0.5236;
    float s2 = 1.0 - grFull(p + 0.5 * reach * vec2(cos(a), sin(a)));
    sum += s2;
    most = max(most, s2);
    least = min(least, s2);
  }
  float s = clamp(min(uCardGrazed.y * sum / 14.0, most), 0.0, 1.0);
  // Along the rim (where the spots round it differ) the border wanders with the lumps of the
  // grass, so a patch is never a round fade; an evenly grazed patch is left as it is.
  float n = 0.65 * grNoise(q * uCardRim.y + 37.0) + 0.35 * grNoise(q * uCardRim.y * 2.7 + 5.0);
  s = clamp(s + uCardRim.x * (n - 0.5) * (most - least) * 4.0 * s * (1.0 - s) * 4.0, 0.0, 1.0);
  return cgCurveFull(1.0 - s);
}
`;

/** Goes after the ground's own fragment pars (it has grNoise, the levels, tfLook and tfDots). */
export const cardsGroundPars = /* glsl */ `
${cardsCommon}
${earthPars}${earthEdge}${bankPars}${seenFullGlsl}
uniform vec4 uCardStub;      // stubble on grazed grass: cell (m), length (m), half width (m), share of cells
uniform vec2 uCardStubTone;  // what a dark and a light stem multiply the colour by
uniform float uCardStubbleLight; // grazed grass is multiplied by this at stubble (1 = as painted; the blade grass sets it)
uniform vec4 uCardSpeck;     // grass specks on the soil just past an edge: cell (m), radius (share of a cell), size jitter, share of cells
uniform vec4 uCardStroke;    // short faint strokes in the grass: cell (m), length (m), half width (m), share of cells
uniform vec2 uCardStrokeTone; // what a dark and a light stroke multiply the colour by
uniform vec4 uLookSoil;      // the soft grade's big shading of the soil: near the grass (strength), near the paper (strength, width m); w = how far (m) one grade's colour runs into the next
uniform vec3 uLookNear;      // what the soil next to the grass is multiplied by (at full strength)
uniform vec3 uLookLift;      // what the soil near the paper's edge is lifted towards
#ifdef CG_GREEN
uniform vec4 uGreenSoil;     // the soil stepping back: x = how far towards uGreenCool, y = times this, z = times this more next to the grass, w = how near (blurred grass) that is
uniform vec3 uGreenCool;     // a cool grey brown (taken at the soil's own brightness)
uniform float uGreenEdge;    // within this many metres of the paper's ragged edge the soil is warm again
#endif
`;

/**
 * In the ground shader, in place of the painted sheets: sets tfCol, tfShort and tfTop (the grade that
 * shows, 0 = soil) from grP, grQ, grPx.
 */
export const cardsGroundMain = /* glsl */ `
float cgSharp = grLevels(grP);
vec2 cgW = cgWobble(grP, grQ);
vec4 cgFd = grFieldGrown(texture2D(uField, (grP - uFieldGrid.xy) * uFieldGrid.zw), (grP - uFieldGrid.xy) * uFieldGrid.zw, grP);
vec2 cgCs = cgCutSoft(grP);
float cgE = cgEdgeCut(cgSharp, cgFd.r * CG_FIELD_TOP, cgFd.g, grQ, cgCs);
cgE = cgBare(cgE, grFull(mix(grP, cgW, uCardWobbleFull)), grQ);
${bankRim}#ifdef GRASS_EARTH
// the trodden earth has an edge of its own, a clean one: the grass up to it is whole and green, there
// are no specks of grass on it, and in the middle of it the grass is not near
float cgEa = cgEarth(grP, grQ);
cgFd.r *= smoothstep(-0.35, 0.1, grEarth(grP));
#endif
float cgClean = smoothstep(0.05, 0.35, cgFd.g);
// a soft one-pixel-ish edge, never narrower than a pixel of noise
// (an edge that is running out over the soil is a soft band; at rest it is as narrow as ever)
float cgBand = uCardBand.x + grGrowSoft(grP);
float cgCover = smoothstep(0.5 - cgBand, 0.5 + cgBand, cgE);
// just outside a grown edge: specks of grass on the soil
// (along a softened cut some of them too)
float cgShare = uCardSpeck.w * smoothstep(0.12, 0.5, cgE) * (1.0 - cgClean) * cgFd.a;
if (cgCs.x > 0.0) cgShare = uCardSpeck.w * smoothstep(0.12, 0.5, cgE) * (1.0 - cgClean * (1.0 - uCutEdgeOn.z * cgCs.x)) * cgFd.a;
vec2 cgFlat = vec2(grQ.x, grQ.y * uTurfSqueeze);
vec2 cgDot = tfDots(cgFlat / uCardSpeck.x, grPx / uCardSpeck.x, uCardSpeck.y, uCardSpeck.z, cgShare, 91.0);
cgCover = max(cgCover, cgDot.x * step(cgE, 0.5));
#ifdef GRASS_EARTH
float cgEaPx = clamp(0.75 * fwidth(cgEa), 1e-4, 0.12);
cgCover *= smoothstep(0.5 - cgEaPx, 0.5 + cgEaPx, cgEa);
#endif
float cgLevel = clamp(max(grLevels(cgW), 1.0), 1.0, 4.0);
vec3 cgSoil = vec3(0.0);
if (cgCover < 1.0) cgSoil = tfLook(0.0, grP, grQ, grPx);
// the soft grade only: darker towards the grass, lighter towards the paper
if (uLookSoil.x + uLookSoil.y > 0.0) {
  float cgNear = smoothstep(0.0, 0.25, cgFd.r * CG_FIELD_TOP);
  cgSoil *= mix(vec3(1.0), uLookNear, uLookSoil.x * cgNear);
  cgSoil = mix(cgSoil, uLookLift, uLookSoil.y * smoothstep(-uLookSoil.z, 0.0, grEdge));
}
#ifdef CG_GREEN
// green as the main colour: the soil cooler and darker, darker still next to the grass; warm again at the paper's edge
{
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec3 cool = mix(cgSoil, uGreenCool * (dot(cgSoil, luma) / max(dot(uGreenCool, luma), 1e-3)), uGreenSoil.x) * uGreenSoil.y;
  cool *= mix(1.0, uGreenSoil.z, smoothstep(0.0, max(uGreenSoil.w, 1e-3), clamp(cgFd.r * CG_FIELD_TOP, 0.0, 1.0)));
  cgSoil = mix(cool, cgSoil, smoothstep(-uGreenEdge, 0.0, grEdge));
}
#endif
${bankLip}vec3 cgGrass = vec3(0.0);
float tfShort = 0.0;
if (cgCover > 0.0) {
  // how full the grass looks: read only where there is grass (it takes a dozen lookups next to a bite)
  float cgFull = cgSeenFull(mix(grP, cgW, uCardWobbleFull), grQ, uCardGrazed.x);
  // the soft grade only: each grade's colour runs further into the next
  float cgColLevel = cgLevel;
  if (uLookSoil.w > 0.0) {
    float r = uLookSoil.w;
    cgColLevel = 0.2 * (cgLevel + max(grLevels(cgW + vec2(r, 0.0)), 1.0) + max(grLevels(cgW - vec2(r, 0.0)), 1.0)
      + max(grLevels(cgW + vec2(0.0, r)), 1.0) + max(grLevels(cgW - vec2(0.0, r)), 1.0));
  }
  cgGrass = cgDry(cgGrassCol(cgColLevel, cgFull, grQ), cgE);
  vec2 cgTp = vec2(dot(grP, vec2(0.2588, -0.9659)), dot(grP, vec2(0.9659, 0.2588)));
  vec2 cgSt = tfStrokes(cgTp, uCardStroke.xx, uCardStroke.yy, uCardStroke.zz, 0.2, 0.8, vec4(0.55, uCardStroke.w, 0.4, 0.0), grPx, 211.0)
    * (1.0 - smoothstep(0.35, 0.7, grPx / uCardStroke.x));
  cgGrass *= mix(1.0, uCardStrokeTone.y, cgSt.x) * mix(1.0, uCardStrokeTone.x, cgSt.y);
  // grazed: stubble, short cut stems standing up (along z, up the picture), a little askew, much
  // shorter than the strokes of the grass; they fade out only where they would be under a pixel
  float cgShort = 1.0 - cgFull;
  tfShort = cgShort;
  if (cgShort > 0.02) {
    vec2 cgSb = tfStrokes(grP.yx, uCardStub.xx, uCardStub.yy, uCardStub.zz, 0.9, 0.5, vec4(0.5, uCardStub.w, 0.45, 0.0), grPx, 307.0)
      * (smoothstep(0.0, 0.5, cgShort) * (1.0 - smoothstep(0.55, 1.0, grPx / uCardStub.x)));
    cgGrass *= mix(1.0, uCardStubTone.y, cgSb.x) * mix(1.0, uCardStubTone.x, cgSb.y);
  }
  if (uCardStubbleLight != 1.0) cgGrass *= mix(1.0, uCardStubbleLight, cgShort);
}
vec3 tfCol = mix(cgSoil, cgGrass, cgCover);
${bankSlope}float tfTop = cgCover > 0.5 ? cgLevel : 0.0;
`;

const cardPars = /* glsl */ `
attribute vec4 aRoot;   // x, z of the root (m), rank (which density it needs), a random number
attribute vec4 aLook;   // size row (0 small, 1 middle, 2 large), lean (-1..1), mirrored (0 / 1), colour jitter (-1..1)

uniform vec2 uCardSize[3];     // width and height (m, as seen) of a full-grown tuft of each size
uniform vec4 uCardTall;        // height by grade 1 .. 4 (share)
uniform float uCardDensity[5]; // share of the tufts shown at grades 0 .. 4
uniform vec4 uCardRule;        // edge value over which tufts thin out (from, to), and get shorter (from, to)
uniform vec4 uCardRule2;       // swell band (density), smallest size, share kept at stubble, growth kept at stubble
uniform vec4 uCardLean;        // the whole field leans: share of the height (+ = to the right), +- per tuft; colour jitter; unused
uniform vec4 uCardWind;        // sway of the tops: metres, waves per metre, speed, game time
uniform vec4 uFresh;           // just laid down: seconds since, how long it takes to stand, size it starts at, spread of the start (s)
uniform vec4 uCardOver;        // share of the ground's flash taken, how much more than the ground the loop lights them, how short the grass looks when its flowers and ears are gone, unused
uniform vec4 uCardGather;      // in a clump: density times x, size times y; outside one: density times z, size times w
uniform vec4 uCardArtLuma;     // mean brightness (linear) of the green in each column of the picture, grades 1 .. 4
uniform float uCardTuftReach;  // the tufts read a grazed patch this many times wider than the ground: round it they get lower ring by ring
uniform vec2 uSeedShift;
#ifdef CG_CARPET
uniform vec4 uTuftVary;        // more kinds of tuft: size +- share, turned up to (radians), hue drift, brightness drift
uniform vec4 uTuftTall;        // one in x is y times as tall; z = size of the patches the hue and brightness drift over (m)
#endif
#ifdef CARD_PIECE
uniform sampler2D uPieceMap;   // r = how much of the grass came off here, g = its grade
uniform vec4 uPieceGrid;
uniform vec2 uPieceMiddle;
uniform sampler2D uPieceFull;  // r = how full the grass on the piece is
#else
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

varying vec2 vUv;
varying vec2 vCell;
varying float vArtLuma;
varying float vV;
varying vec3 vRootCol;
varying vec3 vTint;
varying float vSun;
varying float vSunCloud;
varying vec4 vOver;
varying float vBloom;
varying float vShort;

${noiseGlsl}
${cardsCommon}
#ifndef CARD_PIECE
${seenFullGlsl}
#endif
float cgCurve(float c[5], float L) {
  float x = clamp(L, 0.0, 4.0);
  int i = int(min(floor(x), 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
`;

const cardMain = /* glsl */ `
void main() {
  vec2 root = aRoot.xy;
  vec2 q = root + uSeedShift;

  // --- the grass at the root, read once for the four corners
#ifdef CARD_PIECE
  vec2 pUv = (root - uPieceGrid.xy) * uPieceGrid.zw;
  vec4 pm = texture2D(uPieceMap, pUv);
  float edge = cgEdge(pm.r, pm.r, 0.0, q);
  float level = pm.g;
  float full = cgCurveFull(texture2D(uPieceFull, pUv).r);
  float fresh = 0.0;
  float keep = 1.0;
#else
  float sharp = grLevels(root);
  vec2 wob = cgWobble(root, q);
  float full = cgSeenFull(mix(root, wob, uCardWobbleFull), q, uCardGrazed.x * uCardTuftReach);
  vec4 fd = grFieldGrown(texture2D(uField, (root - uFieldGrid.xy) * uFieldGrid.zw), (root - uFieldGrid.xy) * uFieldGrid.zw, root);
  float edge = cgBare(cgEdge(sharp, fd.r * CG_FIELD_TOP, fd.g, q), grFull(mix(root, wob, uCardWobbleFull)), q);
  float level = max(grLevels(wob), 1.0);
  float fresh = fd.b;
  float keep = fd.a;
#endif

  // --- (./logic.ts cardAt) thinner towards an edge, shorter only right at it; fewer and lower where grazed
  float f = clamp(full, 0.0, 1.0);
  float clump = cgClump(q);
  float density = cgCurve(uCardDensity, level) * smoothstep(uCardRule.x, uCardRule.y, edge) * mix(uCardRule2.z, 1.0, f) * keep
    * mix(uCardGather.z, uCardGather.x, clump);
  float t = (density - aRoot.z) / max(uCardRule2.x, 1e-4);
  float show = smoothstep(0.0, 1.0, t);
  if (show <= 0.0 || edge <= uCardRule.z) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // not there: off the screen
    return;
  }
  float g = mix(uCardRule2.w, 1.0, f);
  float swell = mix(uCardRule2.y, 1.0, show);
  float near = smoothstep(uCardRule.z, uCardRule.w, edge);
  int kind = int(aLook.x + 0.5);
  vec2 size = kind == 0 ? uCardSize[0] : (kind == 1 ? uCardSize[1] : uCardSize[2]);
  int col = int(clamp(floor(level + 0.5), 1.0, 4.0)) - 1;
  float tall = col == 0 ? uCardTall.x : (col == 1 ? uCardTall.y : (col == 2 ? uCardTall.z : uCardTall.w));
  float big = mix(uCardGather.w, uCardGather.y, clump) * mix(1.0, 0.8, 1.0 - f);
  float h = size.y * tall * big * swell * near * pow(g, 1.25);
  float w = size.x * big * swell * mix(0.6, 1.0, near) * pow(g, 0.4);
#ifdef CG_CARPET
  // more kinds of tuft out of the same pictures: sizes spread further, now and then a tall one
  vec4 vr = grHash42(root * 3.17 + 11.0);
  {
    float k = (1.0 + uTuftVary.x * (2.0 * vr.x - 1.0)) * (vr.y < uTuftTall.x ? uTuftTall.y : 1.0);
    h *= k;
    w *= mix(1.0, k, 0.6);
  }
#endif

  // Just laid down: it shoots up from small, a little past its size, and settles.
  if (fresh > 0.5) {
    float ft = clamp((uFresh.x - aRoot.w * uFresh.w) / max(uFresh.y, 1e-3), 0.0, 1.0);
    float rise = 1.0 + (uFresh.z - 1.0) * (1.0 - ft) * (1.0 - ft) * cos(ft * 9.0);
    h *= rise;
    w *= mix(0.7, 1.0, rise);
  }

  // --- colour: the ground's colour at the root; the picture is tinted by how that colour differs from its grade's own
  vec3 groundCol = cgDry(cgGrassCol(level, full, q), edge);
  float lx = clamp(level, 1.0, 4.0);
  int li = int(min(floor(lx), 3.0));
  vec3 gradeCol = mix(uCardBase[li], uCardBase[li + 1], lx - float(li));
  vTint = groundCol / max(gradeCol, vec3(1e-3)) * (1.0 + uCardLean.z * aLook.w);
  vRootCol = groundCol;
#ifdef CG_CARPET
  // ... and their hue and brightness drift a little from place to place
  {
    float nh = 2.0 * grNoise(q / uTuftTall.z + 211.0) - 1.0;
    float nl = 2.0 * grNoise(q / uTuftTall.z + 233.0) - 1.0;
    vTint *= vec3(1.0 + uTuftVary.z * nh, 1.0, 1.0 - uTuftVary.z * nh) * (1.0 + uTuftVary.w * nl);
  }
#endif
  // grazed: the flowers and ears are the first to go
  vBloom = 1.0 - smoothstep(0.0, uCardOver.z, 1.0 - f);
  vShort = 1.0 - f;

  // --- light and the cutting tool's marks, the same as on the ground under it
  float sun = 1.0;
  float sunCloud = 1.0;
  vec4 over = vec4(0.0);
#ifndef CARD_PIECE
  vec4 shAll = texture2D(uShadeMap, root / uShade.xy + 0.5);
  vec3 sh = shAll.rgb;
  sun = (1.0 - sh.r) * (1.0 - uShade.z * sh.g) * (1.0 - uShadeHigh * sh.b) * (1.0 - shAll.a);
  float held = 1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(root, 1.0)).xy).r;
  sun *= held;
  if (uSunLook > 0.0) sunCloud = sunCloudShare((1.0 - uShadeHigh * sh.b) * (1.0 - shAll.a), (1.0 - sh.r) * (1.0 - uShade.z * sh.g) * held);
  float loop = texture2D(uLoopMask, (root - uLoopGrid.xy) * uLoopGrid.zw).r * step(0.5, sharp) * min(1.0, uLoopTint.a * uCardOver.y);
  float flash = smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a * uCardOver.x;
  over = flash > loop ? vec4(uFlash.rgb, flash) : vec4(uLoopTint.rgb, loop);
  // (the sun look: the light of a paste lifts the shade it falls in, as on the ground)
  if (uSunLook > 0.0) sun = mix(sun, 1.0, min(1.0, smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a * uSunFlash));
#endif
  vSun = sun;
  vSunCloud = sunCloud;
  vOver = over;

  // --- the quad: faces the camera, the root on its bottom edge; the whole field leans one way, the tops sway
  vec2 c = position.xy;   // x -0.5 .. 0.5, y a little below 0 (for the contact shade) .. 1
  float u = aLook.z > 0.5 ? 0.5 - c.x : 0.5 + c.x;
  vUv = vec2((float(col) + u) / 4.0, (2.0 - aLook.x + c.y) / 3.0);
  vCell = vec2((float(col) + 0.5) / 4.0, (2.0 - aLook.x) / 3.0);
  vArtLuma = col == 0 ? uCardArtLuma.x : (col == 1 ? uCardArtLuma.y : (col == 2 ? uCardArtLuma.z : uCardArtLuma.w));
  vV = c.y;
  float sway = uCardWind.x * (sin(dot(root, vec2(0.83, 0.37)) * uCardWind.y + uCardWind.w * uCardWind.z)
    + 0.5 * sin(dot(root, vec2(-0.29, 0.91)) * uCardWind.y * 2.3 + uCardWind.w * uCardWind.z * 1.7));
  float lean = uCardLean.x + uCardLean.y * aLook.y;
#ifdef CARD_PIECE
  vec4 mv = modelViewMatrix * vec4(root.x - uPieceMiddle.x, 0.0, root.y - uPieceMiddle.y, 1.0);
#else
  vec4 mv = modelViewMatrix * vec4(root.x, 0.0, root.y, 1.0);
#endif
#ifdef CG_CARPET
  // turned a little about its root
  float ta = uTuftVary.y * (2.0 * vr.z - 1.0);
  vec2 off = vec2(c.x * w + max(c.y, 0.0) * h * lean + c.y * c.y * sway, c.y * h);
  mv.xy += vec2(cos(ta) * off.x - sin(ta) * off.y, sin(ta) * off.x + cos(ta) * off.y);
#else
  mv.x += c.x * w + max(c.y, 0.0) * h * lean + c.y * c.y * sway;
  mv.y += c.y * h;
#endif
  gl_Position = projectionMatrix * mv;
}
`;

export const cardVertex = cardPars + cardMain;

export const cardFragment = /* glsl */ `
uniform sampler2D uAtlas;      // the tufts: rgb = colour, a = cover
uniform vec4 uCardRoot;        // x = how far up the quad the root takes the ground's colour (share), y = alpha cut-off, z = saturation, w = brightness of the picture
uniform vec4 uCardHue;         // x = how far the green of the picture takes the ground's colour (0 = as painted; its mean green becomes the ground's), y = brightness of that, z = contact shade under the tuft (strength), w = its width (share of the quad)
uniform vec4 uShadowColor;     // as the ground: rgb = what a colour is multiplied by in shadow, a = strength
${sunLookGlsl}
varying vec2 vUv;
varying vec2 vCell;            // the middle of the bottom of this tuft's cell in the picture
varying float vArtLuma;        // mean brightness of the green in this column of the picture
varying float vV;
varying vec3 vRootCol;
varying vec3 vTint;
varying float vSun;
varying float vSunCloud;       // how much of the shade is a cloud's (glsl/shade.ts sunCloudShare)
varying vec4 vOver;
varying float vBloom;          // 1 = flowers and ears as painted, 0 = grazed off (green like the rest)
varying float vShort;          // how short the grass is grazed: 0 = full .. 1 = stubble

void main() {
  vec4 tex = texture2D(uAtlas, vUv);
  tex.a *= step(0.0, vV);   // below the root the quad only carries the contact shade
  // A sharp edge at every distance: the cover's own slope decides how wide one pixel is
  // (alpha to coverage turns the rest into a smooth edge).
  float a = (tex.a - uCardRoot.y) / max(fwidth(tex.a), 1e-4) + 0.5;
  // A faint shade on the ground right under the tuft, where the picture is empty.
  vec2 sh = (vUv - vec2(vCell.x, vCell.y)) / vec2(0.25 * uCardHue.w, 0.06 / 3.0);
  float contact = uCardHue.z * (1.0 - smoothstep(0.4, 1.0, length(sh)));
  if (a <= 0.0 && contact <= 0.02) discard;
  float luma = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 col = mix(vec3(luma), tex.rgb, uCardRoot.z) * uCardRoot.w * vTint;
  // The green of the picture takes the ground's hue (its light and dark stay); flowers, ears and
  // anything else that is not green keep their colour.
  float green = 1.0 - (1.0 - smoothstep(0.02, 0.1, tex.g - max(tex.r, tex.b))) * vBloom;
  vec3 own = vRootCol * (luma / max(vArtLuma, 1e-3)) * uCardHue.y;
  col = mix(col, own, uCardHue.x * green);
  col = mix(vRootCol, col, smoothstep(0.0, uCardRoot.x, vV));
  if (a <= 0.0) { col = vRootCol * 0.6; a = contact; }
  // in the sun / in the shade: as the ground under it (the sun look takes the place of shadow.color)
  vec3 lit = col;
  col = mix(col * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a), col, vSun);
  if (uSunLook > 0.0) col = mix(col, sunLookGrazed(lit, vSun, 1.0, vSunCloud, vShort), uSunLook);
  col = mix(col, vOver.rgb, vOver.a);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The ground of the piece in hand: the same grass colour, its edge broken up like an edge on the ground. */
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
uniform sampler2D uPieceMap;   // r = how much of the grass came off here, g = its grade
uniform vec4 uPieceGrid;
uniform sampler2D uPieceFull;
uniform vec2 uSeedShift;
uniform float uPieceBlur;      // how far the cover is blurred for its edge (m)
uniform float uPieceRim;       // how much of the soil under the grass shows along its rim
${sunLookGlsl}
${noiseGlsl}
${cardsCommon}

vec4 pbAt(vec2 p) {
  return texture2D(uPieceMap, (p - uPieceGrid.xy) * uPieceGrid.zw);
}

void main() {
  vec4 mid = pbAt(vAt);
  float cover = 0.4 * mid.r;
  for (int i = 0; i < 6; i++) {
    float a = 1.0472 * float(i);
    cover += 0.1 * pbAt(vAt + uPieceBlur * vec2(cos(a), sin(a))).r;
  }
  vec2 q = vAt + uSeedShift;
  // the edge breaks up like grass that grew there, not like a clean cut: the piece is torn out of the meadow
  float e = cgEdge(cover, cover, 0.0, q);
  float alpha = smoothstep(0.5 - uCardBand.x, 0.5 + uCardBand.x, e);
  if (alpha <= 0.0) discard;
  float full = cgCurveFull(texture2D(uPieceFull, (vAt - uPieceGrid.xy) * uPieceGrid.zw).r);
  vec3 col = cgDry(cgGrassCol(max(mid.g, 1.0), full, q), e);
  // a lifted sod: along its rim the soil under the grass shows, so its edge reads in the hand
  // (on the side towards the camera, where the underside would show)
  float front = clamp(2.0 * (mid.r - pbAt(vAt + vec2(0.0, 0.25)).r), 0.0, 1.0);
  col = mix(col, uCardSoil * 0.8, uPieceRim * front * (1.0 - smoothstep(0.55, 0.95, cover)));
  // in the hand it is in the sun (the sun look)
  if (uSunLook > 0.0) col = mix(col, sunLook(col, 1.0, 1.0), uSunLook);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

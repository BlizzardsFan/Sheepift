// GLSL for the sheets of grass that lie on the soil: where each one ends, and what its edge
// looks like. ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// Two shaders use this file: the ground (./ground.ts) and a piece of grass lifted off it
// (src/cut/glsl/piece.ts). Both read the grade of the grass from a texture with linear
// filtering (src/world/levels.ts holds the numbers) and draw the edge of grade k where that
// value crosses k - 0.5, as if each grade were a sheet laid on the one below. So nothing here
// knows about outlines or polygons: a cut is the number going to 0 inside the loop.
// What a level looks like is not in here: that is tfLook() of ./look.ts.
import { lookPars } from './look';

export { TURF_LOOKS } from './look';

/**
 * The grass as a texture, and how to find a spot of the ground in it. For any shader (vertex or
 * fragment) that wants to know what grass grows where; src/world/grass.ts fills the texture and
 * has the two uniforms (Grass.uniforms).
 */
export const levelsPars = /* glsl */ `
uniform sampler2D uLevels;  // r = grade / 5 (softened over a few cells), g = fullness; one texel a cell, linear filtering
uniform vec4 uLevelGrid;    // xy = where the grid's corner lies on the ground (m), zw = 1 / its size (1/m)
// Better grass coming in (../grass.ts; all zero = none, and nothing below changes): the grades are
// in uLevels at once, cell by cell; what is seen of them comes in softly behind.
uniform vec4 uLevelFade;    // x = the grade there was (0: nothing comes in), y = where the new grass begins to show (map x, m), z = over how many metres it comes to its full, w = how far that line wanders (m)

// The grade as it is seen while better grass comes in: what there is over the grade there was
// shows little by little, from the right; what was there is as it was.
float grFaded(float level, vec2 xz) {
  if (uLevelFade.x <= 0.0 || level <= uLevelFade.x) return level;
  float behind = xz.x - uLevelFade.y - uLevelFade.w * (0.5 + 0.3 * sin(xz.y * 0.9 + 0.7) + 0.2 * sin(xz.y * 2.3 + 2.1));
  return uLevelFade.x + (level - uLevelFade.x) * smoothstep(0.0, max(uLevelFade.z, 0.01), behind);
}

// Where a spot on the ground (x, z in metres) is in uLevels.
vec2 grLevelUv(vec2 xz) {
  return (xz - uLevelGrid.xy) * uLevelGrid.zw;
}

// The meadow growing out over the soil (../grass.ts; x = 0: none, and nothing below changes): the
// new cells are in uLevels in lots, a few times a second; what is seen of them comes up from
// nothing, each spot in its time, so the edge runs out smoothly.
uniform sampler2D uGrowWhen; // r = when the edge gets to a spot (0: grass that was there; see uGrowIn), laid as uLevels
uniform vec4 uGrowIn;        // x = seconds since it began (0: none), y = seconds a spot takes to come up, z = seconds for r = 1 (less y), w = how much softer the edge is while it runs (edge value; 0: cut clean as ever)

// How much of what grows at a spot is seen: 1, but for a spot the meadow is growing over now.
float grGrownShare(vec2 xz) {
  if (uGrowIn.x <= 0.0) return 1.0;
  float when = texture2D(uGrowWhen, grLevelUv(xz)).r * uGrowIn.z - uGrowIn.y;
  return smoothstep(0.0, uGrowIn.y, uGrowIn.x - when);
}

float grGrown(float level, vec2 xz) {
  return uGrowIn.x <= 0.0 ? level : level * grGrownShare(xz);
}

// A texel of the grass cards' field (src/grass/cards: r = how near grass is) read at xz, as it is
// seen: from what it was when the growing began (uFieldWas, laid as that field) to what it is.
uniform sampler2D uFieldWas;
vec4 grFieldGrown(vec4 fd, vec2 uv, vec2 xz) {
  if (uGrowIn.x > 0.0) fd.r = mix(texture2D(uFieldWas, uv).r, fd.r, grGrownShare(xz));
  return fd;
}

// How much softer than at rest the meadow's edge is drawn at a spot it is growing over (in the
// cards' edge value, added to half the edge's width): none until the edge is about to get there, all
// of uGrowIn.w where it is running, and back to none a little after the spot is all there.
float grGrowSoft(vec2 xz) {
  if (uGrowIn.x <= 0.0 || uGrowIn.w <= 0.0) return 0.0;
  float r = texture2D(uGrowWhen, grLevelUv(xz)).r;
  float came = (uGrowIn.x - r * uGrowIn.z + uGrowIn.y) / uGrowIn.y;
  return uGrowIn.w * smoothstep(-0.25, 0.1, came) * (1.0 - smoothstep(0.6, 1.6, came)) * smoothstep(0.0, 2.0 / 255.0, r);
}

// Paving laid over the ground, tile by tile (../tiles.ts; all zero = none, and nothing below changes).
uniform vec4 uTiles;        // x = how much is laid (0 .. 1), y = a tile's length (m), z = its depth (m), w = how long the front is where tiles are going down (share of the way)
uniform vec4 uTileFrom;     // xy = where the laying starts (m), z = 1 / the furthest it has to go (1/m), w = how far out of turn a tile may go down (share of the way)
// Pads: rectangles paved whole, with straight edges (a block of the map, or the ground under a
// thing). xy = middle (m), zw = half its size along x and z (m). uTilePadHow: x = how far it is
// laid (0 .. 1), yz = the way it is laid: a unit vector (the front sweeps across the rectangle
// that way), or 0, 0 (it grows from its middle out); w = 1: it lays no tiles, it only marks the
// ground under a thing (for the dirt round it). uTilePadsOn = the most any is laid (0 = none,
// and nothing below changes).
#define GR_PADS 12
uniform vec4 uTilePad[GR_PADS];
uniform vec4 uTilePadHow[GR_PADS];
uniform float uTilePadsOn;
uniform float uTilePadsAll;   // 1 = the whole ground is paved (no need to look at each pad)

float grTileHash(vec2 c) {
  vec3 p3 = fract(vec3(c.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// The tile whose place a spot on the ground is in (rows of tiles, every other row half a tile
// along): xy = its middle (m), z = how far it is down (0 = not yet, 1 = laid). The tiles go
// down in order of their distance from uTileFrom, each a little out of turn.
vec3 grTileAt(vec2 xz) {
  float row = floor(xz.y / uTiles.z);
  float shift = 0.5 * mod(row, 2.0);
  float col = floor(xz.x / uTiles.y + shift);
  vec2 mid = vec2((col + 0.5 - shift) * uTiles.y, (row + 0.5) * uTiles.z);
  float turn = length(mid - uTileFrom.xy) * uTileFrom.z * (1.0 - uTileFrom.w) + grTileHash(vec2(col, row)) * uTileFrom.w;
  return vec3(mid, clamp((uTiles.x * (1.0 + uTiles.w) - turn) / uTiles.w, 0.0, 1.0));
}

// How far inside the paved part of the pads a spot is, metres (< 0 outside; -1000 with none).
float grPadIn(vec2 xz) {
  float best = -1000.0;
  if (uTilePadsAll > 0.5) return 1000.0;
  if (uTilePadsOn <= 0.0) return best;
  for (int i = 0; i < GR_PADS; i++) {
    vec4 pad = uTilePad[i];
    vec4 how = uTilePadHow[i];
    // (w = 1: a pad that only marks the ground under a thing, laying no tiles: glsl/grime.ts)
    if (how.x <= 0.0 || pad.z <= 0.0 || pad.w <= 0.0 || how.w > 0.5) continue;
    vec2 d = xz - pad.xy;
    float inside;
    if (dot(how.yz, how.yz) > 0.0) {
      // swept across: the front has got from the far side to laid of the way
      float reach = abs(how.y) * pad.z + abs(how.z) * pad.w;
      float front = -reach + 2.0 * reach * how.x;
      inside = min(min(pad.z - abs(d.x), pad.w - abs(d.y)), front - dot(d, how.yz));
    } else {
      vec2 grownTo = pad.zw * how.x;
      inside = min(grownTo.x - abs(d.x), grownTo.y - abs(d.y));
    }
    best = max(best, inside);
  }
  return best;
}

// Is any paving there at all (the spread or a pad)?
bool grPaved() {
  return uTiles.x > 0.0 || uTilePadsOn > 0.0;
}

// Straw laid over the ground from the right (../yard.ts; all zero = none, and nothing below changes).
uniform vec4 uStraw;        // x = 1: there is some, y = it has got to this x (m), z = 1: it lies everywhere, w = how far its front wanders (m)

// How far behind the straw's front a spot is, metres (< 0 = not reached; -1000 with none).
float grStrawIn(vec2 xz) {
  if (uStraw.x <= 0.0) return -1000.0;
  if (uStraw.z > 0.5) return 1000.0;
  return xz.x - uStraw.y - uStraw.w * (0.6 * sin(xz.y * 1.9 + 0.7) + 0.4 * sin(xz.y * 5.3 + 2.1));
}

// 1 where a spot on the ground is under paving, 0 elsewhere. A tile going down grows from its middle.
float grPavedAt(vec2 xz) {
  if (!grPaved()) return 0.0;
  if (grPadIn(xz) >= 0.0) return 1.0;
  vec3 tile = grTileAt(xz);
  vec2 d = abs(xz - tile.xy) / (0.5 * uTiles.yz);
  float grown = tile.z * tile.z * (3.0 - 2.0 * tile.z);
  return grown > 0.0 && max(d.x, d.y) <= grown ? 1.0 : 0.0;
}

// 1 where a spot on the ground is covered, by paving or by straw: nothing grows there.
float grTiled(vec2 xz) {
  return grStrawIn(xz) >= 0.0 ? 1.0 : grPavedAt(xz);
}

// Grade of the grass at a spot on the ground: 0 = soil, 1 .. 4 (in between along an edge).
// Under paving or straw there is none.
float grLevels(vec2 xz) {
  return grGrown(grFaded(texture2D(uLevels, grLevelUv(xz)).r * 5.0, xz), xz) * (1.0 - grTiled(xz));
}

// How full the grass there is: 0 = grazed to stubble .. 1 = full; 1 on soil (and under paving).
float grFull(vec2 xz) {
  return max(texture2D(uLevels, grLevelUv(xz)).g, grTiled(xz));
}
`;

/** Goes in front of a fragment shader, after grHash42 / grNoise (./ground.ts noiseGlsl). */
export const turfPars = /* glsl */ `
${lookPars}
uniform vec4 uEdgeWobble;      // a sheet's edge wanders: metres, frequency (1/m); then a finer one: metres, frequency
uniform float uEdgeSoft;       // an edge is blended over this many metres either side (0 = cut clean, as paper)
uniform vec4 uEdgeFray;        // ... and frays: two layers of noise on the cover, each strength (0..1 of a layer) and frequency (1/m)
uniform vec4 uEdgeRim;         // the pale core of the paper along a cut edge: width (m), strength; z = width of the dark line at its foot (m), w = strength
uniform vec3 uEdgeRimColor;
uniform vec4 uEdgeWall;        // the side of a sheet that faces the camera: height on the ground (m), strength; zw unused
uniform vec3 uEdgeWallColor;
uniform vec4 uEdgeShadow;      // a sheet's shadow on what lies under it: xy = one layer's reach towards the sun (m), z = softness (layers), w = strength
uniform vec3 uEdgeShadowColor; // what the colour under it is multiplied by
`;

/**
 * The stack of sheets at one pixel, as GLSL statements. `field(p)` is a GLSL expression for the
 * number of layers at ground position p (a texture lookup). Wants: tfP (vec2, where to read the
 * field), tfLookP (vec2, where on the ground the pattern is taken from), tfQ (vec2, tfLookP
 * moved by the seed), tfPx (float, metres per pixel). Sets: vec3 tfCol; float tfTop (the level
 * that shows), float tfFrayAt (the fray noise here, for a caller that cuts its own edge).
 */
export const turfMain = (field: (p: string) => string): string => /* glsl */ `
// The edge wanders a little off the line that was cut, and frays.
vec2 tfWob = (grNoise2(tfQ * uEdgeWobble.y + 5.0) - 0.5) * uEdgeWobble.x
  + (grNoise2(tfQ * uEdgeWobble.w + 71.0) - 0.5) * uEdgeWobble.z;
vec2 tfS = tfP + tfWob;
float tfFrayAt = (grNoise(tfQ * uEdgeFray.y + 13.0) - 0.5) * uEdgeFray.x
  + (grNoise(tfQ * uEdgeFray.w + 57.0) - 0.5) * uEdgeFray.z * (1.0 - smoothstep(0.25, 0.5, tfPx * uEdgeFray.w));
float tfL = ${field('tfS')};
float tfE = tfL + tfFrayAt;
// Layer k is there where tfE > k - 0.5. The one whose edge is nearest decides this pixel:
// tfN, with the sheet under it (tfLow) showing where it is not.
float tfT = max(tfE, 0.0) + 0.5;
float tfN = max(floor(tfT + 0.5), 1.0);
float tfD = tfT - tfN;                                              // layers past the edge (+) or short of it (-)
float tfSlope = max(length(vec2(dFdx(tfE), dFdy(tfE))), 1e-5);      // layers per pixel, fray and all: for a clean one-pixel edge
float tfRise = max(length(vec2(dFdx(tfL), dFdy(tfL))), 1e-5);       // layers per pixel of the sheets alone: none away from an edge
float tfLow = tfN - 1.0;
float tfDist = tfD / tfRise * tfPx;                                 // metres inside the edge (+) or outside (-), roughly; huge away from one
// Cut clean the edge is one pixel wide; painted soft, the two looks run into each other.
float tfCov = clamp(tfD / max(tfSlope, tfRise * 2.0 * uEdgeSoft / tfPx) + 0.5, 0.0, 1.0);
tfCov = mix(tfCov, tfCov * tfCov * (3.0 - 2.0 * tfCov), step(1e-4, uEdgeSoft));
float tfTop = tfCov > 0.5 ? tfN : tfLow;

// What is higher than this spot, a little way towards the sun, throws its shadow here: one
// reach for one layer up, two for two. And the side of a sheet that lies further from the
// camera shows above this spot: paper has a thickness. Neither when everything is painted
// flat (both strengths 0; the same for every pixel, so derivatives stay defined).
float tfShLow = 0.0;
float tfShTop = 0.0;
float tfWall = 0.0;
if (uEdgeShadow.w > 0.0) {
  float tfA = ${field('tfS + uEdgeShadow.xy')} + tfFrayAt;
  float tfB = ${field('tfS + 2.0 * uEdgeShadow.xy')} + tfFrayAt;
  tfShLow = max(smoothstep(-uEdgeShadow.z, uEdgeShadow.z, tfA - tfLow - 0.5), smoothstep(-uEdgeShadow.z, uEdgeShadow.z, tfB - tfLow - 1.5));
  tfShTop = max(smoothstep(-uEdgeShadow.z, uEdgeShadow.z, tfA - tfN - 0.5), smoothstep(-uEdgeShadow.z, uEdgeShadow.z, tfB - tfN - 1.5));
}
if (uEdgeWall.y > 0.0) {
  float tfW = ${field('tfS - vec2(0.0, uEdgeWall.x)')} + tfFrayAt;
  float tfWSlope = max(length(vec2(dFdx(tfW), dFdy(tfW))), 1e-5);
  tfWall = clamp((tfW + 0.5 - tfN) / tfWSlope + 0.5, 0.0, 1.0);
}

// Only the two looks are worked out conditionally (they are the costly part and take no
// derivatives); everything that does is used on every pixel. A derivative that is only needed
// inside a branch may be moved into it by the shader compiler, and is then undefined along the
// line where the branch flips: seen as one-pixel streaks of the wall colour on Metal.
vec3 tfDown = vec3(0.0);
if (tfCov < 1.0) tfDown = tfLook(tfLow, tfLookP, tfQ, tfPx);
vec3 tfUp = vec3(0.0);
if (tfCov > 0.0) tfUp = tfLook(tfN, tfLookP, tfQ, tfPx);

tfDown *= mix(vec3(1.0), uEdgeShadowColor, uEdgeShadow.w * tfShLow);
// a thin dark line where the upper sheet meets the lower
tfDown *= 1.0 - uEdgeRim.w * (1.0 - smoothstep(0.0, uEdgeRim.z, -tfDist));
tfDown = mix(tfDown, uEdgeWallColor, tfWall * uEdgeWall.y);
tfUp *= mix(vec3(1.0), uEdgeShadowColor, uEdgeShadow.w * tfShTop);
// the pale core of the paper shows along the edge
float tfRim = 1.0 - smoothstep(uEdgeRim.x - 0.5 * tfPx, uEdgeRim.x + 0.5 * tfPx, tfDist);
tfUp = mix(tfUp, uEdgeRimColor, tfRim * uEdgeRim.y);
vec3 tfCol = mix(tfDown, tfUp, tfCov);
`;

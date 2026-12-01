// GLSL for the ground. ASCII only in this whole file (tests/glsl-ascii.test.ts).
// The material is a Lambert material whose opaque_fragment is replaced, so three's own lights
// and shadow stay.
// What lies on the paper is pasted in below: where the sheets of grass end is ./turf.ts, what
// soil and grass look like is ./look.ts.
// The shadow is read from two layers that ../shade.ts draws (./shade.ts), not from three's lights.
import { shadeGroundMain, shadeGroundPars } from './shade';
import { grimeOver, grimePars, grimeShade, grimeUnder } from './grime';
import { strawMain, strawPars } from './straw';
import { levelsPars, turfMain, turfPars } from './turf';

/** Goes in front of the vertex shader. */
export const groundVertexPars = /* glsl */ `
varying vec2 vGroundXZ;
`;

/** Goes after begin_vertex: the world position on the ground plane. */
export const groundVertexMain = /* glsl */ `
vGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
`;

/** grHash42, grNoise and grNoise2: every fragment shader that paints on the ground starts with these. */
export const noiseGlsl = /* glsl */ `
// hash without sine, after David Hoskins (MIT, see THIRD-PARTY-NOTICES.md)
vec4 grHash42(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

// Smooth value noise, 0..1.
float grNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  float a = grHash42(i).x;
  float b = grHash42(i + vec2(1.0, 0.0)).x;
  float c = grHash42(i + vec2(0.0, 1.0)).x;
  float d = grHash42(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}

// Two independent noises for the price of one (the same lattice, two channels of the hash), 0..1 each.
vec2 grNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  vec2 a = grHash42(i).xy;
  vec2 b = grHash42(i + vec2(1.0, 0.0)).xy;
  vec2 c = grHash42(i + vec2(0.0, 1.0)).xy;
  vec2 d = grHash42(i + vec2(1.0, 1.0)).xy;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
`;

/** Trees whose feet push the ragged edge out (uFeet). */
export const FEET = 5;

/** Goes in front of the fragment shader. */
export const groundFragmentPars = /* glsl */ `
#define GR_FEET ${FEET}
varying vec2 vGroundXZ;

uniform vec2 uMapHalf;      // half size of the map, metres
uniform float uCorner;      // corner radius, metres
uniform vec2 uSeedShift;    // moves every noise lookup, so each seed has its own edge (metres, kept small)
uniform vec3 uFrontFreq;    // ragged front: three noise layers, cycles per metre
uniform vec3 uFrontAmp;     // and their swing, metres
uniform vec4 uBand;         // speckle band: metres inside the front, metres outside it; wash: metres inside the front, strength
uniform vec4 uGrain;        // speck cell (m), smallest cell (pixels), z squeeze (specks look round from the camera), wash jitter
uniform vec4 uSpeck;        // one speck per cell: radius (share of a cell), size jitter (0..1), position jitter (share of a cell), soft edge (pixels)
uniform vec2 uClump;        // specks come in clumps: clump frequency (1/m), share of the clump noise
uniform vec3 uPaper;        // the paper colour the edge is washed towards
uniform vec2 uRim;          // darker band inside the front: width (m), strength
uniform float uPoreShade;   // how much a shadow on the ragged edge also shades the paper between its specks (at the inner end)
uniform vec4 uFeet[GR_FEET]; // the trees' feet near the edge: x, z, radius (m), how far (m) the edge is pushed out there; a negative radius: no tree, the ground goes on in a round of that radius there
uniform vec4 uShadowColor;  // rgb = what the ground colour is multiplied by in shadow, a = strength
uniform vec4 uSoilShade;    // on bare soil a shadow is this colour (rgb) laid over it this thickly (a), times the strength above
uniform float uPaintGrass;  // 1 = paint the grass; 0 = soil everywhere (the grass is drawn over the ground by src/grass)
uniform vec4 uGrazedGround; // where grass is grazed short the ground under it goes towards rgb, this much (a) at stubble
// Drawn over the grass by the cutting tool (src/cut):
uniform sampler2D uLoopMask;    // r = inside the loop being drawn
uniform vec4 uLoopGrid;         // as uLevelGrid, for uLoopMask
uniform vec4 uLoopTint;         // rgb = the grass inside the loop is washed towards this, a = how much
uniform sampler2D uHeldSoft;    // r = the piece in hand, blurred: its shadow on the ground
uniform mat3 uHeldAt;           // ground (x, z, 1) -> uv in uHeldSoft, where the shadow falls now
uniform float uHeldShade;       // strength of that shadow
uniform sampler2D uFlashMask;   // r = the piece that was just laid down
uniform vec4 uFlashGrid;        // as uLevelGrid, for uFlashMask
uniform vec4 uFlash;            // rgb = it lights up towards this, a = how much (fades out after a paste)
// Paving (uTiles, ./turf.ts): paper tiles, cut by hand.
uniform vec3 uTileColor;
uniform vec4 uTileJoint;        // between the tiles the soil goes towards rgb, this much (a)
uniform vec4 uTileCut;          // each tile is turned up to x radians, is y metres short all round, and its edge wanders (z = 1 / the size of that, 1/m; w = metres)
uniform vec4 uTileTone;         // x = tone from tile to tile (share), y = dry brush on a tile (share), z = the pale line along its far edge, w = its shadow on the joint
uniform vec3 uTileEdge;         // x = width of the pale line (m), yz = where the shadow falls (m)
${noiseGlsl}${levelsPars}${grimePars}
// Signed distance to a rounded rectangle, negative inside.
float grRoundBox(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// The dry-brush specks of the ragged edge, on a grid of cells "p" is given in (world xz, z
// squeezed; one unit = one cell). Each cell holds one round speck, moved about and sized at
// random; whether it is there, and how big, comes from how far its score (its own hash mixed
// with the clump noise) is below "keep": uSpeck.x cells across at 0.25 below, growing with the
// gap up to as far as the cells next door (so a 3 x 3 look-up sees every speck that can reach
// the pixel). Well inside, the specks run together and only a few paper pores are left; further
// out they stand alone and get small; the last ones are faint. Right at keep = 1 they swell a
// little more, so the patch closes up with no seam where the band begins. Returns how much of
// the pixel is covered (0..1, an edge about uSpeck.w pixels wide) and a random number of the
// speck that covers it most. cpp = cells per pixel; salt picks another set of specks.
vec2 grSpecks(vec2 p, float cpp, float keep, float clump, float share, float salt) {
  vec2 c = floor(p);
  float reach = 1.5 - 0.5 * uSpeck.z;
  float swell = 0.7 * smoothstep(0.9, 1.0, keep);
  float soft = max(cpp * uSpeck.w, 1e-4);
  float cover = 0.0;
  float pick = 0.5;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = c + vec2(float(i), float(j));
      vec4 h = grHash42(cell + salt);
      float margin = keep - mix(h.x, clump, share);
      if (margin <= 0.0) continue;
      vec2 centre = cell + 0.5 + (h.yz - 0.5) * uSpeck.z;
      float r = min(uSpeck.x * (1.0 + uSpeck.y * (2.0 * h.w - 1.0)) * margin * 4.0, reach) + swell;
      float cov = clamp((r - length(p - centre)) / soft + 0.5, 0.0, 1.0);
      if (cov > cover) { cover = cov; pick = fract(dot(h, vec4(3.71, 5.13, 7.97, 11.3))); }
    }
  }
  return vec2(cover, pick);
}

// How deep a spot is inside the paper tile laid at "tile" (grTileAt), metres: positive inside,
// negative in the joint round it. The tile is cut a little askew and not quite to size, and the
// scissors wander.
float grTileInside(vec2 p, vec2 q, vec3 tile) {
  vec4 h = grHash42(tile.xy * 7.31 + 3.0);
  float turn = (h.x - 0.5) * 2.0 * uTileCut.x;
  vec2 d = p - tile.xy;
  d = vec2(d.x + d.y * turn, d.y - d.x * turn);
  float grown = tile.z * tile.z * (3.0 - 2.0 * tile.z);
  vec2 halfSize = 0.5 * uTiles.yz * grown - uTileCut.y * (0.5 + h.yz);
  float wander = (grNoise(q * uTileCut.z) - 0.5) * 2.0 * uTileCut.w;
  return min(halfSize.x - abs(d.x), halfSize.y - abs(d.y)) + wander * grown;
}

// How deep a spot is inside paving, metres (positive inside), and the tile it is in: a tile of
// the spread as it grows (grTileAt), or a whole tile cut off straight at a pad's edge (grPadIn).
float grPavedIn(vec2 p, vec2 q, out vec3 tile, out float fromPad) {
  fromPad = 0.0;
  tile = grTileAt(p);
  float spread = tile.z > 0.0 ? grTileInside(p, q, tile) : -1000.0;
  float pad = grPadIn(p);
  if (pad > -2.0) {
    vec3 whole = vec3(tile.xy, 1.0);
    float cut = min(grTileInside(p, q, whole), pad);
    if (cut > spread) {
      tile = whole;
      fromPad = 1.0;
      return cut;
    }
  }
  return spread;
}
${turfPars}${strawPars}${shadeGroundPars}`;

/**
 * Replaces #include <opaque_fragment>. Nothing of three's lighting is read: the ground's colours
 * are its own. `surface` sets tfCol and tfTop (what lies on the paper, and the grade that shows)
 * and tfShort (how short the grass is grazed, 0 = full .. 1 = stubble); by default the painted
 * sheets of ./turf.ts.
 */
export const groundFragmentMainWith = (surface: string): string => /* glsl */ `
vec2 grP = vGroundXZ;
vec2 grQ = grP + uSeedShift;
float grPx = max(length(dFdx(grP)), length(dFdy(grP)));   // metres per pixel

// --- the ragged edge: rounded rectangle, pushed in and out by three layers of noise
float grEdge = grRoundBox(grP, uMapHalf, min(uCorner, min(uMapHalf.x, uMapHalf.y)));
grEdge += (grNoise(grQ * uFrontFreq.x) - 0.5) * uFrontAmp.x
  + (grNoise(grQ * uFrontFreq.y + 31.7) - 0.5) * uFrontAmp.y
  + (grNoise(grQ * uFrontFreq.z + 71.3) - 0.5) * uFrontAmp.z;
// ... and pushed out round the foot of a tree standing near it, so the soil it stands on is
// whole there, and its shadow falls on soil, not on the specks and the paper between them.
for (int i = 0; i < GR_FEET; i++) {
  float grFootR = uFeet[i].z;
  if (grFootR <= 0.0) continue;
  grEdge -= uFeet[i].w * (1.0 - smoothstep(0.35 * grFootR, grFootR, length(grP - uFeet[i].xy)));
}
// Under something else told to stand outside the map (its radius comes negative) the ground
// goes on in a round of that radius, its front ragged as the map's own: the soil as it is
// outside the grass, and outside the frame of boards where straw is laid (./straw.ts).
float grFront = 0.0;
bool grFrontHave = false;
for (int i = 0; i < GR_FEET; i++) {
  if (uFeet[i].z >= 0.0) continue;
  if (!grFrontHave) {
    // (noise of the same sizes as the map's front has, from another stretch of it; worked out
    // only where there is such a round)
    grFront = (grNoise(grQ * uFrontFreq.x + 13.1) - 0.5) * uFrontAmp.x
      + (grNoise(grQ * uFrontFreq.y + 47.9) - 0.5) * uFrontAmp.y
      + (grNoise(grQ * uFrontFreq.z + 89.5) - 0.5) * uFrontAmp.z;
    grFrontHave = true;
  }
  float grRound = length(grP - uFeet[i].xy) + uFeet[i].z;
  grEdge = min(grEdge, grRound + grFront);
}
// ... which breaks up like a dry brush: the further out, the less is kept. What is kept is
// decided by two sizes of noise on the ground (world xz): soft clumps of mixed sizes say
// whether a patch is there at all, single specks fray the rim of each patch and leave a few
// strays far out. The specks are soft round dots that sit still on the ground (grSpecks); the
// pixel takes the paper colour where they do not cover it. Where a cell would be smaller than
// uGrain.y pixels, cells of twice the size are faded in instead (and so on), so the specks never
// turn into sub-pixel shimmer and there is no line in the picture where their size jumps.
float grKeep = 1.0 - clamp((grEdge + uBand.x) / (uBand.x + uBand.y), 0.0, 1.0);
vec2 grFlat = vec2(grQ.x, grQ.y * uGrain.z);
vec2 grSpeck = grFlat / uGrain.x;
float grSpecksPerPixel = max(length(dFdx(grSpeck)), length(dFdy(grSpeck)));
float grCover = 1.0;
float grPick = 0.5;
if (grKeep < 1.0) {
  float grLod = max(0.0, log2(grSpecksPerPixel * uGrain.y));
  float grLod0 = floor(grLod);
  float grClump = 0.65 * grNoise(grFlat * uClump.x + 53.0) + 0.35 * grNoise(grFlat * uClump.x * 2.7 + 97.0);
  grClump = smoothstep(0.25, 0.75, grClump);
  // (clumps smaller than about two pixels would only be noise: leave them out)
  float grClumpShare = uClump.y * (1.0 - smoothstep(0.35, 0.7, uClump.x * grSpecksPerPixel * uGrain.x));
  float grLodS = exp2(grLod0);
  vec2 grSp = grSpecks(grSpeck / grLodS, grSpecksPerPixel / grLodS, grKeep, grClump, grClumpShare, 0.0);
  float grLodT = grLod - grLod0;
  if (grLodT > 0.0) {
    vec2 grSp2 = grSpecks(grSpeck / (2.0 * grLodS), grSpecksPerPixel / (2.0 * grLodS), grKeep, grClump, grClumpShare, 19.0);
    grSp = mix(grSp, grSp2, grLodT);
  }
  grCover = grSp.x;
  grPick = grSp.y;
  if (grCover <= 0.0) discard;
}
// The colour runs out towards the edge: washed towards the paper before it breaks up, and each
// speck a little lighter or darker than the next, more so the further out it lies.
float grWash = uBand.w * smoothstep(-uBand.z, uBand.y, grEdge) + uGrain.w * (grPick - 0.5) * (1.0 - grKeep);

// --- what lies on the paper: soil, and the sheets of grass on it
${surface}
// --- straw and boards, laid over the grass (./straw.ts); the paving lies over them in its turn
${strawMain}
// --- paving: where a tile's place is taken the grass is gone (grLevels), the soil in the joints
// is darkened, and the tile lies on it with a pale far edge and a thin shadow at its near one
if (grPaved()) {
  vec3 grTile;
  float grFromPad;
  float grTileIn = grPavedIn(grP, grQ, grTile, grFromPad);
  if (grTile.z > 0.0) {
    float grTileCov = clamp(grTileIn / grPx + 0.5, 0.0, 1.0);
    vec3 grTileUp;
    float grUpFromPad;
    float grTileUpIn = grPavedIn(grP - uTileEdge.yz, grQ - uTileEdge.yz, grTileUp, grUpFromPad);
    float grTileShade = clamp(grTileUpIn / grPx + 0.5, 0.0, 1.0) * step(1e-4, grTileUp.z);
    // (a tile's whole place is soil from here on, for the joint's colour and for the shade it takes)
    vec3 grJoint = tfCol;
    if (grPavedAt(grP) > 0.5) {
      if (grTileCov < 1.0) grJoint = mix(tfLook(0.0, grP, grQ, grPx), uTileJoint.rgb, uTileJoint.a);
      tfTop = 0.0;
      tfShort = 0.0;
      swLies = 0.0;
    }
    grJoint *= 1.0 - uTileTone.w * grTileShade;
    vec4 grTileH = grHash42(grTile.xy * 3.17 + 11.0);
    vec3 grTileCol = uTileColor * (1.0 + uTileTone.x * (grTileH.x - 0.5) * 2.0);
    // (dry brush along the tile, a little off its length)
    vec2 grTileB = vec2(grQ.x + grQ.y * (grTileH.y - 0.5), grQ.y - grQ.x * (grTileH.y - 0.5));
    grTileCol *= 1.0 + uTileTone.y * (grNoise(grTileB * vec2(2.2, 13.0)) + grNoise(grTileB * vec2(5.0, 31.0)) - 1.0);
    // (the pale core of the paper along the edge away from the camera and to the left)
    vec2 grTileFarP = grP + vec2(uTileEdge.x, uTileEdge.x) * vec2(-0.6, -1.0);
    float grTileFarIn = grTileInside(grTileFarP, grQ, grTile);
    // (cut off at a pad's edge, the pale line runs along that edge too)
    if (grFromPad > 0.5) grTileFarIn = min(grTileFarIn, grPadIn(grTileFarP));
    float grTileFar = clamp(grTileFarIn / grPx + 0.5, 0.0, 1.0);
    grTileCol = mix(grTileCol, grTileCol * 0.25 + vec3(0.75), uTileTone.z * (1.0 - grTileFar));
    // (old paving: the kerb it ends at, then the dirt over tile and joint, ./grime.ts)
    ${grimeUnder('tfLook(0.0, grP, grQ, grPx)')}
    tfCol = mix(grJoint, grTileCol, grTileCov);
    swLies *= 1.0 - grTileCov;
    ${grimeOver}
  }
}
vec3 grCol = tfCol;
// Under grass grazed short its pale base shows (fullness is 1 on soil, so soil is left alone).
grCol = mix(grCol, uGrazedGround.rgb, uGrazedGround.a * (1.0 - grFull(grP)));
// The loop being drawn: the grass it would take is lit up (soil is not taken, so it stays as it is).
float grLoop = texture2D(uLoopMask, (grP - uLoopGrid.xy) * uLoopGrid.zw).r * step(0.5, tfTop);
grCol = mix(grCol, uLoopTint.rgb, grLoop * uLoopTint.a);
// A piece that has just been laid down lights up for a moment.
float grFlash = smoothstep(0.35, 0.65, texture2D(uFlashMask, (grP - uFlashGrid.xy) * uFlashGrid.zw).r);
grCol = mix(grCol, uFlash.rgb, grFlash * uFlash.a);

// --- the wash is deepest just inside its edge
float grRim = 1.0 - smoothstep(0.0, uRim.x, -grEdge);
grCol = pow(grCol, vec3(1.0 + uRim.y * grRim));

// --- shadow: how much of the sun gets here (1 = in the sun, 0 = in shadow), from the painted
// shadow layers. The ground in the sun is exactly the palette colour; in shadow it is tinted,
// not blackened.
${shadeGroundMain}${grimeShade}// ... and the shadow of the piece of grass in hand
grSun *= 1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(grP, 1.0)).xy).r;
// (the sun look: a soft streak from each tree's foot along the way shadows fall, so the trunk
// joins the tree to its crown's shadow, which a low sun throws a few metres off)
float grTrunk = 1.0;
if (uSunLook > 0.0 && uSunTrunkShade > 0.0) {
  for (int i = 0; i < GR_FEET; i++) {
    float grSize = uFeet[i].z;
    if (grSize <= 0.0) continue;
    vec2 grD = grP - uFeet[i].xy;
    float grLen = uSunTrunk.z * grSize;
    float grAlong = clamp(dot(grD, uSunTrunk.xy) / max(grLen, 1e-3), 0.0, 1.0);
    float grW = max(uSunTrunk.w * grSize, 1e-3);
    float grAway = length(grD - uSunTrunk.xy * grAlong * grLen);
    grTrunk *= 1.0 - uSunTrunkShade * (1.0 - smoothstep(0.35 * grW, grW, grAway));
  }
  grSun *= grTrunk;
}
// On bare soil it is a glaze of a pale mauve brown: darker grey there reads as dirt.
vec3 grShaded = tfTop < 0.5 ? mix(grCol, uSoilShade.rgb, uSoilShade.a * uShadowColor.a) : grCol * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a);
// (the sun look, glsl/shade.ts sunLook: one colour in the sun, another in the shade)
if (uSunLook > 0.0) {
  // (a thing's shadow takes less of the added shade colour than a cloud's)
  float grThingSun = (1.0 - grShade.r) * (1.0 - uShade.z * grShade.g) * grTrunk
    * (1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(grP, 1.0)).xy).r);
  float grCloud = sunCloudShare((1.0 - uShadeHigh * grShade.b) * (1.0 - grShadeAll.a), grThingSun);
  // (the light of a paste, or of its pour, lifts the shade it falls in, so it shows in a cloud shadow too)
  float grLitSun = mix(grSun, 1.0, min(1.0, grFlash * uFlash.a * uSunFlash));
  grShaded = mix(mix(grShaded, grCol, grSun), sunLookGrazed(grCol, grLitSun, step(0.5, tfTop), grCloud, tfShort), uSunLook);
  // (straw and boards have a shade of their own, warmer than bare soil's: ./straw.ts)
  if (swLies > 0.0) grShaded = mix(grShaded, mix(grCol * uStrawShade + uStrawShadeAdd, grCol * uSunSoilLit, grLitSun), swLies * uSunLook);
}
grCol = uSunLook > 0.0 ? grShaded : mix(grShaded, grCol, grSun);

// --- the edge runs out into the paper. In a shadow the paper there is shaded as well, less and
// less towards the outer end of the specks (beyond them the paper takes no shadow), so the
// paper between shaded specks does not show up as white salt on dark soil.
vec3 grPaperShade = uSunLook > 0.0 ? mix(uPaper * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a), uPaper * uSunPaper, uSunLook) : uPaper * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a);
float grPaperLight = max(grSun, 1.0 - grKeep * uPoreShade);
// (the sun look: the paper round the map takes the shadows of trees and things too, uSunPaperShadow
// strong, so a tree on the paper and its shadow on the ground join up; cloud shadows stay off it)
if (uSunLook > 0.0) grPaperLight = min(grPaperLight, mix(1.0, (1.0 - grShade.r) * (1.0 - uShade.z * grShade.g) * grTrunk, uSunPaperShadow));
vec3 grPaperHere = mix(grPaperShade, uPaper, grPaperLight);
grCol = mix(grCol, grPaperHere, clamp(grWash, 0.0, 1.0));
// ... and between the specks the paper shows (the material stays opaque: the paper colour is
// what lies behind the ground)
if (grCover < 1.0) grCol = mix(grPaperHere, grCol, grCover);

gl_FragColor = vec4(grCol, 1.0);
`;

/** The painted sheets of ./turf.ts: the ground's surface unless something else is given. */
export const sheetSurface = /* glsl */ `
float tfShort = 1.0 - grFull(grP);
vec2 tfP = grP;
vec2 tfLookP = grP;
vec2 tfQ = grQ;
float tfPx = grPx;
${turfMain((p) => `grLevels(${p}) * uPaintGrass`)}`;

export const groundFragmentMain = groundFragmentMainWith(sheetSurface);

// GLSL for grass grown out of layers: the same patch of ground drawn again a little higher for
// every layer (one instanced draw), and in each layer only the pixels that lie inside a blade
// kept. ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// The blades stand on a jittered grid, turned off the screen axes so no rows show. Each one is a
// fat round-topped stalk: its cross-section shrinks from `radius` at the root to nothing at its
// height. How tall and how thick the grass grows comes from a texture of the level grid and a
// softened copy of it (./shape.ts): the blades get shorter and fewer towards the edge of a patch,
// taller where a level runs into the next. Shading is the three-colour toon ramp of the sheep and
// trees, with a normal made up from where in the blade the pixel lies, so each tuft has a sunny
// side and a shaded side.
//
// Two shaders use this: the grass on the ground and the grass on the piece in hand. They differ
// in where a vertex goes, where the shadow comes from and what is drawn over the grass; those
// parts are passed in (shellFragment).
import { noiseGlsl } from '../../world/glsl/ground';

/** Uniforms and functions shared by both kinds of shell, and by the flowers. */
export const shellPars = /* glsl */ `
uniform sampler2D uShNoise;   // tiling smooth noise: r = mounds, g = the clumps an edge breaks into, ba = slope of r (0.5 = flat)
uniform float uShNoiseCells;  // lattice cells across uShNoise
uniform sampler2D uShField;   // r = layers of grass, g = the same softened, b = softened much wider; all / 5 (8 bits each)
uniform vec4 uShFieldGrid;    // xy = corner of uShField on the ground (m), zw = 1 / its size (1/m)
uniform vec2 uShShift;        // the blades are laid out as if they stood this far away (the piece in hand)
uniform vec4 uShH;            // tallest blades at levels 1 .. 4 (m)
uniform vec4 uShD;            // share of cells with a blade, levels 1 .. 4
uniform vec4 uShEdge;         // at the edge: height share, density share; softened level where the edge begins (no grass below it), ends
uniform vec4 uShCell;         // strand cell (m, a few pixels), radius at the root (share of a cell), jitter (share of a cell), how fast it narrows (1 = a cone)
uniform vec4 uShShape;        // y = how much the slope of the mounds tilts the normal; xzw unused
uniform vec4 uShVar;          // height jitter of a strand (share), mound strength (share), 1 / mound size (1/m); w unused
uniform vec4 uShLean;         // xy = lean of the whole field per metre up at height w, z unused, w = that height (m)
uniform vec4 uShWind;         // xy = sway (as uShLean.xy), z = phase (radians), w = 1 / wave length (1/m)
uniform vec2 uShTurn;         // cos and sin of the angle the grid is turned by
uniform vec4 uShBase;         // x = the ground under the strands is covered where shPatch is over this; yzw unused
uniform vec4 uShPatch;        // the edge breaks up: 1 / clump size (1/m), softness of a clump's edge, how much the wide softened level counts; w = how far the grass there turns to soil colour
uniform vec3 uShSoil;         // the soil colour the grass runs into at an edge
uniform float uShStep;        // how soft the step between two grass levels is (0 = as cut, 1 = as the softened level)
uniform float uShSlice;       // a layer reaches this far towards the camera per metre to the layer under it
uniform vec3 uShColor[4];     // middle tone of levels 1 .. 4
uniform vec3 uShSunTint;      // the sunny tone is the middle one mixed towards this ...
uniform vec3 uShShadeTint;    // ... the shaded one is the middle one times this
uniform vec4 uShTone;         // sunny mix, unused, how far under the tips it is darkest (m), colour jitter
uniform vec3 uShRootTint;     // deep in the pile (and on the ground between the strands) the colour is times this
uniform vec4 uShTip;          // rgb = colour the tips run to, a = how much
uniform vec4 uShRamp;         // toon: dark|mid border, mid|light border, softness, light left in a cast shadow
uniform vec2 uShWrap;         // toon: half-lambert scale and offset
uniform vec3 uShSun;          // unit vector to the sun
uniform vec3 uShBaseTone;     // under the blades: the middle tone of the level times this
uniform vec4 uShSelf;         // shadow of taller grass on lower: strength, two steps towards the sun (m), softness (m)

${noiseGlsl}
// The level grid and its two softened copies at a spot (in layers).
vec3 shField(vec2 xz) {
  return texture2D(uShField, (xz - uShFieldGrid.xy) * uShFieldGrid.zw).rgb * 5.0;
}

// How much of the pile stands at p, 0..1: all of it well inside a patch; towards an edge it
// breaks up into clumps with soil between them, the last few standing alone on the soil. The
// band is wider where the grass is open on one side for a long way (the outer edge of a meadow:
// the wide softened level is low there too) than round a hole. f = shField there.
// How near an edge a spot lies: 0 well inside, 1 right at it (wider at the outer edge).
float shEdgeness(vec3 f) {
  return 1.0 - smoothstep(uShEdge.z, uShEdge.w, mix(f.y, f.z, uShPatch.z));
}

float shPatch(vec2 p, vec3 f) {
  float e = shEdgeness(f);
  float n = texture2D(uShNoise, p * uShPatch.x / uShNoiseCells + 0.37).g;
  return smoothstep(e - uShPatch.y, e + uShPatch.y, n);
}

// One of four numbers by level, run into each other.
float shPerLevel(vec4 v, float g) {
  g = clamp(g, 1.0, 4.0);
  return g < 2.0 ? mix(v.x, v.y, g - 1.0) : g < 3.0 ? mix(v.y, v.z, g - 2.0) : mix(v.z, v.w, g - 3.0);
}
vec3 shLevelColor(float g) {
  g = clamp(g, 1.0, 4.0);
  return g < 2.0 ? mix(uShColor[0], uShColor[1], g - 1.0) : g < 3.0 ? mix(uShColor[1], uShColor[2], g - 2.0) : mix(uShColor[2], uShColor[3], g - 3.0);
}
float shEdgeFactor(float g, float share) {
  return mix(share, 1.0, smoothstep(uShEdge.z, uShEdge.w, g));
}
float shHeight(float g) {
  return g <= 0.0 ? 0.0 : shPerLevel(uShH, g) * shEdgeFactor(g, uShEdge.x);
}
// The level the height is taken from: towards the edge of the grass the softened level (so it
// runs down into the soil), but where one level lies on another mostly the sharp one, so a
// stacked patch stands up as a step with a short soft slope (uShStep = how soft) rather than a
// low hill. f = shField there.
float shHeightLevel(vec3 f) {
  return f.y < 1.0 ? f.y : max(1.0, mix(f.x, f.y, uShStep));
}
float shDensity(float g) {
  return g <= 0.0 ? 0.0 : shPerLevel(uShD, g) * shEdgeFactor(g, uShEdge.y);
}
// How far the field leans at height y (m, on the ground): all blades together, so the search
// for blades can follow it.
vec2 shBend(vec2 p, float y) {
  vec2 sway = uShLean.xy + uShWind.xy * sin(uShWind.z + dot(p, vec2(0.8, 0.6)) * uShWind.w);
  return sway * (y * y / uShLean.w);
}
// Turn a point into the blade grid and back.
vec2 shToGrid(vec2 p) {
  return vec2(dot(p, uShTurn), dot(p, vec2(-uShTurn.y, uShTurn.x))) / uShCell.x;
}
vec2 shFromGrid(vec2 g) {
  g *= uShCell.x;
  return vec2(g.x * uShTurn.x - g.y * uShTurn.y, g.x * uShTurn.y + g.y * uShTurn.x);
}
`;

/**
 * The search for the blade a pixel lies in, the base under the blades and the shading. Wants
 * shellPars in front.
 */
export const shellBlades = /* glsl */ `
// The grass is a dense pile of fine strands, one to a cell of a jittered grid a few pixels
// across, each a thin cone that narrows to its tip; the pile as a whole swells into soft
// mounds (clump noise), and those mounds are what the light picks out. A pixel at p (where the
// grass is laid out), height y (m), looks at the four strands nearest it after following the
// lean of the whole field. gap = metres to the layer under this one: a layer reaches that far
// towards the camera, so the slices of a strand meet on screen. Sets hit: x = how far out from
// the middle of the strand (0..1), y = how far under its tip (m), z = the strand's random
// number, w = the mound height there (0..1); nrm = the surface normal of the mound (not
// normalised); level = the softened level here.
vec4 shNoise(vec2 p) {
  return texture2D(uShNoise, p * uShVar.z / uShNoiseCells);
}

bool shBlade(vec2 p, float y, float gap, out vec4 hit, out vec3 nrm, out float level) {
  hit = vec4(0.0);
  nrm = vec3(0.0, 1.0, 0.0);
  vec3 f = shField(p - uShShift);
  level = f.y;
  // the pile reaches a little past the line that was cut (where the softened level has not
  // run out yet), broken up into clumps there
  if (f.y < uShEdge.z) return false;
  float stand = shPatch(p, f);
  if (stand <= 0.0) return false;
  float g = max(f.y, 1e-3);
  vec2 ps = p - shBend(p, y);
  vec4 noise = shNoise(ps);
  float mound = noise.r;
  float tall = shHeight(shHeightLevel(f)) * (1.0 + uShVar.y * (2.0 * mound - 1.0)) * mix(0.5, 1.0, stand);
  if (y > tall) return false;
  float density = shDensity(g) * smoothstep(0.0, 0.6, stand);
  vec2 gp = shToGrid(ps);
  vec2 c0 = floor(gp - 0.5);
  float best = 1.0;
  bool found = false;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 c = c0 + vec2(float(i), float(j));
      vec4 h = grHash42(c + 0.31);
      // only so many of the cells
      if (h.w >= density) continue;
      float own = tall * (1.0 - uShVar.x * fract(h.w * 7.31 + h.x));
      if (y > own) continue;
      float t = y / own;
      vec2 d = shFromGrid(gp - (c + 0.5 + (h.xy - 0.5) * uShCell.z));   // metres, on the ground
      if (d.y > 0.0) d.y = max(d.y - gap * uShSlice, 0.0);
      float r = uShCell.x * uShCell.y * (0.8 + 0.4 * fract(h.x * 5.3 + h.w)) * pow(max(1.0 - t, 0.0), uShCell.w);
      float q = length(d) / max(r, 1e-6);
      if (q < best) {
        best = q;
        found = true;
        hit = vec4(q, max(own - y, 0.0), fract(h.z * 13.7 + h.y), mound);
      }
    }
  }
  if (found) {
    // the slope of the mounds (b, a of the noise texture: per mound size, around 0.5): they
    // lean their sunny side to the sun
    vec2 slope = noise.ba - 0.5;
    nrm = vec3(-slope.x * uShShape.y, 1.0, -slope.y * uShShape.y);
  }
  return found;
}

// Taller grass a little way towards the sun throws its shadow on this spot: the sun ray from
// (p, y) is followed for two short steps and checked against the grass height there.
// 1 = open to the sun.
float shSelfShade(vec2 p, float y) {
  if (uShSelf.x <= 0.0) return 1.0;
  vec2 toward = normalize(uShSun.xz + vec2(1e-5));
  float rise = uShSun.y / max(length(uShSun.xz), 1e-3);
  float shade = 0.0;
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? uShSelf.y : uShSelf.z;
    float there = shHeight(shHeightLevel(shField(p - uShShift + toward * s)));
    shade = max(shade, smoothstep(0.0, uShSelf.w, there - (y + s * rise)));
  }
  return 1.0 - uShSelf.x * shade;
}

// The ground under the strands is covered where the pile stands thick; towards an edge only
// under its clumps, so the soil shows between them.
bool shBase(vec2 p, out float level) {
  vec3 f = shField(p - uShShift);
  level = f.y;
  if (f.y < uShEdge.z) return false;
  return shPatch(p, f) > uShBase.x;
}

// The three toon tones of a level, sunny to shaded, with a little colour of its own per blade.
vec3 shToon(float g, float jitter, float ndl, float sun) {
  vec3 mid = shLevelColor(g) * (1.0 + uShTone.w * jitter);
  vec3 light = mix(mid, uShSunTint, uShTone.x);
  vec3 dark = mid * uShShadeTint;
  float rt = clamp(ndl * uShWrap.x + uShWrap.y, 0.0, 1.0) * mix(uShRamp.w, 1.0, sun);
  float a = smoothstep(uShRamp.x - uShRamp.z, uShRamp.x + uShRamp.z, rt);
  float b = smoothstep(uShRamp.y - uShRamp.z, uShRamp.y + uShRamp.z, rt);
  return mix(mix(dark, mid, a), light, b);
}

// A pixel of a blade: the toon ramp by its normal, dark at the root, lighter at the tip.
vec3 shShadeBlade(vec4 hit, vec3 nrm, float g, float sun) {
  float depth = hit.y;
  vec3 col = shToon(g, 0.35 * (hit.z - 0.5) + (hit.w - 0.5), dot(normalize(nrm), uShSun), sun);
  col *= mix(1.0 - uShTip.a, 1.0, smoothstep(0.15, 0.75, hit.w));   // the hollows between the mounds are deeper
  col = mix(col, uShTip.rgb, uShTip.a * (1.0 - smoothstep(0.0, 0.25 * uShTone.z, depth)) * hit.w);
  // deep in the pile is dark: what shows of it between the strands, and the side of a taller
  // patch where it stands up out of a lower one
  return col * mix(vec3(1.0), uShRootTint, smoothstep(0.0, uShTone.z, depth));
}

vec3 shShadeBase(float g, float sun) {
  return shToon(g, 0.0, uShSun.y, sun) * uShBaseTone * uShRootTint;
}
`;

/**
 * The fragment shader. `pars`: what the kind of shell adds in front (its uniforms, and
 * `float shSunAt(vec2 world, float y)`, 1 = in the sun). `finish`: statements run on `col`
 * (vec3) with `p` and `y` known, last of all; they may discard.
 */
export const shellFragment = (pars: string, finish: string): string => /* glsl */ `
varying vec2 vShAt;    // where the pixel is on the ground (m), as the blades are laid out
varying vec2 vShWorld; // where it is now (m): for the shadow
varying float vShY;    // height of this layer (m)
varying float vShGap;  // metres to the layer under it
${shellPars}${pars}${shellBlades}
void main() {
  vec2 p = vShAt;
  float y = vShY;
  vec4 hit;
  vec3 nrm;
  float g;
  vec3 col;
  if (shBlade(p, y, vShGap, hit, nrm, g)) {
    col = shShadeBlade(hit, nrm, g, shSunAt(vShWorld, y) * shSelfShade(p, y));
  } else {
    if (y > 0.0) discard;
    if (!shBase(p, g)) discard;
    col = shShadeBase(max(g, 1.0), shSunAt(vShWorld, 0.0));
  }
  // towards an edge the grass takes on the colour of the soil it runs into, low down most
  float soilward = shEdgeness(shField(p - uShShift));
  col = mix(col, uShSoil, uShPatch.w * soilward * soilward * (1.0 - 0.5 * clamp(y / max(uShH.x, 1e-3), 0.0, 1.0)));
  ${finish}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The grass on the ground: a grid of tiles, each drawn once per layer; a tile goes flat (and so
 * costs nothing) in the layers above the tallest grass in it (uShTiles, ./shape.ts tileHeights).
 */
export const groundShellVertex = /* glsl */ `
attribute vec2 aTile;      // where this tile is in uShTiles
attribute float aLayer;    // per instance: height of the layer (m)
attribute float aGap;      // per instance: metres to the layer under it
uniform sampler2D uShTiles;
uniform float uShLift;     // the first layer floats this far over the ground (m)
varying vec2 vShAt;
varying vec2 vShWorld;
varying float vShY;
varying float vShGap;

void main() {
  float need = texture2D(uShTiles, aTile).r;
  vShAt = position.xz;
  vShWorld = position.xz;
  vShY = aLayer;
  vShGap = aGap;
  if (aLayer > need) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(position.x, aLayer + uShLift, position.z, 1.0);
}
`;

/** The shadow on the ground, and the cutting tool's marks, over the grass. */
export const groundShellPars = /* glsl */ `
uniform sampler2D uShadeMap;   // as ../../world/glsl/shade.ts
uniform vec3 uShade;
uniform float uShadeHigh;
uniform sampler2D uHeldSoft;   // as ../../world/glsl/ground.ts
uniform mat3 uHeldAt;
uniform float uHeldShade;
uniform sampler2D uLoopMask;
uniform vec4 uLoopGrid;
uniform vec4 uLoopTint;
uniform sampler2D uFlashMask;
uniform vec4 uFlashGrid;
uniform vec4 uFlash;
uniform vec4 uShHeldTint;      // rgb = the pile under the piece in hand is times this, a = how much

// The shade layer is drawn for the ground; a point higher up takes it from where the sun ray
// through it meets the ground.
float shSunAt(vec2 world, float y) {
  vec2 at = world - uShSun.xz / max(uShSun.y, 0.05) * y;
  vec3 s = texture2D(uShadeMap, at / uShade.xy + 0.5).rgb;
  float sun = (1.0 - s.r) * (1.0 - uShade.z * s.g) * (1.0 - uShadeHigh * s.b);
  return sun * (1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(at, 1.0)).xy).r);
}
`;

export const groundShellFinish = /* glsl */ `
// the piece in hand throws a clear shadow on the pile under it, so it reads as lifted off it
col *= mix(vec3(1.0), uShHeldTint.rgb, uShHeldTint.a * uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(p, 1.0)).xy).r);
col = mix(col, uLoopTint.rgb, texture2D(uLoopMask, (p - uLoopGrid.xy) * uLoopGrid.zw).r * uLoopTint.a);
col = mix(col, uFlash.rgb, smoothstep(0.35, 0.65, texture2D(uFlashMask, (p - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a);
`;

/** The grass on the piece in hand: the unit square of src/cut/glsl/piece.ts, once per layer. */
export const pieceShellVertex = /* glsl */ `
attribute float aLayer;
attribute float aGap;
uniform vec4 uPieceRect;   // as src/cut/glsl/piece.ts
uniform vec2 uPieceMiddle;
uniform vec2 uShShift;
uniform float uShNeed;     // the tallest grass on the piece (m): layers above it go flat
uniform float uShLift;
varying vec2 vShAt;
varying vec2 vShWorld;
varying float vShY;
varying float vShGap;

void main() {
  vec2 at = uPieceRect.xy + position.xz * uPieceRect.zw;
  vShAt = at + uShShift;
  vShY = aLayer;
  vShGap = aGap;
  vec4 world = modelMatrix * vec4(at.x - uPieceMiddle.x, aLayer + uShLift, at.y - uPieceMiddle.y, 1.0);
  vShWorld = world.xz;
  if (aLayer > uShNeed) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const pieceShellPars = /* glsl */ `
uniform float uShGlowFrom;   // the piece's glow counts only above this (the steady carry light is below it)
uniform vec4 uShPieceRim;    // rgb = the rim of the piece is times this; w = the softened level where the rim ends
uniform float uPieceAlpha;
uniform vec4 uPieceGlow;
float shSunAt(vec2 world, float y) {
  return 1.0;
}
`;

/** Fading out after a paste: pixels drop out in a fixed scatter rather than turning see-through. */
export const pieceShellFinish = /* glsl */ `
// round its rim the lifted turf shows its darker underside and roots, so its outline reads even
// over grass of the same colour
float pcRim = 1.0 - smoothstep(uShPieceRim.w, 1.0, shField(p - uShShift).y);
col *= mix(vec3(1.0), uShPieceRim.rgb, pcRim);
// only the flash as it is lifted or laid down, not the steady light while it is carried: the
// grass in hand is the same colour as the grass on the ground
col = mix(col, uPieceGlow.rgb, max(uPieceGlow.a - uShGlowFrom, 0.0) / max(1.0 - uShGlowFrom, 1e-3));
if (grHash42(floor(gl_FragCoord.xy) + 0.5).x >= uPieceAlpha) discard;
`;

// GLSL for a piece of grass lifted off the ground, and for the line the loop is drawn with.
// ASCII only in this whole file (tests/glsl-ascii.test.ts).
import { noiseGlsl } from '../../world/glsl/ground';
import { turfMain, turfPars } from '../../world/glsl/turf';

/** One flat sheet: the unit square (position.xz in 0..1) stretched over the piece's rectangle, about its middle. */
export const pieceVertex = /* glsl */ `
uniform vec4 uPieceRect;     // where the piece lay when it was cut: xy = corner on the ground (m), zw = size (m)
uniform vec2 uPieceMiddle;   // its middle then (m): the sheet turns and swells about it
varying vec2 vAt;

void main() {
  vAt = uPieceRect.xy + position.xz * uPieceRect.zw;
  vec3 local = vec3(vAt.x - uPieceMiddle.x, 0.0, vAt.y - uPieceMiddle.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}
`;

/**
 * The sheet shows what the ground showed where it was cut (the same code, ../../world/glsl/turf.ts),
 * and ends where its cover does: frayed the opposite way to the hole it left, so the two fit.
 */
export const pieceFragment = /* glsl */ `
varying vec2 vAt;
uniform sampler2D uPieceMap;   // r = how much of the top sheet came off here (0..1), g = layers that lay here
uniform vec4 uPieceGrid;       // xy = corner of that map on the ground (m), zw = 1 / its size
uniform vec2 uPatternShift;    // the picture is taken from this far away on the ground (0 while it shows where it was cut)
uniform vec2 uSeedShift;
uniform float uPieceAlpha;
uniform vec4 uPieceGlow;       // rgb = it lights up towards this, a = how much
${noiseGlsl}${turfPars}
void main() {
  vec2 tfP = vAt;
  vec2 tfLookP = vAt + uPatternShift;
  vec2 tfQ = tfLookP + uSeedShift;
  float tfPx = max(length(dFdx(vAt)), length(dFdy(vAt)));
  ${turfMain((p) => `texture2D(uPieceMap, (${p} - uPieceGrid.xy) * uPieceGrid.zw).g`)}
  // its own edge
  float pcE = texture2D(uPieceMap, (tfS - uPieceGrid.xy) * uPieceGrid.zw).r - tfFrayAt - 0.5;
  float pcSlope = max(length(vec2(dFdx(pcE), dFdy(pcE))), 1e-5);
  float pcIn = clamp(pcE / pcSlope + 0.5, 0.0, 1.0);
  float pcRim = 1.0 - smoothstep(uEdgeRim.x - 0.5 * tfPx, uEdgeRim.x + 0.5 * tfPx, pcE / pcSlope * tfPx);
  vec3 pcCol = mix(tfCol, uEdgeRimColor, pcRim * uEdgeRim.y);
  // ... and the side that faces the camera
  float pcW = texture2D(uPieceMap, (tfS - vec2(0.0, uEdgeWall.x) - uPieceGrid.xy) * uPieceGrid.zw).r - tfFrayAt - 0.5;
  float pcWSlope = max(length(vec2(dFdx(pcW), dFdy(pcW))), 1e-5);
  float pcWall = clamp(pcW / pcWSlope + 0.5, 0.0, 1.0) * uEdgeWall.y;
  pcCol = mix(uEdgeWallColor, pcCol, pcIn);
  pcCol = mix(pcCol, uPieceGlow.rgb, uPieceGlow.a);
  gl_FragColor = vec4(pcCol, max(pcIn, pcWall) * uPieceAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The edge of a piece in hand, under its grass: a frayed paper rim round its outline and, below
 * that, the soil it was cut with (a stack of copies of the outline going down, darker and
 * darker). Drawn before the piece itself, so only what sticks out past the grass shows.
 */
export const pieceEdgeVertex = /* glsl */ `
uniform vec4 uPieceRect;
uniform vec2 uPieceMiddle;
uniform vec4 uEdgeSize;    // x = rim (m), y = thickness (m), z = how much wider the rim may be in places (m), w = blur (m)
attribute float aDepth;    // 0 = the top, 1 = the bottom of the soil
varying vec2 vAt;
varying float vDepth;

void main() {
  vec2 pad = vec2(uEdgeSize.x + uEdgeSize.z + uEdgeSize.w + 0.05);
  vAt = uPieceRect.xy - pad + position.xz * (uPieceRect.zw + 2.0 * pad);
  vDepth = aDepth;
  vec3 local = vec3(vAt.x - uPieceMiddle.x, -aDepth * uEdgeSize.y, vAt.y - uPieceMiddle.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}
`;

export const pieceEdgeFragment = /* glsl */ `
varying vec2 vAt;
varying float vDepth;
uniform sampler2D uPieceMap;   // r = how much of the top sheet came off here (0..1)
uniform vec4 uPieceGrid;       // xy = corner of that map on the ground (m), zw = 1 / its size
uniform vec4 uEdgeSize;
uniform vec3 uEdgeTop;         // the rim
uniform vec3 uEdgeSide;        // the soil under it
uniform vec3 uEdgeInner;       // the ground between the grass, inside the outline
uniform float uEdgeAlpha;
${noiseGlsl}
float pcCover(vec2 p) {
  vec2 uv = (p - uPieceGrid.xy) * uPieceGrid.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uPieceMap, uv).r;
}
// Share of a disc of radius blur (m), centred s metres outside a straight edge, that lies
// inside it: what the blurred cover reads that far out.
float pcSegment(float s, float blur) {
  float h = clamp(s / blur, -1.0, 1.0);
  return (acos(h) - h * sqrt(1.0 - h * h)) / 3.1415927;
}
void main() {
  // The cover blurred over a disc (so the grid's steps are gone) and cut off where it reads as
  // far out as the rim reaches: a smooth outline grown by the rim, a little wider in places,
  // like paper cut by hand.
  float blur = max(uEdgeSize.w, 1e-3);
  float m = pcCover(vAt);
  // inside the outline the top is the grass's own ground (it shows where the grass on it thins
  // out), the paper rim is only what sticks out past it
  float within = smoothstep(0.4, 0.6, m);
  float sum = 1.0;
  for (int ring = 1; ring <= 3; ring++) {
    float r = blur * float(ring) / 3.0;
    float w = float(ring);
    for (int i = 0; i < 8; i++) {
      float a = (float(i) + 0.5 * float(ring)) * 0.7853982;
      m += w * pcCover(vAt + r * vec2(cos(a), sin(a)));
      sum += w;
    }
  }
  m /= sum;
  float reach = uEdgeSize.x + uEdgeSize.z * grNoise(vAt * 2.2);
  float at = pcSegment(reach, blur);
  float soft = 0.15 * at + 0.01;
  float inside = smoothstep(at - soft, at + soft, m);
  vec3 col = vDepth < 0.001 ? mix(uEdgeTop, uEdgeInner, within) : uEdgeSide * (1.0 - 0.35 * vDepth);
  gl_FragColor = vec4(col, inside * uEdgeAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The line: a ribbon on the ground. Each vertex knows which side of the line it is on and how far along. */
export const lineVertex = /* glsl */ `
attribute vec2 aAcross;   // unit vector across the line, on the ground
attribute float aSide;    // -1 or 1
attribute float aAlong;   // metres from the start of the line
uniform float uHalfWidth;
uniform vec3 uShake;      // sideways wiggle: metres, waves per metre, phase
varying float vSide;
varying float vAlong;

void main() {
  vSide = aSide;
  vAlong = aAlong;
  float off = aSide * uHalfWidth + uShake.x * sin(aAlong * uShake.y * 6.2832 + uShake.z);
  vec3 p = position + vec3(aAcross.x, 0.0, aAcross.y) * off;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const lineFragment = /* glsl */ `
varying float vSide;
varying float vAlong;
uniform vec4 uInk;        // rgb, a = opacity
uniform vec3 uDash;       // dash (m), gap (m), how far the dashes have run (m)
uniform vec4 uCutInk;     // the part already cut is drawn solid in this colour
uniform float uCutTo;     // metres of the line that are cut (from its start)
uniform float uFade;      // 0..1 for the whole line
uniform vec4 uRim;        // a dark edge on both sides of the ink: rgb, a = its share of the half width (0 = none)

void main() {
  float soft = fwidth(vSide);
  float body = 1.0 - smoothstep(1.0 - 1.5 * soft, 1.0, abs(vSide));
  float core = 1.0 - smoothstep(1.0 - uRim.a - 1.5 * soft, 1.0 - uRim.a, abs(vSide));
  float period = uDash.x + uDash.y;
  float at = mod(vAlong + uDash.z, period);
  float edge = fwidth(vAlong);
  float dash = smoothstep(0.0, edge, at) * (1.0 - smoothstep(uDash.x - edge, uDash.x, at));
  float cut = 1.0 - smoothstep(uCutTo - edge, uCutTo, vAlong);
  vec4 ink = mix(vec4(uInk.rgb, uInk.a * dash), uCutInk, cut);
  if (uRim.a > 0.0) ink.rgb = mix(uRim.rgb, ink.rgb, core);
  gl_FragColor = vec4(ink.rgb, ink.a * body * uFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

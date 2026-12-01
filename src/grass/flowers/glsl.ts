// GLSL for the flowers in the grass. ASCII only in this whole file (tests/glsl-ascii.test.ts).
//
// One small quad per flower, always facing the camera, its head a little above the ground. The
// vertex shader reads the grass at the flower's foot (grade, fullness, how far inside the grass)
// and decides whether it shows, how big it is and its colour; a flower that does not show is
// moved off the screen. The fragment shader draws a round head with five shallow notches and a
// middle, lit like the grass round it.
import { blastPars } from '../blast';
import { earthPars } from '../earth';
import { noiseGlsl } from '../../world/glsl/ground';
import { shadeGroundPars } from '../../world/glsl/shade';
import { levelsPars } from '../../world/glsl/turf';
import { underPars } from '../under';

const pars = /* glsl */ `
attribute vec4 aFlower;          // x, z of the foot (m), rank (which density it needs), colour pick
attribute vec4 aFlowerLook;      // size pick, height pick, turn of the outline, unused

uniform float uFlowerDensity[5]; // share of the planted flowers shown at grades 0 .. 4
uniform float uFlowerShare[20];  // per grade 1 .. 4: running total of the five colour shares
uniform vec3 uFlowerColor[5];    // white, yellow, blue, pink, red
uniform vec4 uFlowerRule;        // fullness from which they start to show, at which all show; pop-in band (share of the density there); unused
uniform vec4 uFlowerClump;       // drifts: size (m), times this in a drift, times this between drifts, share of the grass in drifts
uniform vec4 uFlowerDrift;       // drifts run this way (cos, sin), this many times longer than wide; softness of their border
uniform vec4 uFlowerView;        // drawing buffer height (px), pixels per CSS pixel, smallest flower (CSS px); w = drawn this far (m) nearer the camera at grade 4 (less below)
uniform vec4 uFlowerSize;        // width (m), +- share, times this at grade 4, depth of the notches
uniform vec4 uFlowerLift;        // head height at grade 1 (m), times this at grade 4, share of the grass's sway, size of the middle
uniform vec4 uFlowerWind;        // the grass's sway: metres at a tuft's top, waves per metre, speed, game time
uniform vec4 uFlowerSweep;       // better grass sweeping over the map: x = its front (m), y = length of the wave behind it (m), z = how much the flowers grow up in it (0 = none)
uniform vec2 uSeedShift;
#ifdef GRASS_BANK
uniform sampler2D uBladeState;   // b = how far inside the grass (edge value / 2), as it is seen; a = on the paper (0..1)
uniform vec4 uBladeStateGrid;
#endif
#ifdef FLOWER_PIECE
uniform sampler2D uPieceMap;     // r = how much of the grass came off here, g = its grade
uniform vec4 uPieceGrid;
uniform vec2 uPieceMiddle;
uniform sampler2D uPieceFull;    // r = how full the grass on the piece is
#else
${levelsPars}
${shadeGroundPars}
uniform sampler2D uLoopMask;
uniform vec4 uLoopGrid;
uniform vec4 uLoopTint;
uniform sampler2D uHeldSoft;
uniform mat3 uHeldAt;
uniform float uHeldShade;
uniform sampler2D uFlashMask;
uniform vec4 uFlashGrid;
uniform vec4 uFlash;
#endif

varying vec2 vUv;
varying vec3 vColor;
varying float vTurn;
varying float vSun;
varying vec4 vOver;

${noiseGlsl}
${underPars}
${earthPars}${blastPars}

float flCurve(float c[5], float L) {
  float x = clamp(L, 0.0, 4.0);
  int i = int(min(floor(x), 3.0));
  return mix(c[i], c[i + 1], x - float(i));
}
`;

const main = /* glsl */ `
void main() {
  vec2 root = aFlower.xy;
  vec2 q = root + uSeedShift;

  // --- the grass at the foot
#ifdef FLOWER_PIECE
  vec2 pUv = (root - uPieceGrid.xy) * uPieceGrid.zw;
  vec4 pm = texture2D(uPieceMap, pUv);
  float level = pm.r > 0.5 ? max(pm.g, 1.0) : 0.0;
  float inside = smoothstep(0.6, 0.95, pm.r);
  float full = texture2D(uPieceFull, pUv).r;
#else
  float level = grLevels(root);
  float inside = smoothstep(0.6, 0.98, level);
  float full = grFull(root);
#ifdef GRASS_BANK
  // only where grass is seen (its edge is broken up: soil shows on some of its cells)
  vec4 seen = texture2D(uBladeState, (root - uBladeStateGrid.xy) * uBladeStateGrid.zw);
  inside *= smoothstep(0.52, 0.7, 2.0 * seen.b) * smoothstep(0.1, 0.7, seen.a);
#endif
#endif

  // --- does it show: by grade, only inside the grass, only where it is full enough, in drifts
  // drifts: patches stretched into bands, thick inside, thin between
  vec2 dq = mat2(uFlowerDrift.x, -uFlowerDrift.y, uFlowerDrift.y, uFlowerDrift.x) * q / uFlowerClump.x;
  dq.x /= max(uFlowerDrift.z, 1e-3);
  float dn = 0.7 * grNoise(dq + 401.0) + 0.3 * grNoise(dq * 2.4 + 433.0);
  float drift = smoothstep(1.0 - uFlowerClump.w - uFlowerDrift.w, 1.0 - uFlowerClump.w + uFlowerDrift.w, dn);
  float density = flCurve(uFlowerDensity, level) * inside * smoothstep(uFlowerRule.x, max(uFlowerRule.y, uFlowerRule.x + 1e-3), full)
    * mix(uFlowerClump.z, uFlowerClump.y, drift);
  float show = smoothstep(0.0, 1.0, (density - aFlower.z) / max(uFlowerRule.z * density, 1e-5));
#ifdef GRASS_UNDER
  if (grUnder(root) < 0.5) show = 0.0;
#endif
#ifdef GRASS_EARTH
  if (grEarth(root) < 0.35) show = 0.0;
#endif
  if (show <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // not there: off the screen
    return;
  }

  // --- colour by grade: the share table of the grade it stands in
  int g = int(clamp(floor(level + 0.5), 1.0, 4.0)) - 1;
  int k = 4;
  for (int i = 3; i >= 0; i--) {
    if (aFlower.w < uFlowerShare[g * 5 + i]) k = i;
  }
  vColor = uFlowerColor[k];
  vTurn = aFlowerLook.z * 6.2832;

  // --- light and the cutting tool's marks, as on the ground under it
  float sun = 1.0;
  vec4 over = vec4(0.0);
#ifndef FLOWER_PIECE
  vec3 sh = texture2D(uShadeMap, root / uShade.xy + 0.5).rgb;
  sun = (1.0 - sh.r) * (1.0 - uShade.z * sh.g) * (1.0 - uShadeHigh * sh.b);
  sun *= 1.0 - uHeldShade * texture2D(uHeldSoft, (uHeldAt * vec3(root, 1.0)).xy).r;
  float loop = texture2D(uLoopMask, (root - uLoopGrid.xy) * uLoopGrid.zw).r * step(0.5, level) * uLoopTint.a;
  float flash = smoothstep(0.35, 0.65, texture2D(uFlashMask, (root - uFlashGrid.xy) * uFlashGrid.zw).r) * uFlash.a;
  over = flash > loop ? vec4(uFlash.rgb, flash) : vec4(uLoopTint.rgb, loop);
#endif
  vSun = sun;
  vOver = over;

  // --- the quad: a square facing the camera round the head, which sways with the grass
  float up = (clamp(level, 1.0, 4.0) - 1.0) / 3.0;
  float size = uFlowerSize.x * (1.0 + uFlowerSize.y * (2.0 * aFlowerLook.x - 1.0)) * mix(1.0, uFlowerSize.z, up) * mix(0.3, 1.0, show);
  if (uFlowerSweep.z > 0.0) {
    // just passed by the front: from nothing, past its size, and back to it
    float behind = (root.x - uFlowerSweep.x) / uFlowerSweep.y;
    if (behind >= 0.0 && behind < 1.0) size *= mix(1.0, 1.0 - exp(-4.0 * behind) * cos(11.0 * behind) * (1.0 - behind), uFlowerSweep.z);
  }
  float lift = uFlowerLift.x * mix(1.0, uFlowerLift.y, up) * (0.6 + 0.8 * aFlowerLook.y);
  float sway = uFlowerLift.z * uFlowerWind.x * (sin(dot(root, vec2(0.83, 0.37)) * uFlowerWind.y + uFlowerWind.w * uFlowerWind.z)
    + 0.5 * sin(dot(root, vec2(-0.29, 0.91)) * uFlowerWind.y * 2.3 + uFlowerWind.w * uFlowerWind.z * 1.7));
  vUv = position.xy * 2.0;
#if defined(LEVEL_BLAST) && !defined(FLOWER_PIECE)
  vec2 blast = grassBlast(root, aFlowerLook.x);
  root += blast * lift * 1.8;
  lift *= 1.0 - 0.6 * min(1.0, length(blast));
  vSun = mix(vSun, 1.0, min(1.0, 0.75 * uBlastTail.w * grassCrest(aFlower.xy)));
#endif
#ifdef FLOWER_PIECE
  vec4 mv = modelViewMatrix * vec4(root.x - uPieceMiddle.x, lift, root.y - uPieceMiddle.y, 1.0);
#else
  vec4 mv = modelViewMatrix * vec4(root.x, lift, root.y, 1.0);
#endif
  // drawn a little nearer the camera than it stands, more so in better (taller) grass, so the
  // tufts round it do not swallow it
  mv.z += uFlowerView.w * up;
  // never smaller on the screen than uFlowerView.z CSS pixels
  float pxPerMetre = projectionMatrix[1][1] * 0.5 * uFlowerView.x / max(-mv.z, 1e-3);
  size = max(size, uFlowerView.z * uFlowerView.y * mix(0.5, 1.0, show) / pxPerMetre);
  mv.x += position.x * size + sway;
  mv.y += position.y * size;
  gl_Position = projectionMatrix * mv;
}
`;

export const flowerVertex = pars + main;

export const flowerFragment = /* glsl */ `
uniform vec4 uFlowerSize;        // width (m), +- share, times this at grade 4, depth of the notches
uniform vec4 uFlowerLift;        // ..., w = size of the middle (share of the radius)
uniform vec3 uFlowerEye;         // colour of the middle
uniform vec2 uFlowerShade;       // the lower half of a head this much darker, the upper this much lighter
uniform vec4 uShadowColor;       // as the ground: rgb = what a colour is multiplied by in shadow, a = strength
varying vec2 vUv;
varying vec3 vColor;
varying float vTurn;
varying float vSun;
varying vec4 vOver;

void main() {
  float r = length(vUv);
  float a = atan(vUv.y, vUv.x) + vTurn;
  float edge = 1.0 - uFlowerSize.w * (0.5 - 0.5 * cos(5.0 * a));
  // a sharp edge whatever the size: alpha to coverage smooths it
  float cover = (edge - r) / max(fwidth(r), 1e-4) + 0.5;
  if (cover <= 0.0) discard;
  vec3 col = mix(vColor, uFlowerEye, 1.0 - smoothstep(uFlowerLift.w - 0.12, uFlowerLift.w + 0.12, r));
  // a little rounder: lit from above, the lower half of the head darker
  col *= mix(1.0 - uFlowerShade.x, 1.0 + uFlowerShade.y, smoothstep(-0.8, 0.8, vUv.y));
  col = mix(col * mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a), col, vSun);
  col = mix(col, vOver.rgb, vOver.a);
  gl_FragColor = vec4(col, clamp(cover, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// The first level's meadow stands on the soil as on a bank (tune meadow.sized, meadow.bank*): the
// ground rises to the grass, so the side of it that looks to the sun is lit and the other in shade;
// the turf has a thickness that shades the soil under it; and along its edge the grass stands in
// tufts, some of them tall right up to where it ends. Without it the materials are compiled without
// these lines.
import { Vector4 } from 'three';
import type { Material } from 'three';
import type { Tune } from '../config/tune';
import { setDefine } from './cards/carpet';

export const bankUniforms = { uBank: { value: new Vector4() }, uBankLip: { value: new Vector4() }, uBankTufts: { value: new Vector4(0, 1, 0, 0) } };

const materials: Material[] = [];

/** This material's shader has the GRASS_BANK lines (and bankUniforms among its uniforms). */
export function standsOnBank(material: Material): void {
  materials.push(material);
}

/** Called whenever a value changes. */
export function applyBank(tune: Tune): void {
  setDefine(materials, 'GRASS_BANK', tune.get('meadow.sized'));
  const a = (tune.get('light.azimuth') * Math.PI) / 180;
  // (towards the sun: the other way from where shadows fall)
  const x = -Math.cos(a);
  const z = -Math.sin(a);
  const reach = tune.get('meadow.bankReach');
  bankUniforms.uBank.value.set(tune.get('meadow.bankShade'), tune.get('meadow.bankLight'), x * reach, z * reach);
  const thick = tune.get('meadow.bankThick');
  bankUniforms.uBankLip.value.set(x * thick, z * thick, tune.get('meadow.bankLip'), tune.get('meadow.bankRim'));
  bankUniforms.uBankTufts.value.set(tune.get('meadow.edgeTufts'), tune.get('meadow.edgeTuftSize'), tune.get('meadow.edgeTuftShare'), tune.get('meadow.edgeTuftTall'));
}

// ASCII only (tests/glsl-ascii.test.ts).
export const bankPars = /* glsl */ `
#ifdef GRASS_BANK
uniform vec4 uBank;       // x = darker on the side away from the sun, y = lighter towards it (share at most), zw = so far towards the sun the ground is compared (m)
uniform vec4 uBankLip;    // xy = towards the sun, as far as the turf is thick (m), z = the soil under its edge this much darker, w = so far inside the paper's edge there is soil (m)
#endif
`;

/** In the ground's shader, where the edge value is ready: a ring of soil along the paper's own ragged edge, whatever grows there. */
export const bankRim = /* glsl */ `
#ifdef GRASS_BANK
if (grEdge > -2.5) cgE = min(cgE, 0.5 + (-grEdge - uBankLip.w) * 1.1 + 0.7 * (grNoise(grQ * 1.7 + 853.0) - 0.5) + 0.5 * (grNoise(grQ * 6.1 + 877.0) - 0.5));
#endif
`;

/** In the ground's shader, where the soil's colour is ready: the turf's own shade on it. */
export const bankLip = /* glsl */ `
#ifdef GRASS_BANK
if (cgCover < 1.0 && cgFd.r > 0.002) {
  vec2 bkP = grP + uBankLip.xy;
  vec4 bkFd = grFieldGrown(texture2D(uField, (bkP - uFieldGrid.xy) * uFieldGrid.zw), (bkP - uFieldGrid.xy) * uFieldGrid.zw, bkP);
  float bkE = cgEdgeCut(grLevels(bkP), bkFd.r * CG_FIELD_TOP, bkFd.g, bkP + uSeedShift, cgCutSoft(bkP));
  cgSoil *= 1.0 - uBankLip.z * smoothstep(0.46, 0.6, bkE);
}
#endif
`;

/** ... and where the whole of it is: the slope. */
export const bankSlope = /* glsl */ `
#ifdef GRASS_BANK
{
  float bkUp = min(1.0, grFieldGrown(texture2D(uField, (grP + uBank.zw - uFieldGrid.xy) * uFieldGrid.zw), (grP + uBank.zw - uFieldGrid.xy) * uFieldGrid.zw, grP + uBank.zw).r * CG_FIELD_TOP);
  float bkDown = min(1.0, grFieldGrown(texture2D(uField, (grP - uBank.zw - uFieldGrid.xy) * uFieldGrid.zw), (grP - uBank.zw - uFieldGrid.xy) * uFieldGrid.zw, grP - uBank.zw).r * CG_FIELD_TOP);
  // (it rises towards the sun: this side of it looks away from it)
  float bkRise = bkUp - bkDown;
  tfCol *= 1.0 - uBank.x * max(bkRise, 0.0) + uBank.y * max(-bkRise, 0.0);
}
#endif
`;

/** For the blades' state: how far a spot lies in a tuft of the edge (0 .. 1). */
export const edgeTufts = /* glsl */ `
#ifdef GRASS_BANK
uniform vec4 uBankTufts;  // grass along its edge stands in tufts: x = as if so much further in (edge value), y = their size (m), z = share of the edge, w = how much taller (share of the patches' swing)
float bkTuft(vec2 q) {
  float n = 0.62 * grNoise(q / uBankTufts.y + 811.0) + 0.38 * grNoise(mat2(0.8, 0.6, -0.6, 0.8) * q * 2.3 / uBankTufts.y + 829.0);
  float k = 1.0 - uBankTufts.z;
  return smoothstep(k - 0.07, k + 0.07, n);
}
#endif
`;

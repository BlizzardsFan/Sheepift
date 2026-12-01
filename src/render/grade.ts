// The colour grade of the last full-screen pass, as plain numbers. The shader (./glsl/post.ts)
// pastes these constants in, so there is one definition; grade() is the same per-pixel maths in
// JS, for the unit tests and for the numbers quoted in tune.ts. Everything is in linear light,
// the way the pass sees the picture (OutputPass encodes to sRGB after it). No three, no tune.
//
// Every strength is a multiplier on the amounts below: 0 = off, 1 = the full amount. The
// vignette is the exception: 1 = the strength set by eye at 1188 x 716.

export type Rgb = readonly [number, number, number];

/** Luma weights (Rec. 709). */
export const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

/** The steps and start numbers of the grade, adapted from hoshi-no-tani (MIT, see THIRD-PARTY-NOTICES.md). */
export const GRADE = {
  // shadows to violet, highlights to cream
  shadowTint: [0.9, 0.95, 1.16] as Rgb,
  /** Below this luma the shadow tint fades in (smoothstep(0, 0.34, l)). */
  shadowTo: 0.34,
  shadowAmount: 0.85,
  highTint: [1.055, 1.012, 0.925] as Rgb,
  /** The highlight tint fades in between these lumas. */
  highFrom: 0.44,
  highTo: 0.98,
  highAmount: 0.9,
  /** The blacks are lifted towards this, so nothing is ever pure black. Also the default of post.liftColor. */
  lift: [0.017, 0.021, 0.036] as Rgb,
  /** A gentle S curve: mix towards smoothstep by this much. */
  curve: 0.16,
  /** A little more saturation in the midtones. */
  saturation: 0.16,
  satIn: [0.1, 0.42] as const,
  satOut: [0.62, 0.96] as const,
  // paper tooth: two gradient noises on px / 2.4, +/-3 %, plus a 1 % horizontal fibre
  grainScale: 2.4,
  grainFine: 0.5,
  grainCoarse: 0.13,
  grainMix: [0.62, 0.38] as const,
  grain: 0.03,
  fibreX: 0.06,
  fibreY: 0.9,
  fibre: 0.01,
  /** Ordered dither: one 8-bit level, +/-0.5, along the R2 sequence. */
  ditherR2: [0.7548776662, 0.5698402909] as const,
} as const;

export interface GradeParams {
  shadow: number;
  high: number;
  lift: number;
  /** Linear rgb. */
  liftColor: Rgb;
  curve: number;
  saturation: number;
  vignette: number;
  /** Linear rgb the picture is multiplied by at the corners (vignette 1): corner paper / paper. */
  vignetteRatio: Rgb;
  /** Distance from the middle where the vignette starts / is full, 1 = a corner. */
  vignetteInner: number;
  vignetteOuter: number;
  vignettePower: number;
}

export const luma = (c: Rgb): number => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 in the middle, 1 at `outer` and beyond. `r` = distance from the middle, 1 = a corner. */
export function vignetteShape(r: number, inner: number, outer: number, power: number): number {
  const t = Math.min(1, Math.max(0, (r - inner) / Math.max(1e-6, outer - inner)));
  return Math.pow(t, power);
}

/**
 * The grade of one linear rgb pixel at distance `r` from the middle (1 = a corner), without the
 * paper grain and the dither (those depend on the pixel position and average out to nothing).
 * Same order as the shader.
 */
export function grade(c: Rgb, p: GradeParams, r = 0): [number, number, number] {
  let l = luma(c);
  const sh = smoothstep(0, GRADE.shadowTo, l);
  const hi = smoothstep(GRADE.highFrom, GRADE.highTo, l);
  const out = [0, 1, 2].map((i) => {
    const shadowPush = mix(GRADE.shadowTint[i], 1, sh);
    const highPush = mix(1, GRADE.highTint[i], hi);
    let v = c[i] * mix(1, shadowPush, GRADE.shadowAmount * p.shadow) * mix(1, highPush, GRADE.highAmount * p.high);
    const lift = p.liftColor[i] * p.lift;
    v = v * (1 - lift) + lift;
    const k = Math.min(1, Math.max(0, v));
    return mix(v, k * k * (3 - 2 * k), GRADE.curve * p.curve);
  }) as [number, number, number];
  l = luma(out);
  const sat =
    1 +
    GRADE.saturation * p.saturation * smoothstep(GRADE.satIn[0], GRADE.satIn[1], l) * (1 - smoothstep(GRADE.satOut[0], GRADE.satOut[1], l));
  const v = vignetteShape(r, p.vignetteInner, p.vignetteOuter, p.vignettePower) * p.vignette;
  return out.map((x, i) => mix(l, x, sat) * mix(1, p.vignetteRatio[i], v)) as [number, number, number];
}

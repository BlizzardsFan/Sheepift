// Curves the third level's moves rise with, as plain numbers (no state, no three.js): given the
// seconds since a move began, where it is.
import type { Tune } from '../../config/tune';

/**
 * A damped spring's way from 0 to 1, `t` seconds after it set off (`w`: rad/s, `z`: damping ratio,
 * 0 < z < 1): off quickly, a little past 1, back once and still. The same spring as one that chases
 * its target frame by frame (src/stations/curves.ts springTo, at w / 2π Hz), worked out at once:
 *   1 - e^(-z·w·t) · (cos(wd·t) + z / √(1 - z²) · sin(wd·t)),  wd = w·√(1 - z²).
 * 0 before it sets off.
 */
export function lift(t: number, w: number, z: number): number {
  if (!(t > 0)) return 0;
  const r = Math.sqrt(1 - z * z);
  const wd = w * r;
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z / r) * Math.sin(wd * t));
}

/** The four lifts (tune level3curve.<name>W, <name>Z): quick for small parts, mid for a sheep growing, slow for big parts, steady for the claw's arm. */
export const LIFTS = ['quick', 'mid', 'slow', 'steady'] as const;
export type LiftName = (typeof LIFTS)[number];

/** A lift's numbers as tune has them now. */
export function liftOf(tune: Tune, name: LiftName): { w: number; z: number } {
  return { w: tune.get(`level3curve.${name}W`), z: tune.get(`level3curve.${name}Z`) };
}

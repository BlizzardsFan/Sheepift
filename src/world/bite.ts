// A sheep's bite on the grass, spread over its mouth.
import type { Levels } from './levels';

/**
 * How much thinner a bite is spread when the mouth is wider than the one the amounts were set
 * for: (biteRadius / mouthRadius)^2, so the grass taken per bite stays about the same.
 */
export function biteThinning(biteRadius: number, mouthRadius: number): number {
  return (biteRadius / Math.max(mouthRadius, 1e-3)) ** 2;
}

/**
 * Graze a disc taking `thin` times as much from each cell as `amount` asks, and give back the
 * food as if it had not been thinned: on full grass the food of a bite is the same for any
 * `thin`; the patch is larger and goes down slower. Nothing is taken where it is `worn`.
 */
export function grazeSpread(levels: Pick<Levels, 'crop'>, x: number, z: number, radius: number, amount: number, thin: number, worn?: ((x: number, z: number) => boolean) | null): number {
  const k = Math.max(thin, 1e-6);
  return levels.crop(x, z, radius, amount * k, worn ?? null) / k;
}

// The second colour grade (tune `look`, ?variant=look=soft): 'soft' lays the look group's values
// over the keys they stand for, 'now' puts those keys back to their defaults. The effects only
// 'soft' has read look.kind where they are drawn.
import type { Tune } from '../config/tune';

/** Which key each look value is laid over. */
const LAID_OVER = [
  ['look.soilColor', 'soil.color'],
  ['look.soilDark', 'soil.dark'],
  ['look.soilLight', 'soil.light'],
  ['look.soilPatchStrength', 'soil.patchStrength'],
  ['look.soilStrokeLight', 'soil.strokeLight'],
  ['look.soilStrokeDark', 'soil.strokeDark'],
  ['look.soilStrokeStrength', 'soil.strokeStrength'],
  ['look.grassBase2', 'grassCards.base2'],
  ['look.grassBase3', 'grassCards.base3'],
  ['look.grassBase4', 'grassCards.base4'],
  ['look.sheepHead', 'sheepLook.head'],
  ['look.sheepLeg', 'sheepLook.leg'],
] as const;

/** True when the soft grade is on. */
export function softLook(tune: Tune): boolean {
  return tune.get('look.kind') === 'soft';
}

/** Follow look.kind (and the look values while it is 'soft') from now on, and apply it once now. */
export function installPalette(tune: Tune): void {
  let busy = false;
  const apply = (): void => {
    busy = true;
    const soft = softLook(tune);
    for (const [from, to] of LAID_OVER) {
      if (soft) (tune.set as (p: string, v: unknown) => void)(to, tune.get(from));
      else tune.reset(to);
    }
    busy = false;
  };
  let was = softLook(tune);
  if (was) apply();
  tune.onChange((path) => {
    if (busy || !path.startsWith('look.')) return;
    const soft = softLook(tune);
    if (path === 'look.kind' ? soft !== was : soft) apply();
    was = soft;
  });
}

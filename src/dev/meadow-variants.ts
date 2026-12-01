// Three looks of the meadow that can be switched from the address bar, each on by default:
//   flowers  the grass as a carpet: big warm and cool patches, flowers, more kinds of tuft (tune flowers.on)
//   green    a bigger opening meadow and a cooler, darker soil (tune green.on, meadow.green*)
//   rocks    rocks, a bush and a bit of fence on the paper (tune rocks.on)
// ?variant=flowers=off etc. turns one off; =on turns it on again (on top of look=classic).
import type { Tune } from '../config/tune';
import { parseVariants } from '../world/variant';

/** The switches and the tune key each one sets. */
export const MEADOW_SWITCHES = [
  ['flowers', 'flowers.on'],
  ['green', 'green.on'],
  ['rocks', 'rocks.on'],
] as const;

export function applyMeadowVariants(tune: Tune, search: string): void {
  const v = parseVariants(search);
  for (const [name, key] of MEADOW_SWITCHES) {
    if (v[name] === 'on') tune.set(key, true);
    else if (v[name] === 'off') tune.set(key, false);
  }
}

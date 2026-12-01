// The hops into the second level's things and out of them, to try from the address bar (no
// three.js): higher, longer ones than level2.* has them.
//
//   ?variant=hop=mid|high|slow   the numbers of HOP_SETS below, set over the tune values at the start
import type { Tune } from '../config/tune';
import { parseVariants } from '../world/variant';

type Level2Number = 'level2.milkHopIn';

/** Hops to try: so high (m) over so long (s), to a milk bar, in and out at a trough. */
export const HOP_SETS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  mid: {
    milkHopIn: 0.7,
    milkHopInTime: 0.45,
    troughHopIn: 0.7,
    troughHopInTime: 0.45,
    troughHopOut: 0.7,
    troughHopOutTime: 0.45,
  },
  high: {
    milkHopIn: 0.85,
    milkHopInTime: 0.5,
    troughHopIn: 1,
    troughHopInTime: 0.5,
    troughHopOut: 1,
    troughHopOutTime: 0.5,
  },
  slow: {
    milkHopIn: 1,
    milkHopInTime: 0.6,
    troughHopIn: 1.2,
    troughHopInTime: 0.6,
    troughHopOut: 1.2,
    troughHopOutTime: 0.6,
  },
};

/** The tune values ?variant=hop=... asks for (none: as they are). */
export function hopVariant(search: string): Readonly<Record<string, number>> {
  return HOP_SETS[parseVariants(search).hop ?? ''] ?? {};
}

/** Set them (once, at the start). */
export function applyHopVariant(tune: Tune, search: string): void {
  for (const [k, v] of Object.entries(hopVariant(search))) tune.set(`level2.${k}` as Level2Number, v);
}

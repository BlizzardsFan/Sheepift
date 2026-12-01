// Where the hand may put a sheep on the second level's things (no three.js; ./drop-spots-view.ts
// draws the marks). Each thing has its spots: a trough one at every place a sheep eats at, a milk
// bar one under every bottle, a wool cart one before its funnel. A sheep let go while it hangs
// over a spot it may use (within `reach` of it: the spot under it, or the ground its body is seen
// over) comes down on that spot in a small hop and eats, drinks or has its wool taken there at
// once, the thing's own from the moment it is let go (the things take it over through the host,
// ../host/index.ts, as the first level's do).
//   - Let go over a thing, or within `reach` of a spot of it, with no spot for it there (a sheep
//     the thing does not take, the spot taken, nothing left in it), it hops off to the nearest
//     floor it may stand on: an arc from the hand, never a slide through the thing. One the thing
//     does not take shakes its head first (the host's).
//   - Over open floor that is no spot's, nothing changes: it comes down where it hangs.
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';

/** A spot of a thing, as it is for one sheep. */
export interface DropSpot {
  /** Where that sheep would stand there. */
  x: number;
  z: number;
  /** May it be let go into this spot now? */
  open: boolean;
}

export interface DropNumbers {
  /** A sheep in the hand goes to a spot it hangs within this of (m). */
  reach: number;
  /** Its hop down onto the spot: so high over where it hangs, so long (s). */
  hop: number;
  hopTime: number;
  /**
   * Let go over a thing itself with no spot in reach, it goes to the nearest spot of it that it
   * may use no further than this (m). Left out: each thing's own (a spot beside where it hangs).
   */
  far?: number;
  /** A sheep counts as over a thing at least this far past its sides (m): as far as the ring round the whole of it is drawn. Left out: each thing's own. */
  slack?: number;
}

/** As tune level2 has them (dropReach, dropHop, dropHopTime). */
export const DROP: DropNumbers = { reach: 1.7, hop: 0.2, hopTime: 0.26 };

/** The numbers from the tune group they are in (level2.*: `get`). */
export function dropNumbers(get: (key: string) => number): DropNumbers {
  return { reach: get('dropReach'), hop: get('dropHop'), hopTime: get('dropHopTime'), far: get('dropAll') > 0 ? Infinity : undefined, slack: get('dropAll') > 0 ? get('dropWholeMargin') + 0.02 : undefined };
}

/** Over a thing's own body (not a spot of it), Station.over says this much more than `reach`: a spot of another thing in reach wins. */
const BODY = 1;

/** The open spot nearest to any of `points`, no further than `reach` from it: which, and how far; null with none. */
export function spotUnder(spots: readonly DropSpot[], reach: number, points: readonly (readonly [number, number])[]): { k: number; d: number } | null {
  let best: { k: number; d: number } | null = null;
  spots.forEach((s, k) => {
    if (!s.open) return;
    for (const [x, z] of points) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d <= reach && (!best || d < best.d)) best = { k, d };
    }
  });
  return best;
}

/**
 * What a thing says to the host for a sheep that hangs at `points` (Station.over): the spot it
 * would go to (`k`; -1: none) and how far it is from it. Within `reach` of an open spot: that one.
 * Else over the thing's own body (`boxes`, each grown by `slack` m), or within `reach` of a spot
 * that is not open: the open spot nearest to it, no further than `far` (a spot of the thing it
 * hangs over, not of the next one), and a little more than `reach` for the distance; with none, it
 * hangs over a thing with no spot for it. Null over neither.
 */
export function overThing(spots: readonly DropSpot[], boxes: readonly Box[], slack: number, reach: number, far: number, points: readonly (readonly [number, number])[]): { k: number; d: number } | null {
  const at = spotUnder(spots, reach, points);
  if (at) return at;
  const on = points.some(([x, z]) => boxes.some((b) => boxDist(b, x, z) < slack) || spots.some((s) => Math.hypot(x - s.x, z - s.z) <= reach));
  if (!on) return null;
  return { k: spotUnder(spots, far, points)?.k ?? -1, d: reach + BODY };
}

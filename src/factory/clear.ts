// The meadow cleared (?dev=factory): as the straw sweeps over the meadow for the yard, each rock,
// bush and bit of fence it reaches tips over and is squashed away, with a puff of dust, the way
// the old farm buildings go; the trees go the same way as the paving sweeps over the old map in
// the factory age. Going back down the slider they stand up again.
// The sheep's map follows (./slice.ts reads `standing`): a thing all the way down is no longer in
// their way; one standing back up is in it again from its first moment.
import type { Scene } from 'three';
import type { Tune } from '../config/tune';
import { awayOf } from '../props/away';
import type { Away } from '../props/away';
import { shownThings } from '../props/meadow-things';
import type { MeadowThing } from '../props/meadow-things';
import { shownTrees } from '../props/trees';
import type { Moments } from '../sheep/moments';

/**
 * When the paving's front, swept from the right edge of the old map (x = edge) to its left edge
 * over `time` seconds, slow at the end, gets to x: seconds after it starts.
 */
export function sweepReaches(x: number, edge: number, time: number): number {
  const share = Math.min(1, Math.max(0, (edge - x) / Math.max(2 * edge, 1e-6)));
  return time * (1 - Math.sqrt(1 - share));
}

/** How far a thing at x is gone (0 .. 1) `t` seconds into the factory age's run: it starts to go `lead` seconds before the paving reaches it and takes `fall` seconds. */
export function goneAt(t: number, x: number, at: { paveAfter: number; edge: number; time: number; fall: number; lead: number }): number {
  if (!(t > 0)) return 0;
  return Math.min(1, Math.max(0, (t - (at.paveAfter + sweepReaches(x, at.edge, at.time) - at.lead)) / Math.max(at.fall, 1e-3)));
}

/**
 * Where a sheep at (x, z) inside one of these circles is to go to be out of all of them, `margin`
 * clear of every rim: the nearest such spot (searched in rings 0.1 m apart). Null when it is in none.
 */
export function outOfCircles(circles: readonly { x: number; z: number; r: number }[], x: number, z: number, margin: number): [number, number] | null {
  const depth = (px: number, pz: number): number => {
    let d = -Infinity;
    for (const c of circles) d = Math.max(d, c.r - Math.hypot(px - c.x, pz - c.z));
    return d;
  };
  if (!(depth(x, z) > 0)) return null;
  for (let r = 0.1; r <= 30; r += 0.1) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.1));
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      const d = depth(px, pz);
      // (of the ring's spots that will do, the one furthest from every rim)
      if (d <= -margin && d < bestD) {
        bestD = d;
        best = [px, pz];
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * The sweep a thing goes with: the straw over the meadow (the rocks, bushes and fence, in the
 * yard's run) or the paving over the old map (the trees, in the factory age's run).
 */
export function sweepOf(tune: Tune, by: 'straw' | 'paving'): { paveAfter: number; edge: number; time: number; fall: number; lead: number } {
  return {
    paveAfter: tune.get(by === 'straw' ? 'stage.strawAfter' : 'stage.paveAfter'),
    edge: tune.get('world.width') / 2 + tune.get('stage.paveMargin'),
    time: tune.get(by === 'straw' ? 'stage.strawTime' : 'stage.paveTime'),
    fall: tune.get('stage.clearFall'),
    lead: tune.get('stage.clearLead'),
  };
}

export interface Clear {
  /**
   * Seconds into the yard's run (the rocks, bushes and fence go as the straw sweeps over them) and
   * into the factory age's (the trees go as the paving does); 0 = not in it: they stand.
   */
  step(things: number, trees: number): void;
  /**
   * The rocks, bushes and fence still in the sheep's way as of the last step: each until it is all
   * the way down, and again from the moment it starts to stand back up.
   */
  standing(): readonly MeadowThing[];
}

export function buildClear(scene: Scene, tune: Tune, deps: { moments: Moments }): Clear {
  let things: Away | undefined;
  let trees: Away | undefined;
  const puffed = new Set<string>();
  let up: readonly MeadowThing[] = shownThings(tune);
  return {
    standing: () => up,
    step(t, treesT) {
      things ??= awayOf(scene.getObjectByName('meadow things'));
      trees ??= awayOf(scene.getObjectByName('trees'));
      const byStraw = sweepOf(tune, 'straw');
      const byPaving = sweepOf(tune, 'paving');
      const go = (key: string, x: number, z: number, width: number, time = t, at = byStraw): number => {
        const u = goneAt(time, x, at);
        // a puff of dust as it comes down, once each time it goes
        if (u > 0.55 && !puffed.has(key)) {
          puffed.add(key);
          deps.moments.cloud(x, 0.3, z + 0.3, width, (Math.round(x * 31 + z * 17) | 0) + 11);
        }
        if (u <= 0) puffed.delete(key);
        return u;
      };
      const shown = shownThings(tune);
      const gone = shown.map((thing, i) => {
        const x = (thing.x + (thing.toX ?? thing.x)) / 2;
        const z = (thing.z + (thing.toZ ?? thing.z)) / 2;
        return go(`thing${i}`, x, z, thing.kind === 'fence' ? 2.4 : Math.max(1.2, 1.6 * thing.size));
      });
      things?.(gone);
      const stand = shown.filter((_, i) => gone[i] < 1);
      // (the same list as before when nothing changed, so a caller can tell by identity)
      if (stand.length !== up.length || stand.some((s, i) => s !== up[i])) up = stand;
      trees?.(shownTrees(tune).map((spot, i) => go(`tree${i}`, spot.x, spot.z, Math.max(1.4, 1.8 * spot.size), treesT, byPaving)));
    },
  };
}

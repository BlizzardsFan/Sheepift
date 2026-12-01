// How much room a sheep of the second level takes up as it is drawn, and how the sheep keep their
// bodies out of the things on the map and out of the fence, as the first level's sheep keep off
// what stands on theirs (../sheep/sim.ts withObstacles):
//   - the sheep's map knows where the things are (thingSdf), so a sheep's head is pushed off them,
//     and off the fence;
//   - a sheep's middle keeps sheep.edgeHard off each thing's box grown by `pad`, and off the fence
//     grown as much: pad is a share (level2.keepShare) of what a full coat reaches further than
//     edgeHard (coatReach). All of it, and no wool goes in whichever way a sheep faces, but the
//     ways between the things are that much narrower;
//   - a trough is as wide in the rules as it is drawn (troughFit), and a sheep that eats at it
//     stands with its coat, as thick as it is now, just clear of it, its head over the feed
//     (eatFrom): a big one further off than a small one, and one in full wool further than a shorn
//     one;
//   - a sheep that drinks at a milk bar stands with its muzzle at the bottle's teat (drinkFrom).
// And where the sim does not keep the sheep apart (two that ride the belt one after the other),
// the rules do, by a sheep's width (halfWide).
// All from the things' boxes and the sheep's outline (the first level's: ../level1/stages.ts), not
// from where anything stands. Plain numbers.
import type { Tune } from '../config/tune';
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';
import type { Stage } from '../level1/api';
import { outlineOf } from '../level1/stages';
import { placeOutline } from '../sheep/outline';
import type { Terrain } from '../world/layout';
import { penRing } from './layout';
import type { Pen } from './layout';

/** Half a sheep's width as it is drawn (its coat, as thick as its wool), m. */
export function halfWide(tune: Tune, stage: Stage, scale: number, layers: number): number {
  const o = outlineOf(tune, stage);
  return o ? placeOutline(o, 0, 0, 0, scale, layers).wide : 0;
}

/**
 * How far a grown sheep's coat reaches in front of its middle with `layers` layers of wool on it
 * (left out: in full wool; between two whole numbers: between the two), for a sheep of size
 * `scale` (m).
 */
export function coatFront(tune: Tune, scale: number, layers = tune.get('fleece.perMass')): number {
  const o = outlineOf(tune, 'adult');
  if (!o) return 0;
  const low = Math.floor(Math.max(0, layers));
  const a = placeOutline(o, 0, 0, 0, scale, low).front;
  return a + (placeOutline(o, 0, 0, 0, scale, low + 1).front - a) * (Math.max(0, layers) - low);
}

/**
 * How far from a trough's long middle line a sheep of size `scale` stands to eat: the trough's
 * half width and its coat's front, with `layers` layers of wool on it (left out: in full wool).
 */
export function eatFrom(tune: Tune, wide: number, scale: number, layers?: number): number {
  return wide / 2 + coatFront(tune, scale, layers);
}

/**
 * How far from a bottle's teat a sheep's middle stands to drink: as far as its muzzle is before
 * its middle, held as it carries its head, less `in` of that (its head is up at the teat, and its
 * muzzle so much nearer its middle).
 */
export function drinkFrom(tune: Tune, stage: Stage, scale: number, layers: number, tuck = 0): number {
  const o = outlineOf(tune, stage);
  if (!o) return scale;
  const p = placeOutline(o, 0, 0, 0, scale, Math.floor(Math.max(0, layers)));
  return (p.headZ + p.headR) * (1 - tuck);
}

/**
 * A trough's width as it is drawn (level2Models.troughWide), and how far from its middle line a
 * sheep of size 1 eats (eatFrom): the places and the lines are laid out by that.
 */
export function troughFit(tune: Tune): { wide: number; eat: number } {
  const wide = tune.get('level2Models.troughWide');
  return { wide, eat: eatFrom(tune, wide, 1) };
}

/** The furthest any sheep's full coat reaches from its middle, any way (the largest sheep there may be), m. */
export function coatReach(tune: Tune): number {
  const scale = tune.get('sheep.scaleMax');
  let most = 0;
  for (const stage of ['lamb', 'teen', 'adult'] as const) {
    const o = outlineOf(tune, stage);
    if (!o) continue;
    const p = placeOutline(o, 0, 0, 0, scale, tune.get('fleece.perMass'));
    most = Math.max(most, p.front, p.back, p.wide);
  }
  return most;
}

/** How much further off the things and the fence a sheep's middle keeps than sheep.edgeHard, m. */
export function keepPad(tune: Tune): number {
  return Math.max(0, coatReach(tune) - tune.get('sheep.edgeHard')) * tune.get('level2.keepShare');
}

/**
 * The sheep's map with the things' boxes and the fence on it (as withBoxes, ../factory/rules.ts):
 * a sheep's middle keeps off them grown by `pad`; and the things as they are, and all beyond the
 * fence's inner side, are where things stand (thingSdf: a head is pushed off them). `strips` are
 * on the map as they are, and nothing stands there (floor nobody walks over: ./plans.ts).
 */
export function withThings(terrain: Terrain, boxes: readonly Box[], strips: readonly Box[], fence: Pen, pad: number): Terrain {
  const ring = penRing(fence);
  const things = (x: number, z: number): number => {
    let d = terrain.thingSdf?.(x, z) ?? -Infinity;
    for (const b of boxes) d = Math.max(d, -boxDist(b, x, z));
    return Math.max(d, boxDist(ring, x, z) + fence.wall / 2);
  };
  return {
    riverDist: (x, z) => terrain.riverDist(x, z),
    roadDist: (x, z) => terrain.roadDist(x, z),
    fieldSdf: (x, z) => {
      let d = terrain.fieldSdf(x, z);
      for (const b of boxes) d = Math.max(d, pad - boxDist(b, x, z));
      for (const b of strips) d = Math.max(d, -boxDist(b, x, z));
      return Math.max(d, fence.wall / 2 + pad - Math.abs(boxDist(ring, x, z)));
    },
    edgeSdf: (x, z) => (terrain.edgeSdf ?? terrain.fieldSdf)(x, z),
    thingSdf: things,
  };
}

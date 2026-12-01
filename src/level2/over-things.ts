// What a sheep in the air is held over on the second level, never through (../sheep/round.ts): in
// the hand (../sheep/grab.ts GrabHandle.floor), and as it comes down when let go over a thing
// (../host/index.ts StationDeps.floor). The things on the map, each the box the sheep's map has for
// it (./keep-off.ts) and as high as it is drawn. No three in here.
import type { Tune } from '../config/tune';
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';
import type { Stage } from '../level1/api';
import { outlineOf } from '../level1/stages';
import { placeOutline } from '../sheep/outline';
import type { HandFloor } from '../sheep/round';
import { layersOf } from '../sheep/sim';
import type { SheepSim } from '../sheep/sim';

/** A thing on the map and how high it is drawn, m. */
export interface TallBox extends Box {
  high: number;
}

/** Over a thing a sheep's feet are held this much (m) higher than its top. */
export const OVER_GAP = 0.15;
/** Coming down beside a thing, the last of its way (this much, m, short of how far off the thing it comes down) is not over it. */
const LAST = 0.3;

/**
 * How high (m) the feet of a sheep whose coat reaches `reach` m from its middle have to be at
 * (x, z) to be over every thing it is over there (0: none). With where it comes down (toX, toZ): a
 * thing counts only while it is nearer it than it will stand (less LAST).
 */
export function floorAt(things: readonly TallBox[], reach: number, x: number, z: number, toX?: number, toZ?: number): number {
  let high = 0;
  for (const b of things) {
    const near = toX === undefined || toZ === undefined ? reach : Math.min(reach, boxDist(b, toX, toZ) - LAST);
    if (boxDist(b, x, z) < near) high = Math.max(high, b.high + OVER_GAP);
  }
  return high;
}

/** floorAt for each sheep, its coat as far as it reaches now (its outline: ../level1/stages.ts), over `things` as they are now. */
export function overThings(tune: Tune, sim: () => SheepSim, stageOf: (id: number) => Stage, things: () => readonly TallBox[]): HandFloor {
  return (id, x, z, toX, toZ) => {
    const s = sim().get(id);
    const o = s ? outlineOf(tune, stageOf(id)) : undefined;
    if (!s || !o) return 0;
    const p = placeOutline(o, 0, 0, 0, s.scale, layersOf(s));
    return floorAt(things(), Math.max(p.front, p.back, p.wide), x, z, toX, toZ);
  };
}

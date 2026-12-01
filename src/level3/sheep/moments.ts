// What a sheep's own moments in a machine (the first frame a beat of that machine's move comes:
// grown, puffed out, put down) need from ./index.ts. Each machine's are in its own file
// (./needle.ts, ./spray.ts, ./rollers.ts).
import type { Tune } from '../../config/tune';
import type { SheepHandle } from '../../sheep/index';
import type { Sheep } from '../../sheep/sim';
import type { Level3Fx } from '../acts/fx';
import type { ActName } from '../acts/timeline';

/** Where a sheep on the line is drawn (its feet), and which sheep of the sim it is. */
export interface Placed {
  x: number;
  y: number;
  z: number;
  sim: number;
}

export interface MomentKit<R extends Placed> {
  tune: Tune;
  fx: Level3Fx;
  sheep: SheepHandle;
  /** Where its star goes: over the top of its head (or coat). */
  starOver(r: R): number;
  /** Round its middle (only its length is wanted here), or null when it cannot be told. */
  round(r: R, s: Sheep): { length: number } | null;
}

/** The first frame past this beat of a machine's move (it was before it last frame). */
export type FirstAt = (act: ActName, beat: string) => boolean;

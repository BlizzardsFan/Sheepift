// A spot a sheep is about to hop onto (its place at a trough, under a bottle of milk): the free sheep that
// stand in it hop a step off it first (sim.startle, as the first level's sheep hop out of a hole cut
// under them), and it waits for them, `most` seconds at the longest; then it hops in all the same.
// Without this one hopped in onto another that stood there, and was fixed there inside it (sim.pin).
// Plain numbers; who is in whose way is told by what they fill as they are drawn (the first level's
// outlines, as the sim keeps them off each other).
import type { Tune } from '../config/tune';
import type { Stage } from '../level1/api';
import { outlineOf } from '../level1/stages';
import { outlineGap, placeOutline } from '../sheep/outline';
import type { Outline, Placed } from '../sheep/outline';
import type { Sheep, SheepSim } from '../sheep/sim';
import { SIM_STEP, layersOf } from '../sheep/sim';

export interface RoomDeps {
  sim: () => SheepSim;
  tune: Tune;
  stageOf: (id: number) => Stage;
  /** May it be moved off (nothing has it: no trough, block, cart, walk, hand)? */
  free: (id: number) => boolean;
}

export interface MakeRoom {
  /**
   * Is there room for `id` at `at` now, or has it waited long enough? If not, the free ones in the
   * way are made to step off. Asked every step while it waits to hop there.
   */
  ready(id: number, at: { x: number; z: number; heading: number }): boolean;
  /** It hops (or is gone): its wait is over. */
  done(id: number): void;
  /** The free sheep that stand where `id` would, at `at`. */
  inWay(id: number, at: { x: number; z: number; heading: number }): number[];
}

/** In each other no deeper than this (m) is room enough (the host waits for as much: ../host/index.ts). */
export const ROOM = -0.1;
/** It waits so long at most (s); one in the way is shooed again every so often (s). */
const MOST = 2.5;
const AGAIN = 0.6;
/** It hops this much further than it is in the way (m), so far at least and at most. */
const SPARE = 0.4;
const NEAR_HOP = 0.8;
const FAR_HOP = 2.4;
/** Others further off than this (m, middle to middle) are never in the way. */
const REACH = 5;

export function createMakeRoom(deps: RoomDeps): MakeRoom {
  /** When each began to wait and last asked (sim seconds), and when each in the way was last shooed. */
  const waited = new Map<number, { from: number; last: number }>();
  const shooed = new Map<number, number>();
  const now = (): number => deps.sim().stats.steps * SIM_STEP;
  const outlines = new Map<Stage, Outline | undefined>();
  const outline = (s: Readonly<Sheep>): Outline | undefined => {
    const st = deps.stageOf(s.id);
    if (!outlines.has(st)) outlines.set(st, outlineOf(deps.tune, st));
    return outlines.get(st);
  };
  const placed = (s: Readonly<Sheep>, x = s.x, z = s.z, heading = s.heading): Placed | null => {
    const o = outline(s);
    return o ? placeOutline(o, x, z, heading, s.scale, layersOf(s)) : null;
  };

  const inWay = (id: number, at: { x: number; z: number; heading: number }): number[] => {
    const sim = deps.sim();
    const me = sim.get(id);
    const mine = me && placed(me, at.x, at.z, at.heading);
    if (!mine) return [];
    const out: number[] = [];
    for (const o of sim.sheep) {
      if (o.id === id || o.held || Math.abs(o.x - at.x) > REACH || Math.abs(o.z - at.z) > REACH) continue;
      const theirs = placed(o);
      if (theirs && outlineGap(mine, theirs) < ROOM && deps.free(o.id)) out.push(o.id);
    }
    return out;
  };

  /** Hop `o` off the spot: straight away from it, as far as it is in the way and a little more. */
  const shoo = (o: Readonly<Sheep>, mine: Placed, at: { x: number; z: number; heading: number }): void => {
    const sim = deps.sim();
    const theirs = placed(o);
    if (!theirs) return;
    let dx = o.x - at.x;
    let dz = o.z - at.z;
    const d = Math.hypot(dx, dz);
    // (right where it hops to: off to its side)
    if (d < 1e-3) [dx, dz] = [Math.cos(at.heading), -Math.sin(at.heading)];
    const far = Math.min(FAR_HOP, Math.max(NEAR_HOP, -outlineGap(mine, theirs) + SPARE));
    // (no room that far that way: the small hop of a startled sheep, the rest it is pushed)
    if (!sim.startle(o.id, dx, dz, far)) sim.startle(o.id, dx, dz);
    shooed.set(o.id, now());
  };

  return {
    ready(id, at) {
      const sim = deps.sim();
      const me = sim.get(id);
      const mine = me && placed(me, at.x, at.z, at.heading);
      if (!mine) return true;
      const t = now();
      // (a wait that was left off a while ago begins again)
      const w = waited.get(id);
      const from = w && t - w.last < AGAIN ? w.from : t;
      waited.set(id, { from, last: t });
      const ways = inWay(id, at);
      if (ways.length === 0 || t - from > MOST) return true;
      for (const other of ways) {
        if (t - (shooed.get(other) ?? -Infinity) < AGAIN) continue;
        const o = sim.get(other);
        if (o && o.state !== 'Jump') shoo(o, mine, at);
      }
      return false;
    },
    done(id) {
      waited.delete(id);
    },
    inWay,
  };
}

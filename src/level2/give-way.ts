// Sheep of the second level that are on their way somewhere slow down for another that walks right
// before them. Here every walk a sheep is sent on is quick (to a place at a trough, to its line, to
// the patch it waits in), and the sim has one on its way hardly brake for another
// (../sheep/sim.ts: it is to get there, past those that stand about): two that came at each other,
// or across each other's way, had no time to go by and walked into each other.
//
// Nothing of the sim is changed: each step, the pace of the trip a sheep is on (sim.trip) is set to
// less than whoever sent it asked for, the more squarely another walking sheep is before it and the
// less air there is between the two as they are drawn (the first level's outlines), and back to
// what was asked as soon as its way is clear. Where it goes, and who sent it, stay as they are.
// Plain numbers.
import type { Tune } from '../config/tune';
import type { Stage } from '../level1/api';
import { outlineOf } from '../level1/stages';
import { outlineGap, placeOutline } from '../sheep/outline';
import type { Outline, Placed } from '../sheep/outline';
import type { Sheep, SheepSim } from '../sheep/sim';
import { layersOf } from '../sheep/sim';

export interface GiveWayNumbers {
  /** How much it slows down at the most, 0 .. 1 of its pace (0: not at all). */
  most: number;
  /** From this much air between the two (m). */
  from: number;
}

export interface GiveWayDeps {
  sim: () => SheepSim;
  tune: Tune;
  stageOf: (id: number) => Stage;
  num: () => GiveWayNumbers;
}

export interface GiveWay {
  /** Once a frame, after everything that sends sheep somewhere and before the sim. */
  step(): void;
  reset(): void;
}

/** Another counts as before it from this far to the side of straight ahead (the cosine of the angle). */
const AHEAD = 0.5;
/** Its pace is set anew only when it changes by this share of what was asked. */
const STEP = 0.03;

/** How much of its pace a sheep keeps with another `ahead` (1: straight before it) and `gap` m of air between them. */
export function paceLeft(n: GiveWayNumbers, ahead: number, gap: number): number {
  if (!(n.most > 0) || !(n.from > 0) || ahead <= AHEAD || gap >= n.from) return 1;
  return 1 - Math.min(1, n.most) * ahead * Math.min(1, (n.from - gap) / n.from);
}

export function createGiveWay(deps: GiveWayDeps): GiveWay {
  /** The trip each slowed sheep is on, the pace that was asked for it, and the pace it has now. */
  const asked = new Map<number, { x: number; z: number; r: number; pace: number; now: number }>();
  const outlines = new Map<Stage, Outline | undefined>();
  const placed = (s: Readonly<Sheep>): Placed | null => {
    const st = deps.stageOf(s.id);
    if (!outlines.has(st)) outlines.set(st, outlineOf(deps.tune, st));
    const o = outlines.get(st);
    return o ? placeOutline(o, s.x, s.z, s.heading, s.scale, layersOf(s)) : null;
  };

  return {
    step() {
      const sim = deps.sim();
      const n = deps.num();
      const walking = sim.sheep.filter((s) => !s.held && s.state === 'Walk');
      const at = new Map<number, Placed | null>();
      const where = (s: Readonly<Sheep>): Placed | null => {
        if (!at.has(s.id)) at.set(s.id, placed(s));
        return at.get(s.id)!;
      };
      const seen = new Set<number>();
      for (const s of walking) {
        const trip = sim.tripOf(s.id);
        if (!trip || trip.there) continue;
        seen.add(s.id);
        let a = asked.get(s.id);
        // (sent somewhere else, or sent again: what is asked now)
        if (!a || a.x !== trip.x || a.z !== trip.z || a.r !== trip.r || Math.abs(trip.pace - a.now) > 1e-9) {
          a = { x: trip.x, z: trip.z, r: trip.r, pace: trip.pace, now: trip.pace };
          asked.set(s.id, a);
        }
        let left = 1;
        if (n.most > 0) {
          const fx = Math.sin(s.heading);
          const fz = Math.cos(s.heading);
          const mine = where(s);
          for (const o of walking) {
            if (o === s || !mine) continue;
            const dx = o.x - s.x;
            const dz = o.z - s.z;
            const d = Math.hypot(dx, dz);
            // (too far off to be within `from` of it, whatever their sizes)
            if (d > n.from + 4 || d < 1e-6) continue;
            const ahead = (dx * fx + dz * fz) / d;
            if (ahead <= AHEAD) continue;
            const theirs = where(o);
            if (theirs) left = Math.min(left, paceLeft(n, ahead, outlineGap(mine, theirs, n.from)));
          }
        }
        const want = a.pace * left;
        if (Math.abs(want - a.now) < STEP * a.pace && !(left === 1 && a.now !== a.pace)) continue;
        if (sim.trip(s.id, { x: a.x, z: a.z, r: a.r, pace: want })) a.now = want;
      }
      for (const id of [...asked.keys()]) {
        if (seen.has(id)) continue;
        // (standing a moment on its way, not walking: at the pace that was asked when it goes on)
        const a = asked.get(id)!;
        const trip = sim.tripOf(id);
        if (trip && !trip.there && trip.x === a.x && trip.z === a.z && trip.r === a.r && Math.abs(trip.pace - a.now) < 1e-9 && a.now !== a.pace) sim.trip(id, { x: a.x, z: a.z, r: a.r, pace: a.pace });
        asked.delete(id);
      }
    },
    reset() {
      asked.clear();
    },
  };
}

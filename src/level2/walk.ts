// A sheep sent somewhere on the second level's map a leg at a time (no three.js): it walks to a
// spot (the sim's trip), or makes a small hop to one (up on to a thing, or in small hops by way of
// another spot), then the next leg, and when the last is done whatever sent it is told. Taken by
// the hand on the way, or sent on another way by something else, it is let be and the sender is
// told it is lost.
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';

/** One leg: walk to (x, z), or hop there (`hop`), so high over so long; with `via`, in small hops by way of that spot. */
export interface Leg {
  x: number;
  z: number;
  hop?: boolean;
  via?: { x: number; z: number };
  /**
   * For a walk: this near its spot it is there (m; default THERE). A sheep turns no tighter than
   * about a metre: at a spot it only has to be near (a thing's door, where it turns round and hops
   * on from wherever it stands), a wider one saves it going round and round to get onto it.
   */
  r?: number;
  /** For a hop: the height of its feet where it lands, how high the arc goes over that, seconds. */
  y?: number;
  height?: number;
  time?: number;
}

export interface Walker {
  station: Station;
  /** Send a sheep along these legs at `pace` times its stroll; `done` when the last is done, `lost` if the hand takes it on the way. */
  go(id: number, legs: Leg[], pace: number, done?: () => void, lost?: () => void): void;
  /** Is it on its way? */
  has(id: number): boolean;
  /** Is any sheep on its way within `r` metres of (x, z)? */
  near(x: number, z: number, r: number): boolean;
  step(dt: number): void;
}

/** Close enough to a walk leg's spot (m); to one it hops on from, this near (others waiting by it may be in the way). */
const THERE = 0.5;
const THERE_HOP = 1.5;
/** Stuck this near to the spot it hops on from, it hops from where it is. */
const HOP_STUCK = 2.5;
/** A sheep that has come no nearer than this (m) for STALL seconds goes on to its next leg anyway (or sets off afresh before a hop). */
const BETTER = 0.05;
const STALL = 3;
/**
 * Still turning round to face its way (more than this off it, rad: a sheep turns round where it
 * stands, little by little, before it walks off) is not being held up; but no longer than TURN_MOST s.
 */
const FACING = 0.6;
const TURN_MOST = 6;
/**
 * ... unless it has been pushed this far (m) meanwhile, up against another (no more air than
 * PRESSED m between them): then it keeps at it, up to STALL_MOST s in all. (Going round and round
 * its spot, too near to turn onto it, is not being pushed: it goes on as stuck.)
 */
const JOSTLED = 0.3;
const PRESSED = 0.1;
const STALL_MOST = 15;
/** A small hop by default: this high, so long (a step's hop, not a flight). */
const HOP_HIGH = 0.35;
const HOP_TIME = 0.35;
/** Through a gap: hops no longer than this (m), this high, so long each. */
const STEP_LONG = 1.2;
const STEP_HIGH = 0.3;
const STEP_TIME = 0.3;

/** The spots of a run of small hops from `a` to `b` by way of `via`, none longer than `most`. */
export function hopSteps(a: { x: number; z: number }, via: { x: number; z: number }, b: { x: number; z: number }, most = STEP_LONG): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const [p, q] of [
    [a, via],
    [via, b],
  ] as const) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / most - 1e-9));
    for (let k = 1; k <= n; k++) out.push({ x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n });
  }
  return out;
}

interface Going {
  legs: Leg[];
  i: number;
  pace: number;
  done?: () => void;
  lost?: () => void;
  best: number;
  stall: number;
  /** Seconds it has stood turning round to its way, on this leg. */
  turned: number;
  /** Where it was when it last came no nearer, and seconds since it came nearer at all. */
  ax: number;
  az: number;
  long: number;
}

export function createWalker(deps: { sim: () => SheepSim; stations: StationHost }): Walker {
  const going = new Map<number, Going>();
  /** The sheep it is letting out of its own hop now (that is no loss). */
  let letting: number | null = null;

  const station: Station = {
    name: 'walk',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    lost(id) {
      // (only the hand taking it is a loss; its own hops end here too)
      if (id === letting || deps.stations.has(id) || !deps.sim().get(id)?.held) return;
      const g = going.get(id);
      going.delete(id);
      g?.lost?.();
    },
  };

  return {
    station,
    go(id, legs, pace, done, lost) {
      const was = going.get(id);
      going.set(id, { legs, i: 0, pace, done, lost, best: Infinity, stall: 0, turned: 0, ax: NaN, az: NaN, long: 0 });
      // (on its way for another sender still: that one is told it is lost to it)
      if (was && was.lost !== lost) was.lost?.();
    },
    has: (id) => going.has(id),
    near(x, z, r) {
      const sim = deps.sim();
      for (const id of going.keys()) {
        const s = sim.get(id);
        if (s && Math.hypot(s.x - x, s.z - z) < r) return true;
      }
      return false;
    },
    step(dt) {
      const sim = deps.sim();
      for (const [id, g] of [...going]) {
        const s = sim.get(id);
        // (still in the air from a hop, or being let out of something)
        if (s && (deps.stations.has(id) || deps.stations.flying(id))) continue;
        // gone, or in the hand
        if (!s || s.held) {
          going.delete(id);
          if (s) sim.trip(id, null);
          g.lost?.();
          continue;
        }
        const leg = g.legs[g.i];
        if (!leg) {
          going.delete(id);
          sim.trip(id, null);
          g.done?.();
          continue;
        }
        const d = Math.hypot(leg.x - s.x, leg.z - s.z);
        if (leg.hop) {
          sim.trip(id, null);
          if (deps.stations.seize(id, station)) {
            const heading = Math.atan2(leg.x - s.x, leg.z - s.z);
            const last = { x: leg.x, z: leg.z, y: leg.y, height: leg.height ?? HOP_HIGH, time: leg.time ?? HOP_TIME, heading };
            // through a gap: small hops one after another, let go after the last
            const steps = leg.via ? hopSteps(s, leg.via, leg) : [];
            const next = (k: number): void => {
              if (k >= steps.length - 1) {
                letting = id;
                deps.stations.letOut(id, steps.length > 0 ? { ...last, height: STEP_HIGH, time: STEP_TIME } : last);
                letting = null;
                return;
              }
              deps.stations.hop(id, { x: steps[k].x, z: steps[k].z, height: STEP_HIGH, time: STEP_TIME, heading, then: () => next(k + 1) });
            };
            next(0);
          }
          g.i++;
          g.best = Infinity;
          g.stall = 0;
          g.turned = 0;
          continue;
        }
        const hopNext = !!g.legs[g.i + 1]?.hop;
        // (the sim has it there: kept from its spot by those in its way, this is as near as it gets)
        const over = sim.tripOf(id);
        const stopped = !!over?.there && Math.abs(over.x - leg.x) < 1e-3 && Math.abs(over.z - leg.z) < 1e-3;
        if (stopped || d < (hopNext ? THERE_HOP : (leg.r ?? THERE))) {
          g.i++;
          g.best = Infinity;
          g.stall = 0;
          g.turned = 0;
          continue;
        }
        // (facing away from its way still, it is turning round, not held up)
        const way = sim.wayOf(id) ?? leg;
        const to = Math.atan2(way.x - s.x, way.z - s.z) - s.heading;
        const off = Math.abs(Math.atan2(Math.sin(to), Math.cos(to)));
        const turning = off > FACING && (g.turned += dt) < TURN_MOST;
        if (d < g.best - BETTER) {
          g.best = d;
          g.stall = 0;
          g.long = 0;
          g.ax = s.x;
          g.az = s.z;
        } else if (turning) {
          // (turning round where it stands: not held up)
        } else if ((g.long += dt) < STALL_MOST && Math.hypot(s.x - g.ax, s.z - g.az) > JOSTLED && sim.roomFor(id, s.x, s.z, s.heading) < PRESSED) {
          // (pushed about among the others but not stuck: it keeps at it)
          g.stall = 0;
          g.ax = s.x;
          g.az = s.z;
        } else if ((g.stall += dt) > STALL) {
          g.best = Infinity;
          g.stall = 0;
          g.turned = 0;
          g.long = 0;
          // stuck (pushed about by the others): on with the next leg, unless that is a hop (it is
          // never let fly further than a step), then it sets off for this spot afresh
          if (!hopNext || d < HOP_STUCK) {
            g.i++;
            continue;
          }
          sim.trip(id, null);
        }
        const trip = sim.tripOf(id);
        if (!trip || Math.abs(trip.x - leg.x) > 1e-3 || Math.abs(trip.z - leg.z) > 1e-3) sim.trip(id, { x: leg.x, z: leg.z, r: (leg.r ?? THERE) * 0.6, pace: g.pace });
      }
    },
  };
}

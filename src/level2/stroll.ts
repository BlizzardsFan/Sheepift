// The sheep in full wool where the wool cart is (./vacuum.ts; no three.js): nobody calls them
// anywhere and they wait in no line. They stroll: each stays about where it is for `rest` s (half
// as long to half as long again), then ambles to another spot of the floor it may stroll on
// (deps.spot), at `pace` times its stroll, and stays about there. One that comes by the cart on
// its way is caught there; nothing here sends it to the cart.
// A sheep that is no longer one of them (hungry and gone to eat, caught, in the hand) is let be.
import type { SheepSim } from '../sheep/sim';
import { mulberry32 } from '../world/layout';

export interface StrollNumbers {
  rest: number;
  pace: number;
}

export interface StrollDeps {
  num: () => StrollNumbers;
  sim: () => SheepSim;
  /** Those that stroll now: in full wool, on the floor, nobody else's. */
  who: () => readonly { id: number }[];
  /** A spot for this sheep to amble to, from two numbers 0 .. 1 (null: none there; it stays a while longer). */
  spot: (u: number, v: number, id: number) => { x: number; z: number } | null;
}

export interface Stroll {
  /** Those on their way to a spot now. */
  readonly going: readonly number[];
  step(dt: number): void;
  reset(): void;
}

/**
 * Which cart's patch a sheep ambles to next, from a number 0 .. 1, and how far across that patch
 * (0 .. 1): any cart's (`pick` 0), or the patch of the cart whose funnel (`carts`: where each
 * one's is) is nearest to where the sheep is (`pick` 1: with the carts far from each other, one
 * that came off a trough does not set off across the whole field for another trough's cart).
 * -1 with no cart.
 */
export function strollPatch(carts: readonly { x: number; z: number }[], u: number, pick: number, at?: { x: number; z: number }): { k: number; across: number } {
  const n = carts.length;
  const any = Math.min(n - 1, Math.floor(u * n));
  const across = u * n - any;
  if (n === 0 || pick < 1 || !at) return { k: any, across };
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.hypot(carts[i].x - at.x, carts[i].z - at.z) < Math.hypot(carts[k].x - at.x, carts[k].z - at.z)) k = i;
  return { k, across };
}

/** This near its spot it is there (m). */
const THERE = 1.5;
/** On its way longer than this (s), held up, it stays where it has got to. */
const MOST = 40;

export function createStroll(deps: StrollDeps, seed = 1): Stroll {
  const rnd = mulberry32(seed * 2654435761 + 97);
  /** For each: when it next sets off (clock), or where it is going. */
  const all = new Map<number, { at: number; to: { x: number; z: number } | null }>();
  let clock = 0;
  let lastSim: SheepSim | null = null;
  const pause = (n: StrollNumbers): number => clock + n.rest * (0.5 + rnd());
  return {
    get going() {
      return [...all].filter(([, o]) => o.to).map(([id]) => id);
    },
    step(dt) {
      const sim = deps.sim();
      if (lastSim && sim !== lastSim) all.clear();
      lastSim = sim;
      clock += dt;
      const n = deps.num();
      const who = deps.who();
      const now = new Set(who.map((s) => s.id));
      for (const id of [...all.keys()]) if (!now.has(id)) all.delete(id);
      for (const { id } of who) {
        let o = all.get(id);
        // (the first time: any moment of a rest, so that they do not all set off at once)
        if (!o) all.set(id, (o = { at: clock + n.rest * 1.5 * rnd(), to: null }));
        if (o.to) {
          const trip = sim.tripOf(id);
          const mine = trip !== null && Math.abs(trip.x - o.to.x) < 1e-3 && Math.abs(trip.z - o.to.z) < 1e-3;
          if (mine && !trip.there && trip.t < MOST) continue;
          // (there, or held up too long: free where it is; sent elsewhere by another: that one's)
          if (mine) sim.trip(id, null);
          o.to = null;
          o.at = pause(n);
          continue;
        }
        if (clock < o.at) continue;
        const to = deps.spot(rnd(), rnd(), id);
        if (!to || !sim.trip(id, { x: to.x, z: to.z, r: THERE, pace: n.pace })) {
          o.at = clock + 1;
          continue;
        }
        sim.setHome(id, to.x, to.z);
        o.to = to;
      }
    },
    reset() {
      all.clear();
    },
  };
}

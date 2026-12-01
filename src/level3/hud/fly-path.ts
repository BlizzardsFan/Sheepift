// What flies from the gate to the tags as a truck drives out (./fly.ts), as plain numbers: how a
// load is shared out over the things that fly, and where one is along its way. The way is the first
// level's puff of wool flying to its counter (src/wool/sim.ts): slow off, fast in (t^ease), up in an
// arc first and then across, rolling as it goes.
//
// No three.js, no DOM (tests/level3-bank-fly.test.ts).

/**
 * `amount` shared out over at most `most` things that fly, the first ones taking one more when it
 * does not go evenly; each at least 1. Nothing for nothing.
 */
export function splitWorth(amount: number, most: number): number[] {
  const n = Math.min(Math.max(0, Math.floor(amount)), Math.max(1, Math.floor(most)));
  if (n <= 0) return [];
  const each = Math.floor(amount / n);
  const more = Math.round(amount) - each * n;
  return Array.from({ length: n }, (_, i) => each + (i < more ? 1 : 0));
}

export interface FlyShape {
  /** Seconds it takes to pop out at the gate before it sets off. */
  pop: number;
  /** Seconds on its way. */
  time: number;
  /** Slow off, fast in: the share of the way gone is (share of the time)^ease. */
  ease: number;
  /** How far up the arc goes at its middle, a share of the way's length. */
  arc: number;
  /** Turns it rolls through on its way. */
  spin: number;
}

/** Where one is (`age` s after it set out): its share of the way, how far up off the line (a share of the length), its turn, its size (a share: 0 at the gate's first frame, 1 there, `end` share at the tag). */
export interface FlyAt {
  way: number;
  lift: number;
  turn: number;
  size: number;
  /** It has got there. */
  done: boolean;
}

/** Overshoot of the pop at the gate (the first level's backOut). */
const backOut = (t: number, s = 1.70158): number => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

export function flyAt(age: number, f: FlyShape, end: number): FlyAt {
  if (age < f.pop) {
    const u = Math.max(0, age) / Math.max(1e-3, f.pop);
    return { way: 0, lift: 0, turn: 0, size: Math.max(0, backOut(u)), done: false };
  }
  const t = Math.min(1, (age - f.pop) / Math.max(1e-3, f.time));
  const e = t ** Math.max(0.01, f.ease);
  // (the arc runs a little ahead of the way along the line: up first, then across)
  const a = t ** (0.5 + 0.5 * Math.max(0.01, f.ease));
  return { way: e, lift: f.arc * 4 * a * (1 - a), turn: f.spin * 2 * Math.PI * e, size: 1 + (end - 1) * e, done: t >= 1 };
}

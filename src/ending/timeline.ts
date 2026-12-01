// The ending's beats in time, and its clock (plain numbers: tests/ending-timeline.test.ts). Every
// beat begins at a time of its own from tune `ending.*`, so each can be moved by itself. A click or
// a key never hurries it: it plays at its own pace (skip() is the tests' and the dev tools' way
// only, `rush` times as fast up to the numbers, then all of them at once). From there it waits:
// the wind has no time of its own (`windAt` is never until the player asks for the title,
// src/ending/index.ts, and that moment from then on), and the ending's second runs on meanwhile.

/** The beats, in the order they begin. */
export const BEATS = ['stop', 'push', 'pop', 'jump', 'break', 'rise', 'tally', 'wind', 'done'] as const;
export type BeatName = (typeof BEATS)[number];

export interface TimelineNumbers {
  pushAt: number;
  popAt: number;
  jumpEarliest: number;
  breakAt: number;
  riseAt: number;
  tallyAt: number;
  tallyAllIn: number;
  windAt: number;
  windCover: number;
  rush: number;
}

/** When each beat begins, seconds from the start (`done`: the picture is all cloud, the title comes). */
export function beatTimes(n: TimelineNumbers): Record<BeatName, number> {
  return {
    stop: 0,
    push: n.pushAt,
    pop: n.popAt,
    jump: n.jumpEarliest,
    break: n.breakAt,
    rise: n.riseAt,
    tally: n.tallyAt,
    wind: n.windAt,
    done: Math.max(n.windAt, n.windCover),
  };
}

/** The beats that have begun by t (in order). */
export function beatsBy(n: TimelineNumbers, t: number): BeatName[] {
  const at = beatTimes(n);
  return BEATS.filter((b) => at[b] <= t);
}

/**
 * A click or a key at t, with the "back to title" button asked for at askAt (null: not yet): does it
 * ask for that button now? Only once the numbers have all been in askGap s. It is all a press does
 * in the end: nothing goes faster for it.
 */
export function askOnPress(t: number, askAt: number | null, n: { tallyAllIn: number; askGap: number }): boolean {
  return askAt === null && t >= n.tallyAllIn + n.askGap;
}

export interface EndingClock {
  /** Seconds into the ending (what everything is read at). */
  readonly t: number;
  /** Being played faster (asked to, and not at the numbers yet). */
  readonly rushing: boolean;
  /** Real seconds `dt` go by: returns how far the ending went on. */
  advance(dt: number): number;
  /** The tests' and dev tools' hurry (a click or a key does not call it: askOnPress). */
  skip(): void;
}

export function createEndingClock(num: () => TimelineNumbers): EndingClock {
  let t = 0;
  let rush = false;
  return {
    get t() {
      return t;
    },
    get rushing() {
      return rush && t < num().tallyAt;
    },
    advance(dt) {
      const n = num();
      const was = t;
      if (rush && t < n.tallyAt) {
        // (fast up to the numbers, then at their own pace from there)
        const fast = t + dt * n.rush;
        t = fast <= n.tallyAt ? fast : n.tallyAt + (dt - (n.tallyAt - t) / n.rush);
      } else t += dt;
      t = Math.min(t, beatTimes(n).done);
      return t - was;
    },
    skip() {
      const n = num();
      if (t < n.tallyAt) rush = true;
      // the numbers coming in: all of them now
      else if (t < n.tallyAllIn) t = n.tallyAllIn;
    },
  };
}

// How a line that has just been bought comes in (numbers only, no three.js, no DOM; the floor,
// the machines and the sheep all read it, so they come in together). In its yellow frame its belt
// rolls out from the start to the end, the trays coming on as it goes; then its claw and its four
// machines drop in one after the other, in the order a sheep meets them, each landing with a bounce.
// A line already there when the page opens is simply there.
import type { BeltMachine } from './layout';

/** What drops in, in turn, once the belt is out. */
export const APPEAR_ORDER = ['claw', 'needle', 'spray', 'rollers', 'canner'] as const satisfies readonly ('claw' | BeltMachine)[];
export type AppearPart = (typeof APPEAR_ORDER)[number];

/** The seconds of it (tune level3grow.*). */
export interface AppearTimes {
  /** The belt rolling out, start to end. */
  belt: number;
  /** From the belt being out to the first drop starting, and from one drop starting to the next. */
  wait: number;
  every: number;
  /** One falling from `high` metres up to where it stands. */
  fall: number;
  high: number;
}

/** The times as tune has them. */
export function appearTimes(tune: { get(path: 'level3grow.belt' | 'level3grow.wait' | 'level3grow.every' | 'level3grow.fall' | 'level3grow.high'): number }): AppearTimes {
  return {
    belt: tune.get('level3grow.belt'),
    wait: tune.get('level3grow.wait'),
    every: tune.get('level3grow.every'),
    fall: tune.get('level3grow.fall'),
    high: tune.get('level3grow.high'),
  };
}

/** Seconds from it being bought until all of it is in. */
export function appearLength(t: AppearTimes): number {
  return t.belt + t.wait + (APPEAR_ORDER.length - 1) * t.every + t.fall;
}

/** How far the belt has rolled out `since` seconds after the line was bought, 0 .. 1 (eased: quick, then settling). */
export function beltOut(since: number, t: AppearTimes): number {
  if (!(since < t.belt)) return 1;
  if (since <= 0) return 0;
  const u = since / t.belt;
  return 1 - (1 - u) ** 3;
}

/**
 * Where a part is `since` seconds after the line was bought: `shown` (false before its drop starts:
 * draw nothing), `up` metres over where it stands (falling faster and faster), and `landed`: seconds
 * since it touched down (below 0 while it is in the air, Infinity for a line that was always there).
 */
export function partDrop(since: number, part: AppearPart, t: AppearTimes): { shown: boolean; up: number; landed: number } {
  if (since === Infinity) return { shown: true, up: 0, landed: Infinity };
  const k = APPEAR_ORDER.indexOf(part);
  const start = t.belt + t.wait + k * t.every;
  const into = since - start;
  if (into < 0) return { shown: false, up: t.high, landed: into - t.fall };
  if (into >= t.fall - 1e-9) return { shown: true, up: 0, landed: Math.max(0, into - t.fall) };
  const u = into / Math.max(1e-6, t.fall);
  return { shown: true, up: t.high * (1 - u * u), landed: into - t.fall };
}

/** All of it at once, 0 .. 1 (1: all in; for a line that was always there, 1). */
export function lineAppear(since: number, t: AppearTimes): number {
  if (since === Infinity) return 1;
  return Math.max(0, Math.min(1, since / Math.max(1e-6, appearLength(t))));
}

/**
 * Keeps when each line was bought, on the line's own clock (state.time): show it every frame the
 * lines as they are; `since(i)` is then the seconds since line i was bought, Infinity for one there
 * from the first look (or not bought: then -Infinity). Every reader makes its own; they agree, as
 * they read the same state.
 */
export function createAppearClock(): { see(state: { time: number; lines: readonly { built: boolean }[] }): void; since(line: number): number } {
  const at: number[] = [];
  let now = 0;
  let first = true;
  return {
    see(state) {
      now = state.time;
      state.lines.forEach((l, i) => {
        if (!l.built) at[i] = NaN;
        else if (at[i] === undefined || Number.isNaN(at[i])) at[i] = first ? -Infinity : now;
      });
      first = false;
    },
    since(line) {
      const a = at[line];
      if (a === undefined || Number.isNaN(a)) return -Infinity;
      return a === -Infinity ? Infinity : Math.max(0, now - a);
    },
  };
}

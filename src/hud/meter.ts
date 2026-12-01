// The number on the counter, shown the way a mechanical meter shows it: every digit is a wheel,
// and the number goes up one step at a time with the wheels rolling. Plain numbers, no three.js
// and no DOM (tests/hud-meter.test.ts).

/** A wheel face with nothing on it: a leading place that is not in use yet. */
export const BLANK = -1;

export interface Wheel {
  /** The face that is leaving (0..9 or BLANK). */
  from: number;
  /** The face that is coming in from below. With `roll` 0 only `from` shows. */
  to: number;
  /** 0..1: how far `to` has pushed `from` out. */
  roll: number;
}

export interface Meter {
  /** The number the wheels are on, between the last whole number shown and the next. */
  readonly shown: number;
  /** The number they are rolling towards. */
  readonly target: number;
  /** True when shown === target: nothing is rolling. */
  readonly settled: boolean;
  /** True while the wheels roll back down (the target is below what is shown). */
  readonly falling: boolean;
  /** Set the number to reach: the wheels roll up to it, or back down to a lower one. */
  set(target: number): void;
  /**
   * Roll on for `dt` seconds: at least `rate` steps a second, plus `catchUp` a second for every
   * step the wheels are behind, so a long run never falls far back. Never past the target.
   */
  step(dt: number, rate: number, catchUp: number): void;
}

export function createMeter(start = 0): Meter {
  let shown = Math.max(0, Math.floor(start));
  let target = shown;
  return {
    get shown() {
      return shown;
    },
    get target() {
      return target;
    },
    get settled() {
      return shown === target;
    },
    get falling() {
      return target < shown;
    },
    set(next) {
      target = Math.max(0, Math.floor(next));
    },
    step(dt, rate, catchUp) {
      if (shown === target || !(dt > 0)) return;
      const gap = Math.abs(target - shown);
      const move = (Math.max(rate, 0) + Math.max(catchUp, 0) * gap) * dt;
      shown = target > shown ? Math.min(target, shown + move) : Math.max(target, shown - move);
      // Land exactly on whole numbers.
      if (Math.abs(target - shown) < 1e-6) shown = target;
    },
  };
}

/** How many wheels the number needs: the digits of the number it is rolling up to. */
export function wheelCount(shown: number): number {
  return String(Math.max(0, Math.ceil(shown - 1e-9))).length;
}

/** The face of the wheel at `place` (0 = ones) for the whole number `n`: its digit, or BLANK left of the number. */
function face(n: number, place: number): number {
  const p = 10 ** place;
  if (place > 0 && n < p) return BLANK;
  return Math.floor(n / p) % 10;
}

/**
 * The wheel at `place` (0 = ones, 1 = tens ...) while the meter shows `shown`. The ones wheel
 * rolls all the time; a higher wheel only moves during the one step in which everything to its
 * right goes from 9 to 0, and in step with it.
 */
export function wheelAt(shown: number, place: number, out: Wheel = { from: 0, to: 0, roll: 0 }): Wheel {
  const whole = Math.floor(shown + 1e-9);
  const part = Math.max(0, shown - whole);
  const p = 10 ** place;
  // This wheel turns during this step if the next whole number is a multiple of 10^place.
  const turning = part > 0 && (whole + 1) % p === 0;
  out.from = face(whole, place);
  out.to = turning ? face(whole + 1, place) : out.from;
  out.roll = turning ? part : 0;
  return out;
}

/**
 * The shape of one step of a wheel: the linear `roll` 0..1 becomes a move that starts at once and
 * settles with a small overshoot, so a digit clicks into place instead of sliding evenly.
 */
export function rollEase(roll: number, overshoot = 1.2): number {
  const x = Math.min(1, Math.max(0, roll)) - 1;
  return x * x * ((overshoot + 1) * x + overshoot) + 1;
}

/** The same click into place for a wheel rolling back down (`roll` going from 1 to 0). */
export function rollBackEase(roll: number, overshoot = 1.2): number {
  return 1 - rollEase(1 - roll, overshoot);
}

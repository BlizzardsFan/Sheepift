// The curves the counter moves with. Plain numbers, no three.js and no DOM (tests/hud-juice.test.ts).

export interface Shake {
  /** Turn, radians. */
  turn: number;
  /** Size, 1 = as it is. */
  scale: number;
}

/**
 * The quick shake of something that just changed: it turns left and right fast and swells a
 * little, both dying away over `duration` (the turn with the square of what is left, the swell
 * with the cube, so the swell is gone first). `t` is seconds since it started; before 0 and
 * from `duration` on it is at rest.
 */
export function shake(t: number, duration: number, turn: number, swell: number, out: Shake = { turn: 0, scale: 1 }): Shake {
  if (!(t >= 0) || t >= duration || duration <= 0) {
    out.turn = 0;
    out.scale = 1;
    return out;
  }
  const left = (duration - t) / duration;
  out.turn = turn * Math.sin(40.8 * t) * left * left;
  out.scale = 1 + swell * Math.sin(50.8 * t) * left * left * left;
  return out;
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** 0 -> 1, fast at first: 1 - (1 - t)^power. */
export function powerOut(t: number, power = 2): number {
  return 1 - (1 - clamp01(t)) ** power;
}

/** 0 -> 1 that shoots past 1 and swings back in, like something on a spring. `period`: length of one swing, as a share of the whole. */
export function elasticOut(t: number, period = 0.3): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  return 2 ** (-10 * x) * Math.sin(((x - period / 4) * 2 * Math.PI) / period) + 1;
}

/** 0 -> 1 that goes a little past 1 once and comes back. */
export function backOut(t: number, overshoot = 1.70158): number {
  const x = clamp01(t) - 1;
  return x * x * ((overshoot + 1) * x + overshoot) + 1;
}

/**
 * A size that swells when something arrives and springs back afterwards: `hit()` sends it up to
 * `peak` (over `rise` seconds, from wherever it is), and once it is there it springs back to 1
 * over `back` seconds. Hits that come while it is up keep it up, so a quick run of arrivals holds
 * the number big and lets it go once at the end.
 */
export interface Swell {
  readonly value: number;
  hit(): void;
  step(dt: number, peak: number, rise: number, back: number): number;
}

export function createSwell(): Swell {
  let value = 1;
  /** 'up': on the way to the peak from `from`; 'back': springing back from `from`; 'rest'. */
  let mode: 'rest' | 'up' | 'back' = 'rest';
  let from = 1;
  let t = 0;
  return {
    get value() {
      return value;
    },
    hit() {
      mode = 'up';
      from = value;
      t = 0;
    },
    step(dt, peak, rise, back) {
      if (mode === 'rest') return (value = 1);
      t += dt;
      if (mode === 'up') {
        if (t < rise) return (value = from + (peak - from) * powerOut(t / rise));
        // Carry what is left of this step over into the way back.
        t -= rise;
        mode = 'back';
        from = peak;
      }
      if (t >= back) {
        mode = 'rest';
        return (value = 1);
      }
      return (value = from + (1 - from) * elasticOut(t / back));
    },
  };
}

/**
 * A press that springs back: `hit(amount)` presses it flat by that share at once, and it swings
 * back around 0 like a spring (`freq` swings a second, dying away at `decay` per second).
 * Positive = flatter and wider, negative = taller and thinner.
 */
export interface Press {
  readonly value: number;
  hit(amount: number): void;
  step(dt: number, freq: number, decay: number): number;
}

export function createPress(): Press {
  let amount = 0;
  let t = 0;
  let value = 0;
  return {
    get value() {
      return value;
    },
    hit(next) {
      // A new press on top of what is still swinging, never less than the new one alone.
      amount = Math.max(next, value + next * 0.5);
      t = 0;
      value = amount;
    },
    step(dt, freq, decay) {
      if (amount === 0) return 0;
      t += dt;
      const fade = Math.exp(-decay * t);
      if (fade < 0.002) {
        amount = 0;
        return (value = 0);
      }
      return (value = amount * fade * Math.cos(2 * Math.PI * freq * t));
    },
  };
}

export interface Nope {
  /** Sideways, as a share of `sway` (+ right). */
  x: number;
  /** Turn, radians. */
  turn: number;
}

/**
 * "No": a card shaking its head, left and right at `rate` swings a second and a slight turn with it,
 * dying away (with the square of what is left) over `duration`. `t`: seconds since; before 0 and
 * from `duration` on it is at rest. Pressed again, `t` starts again: it never adds up.
 */
export function nope(t: number, duration: number, sway: number, turn: number, rate: number, out: Nope = { x: 0, turn: 0 }): Nope {
  if (!(t >= 0) || t >= duration || duration <= 0) {
    out.x = 0;
    out.turn = 0;
    return out;
  }
  const left = (duration - t) / duration;
  const swing = Math.sin(2 * Math.PI * rate * t) * left * left;
  out.x = sway * swing;
  out.turn = -turn * swing;
  return out;
}

/** A flash that comes up at once and fades out over `duration`: 1 at `t` = 0 .. `rise`, then down to 0 (pure). */
export function flash(t: number, duration: number, rise = 0.05): number {
  if (!(t >= 0) || t >= duration || duration <= 0) return 0;
  if (t <= rise) return 1;
  const k = (t - rise) / Math.max(1e-6, duration - rise);
  return (1 - k) * (1 - k);
}

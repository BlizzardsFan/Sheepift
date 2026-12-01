// Small pieces of motion shared by the cut, the lifted piece and the paste. Plain numbers
// (tests/cut-motion.test.ts).

export interface Spring {
  /** Where it is and how fast it moves. */
  x: number;
  v: number;
}

/**
 * One step of a damped spring towards `target`. `frequency` in swings per second, `damping`
 * 1 = settles without swinging past, less = overshoots. Stable for any dt (it takes small
 * steps inside).
 */
export function stepSpring(s: Spring, target: number, frequency: number, damping: number, dt: number): void {
  const w = 2 * Math.PI * frequency;
  let left = Math.min(dt, 0.1);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 240);
    s.v += (-w * w * (s.x - target) - 2 * damping * w * s.v) * h;
    s.x += s.v * h;
    left -= h;
  }
}

/**
 * The wobble of a thing that was just poked: it rocks fast and less and less, and swells a
 * little. t = seconds since the poke. Returns the turn (radians, for an amount of 1) and what to
 * multiply the size by (for an amount of 1: up to 2).
 */
export function wobble(t: number, duration: number): { turn: number; swell: number } {
  if (t < 0 || t >= duration) return { turn: 0, swell: 0 };
  const decay = (duration - t) / duration;
  return { turn: Math.sin(40.8 * t) * decay * decay, swell: Math.sin(50.8 * t) * decay * decay * decay };
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Slow start. */
export const easeIn = (t: number): number => t * t * t;
/** Slow end. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
/** Past the end and back (overshoot 0 = easeOut-like, 1.7 = the usual "back"). */
export const easeOutBack = (t: number, overshoot = 1.70158): number => {
  const u = t - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
};

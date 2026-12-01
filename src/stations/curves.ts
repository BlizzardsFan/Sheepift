// The curves the things on the meadow move with. Plain numbers, no three.js (tests/stations-curves.test.ts).

export const clamp01 = (u: number): number => Math.min(1, Math.max(0, u));

/** How a value gets to a key from the one before it. */
export type Way = 'step' | 'line' | 'in' | 'out' | 'both' | 'back';

/** At time t the value is v; `way` is how it gets there from the key before. */
export type Key = readonly [t: number, v: number, way?: Way];

function ease(u: number, way: Way): number {
  switch (way) {
    case 'step':
      return 0;
    case 'line':
      return u;
    case 'in':
      return u * u * u;
    case 'out':
      return 1 - (1 - u) ** 3;
    case 'both':
      return u * u * (3 - 2 * u);
    case 'back': {
      const x = u - 1;
      return x * x * (3.2 * x + 2.2) + 1;
    }
  }
}

/** The value of a row of keys (in order of time) at `t`: held before the first and after the last. */
export function track(t: number, keys: readonly Key[]): number {
  if (keys.length === 0) return 0;
  if (!(t > keys[0][0])) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [at, v, way = 'both'] = keys[i];
    if (t >= at) continue;
    const [from, was] = keys[i - 1];
    return was + (v - was) * ease((t - from) / Math.max(at - from, 1e-6), way);
  }
  return keys[keys.length - 1][1];
}

/** A knock that swings back: `amount` at once, `freq` swings a second, dying away at `decay` a second. Nothing before it. */
export function knock(t: number, amount: number, freq: number, decay: number): number {
  return t >= 0 && t < 60 ? amount * Math.exp(-decay * t) * Math.cos(2 * Math.PI * freq * t) : 0;
}

/** The same begun from rest: it starts at 0 and swings out to about `amount` first. */
export function swing(t: number, amount: number, freq: number, decay: number): number {
  return t >= 0 && t < 60 ? amount * Math.exp(-decay * t) * Math.sin(2 * Math.PI * freq * t) : 0;
}

/** Our bounce (a quick shake that dies away, a swell with it) over `time` seconds: a turn and a size. */
export function bounce(t: number, time: number, turn: number, swell: number): { turn: number; size: number } {
  if (!(t >= 0) || t >= time) return { turn: 0, size: 1 };
  const d = (time - t) / time;
  return { turn: turn * Math.sin(40.8 * t) * d * d, size: 1 + swell * Math.sin(50.8 * t) * d * d * d };
}

/** How wide something is that keeps its volume when it is `tall` times its height. */
export const wide = (tall: number): number => 1 / Math.sqrt(Math.max(0.05, tall));

/** A value that follows another on a spring. */
export interface Spring {
  x: number;
  v: number;
}

export function springTo(s: Spring, to: number, freq: number, damping: number, dt: number): number {
  // (in short steps: a long frame does not throw it)
  const n = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / n;
  const w = 2 * Math.PI * freq;
  for (let i = 0; i < n; i++) {
    s.v += ((to - s.x) * w * w - 2 * damping * w * s.v) * h;
    s.x += s.v * h;
  }
  return s.x;
}

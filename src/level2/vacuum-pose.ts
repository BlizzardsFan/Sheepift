// How a sheep at the wool cart's funnel is drawn, and its wool on the way into the funnel (no
// three.js; ./vacuum-view.ts draws the wool). Everything is counted from the moment the sheep was
// caught, in shares of its time there (./vacuum.ts: PULL_SHARE), and changes none of it.
//
// Caught, the sheep starts: ears up, eyes wide. The cart draws back for a moment and then leans
// into it (cartLean); the sheep is drawn nearer, stretched and leaning towards the funnel, and from
// the first moment its wool goes: bit after bit comes off its back and is drawn out thin into the
// funnel (bitsNow), and the coat on it is thinner by as much, evenly, till it is bare (BARE_BY).
// What has gone in is in the cart's box at once (woolIn): the heap there grows as the coat goes.
// Bare, the sheep springs back up, shivers once and blinks; its time up, it is let go with a
// small hop (the cart's own).
import type { StationPose } from '../host/api';
import { clamp01, swing, track } from '../stations/curves';
import { PULL_SHARE } from './vacuum';

/** Of a sheep's time at a funnel: its wool is all off it by BARE_BY, a bit of it is FLY on its way, and so all of it is in the funnel by IN_BY. */
export const BARE_BY = 0.84;
export const FLY = 0.12;
export const IN_BY = BARE_BY + FLY;
/** A sheep skidding to a fan's funnel rocks this far (rad) this fast (rad/s). */
export const SCRABBLE = { far: 0.14, speed: 34 };
/** A coat goes in this many bits, one after the other. */
export const BITS = 20;

/** The way to the funnel's lip in the sheep's own frame: `ahead` along the way it faces, `left` to its left (a unit vector). */
export interface Toward {
  ahead: number;
  left: number;
}

/** The way from a sheep at (x, z) facing `heading` to (tx, tz), in its own frame. */
export function towardOf(x: number, z: number, heading: number, tx: number, tz: number): Toward {
  const dx = tx - x;
  const dz = tz - z;
  const d = Math.hypot(dx, dz) || 1;
  // (it faces (sin, cos); its left is (cos, -sin))
  return { ahead: (dx * Math.sin(heading) + dz * Math.cos(heading)) / d, left: (dx * Math.cos(heading) - dz * Math.sin(heading)) / d };
}

/**
 * How a sheep with `layers` layers of wool on it is drawn `t` s after it was caught, of `time` s at
 * the funnel. Caught by a fan (`skid`: the share of its time it is drawn nearer in), it skids there
 * as the super wool cart's do (./out/act.ts): braced at first, leaning away, then pulled over
 * onto the funnel, its body rocking from foot to foot as its feet scrabble.
 */
export function suckPose(t: number, time: number, to: Toward, seed: number, layers: number, skid?: number): Partial<StationPose> {
  const pose: Partial<StationPose> = { squash: 0, layers: null, pitch: 0, headDown: 0, headTurn: 0, ears: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0 };
  const u = t / Math.max(time, 1e-6);
  // (it looks at the funnel as far as its neck turns)
  const look = Math.max(-0.9, Math.min(0.9, Math.atan2(to.left, Math.max(0.2, to.ahead))));
  if (u < BARE_BY) {
    // Drawn in: it leans towards the funnel, and its wool goes, evenly; what is left stands out and flutters.
    const pull = clamp01(u / PULL_SHARE);
    const off = u / BARE_BY;
    const buzz = Math.sin(t * 46 + seed * 1.7);
    pose.layers = layers * (1 - off);
    // (a start, pressed down; then pulled long for as long as its wool goes)
    pose.squash = track(off, [[0, 0], [0.08, -0.26, 'out'], [0.24, 0.2], [1, 0.3]]) + 0.03 * buzz;
    pose.pitch = 0.4 * to.ahead * pull;
    pose.roll = -0.4 * to.left * pull;
    if (skid !== undefined) {
      const v = clamp01(u / Math.max(skid, 1e-6));
      const lean = track(v, [[0, 0], [0.3, -0.45, 'out'], [0.8, 1, 'both'], [1, 1]]);
      pose.pitch = 0.5 * to.ahead * lean;
      pose.roll = -0.5 * to.left * lean;
      // (rocked from foot to foot while it skids, dying away as it stops)
      pose.sway = SCRABBLE.far * Math.sin(t * SCRABBLE.speed + seed) * (v < 1 ? Math.sin(Math.PI * v) : 0);
    }
    pose.headTurn = look * pull;
    pose.ears = 0.9;
    pose.wide = 0.6;
    pose.swell = (0.14 * pull + 0.05 * buzz) * (1 - off);
    return pose;
  }
  // Bare: let go of, it springs back up, shivers once and blinks.
  pose.layers = 0;
  const a = t - BARE_BY * time;
  const v = (u - BARE_BY) / (1 - BARE_BY);
  pose.squash = track(v, [[0, 0.3], [0.22, -0.3, 'out'], [0.6, 0.14, 'out'], [1, 0]]);
  const lean = Math.max(0, 1 - v / 0.3);
  pose.pitch = 0.4 * to.ahead * lean;
  pose.roll = -0.4 * to.left * lean;
  pose.sway = swing(a, 0.11, 9, 5);
  pose.headTurn = look * (1 - 0.5 * v);
  pose.headDown = 0.2 * v;
  pose.ears = 1 - 0.7 * v;
  pose.wide = 0.8 * (1 - v);
  pose.shut = a > 0.05 && a < 0.15;
  return pose;
}

/** The share of its wool that is off a sheep `t` s after it was caught, of `time` s at the funnel. */
export function woolOff(t: number, time: number): number {
  return clamp01(t / Math.max(time, 1e-6) / BARE_BY);
}

/** The share of it that is in the cart by then: what came off FLY before. */
export function woolIn(t: number, time: number): number {
  return clamp01((t / Math.max(time, 1e-6) - FLY) / BARE_BY);
}

/** How many of its BITS are in the cart by then. */
export function bitsIn(t: number, time: number): number {
  const u = t / Math.max(time, 1e-6);
  return Math.max(0, Math.min(BITS, Math.floor(((u - FLY) / BARE_BY) * BITS + 1e-9) + 1));
}

/** A bit of wool on its way from its sheep into the funnel, as drawn. */
export interface Bit {
  /** Which of the sheep's bits it is, the first to go first. */
  k: number;
  /** 0: where it lay on the sheep .. 1: in the funnel's mouth. */
  go: number;
  /** Lifted off the sheep on its way, 0 .. 1 of the most it is. */
  lift: number;
  /** Its size against a bit at rest, its length along the way it goes, and its size across. */
  size: number;
  long: number;
  thin: number;
}

/** The bits in the air `t` s after their sheep was caught: each a round tuft as it comes off, then faster and faster, drawn out long and thin as it goes in. */
export function bitsNow(t: number, time: number): Bit[] {
  const u = t / Math.max(time, 1e-6);
  const out: Bit[] = [];
  // (bit k comes off at k / BITS of the way to bare)
  const first = Math.max(0, Math.ceil(((u - FLY) / BARE_BY) * BITS - 1e-9));
  for (let k = first; k < BITS; k++) {
    const v = (u - (k / BITS) * BARE_BY) / FLY;
    if (v < 0) break;
    if (v >= 1) continue;
    out.push({
      k,
      go: v ** 1.6,
      lift: track(v, [[0, 0], [0.35, 1, 'out'], [1, 0.2]]),
      size: track(v, [[0, 0.5], [0.25, 1, 'out'], [1, 0.9]]),
      long: track(v, [[0, 1], [0.3, 1.15], [1, 2.4, 'in']]),
      thin: track(v, [[0, 1], [0.3, 0.95], [1, 0.34, 'in']]),
    });
  }
  return out;
}

/**
 * How a cart holds itself with a sheep `t` s at its funnel, of `time`: `back` > 0 drawn back from
 * its funnel's way (as one about to pull is), < 0 leant into it; both in shares of a full lean.
 * First back, quick; then into it, past where it stays; in it while it draws; upright as the wool is in.
 */
export function cartLean(t: number, time: number): number {
  const u = t / Math.max(time, 1e-6);
  return track(u, [[0, 0], [0.07, 1, 'out'], [0.2, -1.2, 'both'], [0.3, -0.7], [IN_BY, -0.8], [1, 0]]);
}

/** How hard a funnel draws, 0 .. 1, with a sheep `t` s at it of `time` (the wind before it): up at once, down as the wool is in. */
export function drawOf(t: number, time: number): number {
  const u = t / Math.max(time, 1e-6);
  return track(u, [[0, 0.3], [PULL_SHARE, 1, 'out'], [IN_BY, 1], [1, 0.25]]);
}

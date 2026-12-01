// How the trays (and the sheep on them) go from one stop to the next: the rules move them on at an
// even speed (state.beltShift, and each sheep's `s`, `move` 0 .. 1 of the way); they are drawn
// easing off and in: e(m) = m - k·sin(2πm) / 2π, from 1 - k times the even speed to 1 + k times in
// the middle and back (k 0.6: 0.4, 1.6, 0.4), exactly there at the end, never past it. The trays
// (../scene/lines.ts) and the sheep (../sheep) both take it from here, so they stay together.
// Starting off, a tray tips back a little and swings level; stopping, it nods forward.
//
// Plain numbers, no three.js.
import { knock } from '../../stations/curves';

/** Drawn of the way from one stop to the next, `m` of the way in the rules. */
export function shiftEase(m: number, k: number): number {
  if (!(m > 0)) return 0;
  if (m >= 1) return 1;
  return m - (k * Math.sin(2 * Math.PI * m)) / (2 * Math.PI);
}

/** The belts' shift as drawn (metres): from the rules' `shift`, trays `pitch` apart. */
export function drawnShift(shift: number, pitch: number, k: number): number {
  const p = Math.max(1e-6, pitch);
  const base = Math.floor(shift / p) * p;
  return base + shiftEase((shift - base) / p, k) * p;
}

/** How much further on a thing on the belt is drawn than the rules have it, `move` of the way: metres. */
export function shiftAhead(move: number, pitch: number, k: number): number {
  return (shiftEase(move, k) - move) * pitch;
}

/** The numbers of the trays' start and stop (tune level3tray). */
export interface TrayKnocks {
  startTip: number;
  startHz: number;
  startDecay: number;
  stopTip: number;
  stopHz: number;
  stopDecay: number;
}

/** When the belts last set off and last stopped (game seconds), seen from their shift frame by frame. */
export interface BeltWatch {
  see(shift: number, pitch: number, now: number): void;
  startAt: number;
  stopAt: number;
}

export function beltWatch(): BeltWatch {
  let moving = false;
  let last: number | null = null;
  const w: BeltWatch = {
    startAt: -Infinity,
    stopAt: -Infinity,
    see(shift, pitch, now) {
      const frac = (shift % pitch) / pitch;
      // (moving: between two stops; standing: on one)
      const on = last !== null && shift !== last && frac > 1e-6 && frac < 1 - 1e-6;
      if (on && !moving) w.startAt = now;
      if (!on && moving) w.stopAt = now;
      moving = on;
      last = shift;
    },
  };
  return w;
}

/**
 * A tray's tip now (radians about the axis across the belt; positive: its front up, tipped back):
 * back as it sets off, forward as it stops, each swinging level.
 */
export function trayTip(now: number, startAt: number, stopAt: number, n: TrayKnocks): number {
  return knock(now - startAt, n.startTip, n.startHz, n.startDecay) + knock(now - stopAt, -n.stopTip, n.stopHz, n.stopDecay);
}

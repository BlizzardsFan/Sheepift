// A thing landing on the goods belt (plain numbers): as the first level's lamb lands out of the
// house's chimney (stations/house.ts): knocked flat on the first frame and swinging back
// (knock(-0.25, 5 Hz, dying at 11)), and two more little hops, each 24% as high and 42% as long as
// the one before. `t` seconds after it landed; `drop` how far it fell; `fall` how long that took.
import type { Tune } from '../../config/tune';
import { knock } from '../../stations/curves';

/** When a lamb the claw let go landed on each line's first tray (game time), for the tray to be pressed. */
export const TRAY_LANDED = new Map<number, number>();

/** When a machine last hit the sheep on a tray (game time), by trayKey(line, slot): the tray is pressed then. */
export const TRAY_HIT = new Map<number, number>();
export const trayKey = (line: number, slot: number): number => line * 1000 + slot;

/**
 * How far down a tray is pressed `t` seconds after a lamb landed on it: `by` m at once, swinging back
 * (as the first level's stand is pressed by a sheep set on it: knock(-by, 5 Hz, dying at 9)).
 */
export function trayPress(t: number, by: number): number {
  return t >= 0 && t < 1 ? knock(t, -by, 5, 9) : 0;
}

/**
 * A lamb landed `t` seconds ago, pressed `by` (0.24: a quarter lower) and springing back as the first
 * level's sheep do (a spring of `spring` rad/s, damped `damping`): its squash now (negative: pressed).
 */
export function landSquash(t: number, by: number, spring: number, damping: number): number {
  if (!(t >= 0) || t > 1) return 0;
  const wd = spring * Math.sqrt(Math.max(1e-6, 1 - damping * damping));
  return -by * Math.exp(-damping * spring * t) * Math.cos(wd * t);
}

export function landHop(t: number, drop: number, fall: number, amount = 1): { up: number; squash: number } {
  if (!(t >= 0) || t > 2) return { up: 0, squash: 0 };
  const squash = amount * knock(t, -0.25, 5, 11);
  let start = 0;
  let high = drop * 0.24;
  let long = fall * 2 * 0.42;
  for (let k = 0; k < 2; k++) {
    if (t < start + long) {
      const u = (t - start) / long;
      return { up: amount * high * 4 * u * (1 - u), squash };
    }
    start += long;
    high *= 0.24;
    long *= 0.42;
  }
  return { up: 0, squash };
}

/** How a can hops down from where it waits in the canning machine's door onto the goods belt (tune level3actCanner.hop*). */
export interface CanHop {
  /** Seconds it draws back first, and how far (m, back into the door), crouched by `crouch` (below 0). */
  pre: number;
  back: number;
  crouch: number;
  /** Seconds it is in the air, how much higher than a straight line it goes at the top (m), and how stretched. */
  fly: number;
  arc: number;
  stretch: number;
}

/**
 * Where a can is `t` s after it starts down from `from` (z out of the machine, y its bottom) to
 * `to` on the goods belt, and how pressed: it draws back a little into the door, crouched, then goes
 * up and over in an arc, stretched a little, onto the belt. Null from the moment it is down: the
 * belt has it then, and lands it (knocked flat, a little hop: ../scene/goods.ts). Never a jump: each
 * part starts where the last ends.
 */
export function canHopAt(t: number, from: { z: number; y: number }, to: { z: number; y: number }, h: CanHop): { z: number; y: number; squash: number } | null {
  if (!(t >= 0)) return { z: from.z, y: from.y, squash: 0 };
  if (t < h.pre) {
    const k = Math.sin((Math.PI / 2) * (t / Math.max(1e-6, h.pre)));
    return { z: from.z - h.back * k, y: from.y, squash: h.crouch * k };
  }
  const u = (t - h.pre) / Math.max(1e-6, h.fly);
  if (u >= 1) return null;
  // (out of the crouch quickly, stretched over the top, straight again as it comes down)
  const squash = h.crouch * Math.max(0, 1 - u * 4) + h.stretch * Math.sin(Math.PI * u);
  return { z: from.z - h.back + (to.z - (from.z - h.back)) * u, y: from.y + (to.y - from.y) * u + 4 * h.arc * u * (1 - u), squash };
}

/** The whole of a can's hop, seconds (the rules count it on the belt after this). */
export function canHopTime(h: CanHop): number {
  return h.pre + h.fly;
}

/** A can's hop as tune has it now (level3actCanner.hop*). */
export function canHopOf(tune: Tune): CanHop {
  const C = (k: string): number => tune.get(`level3actCanner.${k}` as 'level3actCanner.hopFly');
  return { pre: C('hopPre'), back: C('hopBack'), crouch: C('hopCrouch'), fly: C('hopFly'), arc: C('hopArc'), stretch: C('hopStretch') };
}

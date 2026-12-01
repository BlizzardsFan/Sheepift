// The one time a whole machine moves while it stands on its line: the bounce as its own upgrade is
// bought (a new thing has come). At work only its small parts move, never its body or base.
import { bounce } from '../../stations/curves';
import type { Machine } from './kit';
import { sceneSound } from '../../audio/ui';

/** The level each machine had last frame, and when it last went up. */
const seen = new WeakMap<Machine, { level: number; at: number }>();

/** When the machine's upgrade was last bought (-Infinity: not since it was put down). Call once a frame. */
export function boughtAt(mc: Machine, now: number): number {
  const was = seen.get(mc);
  if (!was) {
    seen.set(mc, { level: mc.level, at: -Infinity });
    return -Infinity;
  }
  if (was.level > 0 && mc.level > was.level) was.at = now;
  if (was.level > 0 && mc.level > was.level) sceneSound('l3-rise');
  was.level = mc.level;
  return was.at;
}

/** Its bounce as its upgrade is bought (level3machines popTime / popTurn / popSwell), none at its work. */
export function boughtBounce(mc: Machine, now: number, num: (k: string) => number): { size: number; turn: number } {
  return bounce(now - boughtAt(mc, now), num('popTime'), num('popTurn'), num('popSwell'));
}

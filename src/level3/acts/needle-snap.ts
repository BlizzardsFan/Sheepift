// The needle at the line's faster speeds (tune level3actNeedle.snap*): the needle in, the whole dose
// pushed in quickly in one go (quicker at the third speed), the needle out at once, and only once it
// is out the lamb grows big in one go. When each of those comes in a go's work (0 .. 1), for the
// needle (../machines/needle.ts) and the lamb (../sheep/needle.ts) alike. At the first speed the
// needle keeps its beats as they are written (three pushes, the lamb growing over them).
//
// Plain numbers, no three.js.
import type { Tune } from '../../config/tune';
import type { Paced } from './paced';
import type { Acts } from './timeline';

/** Whether the needle goes this way at a speed level (snapFrom up). */
export function snapsAt(tune: Tune, level: number): boolean {
  return level >= tune.get('level3actNeedle.snapFrom');
}

/** When things come in a go's work (0 .. 1), at a faster speed. */
export interface SnapTimes {
  /** The needle in (the jab's end, as the beats have it at the line's pace). */
  hit: number;
  /** The dose's push, from and to (all of it in by then). */
  pushFrom: number;
  pushTo: number;
  /** The needle on its way out (on the slow lift, as at the first speed). */
  pullFrom: number;
  /** The needle out of the coat: the lamb grows from here. */
  growAt: number;
}

/** How many frames the dose takes to go in at a speed level (snapPush2, snapPush3). */
export function snapPushFrames(tune: Tune, level: number): number {
  return tune.get(level >= 3 ? 'level3actNeedle.snapPush3' : 'level3actNeedle.snapPush2');
}

/** When the push, the pull and the growing come in a go `secs` long at a speed level (`c`: the needle's clock at that pace). */
export function snapTimes(tune: Tune, acts: Acts, c: Paced, secs: number, level: number): SnapTimes {
  const N = (k: string): number => tune.get(`level3actNeedle.${k}` as 'level3actNeedle.snapPush2');
  const f = (frames: number): number => frames / 60 / Math.max(1e-3, secs);
  const hit = c.when(acts.get('needle').beats.jab?.to ?? 0);
  const pushFrom = hit + f(N('snapPushAfter'));
  const pushTo = pushFrom + f(snapPushFrames(tune, level));
  const pullFrom = pushTo + f(N('snapPullAfter'));
  const growAt = pullFrom + f(N('snapOutFrames'));
  return { hit, pushFrom, pushTo, pullFrom, growAt };
}

/** How much of the dose has gone in at `u` of the work, at a faster speed: none, then all of it over the push (eased in and out). */
export function snapPress(t: SnapTimes, u: number): number {
  if (u <= t.pushFrom) return 0;
  if (u >= t.pushTo) return 1;
  const x = (u - t.pushFrom) / Math.max(1e-9, t.pushTo - t.pushFrom);
  return x * x * (3 - 2 * x);
}

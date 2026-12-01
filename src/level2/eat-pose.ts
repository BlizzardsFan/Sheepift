// How a sheep holds itself while it eats at a trough or drinks at a milk bar (no three.js).
// A sheep that grazes on the meadow puts its muzzle down to the ground a step before its feet;
// at a trough that is right where the trough's wall is, so its head went through it at every
// bite, and a bottle hangs over its head. Here a thing has its sheep (../host/index.ts) and
// says how it stands (Stations.pose):
//   - at a trough its head is over the feed, held the higher the smaller the sheep is (the rim is
//     as high for a small one as for a big one), and it nods at the feed: a bite every BITE s,
//     chewing between; with its meal as good as eaten it is pressed down, swells up tall with its
//     head up, and holds that a moment: then it hops out;
//   - under a bottle its muzzle is at the teat, its head up (the more the smaller it is), and it
//     sucks (first it ducks its head, then puts it up, past the teat and back): pressed down a
//     moment before every sip, a push of the head at the sip; pressed down before it grows it is
//     still; grown, it looks up, hops once where it stands, and then looks about.
// What comes down from a hop is pressed flat as it lands and springs back past its height once
// (as one the meadow takes back is pressed).
import type { StationPose } from '../host/api';
import { knock, swing, track } from '../stations/curves';
import type { Key } from '../stations/curves';

/** Seconds from one bite at the feed to the next; its muzzle is down at the feed BITE_AT s into a bite. */
export const BITE = 1.7;
const BITE_AT = 0.27;
/**
 * The last CHEER s of a meal: pressed down, then up tall (the swell: FED s in, when it is fed), a
 * short hold; and back, should it not hop out yet.
 */
export const CHEER = 0.3;
export const FED = 0.22;
const CHEERS: readonly Key[] = [
  [0, 0],
  [0.1, -0.18, 'out'],
  [FED, 0.22, 'out'],
  [0.3, 0.22, 'line'],
  [0.5, 0, 'back'],
];

/**
 * Seconds since the muzzle of a sheep that has eaten for `t` s last came down at the feed
 * (Infinity: not yet). `own` as for eatPose.
 */
export function sinceBite(t: number, own: number): number {
  const since = (((t + own * BITE - BITE_AT) % BITE) + BITE) % BITE;
  return since <= t ? since : Infinity;
}
/** A sheep of size 1 holds its head this far up from where it carries it (rad), one this much smaller (of 1) this much more; no more than HEAD_UP_MOST. */
const HEAD_UP = 0.1;
const HEAD_UP_BY = 1;
const HEAD_UP_MOST = 0.75;
/** ... and stands up at the front, by this many rad for each 1 it is smaller (0.15 rad for one of size 0.7). */
const REAR_BY = 0.5;
/** A bite: the head so far down from there (rad), the body with it; chewing, so far. */
const BITE_DOWN = 0.2;
const BITE_LEAN = 0.05;
const CHEW_DOWN = 0.06;
/** Come down from a hop: pressed about this much at once, swinging back past its height (so many swings a second, dying away so fast). */
const LAND = -0.3;
const LAND_SWINGS = 3.5;
const LAND_DIES = 6;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** What every pose here sets, so nothing of the hop before it stays. */
const still = (): Partial<StationPose> => ({ y: 0, size: 1, show: true, grab: true, layers: null, tuck: 0, pitch: 0, headDown: 0, headTurn: 0, ears: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0, squash: 0 });

/**
 * A sheep of size `size` that has eaten at a trough for `t` s. `own` is a number 0 .. 1 of its
 * own: two side by side do not nod together. `left`: seconds of its meal left (without: it
 * goes on eating).
 */
export function eatPose(t: number, size: number, own: number, left = Infinity): Partial<StationPose> {
  const small = clamp(1 - size, 0, 0.5);
  const up = clamp(HEAD_UP + HEAD_UP_BY * small, 0, HEAD_UP_MOST);
  if (left < CHEER) {
    // (its meal as good as eaten: no more bites)
    const c = CHEER - left;
    const tall = track(c, CHEERS);
    const pose = still();
    pose.squash = tall;
    pose.pitch = -REAR_BY * small;
    pose.headDown = -up - 1.6 * Math.max(0, tall);
    pose.ears = 3 * Math.max(0, tall);
    return pose;
  }
  // (a bite: up a little, down at the feed, back up, and it chews till the next)
  const a = (t + own * BITE) % BITE;
  const bite = track(a, [
    [0, 0],
    [0.14, -0.4, 'out'],
    [0.27, 1, 'in'],
    [0.4, 1],
    [0.62, 0, 'out'],
  ]);
  const chewing = a > 0.62 ? 1 : 0;
  const pose = still();
  pose.squash = swing(t, LAND, LAND_SWINGS, LAND_DIES) + 0.03 * chewing * Math.sin(a * 30);
  pose.pitch = -REAR_BY * small + BITE_LEAN * Math.max(0, bite);
  pose.headDown = -up + BITE_DOWN * bite + chewing * (CHEW_DOWN + 0.04 * Math.sin(a * 30));
  pose.ears = chewing * 0.2 * Math.sin(a * 15);
  pose.shut = bite > 0.5;
  return pose;
}

/** Under a bottle a sheep of size 1 holds its head this far up (rad), one this much smaller (of 1) this much more; no more than DRINK_UP_MOST. */
const DRINK_UP = 0.2;
const DRINK_UP_BY = 1.1;
const DRINK_UP_MOST = 0.8;
/** ... and stands up at the front by this many rad for each 1 it is smaller. */
const DRINK_REAR_BY = 0.35;
/** It sucks: its head goes so far (rad), so many times a second. */
const SUCK = 0.035;
const SUCK_RATE = 7;
/** Before a sip it is pressed down by this share over PRESS_IN s; the sip taken, that is let go in PRESS_OUT s (and it swells: ./lambs-look.ts). */
const PRESS = -0.16;
const PRESS_IN = 0.22;
const PRESS_OUT = 0.05;
/** At a sip its head pushes up at the teat so much further for GULP s. */
const GULP_BY = 0.14;
const GULP = 0.3;
/** Come down under the bottle, it ducks its head (by REACH_DUCK rad, in REACH_IN s) before it puts it up at the teat, past it and back: REACH s in all. */
const REACH = 0.36;
const REACH_IN = 0.1;
const REACH_DUCK = 0.3;
/** Grown, it stands as it is for JOY_AT s (the pop, and its stop), then hops where it stands: JOY_HIGH m high for a sheep of size 1, over JOY s, and comes down pressed. */
const JOY_AT = 0.26;
const JOY = 0.36;
const JOY_HIGH = 0.55;

/**
 * A sheep of size `size` under a bottle. `how`: drinking (`t` s there, `since` s after its last
 * sip: Infinity before the first, `until` s before its next), pressed down before it grows
 * (still), or grown (`t` s ago).
 */
export function drinkPose(how: 'drink' | 'hold' | 'grown', t: number, since: number, until: number, size: number): Partial<StationPose> {
  const pose = still();
  if (how === 'grown') {
    // (it looks up, proud, hops once for joy, then looks this side and that)
    const u = clamp((t - JOY_AT) / JOY, 0, 1);
    const down = t - JOY_AT - JOY;
    pose.y = JOY_HIGH * size * 4 * u * (1 - u);
    pose.tuck = Math.sin(Math.PI * u);
    // (ducked a moment before it goes up, stretched on its way, pressed as it comes down)
    pose.squash = track(t, [
      [JOY_AT - 0.1, 0],
      [JOY_AT, -0.14, 'out'],
      [JOY_AT + JOY * 0.3, 0.12, 'out'],
      [JOY_AT + JOY, 0, 'in'],
    ]) + knock(down, LAND, 4.5, 11);
    pose.headDown = t < JOY_AT + JOY ? -0.4 : -0.1;
    pose.ears = t < JOY_AT + JOY ? 0.8 : 0.2;
    pose.headTurn = down > 0.15 ? 0.7 * Math.sin((down - 0.15) * 7) : 0;
    return pose;
  }
  const small = clamp(1 - size, 0, 0.5);
  const up = clamp(DRINK_UP + DRINK_UP_BY * small, 0, DRINK_UP_MOST);
  if (how === 'hold') {
    pose.headDown = -up;
    pose.pitch = -DRINK_REAR_BY * small;
    pose.ears = -0.6;
    pose.shut = true;
    return pose;
  }
  const gulp = track(since, [
    [0, 1],
    [GULP * 0.4, 1],
    [GULP, 0, 'out'],
  ]);
  const press = Math.max(clamp(1 - until / PRESS_IN, 0, 1) ** 2, since < PRESS_OUT ? 1 - since / PRESS_OUT : 0);
  // (down from its hop: its head ducks, then goes up at the teat, past it and back)
  const duck = track(t, [
    [0, 0],
    [REACH_IN, 1, 'out'],
    [REACH_IN + 0.1, 0, 'in'],
  ]);
  const raise = track(t, [
    [REACH_IN, 0],
    [REACH, 1, 'back'],
  ]);
  pose.squash = swing(t, LAND, LAND_SWINGS, LAND_DIES) + PRESS * press;
  pose.headDown = REACH_DUCK * duck - raise * (up + GULP_BY * gulp) + SUCK * Math.sin(t * SUCK_RATE * 2 * Math.PI) * (1 - gulp) * raise;
  pose.pitch = (-DRINK_REAR_BY * small - 0.05 * gulp) * raise;
  pose.ears = 0.5 * gulp + 0.12 * Math.sin(t * SUCK_RATE * Math.PI);
  pose.shut = true;
  return pose;
}

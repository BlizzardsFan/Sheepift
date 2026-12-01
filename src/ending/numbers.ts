// The ending's numbers out of tune `ending.*` (plain: tests read them as the page does). Every
// time after 3 s is read through `stretch`: the busy middle (3 .. 8 s) made longer or shorter by
// one slider, all that comes after it moved by as much; the moves themselves keep their speed.
import type { Tune } from '../config/tune';
import type { EndingNumbers } from './plan';
import type { TimelineNumbers } from './timeline';

/** What ./plan.ts, ./timeline.ts and the stage are worked out from. */
export type AllNumbers = EndingNumbers & TimelineNumbers & Record<(typeof KEYS)[number], number>;

/** A time of the 10-second ending, with its 3 .. 8 s stretched `k` times. */
export function stretched(t: number, k: number): number {
  if (t <= 3) return t;
  if (t <= 8) return 3 + (t - 3) * k;
  return t + 5 * (k - 1);
}

/** The ones that are times (read through stretch); the rest are as they are. */
const TIMES = new Set<string>([
  'stopTime', 'pushAt', 'pullAt', 'riseAt', 'popAt', 'jumpEarliest', 'lateJoin', 'chimneyFirst', 'chewFrom', 'chewTo', 'chewBite1', 'chewBite2', 'chewBite3', 'chewBite4', 'chewBreak',
  'bounceAt', 'bounceUntil', 'ballAt', 'ballUntil', 'leadAt', 'foamAt', 'leaveFrom', 'leaveTo', 'cloneFrom', 'breakAt', 'tallyAt', 'tallyAllIn', 'windAt', 'windCover',
]);

export function endingNumbers(tune: Tune): AllNumbers {
  const k = tune.get('ending.stretch');
  const out: Record<string, number> = {};
  for (const key of KEYS) {
    const v = tune.get(`ending.${key}` as 'ending.popAt');
    out[key] = TIMES.has(key) ? stretched(v, k) : v;
  }
  return out as AllNumbers;
}

/** Every key of the group (as tune.ts has them). */
const KEYS = [
  'stretch', 'stopTime', 'hudFade', 'pushAt', 'pushTime', 'pushNear', 'pushAimX', 'pushAimZ', 'pullAt', 'pullTime', 'holdNear', 'holdAimX', 'holdAimZ', 'panX', 'panZ', 'riseAt', 'riseTime', 'riseNear', 'risePitch',
  'popAt', 'popTime', 'popCurve', 'popSwell', 'popGrow', 'bandTaut', 'bandWide', 'bandThick', 'bandDrop', 'bandKick', 'bandReach', 'bandLie', 'startleHop',
  'jumpEarliest', 'jumpAfterLow', 'jumpAfterHigh', 'jumpApart', 'jumpTime', 'jumpHigh', 'jumpFar', 'lateJoin', 'hopLong', 'hopTime', 'hopHigh', 'paceLow',
  'chimneySheep', 'chimneyFirst', 'chimneyEvery', 'chimneyPopHigh', 'chimneyNextHigh',
  'chewSheep', 'chewFrom', 'chewTo', 'chewBite1', 'chewBite2', 'chewBite3', 'chewBite4', 'chewBreak',
  'bounceSheep', 'bounceAt', 'bounceEvery', 'bounceHigh', 'bounceUntil', 'ballSheep', 'ballAt', 'ballSpeed', 'ballSize', 'ballUntil', 'pitchDeep',
  'pitchWide', 'napSheep', 'foamSheep', 'foamAt', 'foamTime', 'pileLambs', 'sparkSize', 'sparkEvery', 'frothEvery', 'capPop1', 'capPop2', 'leadAt', 'lambEvery', 'leaveSheep', 'leaveFrom', 'leaveTo', 'cloneLambs', 'cloneFrom', 'cloneEvery',
  'breakAt', 'tallyAt', 'tallyAllIn', 'askGap', 'askAfter', 'skyClouds', 'skyFar', 'windAt', 'windTime', 'windCover', 'rush', 'skipAfter', 'devWarm', 'devLead',
] as const;

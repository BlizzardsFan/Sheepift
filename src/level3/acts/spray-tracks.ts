// The channels of the spray's move and the beats on each, in order (the numbers are in tune; ./timeline.ts reads them).
import type { Tune } from '../../config/tune';
import { slowness } from './paced';
import type { KnotSpec } from './paced';
import type { TrackSpec } from './timeline';

export const SPRAY_TRACKS: readonly TrackSpec[] = [
  // its top crouched and leant back before it springs over (1: by crouchBy and backBy; let go at
  // lift, from where ../machines/spray.ts has it on the spring)
  { channel: 'pump', rest: 0, beats: ['press', 'lift'] },
  // leaning over to the sheep (1: as close as reachTop); there and back on the mid lift from each
  // beat's start (../machines/spray.ts)
  { channel: 'reach', rest: 0, beats: ['reach', 'unreach'] },
  // the puffs started, a third each (each is drawn from its own start)
  { channel: 'mist', rest: 0, beats: ['on', 'puff2', 'puff3'] },
  // the tonic down in its bottle, a small step a puff (1: by tonicStep), then filled again
  { channel: 'tonic', rest: 0, beats: ['drop1', 'drop2', 'drop3', 'refill'] },
  // the sheep's eyes shut (1) while it is sprayed, and from when it charges up until its wool is out
  { channel: 'eyes', rest: 0, beats: ['shut', 'open', 'shutAgain', 'openAgain'] },
  // charging up (1: shaking chargeShake, pressed chargeSquash), its coat as it came in
  { channel: 'charge', rest: 0, beats: ['charge'] },
  // pressed (1: by holdSquash) and still before the wool bursts out
  { channel: 'hold', rest: 0, beats: ['hold', 'unhold'] },
  // all the wool out at once, into a ball (its size on the burst spring from this beat's start)
  { channel: 'puff', rest: 0, beats: ['puff'] },
];

/** Where the spray's points come at the third speed (tune level3actSpray.fast*): see ./paced.ts. */
export const SPRAY_KNOTS: readonly KnotSpec[] = [
  { beat: 'press', edge: 'to', fast: 'fastCrouched' },
  { beat: 'reach', edge: 'from', fast: 'fastReach' },
  { beat: 'on', edge: 'from', fast: 'fastPuff1' },
  { beat: 'puff2', edge: 'from', fast: 'fastPuff2' },
  { beat: 'unreach', edge: 'from', fast: 'fastUnreach' },
  { beat: 'unreach', edge: 'to', fast: 'fastWait' },
  { beat: 'charge', edge: 'from', fast: 'fastCharge' },
  { beat: 'hold', edge: 'from', fast: 'fastHold' },
  { beat: 'puff', edge: 'from', fast: 'fastPop' },
  { beat: 'puff', edge: 'to', fast: 'fastPopped' },
];

/** The beats the puffs start at, in order. */
export const PUFF_BEATS = ['on', 'puff2', 'puff3'] as const;

/** How many puffs the spray gives at the line's pace: all three at the first speed, fastPuffs at the third (they do not fit closer). */
export function puffsAt(tune: Tune, pace: number): number {
  const k = slowness(tune, pace);
  return Math.max(1, Math.min(PUFF_BEATS.length, Math.round(PUFF_BEATS.length + (tune.get('level3actSpray.fastPuffs') - PUFF_BEATS.length) * k)));
}

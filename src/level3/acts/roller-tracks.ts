// The channels of the rollers' move and the beats on each, in order (the numbers are in tune; ./timeline.ts reads them).
import type { Tune } from '../../config/tune';
import { pacedOf } from './paced';
import type { KnotSpec, Paced } from './paced';
import { rollGo } from './roll';
import type { Acts, TrackSpec } from './timeline';

export const ROLLER_TRACKS: readonly TrackSpec[] = [
  // how fast the roller turns (1: its speed; it only ever turns the one way)
  { channel: 'spin', rest: 0, beats: ['start', 'stop'] },
  // the wool off the sheep (1: all of it; in level3sheep.rollGoes equal goes: ./roll.ts rollGo)
  { channel: 'shear', rest: 0, beats: ['shear'] },
  // the rings still on the roller fed on into the press once the sheep is bare (1: all of them)
  { channel: 'feed', rest: 0, beats: ['feed'] },
  // the press's lid lifted a little before it comes down (1: lidPre up)
  { channel: 'ready', rest: 0, beats: ['lidUp'] },
  // the lid coming down on the wool in the press (1: down on it, a block)
  { channel: 'press', rest: 0, beats: ['lidDown'] },
  // the press's right wall folding down to be a slide, the pusher pushing the block out onto it,
  // the block sliding down it to the goods belt, and all of them going back (marks: the parts
  // move on the lifts from these moments, ../machines/roller.ts)
  { channel: 'gate', rest: 0, beats: ['gate'] },
  { channel: 'push', rest: 0, beats: ['push'] },
  { channel: 'slide', rest: 0, beats: ['slide'] },
  { channel: 'back', rest: 0, beats: ['back'] },
  // from when the block is on its way out of the press (a mark only: the rules no longer read it)
  { channel: 'chute', rest: 0, beats: ['out'] },
  // (a mark only now: the sheep no longer shakes all the while its wool goes, it shivers once a layer: ../sheep/rollers.ts)
  { channel: 'shake', rest: 0, beats: ['shiver', 'still'] },
];

/**
 * Where the rollers' points come at the third speed (tune level3actRoller.fast*): see ./paced.ts.
 * The goes and the feeding shrink with the line; the press, its wall, the pusher and the slide keep
 * nearly their own length.
 */
export const ROLLER_KNOTS: readonly KnotSpec[] = [
  { beat: 'shear', edge: 'from', fast: 'fastShear' },
  { beat: 'shear', edge: 'to', fast: 'fastSheared' },
  { beat: 'stop', edge: 'from', fast: 'fastStop' },
  { beat: 'lidUp', edge: 'from', fast: 'fastLidUp' },
  { beat: 'lidDown', edge: 'from', fast: 'fastLidDown' },
  { beat: 'lidDown', edge: 'to', fast: 'fastHit' },
  { beat: 'gate', edge: 'from', fast: 'fastGate' },
  { beat: 'push', edge: 'from', fast: 'fastPush' },
  { beat: 'slide', edge: 'from', fast: 'fastSlide' },
  { beat: 'back', edge: 'from', fast: 'fastBack' },
];

/** The rollers' clock at the line's pace now (the goes shrink with the line, the press nearly keeps its length): ../acts/paced.ts. */
export function rollerClock(tune: Tune, acts: Acts, secs: number): Paced {
  const pace = secs / Math.max(1e-3, tune.get('level3.rollersTime'));
  return pacedOf(tune, acts, 'roller', ROLLER_KNOTS, pace, secs);
}

/** Where the rollers are with a sheep's wool (../acts/roll.ts rollGo), the work `done` of the way through at this clock. */
export function rollerGo(acts: Acts, clock: Paced, done: number, goes: number, secs: number): ReturnType<typeof rollGo> {
  const shear = acts.get('roller').beats.shear;
  return rollGo(done, clock.when(shear.from), clock.when(shear.to), goes, secs, { share: acts.num('roller', 'windShare') });
}

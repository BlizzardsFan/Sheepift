// The channels of the needle's move and the beats on each, in order (the numbers are in tune; ./timeline.ts reads them).
import type { KnotSpec } from './paced';
import type { TrackSpec } from './timeline';

export const NEEDLE_TRACKS: readonly TrackSpec[] = [
  // the lamb knowing what is coming: pressed a little, eyes shut (1: by cringeSquash)
  { channel: 'cringe', rest: 0, beats: ['cringe', 'relax'] },
  // the syringe: 0 up, 1 all the way in (to the rump of the sheep under it), below 0 drawn back; at
  // rest where it is pulled out to (so it does not jump as the belt moves on). Pulled out on the
  // slow lift from the pull beat's start (../machines/needle.ts), not by the beat's ease.
  { channel: 'stab', rest: 'pull', beats: ['windUp', 'jab', 'pull'] },
  // the jar crouched for the jab (1: crouchBy lower); it springs back up on the quick lift from the
  // moment the needle is in (../machines/needle.ts)
  { channel: 'crouch', rest: 0, beats: ['crouch', 'uncrouch'] },
  // the dose pushed out of the syringe, in three pushes (1: all of it in the sheep), and back in
  // from the jar
  { channel: 'press', rest: 0, beats: ['push1', 'push2', 'push3', 'unpush'] },
  // how many pushes have gone in (a third each, 0 .. 1): the lamb swells a little and is knocked at each
  { channel: 'goes', rest: 0, beats: ['go1', 'go2', 'go3'] },
  // the jar's liquid one step down (1: by jarStep) as it fills the syringe, then filled again
  { channel: 'jar', rest: 0, beats: ['drop', 'refill'] },
  // about to grow: shivering as the first level's sheep about to grow up (1: all of it), then still
  { channel: 'ripe', rest: 0, beats: ['ripen', 'ripeOff'] },
  // ... and pressed (1: by braceSquash) until it grows
  { channel: 'brace', rest: 0, beats: ['brace', 'unbrace'] },
  // the lamb grown: from the pop beat's start it grows on the mid lift (../sheep/needle.ts)
  { channel: 'grow', rest: 0, beats: ['pop'] },
  // the plaster on its rump: 0 none .. 1 on (not drawn)
  { channel: 'plaster', rest: 0, beats: ['stick'] },
];

/** Where the needle's points come at the third speed (tune level3actNeedle.fast*): see ./paced.ts. */
export const NEEDLE_KNOTS: readonly KnotSpec[] = [
  { beat: 'windUp', edge: 'from', fast: 'fastWindUp' },
  { beat: 'windUp', edge: 'to', fast: 'fastHold' },
  { beat: 'jab', edge: 'from', fast: 'fastJab' },
  { beat: 'jab', edge: 'to', fast: 'fastHit' },
  { beat: 'push1', edge: 'from', fast: 'fastPush1' },
  { beat: 'push2', edge: 'from', fast: 'fastPush2' },
  { beat: 'push3', edge: 'from', fast: 'fastPush3' },
  { beat: 'push3', edge: 'to', fast: 'fastBrace' },
  { beat: 'pop', edge: 'from', fast: 'fastGrow' },
  { beat: 'pop', edge: 'to', fast: 'fastGrown' },
  { beat: 'unpush', edge: 'from', fast: 'fastRefill' },
  { beat: 'unpush', edge: 'to', fast: 'fastRefilled' },
];

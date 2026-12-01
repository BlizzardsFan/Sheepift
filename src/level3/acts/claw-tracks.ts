// The channels of the claw's round and the beats on each, in order (the numbers are in tune; ./timeline.ts reads them).
//
// The claw is a crane: its arm turns on the post, a runner goes along the arm and lets the hand
// down on a cord. The round is level3actClaw.roundTime seconds long, the same at every speed, and
// starts with a lamb in hand, lifted over the trough with the runner in close: it turns over to the
// first tray as the belts bring it, the runner going out over it, lets the lamb down, lets go (the
// moment the rules set it in the tray), winds the cord up, turns back round to its next lamb with
// the runner going over it, waits open there, gets ready (drawn up a little, fingers wide), lets the
// hand down into the heap slowing as it comes to the lamb, shuts on it (a little past and back),
// sinks as its weight comes on and lifts it, slowly at first, the runner coming back in close.
import type { LiftName } from './curves';
import type { TrackSpec } from './timeline';

export const CLAW_TRACKS: readonly TrackSpec[] = [
  // the arm's turn: 1 over the lamb it takes in the trough, 0 over the first tray
  { channel: 'turn', rest: 1, beats: ['over', 'back'] },
  // the arm taken a little further round, away from the tray, before it turns over (radians)
  { channel: 'wind', rest: 0, beats: ['wind', 'unwind'] },
  // the runner: 0 in close, 1 out over the first tray (and with `aim`, over the lamb it takes)
  { channel: 'out', rest: 0, beats: ['out', 'pull'] },
  // the runner over the lamb it takes (from over the tray): 1 there
  { channel: 'aim', rest: 0, beats: ['aim', 'home'] },
  // the cord wound up: 0 as it waits with a lamb, 1 as short as it goes
  { channel: 'reel', rest: 0, beats: ['reel', 'unreel'] },
  // the hand let down into the heap (1: as low as tune level3claw.low; past 1 a little further)
  { channel: 'dig', rest: 0, beats: ['down', 'up'] },
  // the hand let down over the first tray (1: the lamb's feet a little over it)
  { channel: 'lay', rest: 0, beats: ['lower', 'rise'] },
  // the fingers: 1 open, 0 shut on a lamb (past 1: wider; under 0: a little past shut, on it)
  { channel: 'open', rest: 0, beats: ['release', 'relax', 'spread', 'flare', 'narrow', 'squeeze', 'shut'] },
  // the arm tipped up about the post's top, radians, as it gets ready to go down (the hand drawn up with it)
  { channel: 'perk', rest: 0, beats: ['perk', 'unperk'] },
  // the hand drawn short and wide (below 0) or long and thin (over 0), keeping its volume: crouched
  // as it gets ready, long as it drops, flattened on the lamb's back and wobbling back
  { channel: 'stretch', rest: 0, beats: ['crouch', 'reach', 'flat', 'unflat'] },
  // the cord let out a little as the lamb's weight comes onto it (1: by sagBy metres)
  { channel: 'sag', rest: 0, beats: ['sink', 'unsink'] },
  // the lamb pulled long as the fingers shut on it (1: by pinchSquash)
  { channel: 'pinch', rest: 0, beats: ['pinch', 'unpinch'] },
  // the heap pressed in round the hand (1: dentDeep metres)
  { channel: 'dent', rest: 0, beats: ['dent', 'undent'] },
  // the strap coming down on the lamb set down (1: on)
  { channel: 'strap', rest: 0, beats: ['buckle'] },
  // the hand let go of its lamb, lighter: springing up (1: by bobBy) and swinging back
  { channel: 'bob', rest: 0, beats: ['bob'] },
];

/**
 * The beats that rise with one of the lifts (./curves.ts, tune level3curve) and not with their
 * ease: in seconds of the round from where they start, on until the channel's next beat.
 */
export const CLAW_LIFTS: Readonly<Record<string, LiftName>> = {
  unwind: 'steady',
  over: 'steady',
  out: 'steady',
  aim: 'steady',
  rise: 'quick',
  back: 'slow',
};

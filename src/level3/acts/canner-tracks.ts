// The channels of the canning machine's move and the beats on each, in order (the numbers are in tune; ./timeline.ts reads them).
import type { TrackSpec } from './timeline';

export const CANNER_TRACKS: readonly TrackSpec[] = [
  // its chimneys breathing (1: all of breatheBy), harder as it fills
  { channel: 'breathe', rest: 0, beats: ['breathe', 'hold'] },
  // the knocks inside (how many so far, of the three; each a moment, the bounce it gives in seconds)
  { channel: 'knock', rest: 0, beats: ['k1', 'k2', 'k3'] },
  // its chimneys squeezed down (below 0: shorter) and let go at its moment
  { channel: 'squeeze', rest: 0, beats: ['squeeze', 'pop'] },
  // the can: out of the spout (0) .. on the goods belt (1)
  { channel: 'can', rest: 0, beats: ['out'] },
];

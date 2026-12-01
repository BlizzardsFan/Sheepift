// What is seen in a cloning machine's capsule while it works (no three.js; ./embryo-shapes.ts and
// ./capsule-view.ts draw it; it is only drawn, not a sheep of the flock). Read off the rules' own
// clock (./clone.ts) and changing none of it.
//
// A moment after the last sheep is out, as the points of light from the sample tube reach the
// middle of the capsule (./busy.ts), a lamb pops up there as an outline: as big as the one that
// will come out, afloat in the liquid, seen from its side, curled up asleep. From `fillFrom` of
// the round the outline fills from below, and by `lambBy` it is a whole lamb: the outline swells
// and is gone, the lamb swells with it once and settles; it bobs and breathes, and now and then
// it twitches. In the last `wind` seconds the liquid runs out: the lamb comes down with it onto
// the round board in the capsule's floor, on its feet (pressed low by the landing, then up past
// its height and back), turns to the door, lifts its head and shakes itself; then it stands while the board takes it down into the
// base (the lift: ./busy.ts, ./capsule-view.ts moves what is drawn here with it). Then the door
// in the base opens and the new sheep walks out of it (./clone.ts): from that frame on nothing is
// drawn here until the next outline.
import { bounce, clamp01, track } from '../stations/curves';
import { DRAIN_BY, FLOW_FROM, FLOW_TIME, LIFT_FROM } from './busy';

export interface EmbryoNumbers {
  /** The lamb from tail to nose, m: as long as a new sheep. */
  long: number;
  /** It fills from this share of the round, and is a whole lamb by this share. */
  fillFrom: number;
  lambBy: number;
  /** Its middle floats so far above the capsule's floor (m), bobbing by this much. */
  float: number;
  bob: number;
  /** It breathes: this much taller and back. */
  breath: number;
  /** The last seconds of the round: it comes down, stands, turns, shakes itself and is taken down. */
  wind: number;
}

/** The numbers above from the tune group they are in. */
export function embryoNumbers(get: (key: string) => number): EmbryoNumbers {
  return {
    long: get('lambLong'),
    fillFrom: get('lambFillFrom'),
    lambBy: get('lambBy'),
    float: get('lambFloat'),
    bob: get('lambBob'),
    breath: get('lambBreath'),
    wind: get('cloneWind'),
  };
}

/** A machine now, from the rules: does it work, seconds since its last sheep, seconds from one sheep to the next. */
export interface EmbryoNow {
  works: boolean;
  t: number;
  every: number;
}

/** A round or long part: its middle (m above the capsule's floor, m before its own middle the way it looks) and its size across, up and along (m). */
export interface Piece {
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/** What is in the capsule, as drawn; lengths in metres, from the middle of the capsule's floor, +z the way it looks. */
export interface EmbryoPose {
  /** Turned so far from the way out (radians): afloat it is seen from its side. */
  turn: number;
  body: Piece;
  /** Its head, and its ears and eyes about the head's middle (their size against the head's). */
  head: Piece;
  face: number;
  /** Its four legs hang from `y` down by `long`, under a body `sx` across and `sz` long whose middle is `z` before its own. */
  legs: { y: number; z: number; long: number; sx: number; sz: number };
  /** Its outline: 0 none .. 1 as big as it (more as it pops up). */
  outline: number;
  /** It is solid below this height (m above the capsule's floor); Infinity: all of it. */
  solidTo: number;
  /** 0 an outline .. 1 a whole lamb. */
  lamb: number;
}

/** The lamb, in shares of its length from tail to nose (a new sheep: a big head on a small body, short legs). */
export const LAMB = {
  bodyWide: 0.44,
  bodyHigh: 0.4,
  bodyLong: 0.64,
  /** The body's middle is this far behind the lamb's. */
  bodyBack: 0.18,
  headWide: 0.42,
  headHigh: 0.4,
  headLong: 0.46,
  /** The head's middle is this far before the lamb's, and this far above the body's middle. */
  headAhead: 0.27,
  headUp: 0.14,
  /** Asleep it holds its head this much lower. */
  headDown: 0.1,
  leg: 0.2,
  /** Curled up, its legs are this share of their length. */
  tuck: 0.3,
} as const;

/** The outline pops up as the first point of light is in, over so long (s). */
export const OUTLINE_AT = FLOW_FROM + 0.5 * FLOW_TIME;
export const OUTLINE_IN = 0.45;
/** Afloat it is seen from its side: turned so far from the way out (radians), its nose to the left as its door is looked at. */
const SIDE = -Math.PI / 2;
/** The bobbing, the drifting round and the breath: times a second; it drifts this far round either way (radians). */
const BOBS = 0.3;
const DRIFTS = 0.14;
const DRIFT = 0.14;
const BREATHS = 0.45;
/** Asleep it twitches every so many seconds, for so long, this much. */
const TWITCH_EVERY = 1.7;
const TWITCH_TIME = 0.4;
const TWITCH = 0.14;
/** Landing presses it this much (a share of its height); whole, it swells this much, over so long (s), its outline going in the first of that. */
const LAND = 0.26;
const WHOLE = 0.3;
const WHOLE_TIME = 0.55;
const OUTLINE_OUT = 0.14;
/**
 * Waking, in shares of the wind-up: it comes down with the liquid from DROP[0] to DROP[1] and is
 * pressed by the landing until LANDED, turning to the door and lifting its head meanwhile; from
 * SHAKE on, until the lift goes down, it shakes itself: so many times to and fro, this far round
 * (radians), a little fatter.
 */
const DROP = [0.04, DRAIN_BY] as const;
const LANDED = 0.46;
const TURN = [0.2, 0.44] as const;
const SHAKE = 0.42;
const SHAKES = 2;
const SHAKE_TURN = 0.45;
const SHAKE_FAT = 0.1;

const both = (u: number): number => {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
};
const back = (u: number): number => track(clamp01(u), [[0, 0], [1, 1, 'back']]);
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/** What is in a machine's capsule now; null: nothing (it stands still, or its last sheep is only just out). */
export function embryoPose(m: EmbryoNow, n: EmbryoNumbers): EmbryoPose | null {
  if (!m.works || !(m.every > 0) || !Number.isFinite(m.every) || m.t < OUTLINE_AT || m.t >= m.every) return null;
  const T = m.every;
  const wind = Math.min(n.wind, 0.5 * T);
  const u = clamp01(m.t / T);
  const wake = wind > 0 ? clamp01((m.t - (T - wind)) / wind) : 0;
  // (it is a whole lamb before it wakes, whatever the numbers)
  const lambBy = Math.min(n.lambBy, 1 - wind / T);
  const fillFrom = Math.min(n.fillFrom, lambBy);
  const fill = clamp01((u - fillFrom) / Math.max(lambBy - fillFrom, 1e-6));
  const L = n.long;

  // waking: it comes down on its feet, is pressed by the landing, turns to the door, lifts its head, shakes itself
  const drop = both((wake - DROP[0]) / (DROP[1] - DROP[0]));
  const stand = both((wake - DROP[0]) / (0.85 * (DROP[1] - DROP[0])));
  const land = track(wake, [[DROP[1], 0], [DROP[1] + 0.03, 1, 'out'], [DROP[1] + 0.07, -0.55], [DROP[1] + 0.1, 0.2], [LANDED, 0]]);
  const turned = both((wake - TURN[0]) / (TURN[1] - TURN[0]));
  const headUp = both((wake - TURN[0]) / (TURN[1] - TURN[0]));
  const shaking = clamp01((wake - SHAKE) / (LIFT_FROM - SHAKE));
  const shake = shaking > 0 && shaking < 1 ? Math.sin(Math.PI * shaking) * Math.sin(2 * Math.PI * SHAKES * shaking) : 0;

  // asleep (a whole lamb, not yet waking) it twitches now and then
  const asleep = fill >= 1 && wake <= 0;
  const since = (m.t - lambBy * T) % TWITCH_EVERY;
  const twitch = asleep && m.t - lambBy * T > 1 ? bounce(since, TWITCH_TIME, 0, TWITCH).size : 1;
  const breath = 1 + n.breath * Math.sin(2 * Math.PI * BREATHS * m.t);
  const press = 1 - LAND * land;
  // (the moment it is whole it swells, all of it, and settles)
  const whole = fill >= 1 ? bounce(m.t - lambBy * T, WHOLE_TIME, 0, WHOLE).size : 1;
  const tall = breath * twitch * press * whole;
  const fat = ((1 + SHAKE_FAT * Math.abs(shake)) / Math.sqrt(Math.max(0.3, twitch * press))) * whole;

  const body = { sx: L * LAMB.bodyWide * fat, sy: L * LAMB.bodyHigh * tall, sz: L * LAMB.bodyLong * fat };
  const legFull = L * LAMB.leg;
  const ext = mix(LAMB.tuck, 1, stand) * (1 - 0.5 * LAMB.tuck * land);
  const legLong = ext * (0.2 * body.sy + legFull);
  // its middle: afloat, bobbing; on its feet, as high as its legs hold it
  const afloat = n.float + n.bob * Math.sin(2 * Math.PI * BOBS * m.t);
  const standing = 0.3 * body.sy + legLong;
  const y = mix(afloat, standing, drop);
  const bodyZ = -L * LAMB.bodyBack;
  const head: Piece = {
    y: y + L * (LAMB.headUp - LAMB.headDown * (1 - headUp)),
    z: L * LAMB.headAhead,
    sx: L * LAMB.headWide,
    sy: L * LAMB.headHigh,
    sz: L * LAMB.headLong,
  };
  const legs = { y: y - 0.3 * body.sy, z: bodyZ, long: legLong, sx: body.sx, sz: body.sz };
  // filling: solid from its feet to so far up (the tuft of wool on its head is its top)
  const low = legs.y - legs.long;
  const high = head.y + 0.62 * head.sy;
  const came = back((m.t - OUTLINE_AT) / OUTLINE_IN);
  return {
    turn: mix(SIDE + DRIFT * Math.sin(2 * Math.PI * DRIFTS * m.t), 0, turned) + SHAKE_TURN * shake,
    body: { y, z: bodyZ, ...body },
    head,
    face: 1,
    legs,
    // (the outline swells and is gone once all of it is solid)
    outline: fill >= 1 ? (m.t - lambBy * T < OUTLINE_OUT ? 1 + (0.5 * (m.t - lambBy * T)) / OUTLINE_OUT : 0) : came,
    solidTo: fill >= 1 ? Infinity : mix(low, high, fill),
    lamb: fill,
  };
}

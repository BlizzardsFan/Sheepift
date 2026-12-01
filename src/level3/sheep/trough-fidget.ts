// A lamb on the trough's belt is not still: it looks about, flicks its ears, blinks, sways a little,
// lifts a foot now and then and every so often takes half a step, turning a little as it does. Each
// lamb faces a way of its own and keeps a beat of its own (by its id), so no two side by side move
// alike. The moves and their sizes are the first level's sheep's own (sheepLook glance*, stepLift,
// walkSway; sheepLook2 ear*, blink*), only how often and how far it shuffles are new.
//
// Only the picture: the rules have it where they have it. Its own clock stops when a claw is coming
// for it (the caller keeps the clock, ./fidgetClock), so it holds still where it is and the claw
// goes down on it there; it looks up at the claw as it does.
//
// Plain numbers, no three.js.
import type { Tune } from '../../config/tune';

/** The numbers as tune has them now (tune level3troughFidget, and the first level's sheepLook / sheepLook2). */
export function fidgetNumbers(tune: Tune): FidgetNumbers & { still: number } {
  const g = (k: string): number => tune.get(`level3troughFidget.${k}` as 'level3troughFidget.turn');
  return {
    turn: g('turn'),
    wander: g('wander'),
    wanderRate: g('wanderRate'),
    look: tune.get('sheepLook.glanceTurn'),
    lookTime: tune.get('sheepLook.glanceTime'),
    lookEvery: g('lookEvery'),
    lookMost: g('lookMost'),
    ears: tune.get('sheepLook2.earFlick'),
    earTime: tune.get('sheepLook2.earTime'),
    earGap: tune.get('sheepLook2.earGap'),
    blinkTime: tune.get('sheepLook2.blinkTime'),
    blinkGap: tune.get('sheepLook2.blinkGap'),
    sway: tune.get('sheepLook.walkSway'),
    swayRate: g('swayRate'),
    stomp: g('stomp'),
    stompEvery: g('stompEvery'),
    stompMost: g('stompMost'),
    shuffle: g('shuffle'),
    shuffleTime: g('shuffleTime'),
    shuffleEvery: g('shuffleEvery'),
    shuffleMost: g('shuffleMost'),
    shuffleTurn: g('shuffleTurn'),
    lookUp: g('lookUp'),
    still: g('still'),
  };
}

export interface FidgetNumbers {
  /** Each lamb faces up to `turn` rad off the way the trough has it lie (its own), and wanders `wander` rad more, slowly (wanderRate a second). */
  turn: number;
  wander: number;
  wanderRate: number;
  /** Looking about: the head turned up to `look` rad (sheepLook.glanceTurn) for lookTime s (sheepLook.glanceTime), every lookEvery .. lookMost s. */
  look: number;
  lookTime: number;
  lookEvery: number;
  lookMost: number;
  /** Its ears flicked by `ears` (sheepLook2.earFlick) for earTime s, about every earGap s (sheepLook2). */
  ears: number;
  earTime: number;
  earGap: number;
  /** Blinking: shut for blinkTime s, about every blinkGap s (sheepLook2). */
  blinkTime: number;
  blinkGap: number;
  /** Swaying side to side by `sway` rad (sheepLook.walkSway), swayRate a second. */
  sway: number;
  swayRate: number;
  /** A foot lifted (`stomp` of its legs tucked, as sheepLook.stepLift is of its height) for a third of a second every stompEvery .. stompMost s. */
  stomp: number;
  stompEvery: number;
  stompMost: number;
  /** Half a step: to somewhere within `shuffle` m of where it lies, over shuffleTime s, every shuffleEvery .. shuffleMost s, turning up to shuffleTurn rad as it goes. */
  shuffle: number;
  shuffleTime: number;
  shuffleEvery: number;
  shuffleMost: number;
  shuffleTurn: number;
  /** Looking up at a claw coming for it: its head up by lookUp rad (as hush goes 0 .. 1). */
  lookUp: number;
}

export interface Fidget {
  /** Off where it lies, metres on the map. */
  dx: number;
  dz: number;
  /** Turned off the way it lies, radians (seen from above). */
  turn: number;
  /** As a placed sheep's pose has them (sheep/anim.ts StationPose): added to the pose it has lying there. */
  headTurn: number;
  headDown: number;
  ears: number;
  roll: number;
  tuck: number;
  shut: boolean;
}

/** A number 0 .. 1 of its own for each id and count (the same every time it is asked). */
function hash(id: number, k: number): number {
  const v = Math.sin(id * 12.9898 + k * 78.233 + 0.5) * 43758.5453;
  return v - Math.floor(v);
}

/** Every so often (`every` .. `most` s, its own for `id` and `salt`): the count of the stretch `t` is in and how far into it. */
function every(t: number, id: number, salt: number, from: number, most: number): { k: number; into: number } {
  const long = Math.max(0.05, from + (most - from) * hash(id, salt));
  const shifted = t + long * hash(id, salt + 1);
  const k = Math.floor(shifted / long);
  return { k, into: shifted - k * long };
}

/** A number 0 .. 1 of its own for each id, never near the one before or after it (ids side by side are a golden ratio apart, mod 1: 0.38 at the least). */
function apart(id: number, salt: number): number {
  const v = (id + salt * 0.137) * 0.6180339887498949;
  return v - Math.floor(v);
}

const smooth = (u: number): number => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};

/** Where its `k`th half step takes it: a point within `r` of where it lies, and a turn. */
function stepTo(id: number, k: number, r: number, turn: number): { x: number; z: number; turn: number } {
  const a = 2 * Math.PI * hash(id, 1000 + k * 3);
  const d = r * Math.sqrt(hash(id, 1001 + k * 3));
  return { x: Math.cos(a) * d, z: Math.sin(a) * d, turn: turn * (2 * hash(id, 1002 + k * 3) - 1) };
}

/** A lamb that has just come: its first half step starts from where it lies, not from somewhere else. */
const FIRST = 1;

/**
 * Lamb `id` at `t` s of its own clock (stopped while a claw comes for it), `hush` 0 .. 1 of the way
 * to looking up at that claw.
 */
export function fidget(id: number, t: number, hush: number, n: FidgetNumbers): Fidget {
  // half a step now and then, from where the last one took it to the next spot
  const s = every(t, id, 11, n.shuffleEvery, n.shuffleMost);
  const from = s.k <= FIRST ? { x: 0, z: 0, turn: 0 } : stepTo(id, s.k - 1, n.shuffle, n.shuffleTurn);
  const to = s.k < FIRST ? from : stepTo(id, s.k, n.shuffle, n.shuffleTurn);
  const go = smooth(s.into / Math.max(0.05, n.shuffleTime));
  const stepping = s.into < n.shuffleTime;
  // its own way, wandering slowly
  const own = n.turn * (2 * apart(id, 1) - 1);
  const wander = n.wander * Math.sin(2 * Math.PI * n.wanderRate * t + 2 * Math.PI * hash(id, 22));
  // looking about: to a side, held, back
  const lk = every(t, id, 31, n.lookEvery, n.lookMost);
  const side = hash(id, 300 + lk.k) < 0.5 ? -1 : 1;
  const lookK = lk.into < n.lookTime ? Math.sin((Math.PI * lk.into) / Math.max(0.05, n.lookTime)) : 0;
  // ears, blinks
  const ek = every(t, id, 41, n.earGap * 0.6, n.earGap * 1.4);
  const ears = ek.into < n.earTime ? n.ears * Math.sin((Math.PI * ek.into) / Math.max(0.02, n.earTime)) : 0;
  const bk = every(t, id, 51, n.blinkGap * 0.6, n.blinkGap * 1.4);
  // a foot lifted now and then, and as it steps
  const st = every(t, id, 61, n.stompEvery, n.stompMost);
  const stomp = st.into < 0.33 ? Math.sin((Math.PI * st.into) / 0.33) : 0;
  const stepLegs = stepping ? Math.abs(Math.sin((2 * Math.PI * s.into) / Math.max(0.05, n.shuffleTime))) : 0;
  return {
    dx: from.x + (to.x - from.x) * go,
    dz: from.z + (to.z - from.z) * go,
    turn: own + wander + from.turn + (to.turn - from.turn) * go,
    headTurn: side * n.look * lookK * (1 - hush),
    headDown: -n.lookUp * hush,
    ears,
    roll: n.sway * Math.sin(2 * Math.PI * n.swayRate * t + 2 * Math.PI * apart(id, 2)),
    tuck: n.stomp * Math.max(stomp, stepLegs),
    shut: hush < 0.5 && bk.into < n.blinkTime,
  };
}

/** A lamb's own clock and how far it has looked up at a claw coming for it. */
export interface FidgetClock {
  t: number;
  hush: number;
}

/**
 * On by `dt` s: its clock goes on unless a claw is coming for it (`coming`), when it stops (eased,
 * over `still` s) and the lamb looks up (`hush` to 1 over as long); it goes on again once no claw is.
 */
export function fidgetClock(c: FidgetClock, dt: number, coming: boolean, still: number): FidgetClock {
  const by = dt / Math.max(1e-3, still);
  const hush = Math.max(0, Math.min(1, c.hush + (coming ? by : -by)));
  return { t: c.t + dt * (1 - smooth(hush)), hush };
}

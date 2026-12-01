// A sheep on a tray that no machine is working on now is not still (the art review, most seen
// first): it looks about (its dark head on its white body is what shows at the game's size), leans
// back as the belts set off and nods as they stop, blinks, breathes, shrinks a little when the
// one in front of it is hit, and now and then lifts its legs. Each sheep on its own beat (by its
// id). Nothing that reads as struggling or shaking: cute, never frightening.
//
// Plain numbers, no three.js.
import { knock } from '../../stations/curves';
import { lift } from '../acts/curves';

export interface IdleNumbers {
  /** Looking about: the head turned `look` rad to one side, to the other, or ahead and a little up (`lookUp` rad), a new way every lookEvery .. lookMost s; it turns with the lift (w, z). */
  look: number;
  lookUp: number;
  lookEvery: number;
  lookMost: number;
  liftW: number;
  liftZ: number;
  /** Setting off: leaning back `lean` rad (startHz, startDecay); stopping: nodding `nod` rad, its head down as much (stopHz, stopDecay). */
  lean: number;
  startHz: number;
  startDecay: number;
  nod: number;
  stopHz: number;
  stopDecay: number;
  /** Blinking: shut blinkFrames frames every blinkEvery .. blinkMost s. */
  blinkEvery: number;
  blinkMost: number;
  blinkFrames: number;
  /** Breathing: pressed and stretched by `breathe`, `breatheRate` a second. */
  breathe: number;
  breatheRate: number;
  /** The one in front hit: pressed by `flinch`, eyes shut flinchFrames frames. */
  flinch: number;
  flinchFrames: number;
  /** Its legs lifted a little (`step` of tucked) for a third of a second every stepEvery .. stepMost s. */
  step: number;
  stepEvery: number;
  stepMost: number;
}

export interface IdlePose {
  headTurn: number;
  headDown: number;
  pitch: number;
  squash: number;
  shut: boolean;
  tuck: number;
}

/** A number 0 .. 1 of its own for each id and count (the same every time it is asked). */
function hash(id: number, k: number): number {
  const v = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** Every so often (`every` .. `most` s, its own for `id`): the count of the stretch `t` is in and how far into it. */
function beat(t: number, id: number, salt: number, every: number, most: number): { k: number; into: number; long: number } {
  const long = every + (most - every) * hash(id, salt);
  const shifted = t + long * hash(id, salt + 1);
  const k = Math.floor(shifted / long);
  return { k, into: shifted - k * long, long };
}

/**
 * How a sheep on a tray stands at `t` s (game time), sheep `id`; the belts last set off at
 * `startAt` and stopped at `stopAt`; the sheep in front of it last hit at `hitAhead` (all game time).
 */
export function idlePose(t: number, id: number, startAt: number, stopAt: number, hitAhead: number, n: IdleNumbers): IdlePose {
  // looking about: one of three ways, a new one each stretch, turned to it with the lift
  const way = (k: number): { turn: number; up: number } => {
    const c = Math.floor(hash(id, k * 3 + 7) * 3);
    return c === 0 ? { turn: -n.look, up: 0 } : c === 1 ? { turn: n.look, up: 0 } : { turn: 0, up: n.lookUp };
  };
  const b = beat(t, id, 1, n.lookEvery, n.lookMost);
  const from = way(b.k - 1);
  const to = way(b.k);
  const go = lift(b.into, n.liftW, n.liftZ);
  const headTurn = from.turn + (to.turn - from.turn) * go;
  let headDown = -(from.up + (to.up - from.up) * go);
  // setting off and stopping
  const pitch = knock(t - startAt, -n.lean, n.startHz, n.startDecay) + knock(t - stopAt, n.nod, n.stopHz, n.stopDecay);
  headDown += Math.max(0, knock(t - stopAt, n.nod, n.stopHz, n.stopDecay));
  // blinking, breathing
  const blink = beat(t, id, 3, n.blinkEvery, n.blinkMost);
  let shut = blink.into < n.blinkFrames / 60;
  let squash = n.breathe * Math.sin(2 * Math.PI * n.breatheRate * t + hash(id, 5) * 2 * Math.PI);
  // the one in front hit: a little shrink, eyes shut a moment
  const since = t - hitAhead;
  if (since >= 0 && since < 0.4) {
    squash -= n.flinch * Math.exp(-8 * since) * Math.cos(9 * since);
    if (since < n.flinchFrames / 60) shut = true;
  }
  // now and then its legs lifted a little
  const st = beat(t, id, 9, n.stepEvery, n.stepMost);
  const tuck = st.into < 0.33 ? n.step * Math.sin((Math.PI * st.into) / 0.33) : 0;
  return { headTurn, headDown, pitch, squash, shut, tuck };
}

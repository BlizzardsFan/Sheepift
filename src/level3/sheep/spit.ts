// A lamb's way out of the cloning machine's pipe into the trough (plain numbers; ./index.ts draws
// it, ../scene/clone-pipe.ts has the pipe). It starts a little way up inside the pipe, small
// enough to go through it, comes straight down out of its mouth, springs up to its size once it
// is out, and swings forward low over the trough's floor onto the spot where the line has it by
// then (the floor carries it on meanwhile): down first, then forward. The claw of the line
// nearest the machine holds its hand up over that spot, waiting for it: the lamb comes in under
// the hand, not down through it. It never goes through the pipe's wall or its lip either: inside
// it is smaller than the pipe, and it only grows once all of it is out below the lip.
import type { Tune } from '../../config/tune';
import { clamp01, track } from '../../stations/curves';
import { pipeForm, pipeNumbers } from '../scene/clone-pipe';
import type { PipeForm } from '../scene/clone-pipe';

export interface SpitNumbers {
  /** This share of the time it is still in the pipe, from so far up it (m). */
  inShare: number;
  inside: number;
  /** In the pipe it is this size (of its own), its middle this far before the pipe's middle line (m: clear of the wall behind). */
  small: number;
  ahead: number;
  /** Out below the lip it springs to this size at once (the rest once it is low). */
  mid: number;
  /** Out of the mouth it goes this far forward at once (m), before it swings on to its place. */
  nudge: number;
  /** It falls straight down to about this high (its middle, m) before it swings forward. */
  dip: number;
  /** It is its own size by this share of the fall, having sprung this much past it. */
  growBy: number;
  growOver: number;
  /** Falling it is this much taller (and thinner) at the most. */
  stretch: number;
}

/** The numbers above as tune has them (level3sheep.spit*). */
export function spitNumbers(tune: Tune): SpitNumbers {
  const num = (k: string): number => tune.get(`level3sheep.${k}` as 'level3sheep.spitTime');
  return { inShare: num('spitInShare'), inside: num('spitInside'), small: num('spitSmall'), ahead: num('spitAhead'), mid: num('spitMid'), nudge: num('spitNudge'), dip: num('spitDip'), growBy: num('spitGrowBy'), growOver: num('spitGrowOver'), stretch: num('spitStretch') };
}

let pipeKey = '';
let pipeMade: PipeForm | null = null;
/** The pipe as it is drawn now (../scene/yard.ts builds it so), over a trough whose middle line is `x`, out of a machine whose middle is at `cloneZ`. */
export function spitPipe(tune: Tune, x: number, cloneZ: number): PipeForm {
  const n = pipeNumbers(tune, x, cloneZ + tune.get('level3scene.cloneDeep') / 2);
  const key = JSON.stringify(n);
  if (key !== pipeKey || !pipeMade) {
    pipeKey = key;
    pipeMade = pipeForm(n);
  }
  return pipeMade;
}

/** It is over its place by this share of the fall; from there it only comes down. */
const LANDED = 0.85;

export interface SpitAt {
  /** Where its middle line is on the floor, and how high its feet are. */
  x: number;
  y: number;
  z: number;
  /** Its size (1: its own). */
  size: number;
  /** Taller by this (added to its pose's squash). */
  stretch: number;
  /** Still in the pipe (its middle has not passed the mouth). */
  inside: boolean;
}

/**
 * Where a lamb is `u` of the way (0 .. 1) out of pipe `f` to where it lies at `to` (x, z on the
 * trough's floor, y its feet there). `half`: half its height at its own size (it is drawn from its
 * feet; in the pipe its middle is on the way down the pipe).
 */
export function spitAt(u: number, f: PipeForm, to: { x: number; y: number; z: number }, half: number, n: SpitNumbers): SpitAt {
  const t = clamp01(u);
  const inShare = Math.min(0.9, Math.max(0, n.inShare));
  const z0 = f.z + n.ahead;
  if (t < inShare) {
    // down the pipe: faster and faster
    const k = t / Math.max(inShare, 1e-6);
    const y = f.mouth + n.inside * (1 - k * (0.35 + 0.65 * k));
    return { x: f.x, y: y - half * n.small, z: z0, size: n.small, stretch: 0, inside: true };
  }
  const w = (t - inShare) / Math.max(1 - inShare, 1e-6);
  // out of the mouth straight down, then forward to where it lies: a curve from the mouth, drawn
  // towards a point straight under it, to its place. Small until it is out below the lip, then
  // most of its size at once (as much as has room between the wall and where the claw's hand is,
  // up there), and up past its size and back once it is low.
  const size = track(w, [[0, n.small], [0.12, n.small], [0.26, n.mid, 'out'], [Math.max(0.27, 0.45 * n.growBy), n.mid], [Math.max(0.28, 0.85 * n.growBy), 1 + n.growOver, 'both'], [Math.max(0.29, n.growBy), 1, 'both']]);
  const a = (1 - w) * (1 - w);
  const b = 2 * (1 - w) * w;
  const c = w * w;
  const end = to.y + half;
  // (never under where it ends: it comes down all the way)
  const dip = Math.max(end, Math.min(f.mouth, n.dip));
  const y = a * f.mouth + b * dip + c * end;
  // (a little forward at once, clear of the wall behind it; the rest of the way forward, and off the
  // pipe's line sideways, only as it nears the floor; never back towards the machine)
  const nudge = Math.min(n.nudge, Math.max(0, to.z - z0));
  // (the rest of the way late, and all of it a little before it is down: its last hand's breadth
  // down it goes just as its place goes, so it comes onto the moving floor without a jerk)
  const k = Math.min(1, w / LANDED);
  const on = k * k * (3 - 2 * k);
  const z = z0 + nudge * (1 - a * (1 - w)) + Math.max(0, to.z - z0 - nudge) * on * on * on;
  const x = f.x + (to.x - f.x) * c;
  return { x, y: y - half * size, z, size, stretch: n.stretch * Math.sin(Math.PI * w) * (1 - w), inside: false };
}

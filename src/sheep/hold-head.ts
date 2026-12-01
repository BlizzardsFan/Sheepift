// What trails behind a sheep in the hand. Its head, its ears and its legs hang on the body as
// small weights: when the body is yanked along, stopped or tipped over, each of them is left
// behind a little, swings past where it belongs once and comes to rest. The body leads, the head
// comes after it, the ears and the legs after the head.
//
// Each weight is a point that should be at a fixed place on the body. What is kept is how far it
// is from that place (its lag, in the sheep's own widths, along the sheep's own lines: x its
// left, y up, z its nose). Every frame the lag's speed is changed by minus the change in speed of
// that place (so only speeding up, slowing down and turning move it: carried steadily, it hangs
// where it belongs), and a damped spring pulls it back to nothing. A lag too small to matter shows
// as none at all (calm), and a big one is squeezed under a limit, so a small move of the hand does
// not wag the head and a hard fling does not break its neck.
//
// No DOM and no three in here (tests/sheep-hold-head.test.ts). Only types from anim.ts, so that
// anim.ts can import this without a loop; the spring is handed in.
import type { HoldLook, SheepAnim, SpringState } from './anim';

type Spring = (s: SpringState, target: number, omega: number, zeta: number, dt: number) => void;
type Vec = [number, number, number];

/** What the pose adds for the lag: all nothing for a sheep that has not been in the hand. */
export interface HoldTrail {
  /** The head turned (rad, + = towards its left) and pitched (rad, + = muzzle down) against the body. */
  yaw: number;
  pitch: number;
  /** The head pushed out along the neck (+) or pulled in (-), in the sheep's widths. */
  reach: number;
  /** Each ear up (+) or down (-), as SheepPose.earL / earR. */
  earL: number;
  earR: number;
  /** The feet swung towards its left (x) and its nose (z), in the sheep's widths. */
  legX: number;
  legZ: number;
}

interface Weight {
  /** The lag along each of the sheep's lines, widths. */
  lag: [SpringState, SpringState, SpringState];
  /** Where the weight belongs against the hand, as the body is tipped now, and how fast that place moved last frame. */
  at: Vec;
  v: Vec;
}

interface Trail {
  head: Weight;
  ear: Weight;
  foot: Weight;
  /** The hand's height last frame, widths. */
  lift: number;
  /** Driven last frame (in the hand, not rolling). */
  on: boolean;
  /** Tumbling: how far it is curled up (0 .. 1, the head's spring and the ears'), and how far it had turned over last frame (null: it was not tumbling). */
  curl: SpringState;
  fly: SpringState;
  turned: number | null;
  out: HoldTrail;
}

const trails = new WeakMap<SheepAnim, Trail>();

const weight = (): Weight => ({ lag: [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }], at: [0, 0, 0], v: [0, 0, 0] });

/** What the pose adds for this sheep's lag, or undefined: it has none (never in the hand, or long at rest). */
export function holdTrailOf(a: Readonly<SheepAnim>): Readonly<HoldTrail> | undefined {
  return trails.get(a as SheepAnim)?.out;
}

/**
 * A lag below `calm` shows as (all but) nothing, a big one as itself less calm: smooth at both
 * ends, so nothing starts with a jerk. sqrt(x^2 + calm^2) - calm, signed.
 */
export function pastCalm(x: number, calm: number): number {
  if (!(calm > 0)) return x;
  return Math.sign(x) * (Math.hypot(x, calm) - calm);
}

/** The starting speed that takes a spring at rest out to exactly `depth` before it comes back (as kickFor in anim.ts). */
function kickFor(depth: number, omega: number, zeta: number): number {
  if (zeta >= 1) return depth * omega * Math.E;
  const root = Math.sqrt(1 - zeta * zeta);
  return depth * omega * Math.exp((zeta / root) * Math.atan2(root, zeta));
}

/** Squeezed smoothly under `max`: about itself while small, never past max. */
export function under(x: number, max: number): number {
  if (!(max > 0)) return 0;
  return max * Math.tanh(x / max);
}

/** A place on the body (from the point it hangs by, widths), tipped as the body is: about its nose line by `z`, then about its side line by `x` (as the mesh turns it). */
function tipped(r: Readonly<Vec>, x: number, z: number, to: Vec): Vec {
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const x1 = r[0] * cz - r[1] * sz;
  const y1 = r[0] * sz + r[1] * cz;
  to[0] = x1;
  to[1] = y1 * cx - r[2] * sx;
  to[2] = y1 * sx + r[2] * cx;
  return to;
}

/** The most a place's speed may change in one frame, widths a second (a sheep put somewhere else is not flung). */
const MOST_KICK = 60;
/** How far the head may be let out along the neck, as a share of how far it may be pulled in. */
const OUT_SHARE = 0.25;
/** Lags and speeds below this are nothing: the sheep's trail is forgotten once it is at rest out of the hand. */
const REST = 1e-4;

const scratch: Vec = [0, 0, 0];

export interface HoldMove {
  /** In the hand and not rolling: the weights are driven. Else they only come to rest. */
  on: boolean;
  /** The hand's speed along the sheep's left and its nose, widths a second, and its height off the ground, widths. */
  side: number;
  fwd: number;
  lift: number;
  /**
   * The line of sight along the sheep's lines (unit; pointing at the eye), if known: the hand's
   * move along it does not show on screen (picked up, a sheep comes straight at the eye), so it
   * does not count.
   */
  ray?: Readonly<Vec>;
  /** Tumbling over the ground after a throw: how far it has turned over, radians (undefined: it is not). */
  roll?: number;
  /** How the body is tipped now (SheepAnim.swingX / swingZ). */
  swingX: number;
  swingZ: number;
  /** Where the head and the feet are on the body, from the point it hangs by, widths (x left, y up, z nose). */
  head: Readonly<Vec>;
  foot: Readonly<Vec>;
}

/**
 * One step: the weights are kicked by what the body did since the last frame and spring back.
 * Does nothing (and keeps nothing) for a sheep that is not in the hand and has no lag left.
 */
export function stepHoldTrail(a: SheepAnim, m: HoldMove, h: HoldLook, dt: number, spring: Spring): void {
  let t = trails.get(a);
  const rolling = m.roll !== undefined;
  if (!t) {
    if (!m.on && !rolling) return;
    t = { head: weight(), ear: weight(), foot: weight(), lift: m.lift, on: false, curl: { x: 0, v: 0 }, fly: { x: 0, v: 0 }, turned: null, out: { yaw: 0, pitch: 0, reach: 0, earL: 0, earR: 0, legX: 0, legZ: 0 } };
    trails.set(a, t);
  }
  if (!(dt > 0)) return;
  const parts: [Weight, Readonly<Vec>][] = [[t.head, m.head], [t.ear, m.head], [t.foot, m.foot]];
  if (m.on) {
    const hand: Vec = [m.side, (m.lift - t.lift) / dt, m.fwd];
    if (m.ray) {
      const along = hand[0] * m.ray[0] + hand[1] * m.ray[1] + hand[2] * m.ray[2];
      for (let i = 0; i < 3; i++) hand[i] -= along * m.ray[i];
    }
    // Just picked up: the head dips once and the ears go down with it.
    if (!t.on && h.headPick > 0 && h.headNod > 0) {
      const dip = h.headPick / h.headNod + h.headCalm;
      t.head.lag[1].v -= kickFor(dip, h.headSpring, h.headDamping);
      t.ear.lag[1].v -= kickFor(dip, h.earSpring, h.earDamping);
    }
    for (const [w, r] of parts) {
      const at = tipped(r, m.swingX, m.swingZ, scratch);
      for (let i = 0; i < 3; i++) {
        // Just picked up: it was standing still (what it does from the next frame on is what kicks it).
        const v = t.on ? hand[i] + (at[i] - w.at[i]) / dt : 0;
        const kick = v - w.v[i];
        w.lag[i].v -= Math.max(-MOST_KICK, Math.min(MOST_KICK, Number.isFinite(kick) ? kick : 0));
        w.v[i] = v;
        w.at[i] = at[i];
      }
    }
  } else if (t.on && rolling) {
    // Thrown: the body flies on as it was going, nothing stops (and from here it only tumbles).
    for (const [w] of parts) w.v.fill(0);
  } else if (t.on && h.headLand > 0) {
    // Out of the hand (it is down): the body stopped, the weights go on a little.
    for (const [w] of parts) {
      for (let i = 0; i < 3; i++) {
        w.lag[i].v += Math.max(-MOST_KICK, Math.min(MOST_KICK, w.v[i])) * h.headLand;
        w.v[i] = 0;
      }
    }
  }
  t.on = m.on;
  t.lift = m.lift;
  let moving = 0;
  const settle = (w: Weight, omega: number, zeta: number): void => {
    for (const s of w.lag) {
      spring(s, 0, omega, zeta, dt);
      moving = Math.max(moving, Math.abs(s.x), Math.abs(s.v) / Math.max(omega, 1));
    }
  };
  settle(t.head, h.headSpring, h.headDamping);
  settle(t.ear, h.earSpring, h.earDamping);
  settle(t.foot, h.legSpring, h.legDamping);
  // Tumbling it curls up, the more the faster it turns over: chin in, head pulled into the wool,
  // ears flung out. On its feet again the head comes back out past its place once, and the ears flap.
  const spin = rolling && t.turned !== null ? Math.abs(m.roll! - t.turned) / dt : 0;
  t.turned = rolling ? m.roll! : null;
  const curled = rolling && h.rollSpin > 0 ? Math.min(1, spin / h.rollSpin) : 0;
  spring(t.curl, curled, h.headSpring, h.headDamping, dt);
  spring(t.fly, curled, h.earSpring, h.earDamping, dt);
  moving = Math.max(moving, Math.abs(t.curl.x), Math.abs(t.curl.v) / Math.max(h.headSpring, 1), Math.abs(t.fly.x), Math.abs(t.fly.v) / Math.max(h.earSpring, 1));
  if (!m.on && !rolling && moving < REST) {
    trails.delete(a);
    return;
  }

  // The head: a lag to its side turns it, one up or down nods it, one along the neck pulls it in or lets it out
  const o = t.out;
  const [hx, hy, hz] = [t.head.lag[0].x, t.head.lag[1].x, t.head.lag[2].x];
  const far = Math.hypot(hx, hy, hz);
  const shown = far > 1e-9 ? pastCalm(far, h.headCalm) / far : 0;
  o.yaw = under(h.headTurn * hx * shown, h.headMax);
  // (left behind along its neck it also tips back, chin up; stopped short, it nods forward)
  o.pitch = under((h.headBow * hz - h.headNod * hy) * shown, h.headMax);
  // (pulled in freely, let out only a little: there is no neck to show between head and wool)
  const along = h.headTuck * hz * shown;
  o.reach = under(along, along < 0 ? h.headTuckMax : h.headTuckMax * OUT_SHARE) - h.headTuckMax * Math.max(-OUT_SHARE, t.curl.x);
  o.pitch += h.rollCurl * t.curl.x;
  // The ears: both down when left behind below, up when left above; the one on the side it is
  // going to is pressed down, the other flies out.
  const [ex, ey] = [t.ear.lag[0].x, t.ear.lag[1].x];
  const efar = Math.hypot(ex, ey);
  const eshown = efar > 1e-9 ? pastCalm(efar, h.headCalm) / efar : 0;
  o.earL = under(h.earLag * (ey + ex) * eshown, h.earMax);
  o.earR = under(h.earLag * (ey - ex) * eshown, h.earMax);
  o.earL += h.rollEars * t.fly.x;
  o.earR += h.rollEars * t.fly.x;
  // The legs: the feet swing out behind the way it goes.
  const [fx, fz] = [t.foot.lag[0].x, t.foot.lag[2].x];
  const ffar = Math.hypot(fx, fz);
  const fshown = ffar > 1e-9 ? pastCalm(ffar, h.headCalm) / ffar : 0;
  const swung = under(h.legLag * ffar * fshown, h.legMax);
  o.legX = ffar > 1e-9 ? (swung * fx) / ffar : 0;
  o.legZ = ffar > 1e-9 ? (swung * fz) / ffar : 0;
}

// ---------------------------------------------------------------------------------------------
// A pat: the open hand pressed on its head for a moment (a click that does not pick it up).

/** How far the hand has it pressed down, 0 .. 1 on a spring (kept beside its anim, only while there is something of it). */
const pats = new WeakMap<SheepAnim, { on: boolean; press: SpringState }>();

/** The hand comes down on its head. */
export function patDown(a: SheepAnim): void {
  const p = pats.get(a);
  if (p) p.on = true;
  else pats.set(a, { on: true, press: { x: 0, v: 0 } });
}

/** The hand lets it up again. */
export function patUp(a: SheepAnim): void {
  const p = pats.get(a);
  if (p) p.on = false;
}

/**
 * One step: pressed down firmly on `patSpring` rad/s (no bounce: the hand holds it), and let up on
 * the same spring with damping `patBack`, so it comes up past where it was once and settles.
 */
export function stepPat(a: SheepAnim, h: HoldLook, dt: number, spring: Spring): void {
  const p = pats.get(a);
  if (!p) return;
  spring(p.press, p.on ? 1 : 0, h.patSpring, p.on ? 1 : h.patBack, dt);
  if (!p.on && Math.abs(p.press.x) < REST && Math.abs(p.press.v) < REST * Math.max(h.patSpring, 1)) pats.delete(a);
}

/** How far it is pressed down by a pat: 0 none, 1 fully, below 0 as it springs back up past its place. */
export function patOf(a: Readonly<SheepAnim>): number {
  return pats.get(a as SheepAnim)?.press.x ?? 0;
}

// ---------------------------------------------------------------------------------------------
// Braking on its face after a fling (src/sheep/skid.ts moves it, src/sheep/grab.ts sets this).

/** `face`: 0 .. 1, its head level on the ground, eyes shut; `reach`: 0 .. 1, its front legs out in front along the ground. */
export interface SkidPose {
  face: number;
  reach: number;
  /** Sitting: it brakes on its rump, tipped nose up, hind legs out in front, eyes wide open (not on its face). */
  sit?: boolean;
  /** 0 .. 1: lying flat on its belly (still after the slide, before it gets up). */
  low?: number;
}

const skids = new WeakMap<SheepAnim, SkidPose>();

/** It brakes on its face (the tip itself is the roll about its side line, setRoll); null: done. */
export function setSkid(a: SheepAnim, pose: SkidPose | null): void {
  if (pose) skids.set(a, pose);
  else skids.delete(a);
}

export function skidOf(a: Readonly<SheepAnim>): Readonly<SkidPose> | undefined {
  return skids.get(a as SheepAnim);
}

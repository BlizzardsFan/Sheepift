// How a sheep in the hand moves, apart from where it is: it tilts with how fast it is carried (the
// way a dragged card does, the bottom trailing behind), grows a little with a bounce while held,
// and stretches as it is yanked along and squashes as it stops. src/sheep/anim.ts calls these;
// once let go the old pendulum spring takes the tilt over from wherever this left it.
// No DOM and no three in here (tests/sheep-hold-tilt.test.ts). Only types from anim.ts, so that
// anim.ts can import this without a loop.
import type { HoldLook, SheepAnim, SpringState } from './anim';

/**
 * The tilt for a speed `v` (m/s, along one of the sheep's own axes), radians: `gain` times the
 * speed in the sheep's own widths a second, at most `max` either way. Sign as `v`.
 */
export function speedTilt(v: number, width: number, gain: number, max: number): number {
  const t = (v * gain) / Math.max(width, 1e-3);
  return Math.max(-max, Math.min(max, Number.isFinite(t) ? t : 0));
}

/**
 * Move a tilt towards `target`, `rate` a second (1 - e^(-rate dt) of the way each step), and keep
 * its `v` as how fast it moved, so a spring taking over later carries on smoothly.
 * (tiltFollow 1: the tilt of the version before the springs.)
 */
export function tiltToward(st: SpringState, target: number, rate: number, dt: number): void {
  if (!(dt > 0)) return;
  const before = st.x;
  st.x += (target - st.x) * (1 - Math.exp(-Math.max(rate, 0) * dt));
  st.v = (st.x - before) / dt;
}

/**
 * On the springs (tiltFollow 2) the target stops at tiltMax but the tilt may swing past it, by up
 * to this share more: past tiltMax it is squeezed back smoothly (softLimit), not cut off sharp,
 * which would stop it dead in one frame.
 */
export const TILT_ROOM = 1.3;
/** The same for tiltFollow 3, where the limit is the card's 60 degrees on screen: only a little past it. */
export const CARD_ROOM = 1.06;

/** Past `max` the tilt is squeezed towards max + (TILT_ROOM - 1) max, smoothly; its speed with it. */
export function softLimit(st: SpringState, max: number, roomShare = TILT_ROOM): void {
  const ax = Math.abs(st.x);
  if (!(max > 0) || ax <= max) return;
  const room = max * Math.max(roomShare - 1, 1e-3);
  const over = Math.tanh((ax - max) / room);
  st.x = Math.sign(st.x) * (max + room * over);
  st.v *= 1 - over * over;
}

/** softLimit for a lean in two parts (about its own x and z): the size of the whole lean is what is kept to `max`. */
export function softLimitLean(a: SpringState, b: SpringState, max: number, roomShare = TILT_ROOM): void {
  const r = Math.hypot(a.x, b.x);
  if (!(max > 0) || r <= max) return;
  const room = max * Math.max(roomShare - 1, 1e-3);
  const over = Math.tanh((r - max) / room);
  const k = (max + room * over) / r;
  a.x *= k;
  b.x *= k;
  const slow = 1 - over * over;
  a.v *= slow;
  b.v *= slow;
}

/** How wide the blend between the quick spring and the slow one is, radians of tilt (tiltFollow 2). */
const PACE_BLEND = 0.08;

const smooth01 = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

const mixPace = (u: number, h: HoldLook): [number, number] => [
  h.tiltBack + (h.tiltOut - h.tiltBack) * u,
  h.tiltBackDamping + (h.tiltOutDamping - h.tiltBackDamping) * u,
];

/**
 * tiltFollow 2 (the second version): which spring a tilt chases its target with, [rad/s, damping
 * ratio]: the quick one going out (the target farther from upright than the tilt, or over on the
 * other side), the slow one coming back, blended over PACE_BLEND.
 */
export function tiltPace(x: number, target: number, h: HoldLook): [number, number] {
  const ax = Math.abs(x);
  const t = x >= 0 ? target : -target;
  return mixPace(Math.max(smooth01((t - ax) / PACE_BLEND + 0.5), smooth01(-t / PACE_BLEND)), h);
}

/** Per tilt: the target last frame and how far towards the quick spring it is (0 .. 1). */
const pace = new WeakMap<SpringState, { last: number; u: number }>();
/** The target's size has to grow or shrink at least this fast (rad/s) to change springs. */
const PACE_TREND = 0.05;
/** How fast the choice of spring follows (per second), so the spring never changes in a jump. */
const PACE_FOLLOW = 30;

/**
 * tiltFollow 3: which spring a tilt chases its target with. While the target grows (the hand
 * speeding up, or turning back hard: over to the other side past grab.tiltFlip) the quick one, so it turns at once as a card does;
 * while it shrinks (the hand slowing, stopping) the slow, bouncy one, so it rights itself late and
 * swings past a little; while it holds still, whichever it was.
 */
export function tiltPaceByTrend(st: SpringState, target: number, h: HoldLook, dt: number): [number, number] {
  let p = pace.get(st);
  if (!p) pace.set(st, (p = { last: target, u: 1 }));
  if (dt > 0) {
    const grow = (Math.abs(target) - Math.abs(p.last)) / dt;
    // Over to the other side: the hand turning back (quick) only if the new turn is a big one;
    // a small one is the body running past as the hand stops (slow, so it rights itself late).
    const flip = target * p.last < 0;
    const want = flip ? (Math.abs(target) > h.tiltFlip ? 1 : 0) : grow > PACE_TREND ? 1 : grow < -PACE_TREND ? 0 : p.u;
    p.u += (want - p.u) * (1 - Math.exp(-PACE_FOLLOW * dt));
    p.last = target;
  }
  return mixPace(p.u, h);
}

/**
 * The camera as the hand sees it: its right on the map (unit vector, x and z) and how much of an
 * upright line shows on screen (1 = all of it; the cosine of how far the camera looks down).
 * src/sheep/grab.ts sets it every frame; the default is a camera looking level along -z.
 */
const view = { rx: 1, rz: 0, up: 1, card: 0 };

/**
 * `card`: how many metres across, where the held sheep hangs, look as wide on screen as the card
 * (tune grab.tiltCardWidth of the screen's width); 0 = unknown, measure in the sheep's own width.
 */
export function setHoldView(rx: number, rz: number, up: number, card = 0): void {
  const n = Math.hypot(rx, rz);
  if (!(n > 1e-6) || !Number.isFinite(up)) return;
  view.rx = rx / n;
  view.rz = rz / n;
  view.up = Math.max(0.05, Math.min(1, Math.abs(up)));
  view.card = Number.isFinite(card) && card > 0 ? card : 0;
}

/** The camera as set by setHoldView: its right on the map and how much of an upright line shows (read only). */
export function holdView(): Readonly<{ rx: number; rz: number; up: number }> {
  return view;
}

/**
 * tiltFollow 3, the way a dragged card tilts, measured on the screen: speed across the screen (the
 * camera's right) in card widths a second (view.card; else the sheep's own width), times `tiltGain`, is how far it should look
 * turned on screen, at most `tiltMax` (the card: 0.0375 and 60 degrees; up and down the screen does
 * not turn it, as it does not turn the card). That is turned into the lean about the camera's
 * forward line that looks that much on screen (a hanging body seen from above looks turned more
 * than it is, by 1 / view.up), and split into the sheep's own swingZ / swingX. Returns
 * [swingZ, swingX] targets and the most either may be ([.., .., max]).
 */
export function screenTilt(vx: number, vz: number, width: number, heading: number, h: HoldLook): [number, number, number] {
  const across = vx * view.rx + vz * view.rz;
  const most = Math.max(0, Math.min(h.tiltMax, Math.PI / 2 - 1e-3));
  // As the card: the same hand speed across the screen turns it as much, whatever its size.
  const seen = speedTilt(across, view.card > 0 ? view.card : width, h.tiltGain, most);
  const lean = Math.atan(Math.tan(seen) * view.up);
  // The bottom trails behind: displaced against the camera's right by `lean` when going right.
  const tx = -lean * view.rx;
  const tz = -lean * view.rz;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  // (The sheep's own +x on the map is (cos, -sin), its nose (sin, cos); see stepAnim.)
  return [tx * cos - tz * sin, -(tx * sin + tz * cos), Math.atan(Math.tan(most) * view.up)];
}

/** How much of the held size a sheep is at (0 on the ground, 1 held; past 1 as it bounces): kept beside its anim. */
const held = new WeakMap<SheepAnim, SpringState>();

/** The spring for how much of its held size a sheep is at (anim.ts steps it towards 1 in the hand, 0 out of it). */
export function holdSizeSpring(a: SheepAnim): SpringState {
  let st = held.get(a);
  if (!st) held.set(a, (st = { x: 0, v: 0 }));
  return st;
}

/**
 * Its size in the hand as a factor: holdBounce on, 1 + (holdSize - 1) times the bouncing spring
 * above (it pops up past holdSize, settles, and on letting go pops back down past 1); off, the old
 * holdScale following the legs (`dangle`, 0 .. 1).
 */
export function holdSizeOf(a: SheepAnim, h: HoldLook, dangle: number): number {
  // (holdBounce 2: no lasting size in the hand at all; the pick up is one small bounce, src/sheep/grab.ts)
  if (h.holdBounce >= 2) return 1;
  if (h.holdBounce > 0) return 1 + (h.holdSize - 1) * (held.get(a)?.x ?? 0);
  return 1 + (h.holdScale - 1) * dangle;
}

/**
 * Yanked along, it stretches; stopping, it squashes (the squash spring, + = taller). The hand's
 * speed `vx, vz` (m/s) and acceleration `ax, az` (m/s^2): speeding up by one of its widths a second
 * kicks the spring by `holdStretch`. The squash is kept within `holdStretchMax` either way.
 */
export function holdStretch(sq: SpringState, vx: number, vz: number, ax: number, az: number, width: number, h: HoldLook, dt: number): void {
  if (!(h.holdStretch > 0) || !(dt > 0)) return;
  const speed = Math.hypot(vx, vz);
  if (speed > 1e-3) {
    const faster = (vx * ax + vz * az) / speed;
    if (Number.isFinite(faster)) sq.v += (h.holdStretch * faster * dt) / Math.max(width, 1e-3);
  }
  const most = h.holdStretchMax;
  if (sq.x > most || sq.x < -most) {
    sq.x = Math.max(-most, Math.min(most, sq.x));
    sq.v = 0;
  }
}


/** A sheep rolling over the ground after a fling (grab.ts sets it each frame): its turn about its own x and z, radians. */
const rolling = new WeakMap<SheepAnim, { x: number; z: number }>();

/** It rolls: turned `x` about its own side line, `z` about its nose line (about the middle of its body). null: done. */
export function setRoll(a: SheepAnim, roll: { x: number; z: number } | null): void {
  if (roll) rolling.set(a, roll);
  else rolling.delete(a);
}

export function rollOf(a: SheepAnim): { x: number; z: number } | undefined {
  return rolling.get(a);
}

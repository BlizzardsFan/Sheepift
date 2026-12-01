// A sheep in the needle: how it looks (plain numbers, ./looks.ts calls it) and its moments there
// (./index.ts calls them): the jab knocks the lamb flat and pushes it on; each push of the plunger
// swells it a little and knocks bits of wool off it; pressed, a shiver, still, and it grows into a
// big sheep on the mid lift (../acts/curves.ts), stretched at first, with a bounce and a ring.
//
// The needle's beats are written at the line's first speed; ../acts/paced.ts says where they
// really come at the line's pace, and the quick things (the knock, the growing, the bounce) go by
// the seconds since they began.
import { bounce, knock } from '../../stations/curves';
import type { SheepAnim } from '../../sheep/anim';
import type { Sheep } from '../../sheep/sim';
import { level3State } from '../api';
import type { Level3Sheep } from '../api';
import { lift, liftOf } from '../acts/curves';
import { NEEDLE_KNOTS } from '../acts/needle-tracks';
import { snapsAt, snapTimes } from '../acts/needle-snap';
import type { SnapTimes } from '../acts/needle-snap';
import { actsOf } from '../acts/timeline';
import { pacedOf } from '../acts/paced';
import type { Paced } from '../acts/paced';
import type { SheepLook, SheepNumbers } from './looks';
import type { FirstAt, MomentKit, Placed } from './moments';
import { smooth } from './smooth';
import type { Tune } from '../../config/tune';
import { tableFromTune } from '../upgrades';

/** The line's pace now (what its seconds are multiplied by: 1 at the first speed). */
const linePace = (): number => level3State().speed.pace || 1;

/** The needle's clock at a pace. */
export function needleClock(n: SheepNumbers, pace = linePace()): Paced {
  return pacedOf(n.tune, n.acts, 'needle', NEEDLE_KNOTS, pace, n.needleSecs * pace);
}

/** Seconds since a beat of the needle's began (its start, or its end), the work `working` of the way through. */
function sinceBeat(n: SheepNumbers, c: Paced, working: number, beat: string, edge: 'from' | 'to' = 'from'): number {
  const b = n.acts.get('needle').beats[beat];
  return b ? c.since(c.when(b[edge]), working) : -Infinity;
}

/** The line's speed level now (1 .. 3). */
const lineLevel = (): number => level3State().speed.level || 1;

/** The needle's dose upgrade's level now (1 ..). */
const doseLevel = (): number => level3State().upgrades?.needleDose?.level || 1;

/**
 * How big the needle makes a lamb, against a grown sheep's own: as the rules will have it once it is
 * out (its size the dose's, `doseLevel`), as ./looks.ts draws it from then on: so it does not change
 * as the belt takes it on.
 */
export function grownSize(tune: Tune, level = doseLevel()): number {
  const dose = tableFromTune(tune).special.needleDose;
  return 1 + tune.get('level3sheep.doseUp') * (dose[Math.max(0, Math.min(dose.length - 1, level - 1))] ?? 0);
}

/** Whether a lamb grows at once at a speed level (level3actNeedle.snapFrom up), not over the pushes. */
export function growsAtOnce(n: SheepNumbers, level: number): boolean {
  return snapsAt(n.tune, level);
}

/** A lamb in the needle, `working` of the way through (it knows what is coming, it is knocked and pushed on, it grows). */
export function needleLook(s: Readonly<Level3Sheep>, working: number, n: SheepNumbers, clock: number, pace = linePace(), level = lineLevel(), dose = doseLevel()): SheepLook {
  const c = needleClock(n, pace);
  if (growsAtOnce(n, level)) return snapLook(s, working, n, c, grownSize(n.tune, dose), pace, level);
  const u = c.beats(working);
  const at = (ch: string): number => n.acts.at('needle', ch, u);
  const num = (k: string): number => n.acts.num('needle', k);
  // (it knows what is coming: pressed a little, eyes shut; then about to grow: the first level's
  // ripe shiver, and pressed, and still a moment)
  const cringe = Math.max(0, at('cringe'));
  const ripe = Math.max(0, Math.min(1, at('ripe')));
  const brace = Math.max(0, Math.min(1, at('brace')));
  const stuck = Math.max(0, at('plaster'));
  // the jab knocks it flat, swinging back (seconds since the needle got in)
  const hit = knock(sinceBeat(n, c, working, 'jab', 'to'), n.shoveSquash, num('hitRate'), num('hitDie'));
  // (the three pushes: a little bigger at each, and knocked flat, a bigger knock each time, as
  // the first level's cake is eaten: knock(..., 5 Hz, dying at 9))
  const goes = Math.max(0, Math.min(3, Math.round(at('goes') * 3)));
  let knocked = 0;
  ['go1', 'go2', 'go3'].forEach((name, k) => {
    knocked += knock(sinceBeat(n, c, working, name), n.goKnock * [0.85, 1.05, 1.25][k], 5, 9);
  });
  // (just before each push it draws in a little, as the first level's lamb before each bite of the cake)
  let swollen = (1 + n.goSwell) ** goes;
  for (const name of ['go1', 'go2', 'go3']) {
    const t = sinceBeat(n, c, working, name);
    if (t < 0 && t >= -n.preShrinkFrames / 60) swollen *= 1 - n.preShrink;
  }
  // it grows: from the swollen lamb to the big sheep on the mid lift (a little past it, back once),
  // stretched at first and back with it; a bounce a moment in
  const grow = sinceBeat(n, c, working, 'pop');
  const grown = at('grow') > 1e-3 && grow >= 0;
  const big = grownSize(n.tune, dose);
  let size = swollen;
  let stretch = 0;
  let roll = n.ripeShake * ripe * Math.sin(70 * clock);
  if (grown) {
    const mid = liftOf(n.tune, 'mid');
    const k = lift(grow, mid.w, mid.z);
    // (sizes against a grown sheep's own, as the grown sheep is drawn from then on)
    const from = n.lambRatio * swollen;
    size = from + (big - from) * k;
    stretch = num('growStretch') * Math.max(0, 1 - k);
    const b = bounce(grow - num('growPopAfter'), num('growPopTime'), num('growPopTurn'), num('growPopSwell'));
    size *= b.size;
    roll = b.turn;
  }
  const squash = hit + n.cringeSquash * cringe + num('braceSquash') * brace + (grown ? stretch : knocked);
  const r = reaction(n, c, working, n.acts.get('needle').beats.pop?.from ?? 1);
  return { grown, size, layers: grown ? n.bigLayers : n.lambLayers, swell: 0, squash: squash + r.squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: roll + (brace > 0 ? 0 : r.roll), stuck, lift: 0, shut: cringe > 0.5 || ripe > 0 || brace > 0 || r.shut, ripe: grown ? 0 : ripe, ...r.pose };
}

/** How a lamb takes the needle, in place: its head, ears, eyes, legs and a pitch and roll of its body (tune level3actNeedle.look* ...). */
interface Reaction {
  pose: { pitch: number; headDown: number; headTurn: number; ears: number; tuck: number; wide: number };
  roll: number;
  /** Pressed more (below 0), on top of the look's own. */
  squash: number;
  shut: boolean;
}

/**
 * How the lamb takes the needle `working` of the way through, it growing from `growAt` (in the
 * beats, as at the first speed): it looks round at the needle drawn back, ducks as it holds still,
 * is knocked nose down by the hit and kicks, bears the pushes with its head down and eyes shut,
 * rolled one way and the other, looks up as it grows, and then looks round at its rump and blinks.
 */
function reaction(n: SheepNumbers, c: Paced, working: number, growAt: number, pushes?: readonly number[]): Reaction {
  const N = (k: string): number => n.tune.get(`level3actNeedle.${k}` as 'level3actNeedle.lookTurn');
  const beats = n.acts.get('needle').beats;
  const since = (u: number | undefined): number => (u === undefined ? -Infinity : c.since(c.when(u), working));
  const side = N('lookSide') < 0 ? -1 : 1;
  const mid = liftOf(n.tune, 'mid');
  const quick = liftOf(n.tune, 'quick');
  const pose = { pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, wide: 0 };
  let roll = 0;
  let squash = 0;
  let shut = false;
  // drawn back: it looks round at the needle, its body rolled with its head
  const tLook = since(beats.windUp?.from);
  if (tLook >= 0) {
    const k = lift(tLook, mid.w, mid.z);
    pose.headTurn = side * N('lookTurn') * k;
    pose.ears = N('lookEars') * k;
    pose.wide = N('lookWide') * k;
    roll = side * N('lookRoll') * k;
  }
  // held still before the jab: head back round quickly, ducked, ears down, its rump tucked away
  const tHold = since(beats.windUp?.to);
  if (tHold >= 0) {
    const k = lift(tHold, quick.w, quick.z);
    pose.headTurn = side * N('lookTurn') * (1 - k);
    pose.headDown = N('holdDown') * k;
    pose.ears = N('lookEars') + (N('holdEars') - N('lookEars')) * k;
    pose.wide = N('lookWide') * (1 - k);
    pose.pitch = N('holdPitch') * k;
    roll = side * N('lookRoll') * (1 - k);
    squash = N('holdSquash') * k;
  }
  // the hit: knocked nose down and back, a kick of its legs, ears up, eyes wide a moment, then shut
  const tHit = since(beats.jab?.to);
  if (tHit >= 0) {
    const k = lift(tHit, quick.w, quick.z);
    const kick = N('hitTuckFrames') / 60;
    pose.headTurn = 0;
    pose.headDown = N('holdDown') * (1 - k);
    pose.pitch = N('holdPitch') * (1 - k) + knock(tHit, N('hitPitch'), n.acts.num('needle', 'hitRate'), n.acts.num('needle', 'hitDie'));
    pose.tuck = tHit < kick ? N('hitTuck') * Math.sin((Math.PI * tHit) / kick) : 0;
    pose.ears = N('holdEars') + (N('hitEars') - N('holdEars')) * k;
    pose.wide = tHit < N('hitWideFrames') / 60 ? N('hitWide') : 0;
    shut = tHit >= N('hitWideFrames') / 60;
    roll = 0;
    squash = N('holdSquash') * (1 - k);
  }
  // the pushes: it bears them, head down, eyes shut, rolled one way and the other at each (`pushes`:
  // when each comes in the work; the three beats', or the one quick push at the faster speeds)
  const goes = pushes ?? ['go1', 'go2', 'go3'].map((name) => (beats[name] ? c.when(beats[name].from) : Infinity));
  const sinceWork = (at: number): number => (Number.isFinite(at) ? c.since(at, working) : -Infinity);
  const tPush = goes.length ? sinceWork(goes[0]) : -Infinity;
  if (tPush >= 0) {
    const k = lift(tPush, quick.w, quick.z);
    pose.headDown = N('pushDown') * k;
    pose.ears = N('hitEars') + (N('pushEars') - N('hitEars')) * k;
    shut = true;
  }
  goes.forEach((at, i) => {
    roll += side * (i % 2 === 0 ? 1 : -1) * knock(sinceWork(at), N('pushRoll'), 5, 9);
  });
  // growing: it looks up, ears up, eyes wide; then it looks round at its rump, back, and blinks twice
  const tGrow = since(growAt);
  if (tGrow >= 0) {
    const k = lift(tGrow, mid.w, mid.z);
    const after = tGrow - N('afterAt');
    // (let go slowly: an ease over afterRelease s, so its face does not shrink at once)
    const back = after >= 0 ? smooth(Math.min(1, after / Math.max(1e-3, N('afterRelease')))) : 0;
    const from = { down: pose.headDown, ears: pose.ears };
    pose.headTurn = 0;
    pose.pitch = 0;
    pose.tuck = 0;
    pose.headDown = (from.down + (N('growDown') - from.down) * k) * (1 - back);
    pose.ears = (from.ears + (N('growEars') - from.ears) * k) * (1 - back);
    pose.wide = N('growWide') * k * (1 - back);
    roll = 0;
    shut = false;
    if (after >= 0) {
      const turnBack = after - N('afterTurnFor');
      // (the other way from the needle: its face kept to the camera)
      pose.headTurn = -side * N('afterTurn') * (lift(after, mid.w, mid.z) - (turnBack >= 0 ? lift(turnBack, mid.w, mid.z) : 0));
      const blink = turnBack - N('blinkAfter');
      const frames = N('blinkFrames') / 60;
      const gap = N('blinkGap') / 60;
      shut = (blink >= 0 && blink < frames) || (blink >= gap && blink < gap + frames);
    }
  }
  // (all of it eased away over the last endEase s of the go, never cut in one frame)
  const left = c.since(working, 1);
  const end = smooth(Math.min(1, Math.max(0, left / Math.max(1e-3, N('endEase')))));
  for (const k of Object.keys(pose) as (keyof typeof pose)[]) pose[k] *= end;
  return { pose, roll: roll * end, squash: squash * end, shut };
}

/** When the needle's push, pull and the lamb's growing come at a faster speed (../acts/needle-snap.ts), in its work. */
export function snapTimesAt(n: SheepNumbers, pace = linePace(), level = lineLevel()): SnapTimes {
  return snapTimes(n.tune, n.acts, needleClock(n, pace), n.needleSecs * pace, level);
}

/**
 * A lamb in the needle at a speed where it grows at once: as the slow one till the needle is in (it
 * knows what is coming, it is knocked flat by the jab); then the dose goes in in one quick push (it
 * draws in before it and is knocked by it, no bigger), the needle comes out at once, and as it is
 * out of the coat (pressed still the moment before) the lamb grows into the big sheep in one go on
 * the mid lift, stretched at first, with the same bounce.
 */
function snapLook(_s: Readonly<Level3Sheep>, working: number, n: SheepNumbers, c: Paced, big: number, pace: number, level: number): SheepLook {
  const u = c.beats(working);
  const at = (ch: string): number => n.acts.at('needle', ch, u);
  const num = (k: string): number => n.acts.num('needle', k);
  const cringe = Math.max(0, at('cringe'));
  const stuck = Math.max(0, at('plaster'));
  const t = snapTimesAt(n, pace, level);
  const grow = c.since(t.growAt, working);
  const r = reaction(n, c, working, c.beats(t.growAt), [t.pushFrom]);
  if (!(grow >= 0)) {
    // (knocked flat by the jab, swinging back; drawn in just before the push and knocked by it, as
    // the first speed's lamb at its last, but no bigger; pressed still just before it grows)
    const hit = knock(sinceBeat(n, c, working, 'jab', 'to'), n.shoveSquash, num('hitRate'), num('hitDie'));
    const tPush = c.since(t.pushFrom, working);
    const knocked = knock(tPush, n.goKnock * 1.25, 5, 9);
    const size = tPush < 0 && tPush >= -n.preShrinkFrames / 60 ? 1 - n.preShrink : 1;
    const braced = -grow <= n.tune.get('level3actNeedle.snapBraceFrames') / 60;
    const squash = n.cringeSquash * cringe + hit + (braced ? num('braceSquash') : knocked) + r.squash;
    return { grown: false, size, layers: n.lambLayers, swell: 0, squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: braced ? 0 : r.roll, stuck, lift: 0, shut: cringe > 0.5 || braced || r.shut, ripe: 0, ...r.pose };
  }
  const mid = liftOf(n.tune, 'mid');
  const k = lift(grow, mid.w, mid.z);
  // (sizes against a grown sheep's own, as the grown sheep is drawn from then on)
  const size = n.lambRatio + (big - n.lambRatio) * k;
  const b = bounce(grow - num('growPopAfter'), num('growPopTime'), num('growPopTurn'), num('growPopSwell'));
  const squash = num('growStretch') * Math.max(0, 1 - k);
  return { grown: true, size: size * b.size, layers: n.bigLayers, swell: 0, squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: b.turn + r.roll, stuck, lift: 0, shut: r.shut, ripe: 0, ...r.pose };
}

/**
 * A swell that goes once past where it ends and back, `u` of the way (0 .. 1): from 0 up to 1 + over
 * (at 0.6 of the way), then down to 1; 1 from then on. Each half only goes one way.
 */
export function popUp(u: number, over: number): number {
  if (!(u < 1)) return 1;
  if (u < 0.6) return (1 + over) * smooth(u / 0.6);
  return 1 + over * (1 - smooth((u - 0.6) / 0.4));
}

/** How far the needle had got with the sheep each rider carried, last frame (by the sheep's id). */
const lastSeen = new WeakMap<object, { id: number; done: number }>();

/**
 * Its moments in the needle, the first frame each comes (by the line's pace, ../acts/paced.ts):
 * each push (bits of wool), and a moment into its growing a ring round it, a star, bits of wool.
 * (Grown, it is not sent to the first level's growUp as well: its size is the look's own lift.)
 */
export function needleMoments<R extends Placed>(k: MomentKit<R>, r: R, s: Readonly<Level3Sheep>, _look: SheepLook, _a: SheepAnim, _at: FirstAt): void {
  const { tune, fx, sheep } = k;
  const had = lastSeen.get(r);
  if (s.in !== 'needle' || s.done >= 1) {
    lastSeen.delete(r);
    return;
  }
  lastSeen.set(r, { id: s.id, done: s.done });
  if (!had || had.id !== s.id || had.done > s.done) return;
  const acts = actsOf(tune);
  const pace = linePace();
  const secs = tune.get('level3.needleTime') * pace;
  const c = pacedOf(tune, acts, 'needle', NEEDLE_KNOTS, pace, secs);
  const beats = acts.get('needle').beats;
  // (`at` in the work)
  const pastWork = (at0: number, after = 0): boolean => {
    const at = at0 + after / Math.max(1e-3, secs);
    return had.done < at && s.done >= at;
  };
  const past = (u1: number, after = 0): boolean => pastWork(c.when(u1), after);
  // (it grows from the pop beat, or, faster, as the needle is out after its one quick push)
  const level = level3State().speed.level || 1;
  const snap = snapsAt(tune, level) ? snapTimes(tune, acts, c, secs, level) : null;
  const growFrom = snap ? snap.growAt : beats.pop ? c.when(beats.pop.from) : undefined;
  if (growFrom !== undefined && pastWork(growFrom, tune.get('level3actNeedle.growFxAfter'))) {
    // (round the whole sheep's middle, ringOver of its length across, as big as it is growing to)
    const sim = sheep.sim.get(r.sim) as Sheep | undefined;
    const fit = sim ? k.round(r, sim) : null;
    const big = grownSize(tune);
    const long = (fit ? fit.length * big : 2.2) * tune.get('level3actNeedle.ringOver');
    const top = k.starOver(r);
    fx.grow(s.line, r.x, r.y + (top - r.y) * 0.5, r.z, 1.6, r.sim * 7 + 1, top, 'needle', long);
  }
  // (each push of the needle: bits of wool fly off it, more each time, so a push is seen at the game's size)
  if (snap) {
    if (pastWork(snap.pushFrom)) fx.bits(s.line, r.x, r.y + 0.6, r.z, 1.2, r.sim * 7 + 3, Math.round(tune.get('level3actNeedle.pushBits')));
    return;
  }
  ['go1', 'go2', 'go3'].forEach((name, i) => {
    const b = beats[name];
    if (b && past(b.from)) fx.bits(s.line, r.x, r.y + 0.6, r.z, 1.2, r.sim * 7 + 3 + i, Math.round(tune.get('level3actNeedle.pushBits')) + i);
  });
}

// A sheep in the spray: how it looks (plain numbers, ./looks.ts calls it) and its moments there
// (./index.ts calls them). It shuts its eyes and flinches at each puff of water; it waits (the
// drops on it go in); it charges up, shaking and pressed more and more, its coat as it came in;
// pressed and still a moment; then all its wool bursts out at once, on one curve: out of the body
// from nothing, a little past its size and back (../acts/curves.ts, a spring), with a ring, a star
// and bits of wool; then its coat keeps that size to the rollers (it rocks and shakes it from side
// to side, never bigger). The sheep itself keeps the size the needle gave it all the while (its
// head, legs and ears never swell).
//
// The spray's beats are written at the line's first speed; ../acts/paced.ts says where they really
// come at the line's pace, and the quick things go by the seconds since they began.
import { bounce, knock, swing } from '../../stations/curves';
import { coatThick } from '../../sheep/fleece2';
import type { SheepAnim } from '../../sheep/anim';
import type { Sheep } from '../../sheep/sim';
import { level3State } from '../api';
import type { Level3Sheep } from '../api';
import { lift, liftOf } from '../acts/curves';
import { pacedOf } from '../acts/paced';
import type { Paced } from '../acts/paced';
import { PUFF_BEATS, puffsAt, SPRAY_KNOTS } from '../acts/spray-tracks';
import { actsOf } from '../acts/timeline';
import { fluffyShare, fullCoat } from './looks';
import type { SheepLook, SheepNumbers } from './looks';
import type { FirstAt, MomentKit, Placed } from './moments';
import { popUp } from './needle';
import { smooth } from './smooth';

/** The line's pace now (what its seconds are multiplied by: 1 at the first speed). */
const linePace = (): number => level3State().speed.pace || 1;

/** The spray's clock at a pace. */
export function sprayClock(n: Pick<SheepNumbers, 'tune' | 'acts'>, pace = linePace()): Paced {
  return pacedOf(n.tune, n.acts, 'spray', SPRAY_KNOTS, pace, n.tune.get('level3.sprayTime') * pace);
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The layers of wool the spray gives a sheep in it: the sheep's own once the rules have them, else the spray's at its level now (at least one). */
export function sprayLayers(n: Pick<SheepNumbers, 'tune'>, s: Readonly<Level3Sheep>): number {
  if (s.layers > 0) return s.layers;
  const level = level3State().upgrades.sprayThick?.level ?? 1;
  return Math.max(1, Math.round(n.tune.get(`level3.sprayThickLayers${level}` as 'level3.sprayThickLayers1')));
}

/**
 * Seconds since the spray's wool burst out of a big sheep in it (0 or more), or null when it has
 * not (not in the spray, or not yet).
 */
export function sprayed(s: Readonly<Level3Sheep>, n: SheepNumbers, pace = linePace()): number | null {
  if (s.form !== 'big' || s.in !== 'spray') return null;
  const b = n.acts.get('spray').beats.puff;
  if (!b) return null;
  const c = sprayClock(n, pace);
  const t = c.since(c.when(b.from), Math.min(1, s.done));
  return t >= 0 ? t : null;
}

/**
 * How far its wool is out, `t` s after it bursts (0 none, 1 all of it, past 1 past it) with `left`
 * s of the go left from the burst: up on the burst spring (`w` rad/s, damping `z`) to where it is
 * furthest past, then eased back (no swing under) to all the way there by `settle` s (at most
 * `share` of `left`); from then on exactly 1. Past once and back, never twice. When there is little
 * of the go left the spring's part goes quicker, so it is past at most 0.6 of the way to `settle`.
 */
export function burstCurve(t: number, left: number, w: number, z: number, settle: number, share: number): number {
  if (!(t > 0)) return 0;
  const by = Math.max(1e-3, Math.min(settle, share * left));
  if (t >= by) return 1;
  const r = Math.sqrt(Math.max(1e-6, 1 - z * z));
  const top = Math.PI / (w * r);
  const quick = Math.max(1, top / (0.6 * by));
  const at = top / quick;
  if (t < at) return lift(t * quick, w, z);
  const over = Math.exp((-z * Math.PI) / r);
  const u = (t - at) / (by - at);
  return 1 + over * (1 - u * u * (3 - 2 * u));
}

/**
 * A big sheep in the spray, `working` of the way through (`dose`: its size from the dose): sprayed,
 * waiting, charging up, held, and its wool out (as the ball of wool the rules then make of it, at
 * the end).
 */
export function sprayLook(s: Readonly<Level3Sheep>, working: number, n: SheepNumbers, dose: number, _clock: number, pace = linePace()): SheepLook {
  const c = sprayClock(n, pace);
  const u = c.beats(working);
  const at = (ch: string): number => n.acts.at('spray', ch, u);
  const num = (k: string): number => n.acts.num('spray', k);
  const beats = n.acts.get('spray').beats;
  const since = (beat: string): number => (beats[beat] ? c.since(c.when(beats[beat].from), working) : -Infinity);
  const tCharge = since('charge');
  const tHold = since('hold');
  const tPop = since('puff');
  const charged = clamp01(at('charge'));
  let squash = 0;
  let roll = 0;
  const size = dose;
  let layers = n.bigLayers;
  let swell = 0;
  if (tPop >= 0) {
    // all its wool out at once (all its layers from the first frame, never half of them), on one
    // curve: the coat out of the body from nothing to a ball of wool's on the burst spring, past it
    // and back, there and still by burstSettle s (sooner when the go has less left: never after
    // its end), then that size to the rollers. Its press let go on the same curve; it rocks once
    // (popTurn) and its coat shakes from side to side (coatShake, radians): the sheep turning, the
    // coat no bigger. Only the coat grows: the sheep in it keeps its size
    const k = burstCurve(tPop, c.since(c.when(beats.puff.from), 1), num('burstW'), num('burstZ'), num('burstSettle'), num('burstSettleShare'));
    // (as the ball of wool it will be, with the layers the spray gives it at its level now: the
    // rules give the sheep them only once the spray is done with it, and it bursts straight into
    // the big ball of wool, never a plain one first)
    const coat = fullCoat(n, sprayLayers(n, s));
    const thick = coatThick(n.coatLaw, coat.layers, coat.swell);
    layers = coat.layers;
    // (from burstFrom of its thickness on its first frame: a coat of all its layers drawn thinner
    // than that is not seen as wool)
    const from = num('burstFrom');
    swell = thick * (from + (1 - from) * k) - coatThick(n.coatLaw, coat.layers, 0);
    squash = num('holdSquash') * (1 - k);
    // (both begun from rest, and eased away by the end of the go: nothing cut as the belt takes it)
    const b = bounce(tPop - num('popAfter'), num('popTime'), num('popTurn'), 0);
    const end = smooth(clamp01(c.since(working, 1) / Math.max(1e-3, n.tune.get('level3actSpray.endEase'))));
    roll = (b.turn + swing(tPop - num('shakeAfter'), num('coatShake'), 6, 10)) * end;
  } else if (tHold >= 0) {
    // pressed at once and still
    squash = num('holdSquash');
  } else {
    // it flinches at each puff
    PUFF_BEATS.slice(0, puffsAt(n.tune, pace)).forEach((b) => {
      squash += knock(since(b), num('flinchSquash'), 5, 9);
    });
    if (tCharge >= 0) {
      // charging up: shaking and pressed more and more (hardly at first, then hard), its coat as it
      // came in (it does not swell: its size is the needle's)
      const shake = num('chargeShakeFrom') + (num('chargeShake') - num('chargeShakeFrom')) * charged;
      roll = shake * Math.sin(2 * Math.PI * num('chargeHz') * tCharge);
      squash += num('chargeSquash') * charged;
    }
  }
  const r = sprayReaction(n, c, working, pace);
  return { grown: true, size, layers, swell, squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: roll + r.roll, stuck: 1, lift: 0, shut: at('eyes') > 0.5 || r.shut, ripe: 0, ...r.pose };
}

/**
 * How a sheep takes the spray, in place (tune level3actSpray.look* ...): it watches the nozzle come,
 * leaning away; turns away, eyes shut, for the mist, rolled away and lifting a foot at each puff;
 * ducks lower and lower as it charges; looks up at the burst; then shakes its head like a wet dog
 * and looks round at itself the camera's way.
 */
function sprayReaction(n: SheepNumbers, c: Paced, working: number, pace: number): { pose: { pitch: number; headDown: number; headTurn: number; ears: number; tuck: number; wide: number }; roll: number; shut: boolean } {
  const N = (k: string): number => n.tune.get(`level3actSpray.${k}` as 'level3actSpray.lookTurn');
  const beats = n.acts.get('spray').beats;
  const since = (b: string, edge: 'from' | 'to' = 'from'): number => (beats[b] ? c.since(c.when(beats[b][edge]), working) : -Infinity);
  const side = N('lookSide') < 0 ? -1 : 1;
  const slow = liftOf(n.tune, 'slow');
  const quick = liftOf(n.tune, 'quick');
  const pose = { pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, wide: 0 };
  let roll = 0;
  let shut = false;
  // the nozzle coming: it watches it, leaning away
  const tReach = since('reach');
  if (tReach >= 0) {
    const k = lift(tReach, slow.w, slow.z);
    pose.headTurn = side * N('lookTurn') * k;
    pose.ears = N('lookEars') * k;
    roll = side * N('lookRoll') * k;
  }
  // its eyes shut for the mist: head turned away, down, ears flat
  const tShy = since('shut');
  if (tShy >= 0) {
    const k = lift(tShy, quick.w, quick.z);
    pose.headTurn = side * (N('lookTurn') + (-N('shyTurn') - N('lookTurn')) * k);
    pose.headDown = N('shyDown') * k;
    pose.ears = N('lookEars') + (N('shyEars') - N('lookEars')) * k;
    roll = side * N('lookRoll') * (1 - k);
  }
  // each puff: rolled away and a front foot up
  const frames = N('puffTuckFrames') / 60;
  PUFF_BEATS.slice(0, puffsAt(n.tune, pace)).forEach((b) => {
    const t = since(b);
    // (a knock that has died away by half a second: still once it waits)
    if (t >= 0 && t < 0.5) roll += side * knock(t, N('puffRoll'), 5, 9) * (1 - t / 0.5);
    if (t >= 0 && t < frames) pose.tuck = Math.max(pose.tuck, N('puffTuck') * Math.sin((Math.PI * t) / frames));
  });
  // charging: lower and lower (still while held)
  if (since('charge') >= 0) {
    const charged = clamp01(n.acts.at('spray', 'charge', c.beats(working)));
    pose.headDown = N('shyDown') + (N('chargeDown') - N('shyDown')) * charged;
  }
  // the burst: head up, eyes wide, ears up; then a wet dog's shake, and a look at itself
  const tPop = since('puff');
  if (tPop >= 0) {
    const k = lift(tPop, quick.w, quick.z);
    pose.headDown = N('chargeDown') + (N('burstDown') - N('chargeDown')) * k;
    pose.ears = N('shyEars') + (N('burstEars') - N('shyEars')) * k;
    pose.wide = N('burstWide') * k;
    pose.headTurn = side * -N('shyTurn') * (1 - k);
    pose.tuck = 0;
    roll = 0;
    shut = false;
    const tShake = tPop - N('shakeAt');
    if (tShake >= 0) {
      const settle = Math.max(0, 1 - tShake / Math.max(1e-3, N('shakeFor')));
      // (the camera's way first, its face kept to the player)
      pose.headTurn = -side * N('shakeTurn') * Math.sin(2 * Math.PI * N('shakeHz') * tShake) * settle * settle;
      const tLook = tShake - N('shakeFor');
      if (tLook >= 0) {
        const there = lift(tLook, quick.w, quick.z) - (tLook >= N('glanceFor') ? lift(tLook - N('glanceFor'), quick.w, quick.z) : 0);
        pose.headTurn = -side * N('glanceTurn') * there;
        const back = lift(tLook, slow.w, slow.z);
        pose.wide = N('burstWide') * (1 - back);
        pose.ears = N('burstEars') * (1 - back);
        pose.headDown = N('burstDown') * (1 - back);
      }
    }
  }
  // (all of it eased away over the last endEase s of the go, never cut in one frame)
  const end = smooth(Math.min(1, Math.max(0, c.since(working, 1) / Math.max(1e-3, N('endEase')))));
  for (const k of Object.keys(pose) as (keyof typeof pose)[]) pose[k] *= end;
  return { pose, roll: roll * end, shut };
}

/** A big sheep not in the spray (`dose`: its size from the dose): just out of the needle (a change not seen), from a lamb's size up past its own once, and back. */
export function bigLook(_s: Readonly<Level3Sheep>, since: number, n: SheepNumbers, dose: number): SheepLook {
  const size = n.lambRatio + (dose - n.lambRatio) * popUp(since / Math.max(1e-3, n.needlePopTime), n.needleOver);
  return { grown: true, size, layers: n.bigLayers, swell: 0, squash: 0, tint: null, plaster: false, scraps: false, nudge: 0, roll: 0, stuck: 1, lift: 0, shut: false, ripe: 0 };
}

/** How far the spray had got with the sheep each rider carried, last frame (by the sheep's id). */
const lastSeen = new WeakMap<object, { id: number; done: number }>();

/**
 * Its moments in the spray, the first frame each comes (by the line's pace, ../acts/paced.ts): only
 * the wool out (a ring round it, a star, level3actSpray.burstBits bits of wool in all); nothing
 * before it. (Not sent to the first level's growUp as well: its size is the look's own spring.)
 */
export function sprayMoments<R extends Placed>(k: MomentKit<R>, r: R, s: Readonly<Level3Sheep>, _a: SheepAnim, _at: FirstAt): void {
  const { tune, fx, sheep } = k;
  const had = lastSeen.get(r);
  if (s.in !== 'spray' || s.form !== 'big' || s.done >= 1) {
    lastSeen.delete(r);
    return;
  }
  lastSeen.set(r, { id: s.id, done: s.done });
  if (!had || had.id !== s.id || had.done > s.done) return;
  const acts = actsOf(tune);
  const pace = linePace();
  const c = sprayClock({ tune, acts }, pace);
  const beats = acts.get('spray').beats;
  const past = (beat: string): boolean => {
    const b = beats[beat];
    if (!b) return false;
    const at = c.when(b.from);
    return had.done < at && s.done >= at;
  };
  if (past('puff')) {
    // (round the whole sheep's middle, ringOver of its length across, as big as the ball of wool it is becoming)
    const sim = sheep.sim.get(r.sim) as Sheep | undefined;
    const fit = sim ? k.round(r, sim) : null;
    const dose = 1 + tune.get('level3sheep.doseUp') * s.size;
    const fluffy = fluffyShare({ fluffyUp: tune.get('level3sheep.fluffyUp') }, sprayLayers({ tune }, s));
    const long = (fit ? fit.length * dose * (1 + fluffy) : 2.6) * tune.get('level3actSpray.ringOver');
    const top = k.starOver(r);
    fx.grow(s.line, r.x, r.y + (top - r.y) * 0.5, r.z, 2, r.sim * 7 + 2, top, 'needle', long);
    // (the ring and the star bring sheepMotion.growMotes bits of wool; the rest of burstBits with them)
    const more = Math.round(tune.get('level3actSpray.burstBits')) - Math.round(tune.get('sheepMotion.growMotes'));
    if (more > 0) fx.bits(s.line, r.x, r.y + (top - r.y) * 0.5, r.z, 2, r.sim * 7 + 3, more);
  }
}

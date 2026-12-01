// A ball of wool, and a sheep in the rollers: how it looks (plain numbers, ./looks.ts calls it) and
// its moment there (./index.ts calls it): the wool goes a go at a time while it is pulled at the
// roller and shivers, then it is bare and put down (under the roller: it is seen again as the belt
// takes it out, ./canner.ts).
import { putDown } from '../../sheep/anim';
import { knock, swing } from '../../stations/curves';
import { coatThick } from '../../sheep/fleece2';
import { lift, liftOf } from '../acts/curves';
import type { Paced } from '../acts/paced';
import { rollerClock, rollerGo } from '../acts/roller-tracks';
import { through } from '../acts/timeline';
import { level3State } from '../api';
import type { SheepAnim } from '../../sheep/anim';
import type { Level3Sheep } from '../api';
import type { SheepLook, SheepNumbers } from './looks';
import type { FirstAt, MomentKit, Placed } from './moments';

/** How far out a sheep holds its head for a coat of so many layers, metres (as src/sheep/anim.ts has it: tune sheepLook2.headOut0 .. headOut6). */
function headOutFor(n: SheepNumbers, coat: number): number {
  const by = [0, 1, 2, 3, 4, 5, 6].map((k) => n.tune.get(`sheepLook2.headOut${k}` as 'sheepLook2.headOut0'));
  const at = Math.max(0, Math.min(by.length - 1, coat));
  const k = Math.min(by.length - 2, Math.floor(at));
  return by[k] + (by[k + 1] - by[k]) * (at - k);
}

/**
 * A ball of wool whose coat is drawn with so many layers and so much swell now (`puffed`: as it
 * stays, or in its puff: ./spray.ts); in the rollers, going a go at a time (and bare at the end).
 * It keeps still while its wool goes (playtest: its head going in with each layer looked like it
 * was shrinking, and it shook all the while): its head stays out where its full coat held it, its
 * body is not pulled up or stretched; only its coat gets thinner, a layer at a time as each ring of
 * wool closes round the roller (../acts/roll.ts rollGo has the moments), and it shivers once, a
 * short while, as each comes off. Bare, its head comes in once to where a bare sheep holds it, on
 * the mid lift (a little past and back).
 */
export function rollerLook(s: Readonly<Level3Sheep>, n: SheepNumbers, dose: number, _clock: number, puffed: { layers: number; swell: number }): SheepLook {
  const working = s.in !== null && s.done < 1 ? s.done : null;
  let { layers, swell } = puffed;
  let rollerRoll = 0;
  let squash = 0;
  let headOut: number | undefined;
  const pose = { pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, wide: 0 };
  let shut = false;
  if (s.in === 'rollers' && working !== null) {
    const R = (k: string): number => n.acts.num('roller', k);
    const b = n.acts.get('roller').beats;
    const goes = Math.max(1, Math.round(n.rollGoes));
    // (the seconds of the work as the line goes now: the moments in a go are in seconds)
    const secs = n.rollerSecs * (level3State().speed.pace || 1);
    // (on the rollers' clock: the goes shrink with the line, the press nearly keeps its length)
    const c = rollerClock(n.tune, n.acts, secs);
    const go = rollerGo(n.acts, c, working, goes, secs);
    const u = c.beats(working);
    const off = Math.min(1, go.parted / goes);
    const bare = off >= 1 - 1e-6;
    // pressed a little as the roller comes down on it
    squash = -R('sinkSquash') * Math.sin(Math.PI * through(b.start, u));
    // a layer off: one shiver, rolled one way and the other, dying away to nothing in layerShiverFrames frames
    const shiverFor = R('layerShiverFrames') / 60;
    if (go.since >= 0 && go.since < shiverFor) rollerRoll = R('layerShiver') * (1 - go.since / shiverFor) ** 2 * Math.sin(2 * Math.PI * R('layerShiverHz') * go.since);
    const r = rollerReaction(n, c, working, go, bare);
    Object.assign(pose, r.pose);
    shut = r.shut;
    rollerRoll *= r.end;
    // its head where its full coat held it; bare, in once to a bare sheep's on a springy lift
    // (headInW / headInZ: further past and back than the mid lift)
    const full = headOutFor(n, n.fullLayers);
    headOut = full;
    // (whole layers only: a layer half gone is drawn half see-through; less wool is a thinner,
    // flatter coat, by the swell: a ball of wool's extra reach too, as its wool goes. The sheep in
    // it keeps its size)
    const coatAt = (o: number): { layers: number; swell: number } => {
      const left = layers * (1 - o);
      const whole = Math.ceil(left - 1e-6);
      return { layers: whole, swell: swell * (1 - o) - n.rollSink * o - (whole - left) * n.layerStep };
    };
    const thick = (c: { layers: number; swell: number }): number => coatThick(n.coatLaw, c.layers, c.swell);
    // the coat it had before the last layer came off
    const was = go.parted > 0 ? coatAt((go.parted - 1) / goes) : null;
    if (bare) {
      const t = go.since;
      headOut = full + (headOutFor(n, 0) - full) * lift(t, R('headInW'), R('headInZ'));
      // (its last layer goes in bareGone frames, quickly at first: a coat that thin is let go of, not cut)
      const gone = Math.max(1e-3, R('bareGone') / 60);
      if (was && t < gone) {
        const x = t / gone;
        const k = 1 - (1 - x) ** 3;
        return { grown: true, size: dose, layers: was.layers, swell: was.swell - thick(was) * k, squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: rollerRoll, stuck: 1, lift: 0, shut, ripe: 0, ...pose, headOut };
      }
      // (bare: the body the needle grew it to, only its coat gone; stretched as a bare sheep is over
      // bareIn frames, not in one; clean: nothing is left on its back)
      const k = 1 - (1 - Math.max(0, Math.min(1, (t - gone) / Math.max(1e-4, n.bareIn / 60)))) ** 2;
      return { grown: true, size: dose, layers: 0, swell: 0, squash: n.bareStretch * k + squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: rollerRoll, stuck: 1, lift: 0, shut, ripe: 0, ...pose, headOut };
    }
    const now = coatAt(off);
    layers = now.layers;
    swell = now.swell;
    // a layer off: the coat springs in to the next layer's thickness (a little past it and back, on
    // layerSpringW / layerSpringZ) and is squeezed layerPop m more on top, springing back once
    // (layerPopHz, dying at layerPopDecay): never cut from one layer to the next in a frame
    // (all of it gone by the time the next layer comes off, faster at the faster speeds, so the
    // next one springs from where this one rests)
    if (was && go.since >= 0) {
      const t = go.since;
      const gap = ((c.when(b.shear.to) - c.when(b.shear.from)) / goes) * secs;
      const fade = 1 - smooth01((t - 0.55 * gap) / Math.max(1e-3, 0.4 * gap));
      swell += ((thick(was) - thick(now)) * (1 - lift(t, R('layerSpringW'), R('layerSpringZ'))) - swing(t, R('layerPop'), R('layerPopHz'), R('layerPopDecay'))) * fade;
    }
  }
  return { grown: true, size: dose, layers, swell, squash, tint: null, plaster: false, scraps: false, nudge: 0, roll: rollerRoll, stuck: 1, lift: 0, shut, ripe: 0, ...pose, ...(headOut === undefined ? {} : { headOut }) };
}

/**
 * How a sheep takes the rollers, in place (tune level3actRoller.look* ...): it looks up at the
 * roller coming down and ducks as it is on it, and stays ducked while its wool goes; as each layer
 * comes off its ears flap; bare, it is still a moment, wide eyed, then looks down round at itself
 * the camera's way. All eased away by the end of the go; `end` is that ease (1 .. 0).
 */
function rollerReaction(n: SheepNumbers, c: Paced, working: number, go: ReturnType<typeof rollerGo>, bare: boolean): { pose: { pitch: number; headDown: number; headTurn: number; ears: number; tuck: number; wide: number }; shut: boolean; end: number } {
  const N = (k: string): number => n.tune.get(`level3actRoller.${k}` as 'level3actRoller.lookDown');
  const b = n.acts.get('roller').beats;
  const side = N('lookSide') < 0 ? -1 : 1;
  const mid = liftOf(n.tune, 'mid');
  const quick = liftOf(n.tune, 'quick');
  const pose = { pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, wide: 0 };
  let shut = false;
  const tStart = c.since(c.when(b.start.from), working);
  const tDown = c.since(c.when(b.start.to), working);
  // the roller coming down: it looks up at it
  if (tStart >= 0) {
    const k = lift(tStart, mid.w, mid.z);
    pose.headDown = N('lookDown') * k;
    pose.ears = N('lookEars') * k;
    pose.wide = N('lookWide') * k;
  }
  // down on it: it ducks, eyes shut a moment
  if (tDown >= 0) {
    const k = lift(tDown, quick.w, quick.z);
    pose.headDown = N('lookDown') + (N('duckDown') - N('lookDown')) * k;
    pose.ears = N('lookEars') + (N('duckEars') - N('lookEars')) * k;
    pose.wide = N('lookWide') * (1 - k);
    shut = tDown < N('duckShut');
  }
  // a layer off as its ring closes: its ears flap
  if (Number.isFinite(go.since) && go.since >= 0 && go.since < 1) pose.ears += knock(go.since, N('dropEars'), 6, 10);
  // bare: it settles; then, once the roller lifts off it and its head is out of the wool (the stop
  // beat), it is still and wide eyed a moment, then looks down round at itself the camera's way
  if (bare && Number.isFinite(go.since)) {
    pose.tuck = 0;
    pose.pitch = 0;
    shut = false;
    const still = Math.max(0, 1 - lift(go.since, quick.w, quick.z));
    pose.headDown = pose.headDown * still;
    pose.ears = pose.ears * still;
    const t = c.since(c.when(b.stop.from), working);
    if (t >= 0) {
      pose.wide = N('bareWide') * lift(t, mid.w, mid.z) * (t < N('bareStill') ? 1 : Math.max(0, 1 - smooth01((t - N('bareStill')) / 0.3)));
      const tLook = t - N('bareStill');
      if (tLook >= 0) {
        const there = lift(tLook, mid.w, mid.z) - (tLook >= N('bareLook') ? lift(tLook - N('bareLook'), mid.w, mid.z) : 0);
        pose.headDown += N('bareDown') * there;
        pose.headTurn = -side * N('bareTurn') * there;
      }
    }
  }
  // (all of it eased away over the last endEase s of the go, never cut in one frame)
  const end = smooth01(c.since(working, 1) / Math.max(1e-3, N('endEase')));
  for (const k of Object.keys(pose) as (keyof typeof pose)[]) pose[k] *= end;
  return { pose, shut, end };
}

/** 0 .. 1 eased in and out (smoothstep), clamped. */
function smooth01(v: number): number {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
}

/** Its moment in the rollers, the first frame it comes: put down as the roller stops dead. */
export function rollerMoments<R extends Placed>(k: MomentKit<R>, s: Readonly<Level3Sheep>, a: SheepAnim, at: FirstAt): void {
  if (s.in === 'rollers' && at('roller', 'still')) putDown(a, k.sheep.look, 0.28);
}

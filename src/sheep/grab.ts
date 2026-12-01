// The hand: press on a sheep to pick it up, move to carry it, let go to put it down. Let go over
// another sheep and the two become one bigger sheep; shake it left and right and its wool comes
// off. Esc / a second button puts it back where it was picked up.
//
// A sheep in the hand is out of the sim (sim.hold). Its spot on the map follows the pointer on a
// spring; anim.ts makes it hang and swing from there. After the press it is still in the hand's
// care while it falls, flies back or sinks into the other sheep; then it is given back to the sim.
//
// Events (ctx.bus): sheep:grab on pick up, sheep:drop on touch down, sheep:merge when two became
// one, sheep:shear for every shake that took wool off. The wool that flies off is drawn elsewhere.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Ctx } from '../main';
import { installPointer } from '../hud/pointer';
import type { PressSession } from '../input/press';
import { createApproachTracker, createPointerTrail, carriedOnto, letGoChoice, ringAfterShake, ringFor, wasClick } from './aim';
import type { ApproachTracker, PointerTrail } from './aim';
import { kickFor, putDown, pickUp, pop, protest, shorn, spring } from './anim';
import type { SheepAnim, SpringState } from './anim';
import { buildGrabFx } from './fx';
import { POP_PEAK, fitRoll, flingOffset, pickPop, rollAt, rollPlan } from './hold-feel';
import type { RollPlan } from './hold-feel';
import { startThrow, stepThrow } from './throw';
import type { ThrowParams, ThrowState } from './throw';
import { setHoldView, setRoll } from './hold-tilt';
import { patDown, patUp, setSkid } from './hold-head';
import { startSkid, stepSkid } from './skid';
import { clearLanding, flightTime } from './throw';
import type { SkidParams, SkidState } from './skid';
import { installStartle } from './startle';
import type { SheepHandle } from './index';
import { createPicker } from './pick';
import { outFirst } from './round';
import type { HandFloor } from './round';
import { createShakeDetector } from './shake';
import { bodyRadius, layersOf, shakesLeft } from './sim';
import type { Sheep, SheepSim } from './sim';
import { createSwingMemory } from '../wool/swing';

/** Sheep presses go first; the ground takes what is left (src/input/press.ts). */
export const GRAB_PRIORITY = 10;

type Phase = 'held' | 'fall' | 'back' | 'merge' | 'roll' | 'throw' | 'skid';

interface Carry {
  id: number;
  phase: Phase;
  /** Where the sheep's spot on the map is now, and its speed (the follow spring). */
  x: SpringState;
  z: SpringState;
  /** Feet off the ground, metres, and how fast that changes. */
  lift: SpringState;
  /** Where the hand wants it (held), or where it is headed. */
  toX: number;
  toZ: number;
  /** Where it was picked up. */
  fromX: number;
  fromZ: number;
  /** Seconds in this phase, and where the phase began. */
  t: number;
  startX: number;
  startZ: number;
  startLift: number;
  /** Let go moving (fall): it drifts to its spot easing out from the speed it had, not at an even pace. */
  flung: boolean;
  /** Let go fast: once down it rolls on that way (dx, dz a unit vector; speed in card widths a second). */
  rollWant: { dx: number; dz: number; speed: number } | null;
  /** Rolling (roll): the plan and which way. */
  rolling: { plan: RollPlan; dx: number; dz: number } | null;
  /** Thrown (throw): flying, tumbling and settling, src/sheep/throw.ts. */
  thrown: ThrowState | null;
  /** Flung along its own length (skid): diving, braking on its face, getting up, src/sheep/skid.ts; and which end leads (1 its nose, -1 its tail). */
  skidding: SkidState | null;
  skidEnd: number;
  /** Tail first and sitting: it brakes on its rump, nose up (grab.skidSit). */
  skidSit: boolean;
  /** Seconds since the last puff its face threw up. */
  skidPuff: number;
  /** Thrown short so as not to land on another sheep: how fast it goes up all the same (m/s; undefined: as its speed has it). */
  throwRise?: number;
  /** Sliding or tumbling into another sheep, it has made that one hop aside once. */
  bumped?: boolean;
  /** The sheep it would merge with if let go now (held: the one the ring is on), or merges with (merge). */
  target: number | null;
  /** Seconds `target` has been the same sheep (held). */
  targetT: number;
  /**
   * The sheep the hand is aimed at (held): carried onto it and come to rest there. The ring is on
   * it, except after a shake until it has been aimed at it grab.mergeAfterShake s (`aimedT`, from
   * the last shake).
   */
  aimed: number | null;
  aimedT: number;
  /**
   * The sheep it hangs over (held): the same as `target`, except over a sheep the player did not
   * carry it onto, which it would land beside (no ring on that one).
   */
  over: number | null;
  /** Wool came off it while in the hand this time. */
  shook: boolean;
  /**
   * Who brought it and each other sheep together since the pick up: the hand, or their walking.
   * The hand is where the pointer is on the map (at the height the wool hung at the pick up), not
   * the held sheep's own spot: that one jumps under the pointer when it is lifted, and that jump
   * is not the player carrying it anywhere.
   */
  aim: ApproachTracker;
  aimHeight: number;
  aimFresh: boolean;
  /**
   * The same for the pointer at the height of a standing sheep's middle: pointing the cursor at a
   * sheep's body. Lifted, it hangs a good way nearer the camera than the sheep the cursor is on.
   */
  aimSeen: ApproachTracker;
  seenHeight: number;
  /** The pointer's path lately (screen px): the ring waits for the hand to come to rest. */
  trail: PointerTrail;
  /** The drop sink it would go into if let go now (held), or null (see GrabHandle.addSink). */
  sink: DropSink | null;
  /** Let go or sent back from over something (GrabHandle.floor): out past it first, never lower than it till then (fall, back). */
  round: boolean;
  /** Held up over something (GrabHandle.floor) and not yet back down at the hand's height: on the softer spring (level2Feel). */
  overUp?: boolean;
  /** Where the hand was taking it last frame (holdOver: how fast the hand goes). */
  overHand?: [number, number];
  /** The spot on the ground the hanging body is seen over from the camera (it is in front of its shadow). */
  seeX: number;
  seeZ: number;
  /**
   * The press that picked it up: game time, where on the screen (client px; NaN when picked up
   * by the test hooks) and the farthest the pointer has been from there since. A short press
   * that barely moved is a click (see clicked()).
   */
  pressT: number;
  pressX: number;
  pressY: number;
  wander: number;
}

/** How high a sheep's middle is, as a share of the height of its back. */
const MIDDLE = 0.56;
/** Flung along its length, it turns to fly straight this fast (per second). */
const SKID_TURN = 12;
/** Braking on its face it throws up a small puff this often, seconds. */
const SKID_PUFF_GAP = 0.07;
/** A sheep under a pat stands still this much longer than a click may last, seconds. */
const PAT_STAND = 0.4;

/**
 * Somewhere else a held sheep can be let go into, such as a machine or a feeding rack
 * (GrabHandle.addSink). While the sheep hangs over one, no landing spot is drawn: the sink shows
 * its own cue instead, and letting go there hands the sheep to it.
 */
export interface DropSink {
  /**
   * Would it take this sheep if it were let go now? (x, z): the spot under the sheep, where it
   * would land; (seeX, seeZ): the ground its body is seen over from the camera. A number for yes
   * (the smallest wins when two would), null for no.
   */
  over(id: number, x: number, z: number, seeX: number, seeZ: number): number | null;
  /** Height (metres) the feet of a sheep hanging over it are held at, at least. */
  top?(): number;
  /** The sheep that would go in if let go now, or null. Called every tick. */
  cue(id: number | null): void;
  /**
   * Let go over it: the sheep is the sink's from now on. It is still held in the sim (sim.hold),
   * its spot at (x, z), its feet `lift` m up, moving at (vx, vz) m/s; the sink moves it
   * (sim.carry, the anim's lift) and in the end releases or removes it.
   */
  take(id: number, x: number, z: number, lift: number, vx: number, vz: number): void;
  /** Is this sheep the sink's now (on its way in)? It cannot be picked up meanwhile. */
  has?(id: number): boolean;
}

/** Something that may have had a sheep that is picked up (GrabHandle.origin). */
export interface PickOrigin {
  /** It is picked up: how high its feet were (metres; 0: it stood on the ground). */
  taken(id: number): number;
  /** It was only clicked, or the pick up is called off: does it go back there (as DropSink.take)? */
  back(id: number, x: number, z: number, lift: number, vx: number, vz: number): boolean;
}

export interface GrabHandle {
  /** The sheep in the hand now (the press), or null. */
  readonly held: number | null;
  /** Every sheep the hand is busy with (in the hand, falling, flying back, merging). */
  busy(id: number): boolean;
  /** Pick up a sheep as if pressed on (the hand at its spot). False if it does not exist or is busy. */
  grab(id: number): boolean;
  /** Let go of the sheep in the hand with its spot at (x, z): there it lands, or merges with the sheep it is over. */
  dropAt(x: number, z: number): boolean;
  /** As if the hand let go now (where it is). */
  release(): boolean;
  /** Esc: back to where it was picked up. */
  cancel(): boolean;
  /** One shake of a sheep, as the hand does it: wool off and a pop, or a protest when shorn. Returns the puffs. */
  shake(id: number): number;
  /** Can two sheep become one? (At the start: yes.) Off, one let go over another lands beside it. */
  merging(on: boolean): void;
  /** Something other than the ground may have a sheep that is picked up (see PickOrigin). */
  origin(o: PickOrigin): void;
  /** Somewhere else a held sheep can be let go into; returns a function that takes it away again. */
  addSink(sink: DropSink): () => void;
  /** What stands on the map that a sheep in the hand is held over, and comes down round when let go (none unless set; null: none again). */
  floor(f: HandFloor | null): void;
}

export function installGrab(ctx: Ctx, sheep: SheepHandle): GrabHandle {
  const { camera, renderer, time, tune, bus } = ctx;
  const canvas = renderer.domElement;
  const fx = buildGrabFx(ctx.scene, tune);
  const picker = createPicker(canvas, camera, sheep, () => tune.get('grab.pickSlack'));
  const shaker = createShakeDetector(() => ({
    speed: tune.get('grab.shakeSpeed'),
    travel: tune.get('grab.shakeTravel'),
    gap: tune.get('grab.shakeGap'),
  }));

  const swing = createSwingMemory();
  let sim: SheepSim = sheep.sim;
  const carries: Carry[] = [];
  /** Places other than the ground a held sheep can be let go into (none unless something adds one). */
  const sinks: DropSink[] = [];
  let origin: PickOrigin | null = null;
  /** What it is held over (GrabHandle.floor); none unless something sets it. */
  let under: HandFloor | null = null;
  let mergeOn = true;
  let pressId: number | null = null;
  /** The pointer, client px, while a press is on. */
  let pointer: { x: number; y: number } | null = null;

  const find = (id: number): Carry | undefined => carries.find((c) => c.id === id);
  const busy = (id: number): boolean => carries.some((c) => c.id === id) || (sinks.length > 0 && sinks.some((k) => k.has?.(id) === true));
  const animOf = (id: number): SheepAnim | undefined => sheep.animOf(id);

  // ----- where the hand is on the map

  const ray = new Raycaster();
  const ndc = new Vector2();
  const plane = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();

  /** Height of the top of a sheep's wool while it hangs from the hand (world metres). */
  const handHeight = (s: Readonly<Sheep>): number => tune.get('grab.lift') + sheep.topOf(s.id);

  /** The spot on the map under the hand: the pointer's ray meets the height the top of the wool hangs at. */
  function handSpot(s: Readonly<Sheep>, clientX: number, clientY: number): [number, number] | null {
    return spotAt(handHeight(s), clientX, clientY);
  }

  /** Where the pointer's ray meets the height `y` (metres), on the map. */
  function spotAt(y: number, clientX: number, clientY: number): [number, number] | null {
    const view = canvas.getBoundingClientRect();
    if (view.width <= 0 || view.height <= 0) return null;
    camera.updateMatrixWorld();
    ndc.set(((clientX - view.left) / view.width) * 2 - 1, -((clientY - view.top) / view.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    plane.constant = -y;
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return [hit.x, hit.z];
  }

  /**
   * How many metres across, where the first held sheep hangs, look as wide on screen as the card
   * of the card game (grab.tiltCardWidth of the canvas's width); 0 with nothing held.
   */
  function cardAcross(rx: number, rz: number, held?: Carry): number {
    const c = held ?? carries.find((k) => k.phase === 'held');
    const s = c ? sim.get(c.id) : undefined;
    const view = canvas.getBoundingClientRect();
    if (!c || !s || !(view.width > 0)) return 0;
    const y = c.lift.x + sheep.topOf(s.id);
    const a = across.set(c.x.x, y, c.z.x).project(camera);
    const ax = a.x;
    const b = across.set(c.x.x + rx, y, c.z.x + rz).project(camera);
    const pxPerMetre = (Math.abs(b.x - ax) * view.width) / 2;
    return pxPerMetre > 1e-6 ? (tune.get('grab.tiltCardWidth') * view.width) / pxPerMetre : 0;
  }
  const across = new Vector3();

  // ----- starting and ending

  function begin(id: number): boolean {
    const s = sim.get(id);
    if (!s || busy(id) || pressId !== null) return false;
    sim.hold(id);
    const from = origin?.taken(id) ?? 0;
    carries.push({
      id,
      phase: 'held',
      x: { x: s.x, v: 0 },
      z: { x: s.z, v: 0 },
      lift: { x: from, v: 0 },
      toX: s.x,
      toZ: s.z,
      fromX: s.x,
      fromZ: s.z,
      t: 0,
      startX: s.x,
      startZ: s.z,
      startLift: 0,
      flung: false,
      rollWant: null,
      rolling: null,
      thrown: null,
      skidding: null,
      skidEnd: 1,
      skidSit: false,
      skidPuff: 0,
      target: null,
      targetT: 0,
      aimed: null,
      aimedT: 0,
      over: null,
      shook: false,
      aim: createApproachTracker(),
      aimHeight: handHeight(s),
      aimFresh: true,
      aimSeen: createApproachTracker(),
      seenHeight: sheep.topOf(id) * 0.55,
      trail: createPointerTrail(),
      sink: null,
      round: false,
      seeX: s.x,
      seeZ: s.z,
      pressT: time.now,
      pressX: NaN,
      pressY: NaN,
      wander: 0,
    });
    pressId = id;
    shaker.reset();
    const a = animOf(id);
    if (a) {
      pickUp(a, sheep.look);
      // (holdBounce 2: the pick up is one small bounce, up to holdSize at its biggest and back to its own size; it is not bigger in the hand)
      const juice = tune.get('grab.holdBounce') >= 2 ? (tune.get('grab.holdSize') - 1) / (POP_PEAK * Math.max(tune.get('grab.popScale'), 1e-3)) : tune.get('grab.pickPop');
      pickPop(a, sheep.look, juice, tune.get('grab.pickPopTime'));
    }
    bus.emit('sheep:grab', { id });
    return true;
  }

  // ----- a press that may yet be a pat (grab.tapPat)

  /**
   * Pressed on a sheep and not picked up yet: where and when (CSS px, game time), and the farthest
   * the pointer has been from there. Let go like this, it was a pat on the head.
   */
  let patting: { id: number; x: number; y: number; t: number; wander: number } | null = null;

  /**
   * A press on this sheep starts as a pat: nothing has it in the hand. Asleep, or on one of the
   * things (held in the sim there: eating, drinking), it is patted too and sleeps, eats or drinks
   * on; held on, or moved, it is picked up as any other.
   */
  function canPat(id: number): boolean {
    const s = sim.get(id);
    return tune.get('grab.tapPat') > 0 && !!s && (!s.held || !!animOf(id)?.placed) && !busy(id) && pressId === null;
  }

  function patStart(id: number, x: number, y: number): void {
    patting = { id, x, y, t: time.now, wander: 0 };
    const a = animOf(id);
    if (a) patDown(a);
    // It stands still under the hand (when it can), a little longer than a click may last.
    sim.stand(id, tune.get('sheepMotion.tapPress') + PAT_STAND);
  }

  /** The hand off its head; with `done`, that was a pat (it is pleased). */
  function patEnd(done: boolean): void {
    const p = patting;
    if (!p) return;
    patting = null;
    const a = animOf(p.id);
    if (a) patUp(a);
    if (done && sim.get(p.id)) bus.emit('sheep:pat', { id: p.id });
  }

  /** The press goes on (the pointer moved away, or it lasted too long for a click): it is picked up after all. False: it cannot be. */
  function patToGrab(): boolean {
    const p = patting;
    if (!p) return false;
    patEnd(false);
    if (!begin(p.id)) return false;
    const c = find(p.id)!;
    c.pressT = p.t;
    c.pressX = p.x;
    c.pressY = p.y;
    c.wander = p.wander;
    setCursor('grabbing');
    return true;
  }

  function phase(c: Carry, next: Phase): void {
    c.phase = next;
    c.t = 0;
    c.startX = c.x.x;
    c.startZ = c.z.x;
    c.startLift = c.lift.x;
    c.flung = false;
    c.rollWant = null;
    c.rolling = null;
    c.thrown = null;
    c.skidding = null;
    c.throwRise = undefined;
    c.bumped = false;
    // (over something it will come down beside, and up over it: out past it first)
    const [tx, tz] = next === 'back' ? [c.fromX, c.fromZ] : [c.toX, c.toZ];
    const over = under && (next === 'fall' || next === 'back') ? under(c.id, c.x.x, c.z.x, tx, tz) : 0;
    c.round = over > 0 && c.lift.x + 1e-3 >= over;
    if (c.id === pressId) pressId = null;
  }

  /** Its way to (tx, tz) at u of the time: straight, or (round) out past what it is over first. */
  const along = (c: Carry, u: number): number => (c.round ? outFirst(u) : u);
  /** Coming down round something (c.round): its feet no lower than that till it is past it, nor higher than it was let go at. */
  function keepOver(c: Carry, tx: number, tz: number): void {
    if (!c.round || !under) return;
    const least = Math.min(c.startLift, under(c.id, c.x.x, c.z.x, tx, tz));
    if (c.lift.x >= least) return;
    c.lift.x = least;
    c.lift.v = Math.max(c.lift.v, 0);
  }

  /** How many points along its way ahead (and to the hand) holdOver looks at. */
  const OVER_LOOKS = 6;
  /**
   * Held, with something on the map it may be over (GrabHandle.floor): lifted over what it will be
   * over a little ahead of it (level2Feel.overLead s on its way, and anywhere on the way to the
   * hand), on a spring, and down again after it; where it is not up yet it is held back at the
   * edge of the thing (from x0, z0, where it was) till it is, never in it nor put on top in a jump.
   */
  function holdOver(c: Carry, x0: number, z0: number, base: number, follow: number, damping: number, dt: number): void {
    const floor = under;
    if (!floor) return;
    const lead = tune.get('level2Feel.overLead');
    // (the hand's own speed: the faster it goes, the further on it looks)
    const [px, pz] = c.overHand ?? [c.toX, c.toZ];
    const hvx = dt > 0 ? (c.toX - px) / dt : 0;
    const hvz = dt > 0 ? (c.toZ - pz) / dt : 0;
    c.overHand = [c.toX, c.toZ];
    let need = floor(c.id, c.x.x, c.z.x);
    for (let k = 1; k <= OVER_LOOKS; k++) {
      const u = k / OVER_LOOKS;
      need = Math.max(
        need,
        floor(c.id, c.x.x + c.x.v * lead * u, c.z.x + c.z.v * lead * u),
        floor(c.id, c.x.x + (c.toX - c.x.x) * u, c.z.x + (c.toZ - c.z.x) * u),
        floor(c.id, c.toX + hvx * lead * u, c.toZ + hvz * lead * u),
      );
    }
    const want = Math.max(base, need);
    if (want > base + 1e-3) c.overUp = true;
    else if (c.overUp && Math.abs(c.lift.x - base) < 0.03 && Math.abs(c.lift.v) < 0.3) c.overUp = false;
    if (c.overUp) spring(c.lift, want, tune.get('level2Feel.overFollow'), tune.get('level2Feel.overDamping'), dt);
    else spring(c.lift, want, follow, damping, dt);
    const high = (x: number, z: number): boolean => floor(c.id, x, z) > c.lift.x + 1e-3;
    if (high(c.x.x, c.z.x) && !high(x0, z0)) {
      // Not up yet: as far as it may go toward the hand this frame, and on from there as it rises.
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) / 2;
        if (high(x0 + (c.x.x - x0) * m, z0 + (c.z.x - z0) * m)) hi = m;
        else lo = m;
      }
      // (its speed stays the hand's: let go now, it is flung on at the thing as the hand was going)
      c.x.x = x0 + (c.x.x - x0) * lo;
      c.z.x = z0 + (c.z.x - z0) * lo;
    }
  }

  const eye = new Vector3();
  /** Where the hanging body of a carried sheep is seen over: the camera's line through its middle meets the ground. */
  function seenOver(c: Carry): void {
    const mid = c.lift.x + sheep.topOf(c.id) * 0.55;
    eye.copy(camera.position);
    const k = eye.y > mid + 1e-3 ? eye.y / (eye.y - mid) : 1;
    c.seeX = eye.x + (c.x.x - eye.x) * k;
    c.seeZ = eye.z + (c.z.x - eye.z) * k;
  }

  /**
   * The sheep it would merge with if let go now: the one its shadow is on, or the one its body is
   * seen over (whichever is nearer), within mergeReach of that sheep's body.
   */
  function targetFor(c: Carry): number | null {
    const s = sim.get(c.id);
    if (!s) return null;
    const p = sheep.params;
    const reach = tune.get('grab.mergeReach');
    seenOver(c);
    let best: number | null = null;
    let bestD = Infinity;
    for (const o of sim.sheep) {
      if (o.id === c.id || o.held || busy(o.id)) continue;
      for (const [px, pz] of [[c.x.x, c.z.x], [c.seeX, c.seeZ]]) {
        const dx = px - o.x;
        const dz = pz - o.z;
        const d = Math.hypot(dx, dz);
        const r = reach * (bodyRadius(p, o.scale, o.heading, dx, dz) + 0.5 * bodyRadius(p, s.scale, s.heading, -dx, -dz));
        if (d < r && d / r < bestD) {
          bestD = d / r;
          best = o.id;
        }
      }
    }
    return best;
  }

  /** The sink a held sheep would go into if let go now, or null (seenOver() must have run this tick). */
  function sinkFor(c: Carry): DropSink | null {
    let best: DropSink | null = null;
    let bestD = Infinity;
    for (const k of sinks) {
      const d = k.over(c.id, c.x.x, c.z.x, c.seeX, c.seeZ);
      if (d !== null && d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  /** Let go into a sink: the hand forgets the sheep and the sink takes it from here. */
  function handOver(c: Carry, sink: DropSink): void {
    if (c.target !== null) {
      const before = animOf(c.target);
      if (before) before.cueOn = false;
    }
    const a = animOf(c.id);
    if (a) a.cueOn = false;
    carries.splice(carries.indexOf(c), 1);
    if (c.id === pressId) pressId = null;
    c.sink = null;
    sink.take(c.id, c.x.x, c.z.x, c.lift.x, c.x.v, c.z.v);
  }

  /** Over `over`: did the player carry it onto that sheep (grab.mergeCarry), its shadow or the cursor? */
  const carried = (c: Carry, over: number): boolean => {
    const carry = tune.get('grab.mergeCarry');
    return carriedOnto(c.aim.of(over), carry) || carriedOnto(c.aimSeen.of(over), carry);
  };

  /**
   * Let go of a held sheep: onto the sheep under it (merge), or down to the ground. It merges only
   * with the sheep the ring is on (one the player carried it onto and the hand came to rest over;
   * not one that walked in under the hand, nor one it was already over when picked up: lifted, it
   * hangs a good way nearer the camera than it stood; after a shake the ring waits a little longer,
   * see the held tick); else it lands beside that one, where the landing spot is drawn (the player
   * meant to drop it, not to merge). `deliberate` (the dropAt hook) skips that check.
   */
  function letGo(c: Carry, deliberate = false): void {
    const over = targetFor(c);
    if (sinks.length > 0) {
      // Over a sink and not about to merge (no ring on a sheep): into the sink.
      const sink = sinkFor(c);
      if (sink && !(mergeOn && over !== null && (deliberate || over === c.target))) {
        handOver(c, sink);
        return;
      }
    }
    const choice = letGoChoice({ over: over !== null, deliberate, ringOn: over !== null && over === c.target, mergeOff: !mergeOn });
    if (c.target !== null && (choice !== 'merge' || c.target !== over)) {
      const before = animOf(c.target);
      if (before) before.cueOn = false;
    }
    if (choice === 'merge') {
      c.target = c.over = over;
      phase(c, 'merge');
      return;
    }
    let [gx, gz] = choice === 'beside' && over !== null ? beside(c, over) : [c.x.x, c.z.x];
    // grab.throwOn: let go fast on open ground, it is thrown: it flies on with the hand's swing,
    // tumbles and comes to rest (src/sheep/throw.ts). Let go slowly, it comes down where it is.
    if (tune.get('grab.throwOn') > 0 && choice !== 'beside') {
      c.target = c.over = null;
      const speed = Math.hypot(c.x.v, c.z.v);
      const card = cardAcross(cameraRight[0], cameraRight[1], c);
      const width = sheep.widthOf(c.id);
      if (card > 0 && speed / card > tune.get('grab.throwFrom') && width > 0) {
        bus.emit('sheep:fling', { id: c.id });
        let out = Math.min(speed * tune.get('grab.throwCarry'), tune.get('grab.throwMost') * width);
        // Flung along its own length (grab.flingSkid): no tumbling, it dives and brakes on its face.
        const me = sim.get(c.id);
        const along = me ? (c.x.v * Math.sin(me.heading) + c.z.v * Math.cos(me.heading)) / speed : 0;
        const skids = tune.get('grab.flingSkid') > 0 && Math.abs(along) >= Math.cos((tune.get('grab.skidCone') * Math.PI) / 180);
        // It does not come down on another sheep: where it would land taken, it comes down short of
        // it, at the last spot on its way with room (it flies that much slower; as high as it would have).
        if (me && tune.get('grab.throwClear') > 0) {
          const rise = out * tune.get('grab.throwUp');
          const far = out * flightTime(c.lift.x, rise, tune.get('grab.throwGravity'), tune.get('grab.throwHang'), tune.get('grab.throwHangShare'));
          // (facing as it will when it lands: straight along its way if it skids)
          const facing = skids ? Math.atan2((c.x.v / speed) * Math.sign(along || 1), (c.z.v / speed) * Math.sign(along || 1)) : me.heading;
          const share = clearLanding(far, (d) => sim.roomFor(c.id, c.x.x + (c.x.v / speed) * d, c.z.x + (c.z.v / speed) * d, facing) >= 0);
          if (share < 1) {
            out *= Math.max(share, 0.02);
            // (the arc keeps its height: throwUp of the speed it would have had)
            c.throwRise = rise;
          }
        }
        if (skids) {
          const k = startSkid(c.x.x, c.z.x, (c.x.v / speed) * out, (c.z.v / speed) * out, c.lift.x, c.throwRise ?? out * tune.get('grab.throwUp'), skidParams());
          phase(c, 'skid');
          c.skidding = k;
          c.skidEnd = along >= 0 ? 1 : -1;
          c.skidSit = along < 0 && tune.get('grab.skidSit') > 0;
          c.skidPuff = 0;
          return;
        }
        const body = tumbling(c.id, c.x.v / speed, c.z.v / speed);
        // (with grip it turns in the air as a body its own size would, not as the small ball)
        const p = { ...throwParams(), ...(tune.get('grab.throwGrip') > 0 ? { radius: (body.across + body.high) / 2 } : {}) };
        const t = startThrow(c.x.x, c.z.x, (c.x.v / speed) * out, (c.z.v / speed) * out, c.lift.x, c.throwRise ?? out * tune.get('grab.throwUp'), p);
        phase(c, 'throw');
        c.thrown = t;
        const a = animOf(c.id);
        if (a) a.tossed = true;
        return;
      }
      const [x, z] = sim.landingSpot(gx, gz, mergeOn ? undefined : c.id);
      c.toX = x;
      c.toZ = z;
      phase(c, 'fall');
      return;
    }
    // On open ground, the hand's swing carries it on a little (grab.fling*), then the usual rules.
    const [fx, fz] = choice === 'beside' ? [0, 0] : flingOffset(c.x.v, c.z.v, fallTime(c.lift.x), sheep.widthOf(c.id), flingParams());
    gx += fx;
    gz += fz;
    c.target = c.over = null;
    // It falls and drifts over to the spot (no jump on the frame it is let go).
    const [x, z] = sim.landingSpot(gx, gz, mergeOn ? undefined : c.id);
    c.toX = x;
    c.toZ = z;
    phase(c, 'fall');
    c.flung = fx !== 0 || fz !== 0;
    // Let go fast on open ground: once down it rolls on (grab.roll*).
    const speed = Math.hypot(c.x.v, c.z.v);
    const card = cardAcross(cameraRight[0], cameraRight[1], c);
    c.rollWant = choice !== 'beside' && card > 0 && speed > 1e-3 ? { dx: c.x.v / speed, dz: c.z.v / speed, speed: speed / card } : null;
  }

  /** Seconds a sheep let go `lift` metres up takes to land (grab.gravity, from rest, as the fall phase). */
  const fallTime = (lift: number): number => Math.sqrt((2 * Math.max(lift, 1e-3)) / Math.max(tune.get('grab.gravity'), 1e-3));
  const flingParams = () => ({ from: tune.get('grab.flingFrom'), carry: tune.get('grab.flingCarry'), most: tune.get('grab.flingMost') });
  const rollParams = () => ({
    from: tune.get('grab.rollFrom'),
    per: tune.get('grab.rollPer'),
    most: tune.get('grab.rollMost'),
    turns: tune.get('grab.rollTurns'),
    turnTime: tune.get('grab.rollTurnTime'),
    hop: tune.get('grab.rollHop'),
  });
  const throwParams = (): ThrowParams => ({
    gravity: tune.get('grab.throwGravity'),
    drag: tune.get('grab.throwDrag'),
    hang: tune.get('grab.throwHang'),
    hangShare: tune.get('grab.throwHangShare'),
    hitGrip: tune.get('grab.throwHitGrip'),
    heave: tune.get('grab.throwHeave'),
    hitLoss: tune.get('grab.throwHitLoss'),
    bounce: tune.get('grab.throwBounce'),
    bounceMin: tune.get('grab.throwBounceMin'),
    // (throwHeave: between its thumps only the rolling slows it)
    friction: tune.get('grab.throwHeave') > 0 ? tune.get('grab.throwRoll') : tune.get('grab.throwFriction'),
    radius: tune.get('grab.throwRadius'),
    airSpin: tune.get('grab.throwAirSpin'),
    settle: tune.get('grab.throwSettle'),
    settleSpring: tune.get('grab.throwSettleSpring'),
    knock: tune.get('grab.throwKnock'),
    grip: tune.get('grab.throwGrip'),
    right: tune.get('grab.throwRight'),
    rightDamping: tune.get('grab.throwRightDamping'),
    getUp: tune.get('grab.throwGetUp'),
    lie: tune.get('grab.throwLie'),
  });
  /**
   * A sheep tumbling along (dx, dz): which way it turns over (about its side line, head over
   * heels, when its nose line lies more along its way; else about its nose line), and its size for
   * that: half as far across as it rolls over, how high its middle is, how high it hops up.
   */
  function tumbling(id: number, dx: number, dz: number): { side: number; fwd: number; over: boolean; across: number; high: number; hop: number } {
    const s = sim.get(id);
    const side = s ? dx * Math.cos(s.heading) - dz * Math.sin(s.heading) : 1;
    const fwd = s ? dx * Math.sin(s.heading) + dz * Math.cos(s.heading) : 0;
    const over = Math.abs(fwd) >= Math.abs(side);
    const size = sheep.footprintOf(id);
    // (its middle: a little above half its height, its legs being short)
    return { side, fwd, over, across: (over ? size.length : size.width) / 2, high: MIDDLE * sheep.topOf(id), hop: tune.get('grab.throwHop') * size.width };
  }
  const skidParams = (): SkidParams => ({
    gravity: tune.get('grab.throwGravity'),
    // (skidGrip: slowed as the ground slows what is dragged over it, by that share of its weight)
    friction: tune.get('grab.skidGrip') > 0 ? tune.get('grab.skidGrip') * tune.get('grab.throwGravity') : tune.get('grab.skidFriction'),
    drag: tune.get('grab.throwDrag'),
    hang: tune.get('grab.throwHang'),
    hangShare: tune.get('grab.throwHangShare'),
    hitGrip: tune.get('grab.throwHitGrip'),
    bounce: tune.get('grab.skidBounce'),
    bumpLoss: tune.get('grab.skidBumpLoss'),
    bumpKick: tune.get('grab.skidBumpKick'),
    dive: tune.get('grab.skidDive'),
    brake: tune.get('grab.skidBrake'),
    bow: tune.get('grab.skidBow'),
    bowTime: tune.get('grab.skidBowTime'),
    hold: tune.get('grab.skidHold'),
    spring: tune.get('grab.skidSpring'),
    damping: tune.get('grab.skidDamping'),
    follow: tune.get('grab.skidFollow'),
    followFrom: tune.get('grab.skidFollowFrom'),
    ...(tune.get('grab.skidStay') > 0 ? { followKeep: tune.get('grab.skidFollowKeep'), riseSpring: tune.get('grab.skidRiseSpring'), riseDamping: 1, riseRate: tune.get('grab.skidRiseRate') } : {}),
    tail: tune.get('grab.skidTail'),
  });
  /**
   * May a thrown sheep be at (x, z), coming from (fromX, fromZ)? The field and things by the
   * landing rules (off where it may stand only if no farther off than it already is: let go over
   * the edge it may come back in); other sheep, once it is `low`, by the air between them: it may
   * not go into one, nor closer into one it already touches.
   */
  function mayFly(id: number, x: number, z: number, low: boolean, fromX: number, fromZ: number): boolean {
    const [lx, lz] = sim.landingSpot(x, z);
    const off = Math.hypot(lx - x, lz - z);
    if (off > 0.02) {
      const [cx, cz] = sim.landingSpot(fromX, fromZ);
      if (off >= Math.hypot(cx - fromX, cz - fromZ)) return false;
    }
    const me = sim.get(id);
    if (!low || !me) return true;
    const room = sim.roomFor(id, x, z, me.heading);
    return room >= 0 || room >= sim.roomFor(id, fromX, fromZ, me.heading);
  }
  /** Flying `lift` m up at (x, z), over a thing on the map it is higher than (GrabHandle.floor; never the fence: that has no height there). */
  function overThing(id: number, x: number, z: number, lift: number): boolean {
    if (!under) return false;
    const high = under(id, x, z);
    return high > 0 && lift >= high;
  }
  /** Is (x, z) off where a sheep may stand (a thing, the fence, off the map)? Other sheep do not count. */
  const offMap = (x: number, z: number): boolean => {
    const [lx, lz] = sim.landingSpot(x, z);
    return Math.hypot(lx - x, lz - z) > 0.02;
  };
  /** Flung into a thing or the fence (GrabHandle.floor set): pressed by it, a little puff of wool where it hit. */
  function hitWall(c: Carry, a: ReturnType<typeof animOf>, x: number, z: number, lift: number): void {
    press(a, tune.get('grab.dropSquash') * tune.get('level2Feel.wallSquash'));
    const width = sheep.widthOf(c.id);
    fx.burst(x, lift + 0.3 * sheep.topOf(c.id), z, 0.3 * width, c.id * 7919 + (time.frame & 1023), { count: 4, speed: 0.5, size: 0.55 });
  }
  /**
   * A thrown sheep pressed by the ground (it lands, it thumps down, it catches as it slides): down
   * to about `depth` of its height and back. With grab.throwPressCap these do not pile up: one
   * that comes while it is still pressed only tops it up to `depth` (they came every few frames
   * and pressed it three times as deep as any of them was set). Off: each adds its own, as it was.
   */
  function press(a: ReturnType<typeof animOf>, depth: number): void {
    if (!a) return;
    if (!(tune.get('grab.throwPressCap') > 0)) {
      putDown(a, sheep.look, depth);
      return;
    }
    const more = depth + Math.min(0, a.squash.x);
    if (more <= 0) return;
    a.squash.v = Math.min(a.squash.v, -kickFor(more, sheep.look.landSpring, sheep.look.landDamping));
  }
  /**
   * A thrown sheep stopped by another on the ground: that one hops a little aside, once (its own
   * startled hop, the way the thrown one was going). Always false: the step is still not taken.
   */
  function bump(c: Carry, x: number, z: number, low: boolean, dx: number, dz: number): boolean {
    if (!low || c.bumped) return false;
    const me = sim.get(c.id);
    if (!me || sim.roomFor(c.id, x, z, me.heading) >= 0) return false;
    let near: number | null = null;
    let least = Infinity;
    for (const o of sim.sheep) {
      if (o.id === c.id || o.held) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < least) {
        least = d;
        near = o.id;
      }
    }
    if (near !== null && least < 2 * sheep.widthOf(c.id)) {
      c.bumped = true;
      sim.startle(near, dx, dz);
    }
    return false;
  }
  /** The camera's right on the map (x, z), kept from the last frame. */
  const cameraRight: [number, number] = [1, 0];

  /**
   * Down after a fast fling: how far it may roll on from (x, z) along (dx, dz) by the same rules as
   * any landing (things, fences, other sheep), in 0.1 m steps; it stops before the first spot the
   * rules would move.
   */
  function rollRoom(id: number, x: number, z: number, dx: number, dz: number, far: number): number {
    let ok = 0;
    for (let d = 0.1; d <= far + 1e-6; d += 0.1) {
      const [px, pz] = [x + dx * d, z + dz * d];
      const [lx, lz] = sim.landingSpot(px, pz, mergeOn ? undefined : id);
      if (Math.hypot(lx - px, lz - pz) > 0.02) break;
      ok = d;
    }
    return Math.min(ok, far);
  }

  /**
   * A click on a sheep (let go within sheepMotion.tapPress s of the press, the pointer never more
   * than grab.tapMove px from where it pressed) only throws it up: it comes down where it stood
   * when it was pressed (or the nearest spot it may stand on), facing the same way. Never a merge.
   */
  function clicked(c: Carry): boolean {
    const wander = Number.isFinite(c.pressX) ? c.wander : NaN;
    return wasClick(time.now - c.pressT, wander, tune.get('sheepMotion.tapPress'), tune.get('grab.tapMove'));
  }

  /** Back to whatever had it when it was picked up (the hand forgets it); false: that was the ground. */
  function toOrigin(c: Carry): boolean {
    if (!origin?.back(c.id, c.x.x, c.z.x, c.lift.x, c.x.v, c.z.v)) return false;
    carries.splice(carries.indexOf(c), 1);
    if (c.id === pressId) pressId = null;
    return true;
  }

  function putBack(c: Carry): void {
    if (toOrigin(c)) return;
    if (c.target !== null) {
      const before = animOf(c.target);
      if (before) before.cueOn = false;
    }
    c.target = c.over = null;
    const [x, z] = sim.landingSpot(c.fromX, c.fromZ);
    c.toX = x;
    c.toZ = z;
    phase(c, 'fall');
  }

  /** Where a carried sheep comes down just clear of `other` (bodyGap of air between them), on the side it hangs on. */
  function beside(c: Carry, other: number): [number, number] {
    const s = sim.get(c.id);
    const o = sim.get(other);
    if (!s || !o) return [c.x.x, c.z.x];
    const p = sheep.params;
    let dx = c.x.x - o.x;
    let dz = c.z.x - o.z;
    let d = Math.hypot(dx, dz);
    if (d < 1e-6) {
      // Right on top: off to the side it faces across.
      dx = Math.cos(o.heading);
      dz = -Math.sin(o.heading);
      d = 1;
    }
    dx /= d;
    dz /= d;
    const need = bodyRadius(p, o.scale, o.heading, dx, dz) + bodyRadius(p, s.scale, s.heading, -dx, -dz) + p.bodyGap;
    if (d >= need) return [c.x.x, c.z.x];
    return [o.x + dx * need, o.z + dz * need];
  }

  function touchDown(c: Carry, x: number, z: number, squash = true): void {
    carries.splice(carries.indexOf(c), 1);
    sim.release(c.id, x, z);
    const a = animOf(c.id);
    if (a) {
      a.cueOn = false;
      a.squeeze = 0;
      if (squash) putDown(a, sheep.look);
      else a.lift = 0;
    }
    bus.emit('sheep:drop', { id: c.id });
  }

  function mergeNow(c: Carry): void {
    carries.splice(carries.indexOf(c), 1);
    const keep = c.target!;
    const below = sim.get(keep);
    const res = below ? sim.merge(keep, c.id) : null;
    if (!res || !below) {
      // The one below went away meanwhile: just land.
      carries.push(c);
      touchDown(c, c.x.x, c.z.x);
      return;
    }
    const a = animOf(keep);
    const top = animOf(c.id);
    if (a) {
      a.cueOn = false;
      a.squeeze = 0;
      // The one left starts out as big as the bigger of the two looked, and grows from there: never a shrink.
      if (top && top.grow.x > a.grow.x) {
        a.grow.x = top.grow.x;
        a.grow.v = Math.max(a.grow.v, top.grow.v, 0);
      }
      pop(a, sheep.look);
      putDown(a, sheep.look, tune.get('grab.squeezeSquash'));
    }
    const height = sheep.topOf(keep);
    fx.burst(below.x, height * 0.7, below.z, sheep.widthOf(keep), keep * 7919 + res.mass * 31 + (time.frame & 1023));
    bus.emit('sheep:merge', { id: res.id, level: res.mass, x: below.x, z: below.z });
  }

  /** The sheep that could be under a carried one: not itself, not in the hand's care. */
  function* others(c: Carry): Iterable<Readonly<Sheep>> {
    for (const o of sim.sheep) if (o.id !== c.id && !o.held && !busy(o.id)) yield o;
  }

  // ----- every tick, before the sim steps

  let registered = false;
  sheep.beforeStep((dt) => {
    if (!registered) {
      // window.__game is installed after the scene is built and before the first tick.
      registered = true;
      register();
    }
    if (sheep.sim !== sim) {
      // A new flock (tune world.seed / sheep.count): the hand lets go of everything.
      sim = sheep.sim;
      carries.length = 0;
      pressId = null;
    }
    // A press that was not let go in time for a click: it is picked up now.
    if (patting && (!sim.get(patting.id) || (sim.get(patting.id)!.held && !animOf(patting.id)?.placed))) patEnd(false);
    else if (patting && time.now - patting.t > tune.get('sheepMotion.tapPress')) patToGrab();
    // The camera, so a held sheep can lean the way a dragged card turns on screen (hold-tilt.ts).
    camera.updateMatrixWorld();
    const m = camera.matrixWorld.elements;
    setHoldView(m[0], m[2], m[5], cardAcross(m[0], m[2]));
    cameraRight[0] = m[0];
    cameraRight[1] = m[2];
    const follow = tune.get('grab.follow');
    const damping = tune.get('grab.followDamping');
    const lift = tune.get('grab.lift');
    // Across the ground: the stiffer hand spring (grab.snappy), or the old soft one.
    const snappy = tune.get('grab.snappy');
    const handFollow = snappy ? tune.get('grab.handFollow') : follow;
    const handDamping = snappy ? tune.get('grab.handFollowDamping') : damping;
    const liftFollow = snappy ? tune.get('grab.liftFollow') : follow;
    const liftDamping = snappy ? tune.get('grab.liftDamping') : damping;
    for (const c of [...carries]) {
      const s = sim.get(c.id);
      if (!s) {
        carries.splice(carries.indexOf(c), 1);
        if (c.id === pressId) pressId = null;
        continue;
      }
      const a = animOf(c.id);
      c.t += dt;
      if (c.phase === 'held') {
        if (pointer) {
          const spot = handSpot(s, pointer.x, pointer.y);
          if (spot) [c.toX, c.toZ] = spot;
        }
        const [x0, z0] = [c.x.x, c.z.x];
        spring(c.x, c.toX, handFollow, handDamping, dt);
        spring(c.z, c.toZ, handFollow, handDamping, dt);
        // No faster than grab.handMaxSpeed card widths a second on screen (as a dragged card): a
        // quick sweep leaves it behind the pointer, catching up.
        const cap = snappy ? tune.get('grab.handMaxSpeed') * cardAcross(m[0], m[2], c) * dt : 0;
        const moved = Math.hypot(c.x.x - x0, c.z.x - z0);
        if (cap > 0 && moved > cap) {
          const k = cap / moved;
          c.x.x = x0 + (c.x.x - x0) * k;
          c.z.x = z0 + (c.z.x - z0) * k;
          c.x.v = (c.x.x - x0) / dt;
          c.z.v = (c.z.x - z0) / dt;
        }
        swing.note(c.id, c.x.x, c.z.x, time.now);
        // The hand on the map (no pointer, as with the test hooks: it stays where it was picked up).
        const hand = pointer ? spotAt(c.aimHeight, pointer.x, pointer.y) : null;
        const [hx, hz] = hand ?? [c.fromX, c.fromZ];
        const seen = pointer ? spotAt(c.seenHeight, pointer.x, pointer.y) : null;
        const [sx, sz] = seen ?? [c.fromX, c.fromZ];
        if (c.aimFresh) {
          c.aim.reset(hx, hz);
          c.aimSeen.reset(sx, sz);
          c.trail.reset();
          c.aimFresh = false;
        }
        const calm = tune.get('grab.mergeCalm');
        c.aim.step(dt, hx, hz, others(c), calm);
        c.aimSeen.step(dt, sx, sz, others(c), calm);
        c.trail.step(dt, pointer ? pointer.x : NaN, pointer ? pointer.y : NaN);
        const over = targetFor(c);
        c.over = over;
        // Only a sheep the player carried it onto is one to merge with, and the ring comes on only
        // once the hand has come to rest there (not as it swings or sweeps across one); after a
        // shake only once the hand has stayed on it grab.mergeAfterShake s more. No ring = letting
        // go puts it down beside, where the landing spot is drawn.
        const rested = c.trail.travel(tune.get('grab.mergeSettle')) <= tune.get('grab.mergeStill');
        const aimed = ringFor(over !== null && carried(c, over) ? over : null, c.aimed, rested);
        if (aimed !== c.aimed) {
          c.aimed = aimed;
          c.aimedT = 0;
        } else c.aimedT += dt;
        const target = mergeOn ? ringAfterShake(c.aimed, c.aimedT, c.shook, tune.get('grab.mergeAfterShake')) : null;
        // Over another sheep: hold it clear of that one's back, never through it.
        const clear = over !== null ? sheep.topOf(over) + tune.get('grab.overGap') : 0;
        c.sink = sinks.length > 0 && target === null ? sinkFor(c) : null;
        const above = c.sink?.top ? c.sink.top() : 0;
        // Over something that stands on the map (where it hangs, or where the hand is taking it): clear of it.
        if (under) holdOver(c, x0, z0, Math.max(lift, clear, above), liftFollow, liftDamping, dt);
        else spring(c.lift, Math.max(lift, clear, above, 0), liftFollow, liftDamping, dt);
        if (target !== c.target) {
          const before = c.target !== null ? animOf(c.target) : undefined;
          if (before) before.cueOn = false;
          c.target = target;
          c.targetT = 0;
        } else c.targetT += dt;
        const t = c.target !== null ? animOf(c.target) : undefined;
        if (t) t.cueOn = true;
      } else if (c.phase === 'fall') {
        // Straight down under gravity (and over to the landing spot if it was let go off the paper, or beside a sheep it did not merge with).
        const g = tune.get('grab.gravity');
        c.lift.v -= g * dt;
        c.lift.x = Math.max(0, c.lift.x + c.lift.v * dt);
        const total = Math.sqrt((2 * Math.max(c.startLift, 1e-3)) / Math.max(g, 1e-3));
        const lin = Math.min(1, c.t / Math.max(total, 1e-3));
        // (round something it is over: out past it first; flung: fast off the hand, easing in to the ground)
        const u = c.round ? outFirst(lin) : c.flung ? 1 - (1 - lin) * (1 - lin) : lin;
        c.x.x = c.startX + (c.toX - c.startX) * u;
        c.z.x = c.startZ + (c.toZ - c.startZ) * u;
        keepOver(c, c.toX, c.toZ);
        if (c.lift.x <= 0) {
          const want = c.rollWant;
          const s = sim.get(c.id);
          const plan = want && s ? rollPlan(want.speed, sheep.widthOf(c.id), rollParams()) : null;
          const room = plan && want && plan.far > 0 ? rollRoom(c.id, c.toX, c.toZ, want.dx, want.dz, plan.far) : 0;
          if (plan && want && room > 0.15) {
            // Down, and it rolls on (as far as there is room).
            c.x.x = c.toX;
            c.z.x = c.toZ;
            phase(c, 'roll');
            c.rolling = { plan: room < plan.far ? fitRoll(room, sheep.widthOf(c.id), rollParams()) : plan, dx: want.dx, dz: want.dz };
            const a = animOf(c.id);
            if (a) {
              a.tossed = true;
              putDown(a, sheep.look, tune.get('grab.dropSquash') * 0.5);
              a.lift = 0;
            }
          } else {
            sim.carry(c.id, c.toX, c.toZ);
            touchDown(c, c.toX, c.toZ);
            continue;
          }
        }
      } else if (c.phase === 'throw' && c.thrown) {
        // Thrown: flying, bouncing, tumbling on, settling onto its feet. Every step: the field and
        // things by the landing rules; other sheep (once it is low) by the air between them: it
        // may not go into one, nor closer into one it already touches.
        const t = c.thrown;
        const s = sim.get(c.id);
        const a = animOf(c.id);
        // Which way it turns over: about its side line (head over heels) or about its nose line, whichever lies more across its way.
        const { side, fwd, over, ...body } = tumbling(c.id, t.dx, t.dz);
        // (righting itself it begins sooner, still rolling: throwRightFrom in place of throwSettle)
        const righting = tune.get('grab.throwRight') > 0 ? { settle: tune.get('grab.throwRightFrom') } : {};
        if (under) {
          // (round the things a level says stand on the map: over one it is higher than, it flies on; into one it is knocked back, pressed)
          stepThrow(t, dt, { ...throwParams(), ...body, ...righting }, (x, z, low) => overThing(c.id, x, z, t.lift + t.bob) || mayFly(c.id, x, z, low, t.x, t.z) || bump(c, x, z, low, t.dx, t.dz), offMap);
          if (t.wall) hitWall(c, a, t.x, t.z, t.lift);
        } else stepThrow(t, dt, { ...throwParams(), ...body, ...righting }, (x, z, low) => mayFly(c.id, x, z, low, t.x, t.z) || bump(c, x, z, low, t.dx, t.dz));
        c.x.x = t.x;
        c.z.x = t.z;
        c.lift.x = t.lift + t.bob;
        if (a && s) {
          setRoll(a, over ? { x: Math.sign(fwd) * t.turn, z: 0 } : { x: 0, z: -Math.sign(side) * t.turn });
          // At rest as it lies its legs come out; it kicks once (a stretch with it) and is over onto its feet.
          if (t.rest) a.tossed = false;
          if (t.kicked) pickUp(a, sheep.look);
          // (the weight of it: pressed as it comes down out of the air, and a little each time it thumps down flat)
          if (t.landed > 0 || t.thump) bus.emit('sheep:bounce', { id: c.id, speed: t.landed });
          if (t.landed > 0 && tune.get('grab.throwHitGrip') > 0) press(a, tune.get('grab.throwHitSquash'));
          else if (t.thump) press(a, tune.get('grab.dropSquash') * 0.35 * tune.get('grab.throwJolt'));
          // Righting itself (throwRight): its legs come out as its feet come round under it.
          if (t.settling && tune.get('grab.throwRight') > 0) a.tossed = Math.cos(t.turn) < 0.2;
        }
        if (t.done) {
          if (a) {
            setRoll(a, null);
            a.tossed = false;
            a.swingX.x = a.swingZ.x = 0;
            a.swingX.v = a.swingZ.v = 0;
          }
          sim.carry(c.id, c.x.x, c.z.x);
          touchDown(c, c.x.x, c.z.x);
          if (a && tune.get('grab.rollWobble') > 0) pop(a, sheep.look, tune.get('grab.rollWobble'));
          continue;
        }
      } else if (c.phase === 'skid' && c.skidding) {
        // Flung along its own length: it dives, brakes on its face and gets up. Every step by the
        // same rules as a thrown one (mayFly).
        const k = c.skidding;
        // (sitting: tipped the other way, nose up, by skidSit where the face brake has skidBrake)
        const tips = c.skidSit ? tune.get('grab.skidSit') / Math.max(tune.get('grab.skidBrake'), 1e-3) : 1;
        const sp = { ...skidParams(), bumpEvery: tune.get('grab.skidBumpEvery') * sheep.widthOf(c.id) };
        // (skidStay: stopped, it still sits there, a little less upright, until it gets up)
        const sitBow = tune.get('grab.skidStay') > 0 ? tune.get('grab.skidSit') * tune.get('grab.skidSitStay') : 0;
        // (... and sitting it does not wait or get up slowly: as it stops its front comes down, by its own weight)
        const sitUp = tune.get('grab.skidStay') > 0 ? { hold: tune.get('grab.skidSitHold'), riseSpring: tune.get('grab.skidSitRise'), riseDamping: 0.6, riseRate: tune.get('grab.skidSitRise') } : {};
        // (... nor even for the stop: about to stop, its front is let go and falls onto its feet)
        const sitDrop = tune.get('grab.skidSitDrop') > 0 ? { drop: tune.get('grab.skidSitDrop'), dropLead: tune.get('grab.skidSitLead') } : {};
        const skidP = c.skidSit ? { ...sp, dive: tune.get('grab.skidDive') * tips, brake: tune.get('grab.skidSit'), bow: sitBow, ...sitUp, ...sitDrop } : sp;
        if (under) {
          // (round the things: over one it is higher than, on; into one or the fence, knocked back half a step, pressed)
          const back = tune.get('level2Feel.wallBack') * sheep.widthOf(c.id);
          const rebound = { rebound: tune.get('level2Feel.wallBounce'), reboundMin: Math.sqrt(2 * Math.max(skidP.friction, 0) * back) };
          // (knocked back only from where it may stand: let go over the fence it comes back in as it did)
          stepSkid(k, dt, { ...skidP, ...rebound }, (x, z, low) => overThing(c.id, x, z, k.lift) || mayFly(c.id, x, z, low, k.x, k.z) || bump(c, x, z, low, k.dx, k.dz), (x, z) => !offMap(k.x, k.z) && offMap(x, z));
          if (k.wall) hitWall(c, animOf(c.id), k.x, k.z, k.lift);
        } else stepSkid(k, dt, skidP, (x, z, low) => mayFly(c.id, x, z, low, k.x, k.z) || bump(c, x, z, low, k.dx, k.dz));
        c.x.x = k.x;
        c.z.x = k.z;
        c.lift.x = k.lift;
        const s = sim.get(c.id);
        const a = animOf(c.id);
        if (s && k.phase === 'fly') {
          // In the air it turns to fly straight: its nose (or its tail) the way it goes.
          const to = Math.atan2(k.dx * c.skidEnd, k.dz * c.skidEnd);
          let d = (to - s.heading) % (2 * Math.PI);
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          sim.face(c.id, s.heading + d * (1 - Math.exp(-dt * SKID_TURN)));
        }
        if (a) {
          setRoll(a, { x: c.skidSit ? -k.pitch : k.pitch, z: 0 });
          setSkid(a, { face: k.face, reach: k.reach, sit: c.skidSit, low: c.skidSit ? 0 : k.low });
          if (k.hit) {
            // Down on its face: pressed, eyes shut, the hind legs kick in the air, a puff of wool.
            press(a, tune.get('grab.throwHitGrip') > 0 ? tune.get('grab.skidHitSquash') : tune.get('grab.dropSquash') * 0.6);
            a.kickT = 0;
          }
          if (k.sat) press(a, tune.get('grab.dropSquash') * 0.5 * tune.get('grab.throwJolt'));
          // Catching on the ground as it slides: pressed a little each time.
          if (k.bump) press(a, tune.get('grab.dropSquash') * 0.3 * tune.get('grab.throwJolt'));
        }
        // What its face throws up: a puff as it lands, small ones as it slides.
        if (s) {
          const width = sheep.widthOf(c.id);
          const chin = c.skidSit ? -tune.get('grab.skidRump') * width : tune.get('grab.skidChin') * width;
          const fx0 = k.x + Math.sin(s.heading) * chin;
          const fz0 = k.z + Math.cos(s.heading) * chin;
          c.skidPuff += dt;
          if (k.hit) fx.burst(fx0, 0.15, fz0, 0.4 * width, c.id * 7919 + (time.frame & 1023), { count: 7, speed: 0.7, size: 0.7 });
          else if (k.phase === 'brake' && c.skidPuff > SKID_PUFF_GAP && Math.hypot(k.vx, k.vz) > 1.5) {
            c.skidPuff = 0;
            fx.burst(fx0, 0.1, fz0, 0.25 * width, c.id * 7919 + (time.frame & 1023), { count: 2, speed: 0.4, size: 0.5 });
          }
        }
        if (k.done) {
          if (a) {
            setRoll(a, null);
            setSkid(a, null);
            a.swingX.x = a.swingZ.x = 0;
            a.swingX.v = a.swingZ.v = 0;
          }
          sim.carry(c.id, c.x.x, c.z.x);
          // (it is down already, end by end: no landing squash on top, only the little shake)
          touchDown(c, c.x.x, c.z.x, false);
          if (a && tune.get('grab.rollWobble') > 0) pop(a, sheep.look, tune.get('grab.rollWobble'));
          continue;
        }
      } else if (c.phase === 'roll' && c.rolling) {
        // Rolling on like a ball: slowing down, a turn about the line across its way, small hops; then it stands.
        const r = c.rolling;
        const s = sim.get(c.id);
        const width = sheep.widthOf(c.id);
        const p = rollParams();
        const u = Math.min(1, c.t / Math.max(r.plan.time, 1e-3));
        const at = rollAt(u, r.plan, width, p);
        c.x.x = c.startX + r.dx * at.along;
        c.z.x = c.startZ + r.dz * at.along;
        c.lift.x = at.hop;
        const a = animOf(c.id);
        if (a && s) {
          // Its own axes: +x its left (cos, -sin), +z its nose (sin, cos). Rolls about whichever
          // of its own lines lies more across the way it goes.
          const side = r.dx * Math.cos(s.heading) - r.dz * Math.sin(s.heading);
          const fwd = r.dx * Math.sin(s.heading) + r.dz * Math.cos(s.heading);
          setRoll(a, Math.abs(fwd) >= Math.abs(side) ? { x: Math.sign(fwd) * at.turn, z: 0 } : { x: 0, z: -Math.sign(side) * at.turn });
        }
        if (u >= 1) {
          if (a) {
            setRoll(a, null);
            a.tossed = false;
            a.swingX.x = a.swingZ.x = 0;
            a.swingX.v = a.swingZ.v = 0;
          }
          sim.carry(c.id, c.x.x, c.z.x);
          touchDown(c, c.x.x, c.z.x);
          // ... and stands, with a little shake.
          if (a && tune.get('grab.rollWobble') > 0) pop(a, sheep.look, tune.get('grab.rollWobble'));
          continue;
        }
      } else if (c.phase === 'back') {
        const T = tune.get('grab.returnTime');
        const u = Math.min(1, c.t / Math.max(T, 1e-3));
        const e = u * u * (3 - 2 * u);
        const w = c.round ? along(c, u) : e;
        c.x.x = c.startX + (c.fromX - c.startX) * w;
        c.z.x = c.startZ + (c.fromZ - c.startZ) * w;
        c.lift.x = c.startLift * (1 - e) + tune.get('grab.returnArc') * Math.sin(Math.PI * u);
        keepOver(c, c.fromX, c.fromZ);
        if (u >= 1) {
          sim.carry(c.id, c.fromX, c.fromZ);
          touchDown(c, c.fromX, c.fromZ);
          continue;
        }
      } else {
        // Sinking into the sheep below, both squashing, then they are one.
        const below = c.target !== null ? sim.get(c.target) : undefined;
        if (!below) {
          letGo(c);
          continue;
        }
        const T = tune.get('grab.squeeze');
        const u = Math.min(1, c.t / Math.max(T, 1e-3));
        const e = u * u * (3 - 2 * u);
        const rest = sheep.topOf(below.id) * tune.get('grab.sink');
        c.x.x = c.startX + (below.x - c.startX) * e;
        c.z.x = c.startZ + (below.z - c.startZ) * e;
        c.lift.x = c.startLift + (rest - c.startLift) * e;
        const squash = tune.get('grab.squeezeSquash');
        if (a) {
          a.squeeze = -squash * e;
          // Its "lifted" size eases back to its own as it goes in, so the merged sheep takes over without a jump.
          a.holdFade = e;
        }
        const ab = animOf(below.id);
        if (ab) {
          ab.cueOn = true;
          ab.squeeze = -squash * 0.7 * e;
        }
        if (u >= 1) {
          sim.carry(c.id, c.x.x, c.z.x);
          mergeNow(c);
          continue;
        }
      }
      sim.carry(c.id, c.x.x, c.z.x);
      if (a) a.lift = c.lift.x;
    }
    for (const k of sinks) {
      const c = carries.find((o) => o.phase === 'held' && o.sink === k);
      k.cue(c ? c.id : null);
    }
  });

  // ----- drawn after the sheep moved

  /** Where the landing spot is drawn this frame (map), or null: for the test hooks. */
  let drawnSpot: { x: number; z: number } | null = null;
  time.onTick((dt, now) => {
    fx.step(dt);
    drawnSpot = null;
    let slot = 0;
    let ringed = false;
    let spotted = false;
    for (const c of carries) {
      const s = sim.get(c.id);
      if (!s) continue;
      if (!spotted && c.phase === 'held' && c.target === null && c.sink === null) {
        // Where it would land if let go now (fades in just after the pick up): beside the sheep
        // under it when it would not merge with that one.
        const size = sheep.footprintOf(c.id);
        const [gx, gz] = c.over !== null && sim.get(c.over) ? beside(c, c.over) : [c.x.x, c.z.x];
        const [lx, lz] = sim.landingSpot(gx, gz, mergeOn ? undefined : c.id);
        fx.spot(lx, lz, 0.5 * Math.max(size.width, size.length) * tune.get('grab.spotSize'), Math.min(1, c.t / 0.15));
        drawnSpot = { x: lx, z: lz };
        spotted = true;
      }
      if (slot < 2) {
        const size = sheep.footprintOf(c.id);
        fx.shadow(slot++, c.x.x, c.z.x, size.width * tune.get('grab.shadowSize'), size.length * tune.get('grab.shadowSize'), s.heading, c.lift.x);
      }
      if (!ringed && c.target !== null && (c.phase === 'held' || c.phase === 'merge')) {
        const o = sim.get(c.target);
        const a = animOf(c.target);
        if (o && a) {
          const size = sheep.footprintOf(o.id);
          fx.ring(o.x, o.z, 0.5 * Math.max(size.width, size.length) + tune.get('grab.ringPad'), a.cue.x, now);
          ringed = true;
        }
      }
    }
    for (; slot < 2; slot++) fx.shadow(slot, 0, 0, 0, 0, 0, 0);
    if (!spotted) fx.spot(0, 0, 0, 0);
    if (!ringed) {
      // Let the ring fade with the cue of whoever had it.
      fx.ring(0, 0, 0, 0, now);
    }
  });

  // ----- shaking

  function shake(id: number): number {
    const s = sim.get(id);
    const a = animOf(id);
    if (!s) return 0;
    const puffs = sim.shear(id);
    const c = find(id);
    // Every swing of a shake, wool or not, is not the hand carrying it anywhere.
    if (c) {
      c.aim.shook();
      c.aimSeen.shook();
    }
    if (puffs > 0) {
      if (c) {
        c.shook = true;
        // The wait after a shake starts again from this one.
        c.aimedT = 0;
      }
      if (a) {
        pop(a, sheep.look, tune.get('grab.shakePop'));
        a.kickT = 0;
        // That was the last whole layer: one shudder.
        if (layersOf(s) < 1) shorn(a);
      }
      const lift = a ? a.lift : 0;
      // Where the wool comes off: the middle of the body as it hangs.
      // A layer comes off as one lump worth `mass` puffs (a merged sheep: one big lump).
      bus.emit('sheep:shear', { id, x: s.x, y: lift + sheep.topOf(id) * 0.55, z: s.z, puffs, each: Math.max(1, Math.round(s.mass)), ...swing.take(id), reach: sheep.widthOf(id) / 2, land: (lx: number, lz: number) => sim.landingSpot(lx, lz) });
    } else if (a) {
      protest(a, sheep.look);
    }
    return puffs;
  }

  // ----- the pointer

  const session = (id: number): PressSession => ({
    move(e) {
      pointer = { x: e.clientX, y: e.clientY };
      if (patting) {
        // Still on its head: only a move past grab.tapMove picks it up.
        patting.wander = Math.max(patting.wander, Math.hypot(e.clientX - patting.x, e.clientY - patting.y) || 0);
        if (patting.wander <= tune.get('grab.tapMove') || !patToGrab()) return;
        shaker.feed(e.timeStamp / 1000, e.clientX, e.clientY);
        return;
      }
      const c = find(id);
      if (c) c.wander = Math.max(c.wander, Math.hypot(e.clientX - c.pressX, e.clientY - c.pressY) || 0);
      if (shaker.feed(e.timeStamp / 1000, e.clientX, e.clientY)) shake(id);
    },
    up(e) {
      if (patting) {
        // Let go with the hand still on its head: a pat.
        patEnd(true);
        pointer = null;
        setCursor(hoverId(e.clientX, e.clientY) !== null ? 'grab' : '');
        return;
      }
      pointer = { x: e.clientX, y: e.clientY };
      const c = find(id);
      if (c) c.wander = Math.max(c.wander, Math.hypot(e.clientX - c.pressX, e.clientY - c.pressY) || 0);
      if (c && c.phase === 'held') {
        if (clicked(c)) putBack(c);
        else letGo(c);
      }
      pointer = null;
      setCursor(hoverId(e.clientX, e.clientY) !== null ? 'grab' : '');
    },
    cancel() {
      if (patting) patEnd(false);
      const c = find(id);
      if (c && c.phase === 'held') {
        if (c.target !== null) {
          const t = animOf(c.target);
          if (t) t.cueOn = false;
          c.target = null;
        }
        c.over = null;
        if (!toOrigin(c)) phase(c, 'back');
      }
      pointer = null;
      setCursor('');
    },
  });

  ctx.press.register({
    priority: GRAB_PRIORITY,
    claim(e) {
      const id = picker.pick(e.clientX, e.clientY, busy);
      if (id === null) return null;
      if (canPat(id)) {
        // The open hand comes down on its head; whether it is picked up shows in a moment.
        patStart(id, e.clientX, e.clientY);
        pointer = { x: e.clientX, y: e.clientY };
        setCursor('grab');
        return session(id);
      }
      if (!begin(id)) return null;
      pointer = { x: e.clientX, y: e.clientY };
      const c = find(id)!;
      c.pressX = e.clientX;
      c.pressY = e.clientY;
      shaker.feed(e.timeStamp / 1000, e.clientX, e.clientY);
      setCursor('grabbing');
      return session(id);
    },
  });

  // Hand cursor over a sheep (open hand), closed while holding one. Only ever clears what it set.
  const hand = installPointer(canvas, ctx.tune);
  let cursorMine = false;
  function setCursor(c: '' | 'grab' | 'grabbing'): void {
    if (c === '' && !cursorMine) return;
    cursorMine = c !== '';
    hand.hand(c === '' ? null : c === 'grab' ? 'open' : 'shut');
  }
  const hoverId = (x: number, y: number): number | null => picker.pick(x, y, busy);
  let hoverAt: { x: number; y: number } | null = null;
  let hoverQueued = false;
  canvas.addEventListener('pointermove', (e) => {
    hoverAt = { x: e.clientX, y: e.clientY };
    if (hoverQueued) return;
    hoverQueued = true;
    requestAnimationFrame(() => {
      hoverQueued = false;
      if (!hoverAt) return;
      if (pressId !== null) return setCursor('grabbing');
      // Someone else's press (a lasso on the ground): leave the cursor to them.
      if (ctx.press.busy) return;
      setCursor(hoverId(hoverAt.x, hoverAt.y) === null ? '' : 'grab');
    });
  });
  canvas.addEventListener('pointerleave', () => {
    hoverAt = null;
    if (pressId === null) setCursor('');
  });
  // The page's context menu would end the drag in a confusing way; a right click is a cancel.
  canvas.addEventListener('contextmenu', (e) => {
    if (pressId !== null) e.preventDefault();
  });

  // ----- window.__game: test hooks and the ?dev= starts

  function register(): void {
    const g = window.__game;
    if (!g) return;
    // The last few sheep events, so tests on the page can see what was sent.
    const log: { type: string; [k: string]: unknown }[] = [];
    const keep = (type: string) => (e: object): void => {
      log.push({ type, ...e });
      if (log.length > 64) log.shift();
    };
    bus.on('sheep:grab', keep('sheep:grab'));
    bus.on('sheep:drop', keep('sheep:drop'));
    bus.on('sheep:merge', keep('sheep:merge'));
    bus.on('sheep:shear', keep('sheep:shear'));
    const known = (name: string, id: number): void => {
      if (!sim.get(id)) throw new Error(`${name}: no sheep with id ${id}`);
    };
    const aimOf = (): object | null => {
      const c = pressId !== null ? find(pressId) : undefined;
      if (!c) return null;
      const a = c.over !== null ? c.aim.of(c.over) : undefined;
      const b = c.over !== null ? c.aimSeen.of(c.over) : undefined;
      return {
        id: c.id,
        shook: c.shook,
        over: c.over,
        target: c.target,
        targetT: c.targetT,
        aimed: c.aimed,
        aimedT: c.aimedT,
        hand: a?.hand ?? null,
        walked: a?.sheep ?? null,
        pointed: b?.hand ?? null,
        travel: c.trail.travel(tune.get('grab.mergeSettle')),
        spot: drawnSpot,
      };
    };
    g._register({
      state: () => ({
        held: pressId,
        sheepEvents: log.slice(),
        aim: aimOf(),
        // Per sheep (merged into state().sheep by id): whole layers of wool on it (a layer is
        // `mass` puffs) and the shakes that still take wool off it (the same, unless reward rich).
        // ... and the room it has where it is now (sim.roomFor; negative: that far into another
        // sheep; a sheep in the hand or flying, at the hand's or its flight's spot); what the hand
        // is doing with it (held, fall, throw, skid, roll, back, merge; null: nothing).
        sheep: sim.sheep.map((s) => {
          const c = find(s.id);
          return { id: s.id, layers: layersOf(s), shakesLeft: shakesLeft(sheep.params, s), room: sim.roomFor(s.id, c ? c.x.x : s.x, c ? c.z.x : s.z, s.heading), hand: c ? c.phase : null };
        }),
      }),
      grab: (id) => {
        known('grab', id);
        if (!begin(id)) throw new Error(`grab: sheep ${id} cannot be picked up now (the hand is busy)`);
      },
      dropAt: (x, z) => {
        if (!handle.dropAt(x, z)) throw new Error('dropAt: no sheep in the hand');
      },
      shake: (id, times) => {
        known('shake', id);
        let puffs = 0;
        for (let i = 0; i < Math.max(1, Math.floor(times)); i++) puffs += shake(id);
        return puffs;
      },
      addSheep: () => {
        const s = sim.spawn();
        if (!s) throw new Error('addSheep: no free spot on the map');
        return s.id;
      },
    });
    // Each start takes its own sheep: ?sheep=N (an index into the flock) for the first one asked for,
    // then the next sheep not used yet.
    const dev = g.params.dev;
    const used = new Set<number>();
    const next = (): number | null => {
      const first = Math.min(g.params.sheep ?? 0, sim.sheep.length - 1);
      for (let k = 0; k < sim.sheep.length; k++) {
        const s = sim.sheep[(first + k) % sim.sheep.length];
        if (s && !used.has(s.id)) {
          used.add(s.id);
          return s.id;
        }
      }
      return null;
    };
    if (dev.has('big')) {
      // One sheep with three others merged into it (or as many as there are).
      const keep = next();
      if (keep !== null) for (const o of sim.sheep.filter((s) => !used.has(s.id)).slice(0, 3)) sim.merge(keep, o.id);
    }
    if (dev.has('bald')) {
      const id = next();
      if (id !== null) sim.setFleece(id, 0);
    }
    if (dev.has('held')) {
      const id = next();
      if (id !== null) begin(id);
    }
  }

  const handle: GrabHandle = {
    get held() {
      return pressId;
    },
    busy,
    grab: begin,
    dropAt(x, z) {
      const c = pressId !== null ? find(pressId) : undefined;
      if (!c || !Number.isFinite(x) || !Number.isFinite(z)) return false;
      c.x.x = c.toX = x;
      c.z.x = c.toZ = z;
      c.x.v = c.z.v = 0;
      sim.carry(c.id, x, z);
      letGo(c, true);
      return true;
    },
    release() {
      const c = pressId !== null ? find(pressId) : undefined;
      if (!c) return false;
      letGo(c);
      return true;
    },
    cancel() {
      const c = pressId !== null ? find(pressId) : undefined;
      if (!c) return false;
      session(c.id).cancel();
      return true;
    },
    shake,
    merging(on) {
      mergeOn = on;
    },
    origin(o) {
      origin = o;
    },
    addSink(sink) {
      sinks.push(sink);
      return () => {
        const i = sinks.indexOf(sink);
        if (i >= 0) sinks.splice(i, 1);
        for (const c of carries) if (c.sink === sink) c.sink = null;
      };
    },
    floor(f) {
      under = f;
    },
  };
  installStartle(ctx, sheep, busy);
  return handle;
}

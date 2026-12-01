// The cloning machines (no three.js; ./clone-view.ts draws them): a row of 0 to 3 of them, as many
// as bought (the first in the middle of the row's three places, the next ones at its sides). Nothing is put in: each one works all the time and every `time` seconds a new sheep
// comes out of the door in its side, on the field's side: it is there from the moment the door
// opens, in the doorway behind the door's board where it is not seen, the machine's for the beat
// the board takes to jump up; then the machine spits it out (./busy.ts): it is thrown out of the
// doorway in an arc, nose up and then nose down, a puff of dust behind it, and lands well
// clear of the machine (the sheep's map has no way
// through one), pressed flat. There it sits dazed for a moment, the machine's still: it rocks
// with its eyes shut, shakes itself, and only then is the field's and walks a few steps on by
// itself (./walk.ts). The hand may take it at any moment of that. No more than `most` sheep:
// then the machines stand still until there is room.
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import { clamp01, track } from '../stations/curves';
import type { Walker } from './walk';

export interface CloneNumbers {
  /** The middle of the row of machines, and how far apart they stand, metres. */
  x: number;
  z: number;
  gap: number;
  /**
   * Each machine's own place, the first bought first (without: the row's three places), and the
   * way its new sheep come out of it (a unit vector along x or z, or between two of those; without: the row's): the
   * machine stands across that way, its door on that side.
   */
  places?: readonly ClonePlace[];
  /** Seconds from one new sheep to the next, at each machine. */
  time: number;
  /** Half a machine's size across and front to back, its height, metres. */
  halfW: number;
  halfD: number;
  height: number;
  /** Most sheep on the map. */
  most: number;
  /** The way to the field from the machines (a unit vector along x or z; default +z): the row runs across it, a new sheep comes out on that side. */
  dx?: number;
  dz?: number;
  /** Its door is this far to the right of its middle as it is looked at (m; default 0). */
  doorSide?: number;
  /** Its door is this far from its middle, on the side the new sheep come out (m). Default: its side there. */
  door?: number;
  /** How fast a new sheep walks on, times its stroll. */
  pace?: number;
  /** A new sheep is spat out: it lands this far before the door (m), its arc this high (m), so long (s), and sits dazed where it lands for so long (s). Default: SPIT. */
  spitFar?: number;
  spitHigh?: number;
  spitTime?: number;
  daze?: number;
  /**
   * `quick` on: where it lands it is pressed, shakes its head (all in `daze` s), and once let go
   * looks one way and the other (CloneDeps.look, `lookGap` s apart) as it sets off. Off: it sits
   * dazed, rocking, and shakes itself (dazePose).
   */
  quick?: boolean;
  lookGap?: number;
}

/** A machine's own place, and the way its new sheep come out (default: the row's). */
export interface ClonePlace {
  x: number;
  z: number;
  dx?: number;
  dz?: number;
}

export interface CloneDeps {
  num: () => CloneNumbers;
  sim: () => SheepSim;
  stations: StationHost;
  /** A new sheep came out (its id). */
  made?: (id: number) => void;
  /**
   * A machine let a new sheep out (its door opens: 'out'); that sheep is thrown out of the doorway
   * at `at` ('hop'), lands at `at` ('land'), and shakes itself where it sits ('shake').
   */
  beat?: (what: 'out' | 'hop' | 'land' | 'shake', at?: { x: number; z: number }, id?: number) => void;
  /**
   * Draw a sheep or not at all. A new sheep is not drawn until the door is open: in the frame it
   * is made in, what puts it behind the door unseen does not hold yet (it has nothing to be drawn
   * by before the flock is drawn once with it in), and it was seen for that frame, standing in
   * the machine's base.
   */
  veil?: (id: number, on: boolean) => void;
  /** A sheep glances so far (rad, + to its left) and back (with NewNumbers.quick, just let go where it landed). */
  look?: (id: number, yaw: number) => void;
  /** With this, a new sheep walks a few steps on from the door, out of the next one's way (./walk.ts); without, it stays before the door. */
  walk?: Walker;
}

export interface Clone {
  station: Station;
  /** How many machines there are (0 = none bought). */
  readonly level: number;
  /** For each machine, which of its sheep it is making now (a new number for each one), or null when it stands still. */
  readonly inside: readonly (number | null)[];
  /** Seconds since each machine let its last sheep out. */
  readonly t: readonly number[];
  /** Sheep made so far. */
  readonly made: number;
  /** For each machine, how many sheep it has let out so far. */
  readonly outs: readonly number[];
  /** For each machine, the new sheep that is still in its doorway or in the air before it (its door stays open for it), or null. */
  readonly leaving: readonly (number | null)[];
  /** Where each machine stands. */
  spots(): { x: number; z: number }[];
  /** The way each machine's new sheep come out of it (a unit vector along x or z). */
  ways(): { dx: number; dz: number }[];
  set(level: number): void;
  /** Seconds from one new sheep to the next (Infinity with no machine). */
  time(): number;
  step(dt: number): void;
}

/**
 * The machines' places: three of them, `gap` apart across the way to the field (dx, dz) (along x
 * for the default +z), round (x, z). `n` machines (0 to 3) stand in them in the order bought: the
 * first in the middle one, the second a `gap` to the low side (the side the milk bars are
 * on), the third to the other. One that is there stays where it is when another comes. With
 * `places` each machine stands where its own place is, not in the row.
 */
const PLACES = [0, -1, 1];
/** The most machines there are (the levels bought: 0, 1, 2; a third with ?variant=l2more=on, ./more.ts). */
export let CLONES_MOST = 2;
/** Set by ./more.ts. */
export function setClonesMost(n: number): void {
  CLONES_MOST = n;
}
export function cloneSpots(n: number, x: number, z: number, gap: number, dx = 0, dz = 1, places?: readonly { x: number; z: number }[]): { x: number; z: number }[] {
  const k = Math.max(0, Math.min(CLONES_MOST, Math.round(n)));
  if (places) return places.slice(0, k).map((at) => ({ x: at.x, z: at.z }));
  return PLACES.slice(0, k).map((side) => {
    const off = side * gap;
    return { x: x + Math.abs(dz) * off, z: z + Math.abs(dx) * off };
  });
}

/** The way the new sheep come out of each of `n` machines: its own (`places`), or the row's (dx, dz). */
export function cloneWays(n: number, dx = 0, dz = 1, places?: readonly ClonePlace[]): { dx: number; dz: number }[] {
  const k = Math.max(0, Math.min(CLONES_MOST, Math.round(n)));
  return Array.from({ length: k }, (_, i) => {
    const own = places?.[i];
    return own && own.dx !== undefined && own.dz !== undefined ? { dx: own.dx, dz: own.dz } : { dx, dz };
  });
}

/**
 * The machines on the map: each a box `halfW` across its way out and `halfD` along it, where a
 * machine has a way of its own (a place with dx, dz: along x, along z, or between the two, the
 * box then turned as the machine is); the row's machines `halfW` across the field and `halfD`
 * front to back, as they always were.
 */
export function cloneBoxes(spots: readonly { x: number; z: number }[], n: Pick<CloneNumbers, 'halfW' | 'halfD' | 'places'>): { x: number; z: number; hx: number; hz: number; turn: number }[] {
  return spots.map((at, i) => {
    const own = n.places?.[i];
    const dx = own?.dx ?? 0;
    const dz = own?.dz ?? 1;
    // (askew: a box turned so that its own +z is the way out)
    if (own && own.dx !== undefined && Math.abs(dx) > 1e-6 && Math.abs(dz) > 1e-6) return { x: at.x, z: at.z, hx: n.halfW, hz: n.halfD, turn: Math.atan2(dx, dz) };
    const sideways = !!own && own.dx !== undefined && Math.abs(dx) > 0.5;
    return { x: at.x, z: at.z, hx: sideways ? n.halfD : n.halfW, hz: sideways ? n.halfW : n.halfD, turn: 0 };
  });
}

/** A new sheep is first there this far behind the door (m: in the doorway). */
const BORN_IN = 0.15;
/** It stands there unseen for a beat as the door opens (s), then is thrown out. */
const BEAT = 0.1;
/** The throw: it lands this far before the door (m: all of it well outside), its arc so high (m) over so long (s); then it sits dazed for so long (s). */
const SPIT = { far: 3.4, high: 0.7, time: 0.5, daze: 1.2 };
/** From where it lands it walks this far on (m). */
const WALK_ON = 2.5;
/**
 * In the air: fastest as it leaves the door and slower and slower over the ground after (FLING: 1
 * an even pace, more the faster at first), its nose up by this much at first (rad) and down by
 * this much as it comes down, stretched by this share as it leaves.
 */
const FLING = 1.8;
const NOSE_UP = 0.55;
const NOSE_DOWN = 0.4;
const FLY_LONG = 0.22;
/** It is moved no further than this over the ground in one step (m). */
const STEP_MOST = 0.45;

/** A new sheep `u` of its way through the air (0 .. 1): how far along the ground it is (0 .. 1), how high (of the top of its arc), and how it is held. */
export function spitAt(u: number): { along: number; up: number; pitch: number; squash: number; tuck: number } {
  const v = clamp01(u);
  return {
    along: 1 - (1 - v) ** FLING,
    up: 4 * v * (1 - v),
    pitch: track(v, [[0, -NOSE_UP], [0.45, -0.3 * NOSE_UP], [0.9, NOSE_DOWN], [1, 0]]),
    squash: FLY_LONG * (1 - v) ** 2,
    tuck: v < 0.8 ? 1 : 0,
  };
}
/** Landing presses it by this share of its height, for the first LAND_TIME s of its daze (or all of a shorter one). */
const LAND_PRESS = 0.45;
const LAND_TIME = 0.42;
/** Dazed it sits this much lower, rocks this far to each side (rad) so many times a second, its head going round after its body by this much (rad). */
const DAZE_LOW = 0.06;
const DAZE_ROCK = 0.4;
const DAZE_RATE = 1.8;
const DAZE_HEAD = 0.8;
/** It shakes itself for the last so many seconds of the daze: rolled this far (rad), so many times a second. */
const SHAKE_TIME = 0.34;
const SHAKE_ROLL = 0.35;
const SHAKE_RATE = 10;

/** How a new sheep is drawn `t` s after it landed, dazed for `daze` s in all (what is not said here is at rest). */
export function dazePose(t: number, daze: number): { squash: number; sway: number; roll: number; headTurn: number; headDown: number; ears: number; shut: boolean; wide: number } {
  const land = Math.min(LAND_TIME, daze);
  const shake = Math.min(SHAKE_TIME, Math.max(0, daze - land));
  const from = daze - shake;
  // pressed flat, up past its height, and down to sitting low
  const squash =
    track(t, [[0, 0], [0.12 * land, -LAND_PRESS, 'out'], [0.4 * land, 0.1, 'out'], [0.7 * land, -0.1], [land, -DAZE_LOW]]) + (t > from ? DAZE_LOW * clamp01((t - from) / Math.max(0.1, 0.4 * shake)) : 0);
  // rocking, less and less, from where the landing leaves it to where it shakes itself
  const u = clamp01((t - 0.5 * land) / Math.max(1e-3, from - 0.5 * land));
  const rock = t < from ? Math.sin(Math.PI * Math.min(1, 4 * u)) ** 0.5 * (1 - 0.6 * u) : 0;
  const turn = 2 * Math.PI * DAZE_RATE * (t - 0.5 * land);
  const s = shake > 0 ? clamp01((t - from) / shake) : 0;
  const shaking = s > 0 && s < 1 ? Math.sin(Math.PI * s) : 0;
  return {
    squash,
    sway: DAZE_ROCK * rock * Math.sin(turn),
    roll: SHAKE_ROLL * shaking * Math.sin(2 * Math.PI * SHAKE_RATE * (t - from)),
    headTurn: DAZE_HEAD * rock * Math.sin(turn - 1.1),
    headDown: 0.3 * rock,
    ears: t < from ? -0.35 : 0.3,
    shut: t < from,
    wide: t < from ? 0 : 0.3,
  };
}

/** Quick (CloneNumbers.quick): landing presses it this deep, and it shakes its head this far (rad) so many times a second over the last share of the time. */
const QUICK_PRESS = 0.4;
const QUICK_SHAKE = 0.45;
const QUICK_RATE = 7;
const QUICK_SHAKE_FROM = 0.35;
/** ... then it looks one way (rad, to its left) and the other. */
const QUICK_LOOK = 0.6;

/** How a new sheep is drawn `t` s after it landed, with `time` s in all to be pressed and shake its head (quick). */
export function quickPose(t: number, time: number): { squash: number; sway: number; roll: number; headTurn: number; headDown: number; ears: number; shut: boolean; wide: number } {
  const T = Math.max(time, 1e-3);
  const u = clamp01(t / T);
  // pressed flat at once, up a little past its height, settled by the end
  const squash = track(u, [[0, 0], [0.18, -QUICK_PRESS, 'out'], [0.5, 0.08, 'out'], [0.8, -0.02], [1, 0]]);
  // its head shaken, quick, less and less
  const v = clamp01((u - QUICK_SHAKE_FROM) / (1 - QUICK_SHAKE_FROM));
  const shake = v > 0 && v < 1 ? Math.sin(Math.PI * v) * Math.sin(2 * Math.PI * QUICK_RATE * (t - QUICK_SHAKE_FROM * T)) : 0;
  return { squash, sway: 0, roll: 0, headTurn: QUICK_SHAKE * shake, headDown: 0.15 * (1 - u), ears: u < QUICK_SHAKE_FROM ? -0.35 : 0.3, shut: u < QUICK_SHAKE_FROM, wide: u < QUICK_SHAKE_FROM ? 0 : 0.3 };
}

/** A new sheep on its way out of a door: from where to where, facing which way, seconds since the door opened. */
interface Leaving {
  id: number;
  t: number;
  from: { x: number; z: number };
  to: { x: number; z: number };
  heading: number;
  /** Not drawn at all yet (deps.veil). */
  veiled: boolean;
  /** Thrown out, and when (s since the door opened); when it landed (null: in the air still); has it begun to shake itself. */
  hopped: boolean;
  thrown: number;
  landed: number | null;
  shook: boolean;
  /** The machine whose door stays open for it until it has landed. */
  slot: Slot | null;
}

interface Slot {
  /** Seconds since its last sheep. */
  t: number;
  /** Which of its sheep it is making (counts up), or null standing still. */
  making: number | null;
  /** Sheep it has let out. */
  outs: number;
  /** Its new sheep, while that is in the doorway or in the air. */
  leaving: Leaving | null;
}

export function createClone(deps: CloneDeps): Clone {
  let level = 0;
  let slots: Slot[] = [];
  let made = 0;
  let batch = 0;
  /** The new sheep that are out of a door and the machines' still: in the air, or dazed where they landed. */
  let spat: Leaving[] = [];
  /** Just let go where they landed (quick): seconds since, and how many of their two looks they have had. */
  let looking: { id: number; t: number; done: number }[] = [];

  const spots = (): { x: number; z: number }[] => {
    const n = deps.num();
    return cloneSpots(level, n.x, n.z, n.gap, n.dx, n.dz, n.places);
  };
  const ways = (): { dx: number; dz: number }[] => {
    const n = deps.num();
    return cloneWays(level, n.dx, n.dz, n.places);
  };
  /** Has machine i a way out of its own (not the row's)? */
  const own = (n: CloneNumbers, i: number): boolean => n.places?.[i]?.dx !== undefined && n.places?.[i]?.dz !== undefined;

  // (a sheep is never put in one: nothing to take)
  const station: Station = {
    name: 'clone',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    // (a new sheep taken by the hand, out of the doorway, out of the air or as it sits dazed; or gone)
    lost(id) {
      for (const s of slots) {
        if (s.leaving?.id !== id) continue;
        unveil(s.leaving);
        s.leaving = null;
      }
      spat = spat.filter((l) => l.id !== id);
    },
  };

  /** A new sheep is drawn again. */
  const unveil = (l: Leaving): void => {
    if (l.veiled) deps.veil?.(l.id, false);
    l.veiled = false;
  };
  /** How far machine i's door is from its middle, along the way out (one with a way of its own: its front, whichever way that is turned). */
  const doorOf = (n: CloneNumbers, i: number): number => n.door ?? (own(n, i) || Math.abs(n.dz ?? 1) > 0.5 ? n.halfD : n.halfW);
  /** So far from a machine's middle along its way out, a little either way across it (so two new sheep do not end on one spot). */
  const ahead = (at: { x: number; z: number }, way: { dx: number; dz: number }, far: number, side = 0): { x: number; z: number } => {
    return { x: at.x + way.dx * far + way.dz * side, z: at.z + way.dz * far - way.dx * side };
  };

  const out = (i: number): void => {
    const n = deps.num();
    const at = spots()[i];
    if (!at) return;
    const sim = deps.sim();
    const way = ways()[i];
    const door = doorOf(n, i);
    const heading = Math.atan2(way.dx, way.dz);
    // where it is all out of the doorway: the nearest spot there a sheep may stand
    const side = n.doorSide ?? 0;
    const far = door + (n.spitFar ?? SPIT.far);
    const clear = ahead(at, way, far, side);
    const [x, z] = sim.landingSpot(clear.x, clear.z);
    const baby = sim.birth(x, z);
    sim.setFleece(baby.id, 0);
    sim.release(baby.id, x, z);
    // (looking out of the door from the first: it does not turn round in there)
    sim.face(baby.id, heading);
    made++;
    // the machine has it, behind the door, until it has come out
    if (deps.stations.seize(baby.id, station)) {
      const from = ahead(at, way, door - BORN_IN, side);
      deps.stations.pose(baby.id, { ...from, heading, show: false, grab: false });
      deps.veil?.(baby.id, true);
      slots[i].leaving = { id: baby.id, t: 0, from, to: { x, z }, heading, veiled: true, hopped: false, thrown: 0, landed: null, shook: false, slot: slots[i] };
    }
    deps.walk?.go(baby.id, [ahead(at, way, far + WALK_ON, side + ((made % 3) - 1) * 0.5)], n.pace ?? 2);
    deps.made?.(baby.id);
    deps.beat?.('out');
  };

  /** A new sheep waits the beat behind its door, then is thrown out: the machine's still, in the air and where it lands. */
  const comeOut = (s: Slot, dt: number): void => {
    const l = s.leaving;
    if (!l || l.hopped) return;
    l.t += dt;
    if (l.t < BEAT) return;
    unveil(l);
    l.hopped = true;
    l.thrown = l.t;
    deps.stations.pose(l.id, { show: true, grab: true });
    // (where it may stand now: another may have come to its spot since the door opened)
    const [x, z] = deps.sim().landingSpot(l.to.x, l.to.z, l.id, l.heading);
    l.to = { x, z };
    spat.push(l);
    deps.beat?.('hop', l.from, l.id);
  };

  /** The field's again where it sits. */
  const free = (l: Leaving): void => {
    spat = spat.filter((o) => o !== l);
    deps.stations.pose(l.id, { squash: 0, headTurn: 0 });
    deps.stations.letOut(l.id, { ...l.to, heading: l.heading, height: 0, time: 1e-3 });
    if (deps.num().quick && deps.look) looking.push({ id: l.id, t: 0, done: 0 });
  };

  /** Those thrown out: nose up and then down in the air; dazed where they land, then the field's. */
  const dazed = (dt: number): void => {
    const n = deps.num();
    const daze = Math.max(0, n.daze ?? SPIT.daze);
    // (quick: let go, it looks one way and then the other as it sets off)
    for (const k of looking) {
      k.t += dt;
      const gap = Math.max(0, n.lookGap ?? 0.3);
      if (k.done < 2 && k.t >= k.done * gap) {
        deps.look?.(k.id, k.done === 0 ? QUICK_LOOK : -QUICK_LOOK);
        k.done++;
      }
    }
    looking = looking.filter((k) => k.done < 2 && deps.sim().get(k.id));
    for (const l of [...spat]) {
      if (deps.stations.ownerOf(l.id) !== station) {
        spat = spat.filter((o) => o !== l);
        continue;
      }
      // (its clock is this one's from the moment it is thrown)
      l.t += dt;
      if (l.landed === null) {
        // through the air by its own curve (not a hop of the host's: those go at an even pace)
        const u = (l.t - l.thrown) / Math.max(1e-3, n.spitTime ?? SPIT.time);
        if (u < 1) {
          const { along, up, ...held } = spitAt(u);
          // (no further in one step than the host takes for a place that moved: a long frame does not turn it into a hop of the host's)
          const was = deps.stations.poseOf(l.id) ?? l.from;
          const dx = l.from.x + (l.to.x - l.from.x) * along - was.x;
          const dz = l.from.z + (l.to.z - l.from.z) * along - was.z;
          const k = Math.min(1, STEP_MOST / Math.max(Math.hypot(dx, dz), 1e-6));
          deps.stations.pose(l.id, { x: was.x + dx * k, y: (n.spitHigh ?? SPIT.high) * up, z: was.z + dz * k, ...held });
          continue;
        }
        // down: the door may shut
        l.landed = l.t;
        if (l.slot?.leaving === l) l.slot.leaving = null;
        l.slot = null;
        deps.stations.pose(l.id, { ...l.to, y: 0, pitch: 0, tuck: 0, squash: 0 });
        deps.beat?.('land', l.to, l.id);
      }
      const t = l.t - l.landed;
      if (t >= daze) {
        free(l);
        continue;
      }
      deps.stations.pose(l.id, { ...(n.quick ? quickPose(t, daze) : dazePose(t, daze)), pitch: 0, tuck: 0 });
      if (!l.shook && t >= (n.quick ? QUICK_SHAKE_FROM * daze : daze - Math.min(SHAKE_TIME, Math.max(0, daze - LAND_TIME)))) {
        l.shook = true;
        deps.beat?.('shake', l.to, l.id);
      }
    }
  };

  return {
    station,
    get level() {
      return level;
    },
    get inside() {
      return slots.map((s) => s.making);
    },
    get t() {
      return slots.map((s) => s.t);
    },
    get made() {
      return made;
    },
    get outs() {
      return slots.map((s) => s.outs);
    },
    get leaving() {
      return slots.map((s) => s.leaving?.id ?? null);
    },
    spots,
    ways,
    set(l) {
      level = Math.max(0, Math.min(CLONES_MOST, Math.round(l)));
      // (a machine taken away lets its new sheep out at once)
      for (const s of slots.slice(level)) {
        if (!s.leaving || s.leaving.hopped) continue;
        unveil(s.leaving);
        deps.stations.letOut(s.leaving.id, { ...s.leaving.to, heading: s.leaving.heading, height: 0, time: 1e-3 });
      }
      slots = Array.from({ length: level }, (_, i) => slots[i] ?? { t: 0, making: null, outs: 0, leaving: null });
      deps.stations.moved();
    },
    time: () => (level >= 1 ? deps.num().time : Infinity),
    step(dt) {
      const n = deps.num();
      dazed(dt);
      slots.forEach((s, i) => {
        comeOut(s, dt);
        // no room for another sheep: it stands still (and starts afresh when there is)
        if (deps.sim().sheep.length >= n.most) {
          s.making = null;
          s.t = 0;
          return;
        }
        if (s.making === null) s.making = ++batch;
        s.t += dt;
        if (s.t < n.time) return;
        s.t = 0;
        out(i);
        s.outs++;
        s.making = deps.sim().sheep.length >= n.most ? null : ++batch;
      });
    },
  };
}

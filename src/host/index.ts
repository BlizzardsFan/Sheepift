// The host every level shares: the things that take a sheep over for a while (Station in ./api.ts), and the sheep they have:
// who has which, how each is drawn, its hops in and out, and the hand (one drop sink for all of
// them: src/sheep/grab.ts).
//
// A sheep a station has is held in the sim (out of it: it does not think, move or push) and drawn
// as the station says (SheepAnim.placed, src/sheep/anim.ts). Plain numbers; no three.js.
import type { Tune } from '../config/tune';
import { protest, putDown } from '../sheep/anim';
import type { SheepAnim, SheepLook } from '../sheep/anim';
import type { DropSink } from '../sheep/grab';
import { outFirst } from '../sheep/round';
import type { HandFloor } from '../sheep/round';
import type { SheepSim } from '../sheep/sim';
import type { HopPlan, Station, StationPose, Stations } from './api';

/** A sheep in the air on an arc. */
interface Flight {
  t: number;
  /** It waits (pressed, ready to go) this much longer at most for those who stand where it lands to step aside, s. */
  wait: number;
  time: number;
  height: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  fromHeading: number;
  toHeading: number;
  fromSize: number;
  toSize: number;
  bounces: number;
  /** Its place moved under it (pose()). */
  moved?: boolean;
  /** It set off up over something it comes down beside (StationDeps.floor): out past that first, never lower than it till then. */
  round?: boolean;
  then?: () => void;
}

interface Guest {
  id: number;
  /** Null: it is on its way out (or being born) and nobody's; the sim has it when it lands. */
  owner: Station | null;
  pose: StationPose;
  flight: Flight | null;
  /** How high its last hop was. */
  fell: number;
  /** It stands on the ground, as good as (or is about to): the others keep off it. */
  low: boolean;
}

export interface StationDeps {
  tune: Tune;
  sim: () => SheepSim;
  animOf: (id: number) => SheepAnim | undefined;
  look: () => SheepLook;
  /** In the hand, or on its way out of it. */
  handBusy: (id: number) => boolean;
  /** The sheep in the hand. */
  handHeld: () => number | null;
  moved: () => void;
  /** The sheep in the hand could go in there, as of now. */
  cued?: (station: Station, id: number) => void;
  /** Let go over one that does not take it. */
  refused?: (station: Station, id: number, x: number, z: number) => void;
  /** What stands on the map that a sheep let go from up over it comes down round, never through (../sheep/round.ts). */
  floor?: HandFloor;
}

export interface StationHost extends Stations {
  sink: DropSink;
  /** A new flock: every sheep there was is gone. */
  reset(): void;
  /** Before the sim steps. */
  step(dt: number): void;
  /** Does anything here have this sheep (a station, or an arc through the air)? */
  has(id: number): boolean;
  /** Is it on an arc through the air? */
  flying(id: number): boolean;
  /** May the hand take it now? */
  canGrab(id: number): boolean;
  /** The hand has taken it: whoever had it is told. Returns how high it was held. */
  grabbed(id: number): number;
  /** ... and lets it go back where it was. False when nothing had it (any more), or it has no place for it now. */
  back(id: number, x: number, z: number, lift: number, vx: number, vz: number): boolean;
  /** A sheep already in the sim comes by itself and is there (at its door, or all but): it goes in. False when it cannot. */
  arrive(id: number, station: Station): boolean;
  /** Throw a sheep that is held in the sim (just born) along an arc, from `size` of its own; it is the meadow's where it lands. */
  toss(id: number, x: number, y: number, z: number, plan: HopPlan, size: number): void;
  /**
   * A sheep a station has, down on its feet, is the meadow's again where it stands, at once: no hop
   * out (letOut), pressed as its last hop was high. The sim puts it on the nearest spot it may
   * stand on. False when no station has it, or it is in the air.
   */
  settle(id: number): boolean;
}

const TAU = Math.PI * 2;
/** A place of a station that is further off than this (m) is hopped to. */
const MOVED = 0.5;
/** Others where it is about to hop to: it waits up to so long (s) until it would be no deeper than this in any of them (m), pressed by this share. */
const WAIT = 3;
const WAIT_ROOM = -0.1;
/** ... and goes in no deeper than this. */
const WAIT_MOST = -0.3;
const WAIT_PRESS = 0.16;
/** Feet no higher than this (m) are among the sheep on the ground. */
const LOW = 0.4;

export function restPose(x: number, z: number, heading: number): StationPose {
  return { x, y: 0, z, heading, squash: 0, size: 1, show: true, layers: null, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0, grab: true };
}

/** An arc's height over the straight line between its ends at u (0 .. 1), its top `height` over the higher end. */
export function arcAt(u: number, fromY: number, toY: number, height: number): number {
  // A thrown thing from fromY to toY whose top is at the higher end + height.
  const top = Math.max(fromY, toY) + Math.max(0, height);
  const a = Math.sqrt(Math.max(0, top - fromY));
  const b = Math.sqrt(Math.max(0, top - toY));
  const s = a + b;
  if (!(s > 1e-9)) return fromY;
  const d = u * s - a;
  return top - d * d;
}

function turnTo(from: number, to: number, u: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return from + d * u;
}

export function createStations(deps: StationDeps): StationHost {
  const { tune } = deps;
  const all: Station[] = [];
  const guests = new Map<number, Guest>();
  /** Which station the sheep picked up last came from. */
  let cameFrom: { id: number; station: Station } | null = null;

  const show = (g: Guest): void => {
    const a = deps.animOf(g.id);
    const sim = deps.sim();
    sim.carry(g.id, g.pose.x, g.pose.z);
    sim.face(g.id, g.pose.heading);
    // What it fills on the ground the others keep off: where it stands on a thing that is low, or is about to land.
    const f = g.flight;
    g.low = f ? f.toY < LOW && f.toSize > 0.6 : g.pose.show && g.pose.y < (g.low ? 2 : LOW);
    sim.solid(g.id, !g.low ? null : f ? { x: f.toX, z: f.toZ, heading: f.toHeading } : g.pose);
    if (!a) return;
    a.placed = g.pose;
    a.lift = g.pose.y;
  };
  const forget = (id: number): void => {
    guests.delete(id);
    deps.sim().solid(id, null);
    const a = deps.animOf(id);
    if (a) a.placed = null;
  };
  /** The sheep is put into the meadow where it is drawn. */
  const setDown = (g: Guest): void => {
    const { x, z, heading } = g.pose;
    const fell = g.fell;
    forget(g.id);
    const sim = deps.sim();
    sim.release(g.id, x, z);
    sim.face(g.id, heading);
    const a = deps.animOf(g.id);
    if (a) putDown(a, deps.look(), press(fell));
  };
  /** How hard coming down from a hop this high presses it. */
  const press = (height: number): number => tune.get('level1.landSquash') * Math.min(1, height / Math.max(tune.get('level1.hopHeight'), 1e-3));
  const fly = (g: Guest, plan: HopPlan): void => {
    const p = g.pose;
    const dx = plan.x - p.x;
    const dz = plan.z - p.z;
    g.flight = {
      t: 0,
      wait: 0,
      // (a long one takes longer: it is seen to fly there)
      time: Math.max(1e-3, plan.time ?? tune.get('level1.hopTime'), Math.hypot(dx, dz) / tune.get('sheep.hopFast')),
      height: plan.height ?? tune.get('level1.hopHeight'),
      fromX: p.x,
      fromY: p.y,
      fromZ: p.z,
      toX: plan.x,
      toY: plan.y ?? 0,
      toZ: plan.z,
      fromHeading: p.heading,
      toHeading: plan.heading ?? (Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : p.heading),
      fromSize: p.size,
      toSize: plan.size ?? p.size,
      bounces: plan.bounces ?? 0,
      then: plan.then,
    };
    // (from up over something it comes down beside: out past that first)
    const over = deps.floor ? deps.floor(g.id, p.x, p.z, plan.x, plan.z) : 0;
    if (over > 0 && p.y + 1e-3 >= over) g.flight.round = true;
    g.fell = g.flight.height;
  };
  /** One step of an arc; true when it has landed. */
  const flyStep = (g: Guest, dt: number): boolean => {
    const f = g.flight!;
    if (f.wait > 0) {
      f.wait -= dt;
      const room = deps.sim().roomFor(g.id, f.toX, f.toZ, f.toHeading);
      // They cannot: it lets it be, and goes off again.
      if (f.wait <= 0 && room < WAIT_MOST) {
        const owner = g.owner;
        g.flight = null;
        g.owner = null;
        g.pose.squash = 0;
        owner?.lost(g.id, 'hand');
        setDown(g);
        return false;
      }
      if (room < WAIT_ROOM && f.wait > 0) {
        g.pose.squash += (-WAIT_PRESS - g.pose.squash) * (1 - Math.exp(-dt * 12));
        return false;
      }
      f.wait = 0;
    }
    f.t += dt;
    const u = Math.min(1, f.t / f.time);
    const p = g.pose;
    const w = f.round ? outFirst(u) : u;
    p.x = f.fromX + (f.toX - f.fromX) * w;
    p.z = f.fromZ + (f.toZ - f.fromZ) * w;
    p.y = arcAt(u, f.fromY, f.toY, f.height);
    if (f.round && deps.floor) p.y = Math.max(p.y, Math.min(f.fromY, deps.floor(g.id, p.x, p.z, f.toX, f.toZ)));
    p.heading = turnTo(f.fromHeading, f.toHeading, Math.min(1, u * 1.6));
    p.size = f.fromSize + (f.toSize - f.fromSize) * u * u;
    // Stretched up as it leaves, legs in over the top, down again before it lands.
    p.tuck = u < 0.75 ? 1 : 0;
    // (from pressed, if it waited, over a few frames)
    p.squash += (tune.get('level1.hopStretch') * Math.cos(Math.min(1, u) * Math.PI) ** 2 - p.squash) * (1 - Math.exp(-dt * 40));
    if (u < 1) return false;
    p.x = f.toX;
    p.y = f.toY;
    p.z = f.toZ;
    p.squash = 0;
    if (f.bounces > 0) {
      // Down and up again, a little further on.
      const a = deps.animOf(g.id);
      if (a) putDown(a, deps.look(), press(f.height));
      f.then?.();
      const on = f.bounces === 1 ? 0.2 : 0.4;
      const d = Math.hypot(f.toX - f.fromX, f.toZ - f.fromZ);
      const k = d > 1e-6 ? on / d : 0;
      const [x, z] = landOn(f.toX + (f.toX - f.fromX) * k, f.toZ + (f.toZ - f.fromZ) * k, g.id, p.heading);
      fly(g, { x, z, height: f.height * 0.24, time: f.time * 0.42, heading: p.heading, bounces: f.bounces - 1 });
      return false;
    }
    g.flight = null;
    return true;
  };

  /** Where one it throws comes down: clear of the others, by as much more air as they keep from one on a thing (sheep.solidRoom). */
  const landOn = (x: number, z: number, id: number, heading?: number): [number, number] => deps.sim().landingSpot(x, z, id, heading, tune.get('sheep.solidRoom'));

  const guest = (id: number, owner: Station | null, x: number, y: number, z: number, heading: number): Guest => {
    const g: Guest = { id, owner, pose: restPose(x, z, heading), flight: null, fell: 0, low: false };
    g.pose.y = y;
    guests.set(id, g);
    return g;
  };

  // ----- the hand: one sink for all of them
  let hover: Station | null = null;
  /** The stations the sheep in the hand could go in, and which sheep that is. */
  let open: { id: number; at: Set<Station> } | null = null;
  const nearest = (id: number, x: number, z: number, seeX: number, seeZ: number): { station: Station; d: number } | null => {
    let best: { station: Station; d: number } | null = null;
    for (const station of all) {
      const d = station.over(id, x, z, seeX, seeZ);
      if (d !== null && (!best || d < best.d)) best = { station, d };
    }
    return best;
  };
  const welcome = (station: Station, id: number): boolean => station.takes(id) && station.free() > 0;
  const enter = (station: Station, id: number, how: 'walk' | 'drop', x: number, y: number, z: number, vx: number, vz: number): void => {
    const s = deps.sim().get(id);
    const g = guest(id, station, x, y, z, s?.heading ?? 0);
    show(g);
    station.enter(id, { how, x, y, z, vx, vz });
  };
  const offSpot = (station: Station, id: number, x: number, z: number): { x: number; z: number } => {
    const own = station.off?.(id);
    if (own) return own;
    const s = deps.sim().get(id);
    const clear = 1.3 * (s?.scale ?? 1) + 0.3;
    // Towards the camera, in front of everything it stands behind.
    let to = z + 1.5;
    for (const b of station.blocks?.() ?? []) if (Math.abs(b.x - x) < b.r + clear) to = Math.max(to, b.z + b.r + clear);
    return { x, z: to };
  };
  /** Let go over a station that does not take it: it shakes its head and hops off. */
  const refuse = (station: Station, id: number, x: number, y: number, z: number): void => {
    const s = deps.sim().get(id);
    const g = guest(id, null, x, y, z, s?.heading ?? 0);
    show(g);
    const a = deps.animOf(id);
    if (!station.takes(id)) {
      if (a) protest(a, deps.look());
      deps.refused?.(station, id, x, z);
    }
    const to = offSpot(station, id, x, z);
    const [lx, lz] = landOn(to.x, to.z, id, Math.atan2(to.x - x, to.z - z));
    fly(g, { x: lx, z: lz });
    show(g);
  };

  const sink: DropSink = {
    over(id, x, z, seeX, seeZ) {
      const at = nearest(id, x, z, seeX, seeZ);
      hover = at?.station ?? null;
      return at ? at.d : null;
    },
    top: () => hover?.top?.() ?? 0,
    cue(id) {
      const held = deps.handHeld();
      if (held !== open?.id) open = held === null ? null : { id: held, at: new Set() };
      for (const station of all) {
        const can = held !== null && welcome(station, held);
        station.cue({ held, can, over: id !== null && station === hover });
        if (!open) continue;
        if (!can) open.at.delete(station);
        else if (!open.at.has(station)) {
          open.at.add(station);
          deps.cued?.(station, open.id);
        }
      }
      if (id === null) hover = null;
    },
    take(id, x, z, lift, vx, vz) {
      const station = hover ?? nearest(id, x, z, x, z)?.station;
      hover = null;
      if (!station) {
        deps.sim().release(id, x, z);
        return;
      }
      if (welcome(station, id)) enter(station, id, 'drop', x, lift, z, vx, vz);
      else refuse(station, id, x, lift, z);
    },
    has: (id) => guests.has(id) && !host.canGrab(id),
  };

  const owned = (id: number): Guest | null => {
    const g = guests.get(id);
    return g && g.owner ? g : null;
  };

  const host: StationHost = {
    all,
    sink,
    add(station) {
      all.push(station);
      deps.moved();
      return () => {
        const i = all.indexOf(station);
        if (i < 0) return;
        all.splice(i, 1);
        if (hover === station) hover = null;
        for (const g of [...guests.values()]) if (g.owner === station) setDown(g);
        deps.moved();
      };
    },
    ownerOf: (id) => guests.get(id)?.owner ?? null,
    inside: (station) => [...guests.values()].filter((g) => g.owner === station).map((g) => g.id),
    pose(id, pose) {
      const g = owned(id);
      if (!g) return false;
      const { x = g.pose.x, y = g.pose.y, z = g.pose.z, heading = g.pose.heading, ...rest } = pose;
      const seen = g.pose.show && pose.show !== false;
      const f = g.flight?.moved ? g.flight : null;
      // Its place has moved (a bigger stand, a thing put down elsewhere): it hops over to it, and is never just there.
      if (seen && !g.flight && Math.hypot(x - g.pose.x, z - g.pose.z) > MOVED) {
        fly(g, { x, y, z, heading, height: 0.5, time: 0.3, size: pose.size ?? g.pose.size });
        g.flight!.moved = true;
      } else if (f && seen) {
        Object.assign(f, { toX: x, toY: y, toZ: z, toHeading: heading });
      } else {
        g.flight = f ? null : g.flight;
        Object.assign(g.pose, { x, y, z, heading });
      }
      Object.assign(g.pose, rest);
      show(g);
      return true;
    },
    poseOf(id) {
      const g = owned(id);
      return g ? { ...g.pose } : null;
    },
    hop(id, plan) {
      const g = owned(id);
      if (!g) return false;
      fly(g, plan);
      if (plan.patient && g.pose.y < LOW) g.flight!.wait = WAIT;
      return true;
    },
    letOut(id, plan) {
      const g = owned(id);
      if (!g) return false;
      g.owner = null;
      Object.assign(g.pose, { show: true, layers: null, pitch: 0, headDown: 0, headTurn: 0, ears: 0, sway: 0, roll: 0, shut: false, swell: 0, wide: 0, grab: true });
      const [x, z] = landOn(plan.x, plan.z, id, plan.heading ?? Math.atan2(plan.x - g.pose.x, plan.z - g.pose.z));
      fly(g, { ...plan, x, z, size: plan.size ?? 1 });
      show(g);
      return true;
    },
    seize(id, station) {
      const s = deps.sim().get(id);
      const had = guests.get(id);
      if (!s || (had ? had.owner === null : s.held || deps.handBusy(id))) return false;
      const { x, z, heading } = s;
      const from = had ? { ...had.pose } : restPose(x, z, heading);
      const left = had?.owner ?? null;
      if (left === station) return true;
      if (left) {
        forget(id);
        left.lost(id, 'hand');
      } else deps.sim().hold(id);
      const g = guest(id, station, from.x, from.y, from.z, from.heading);
      g.pose.size = from.size;
      if (left) {
        const to = offSpot(left, id, from.x, from.z);
        const [lx, lz] = landOn(to.x, to.z, id);
        fly(g, { x: lx, z: lz, size: 1 });
      }
      show(g);
      return true;
    },
    shakeHead(id) {
      const a = deps.animOf(id);
      if (!a) return false;
      protest(a, deps.look());
      return true;
    },
    moved: () => deps.moved(),
    has: (id) => guests.has(id),
    flying: (id) => guests.get(id)?.flight != null,
    canGrab: (id) => guests.get(id)?.pose.grab ?? true,
    grabbed(id) {
      const g = guests.get(id);
      cameFrom = g?.owner ? { id, station: g.owner } : null;
      if (!g) return 0;
      const y = g.pose.y;
      const size = g.pose.size;
      forget(id);
      const a = deps.animOf(id);
      if (a) {
        a.lift = y;
        // (from the size it was drawn at: it grows back on its own spring)
        if (size !== 1) a.grow.x *= size;
      }
      g.owner?.lost(id, 'hand');
      return y;
    },
    back(id, x, z, lift, vx, vz) {
      const station = cameFrom?.id === id ? cameFrom.station : null;
      cameFrom = null;
      if (!station || !all.includes(station) || !welcome(station, id)) return false;
      enter(station, id, 'drop', x, lift, z, vx, vz);
      return true;
    },
    arrive(id, station) {
      const sim = deps.sim();
      const s = sim.get(id);
      if (!s || s.held || guests.has(id) || deps.handBusy(id) || !welcome(station, id)) return false;
      // Not at its door after all (it was sent elsewhere on the way): it has to walk there.
      const door = station.door(id);
      if (door && Math.hypot(door.x - s.x, door.z - s.z) > door.r + tune.get('sheep.hopInFar')) return false;
      const { x, z, speed, heading } = s;
      const vx = Math.sin(heading) * speed;
      const vz = Math.cos(heading) * speed;
      sim.hold(id);
      enter(station, id, 'walk', x, 0, z, vx, vz);
      return true;
    },
    toss(id, x, y, z, plan, size) {
      const s = deps.sim().get(id);
      const g = guest(id, null, x, y, z, s?.heading ?? 0);
      g.pose.size = size;
      const [lx, lz] = landOn(plan.x, plan.z, id, plan.heading ?? Math.atan2(plan.x - x, plan.z - z));
      fly(g, { ...plan, x: lx, z: lz });
      show(g);
    },
    settle(id) {
      const g = owned(id);
      if (!g || g.flight) return false;
      g.owner = null;
      setDown(g);
      return true;
    },
    reset() {
      for (const g of [...guests.values()]) {
        forget(g.id);
        g.owner?.lost(g.id, 'gone');
      }
    },
    step(dt) {
      const sim = deps.sim();
      for (const g of [...guests.values()]) {
        if (!sim.get(g.id)) {
          forget(g.id);
          g.owner?.lost(g.id, 'gone');
          continue;
        }
        const then = g.flight?.then;
        const landed = g.flight !== null && flyStep(g, dt);
        if (guests.get(g.id) !== g) continue;
        if (landed && g.owner === null) setDown(g);
        else show(g);
        if (landed) then?.();
      }
    },
  };
  return host;
}

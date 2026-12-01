// Turning a sheep round where it stands, on the second level: it gets up to speed, turns at most
// `rate` rad/s and slows down again before it faces the way it should, never put round in one
// frame (sim.face() does that). The things that line sheep up (./trough.ts, ./milk.ts) and the belt
// (./belt.ts) ask for a turn; one step of it a frame, until it is done or something else has the
// sheep (the hand, a thing it is in, a pin, the sim walking it).
// It turns only as far as there is room: a step that would swing its head or rump deeper into
// another sheep is not taken (the sim pushes them apart meanwhile, but slower than a turn sweeps).
//
// A hop turns the sheep in the air as well (../host/index.ts), all of it in the first part of the
// hop: airTurn() keeps that to `most` rad, and the rest is turned on the ground.
import type { SheepSim } from '../sheep/sim';

const TAU = 2 * Math.PI;
/** Within this (rad) it faces the way it should. */
const THERE = 1e-3;
/** One still walking or grazing is stopped to turn; one that has not stopped this long (s) is left be. */
const STOP_WAIT = 0.5;
/** One whose turn would swing it into another waits; after this long (s) without room it is left be, facing as it does. */
const BLOCK_WAIT = 2;

/** to - from, wrapped to (-pi, pi]. */
export function angleTo(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

/**
 * One step of a turn from `heading` towards `to`, turning `speed` rad/s now (signed): as fast as
 * it can stop again in time, at most `rate`, its speed changed by at most `accel` rad/s^2. Its new
 * heading and speed, and whether it is there.
 */
export function easeTurn(heading: number, speed: number, to: number, dt: number, rate: number, accel: number): { heading: number; speed: number; there: boolean } {
  const d = angleTo(heading, to);
  if (Math.abs(d) <= THERE) return { heading: to, speed: 0, there: true };
  const a = Math.max(accel, 1e-6);
  const want = Math.sign(d) * Math.min(Math.max(rate, 1e-6), Math.sqrt(2 * a * Math.abs(d)));
  let v = speed + Math.max(-a * dt, Math.min(a * dt, want - speed));
  // (turning the wrong way still, it first stops; it never goes past)
  const step = v * dt;
  if (Math.sign(step) === Math.sign(d) && Math.abs(step) >= Math.abs(d)) return { heading: to, speed: 0, there: true };
  if (Math.abs(v) > Math.max(rate, 1e-6)) v = Math.sign(v) * rate;
  return { heading: heading + v * dt, speed: v, there: false };
}

/** How long (s) a turn of `angle` rad takes from standing, up to speed and down again (easeTurn, without the frames). */
export function turnTime(angle: number, rate: number, accel: number): number {
  const d = Math.abs(angle);
  const a = Math.max(accel, 1e-6);
  const r = Math.max(rate, 1e-6);
  // (it never gets up to `rate`: up and down again)
  if (d <= (r * r) / a) return 2 * Math.sqrt(d / a);
  return d / r + r / a;
}

/** The way to land facing after a hop from `from` that should end facing `to`: no more than `most` rad round. */
export function airTurn(from: number, to: number, most: number): number {
  const d = angleTo(from, to);
  const m = Math.max(0, most);
  return from + Math.max(-m, Math.min(m, d));
}

export interface TurnNumbers {
  rate: number;
  accel: number;
  /** The most a hop turns it, rad. */
  hop: number;
}

export interface Turner {
  /** Turn it round to `heading` where it stands, from now on. */
  to(id: number, heading: number): void;
  /** Is it being turned now? */
  turning(id: number): boolean;
  /** How far (rad) it still has to turn to face `heading`. */
  left(id: number, heading: number): number;
  /** Leave it be. */
  stop(id: number): void;
  /** Once a frame, before the sim. */
  step(dt: number): void;
  /** The most a hop may turn it, rad. */
  readonly hop: number;
  reset(): void;
}

export interface TurnDeps {
  sim: () => SheepSim;
  num: () => TurnNumbers;
  /** Something else has it (a thing it is in, the hand). */
  busy: (id: number) => boolean;
}

export function createTurner(deps: TurnDeps): Turner {
  const turns = new Map<number, { to: number; speed: number; wait: number; blocked: number }>();
  const left = (id: number, heading: number): number => {
    const s = deps.sim().get(id);
    return s ? Math.abs(angleTo(s.heading, heading)) : 0;
  };
  /** Something else has it now: the hand, a thing, a pin, a hop, a trip it has set off on (the sim turns it as it walks). */
  const taken = (sim: SheepSim, id: number): boolean => {
    const s = sim.get(id);
    if (!s || s.held || deps.busy(id) || sim.pinned(id) || s.state === 'Jump') return true;
    // (sent somewhere but standing still: it turns where it stands till it sets off)
    const trip = sim.tripOf(id);
    return trip !== null && !trip.there && s.state !== 'Idle';
  };
  return {
    to(id, heading) {
      const was = turns.get(id);
      turns.set(id, { to: heading, speed: was?.speed ?? 0, wait: 0, blocked: was?.blocked ?? 0 });
    },
    turning: (id) => turns.has(id),
    left,
    stop(id) {
      turns.delete(id);
    },
    get hop() {
      return deps.num().hop;
    },
    step(dt) {
      if (turns.size === 0 || !(dt > 0)) return;
      const sim = deps.sim();
      const n = deps.num();
      for (const [id, t] of [...turns]) {
        if (taken(sim, id)) {
          turns.delete(id);
          continue;
        }
        const s = sim.get(id)!;
        // (strolling or grazing still: it stops first; the sim would turn it its own way meanwhile)
        if (s.state === 'Walk' || s.state === 'Graze') {
          sim.stand(id, turnTime(angleTo(s.heading, t.to), n.rate, n.accel) + 0.2);
          if (s.state === 'Walk' || s.state === 'Graze') {
            t.wait += dt;
            if (t.wait > STOP_WAIT) turns.delete(id);
            continue;
          }
        }
        const r = easeTurn(s.heading, t.speed, t.to, dt, n.rate, n.accel);
        // (no room to swing round: it waits, still, for the others to get out of its way)
        const room = sim.roomFor(id, s.x, s.z, r.heading);
        if (room < 0 && room < sim.roomFor(id, s.x, s.z, s.heading)) {
          t.speed = 0;
          if ((t.blocked += dt) > BLOCK_WAIT) turns.delete(id);
          continue;
        }
        t.blocked = 0;
        sim.face(id, r.heading);
        if (r.there) turns.delete(id);
        else t.speed = r.speed;
      }
    },
    reset() {
      turns.clear();
    },
  };
}

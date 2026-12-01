// Places a sheep can be let go into and stays in: the slots of a feeding rack (it eats on, faster
// than on grass, a note over it now and then) or the cages of a cabinet (it stands still). Like
// the stand-in rack (./rack.ts), but the places come from whichever model stands (./stage-spots.ts)
// and may change while sheep are in them: a place that is gone lets its sheep down where it is.
import type { Ctx } from '../main';
import { putDown } from '../sheep/anim';
import type { SheepHandle } from '../sheep/index';
import { NOTE } from '../sheep/moments';
import type { Moments } from '../sheep/moments';
import { smooth } from './rules';

/** A place on the map: where the sheep stands, the height of its floor, and how fast it eats there (0 = it does not). */
export interface Seat {
  x: number;
  z: number;
  y: number;
  feed: number;
}

interface Fall {
  id: number;
  seat: number;
  t: number;
  fromX: number;
  fromZ: number;
  fromLift: number;
}

export interface Seats {
  /** The places now. */
  spots(): Seat[];
  /** The sheep in each place (null: free). */
  readonly sheepIn: readonly (number | null)[];
  over(x: number, z: number, seeX: number, seeZ: number): number | null;
  hover(id: number | null, x: number, z: number): void;
  take(id: number, x: number, z: number, lift: number): void;
  has(id: number): boolean;
  /** Put a sheep straight into a place (tests); false if it cannot. */
  put(id: number, seat: number): boolean;
  /** Let every sheep out where it stands (the thing is gone). */
  empty(): void;
  beforeStep(dt: number): void;
  /** Notes over the sheep that eat; returns the white ring to show round a hovered place (or null). */
  step(dt: number, now: number): { x: number; z: number; r: number; cue: number } | null;
}

export interface SeatOptions {
  spots: () => Seat[];
  /** How near the hand's sheep must be to a free place to go into it (m). */
  reach: () => number;
  /** Seconds to fall in from the hand. */
  fall: () => number;
  /** Seconds between notes over a sheep that eats (0 = none). */
  notes: () => number;
  /** The white ring's size round a place being hovered (m). */
  ring: number;
}

export function buildSeats(ctx: Ctx, deps: { sheep: SheepHandle; moments: Moments }, opts: SeatOptions): Seats {
  const { tune, bus } = ctx;
  const { sheep, moments } = deps;
  let seats: (number | null)[] = [];
  const falls: Fall[] = [];
  let shape = '';

  const spots = (): Seat[] => {
    const all = opts.spots();
    const key = all.map((s) => `${s.x.toFixed(3)},${s.z.toFixed(3)},${s.y.toFixed(3)}`).join(';');
    if (key !== shape) {
      shape = key;
      // A place that is gone lets its sheep down; one that moved takes its sheep along.
      const was = seats;
      seats = all.map((_, i) => was[i] ?? null);
      for (let i = all.length; i < was.length; i++) {
        const id = was[i];
        if (id !== null) letOut(id);
      }
      seats.forEach((id, i) => {
        if (id !== null && sheep.sim.get(id)) sheep.sim.pin(id, all[i].x, all[i].z, 0, all[i].feed);
      });
      for (const f of falls) if (f.seat >= all.length) f.seat = 0;
    }
    return all;
  };

  const letOut = (id: number): void => {
    if (!sheep.sim.get(id)) return;
    sheep.sim.unpin(id);
    const a = sheep.animOf(id);
    if (a) putDown(a, sheep.look);
  };

  bus.on('sheep:grab', ({ id }) => {
    const i = seats.indexOf(id);
    if (i >= 0) {
      seats[i] = null;
      const a = sheep.animOf(id);
      if (a) a.lift = 0;
    }
  });

  const free = (i: number): boolean => seats[i] === null && !falls.some((f) => f.seat === i);
  const nearest = (all: Seat[], x: number, z: number, reach: number): number => {
    let best = -1;
    let bestD = reach;
    all.forEach((s, i) => {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d <= bestD && free(i)) {
        best = i;
        bestD = d;
      }
    });
    return best;
  };
  let hoverSeat = -1;
  let cue = 0;
  const noteAt = new Map<number, number>();

  const seat = (id: number, i: number): void => {
    const s = spots()[i];
    sheep.sim.release(id, s.x, s.z);
    sheep.sim.pin(id, s.x, s.z, 0, s.feed);
    seats[i] = id;
    const a = sheep.animOf(id);
    if (a) {
      a.cueOn = false;
      putDown(a, sheep.look);
      a.lift = s.y;
    }
    bus.emit('sheep:drop', { id });
  };

  return {
    spots,
    get sheepIn() {
      return seats;
    },
    over(x, z, seeX, seeZ) {
      const all = spots();
      let best: number | null = null;
      for (const [px, pz] of [
        [x, z],
        [seeX, seeZ],
      ]) {
        const i = nearest(all, px, pz, opts.reach());
        if (i >= 0) {
          const d = Math.hypot(px - all[i].x, pz - all[i].z);
          if (best === null || d < best) best = d;
        }
      }
      return best;
    },
    hover(id, x, z) {
      hoverSeat = id === null ? -1 : nearest(spots(), x, z, Infinity);
    },
    take(id, x, z, lift) {
      const i = nearest(spots(), x, z, Infinity);
      if (i < 0) {
        sheep.sim.release(id, x, z);
        return;
      }
      falls.push({ id, seat: i, t: 0, fromX: x, fromZ: z, fromLift: lift });
    },
    has(id) {
      return falls.some((f) => f.id === id);
    },
    put(id, i) {
      const all = spots();
      if (!(i >= 0 && i < all.length) || !free(i) || !sheep.sim.get(id)) return false;
      sheep.sim.hold(id);
      seat(id, i);
      return true;
    },
    empty() {
      for (let i = 0; i < seats.length; i++) {
        const id = seats[i];
        seats[i] = null;
        if (id !== null) letOut(id);
      }
      for (const f of falls.splice(0)) if (sheep.sim.get(f.id)) sheep.sim.release(f.id, f.fromX, f.fromZ);
    },
    beforeStep(dt) {
      const all = spots();
      // A sheep that went away (into the machine, merged) or was moved off by hand frees its place.
      for (let i = 0; i < seats.length; i++) {
        const id = seats[i];
        if (id !== null && (!sheep.sim.get(id) || !sheep.sim.pinned(id))) seats[i] = null;
      }
      const T = opts.fall();
      for (const f of [...falls]) {
        f.t += dt;
        const u = Math.min(1, f.t / Math.max(T, 1e-3));
        const s = all[f.seat];
        const e = smooth(Math.min(1, u * 1.3));
        sheep.sim.carry(f.id, f.fromX + (s.x - f.fromX) * e, f.fromZ + (s.z - f.fromZ) * e);
        const a = sheep.animOf(f.id);
        if (a) a.lift = s.y + (f.fromLift - s.y) * (1 - u * u);
        if (u >= 1) {
          falls.splice(falls.indexOf(f), 1);
          if (sheep.sim.get(f.id)) seat(f.id, f.seat);
        }
      }
      // (a sheep in a place up off the ground is held at its floor)
      seats.forEach((id, i) => {
        if (id === null || !(all[i].y > 0)) return;
        const a = sheep.animOf(id);
        if (a) a.lift = all[i].y;
      });
    },
    step(dt, now) {
      cue += ((hoverSeat >= 0 ? 1 : 0) - cue) * (1 - Math.exp(-dt * 20));
      const all = spots();
      const at = hoverSeat >= 0 ? all[hoverSeat] : null;
      const every = opts.notes();
      seats.forEach((id, i) => {
        if (id === null || !(every > 0) || !(all[i].feed > 0)) return;
        const s = sheep.sim.get(id);
        if (!s) return;
        const next = noteAt.get(id) ?? now + every * (0.4 + 0.6 * ((id * 0.618) % 1));
        if (now >= next) {
          if (s.state === 'Graze') moments.icon(NOTE, s.x + 0.25, sheep.topOf(id) + 0.35 + all[i].y, s.z + 0.3, tune.get('sheepMotion.iconSize'), 1.1);
          noteAt.set(id, now + every * (0.75 + 0.5 * ((now * 7.31 + id) % 1)));
        } else noteAt.set(id, next);
      });
      return at ? { x: at.x, z: at.z, r: opts.ring, cue } : null;
    },
  };
}

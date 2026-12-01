// Two grown sheep with hearts go to the house together. As soon as there are two that nothing else
// has, they are a pair and both set out (./wants.ts walks them); the first one there waits outside
// for the other (or for one of another pair that is there sooner: then those two go in, and the two
// left are a pair). They go up to the door as soon as both are near, and in when the house is free.
// One pair at a time, the others hang about. A sheep the player has put in the house by itself gets the next one
// with a heart. A pair comes to nothing when the player takes one of them, when one cannot get there
// or is out of the house again without a lamb: both have their hearts still, and the other is free.
// Plain numbers; no three.js and no DOM.
import type { Sheep, SheepSim } from '../sheep/sim';
import type { Life } from './api';
import type { Station, Stations } from '../host/api';

export type PairNum = 'pairNear' | 'pairMost' | 'pairs';

export interface PairDeps {
  sim: () => SheepSim;
  life: Pick<Life, 'stageOf' | 'hasHeart' | 'room'>;
  stations: Pick<Stations, 'inside'>;
  /** The house, while it stands on the meadow. */
  house: () => Station | undefined;
  /** Something has this sheep (the hand, a thing on the meadow, the air). */
  busy: (id: number) => boolean;
  /** It is all but there with something else: let it. Default: no. */
  soon?: (id: number) => boolean;
  num: (key: PairNum) => number;
}

export interface Pair {
  a: number;
  b: number;
  /** Seconds it has been one. */
  t: number;
  /** It goes up to the door, and in. */
  called: boolean;
  /** Which of them have been in the house. */
  was: [boolean, boolean];
}

export interface Pairs {
  step(dt: number): void;
  has(id: number): boolean;
  readonly pairs: readonly Readonly<Pair>[];
  /** Pairs that came to nothing. */
  readonly lost: number;
  /** Places the house has, or is about to have, for it now (its turn). */
  room(id: number): number;
  /** At the door: the other is there too (or in the house already), so in it goes. */
  ready(id: number): boolean;
  reset(): void;
}

/** This near the door (m) the other of a pair is all but there. */
const BY = 3;
/** A pair whose turn it is, but not there after so long (s), may have the other from the next one. */
const LATE = 8;
/** Seconds after something had a sheep before it goes off with another; after it could not get there. */
const AFTER = 1.2;
const AFTER_LOST = 8;
/** A pair's own is sent rather than one of no pair when it is this much nearer (m). */
const RATHER = 4;

export function createPairs(deps: PairDeps): Pairs {
  let list: Pair[] = [];
  let lost = 0;
  let clock = 0;
  let look = 0;
  /** Not before (clock). */
  const rest = new Map<number, number>();

  const of = (id: number): Pair | undefined => list.find((p) => p.a === id || p.b === id);
  const end = (p: Pair, came = false): void => {
    list = list.filter((o) => o !== p);
    if (!came) lost++;
  };
  /** Metres from the house's door (Infinity: it does not go there now). */
  const far = (s: Readonly<Sheep>, h: Station): number => {
    const d = h.door(s.id);
    return d ? Math.hypot(d.x - s.x, d.z - s.z) : Infinity;
  };
  const mate = (id: number): boolean => deps.life.stageOf(id) === 'adult' && deps.life.hasHeart(id);

  return {
    get pairs() {
      return list;
    },
    get lost() {
      return lost;
    },
    has: (id) => of(id) !== undefined,
    room(id) {
      const h = deps.house();
      if (!h || !of(id)?.called) return 0;
      // (a lamb is under way in there: they wait at the door)
      return h.free() > 0 ? h.free() : 2;
    },
    ready(id) {
      const h = deps.house();
      const p = of(id);
      if (!h || !p) return true;
      const other = p.a === id ? p.b : p.a;
      const s = deps.sim().get(other);
      return !s || deps.stations.inside(h).includes(other) || far(s, h) < BY;
    },
    reset() {
      list = [];
      rest.clear();
      lost = 0;
    },
    step(dt) {
      clock += dt;
      const sim = deps.sim();
      const h = deps.house();
      if (!h) {
        list = [];
        return;
      }
      const inside = deps.stations.inside(h);
      for (const s of sim.sheep) if (deps.busy(s.id)) rest.set(s.id, Math.max(rest.get(s.id) ?? 0, clock + AFTER));
      let ahead = 0;
      for (const p of [...list]) {
        p.t += dt;
        const ids = [p.a, p.b];
        const there = ids.map((id) => inside.includes(id));
        if (there[0] && there[1]) {
          end(p, true);
          continue;
        }
        const ok = ids.every((id, i) => {
          const s = sim.get(id);
          if (!s || !mate(id)) return false;
          return there[i] || (!deps.busy(id) && !p.was[i] && far(s, h) < Infinity);
        });
        there.forEach((yes, i) => (p.was[i] ||= yes));
        if (!ok || p.t > deps.num('pairMost') || deps.life.room() <= ahead) {
          if (p.t > deps.num('pairMost')) for (const id of ids) rest.set(id, clock + AFTER_LOST);
          end(p);
          continue;
        }
        ahead++;
      }
      // A look round, twice a second.
      look -= dt;
      if (look <= 0) {
        look = 0.5;
        const free = sim.sheep
          .filter((s) => mate(s.id) && !deps.busy(s.id) && !s.held && s.state !== 'Jump' && (rest.get(s.id) ?? 0) <= clock && far(s, h) < Infinity)
          .sort((s, o) => far(s, h) - far(o, h));
        // One waits in the house by itself: the next one for it.
        const alone = inside.length === 1 && h.free() > 0 && !of(inside[0]) && mate(inside[0]) ? inside[0] : null;
        if (alone !== null) {
          const [to] = [...free].sort((s, o) => far(s, h) + (of(s.id) ? RATHER : 0) - far(o, h) - (of(o.id) ? RATHER : 0));
          if (to) {
            const had = of(to.id);
            if (had) end(had);
            list.unshift({ a: alone, b: to.id, t: 0, called: true, was: [true, false] });
          }
        }
        // One that is kept somewhere on the way to the door: one of the next pairs that is nearer goes in its place.
        const p = list.find((o) => o.called && o.t > LATE && !inside.includes(o.a) && !inside.includes(o.b));
        if (p) {
          const d = (id: number): number => far(sim.get(id)!, h);
          if (d(p.a) > d(p.b)) [p.a, p.b] = [p.b, p.a];
          const [q] = list.filter((o) => o !== p).sort((o, u) => Math.min(d(o.a), d(o.b)) - Math.min(d(u.a), d(u.b)));
          if (q) {
            if (d(q.a) > d(q.b)) [q.a, q.b] = [q.b, q.a];
            if (d(q.a) < d(p.b) - 1) {
              [p.b, q.a] = [q.a, p.b];
              p.t = 0;
            }
          }
        }
        const left = free.filter((s) => !of(s.id) && !deps.soon?.(s.id));
        while (left.length >= 2 && list.length < Math.min(deps.num('pairs'), deps.life.room())) {
          const [a, b] = left.splice(0, 2);
          list.push({ a: a.id, b: b.id, t: 0, called: false, was: [false, false] });
        }
      }
      // The first two that are there go in next (free() is 1: somebody waits inside).
      if (list.length > 0 && h.free() !== 1 && !list.some((p) => p.called)) {
        const near = (id: number): boolean => {
          const s = sim.get(id);
          return !!s && !inside.includes(id) && far(s, h) < deps.num('pairNear');
        };
        let next = list.find((p) => near(p.a) && near(p.b));
        const halves = next ? [] : list.filter((p) => near(p.a) || near(p.b));
        if (!next && halves.length >= 2) {
          const [p, q] = halves;
          if (near(p.b)) [p.a, p.b] = [p.b, p.a];
          if (near(q.b)) [q.a, q.b] = [q.b, q.a];
          [p.b, q.a] = [q.a, p.b];
          p.was = [false, false];
          q.was = [false, false];
          next = p;
        }
        if (next) {
          next.called = true;
          next.t = 0;
        }
      }
    },
  };
}

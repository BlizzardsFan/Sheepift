// Loading a truck, as it is drawn (plain numbers, no three.js; ./trucks.ts draws it, ./depot.ts
// draws what is still in the stores). The rules put things on a truck at its bay all but at once
// (level3.truckLoad a thing); a truck's back has fewer places than it takes (./trucks.ts
// backSpots), each place a share of its load (shownOf). So what goes up the loading belt is one
// thing a place: it sets off from the store once the rules have put that place's share on the
// truck, goes up the belt (ride s), hops off its top into the truck's back (fly s) and is there.
// Till it sets off, what the rules took for it is still drawn in the store (held), so nothing
// goes from a store but with a thing going up its belt, and every thing up the belt lands.
// Things of a kind set off at least `every` s apart. A truck that drives off has the rest set off at
// once (and what was left over when it went early with a share part full is one more thing, if
// there is a place): those still on their way hurry, each in at most one hop's time.
import type { TruckName } from '../api';
import { shownOf } from './trucks';

/** A truck as the loading sees it, each step. */
export interface LoadTruck {
  id: number;
  kind: TruckName;
  /** What the rules have put on it, and the most it takes. */
  load: number;
  cap: number;
  /** The places in its back (./trucks.ts backSpots). */
  spots: number;
  /** At its bay, being loaded. */
  atBay: boolean;
  /** On its way out (or sold and driving out of the picture). */
  leaving: boolean;
  /**
   * False: not drawn at its bay yet (the picture keeps the one before it there till its last
   * thing is in, and this one behind it): what the rules have put on it waits its turn in the
   * store till it is. None: drawn where the rules have it.
   */
  here?: boolean;
}

/** One thing on its way into a truck. */
export interface LoadItem {
  truck: number;
  kind: TruckName;
  /** The place in the truck's back it goes to. */
  spot: number;
  /** How many of the rules' things it is. */
  pieces: number;
  /** Seconds since it set off from the store (below 0: not yet, it waits its turn): from its place in the store to the belt's low end till `off`, up the belt till off + ride, then in the air till off + ride + fly. */
  age: number;
  /** Seconds from its place in the store to the belt's low end (none: 0; set as it sets off, ./trucks.ts, by how far it has to go). */
  off?: number;
  /** Seconds in the air from the belt's top into the truck (none: LoadTimes fly; set as it goes off the top, by how far it has to go). */
  fly?: number;
  /** How fast its age goes (above 1: it hurries in after a truck that has gone). */
  rate: number;
}

export interface LoadTimes {
  ride: number;
  fly: number;
  every: number;
  /**
   * How far apart things of a kind set off while others of it wait their turn in the store (the
   * picture is behind the rules: it takes a truck only once it is drawn at its bay, after the one
   * before has driven off, while the rules load the next one at once): quicker than `every`, so it
   * catches up (none: `every`, always).
   */
  behind?: number;
  /**
   * A truck that drives off: what is still on its way to it sets off at once and hurries in, in at
   * most one hop (true, and none: the truck is drawn where the rules have it); or (false) goes on
   * as it was, one `every` after another, while the picture keeps the truck at its bay till the
   * last is in (`pending`).
   */
  hurry?: boolean;
}

export interface Loading {
  step(trucks: readonly LoadTruck[], dt: number, times: LoadTimes): void;
  /** Every thing on its way: waiting in the store (age below 0), up the belt, in the air. */
  items(): readonly LoadItem[];
  /** The things in its back now. */
  landed(truck: number): number;
  /** Things on their way to it (in the store waiting their turn, up the belt, in the air): while there are any, the picture keeps a truck that drives off at its bay. */
  pending(truck: number): number;
  /** The rules' things put on trucks of this kind that are still drawn in the store (their thing has not set off). */
  held(kind: TruckName): number;
  /** A truck out of the picture. */
  forget(truck: number): void;
  /** Begin again from what is there (the line moved on a long way at once). */
  clear(): void;
}

interface Kept {
  kind: TruckName;
  load: number;
  /** Things made for it, the rules' things in them; of those, the ones set off; and the ones in its back. */
  sent: number;
  pieces: number;
  gone: number;
  landed: number;
  /** Seen at its bay being loaded (else it is drawn as it is: one seen first on its way out). */
  watched: boolean;
}

/** How far apart things of a kind set off while others wait their turn (LoadTimes behind). */
const spacing = (times: LoadTimes): number => Math.min(times.every, times.behind ?? times.every);

export function createLoading(): Loading {
  const kept = new Map<number, Kept>();
  let items: LoadItem[] = [];

  /** The rules' things a truck has on it once its first `places` places are full. */
  const upTo = (places: number, cap: number, spots: number): number => (cap <= spots ? places : Math.ceil((places * cap) / spots - 1e-9));

  return {
    step(trucks, dt, times) {
      // (a truck the picture has not brought to its bay yet: its things wait their turn in the store)
      const away = new Set(trucks.filter((t) => t.here === false).map((t) => t.id));
      for (const tr of trucks) {
        let k = kept.get(tr.id);
        if (!k) {
          k = { kind: tr.kind, load: 0, sent: 0, pieces: 0, gone: 0, landed: 0, watched: false };
          kept.set(tr.id, k);
        }
        k.load = tr.load;
        if (tr.atBay && !tr.leaving) k.watched = true;
        if (!k.watched) {
          // (first seen away from its bay: as it is, nothing on its way)
          k.landed = k.sent = shownOf(tr.load, tr.cap, tr.spots);
          k.pieces = k.gone = tr.load;
          continue;
        }
        // a place's share on it: its thing sets off; going, the rest at once
        let want = tr.leaving ? shownOf(tr.load, tr.cap, tr.spots) : tr.cap <= tr.spots ? Math.min(tr.load, tr.spots) : Math.floor((tr.load * tr.spots) / tr.cap + 1e-9);
        if (tr.leaving && k.pieces + Math.max(0, upTo(want, tr.cap, tr.spots) - k.pieces) < tr.load && want < tr.spots) want += 1;
        while (k.sent < want) {
          const last = tr.leaving && k.sent + 1 >= want;
          const to = last ? tr.load : Math.min(tr.load, upTo(k.sent + 1, tr.cap, tr.spots));
          const pieces = Math.max(0, to - k.pieces);
          // (its turn: `every` after the last of its kind to set off, or to wait)
          // (`behind` apart while others of its kind wait their turn: the picture catches up)
          const gap = items.some((x) => x.kind === tr.kind && x.age < 0) ? spacing(times) : times.every;
          let age = 0;
          for (const x of items) if (x.kind === tr.kind && x.age < gap) age = Math.min(age, x.age - gap);
          if (away.has(tr.id)) age = Math.min(age, -1e-6);
          items.push({ truck: tr.id, kind: tr.kind, spot: k.sent, pieces, age, rate: 1 });
          if (age >= 0) k.gone += pieces;
          k.sent++;
          k.pieces += pieces;
        }
        // going with all its places full and some of its load not in a thing yet: in the last one
        if (tr.leaving && k.pieces < tr.load) {
          const mine = items.filter((x) => x.truck === tr.id);
          const to = mine[mine.length - 1];
          if (to) {
            to.pieces += tr.load - k.pieces;
            if (to.age >= 0) k.gone += tr.load - k.pieces;
          } else k.gone += tr.load - k.pieces;
          k.pieces = tr.load;
        }
        // a truck going: what is on its way to it sets off now and hurries, in at most one hop
        if (tr.leaving && times.hurry !== false) {
          for (const x of items) {
            if (x.truck !== tr.id || x.rate !== 1) continue;
            if (x.age < 0) {
              x.age = 0;
              k.gone += x.pieces;
            }
            x.rate = Math.max(1, ((x.off ?? 0) + times.ride + (x.fly ?? times.fly) - x.age) / Math.max(1e-3, x.fly ?? times.fly));
          }
        }
      }
      const live: LoadItem[] = [];
      // (the latest a thing of each kind set off, or is to: one held back keeps `every` behind it)
      const lowest: Record<TruckName, number> = { wool: Infinity, cans: Infinity };
      for (const x of items) {
        const k = kept.get(x.truck);
        const was = x.age;
        if (was < 0 && away.has(x.truck)) {
          x.age = Math.min(-1e-6, lowest[x.kind] - spacing(times));
          lowest[x.kind] = Math.min(lowest[x.kind], x.age);
          live.push(x);
          continue;
        }
        x.age += dt * x.rate;
        lowest[x.kind] = Math.min(lowest[x.kind], x.age);
        if (k && was < 0 && x.age >= 0) k.gone += x.pieces;
        if (x.age >= (x.off ?? 0) + times.ride + (x.fly ?? times.fly)) {
          if (k) k.landed++;
          continue;
        }
        live.push(x);
      }
      items = live;
    },
    items: () => items,
    landed: (truck) => kept.get(truck)?.landed ?? 0,
    pending: (truck) => items.reduce((n, x) => n + (x.truck === truck ? 1 : 0), 0),
    held(kind) {
      let n = 0;
      for (const k of kept.values()) if (k.kind === kind && k.watched) n += Math.max(0, k.load - k.gone);
      return n;
    },
    forget(truck) {
      kept.delete(truck);
      items = items.filter((x) => x.truck !== truck);
    },
    clear() {
      kept.clear();
      items = [];
    },
  };
}

/** A truck as the picture moves it along its route. */
export interface DrawnTruck {
  id: number;
  kind: TruckName;
  /** Where the rules have it (metres along its route; one sold: where it would be, driving on), and how long it is. */
  s: number;
  long: number;
  /** Where it is drawn (metres along its route), moved by drawTrucks; NaN for a new one (it starts where the rules have it, or far enough behind the one ahead: behind the start of its route, off the map, if it must). */
  at: number;
  /** It drives off with things still on their way to it (Loading.pending): it stands at its bay till they are in. */
  hold: boolean;
  /** How fast it was drawn going the last frame (metres a second; drawTrucks keeps it). */
  v?: number;
}

/**
 * Move the drawn trucks on by `dt`: each goes where the rules have it, but one that drives off with
 * things still on their way to it stands at its bay (`plan.bays`) till they are in, the ones of its
 * kind behind it keep `room` behind it, on the stretch out both kinds share (from `plan.exits`)
 * one of the other kind keeps `room` behind it too, and one left behind so catches up at `speed`
 * times `catchUp` (never back: a truck drawn ahead of where it is to be waits there). From
 * standing (or slower), it gets up to that speed over `start` seconds, its speed going up evenly,
 * not all at once (0: at once): where the rules have it does not change, the one drawn falls a little
 * behind as it sets off and catches up after.
 */
export function drawTrucks(trucks: DrawnTruck[], plan: { bays: Record<TruckName, number>; exits: Record<TruckName, number> }, room: number, speed: number, catchUp: number, dt: number, start = 0): void {
  const most = speed * catchUp;
  // (front first, as they are drawn on the way out; a new one where the rules have it)
  const out = (t: DrawnTruck): number => (Number.isNaN(t.at) ? t.s : t.at) - plan.exits[t.kind];
  const order = [...trucks].sort((a, b) => out(b) - out(a));
  const ahead: Record<TruckName, DrawnTruck | null> = { wool: null, cans: null };
  for (const t of order) {
    let to = t.s;
    if (t.hold) to = Math.min(to, Math.max(Number.isNaN(t.at) ? -Infinity : t.at, plan.bays[t.kind]));
    const own = ahead[t.kind];
    if (own) to = Math.min(to, own.at - (own.long + t.long) / 2 - room);
    // (one of the other kind on the stretch out, ahead of it: as far behind it there)
    const other = ahead[t.kind === 'wool' ? 'cans' : 'wool'];
    if (other && other.at + other.long / 2 > plan.exits[other.kind]) to = Math.min(to, plan.exits[t.kind] + other.at - plan.exits[other.kind] - (other.long + t.long) / 2 - room);
    if (Number.isNaN(t.at)) {
      t.at = to;
      t.v = 0;
    } else if (dt > 0) {
      const fast = start > 0 ? Math.min(most, (t.v ?? 0) + (most / start) * dt) : most;
      const step = to > t.at ? Math.min(to - t.at, fast * dt) : 0;
      t.at += step;
      t.v = step / dt;
    }
    ahead[t.kind] = t;
  }
}

/** What ?variant=l3start=ease|none asks for (how a drawn truck sets off); ease when it says nothing. */
export function startVariant(search: string): 'ease' | 'none' {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3start' && (setting === 'ease' || setting === 'none')) return setting;
    }
  }
  return 'ease';
}

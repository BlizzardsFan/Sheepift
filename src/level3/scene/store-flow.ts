// The things in a store as the picture keeps them (plain numbers, no three.js; ./depot.ts draws
// them, ./trucks.ts takes them out to the loading belt). Each thing is one and the same from the
// moment it comes off the end of the short belt till it sets off up the loading belt: it hops from
// the belt's end in an arc to its own place in the heap (in `hop` s), lands with a little press,
// lies there, and slides (in `slide` s) to a lower place when one before it leaves; a truck takes
// the top one from where it lies. The places are `spot(n)`, the n-th in the order they came in.
//
// The rules keep the store's count all at once; the picture only follows it: there are always as
// many things here as the store is to show (`want`: in it, held for trucks, and still on the belt
// past its end), the ones on their way counted.
export type Vec3 = [number, number, number];

export interface FlowThing {
  /** Who it is: `g<id>` for one of the rules' goods (as it was on the belts), `s<n>` for one found already in the store. */
  tag: string;
  /** Where it is drawn now, and the way it is turned. */
  at: Vec3;
  turn: number;
  /** The move it is in: from, to (and the turn from and to), how far in (s), how long, how high its arc (none: a slide). */
  from: Vec3;
  to: Vec3;
  turnFrom: number;
  rest: number;
  age: number;
  long: number;
  arc: number;
  /** Seconds since it landed in the heap (below 0: still in the air). */
  landed: number;
  /** The rules' good it is, while it may still be on the belt for them. */
  good?: number;
  /** Made this step (it stays at the belt's end till the next). */
  born?: boolean;
}

export interface FlowTimes {
  /** Seconds from the belt's end to its place, and how high the arc goes. */
  hop: number;
  arc: number;
  /** Seconds to slide to a lower place. */
  slide: number;
  /** The fastest a thing goes (m/s): a longer way takes longer than `hop` or `slide`. */
  most: number;
  /** How fast (m/s) one coming off the belt goes on to its place: as fast as the belt (none: in `hop` s, or as `most` lets it). */
  in?: number;
}

/** The frame a step is taken as when a thing comes off the belt mid-step (s): the page's own. */
const FRAME = 1 / 60;
const far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** What comes in: the rules' goods of this kind past the short belt's end (still on the belt for them), and those that went off it into the store since the last step; and where the belt ends. */
export interface FlowComing {
  coming: readonly number[];
  arrived: readonly number[];
  /** The short belt's end, where a thing sets off, and the way it is turned there. */
  end: Vec3;
  /** How far (m) past the belt's end the rules already have a thing coming (it is that far on its way when it is first drawn off the belt). */
  past?: (id: number) => number;
  endTurn: number;
  /** The n-th place in the heap, and the way a thing lies there. */
  spot: (n: number) => Vec3;
  rest: (n: number) => number;
}

export interface FlowInput extends FlowComing {
  /** How many things the store is to show: in it, held for trucks, and `coming`. */
  want: number;
  /** Put every thing straight in its place (the first step, or after the line moved on a long way at once). */
  snap?: boolean;
}

export interface StoreFlow {
  /** What has come off the belt's end: a thing for each that has none yet (before a truck may take one, the same step). */
  come(input: FlowComing, times: FlowTimes): void;
  /** As many as the store is to show, each to its place, moved on `dt`. */
  step(dt: number, input: FlowInput, times: FlowTimes): void;
  /** Take the top thing out (a truck's share sets off up the loading belt): it is no longer the store's. Null if there is none. */
  take(): FlowThing | null;
  things(): readonly FlowThing[];
  /** Things put away at once because the store was to show fewer than there were (not as a truck took them). */
  readonly dropped: number;
  clear(): void;
}

const near = (a: Vec3, b: Vec3): boolean => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-4;

/** Where a thing is `u` of the way through a move from `from` to `to`: along in a straight line, up and down an arc `arc` high in the middle (none: eased in and out, as a slide). */
export function moveAt(from: Vec3, to: Vec3, u: number, arc: number): Vec3 {
  const k = Math.max(0, Math.min(1, u));
  const e = arc > 0 ? k : k * k * (3 - 2 * k);
  return [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e + arc * 4 * k * (1 - k), from[2] + (to[2] - from[2]) * e];
}

/** The turn `u` of the way from `a` to `b`, the short way round. */
export function turnAt(a: number, b: number, u: number): number {
  const k = Math.max(0, Math.min(1, u));
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
}

export function createStoreFlow(): StoreFlow {
  let things: FlowThing[] = [];
  /** The rules' goods a thing was made for, while they may still be seen coming (each is made once). */
  let made = new Set<number>();
  let coming = new Set<number>();
  let found = 0;
  let dropped = 0;
  let came = false;

  const add = (tag: string, input: FlowComing, times: FlowTimes, good?: number, past = 0): void => {
    const n = things.length;
    const to = input.spot(n);
    const long = times.in ? Math.max(0.08, far(input.end, to) / times.in) : Math.max(times.hop, far(input.end, to) / times.most);
    // (going on as fast as the belt: as far on its way as the rules have it past the end, once this step's time is added)
    const age = times.in ? Math.min(long, Math.max(0, past) / times.in) - FRAME : 0;
    things.push({ tag, at: [...input.end], turn: input.endTurn, from: [...input.end], to, turnFrom: input.endTurn, rest: input.rest(n), age, long, arc: times.arc, landed: -1, good, born: !times.in });
  };

  return {
    come(input, times) {
      came = true;
      coming = new Set(input.coming);
      for (const id of [...input.arrived, ...input.coming]) {
        if (made.has(id)) continue;
        made.add(id);
        add(`g${id}`, input, times, id, input.past?.(id) ?? 0);
      }
      for (const id of made) if (!coming.has(id)) made.delete(id);
    },
    step(dt, input, times) {
      // (what came in this step, once)
      if (!came) this.come(input, times);
      came = false;
      // (fewer than the store is to show: more came in than were seen coming, from the belt's end too;
      // more: put the top ones away)
      while (things.length < input.want) add(`s${found++}`, input, times);
      while (things.length > Math.max(0, input.want)) {
        things.pop();
        if (!input.snap) dropped++;
      }
      things.forEach((t, n) => {
        const to = input.spot(n);
        t.rest = input.rest(n);
        if (input.snap) {
          // (straight in its place)
          t.to = to;
          t.at = [...to];
          t.from = [...to];
          t.turn = t.turnFrom = t.rest;
          t.age = t.long = 1;
          t.landed = 1e3;
          return;
        }
        if (near(to, t.to)) return;
        // (its place has changed: on from where it is now; in the air it keeps its time, on the heap it slides)
        const flying = t.landed < 0;
        t.from = [...t.at];
        t.turnFrom = t.turn;
        t.to = to;
        // (one in the air coming off the belt goes on as fast as the belt, to its new place)
        t.long = flying && times.in ? Math.max(0.08, far(t.at, to) / times.in) : Math.max(flying ? Math.max(0.08, t.long - t.age) : times.slide, far(t.at, to) / times.most);
        t.arc = flying ? t.arc * 0.5 : 0;
        t.age = 0;
      });
      for (const t of things) {
        // (one that has just come off the belt is at its end this step)
        if (t.born) {
          t.born = false;
          if (!input.snap) continue;
        }
        t.age += dt;
        const u = t.long > 0 ? Math.min(1, t.age / t.long) : 1;
        t.at = moveAt(t.from, t.to, u, t.arc);
        t.turn = turnAt(t.turnFrom, t.rest, u);
        if (t.landed < 0 && u >= 1) t.landed = 0;
        else if (t.landed >= 0) t.landed += dt;
      }
    },
    take() {
      if (things.length === 0) return null;
      // the top one lying in the heap, not one the rules still have on the belt; else any lying
      // there; else the one nearest landing
      let pick = -1;
      for (let i = things.length - 1; i >= 0 && pick < 0; i--) if (things[i].landed >= 0 && !(things[i].good !== undefined && coming.has(things[i].good!))) pick = i;
      for (let i = things.length - 1; i >= 0 && pick < 0; i--) if (things[i].landed >= 0) pick = i;
      if (pick < 0) {
        let best = -1;
        things.forEach((t, i) => {
          const u = t.long > 0 ? t.age / t.long : 1;
          if (u > best) {
            best = u;
            pick = i;
          }
        });
      }
      return things.splice(pick, 1)[0];
    },
    things: () => things,
    get dropped() {
      return dropped;
    },
    clear() {
      things = [];
      made = new Set();
      coming = new Set();
    },
  };
}

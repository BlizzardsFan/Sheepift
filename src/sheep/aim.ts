// Who brought two sheep together: the hand carrying one over, or the other one walking in under it?
// No DOM and no three in here (tests/sheep-aim.test.ts); src/sheep/grab.ts feeds it every tick
// while a sheep is in the hand, and tells it when a shake happened.
//
// For every other sheep it keeps two running sums since the pick up: how much nearer the hand's
// own moves brought them (`hand`), and how much nearer that sheep's own walking brought them
// (`sheep`). Each tick the change in distance is split in two: the hand's step with the other
// sheep where it was, and the other sheep's step with the hand where it was. For a sheep standing
// still `hand` is exactly how much nearer the hand is now than at the pick up.
//
// What counts as carried is measured from where the hand was farthest from that sheep (the
// lowest `hand`), so going away and coming back counts; but a swing of a shake is not a carry: a
// moment of the hand only counts as a "from" if there was no shake `calm` seconds either side of
// it (the swing out before a shake, and the swing back after the last one).
//
// grab.ts keeps two of these: one for the hand at the height the held sheep hangs at (where it
// hangs follows that spot, so carrying its shadow onto a sheep counts), one at the height of a
// standing sheep's middle (pointing the cursor at a sheep's body counts). Seen from the camera the
// two are a good way apart: a sheep the lifted one hangs over from the pick up is far from the
// cursor, so pointing at it is carrying it there by the second one only.
//
// The ring only comes on once the hand has come to rest (PointerTrail): a hand swinging or sweeping
// across a sheep passes over it for a frame or two. After a shake it waits a little longer still
// (ringAfterShake). Letting go only merges with the sheep the ring is on.

export interface Approach {
  /** Metres nearer the hand's own moves brought them, from where it was farthest (not shaking). */
  hand: number;
  /** Metres nearer the other sheep's own walking brought them over the same time. */
  sheep: number;
}

interface Track {
  x: number;
  z: number;
  /** Running sums since the pick up. */
  hand: number;
  sheep: number;
  /** The lowest `hand` that counts, and `sheep` at that moment. */
  low: number;
  lowSheep: number;
}

export interface ApproachTracker {
  /** A new pick up: the hand's spot now, every sum back to 0. */
  reset(x: number, z: number): void;
  /**
   * One tick of `dt` seconds: where the hand is now and where the others are (each one it has not
   * seen before counts as having stood there since the last tick). `calm` = seconds a moment waits
   * before it counts as where the hand was carried from.
   */
  step(dt: number, x: number, z: number, others: Iterable<{ readonly id: number; readonly x: number; readonly z: number }>, calm: number): void;
  /** A shake: the moments still waiting were part of its swing, they never count, nor do the next `calm` seconds. */
  shook(): void;
  /** For one sheep: carried and walked since the farthest the hand was, or undefined if it has not been seen since the pick up. */
  of(id: number): Approach | undefined;
}

export function createApproachTracker(): ApproachTracker {
  let hx = 0;
  let hz = 0;
  let now = 0;
  let lastShake = -Infinity;
  const seen = new Map<number, Track>();
  /** Moments waiting to count: when, and each sheep's sums then. */
  let waiting: { t: number; sums: Map<number, [number, number]> }[] = [];
  return {
    reset(x, z) {
      hx = x;
      hz = z;
      now = 0;
      lastShake = -Infinity;
      seen.clear();
      waiting = [];
    },
    step(dt, x, z, others, calm) {
      now += dt;
      const sums = new Map<number, [number, number]>();
      for (const o of others) {
        let t = seen.get(o.id);
        if (!t) {
          t = { x: o.x, z: o.z, hand: 0, sheep: 0, low: 0, lowSheep: 0 };
          seen.set(o.id, t);
        }
        const d0 = Math.hypot(hx - t.x, hz - t.z);
        t.hand += d0 - Math.hypot(x - t.x, z - t.z);
        t.sheep += d0 - Math.hypot(hx - o.x, hz - o.z);
        t.x = o.x;
        t.z = o.z;
        sums.set(o.id, [t.hand, t.sheep]);
      }
      hx = x;
      hz = z;
      // Just after a shake: the swing back, never a "from".
      if (now - lastShake >= calm - 1e-9) waiting.push({ t: now, sums });
      while (waiting.length && now - waiting[0].t >= calm - 1e-9) {
        for (const [id, [h, s]] of waiting.shift()!.sums) {
          const t = seen.get(id);
          if (t && h < t.low) {
            t.low = h;
            t.lowSheep = s;
          }
        }
      }
    },
    shook() {
      waiting = [];
      lastShake = now;
    },
    of(id) {
      const t = seen.get(id);
      return t && { hand: t.hand - t.low, sheep: t.sheep - t.lowSheep };
    },
  };
}

/**
 * Is the sheep under the hand one the player carried it onto? The hand has to have
 * brought them at least `carry` metres nearer, and more than the other sheep's walking did.
 */
export function carriedOnto(a: Readonly<Approach> | undefined, carry: number): boolean {
  return a !== undefined && a.hand >= carry && a.hand >= a.sheep;
}

export type LetGo = 'merge' | 'beside' | 'land';

/**
 * What letting go does. `over` = a sheep is under it (within merge reach). It merges only with the
 * sheep the ring is on (`ringOn`: one the player carried it onto and the hand came to rest over,
 * see ringFor, and after a shake that it has waited on, see ringAfterShake): not one that walked in
 * under the hand, nor one it already hung over when it was picked up, nor one the hand was only
 * passing over. Otherwise it comes down beside that sheep. `deliberate` (the test hook) skips that.
 */
export function letGoChoice(o: { over: boolean; deliberate: boolean; ringOn: boolean; mergeOff?: boolean }): LetGo {
  if (!o.over) return 'land';
  // (no two become one here: it lands beside the other, ring or no ring)
  if (o.mergeOff) return 'beside';
  return o.deliberate || o.ringOn ? 'merge' : 'beside';
}

/**
 * Which sheep the hand is aimed at this tick. `want` = the sheep under it that the player carried
 * it onto (or null), `aimed` = the one it was aimed at last tick, `rested` = the pointer has gone no
 * more than grab.mergeStill px over the last grab.mergeSettle s. It goes off at once; it comes on
 * (or moves to another sheep) only with the hand at rest, and once on it stays through small moves.
 * Without a shake the ring is on the sheep aimed at (ringAfterShake).
 */
export function ringFor(want: number | null, aimed: number | null, rested: boolean): number | null {
  return want !== null && (want === aimed || rested) ? want : null;
}

/**
 * Which sheep the ring is on: the one aimed at (ringFor), but after wool came off it in the hand
 * (`shook`) only once it has been aimed at that same sheep `aimedFor` >= `wait` seconds since the
 * last shake (grab.mergeAfterShake). Until then no ring, and letting go puts it down beside that one,
 * where the landing spot shows: the ring is on exactly when letting go would merge.
 */
export function ringAfterShake(aimed: number | null, aimedFor: number, shook: boolean, wait: number): number | null {
  return aimed !== null && (!shook || aimedFor >= wait - 1e-9) ? aimed : null;
}

/** The pointer's path, fed every tick: how far it went lately (CSS px). */
export interface PointerTrail {
  /** A new press: no path yet. */
  reset(): void;
  /** One tick of `dt` seconds with the pointer at (x, y) client px (NaN: no pointer, it did not move). */
  step(dt: number, x: number, y: number): void;
  /** CSS px the pointer went over the last `span` seconds (the ticks that ended within it). */
  travel(span: number): number;
}

export function createPointerTrail(): PointerTrail {
  let now = 0;
  let px = NaN;
  let py = NaN;
  /** Each tick's end and the px moved in it, the last second or so. */
  let ticks: { t: number; d: number }[] = [];
  return {
    reset() {
      now = 0;
      px = py = NaN;
      ticks = [];
    },
    step(dt, x, y) {
      now += dt;
      const d = Number.isFinite(px) && Number.isFinite(x) ? Math.hypot(x - px, y - py) : 0;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        px = x;
        py = y;
      }
      ticks.push({ t: now, d });
      while (ticks.length && now - ticks[0].t > 1.5) ticks.shift();
    },
    travel(span) {
      let sum = 0;
      for (let i = ticks.length - 1; i >= 0 && now - ticks[i].t < span - 1e-9; i--) sum += ticks[i].d;
      return sum;
    },
  };
}

/**
 * Was the press that picked a sheep up only a click? Let go within `tapPress` seconds of the press
 * (`held`), the pointer never `tapMove` px or more from where it pressed (`wander`, the farthest it
 * went). A press the hand did not make (the test hooks: `wander` NaN) is never one.
 */
export function wasClick(held: number, wander: number, tapPress: number, tapMove: number): boolean {
  return Number.isFinite(wander) && held <= tapPress && wander < tapMove;
}

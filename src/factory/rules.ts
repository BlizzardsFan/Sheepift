// The cannery's rules and timing as plain numbers: how many cans a sheep makes, where the pen's
// fence stands on the sheep's map, where the rack's slots are, and how the machine's body moves
// at each moment of a gulp. No three.js and no DOM (tests/factory-rules.test.ts).
import type { Terrain } from '../world/layout';

/** How many cans a sheep makes: perMass for each sheep in it, perLayer for each whole layer of wool; at least one. */
export function cansFor(mass: number, layers: number, perMass: number, perLayer: number): number {
  const n = Math.round(Math.max(0, mass) * Math.max(0, perMass) + Math.max(0, Math.floor(layers + 1e-9)) * Math.max(0, perLayer));
  return Math.max(1, n);
}

/** A ring fence on the map: middle, radius and thickness (metres). */
export interface Pen {
  x: number;
  z: number;
  r: number;
  wall: number;
}

/**
 * The terrain with a ring fence in it: the fence is a wall `wall` metres thick, so a sheep inside
 * turns back at it and one outside walks round it (the field's distance reads as outside the map
 * near the fence, from either side).
 */
export function withPen(terrain: Terrain, pen: Pen): Terrain {
  return {
    riverDist: (x, z) => terrain.riverDist(x, z),
    roadDist: (x, z) => terrain.roadDist(x, z),
    fieldSdf: (x, z) => Math.max(terrain.fieldSdf(x, z), penWall(pen, x, z)),
  };
}

/** Distance field of the fence alone: > 0 within half its thickness of the ring, < 0 away from it. */
export function penWall(pen: Pen, x: number, z: number): number {
  return pen.wall / 2 - Math.abs(Math.hypot(x - pen.x, z - pen.z) - pen.r);
}

/** Is (x, z) inside the fence? */
export function inPen(pen: Pen, x: number, z: number): boolean {
  return Math.hypot(x - pen.x, z - pen.z) < pen.r;
}

/** The slots of a rack with its middle at (x, z): `n` spots `gap` apart along x. */
export function slotSpots(x: number, z: number, n: number, gap: number): [number, number][] {
  const count = Math.max(1, Math.round(n));
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) out.push([x + (i - (count - 1) / 2) * gap, z]);
  return out;
}

/** The nearest slot within `reach` of (x, z) that `free` allows, or -1. */
export function slotNear(spots: readonly (readonly [number, number])[], x: number, z: number, reach: number, free: (i: number) => boolean): number {
  let best = -1;
  let bestD = reach;
  spots.forEach(([sx, sz], i) => {
    const d = Math.hypot(x - sx, z - sz);
    if (d <= bestD && free(i)) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** Ease in: slow at first, fast at the end (power `k`). */
export function easeIn(u: number, k: number): number {
  const t = Math.min(1, Math.max(0, u));
  return t ** Math.max(1, k);
}

/** Smooth 0 .. 1. */
export function smooth(u: number): number {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
}

/** Ease out with an overshoot (back.out, `s` the overshoot). */
export function backOut(u: number, s = 1.70158): number {
  const t = Math.min(1, Math.max(0, u)) - 1;
  return 1 + (s + 1) * t * t * t + s * t * t;
}

/**
 * A spring back from 1 to 0 over `time` seconds: an elastic wobble that dies away (our bounce:
 * the same family as the sheep's pop), 1 at t = 0 and exactly 0 from `time` on.
 */
export function springBack(t: number, time: number): number {
  if (!(t >= 0)) return 1;
  if (!(t < time) || !(time > 0)) return 0;
  const d = 1 - t / time;
  return Math.cos((t / time) * Math.PI * 2.5) * d * d;
}

/** The numbers of a gulp (tune factory.gulp*): how high it swells, how fast, the hold, the spring back. */
export interface GulpTiming {
  up: number;
  rise: number;
  hold: number;
  back: number;
}

/**
 * The body's swell `t` seconds after a gulp started, as a share of its height (0 at rest): up
 * over `rise` (ease out), still for `hold` (the hit-stop), then springing back over `back`.
 */
export function gulpAt(t: number, g: GulpTiming): number {
  if (!(t >= 0)) return 0;
  if (t < g.rise) return g.up * (1 - (1 - t / g.rise) ** 2);
  if (t < g.rise + g.hold) return g.up;
  return g.up * springBack(t - g.rise - g.hold, g.back);
}

/** How long a gulp lasts in all. */
export function gulpLength(g: GulpTiming): number {
  return g.rise + g.hold + g.back;
}

/**
 * The chewing `t` seconds after it began: `n` rocks over `time` seconds, each one a turn of
 * `turn` radians (alternating sides) and a hop of `hop` metres, dying away towards the end.
 */
export function chewAt(t: number, n: number, time: number, turn: number, hop: number): { turn: number; hop: number } {
  if (!(t >= 0) || !(t < time) || !(n >= 1) || !(time > 0)) return { turn: 0, hop: 0 };
  const per = time / n;
  const k = Math.floor(t / per);
  const u = (t - k * per) / per;
  const fade = 1 - 0.35 * (k / Math.max(1, n - 1));
  const s = Math.sin(Math.PI * u);
  return { turn: turn * s * fade * (k % 2 === 0 ? 1 : -1), hop: hop * s * fade };
}

/**
 * The crouch before a can pops and the spring up after it: share of the height (below 0
 * crouched). `t` from the start of the crouch; the pop comes at `crouchTime`.
 */
export function popBodyAt(t: number, crouchDown: number, crouchTime: number, popUp: number, popBack: number): number {
  if (!(t >= 0)) return 0;
  if (t < crouchTime) return -crouchDown * smooth(t / Math.max(crouchTime, 1e-6));
  const after = t - crouchTime;
  if (after >= popBack) return 0;
  // From the crouch, up past rest to popUp at once, then springing back to rest.
  const k = Math.min(1, after / 0.045);
  return -crouchDown * (1 - k) + popUp * k * springBack(after, popBack);
}

/** Every beat of one sheep through the machine, seconds from letting go (for the timeline and the tests). */
export interface Beats {
  /** The sheep is gone through the rim; the lid shuts; the gulp starts. */
  gulp: number;
  /** Chewing starts and ends. */
  chew: number;
  chewEnd: number;
  /** The crouch before the first can, and when each can pops out. */
  crouch: number;
  pops: number[];
}

export interface BeatTiming {
  suck: number;
  gulp: GulpTiming;
  chewTime: number;
  crouchTime: number;
  popGap: number;
}

/** The beats for a sheep let go at 0 that makes `cans` cans (the machine idle until then). */
export function beatsFor(cans: number, t: BeatTiming): Beats {
  const gulp = t.suck;
  // Chewing starts once the swell has come down from its hold (the hit-stop is a hold).
  const chew = gulp + t.gulp.rise + t.gulp.hold + 0.35 * t.gulp.back;
  const chewEnd = chew + t.chewTime;
  const crouch = chewEnd;
  const pops: number[] = [];
  for (let i = 0; i < Math.max(1, cans); i++) pops.push(crouch + t.crouchTime + i * t.popGap);
  return { gulp, chew, chewEnd, crouch, pops };
}

/** A rectangle on the map: middle, half size across (x) and front to back (z) before its turn (radians, as three's rotation.y). */
export interface Box {
  x: number;
  z: number;
  hx: number;
  hz: number;
  turn: number;
}

/** Signed distance from the box's outline, metres: < 0 inside, > 0 outside. */
export function boxDist(b: Box, x: number, z: number): number {
  const c = Math.cos(b.turn);
  const s = Math.sin(b.turn);
  const dx = x - b.x;
  const dz = z - b.z;
  // into the box's own frame (the inverse of three's rotation.y)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.abs(lx) - b.hx;
  const qz = Math.abs(lz) - b.hz;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

/** Is (x, z) inside the box? */
export function inBox(b: Box, x: number, z: number): boolean {
  return boxDist(b, x, z) < 0;
}

/**
 * The terrain with things in it: each of `solids` is in the way (a sheep walks round it), and
 * each of `pens` is a fence `wall` metres thick round its outline (inside stays in, outside out).
 */
export function withBoxes(terrain: Terrain, solids: readonly Box[], pens: readonly (Box & { wall: number })[]): Terrain {
  if (solids.length === 0 && pens.length === 0) return terrain;
  return {
    riverDist: (x, z) => terrain.riverDist(x, z),
    roadDist: (x, z) => terrain.roadDist(x, z),
    fieldSdf: (x, z) => {
      let d = terrain.fieldSdf(x, z);
      for (const b of solids) d = Math.max(d, -boxDist(b, x, z));
      for (const p of pens) d = Math.max(d, p.wall / 2 - Math.abs(boxDist(p, x, z)));
      return d;
    },
  };
}

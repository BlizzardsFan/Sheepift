// How the goods get into a store and out of it to a truck without going over its wall: a gap in
// the wall that faces where the goods part (the short belt runs through it, level), a gap in the
// wall beside the truck's bay, and one straight belt from the store's floor up through that gap
// to over the truck's side. Plain numbers (no three.js): where the gaps are, where the belt's two
// ends and its post are, and which places in the heap the belt's foot takes.
import type { Pose, Pt, StorePlace } from '../layout';

/**
 * How high a store's floor is: just under the goods belts' top (level3scene.goodsTop, 0.9), so a
 * thing comes off the short belt into the store level, and goes from there up the loading belt,
 * never down into the store first and up again.
 */
export const STORE_FLOOR = 0.86;

/** A gap in a store's wall: its middle on the wall's middle line, and half its width along the wall. */
export interface WallGap {
  x: number;
  z: number;
  half: number;
}

/**
 * A store's two gaps: `in` in the wall that faces `part` (where the goods part: before or behind
 * the store), where the short belt comes in, `inWide` across; `out` in the wall on the road's side
 * (+x), at `beltZ` (the loading belt's z), `outWide` across. The wall is `thick`.
 */
export function storeGaps(store: StorePlace, part: Pt, beltZ: number, thick: number, inWide: number, outWide: number): { in: WallGap; out: WallGap } {
  const facing = Math.sign(part.z - store.z) || 1;
  return {
    in: { x: part.x, z: store.z + facing * (store.d / 2 - thick / 2), half: inWide / 2 },
    out: { x: store.x + store.w / 2 - thick / 2, z: beltZ, half: outWide / 2 },
  };
}

export interface FloorBelt {
  /** Its low end on the store's floor and its high end beside the truck: x, the height of its top there, z. */
  from: [number, number, number];
  to: [number, number, number];
  /** How steep it is (radians) and how long along its slope. */
  slope: number;
  long: number;
  /** The post that holds it up between the store's wall and the truck: x, z, and its height (to the belt's underside). */
  post: [number, number, number];
}

/**
 * The belt from a store's floor to over a truck's side at its bay: its low end on the store's
 * middle line (its top `belt` over the floor, which is `floor` high), its high end `gap` short of
 * the widest truck and `above` over the highest truck's sides; it lies `back` metres behind the
 * truck's middle (over its open back), as the loading belt always has.
 */
export function floorBeltOf(store: StorePlace, bay: Pose, trucks: readonly { wide: number; top: number }[], o: { floor: number; belt: number; above: number; gap: number; back: number }): FloorBelt {
  const z = bay.z - Math.cos(bay.turn) * o.back;
  const x0 = store.x;
  const y0 = o.floor + o.belt;
  const x1 = bay.x - Math.max(...trucks.map((t) => t.wide)) / 2 - o.gap;
  const y1 = Math.max(...trucks.map((t) => t.top)) + o.above;
  const slope = Math.atan2(y1 - y0, Math.max(0.1, x1 - x0));
  // the post: half way between the wall's outer face and the belt's high end
  const wall = store.x + store.w / 2;
  const px = (wall + x1) / 2;
  const topAt = y0 + (px - x0) * Math.tan(slope);
  return { from: [x0, y0, z], to: [x1, y1, z], slope, long: Math.hypot(x1 - x0, y1 - y0), post: [px, z, topAt - o.belt / Math.cos(slope)] };
}

/**
 * Whether a place in the heap is the belt's (nothing is heaped there): the heap's places are
 * `across` by `deep` in a box `d` long (its middle at 0, as ./depot.ts lays them); the belt's foot
 * lies from the box's middle line to its +x side at z = `beltZ` (in the box's own frame), so it
 * takes the places on that side of the middle whose middle is within `reach` m of it along the
 * box (half the belt and half a thing: with rows closer than that it takes two), and always the
 * one in the row it lies in. `col` and `row` count from the box's -x, -z corner.
 */
export function beltTakes(col: number, row: number, across: number, deep: number, d: number, beltZ: number, reach = 0): boolean {
  if ((col + 0.5) / across <= 0.5) return false;
  const z = ((row + 0.5) / deep - 0.5) * d;
  return row === nearestRow(deep, d, beltZ) || Math.abs(z - beltZ) < reach;
}

/** The row of the heap the belt's foot lies in. */
export function nearestRow(deep: number, d: number, beltZ: number): number {
  return Math.max(0, Math.min(deep - 1, Math.floor((beltZ / d + 0.5) * deep)));
}

/** How many places a layer of the heap has left with the belt's foot in it. */
export function placesLeft(across: number, deep: number, d: number, beltZ: number, reach = 0): number {
  let n = 0;
  for (let row = 0; row < deep; row++) for (let col = 0; col < across; col++) if (!beltTakes(col, row, across, deep, d, beltZ, reach)) n++;
  return n;
}

/** The short belt into a store: its x, the z it runs from and to, and which way that is (+1: towards the camera). */
export interface EntryBelt {
  x: number;
  from: number;
  to: number;
  way: number;
}

/**
 * The short level belt from the block where the goods part (at `part`, `half` m from its middle to
 * its edge) into a store: straight along z through the gap in the wall that faces `part`, ending
 * `inside` metres past that wall's inner face (the wall is `thick`).
 */
export function entryBeltOf(store: StorePlace, part: Pt, half: number, thick: number, inside: number): EntryBelt {
  const way = Math.sign(store.z - part.z) || 1;
  return { x: part.x, from: part.z + way * half, to: store.z - way * (store.d / 2 - thick - inside), way };
}

/** Where a thing is a share `u` (0 .. 1) of its way through the air from one spot to another ([x, y, z]), `hop` m over the straight line at its highest. */
export function flightAt(from: readonly [number, number, number], to: readonly [number, number, number], u: number, hop: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, u));
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + hop * 4 * k * (1 - k), from[2] + (to[2] - from[2]) * k];
}

// Where the third level's lines stand, as plain numbers (no three.js). The shape of it is here
// (`Level3Layout`, and the helpers that walk a route); the numbers are all in `LAYOUT` below, in
// one block that can be replaced as a whole when the factory is laid out for real.
//
// Up to four straight lines side by side, each going from left to right: a claw at its start sets
// lambs in the trays, then the needle, the spray, the rollers and the canning machine, each over one
// tray.
// In front of each line a goods belt takes the wool and the cans to the right, onto one gather belt;
// at the gather belt's end each kind goes off on its own short belt to its store. The cloning machine
// drops its lambs in a long trough on the left; every line's claw takes them from there. The trucks
// of each kind come along their own one-way route, queue, are loaded at the bay by their store, and
// drive on out through the gate both share.
//
// Map metres: x to the right, z towards the camera (the back row has the smaller z). A turn is
// a rotation about the up axis, radians, as three.js `rotation.y`: 0 faces +z (the camera), and a
// thing on a route is turned to face the way the route goes (`turnOf`).

/** A spot on the map, metres. */
export interface Pt {
  x: number;
  z: number;
}

/** A spot and the way something there faces. */
export interface Pose extends Pt {
  turn: number;
}

/** A store on the floor: its middle, its turn, its size across (w) and front to back (d). */
export interface StorePlace extends Pose {
  w: number;
  d: number;
}


/** The machines on a line, in the order a sheep meets them. */
export const BELT_MACHINES = ['needle', 'spray', 'rollers', 'canner'] as const;
export type BeltMachine = (typeof BELT_MACHINES)[number];

/** One line. */
export interface LineLayout {
  /**
   * Its belt, from the tray the claw sets lambs in (the start, tray 0) to the last tray. The trays
   * are the rules' `level3.pitch` metres apart: there are (length / pitch) + 1 tray places.
   */
  belt: Pt[];
  /** Where each machine stands, metres along the belt (a whole number of trays from the start). */
  machines: Record<BeltMachine, number>;
  /**
   * How far on along the belt from a machine's tray what it makes comes out (metres; none: right at
   * it). The canning machine covers its own tray and the next, its spout between the two.
   */
  outlets?: Partial<Record<BeltMachine, number>>;
  /**
   * How far on along the belt from its tray a machine itself stands (metres; none: right at it):
   * the canning machine between its two trays, over its spout.
   */
  stands?: Partial<Record<BeltMachine, number>>;
  /** The claw at the line's start: where it stands (between the trough and tray 0). */
  claw: Pose;
  /**
   * The goods belt in front of the line, from left to right, ending on the gather belt. The rollers'
   * wool and the canning machine's cans drop on it at the spot nearest the machine.
   */
  goods: Pt[];
}

export interface Level3Layout {
  /** The lines, in the order they are bought: the first is there from the start. */
  lines: LineLayout[];
  /**
   * The gather belt every goods belt ends on, in one or more pieces that all end at the same spot
   * (each goods belt joins the piece nearest its end, at the spot nearest it). At that spot the wool
   * and the cans part, each on its own belt to its store (`toStore`, both starting there).
   */
  gather: Pt[][];
  toStore: { wool: Pt[]; cans: Pt[] };
  /** The cloning machine (it drops its lambs in the trough). */
  clone: Pose;
  /** The trough the lambs wait in: a long slot from one end to the other, `wide` metres across. */
  trough: { from: Pt; to: Pt; wide: number };
  woolStore: StorePlace;
  canStore: StorePlace;
  /**
   * Each kind's trucks have a route of their own, one way: from off the map, in at their gate, past
   * the spots where they queue, to their bay by their store, on round and out (off the map; that is
   * where a truck sells what it has). The two routes end on the same stretch (out through one gate):
   * from `exits[kind]` metres along each, they go the same way, point for point.
   */
  routes: { wool: Pt[]; cans: Pt[] };
  /** How far along its route each kind's bay is (where it stands to be loaded), metres. */
  bays: { wool: number; cans: number };
  /** How far along each route the stretch both share begins, metres. */
  exits: { wool: number; cans: number };
}

// ----- the numbers, from the floor plan drawn to scale: a floor of 73 x 52 m (x -36.5 .. 36.5,
// z -26 .. 26; the row of buildings along the back to about z = -18, the shop's cards over the
// front from about z = 19). Four lines 9.2 m apart; the order they come in: the one the camera
// aims at (z = -4), the one before it, the back one, the front one. Each has 12 trays 4.2 m apart
// (level3.pitch), the first at x = -26.5, the machines on trays 2, 5, 8 and 10. A line's goods belt
// lies 3.05 m before its middle, from just before the rollers to x = 23.2; there the gather belt
// runs along the lines' ends, in two halves that both end at z = 3.65, between the two lines that
// come first. From that spot the goods go a little to the right to where they part: the wool to the
// store behind it, the cans to the one before it (two long narrow stores, end to end). The trough is
// down the left wall, the cloning machine at its far end, in the corner of the row of buildings. The
// wool trucks come in at the back gate, the can trucks at the front one, each down or up its own U
// past its store, and both out through the middle gate, the last 3 m or so together. First values;
// everything below may be replaced in one piece.
const LINE_Z = [-4, 5.2, -13.2, 14.4];
const BELT_X = -26.5;
const PITCH = 4.2;
/**
 * How far right of their tray the rollers stand (clear of the far end of the next line's rollers,
 * which stands over this goods belt in the picture), and how far right of the rollers themselves
 * their block of wool lands on the goods belt: pushed out of the press on their right and down its
 * slide. There it is right of the next line's cabinet, so it shows with that line in too. (Further
 * out than about 2 m, the stretch of goods belt left after the drop holds too few blocks: with a
 * store full the line stops and goes with every truck, tests/level3-store-hold.test.ts.)
 */
const ROLLER_STAND = 0.5;
const ROLLER_OUT = 2;
/** Where the goods come together and turn right, and how far before its line a goods belt lies. */
const MEET = { x: 23.2, z: 3.65 };
const GOODS_AHEAD = 3.05;
/** Where the wool and the cans part (the stores' middle line), and the road's middle line. */
const PART_X = 26.8;
const ROAD_X = 31.6;
/**
 * The stores, each 7.6 m long, end to end along PART_X either side of where the goods part (the
 * gate there is 2 SORT_R across). Each stands CAN_CLEAR metres of floor off it, the can store before
 * it (so that its rim, some 2.5 m high, does not hide the gate from the camera) and the wool store
 * behind it (the same, mirrored: room for its short belt to show, and for the gap in its wall
 * towards the road, which must be clear of its corners, at the loading belt). Each kind's short
 * belt runs flat at the belts' height from the gate's edge through a gap in its store's near wall
 * to CAN_UP past the wall (the cans then go 1.2 m on, dropping into the store). Where each kind's
 * road turns out towards the middle gate (a 2.5 m slant, so a truck at its bay stands straight).
 * The bays are BAY_AWAY from where the goods part, either side (not tied to the stores: moving a
 * store moves no bay): a lorry standing there is clear of the other kind's trucks turning out past
 * its nose.
 */
const SORT_R = 1.5;
const STORE_D = 7.6;
/**
 * The stores' width, their left wall where it was at 4.6 m (clear of the goods coming down the
 * middle): narrower on the road's side, so the biggest truck turning in to its bay or out past
 * the store keeps clear of its wall (with the road at ROAD_X).
 */
const STORE_W = 4.25;
const STORE_X = PART_X - (4.6 - STORE_W) / 2;
const CAN_CLEAR = 2.8;
const WOOL_Z = MEET.z - SORT_R - CAN_CLEAR - STORE_D / 2;
const CAN_Z = MEET.z + SORT_R + CAN_CLEAR + STORE_D / 2;
const CAN_UP = 0.8;
const SLANT = 2.5;
const BAY_AWAY = 6.8;
const along = (tray: number): number => Math.round(tray * PITCH * 100) / 100;

function lineAt(z: number): LineLayout {
  return {
    belt: [
      { x: BELT_X, z },
      { x: BELT_X + along(11), z },
    ],
    machines: { needle: along(2), spray: along(5), rollers: along(8), canner: along(10) },
    outlets: { canner: PITCH / 2, rollers: ROLLER_STAND + ROLLER_OUT },
    stands: { canner: PITCH / 2, rollers: ROLLER_STAND },
    claw: { x: BELT_X - 3.7, z, turn: Math.PI / 2 },
    goods: [
      { x: BELT_X + along(8) - 1.5, z: z + GOODS_AHEAD },
      { x: MEET.x, z: z + GOODS_AHEAD },
    ],
  };
}

const ROUTE_FROM = 52;
/**
 * The wool trucks start further out: their road runs along the back, which the camera sees from
 * further away, so at 52 m a new truck's nose was already in the picture (1188 x 716 and 1440 x 900;
 * 6 m more is enough for that). The two kinds' trucks come by turns to stores that can both be full,
 * and how long a thing waits then swings with when the wool trucks come: 16 m is where that stays
 * as it was meant to (tests/level3-economy.test.ts and the long runs).
 */
const WOOL_FROM = ROUTE_FROM + 16;

export const LAYOUT: Level3Layout = {
  lines: LINE_Z.map(lineAt),
  gather: [
    [
      { x: MEET.x, z: Math.min(...LINE_Z) + GOODS_AHEAD },
      { x: MEET.x, z: MEET.z },
    ],
    [
      { x: MEET.x, z: Math.max(...LINE_Z) + GOODS_AHEAD },
      { x: MEET.x, z: MEET.z },
    ],
  ],
  toStore: {
    wool: [
      { x: MEET.x, z: MEET.z },
      { x: PART_X, z: MEET.z },
      { x: PART_X, z: WOOL_Z + STORE_D / 2 - CAN_UP },
    ],
    cans: [
      { x: MEET.x, z: MEET.z },
      { x: PART_X, z: MEET.z },
      { x: PART_X, z: MEET.z + SORT_R },
      { x: PART_X, z: CAN_Z - STORE_D / 2 + CAN_UP },
      { x: PART_X, z: CAN_Z - STORE_D / 2 + CAN_UP + 1.2 },
    ],
  },
  clone: { x: -31.8, z: -18.2, turn: 0 },
  trough: { from: { x: -33.1, z: -15.8 }, to: { x: -33.1, z: 18.1 }, wide: 2.6 },
  woolStore: { x: STORE_X, z: WOOL_Z, turn: 0, w: STORE_W, d: STORE_D },
  canStore: { x: STORE_X, z: CAN_Z, turn: 0, w: STORE_W, d: STORE_D },
  routes: {
    wool: [
      { x: WOOL_FROM, z: -15 },
      { x: ROAD_X, z: -15 },
      { x: ROAD_X, z: MEET.z - SLANT },
      { x: ROAD_X + SLANT, z: MEET.z },
      { x: ROUTE_FROM, z: MEET.z },
    ],
    cans: [
      { x: ROUTE_FROM, z: 17.4 },
      { x: ROAD_X, z: 17.4 },
      { x: ROAD_X, z: MEET.z + SLANT },
      { x: ROAD_X + SLANT, z: MEET.z },
      { x: ROUTE_FROM, z: MEET.z },
    ],
  },
  // (metres along each route: in from the map's edge, along to the road by the wall, down or up it)
  bays: { wool: WOOL_FROM - ROAD_X + (15 + MEET.z - BAY_AWAY), cans: ROUTE_FROM - ROAD_X + (17.4 - MEET.z - BAY_AWAY) },
  exits: { wool: WOOL_FROM - ROAD_X + (15 + MEET.z - SLANT) + Math.hypot(SLANT, SLANT), cans: ROUTE_FROM - ROAD_X + (17.4 - MEET.z - SLANT) + Math.hypot(SLANT, SLANT) },
};

// ----- walking a route

/** How long a route is, metres. */
export function routeLength(route: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < route.length; i++) n += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
  return n;
}

/** The turn that faces from a to b (as three.js rotation.y: 0 faces +z). */
export function turnOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** Where on the map a spot `s` metres along a route is, and the way the route goes there (held at its ends). */
export function routeAt(route: readonly Pt[], s: number): Pose {
  if (route.length === 0) return { x: 0, z: 0, turn: 0 };
  if (route.length === 1) return { ...route[0], turn: 0 };
  let left = Math.max(0, s);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len || i === route.length - 1) {
      const k = len > 0 ? Math.min(1, left / len) : 0;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, turn: turnOf(b.x - a.x, b.z - a.z) };
    }
    left -= len;
  }
  return { ...route[route.length - 1], turn: 0 };
}

/** How far along a route (metres) the spot on it nearest to `p` is. */
export function nearestOn(route: readonly Pt[], p: Pt): number {
  let best = 0;
  let bestD = Infinity;
  let s0 = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const k = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
    const d = Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = s0 + k * Math.sqrt(len2);
    }
    s0 += Math.sqrt(len2);
  }
  return best;
}

/** Where a machine stands on a line, and the way the belt goes through it. */
export function machineAt(line: LineLayout, machine: BeltMachine): Pose {
  return routeAt(line.belt, line.machines[machine]);
}

/** Where a machine itself stands on a line (its model's origin), and the way the belt goes there. */
export function standAt(line: LineLayout, machine: BeltMachine): Pose {
  return routeAt(line.belt, line.machines[machine] + (line.stands?.[machine] ?? 0));
}

/** How far along the goods belt the things out of a machine drop (below its outlet). */
export function dropOn(line: LineLayout, machine: BeltMachine): number {
  return nearestOn(line.goods, routeAt(line.belt, line.machines[machine] + (line.outlets?.[machine] ?? 0)));
}

/** Where a goods belt joins the gather belt: the piece nearest its end, and how far along that. */
export function joinOn(layout: Level3Layout, line: LineLayout): { seg: number; s: number } {
  const end = line.goods[line.goods.length - 1];
  let best = { seg: 0, s: 0 };
  let bestD = Infinity;
  layout.gather.forEach((piece, seg) => {
    const s = nearestOn(piece, end);
    const at = routeAt(piece, s);
    const d = Math.hypot(at.x - end.x, at.z - end.z);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = { seg, s };
    }
  });
  return best;
}

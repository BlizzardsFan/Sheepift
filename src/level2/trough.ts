// The troughs in the pen (no three.js; ./trough-view.ts draws them). There is nothing to eat on the
// floor of this level (the sheep's sim is set bare): a sheep grows wool only at a trough, and
// only one sheep eats at a place.
//   - The troughs stand where the rows given say (deps.rows: ./plans.ts), two rows to a
//     trough, back to back along its middle line, each with its places along its own side.
//   - Behind the places of a row, `behind` metres back, its sheep wait in one line along it, up
//     to `deep` of them `gap` metres apart, the first at the row's outer end (so a trough's two
//     lines start at its two ends). A hungry sheep in the pen goes to an open place, or else to the end of the shortest
//     line (the nearest of those as short), or, with no room in any line, waits behind where a
//     line stands, one line's space further out, facing the troughs (waitSpots: so many to a row,
//     whether its trough is there yet or not, and more rows behind those
//     where there is open floor; deps.mayWait says where one may stand), at the free spot nearest
//     to it and to a trough; with all of those taken, in a patch (deps.spare). First come, first
//     served: when a place is open the first in
//     its row's line goes to it and the others move up one; a row with nobody in its line takes
//     the one that has waited longest. With more than one place open, a sheep is given the one
//     nearest to it.
//   - A grown sheep is hungry `mealEvery` seconds after its last meal, in full wool or not (one
//     grown up just now is hungry at once, unless it grew up in full wool: then it is fed now, and
//     goes to be shorn first; those the level starts with first `mealFirst` seconds
//     in, each a while later as well, up to `mealSpread`; one just shorn at once: hungryNow,
//     from a wool cart, and from the hand for one shaken). Hungry, it comes to eat.
//   - The sheep are big and the places close: a sheep walks to the spot straight behind its place
//     (hopOut), turns there till it faces its place and hops straight in (a station's hop,
//     ../host/index.ts), and eats one meal there, the troughs' own all the while (it stands as
//     ./eat-pose.ts says: its head over the feed, never down through the trough's wall as one that
//     grazes on the meadow would put it): `mealTime` seconds, in which
//     its wool grows by `mealPuffs` layers, up to full. Then it hops straight back out to the spot
//     behind its place, once nobody walks by there (facing the trough still: it does not turn
//     round there), and is free till it is hungry. One in full
//     wool is free as well: it strolls till a wool cart takes it (./vacuum.ts), and does not come
//     to eat again while it is in full wool, however long: there is nothing in a meal for it.
//   - Only a grown sheep comes (deps.may): the lambs and teens grow up at the milk bars.
//   - A row holds `feed` meals, shared out evenly among its places: each place has its own feed,
//     the bit of the trough in front of it. A sheep sent to a place takes one of that place's meals
//     (given back if it never gets to eat) and eats it there. A place with none left takes nobody
//     more (open: free, with a meal left); once its last sheep has eaten and gone it is empty, and
//     full again `refill` seconds later, by itself, whatever the other places of its row are at.
//     Nothing is bought for that.
//   - Nobody stands in a row's line for a meal that is not there: a line is never longer than the
//     meals left in its row's places. One in a line when its row runs out goes to another row with
//     some left, or waits behind the lines as above, till a place is full again: so does a hungry
//     sheep that finds none left anywhere. Only one in full wool does not wait for a meal that is not there:
//     it is free, to be shorn.
//   - A sheep taken by the hand or by a thing (the cloning machine) is no business of the troughs
//     any more; the ones behind it move up. Put down again, hungry, it queues again.
//   - The hand may put a sheep straight at a place (./drop-spots.ts): a grown one not in full wool,
//     hungry yet or not, let go while it hangs over a place with a meal for it that nobody eats at
//     (or over the trough or the strip its sheep eat in: the nearest such place of that trough),
//     comes down in it and eats that meal at once. A place kept for a sheep still on its way on
//     foot may be had so too: that one is first in its row's line again. With no such place, or
//     in full wool, or a lamb, it hops off to the floor beside the troughs.
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import { layersOf } from '../sheep/sim';
import { CHEER, eatPose, FED, sinceBite } from './eat-pose';
import { inPen } from './layout';
import type { Pen, Rect } from './layout';
import { angleTo } from './turn';
import type { Turner } from './turn';
import type { Crouch } from './crouch';
import { DROP, overThing } from './drop-spots';
import type { DropNumbers, DropSpot } from './drop-spots';
import type { MakeRoom } from './make-room';

export interface TroughNumbers {
  /** A row is `wide` across; a sheep eats `eat` metres from its middle. */
  wide: number;
  eat: number;
  /** A row's line: `behind` metres behind where its sheep eat, at most `deep` long, `gap` apart. */
  behind: number;
  gap: number;
  deep: number;
  /** They walk to their places at `pace` times their stroll. */
  pace: number;
  /** With so many layers of wool a sheep is full (fleece.perMass). */
  fullLayers: number;
  /** A hop into a place: so high, so long; out of it, over the line: so high, so long. */
  hopIn: number;
  hopInTime: number;
  hopOut: number;
  hopOutTime: number;
  /** A meal: so many seconds at a place, so many layers of wool; hungry again so many seconds after it; the first time, for the sheep there at the start, so many seconds in (and each up to `mealSpread` more). */
  mealTime: number;
  mealPuffs: number;
  mealEvery: number;
  mealFirst: number;
  mealSpread: number;
  /** Meals a row holds when full, shared out among its places (default: it never runs out), and seconds a place takes to be full again once empty. */
  feed?: number;
  refill?: number;
  /** A sheep let go by the hand over a place (./drop-spots.ts). Left out: DROP. */
  drop?: DropNumbers;
}

/** A row of troughs: its middle, the way it runs (a unit vector), the side its sheep stand on (a unit vector), half its length. */
export interface TroughRow {
  x: number;
  z: number;
  ax: number;
  az: number;
  ox: number;
  oz: number;
  half: number;
  /** Where a sheep stands to eat at each place. */
  places: { x: number; z: number }[];
  /** The way a sheep that eats faces (radians, 0 = +z). */
  heading: number;
  /** The end of the row its aisle is at (+1: the way it runs, -1: the other); its line starts at the other end. */
  aisle: number;
  /** Its sheep hop into their places from this far straight behind them, and back out as far (m). Default HOP_BACK. */
  back?: number;
}

/** A row reaches this far past its last place at each end (m). */
const END = 0.5;
/** The first in a line stands this much nearer the middle of its row than the last place. */
const LINE_IN = 0.3;
/** Close enough to its spot (m); further than this it walks back to it. */
const NEAR = 0.35;
const STRAY = 0.7;
/**
 * A sheep hops into its place from this far straight behind it (m), and full it hops back out as
 * far, unless its row says how far (TroughRow.back: those that eat stand in a strip nobody walks
 * in, and the spot is behind that).
 */
const HOP_BACK = 1.4;
/** It hops in standing this near that spot (m); or, held up (no nearer for STALL s), from up to HOP_OFF off it. Further off, it walks on. */
const HOP_FROM = 0.5;
const HOP_OFF = 1.2;
/** Its meal done, with another where it would come down (it would land more than OUT_OFF m off the spot) it waits for that one to go by, OUT_WAIT s at the most. */
const OUT_OFF = 0.3;
const OUT_WAIT = 4;
/** A free place is given only to a sheep this near it (m); one further off goes to a line first. */
const PLACE_NEAR = 8;
const STALL = 1.5;
/** Facing its way to within this (rad). */
const FACED = 0.02;
/** The strip a row's sheep eat in reaches this far behind where they stand (m), as ./plans.ts lays it. */
const STRIP = 1;
/** Let go over a trough itself, a sheep goes to a place of it no further off than across it and one place along (m), and this much. */
const DROP_FAR = 0.6;
/** ... and counts as over a trough this far past its floor's sides (m): on its middle line it is over it. */
const DROP_SLACK = 0.05;
/** Rows of those that wait behind where a line stands, each one line's space behind the one before. */
const WAIT_ROWS = 3;
/** One that waits takes the free spot nearest to it, a spot this many times its distance from the nearest trough further off. */
const WAIT_BY_TROUGH = 1.5;
/** Where the `q`-th sheep in a row's line stands (0: the next to eat), and the way it faces. */
export function lineSpot(row: TroughRow, q: number, n: Pick<TroughNumbers, 'eat' | 'behind' | 'gap'>): { x: number; z: number; heading: number } {
  const first = row.half - END - LINE_IN;
  const along = -row.aisle * (first - q * n.gap);
  const out = n.eat + n.behind;
  return { x: row.x + row.ax * along + row.ox * out, z: row.z + row.az * along + row.oz * out, heading: Math.atan2(-row.aisle * row.ax, -row.aisle * row.az) };
}

/** A spot to wait at: where, the way a sheep there faces, and which row behind the line it is in (1: the first). */
export interface WaitSpot {
  x: number;
  z: number;
  heading: number;
  rank: number;
}

/**
 * Where the hungry with no room in a line wait round these rows: behind where each row's line
 * stands, `gap` m further out and as far apart along the row, as many as fit its length, facing the
 * trough; then more rows behind those. The nearest to the troughs first.
 */
export function waitSpots(rows: readonly TroughRow[], n: Pick<TroughNumbers, 'eat' | 'behind' | 'gap'>, ranks = WAIT_ROWS): WaitSpot[] {
  const out: WaitSpot[] = [];
  for (let rank = 1; rank <= ranks; rank++)
    for (const row of rows) {
      const count = Math.max(1, Math.floor((2 * (row.half - END - LINE_IN)) / Math.max(n.gap, 0.1)) + 1);
      for (let q = 0; q < count; q++) {
        const at = lineSpot(row, q, n);
        out.push({ x: at.x + row.ox * rank * n.gap, z: at.z + row.oz * rank * n.gap, heading: row.heading, rank });
      }
    }
  return out;
}

/** May a sheep stand and wait at (x, z): with `room` m of open floor round it there (`least`: what it needs), and in none of these patches. */
export function mayWaitAt(room: number, least: number, x: number, z: number, off: readonly Rect[]): boolean {
  return room >= least && !off.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}

/**
 * The patches nobody waits in for a meal: the floor before each cloning machine's door
 * (`machines`, as boxes; the new ones come out the way (dx, dz), `out` m of it kept free).
 */
export function noWaiting(machines: readonly Box[], dx: number, dz: number, out = 6): Rect[] {
  return machines.map((b) => {
    const far = Math.abs(dx) * b.hx + Math.abs(dz) * b.hz + out / 2;
    const hx = Math.abs(dz) * (b.hx + 1) + Math.abs(dx) * (out / 2);
    const hz = Math.abs(dx) * (b.hz + 1) + Math.abs(dz) * (out / 2);
    return { x0: b.x + dx * far - hx, x1: b.x + dx * far + hx, z0: b.z + dz * far - hz, z1: b.z + dz * far + hz };
  });
}

/** The spot straight behind place `k`: where a sheep stands before it hops in, and where it hops back out to (it walks on from there). */
export function hopOut(row: TroughRow, k: number): { x: number; z: number } {
  const at = row.places[k];
  const back = row.back ?? HOP_BACK;
  return { x: at.x + row.ox * back, z: at.z + row.oz * back };
}

/**
 * A box along a row, as long as the row: its middle at (x, z), `across` m to each side of the line
 * through that the way the row runs. Square on the field for a row along x or z; for one that
 * runs askew, turned as the row is.
 */
export function rowBox(row: Pick<TroughRow, 'ax' | 'az' | 'half'>, x: number, z: number, across: number): Box {
  if (Math.abs(row.az) < 1e-6) return { x, z, hx: row.half, hz: across, turn: 0 };
  if (Math.abs(row.ax) < 1e-6) return { x, z, hx: across, hz: row.half, turn: 0 };
  return { x, z, hx: row.half, hz: across, turn: Math.atan2(-row.az, row.ax) };
}

/** The troughs as things in the sheep's way. */
export function troughBoxes(rows: readonly TroughRow[], wide: number): Box[] {
  return rows.map((r) => rowBox(r, r.x, r.z, wide / 2));
}

/** The floor a row's side of its trough and those that eat there fill: from the trough's middle line out to `far` m, along its whole length. */
export function rowFloor(row: TroughRow, far: number): Box {
  return rowBox(row, row.x + (row.ox * far) / 2, row.z + (row.oz * far) / 2, far / 2);
}

/** A spot spread over a box for the i-th sheep sent there (an even scatter that never repeats). */
function spread(x0: number, x1: number, z0: number, z1: number, i: number): { x: number; z: number } {
  const u = (0.5 + i * 0.7548776662) % 1;
  const v = (0.5 + i * 0.5698402911) % 1;
  return { x: x0 + (x1 - x0) * u, z: z0 + (z1 - z0) * v };
}

interface Place {
  /** The sheep that eats here, or is on its way to (null: free). */
  id: number | null;
  /** On its way on foot, in the air, or eating. */
  how: 'walk' | 'hop' | 'eat';
  /** The nearest it has been to the place on foot, and seconds since it came nearer. */
  best: number;
  stall: number;
  /** Eating: seconds into its meal, its wool when it began, and whether it has been said to be fed (deps.fed). */
  t: number;
  from: number;
  fed: boolean;
  /** Its meal done: seconds it has waited for room to hop back out. */
  out: number;
}

interface Row {
  places: Place[];
  /** Who waits in its line, the next first. */
  line: number[];
  /** For each place: meals left in its feed (not yet taken by a sheep sent there), and when it went empty (the clock; NaN: it is not). */
  meals: number[];
  emptyAt: number[];
}

/** The meals place `k` of `count` holds when full: a row's `feed` shared out evenly (the first places one more when it does not go evenly). */
export function placeMeals(feed: number, count: number, k: number): number {
  if (!Number.isFinite(feed)) return Infinity;
  const all = Math.max(0, Math.round(feed));
  const n = Math.max(1, count);
  return Math.floor(all / n) + (k < all % n ? 1 : 0);
}

export interface TroughDeps {
  num: () => TroughNumbers;
  pen: () => Pen;
  /** The rows there are (two to a trough), and the patch the hungry sheep stand in that have no room in a line nor at a spot behind one. */
  rows: () => TroughRow[];
  spare: () => Rect;
  /** Every row there may be, with its trough or not yet: behind where each one's line stands the hungry with no room in a line wait (waitSpots). Without it: the rows there are. */
  around?: () => TroughRow[];
  /** May a sheep stand and wait at (x, z)? Without it: anywhere. */
  mayWait?: (x: number, z: number) => boolean;
  sim: () => SheepSim;
  stations: StationHost;
  /** Is anything else busy with this sheep (the hand)? */
  busy: (id: number) => boolean;
  /** May this sheep eat here (a grown one)? Default: any. */
  may?: (id: number) => boolean;
  /** Turns a sheep round where it stands (./turn.ts). Without it, it is put round at once. */
  turn?: Turner;
  /** Clears the spot it hops onto of the free sheep standing in it, and keeps it waiting till then (./make-room.ts). */
  room?: MakeRoom;
  /** With this, it stands still and ducks a moment before it hops into its place (./crouch.ts). */
  crouch?: Crouch;
  /** How far from its row's middle line this sheep stands to eat, m (its coat clear of the trough as drawn: ./keep-off.ts eatFrom). Without it, `eat`. */
  stand?: (id: number) => number;
  /** This sheep's meal is as good as eaten: it stands up tall in its place now (./eat-pose.ts), where it is (x, z). Once a meal; only to be seen. */
  fed?: (id: number, x: number, z: number) => void;
}

export interface Trough {
  station: Station;
  rows(): TroughRow[];
  boxes(): Box[];
  /** For each row, the sheep at each place, eating or on its way (null: free). */
  readonly places: (number | null)[][];
  /** For each row, whether the sheep at each place eats now. */
  readonly eats: boolean[][];
  /** For each row, its line (the next first). */
  readonly lines: number[][];
  /** Hungry sheep with no room in any line: they wait behind the lines, or in the patch. */
  readonly spare: readonly number[];
  /** Where each of those waits. */
  readonly waits: readonly { id: number; x: number; z: number }[];
  /** Sheep that have eaten their wool full and gone. */
  readonly fed: number;
  /** For each row, how much feed is left in it, 0 .. 1 (0: empty, filling again). */
  readonly feedLeft: number[];
  /** For each row, how much feed is left at each place, 0 .. 1 (going down as the sheep there eats; 0: empty, filling again). */
  readonly feedAt: number[][];
  /** For each row, seconds since the sheep at each place last put its muzzle down at its feed (Infinity: none has, or none is there). */
  readonly biteAt: number[][];
  /** May a sheep be sent to place `k` of row `row` now: free, with a meal left in its feed? */
  open(row: number, k: number): boolean;
  /** Is this sheep at a trough, on its way to one or in a line (not free to be shorn)? */
  has(id: number): boolean;
  /** This sheep is hungry now (one just shorn), whenever it last ate. */
  hungryNow(id: number): void;
  /** This sheep is not hungry till `mealEvery` seconds from now (one just grown up in full wool: it goes to be shorn first). */
  fedNow(id: number): void;
  /** Every place, as a spot the hand may put this sheep on (row after row, place after place). */
  drops(id: number): DropSpot[];
  /** Which of those the sheep in the hand hangs over now (-1: none). */
  readonly dropAt: number;
  step(dt: number): void;
}

const freePlace = (): Place => ({ id: null, how: 'walk', best: Infinity, stall: 0, t: 0, from: 0, fed: false, out: 0 });

/** A number 0 .. 1 of its own for each sheep (the same every time: the flock's sim is seeded). */
function share(id: number): number {
  const h = Math.imul(id + 1, 0x9e3779b1) >>> 0;
  return (h % 1000) / 1000;
}

export function createTrough(deps: TroughDeps): Trough {
  let rowsNow: Row[] = [];
  let spare: number[] = [];
  let members = new Set<number>();
  /** Sheep that have stood at their spot in a line and been turned to face its way. */
  const faced = new Set<number>();
  /** Where each of those standing aside stands, and the way it faces there (`rank` 0: in the patch). */
  const spareAt = new Map<number, WaitSpot>();
  let lastSim: SheepSim | null = null;
  let fed = 0;
  let clock = 0;
  /** When each grown sheep is hungry next (clock); and whether the first step, with the flock the level starts with, is done. */
  const hungryAt = new Map<number, number>();
  let started = false;
  let spared = 0;

  const rows = (): TroughRow[] => deps.rows();
  /** Where this sheep stands at place `k` of a row: the place, and as much further from the trough (or nearer) as it stands than `eat`. */
  const spotOf = (row: TroughRow, k: number, id: number): { x: number; z: number } => {
    const out = deps.stand ? deps.stand(id) - deps.num().eat : 0;
    return { x: row.places[k].x + row.ox * out, z: row.places[k].z + row.oz * out };
  };

  const full = (sim: SheepSim, id: number, n: TroughNumbers): boolean => {
    const s = sim.get(id);
    return !!s && (s.sated || layersOf(s) >= n.fullLayers);
  };
  /** On the ground and nobody else's. */
  const ok = (sim: SheepSim, id: number): boolean => {
    const s = sim.get(id);
    return !!s && !s.held && !deps.busy(id) && !deps.stations.has(id);
  };
  const going = (sim: SheepSim, id: number, at: { x: number; z: number }): boolean => {
    const trip = sim.tripOf(id);
    return trip !== null && Math.abs(trip.x - at.x) < 1e-3 && Math.abs(trip.z - at.z) < 1e-3;
  };
  const go = (sim: SheepSim, id: number, at: { x: number; z: number }, r: number, pace: number): void => {
    faced.delete(id);
    sim.trip(id, { x: at.x, z: at.z, r, pace });
  };
  /** Keep a sheep at its spot: walk it back there when it strays, else have it stand there facing `heading`. */
  const keepAt = (sim: SheepSim, id: number, at: { x: number; z: number }, heading: number, pace: number): void => {
    const s = sim.get(id);
    if (!s) return;
    if (going(sim, id, at) && !sim.tripOf(id)!.there) return;
    if (Math.hypot(s.x - at.x, s.z - at.z) > STRAY) {
      go(sim, id, at, NEAR, pace);
      return;
    }
    if (!faced.has(id) && s.state !== 'Jump') faceAt(sim, id, heading);
    sim.stand(id, 2);
  };
  /** Turn a sheep standing at its spot to face `heading`, little by little (deps.turn); faced once it does. */
  const faceAt = (sim: SheepSim, id: number, heading: number): void => {
    const turn = deps.turn;
    if (!turn) {
      sim.face(id, heading);
      faced.add(id);
    } else if (turn.left(id, heading) < FACED) faced.add(id);
    else if (!turn.turning(id)) turn.to(id, heading);
  };
  /**
   * It has come down in its place: there it eats, the troughs' own still (the sim would put it on
   * the nearest spot one may stand on, and nobody may stand in the strip those that eat are in;
   * and it would graze there, its head down through the trough's wall).
   */
  const land = (id: number): void => {
    const sim = deps.sim();
    const all = rows();
    for (const [i, r] of rowsNow.entries()) {
      const k = r.places.findIndex((pl) => pl.id === id && pl.how === 'hop');
      if (k < 0 || !all[i]?.places[k]) continue;
      if (deps.stations.ownerOf(id) !== station) return;
      Object.assign(r.places[k], { how: 'eat', t: 0, from: sim.get(id)!.fleece, fed: false });
      return;
    }
    // (its place is gone meanwhile: down where it may stand)
    const at = deps.stations.poseOf(id);
    if (at) deps.stations.letOut(id, { x: at.x, z: at.z, height: 0, time: 0.05, heading: at.heading });
  };
  // ----- the hand (./drop-spots.ts)
  /** The place the sheep in the hand hangs over, as drops() counts them (-1: none). */
  let under = -1;
  /** A sheep the hand may put at a place: a grown one, not in full wool (there is nothing in a meal for that). */
  const takes = (id: number): boolean => (deps.may?.(id) ?? true) && !!deps.sim().get(id) && !full(deps.sim(), id, deps.num());
  /** May the hand put sheep `id` at place `k`: a meal for it there, and nobody eating or in the air (free, or kept for one still on foot)? */
  const mayDrop = (r: Row, k: number, id: number): boolean => {
    const pl = r.places[k];
    if (pl.id === null) return r.meals[k] > 0;
    if (pl.id === id) return pl.how !== 'eat' || r.meals[k] > 0;
    return pl.how === 'walk';
  };
  /** Every place there is: its row and its number in it. */
  const everyPlace = (): { i: number; k: number }[] => rows().flatMap((row, i) => row.places.map((_, k) => ({ i, k })));
  const drops = (id: number): DropSpot[] => {
    const all = rows();
    const may = takes(id);
    return everyPlace().map(({ i, k }) => ({ ...spotOf(all[i], k, id), open: may && !!rowsNow[i]?.places[k] && mayDrop(rowsNow[i], k, id) }));
  };
  /**
   * Where a sheep that hangs at these points would go: a place, or the troughs' own floor with none for it; null: neither.
   * Each trough is a thing of its own (its two rows share its middle, as the rings round them are
   * drawn): one let go over a trough goes to a place of that trough, never to one of the next trough
   * however far it may look along its own (DropNumbers.far); with none open there it hops off.
   */
  const dropOver = (id: number, points: [number, number][]): { k: number; d: number } | null => {
    const n = deps.num();
    const all = rows();
    const far = (n.drop ?? DROP).far ?? Math.hypot(n.eat, all[0]?.places.length > 1 ? Math.hypot(all[0].places[1].x - all[0].places[0].x, all[0].places[1].z - all[0].places[0].z) : 0) + DROP_FAR;
    const slack = Math.max(DROP_SLACK, (n.drop ?? DROP).slack ?? 0);
    const reach = (n.drop ?? DROP).reach;
    const spots = drops(id);
    const troughs = new Map<string, { ks: number[]; boxes: Box[] }>();
    let k = 0;
    for (const r of all) {
      const key = `${r.x.toFixed(2)} ${r.z.toFixed(2)}`;
      let t = troughs.get(key);
      if (!t) troughs.set(key, (t = { ks: [], boxes: [] }));
      t.boxes.push(rowFloor(r, n.eat + STRIP));
      for (let j = 0; j < r.places.length; j++, k++) t.ks.push(k);
    }
    // (as near as two are, the one whose floor it hangs nearest over)
    const near = (boxes: Box[]): number => Math.min(...points.flatMap(([x, z]) => boxes.map((b) => boxDist(b, x, z))));
    let best: { k: number; d: number; near: number } | null = null;
    for (const t of troughs.values()) {
      const at = overThing(t.ks.map((j) => spots[j]), t.boxes, slack, reach, far, points);
      if (!at) continue;
      const by = near(t.boxes);
      if (!best || at.d < best.d || (at.d === best.d && by < best.near)) best = { k: at.k < 0 ? -1 : t.ks[at.k], d: at.d, near: by };
    }
    return best && { k: best.k, d: best.d };
  };
  const station: Station = {
    name: 'trough',
    takes,
    free: () => rowsNow.reduce((x, r) => x + r.places.filter((pl, k) => (pl.id === null ? r.meals[k] > 0 : pl.how === 'walk')).length, 0),
    door: () => null,
    over(id, x, z, seeX, seeZ) {
      const at = dropOver(id, [[x, z], [seeX, seeZ]]);
      under = at ? at.k : -1;
      return at ? at.d : null;
    },
    cue(hand) {
      if (!hand.over) under = -1;
    },
    enter(id, entry) {
      const sim = deps.sim();
      const n = deps.num();
      const all = rows();
      const list = drops(id);
      const pick = under >= 0 && list[under]?.open ? under : (dropOver(id, [[entry.x, entry.z]])?.k ?? -1);
      under = -1;
      if (pick < 0) {
        // (no place for it here: off to the floor beside the troughs)
        deps.stations.letOut(id, { x: entry.x, z: entry.z });
        return;
      }
      const { i, k } = everyPlace()[pick];
      const r = rowsNow[i];
      const pl = r.places[k];
      const most = placeMeals(n.feed ?? Infinity, r.places.length, k);
      if (pl.id === id) {
        // (it was this very place's: as one taken from it, then put at it anew)
        if (pl.how !== 'eat') r.meals[k] = Math.min(most, r.meals[k] + 1);
        Object.assign(pl, freePlace());
      }
      if (pl.id !== null) {
        // (kept for one still on its way on foot: that one is first in its row's line again, and its meal is this one's)
        const other = pl.id;
        deps.room?.done(other);
        sim.trip(other, null);
        faced.delete(other);
        r.line.unshift(other);
      } else r.meals[k]--;
      for (const o of rowsNow) o.line = o.line.filter((x) => x !== id);
      spare = spare.filter((x) => x !== id);
      Object.assign(pl, freePlace(), { id, how: 'hop' });
      rebuild();
      const at = list[pick];
      const d = n.drop ?? DROP;
      deps.stations.pose(id, { grab: true });
      deps.stations.hop(id, { x: at.x, z: at.z, height: d.hop, time: d.hopTime, heading: all[i].heading, then: () => land(id) });
    },
    lost() {},
    // (one it has no place for hops off from where it hangs: the host lands it on the nearest floor it may stand on)
    off(id) {
      const s = deps.sim().get(id);
      return s ? { x: s.x, z: s.z } : { x: 0, z: 0 };
    },
  };

  const reset = (): void => {
    rowsNow = [];
    spare = [];
    members = new Set();
    faced.clear();
    spareAt.clear();
    hungryAt.clear();
    started = false;
  };
  /** Meals left in a row's places. */
  const mealsIn = (r: Row): number => r.meals.reduce((x, m) => x + m, 0);
  /** A place a sheep may be sent to: free, with a meal left in its feed. */
  const isOpen = (r: Row, k: number): boolean => r.places[k].id === null && r.meals[k] > 0;
  const rebuild = (): void => {
    members = new Set(spare);
    for (const r of rowsNow) {
      for (const pl of r.places) if (pl.id !== null) members.add(pl.id);
      for (const id of r.line) members.add(id);
    }
  };

  return {
    station,
    rows,
    boxes: () => troughBoxes(rows(), deps.num().wide),
    get places() {
      return rowsNow.map((r) => r.places.map((pl) => pl.id));
    },
    get eats() {
      return rowsNow.map((r) => r.places.map((pl) => pl.id !== null && pl.how === 'eat'));
    },
    get lines() {
      return rowsNow.map((r) => [...r.line]);
    },
    get spare() {
      return [...spare];
    },
    get waits() {
      return [...spareAt].map(([id, at]) => ({ id, x: at.x, z: at.z }));
    },
    get fed() {
      return fed;
    },
    get feedLeft() {
      const feed = deps.num().feed;
      // (what is left, and what those there now are still eating)
      return rowsNow.map((r) =>
        feed === undefined || !Number.isFinite(feed) ? 1 : Math.max(0, Math.min(1, (mealsIn(r) + r.places.filter((pl) => pl.id !== null).length) / Math.max(feed, 1e-6))),
      );
    },
    get feedAt() {
      const n = deps.num();
      const feed = n.feed ?? Infinity;
      return rowsNow.map((r) =>
        r.places.map((pl, k) => {
          const most = placeMeals(feed, r.places.length, k);
          if (!Number.isFinite(most)) return 1;
          if (most <= 0) return 0;
          // (what is left, and of the meal of the sheep there what it has not eaten yet)
          const eating = pl.id === null ? 0 : pl.how === 'eat' ? 1 - Math.min(1, pl.t / Math.max(n.mealTime, 1e-3)) : 1;
          return Math.max(0, Math.min(1, (r.meals[k] + eating) / most));
        }),
      );
    },
    get biteAt() {
      const meal = deps.num().mealTime;
      // (none in the last moment of its meal: it stands up, fed)
      return rowsNow.map((r) => r.places.map((pl) => (pl.id !== null && pl.how === 'eat' && meal - pl.t >= CHEER ? sinceBite(pl.t, share(pl.id)) : Infinity)));
    },
    open: (row, k) => {
      const r = rowsNow[row];
      return !!r && k >= 0 && k < r.places.length && isOpen(r, k);
    },
    has: (id) => members.has(id),
    hungryNow(id) {
      hungryAt.set(id, clock);
    },
    fedNow(id) {
      hungryAt.set(id, clock + deps.num().mealEvery);
    },
    drops,
    get dropAt() {
      return under;
    },
    step(dt) {
      const sim = deps.sim();
      if (sim !== lastSim) {
        reset();
        lastSim = sim;
      }
      // (nothing grows on the floor here: only at a trough)
      sim.setBare(true);
      clock += dt;
      const n = deps.num();
      const feed = n.feed ?? Infinity;
      const may = (id: number): boolean => deps.may?.(id) ?? true;
      // When each is hungry: one grown up just now at once; the flock there at the start first
      // mealFirst s in, each up to mealSpread s later still (so they do not all come at once).
      for (const id of [...hungryAt.keys()]) if (!sim.get(id)) hungryAt.delete(id);
      for (const s of sim.sheep) if (may(s.id) && !hungryAt.has(s.id)) hungryAt.set(s.id, started ? clock : clock + n.mealFirst + share(s.id) * n.mealSpread);
      started = true;
      const hungry = (id: number): boolean => clock >= (hungryAt.get(id) ?? Infinity);
      const p = deps.pen();
      const all = rows();
      const deep = Math.max(0, Math.round(n.deep));

      // As many rows and places as there are now; the sheep of one that is gone queue again (one
      // that was eating there is let go below, where it stands).
      while (rowsNow.length > all.length) rowsNow.pop();
      while (rowsNow.length < all.length) rowsNow.push({ places: [], line: [], meals: [], emptyAt: [] });
      rowsNow.forEach((r, i) => {
        const want = all[i].places.length;
        while (r.places.length > want) {
          r.places.pop();
          r.meals.pop();
          r.emptyAt.pop();
        }
        while (r.places.length < want) {
          r.places.push(freePlace());
          r.meals.push(placeMeals(feed, want, r.places.length - 1));
          r.emptyAt.push(NaN);
        }
        // (a line longer than it may be now: the last of it stand aside)
        while (r.line.length > deep) spare.push(r.line.pop()!);
      });

      // Those something else has taken are gone from the troughs (one in the air is the stations' until it lands).
      for (const r of rowsNow) {
        for (const [k, pl] of r.places.entries()) {
          if (pl.id === null) continue;
          const s = sim.get(pl.id);
          const lost =
            !s || deps.busy(pl.id) || (pl.how === 'hop' ? s.held && !deps.stations.has(pl.id) : pl.how === 'eat' ? deps.stations.ownerOf(pl.id) !== station : !ok(sim, pl.id));
          if (lost) {
            // (its meal back, if it never got to eat it)
            if (pl.how !== 'eat') r.meals[k] = Math.min(placeMeals(feed, r.places.length, k), r.meals[k] + 1);
            Object.assign(pl, freePlace());
          }
        }
        r.line = r.line.filter((id) => ok(sim, id));
      }
      spare = spare.filter((id) => ok(sim, id));
      // One the troughs have, down on its feet, but no place's any more (sent away while it ate, or
      // while it ducked before its hop in: the belt; its place gone): the meadow's again where it
      // stands. Else nobody would ever let it go. (One sent away in the air is let out where it
      // lands: land().)
      for (const id of deps.stations.inside(station)) {
        if (deps.stations.flying(id) || rowsNow.some((r) => r.places.some((pl) => pl.id === id && pl.how !== 'walk'))) continue;
        deps.stations.settle(id);
      }

      // The feed, place by place: no meal left in it and its last sheep gone, a place is empty; full
      // again a while later, by itself.
      for (const r of rowsNow) {
        r.places.forEach((pl, k) => {
          const most = placeMeals(feed, r.places.length, k);
          r.meals[k] = Math.min(most, r.meals[k]);
          if (r.meals[k] > 0 || pl.id !== null || most <= 0) {
            r.emptyAt[k] = NaN;
            return;
          }
          if (Number.isNaN(r.emptyAt[k])) r.emptyAt[k] = clock;
          if (clock - r.emptyAt[k] >= (n.refill ?? 0)) {
            r.meals[k] = most;
            r.emptyAt[k] = NaN;
          }
        });
      }
      /** Meals in a row that nobody has taken and nobody in its line is waiting for. */
      const unkept = (r: Row): number => Math.max(0, mealsIn(r) - r.line.length);

      rowsNow.forEach((r, i) => {
        const row = all[i];
        r.places.forEach((pl, k) => {
          if (pl.id === null) return;
          const id = pl.id;
          // (its own spot at the place: as far from the trough as it stands to eat)
          const at = spotOf(row, k, id);
          if (pl.how === 'eat') {
            // Eating: its wool grows through the meal (up to full); the meal done, it hops back out.
            pl.t += dt;
            const u = Math.min(1, pl.t / Math.max(n.mealTime, 1e-3));
            const s = sim.get(id)!;
            sim.setFleece(id, Math.max(s.fleece, pl.from + u * n.mealPuffs * Math.max(s.mass, 1)));
            // (where it stands and how: a place that has moved it hops over to)
            deps.stations.pose(id, { x: at.x, z: at.z, heading: row.heading, ...eatPose(pl.t, s.scale, share(id), n.mealTime - pl.t) });
            if (!pl.fed && pl.t >= n.mealTime - CHEER + FED) {
              pl.fed = true;
              deps.fed?.(id, at.x, at.z);
            }
            if (u >= 1) {
              // (one walking by right where it would come down: it would land beside the spot, flying sideways)
              const back = hopOut(row, k);
              const [lx, lz] = sim.landingSpot(back.x, back.z, id, s.heading);
              if (Math.hypot(lx - back.x, lz - back.z) > OUT_OFF && (pl.out += dt) < OUT_WAIT) return;
              Object.assign(pl, freePlace());
              fed++;
              hungryAt.set(id, clock + n.mealEvery);
              // (straight back, facing the trough still; it does not turn round there, it turns as it walks off)
              if (deps.stations.seize(id, station)) {
                deps.stations.letOut(id, { x: back.x, z: back.z, height: n.hopOut, time: n.hopOutTime, heading: s.heading });
              }
            }
            return;
          }
          if (pl.how === 'hop') {
            // In the air: when it lands it eats (land()). (One put down short of its place after all walks to it again.)
            if (!deps.stations.has(id) && !sim.get(id)!.held) Object.assign(pl, { how: 'walk', best: Infinity, stall: 0 });
            return;
          }
          // On its way on foot, to the spot straight behind its place: there (or as near as it gets), it hops in.
          const s = sim.get(id)!;
          const from = hopOut(row, k);
          const d = Math.hypot(s.x - from.x, s.z - from.z);
          if (d < pl.best - 0.05) {
            pl.best = d;
            pl.stall = 0;
          } else pl.stall += dt;
          // (one held up further off, going round something on its way, sets off afresh; so does
          // one so far to the side of the spot that the hop would turn it more than a hop may)
          const way = Math.atan2(at.x - s.x, at.z - s.z);
          const askew = deps.turn !== undefined && Math.abs(angleTo(way, row.heading)) > deps.turn.hop;
          if ((d < HOP_FROM || (pl.stall > STALL && d < HOP_OFF)) && !askew) {
            // (first it turns where it stands till it faces its place: it hops straight in, the way
            // it faces, and comes down facing the trough)
            if (deps.turn && deps.turn.left(id, way) > FACED) {
              if (!deps.turn.turning(id)) {
                sim.trip(id, null);
                sim.stand(id, 1);
                deps.turn.to(id, way);
              }
            } else if (deps.room && !deps.room.ready(id, { x: at.x, z: at.z, heading: row.heading })) {
              // (another stands in its place: it waits where it is for that one to hop off)
              sim.trip(id, null);
              sim.stand(id, 0.5);
            } else if (deps.crouch?.still(id) === false) {
              // (with a duck before the hop: it comes to a stop first)
            } else if (deps.stations.seize(id, station)) {
              deps.room?.done(id);
              pl.how = 'hop';
              // (the troughs' own till it is down: the arc ends right in its place)
              const fly = (): void => {
                if (pl.id === id && pl.how === 'hop') deps.stations.hop(id, { x: at.x, z: at.z, height: n.hopIn, time: n.hopInTime, heading: row.heading, then: () => land(id) });
              };
              if (deps.crouch) deps.crouch.start(id, station, fly);
              else fly();
            }
          } else if (pl.stall > STALL) {
            Object.assign(pl, { best: Infinity, stall: 0 });
            sim.trip(id, null);
            go(sim, id, from, NEAR, n.pace);
          } else if (!going(sim, id, from)) go(sim, id, from, NEAR, n.pace);
        });
      });

      // An open place (free, a meal left in its feed) takes the first in its row's line; with nobody in it, the one standing aside
      // that has waited longest. Only one that has come near the troughs: one still on its way
      // from far off goes on to its line or the patch, and the place is not kept for it meanwhile.
      // With more than one place of its row open, it is given the one nearest to it. (Given the
      // first along the row, one that came from the row's other end walked its whole length to
      // the far place, behind those that eat and through those that hop out and walk off, past a
      // place it could have had.)
      /** The open place of a row nearest to this sheep, if it is near enough to be given one (-1: none). */
      const nearestOpen = (r: Row, i: number, id: number): number => {
        const s = sim.get(id);
        let best = -1;
        let bestD = Infinity;
        if (!s) return best;
        r.places.forEach((_, k) => {
          if (!isOpen(r, k)) return;
          const d = Math.hypot(s.x - all[i].places[k].x, s.z - all[i].places[k].z);
          if (d <= PLACE_NEAR && d < bestD) {
            best = k;
            bestD = d;
          }
        });
        return best;
      };
      rowsNow.forEach((r, i) => {
        for (;;) {
          let id: number | undefined;
          let k = r.line.length > 0 ? nearestOpen(r, i, r.line[0]) : -1;
          if (k >= 0) id = r.line.shift();
          else {
            for (const [j, o] of spare.entries()) {
              k = nearestOpen(r, i, o);
              if (k < 0) continue;
              id = spare.splice(j, 1)[0];
              break;
            }
          }
          if (id === undefined) return;
          Object.assign(r.places[k], freePlace(), { id });
          r.meals[k]--;
          go(sim, id, hopOut(all[i], k), NEAR, n.pace);
        }
      });

      /** Into an open place, or the end of the shortest line (the nearest of those as short); false when there is no room. */
      const join = (id: number): boolean => {
        const s = sim.get(id)!;
        let best: { r: Row; k: number } | null = null;
        let bestLen = Infinity;
        let bestD = Infinity;
        rowsNow.forEach((r, i) => {
          // (an open place only for one near it, the nearest of them; one further off goes into the line)
          // (and only a meal nobody in its line waits for: there is nothing to go to, or to wait for, at a row with none left)
          const k = unkept(r) <= 0 ? -1 : nearestOpen(r, i, id);
          if (k < 0 && (r.line.length >= deep || unkept(r) <= 0)) return;
          const len = k >= 0 ? -1 : r.line.length;
          const at = k >= 0 ? all[i].places[k] : lineSpot(all[i], r.line.length, n);
          const d = Math.hypot(s.x - at.x, s.z - at.z);
          if (len < bestLen || (len === bestLen && d < bestD)) {
            best = { r, k };
            bestLen = len;
            bestD = d;
          }
        });
        const to = best as { r: Row; k: number } | null;
        if (!to) return false;
        if (to.k >= 0) {
          Object.assign(to.r.places[to.k], freePlace(), { id });
          to.r.meals[to.k]--;
        }
        else to.r.line.push(id);
        return true;
      };
      /** Sheep in full wool that may stand aside hungry: no more than there are meals for that nobody waits for in a line. */
      const room = (): number => rowsNow.reduce((x, r) => x + unkept(r), 0);
      /** Does it wait for a meal that is not there yet? Not one in full wool: that one goes to be shorn. */
      const waits = (id: number): boolean => !full(sim, id, n);
      /** A hungry sheep in full wool with nothing left for it at any trough: it is free, and wanders where it is till a row is full again. */
      const letGo = (id: number): void => {
        const s = sim.get(id);
        faced.delete(id);
        sim.trip(id, null);
        if (s) sim.setHome(id, s.x, s.z);
      };
      // A line longer than the meals left in its row (the last of them taken, or a row run out): the
      // last of it have nothing to wait for there, and go to another row with some left, or wander.
      const bumped: number[] = [];
      for (const r of rowsNow) while (r.line.length > mealsIn(r)) bumped.push(r.line.pop()!);
      // Those standing aside go into a line as soon as one has room, the first come first.
      while (spare.length > 0 && join(spare[0])) spare.shift();
      for (const id of bumped) if (!join(id)) spare.push(id);
      // (of those in full wool no more stand aside than there are meals for: the last come wander off again)
      for (let i = spare.length - 1; i >= 0 && spare.length > room(); i--) if (!waits(spare[i])) letGo(spare.splice(i, 1)[0]);
      rebuild();

      // Hungry sheep in the field come to the troughs.
      for (const s of sim.sheep) {
        if (members.has(s.id) || !may(s.id) || !ok(sim, s.id) || !inPen(p, s.x, s.z) || !hungry(s.id)) continue;
        // (one in full wool strolls on: a meal would add nothing to it)
        if (full(sim, s.id, n)) continue;
        // (with nothing left for it at any trough it waits behind the lines)
        if (!join(s.id)) spare.push(s.id);
        members.add(s.id);
      }

      // Everyone in a line keeps to their spot: on their way to it, or standing in it, facing the way the line goes.
      rowsNow.forEach((r, i) =>
        r.line.forEach((id, q) => {
          const at = lineSpot(all[i], q, n);
          keepAt(sim, id, at, at.heading, n.pace);
        }),
      );
      // Those standing aside: each at a spot behind the lines, the free one nearest to it and to a
      // trough; with none free, in the patch (and from there to a spot as soon as one is free).
      const spots = waitSpots(deps.around?.() ?? all, n).filter((at) => deps.mayWait?.(at.x, at.z) ?? true);
      const same = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.z - b.z) < 1e-3;
      // (a spot that is no more, as the rows are now: its sheep takes another)
      for (const [id, at] of [...spareAt]) if (!spare.includes(id) || (at.rank > 0 && !spots.some((o) => same(o, at)))) spareAt.delete(id);
      /** How far a spot is from the nearest place there is. */
      const fromTrough = (at: { x: number; z: number }): number => all.reduce((d, r) => r.places.reduce((e, pl) => Math.min(e, Math.hypot(pl.x - at.x, pl.z - at.z)), d), Infinity);
      for (const id of spare) {
        const was = spareAt.get(id);
        if (!was || was.rank === 0) {
          const s = sim.get(id)!;
          const taken = [...spareAt.values()];
          let best: WaitSpot | null = null;
          let bestD = Infinity;
          for (const at of spots) {
            if (taken.some((o) => same(o, at))) continue;
            const d = Math.hypot(s.x - at.x, s.z - at.z) + WAIT_BY_TROUGH * (all.length > 0 ? fromTrough(at) : 0);
            if (d < bestD) {
              best = at;
              bestD = d;
            }
          }
          if (best) spareAt.set(id, best);
          else if (!was) {
            const r = deps.spare();
            // (facing left)
            spareAt.set(id, { ...spread(r.x0, r.x1, r.z0, r.z1, spared++), heading: -Math.PI / 2, rank: 0 });
          }
        }
        const at = spareAt.get(id)!;
        keepAt(sim, id, at, at.heading, n.pace);
      }
      rebuild();
    },
  };
}

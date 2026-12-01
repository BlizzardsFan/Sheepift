// What the third level's lines are doing, read only (no three.js, no DOM): for the factory, the
// machines' moves, the shop and tests. `level3State()` is a copy made once until the line changes
// (./state-once.ts): every reader in between gets the same object, so nobody writes into it. The
// rules (./rules.ts) are behind it on ?dev=level3, and without them it has no lines. What happens at a
// moment goes out on the bus as the `level3:*` events (src/game/bus.ts).
import type { BeltMachine } from './layout';

/** What a sheep on a line looks like now: a lamb, a big sheep, a big ball of wool, a bare sheep. */
export type SheepForm = 'lamb' | 'big' | 'fluffy' | 'bare';

/** Every working thing on a line, in the order a sheep meets them. */
export const STATIONS = ['clone', 'claw', 'needle', 'spray', 'rollers', 'canner'] as const;
export type StationName = (typeof STATIONS)[number];

/** The three places things are kept: the trough of lambs, the wool store, the can store. */
export const STORES = ['pile', 'wool', 'cans'] as const;
export type StoreName = (typeof STORES)[number];

export const TRUCKS = ['wool', 'cans'] as const;
export type TruckName = (typeof TRUCKS)[number];

/**
 * What can be bought: more lines (1, then 2, then all 4; a new one comes with the machines as
 * they are); a faster cloning machine; the whole line faster (the belts move on sooner and every
 * machine works faster); each machine's own one, more out of each sheep without touching the beat
 * (a bigger dose: a bigger sheep, more wool and cans out of it; a thicker spray: another layer of
 * wool; a denser brush: all the wool comes off; more cans out of a sheep); each store; the trucks
 * coming more often, and bigger trucks (both for the wool and the can trucks).
 */
export const UPGRADES = [
  'lines',
  'clone',
  'speed',
  'needleDose',
  'sprayThick',
  'rollersDense',
  'cannerCans',
  'woolStore',
  'canStore',
  'truckEvery',
  'truckSize',
] as const;
export type UpgradeName = (typeof UPGRADES)[number];

export interface Level3Sheep {
  id: number;
  /** Which line it is on (its place in layout.lines). */
  line: number;
  form: SheepForm;
  /** 'claw': hanging from its line's claw on the way to the belt; 'belt': in a tray on the line. */
  on: 'claw' | 'belt';
  /** Metres along its line's belt (0 while on the claw); while the belt moves, it moves with it. */
  s: number;
  /** Which tray place it is at (0 at the belt's start; -1 on the claw). */
  slot: number;
  /** The machine working on it this beat, or null. */
  in: BeltMachine | null;
  /**
   * How far that machine is with it, 0 .. 1, going up smoothly through the beat; it changes form
   * when this gets to 1 (and stays 1, in its new form, until the belts move). 0 when in none.
   */
  done: number;
  /** How big the needle's dose made it: 0 as it was, 1 a size bigger, ... (0 before the needle). */
  size: number;
  /** Layers of wool the spray gave it (0 before the spray; kept after the rollers). */
  layers: number;
  /** A bare sheep with bits of wool left on it (the rollers did not get it all off; that wool is lost). */
  scraps: boolean;
}

/**
 * A block of wool or a can on its way to its store: on the goods belt in front of its line, on the
 * gather belt, or on the short belt to its store.
 */
export interface Level3Good {
  id: number;
  kind: 'wool' | 'cans';
  /** The line it came from. */
  line: number;
  on: 'goods' | 'gather' | 'toStore';
  /** On the gather belt: which piece of it (layout.gather[seg]); -1 elsewhere. */
  seg: number;
  /** Metres along that belt (that piece). */
  s: number;
  /**
   * Held where it is (no room in front of it: the one ahead waits, its store is shut, the belt it goes
   * on to has no room there or it is the other's turn); or, on a goods belt exactly where a machine
   * drops (`layout` dropOn), it waits there to go on the belt (one at most at each drop).
   */
  waiting: boolean;
  /** How many it is (a sheep's wool goes as one block, its cans as one stack; the rules always set it, none = 1). */
  count?: number;
  /** What it counts for once the truck it goes on drives out (wool or cans; a big one bigWorth). */
  worth: number;
  /**
   * A big one: from a sheep the needle's upgrade made bigger (a can) or the spray's made fluffier (a
   * block of wool). Still one thing, drawn bigger; it counts for more. None: not big.
   */
  big?: boolean;
  /**
   * Only for the one in its machine's door (on its goods belt at the drop, waiting): `hop` null
   * while it waits there for room on the belt; else seconds since it set off hopping down (rules
   * time, up to the hop's length, rules.ts hopTimeOf), its landing room on the belt kept free. Once
   * down it has none and the belt carries it from the drop.
   */
  door?: { hop: number | null };
}

/** A line: bought or not, its trays, its claw. */
export interface Level3Line {
  index: number;
  /** Bought (the first is there from the start); a line not bought has nothing on it. */
  built: boolean;
  /** Tray places on it (0 .. slots - 1), and its belt's length, metres. */
  slots: number;
  length: number;
  /** The claw: the lamb it holds (its id; null when none), how far it is with it (0 .. 1), done for this beat. */
  claw: { holding: number | null; done: number; waiting: boolean };
}

export interface Level3Station {
  name: StationName;
  /** Its level (a machine: the whole line's speed; the claws: the lines'). */
  level: number;
  /** Working on something now (a machine: on any line; the claws: any line's). */
  busy: boolean;
  /** How far along it is with it, 0 .. 1 (a machine: the line where it has the most still to do). */
  done: number;
  /** Seconds still to go with what it is on (0 when it has nothing to do; the most of all lines). */
  left: number;
  /** Done (or nothing to do) and waiting for the belts to move on. */
  waiting: boolean;
  /** It cannot go on: the cloning machine with the trough full (the others never are). */
  blocked: boolean;
}

export interface Level3Store {
  name: StoreName;
  count: number;
  cap: number;
  /** False while it is full and waits for the next truck (the trough: while it is full). */
  open: boolean;
  /**
   * The lines stand for it: it is shut, or it filled up and has not had room since for all of its
   * kind on the belts to it and some more (the wool and can stores; the trough: never).
   */
  holds: boolean;
  /** How many of them are big ones (the wool and can stores; none for the trough). */
  bigs?: number;
}

/** A lamb in the trough, on its way along it from where the cloning machine drops them in. */
export interface Level3TroughLamb {
  /** The same id it keeps on the claw and in the trays. */
  id: number;
  /** Metres along the trough from its far end (layout.trough.from) towards the front (see Level3Trough). */
  s: number;
  /**
   * The line whose claw it is for (its place in layout.lines), or -1: none has asked for it yet, it
   * goes on to the trough's end and waits there.
   */
  line: number;
  /** Standing at its line's pick (trough.picks[line]) for that line's claw to take it. */
  waiting: boolean;
  /** That claw has started its round for it (it is in `sheep` too, on 'claw', with the same id); it leaves the trough when the claw shuts on it. */
  taken: boolean;
  /** Standing still behind the one in front of it, or at the trough's end. */
  held: boolean;
}

/**
 * The lambs' trough: one queue of lambs on a moving floor, from where they drop in to its end. All
 * along it in metres from layout.trough.from towards layout.trough.to (a point at `s` is
 * from + (to - from) * s / |to - from|).
 */
export interface Level3Trough {
  /** Where the lambs drop in (out of the pipe), and its end: the pick of the front-most line bought. */
  drop: number;
  end: number;
  /** Metres a second its floor carries them; metres from one lamb's middle to the next one's, at least. */
  speed: number;
  room: number;
  /** Where each line's claw takes its lambs, metres along (every line in the layout, bought or not). */
  picks: number[];
  /** How many lambs fit in it, one behind another from its end back to where they drop in (= stores.pile.cap). */
  cap: number;
  /** The lambs in it, the one furthest along first. */
  lambs: Level3TroughLamb[];
}

/**
 * A truck on its kind's route: 'coming' (driving in), 'queued' (held by the one ahead), 'loading'
 * (standing at its bay), 'leaving' (on round and out, where it sells).
 */
export type TruckPhase = 'coming' | 'queued' | 'loading' | 'leaving';

export interface Level3Truck {
  id: number;
  /** What it takes: wool or cans; it is on layout.routes[kind]. */
  kind: TruckName;
  /** Its size: 1 pickup, 2 open truck, 3 lorry (the size bought when it set off), and its length, metres. */
  size: number;
  long: number;
  phase: TruckPhase;
  /** Metres along its route (at its bay: layout.bays[kind]). */
  s: number;
  /** What it has on it, and how much it can take (things: a big one takes one place too). */
  load: number;
  cap: number;
  /** How many of them are big ones (each one place, like any other). */
  bigs?: number;
  /** Driven out through the gate: what it has on it is counted in (it drives on off the picture). */
  banked?: boolean;
}

/** What a level of an upgrade costs: so many blocks of wool and so many cans, paid together. */
export interface Level3Price {
  wool: number;
  cans: number;
}

export interface Level3Upgrade {
  name: UpgradeName;
  level: number;
  /** The highest level there is. */
  top: number;
  /** What the next level costs (null at the top). */
  price: Level3Price | null;
  /** In the shop yet (some come only once others are at their top: src/level3/upgrades.ts OPENS_AFTER). */
  open: boolean;
}

/** Where the lines are held up, if they are: a full store (every line waits for its truck). */
export interface Level3Stop {
  at: StoreName;
  why: 'full';
}

/**
 * A line held up because what one of its machines has made has no room where it drops on the goods
 * belt: all the lines stand until it can drop, as they do for a full store. `at` is where the queue
 * in front of it begins: on the goods belt itself, at its end waiting to get on the gather belt
 * (`seg`: the piece it joins), at the gather belt's end waiting for the belt to a store (`kind`), or
 * at a store that is shut (`kind`).
 */
export interface Level3Jam {
  line: number;
  machine: 'rollers' | 'canner';
  /** Metres along the line's goods belt where it drops. */
  s: number;
  at: 'goods' | 'gather' | 'toStore' | 'store';
  /** The gather belt's piece (`at` gather), else -1. */
  seg: number;
  /** The belt to a store or the store (`at` toStore / store), else null. */
  kind: 'wool' | 'cans' | null;
}

/** The beat all the lines go in together: they move on by one tray, then stand while the heads work. */
export interface Level3Beat {
  phase: 'work' | 'move';
  /** How far along the move is, 0 .. 1 (0 while they stand). */
  move: number;
  /**
   * The one the others wait for: while they stand, the station with the most still to do (null
   * when all are done); while they move, the one that was last done in the beat before.
   */
  slowest: StationName | null;
  /** How long the last whole beat took, seconds (0 before the first). */
  last: number;
  /** Of that, seconds they stood only for a full store, all the heads done. */
  held: number;
  /** Beats so far. */
  count: number;
}

export interface Level3State {
  /** Seconds the lines have run. */
  time: number;
  /** Every line in the layout, bought or not. */
  lines: Level3Line[];
  sheep: Level3Sheep[];
  /** Wool and cans on their way to the stores. */
  goods: Level3Good[];
  stations: Record<StationName, Level3Station>;
  stores: Record<StoreName, Level3Store>;
  /** The lambs' trough, lamb by lamb (stores.pile has how many and how many fit). */
  trough: Level3Trough;
  /** The trucks on their routes now. */
  trucks: Level3Truck[];
  /** The whole line's speed: its level (1 .. 3) and what the belts' and machines' seconds are multiplied by. */
  speed: { level: number; pace: number };
  /**
   * What the player has: blocks of wool and cans (there is no money on this level). They go up
   * only as a truck drives out with them on it (a big one counts for more), and down as
   * upgrades are paid for.
   */
  bank: { wool: number; cans: number };
  upgrades: Record<UpgradeName, Level3Upgrade>;
  /** Every upgrade is at its top level: nothing is left to buy. */
  allTop: boolean;
  /** What the last "?" upgrade costs (it comes once allTop; only its price is kept here). */
  ask: Level3Price;
  /** Where the lines are held up now, or null when it all flows. */
  stop: Level3Stop | null;
  /** Lines held up because a goods belt has no room (none while it all flows). */
  jams: Level3Jam[];
  beat: Level3Beat;
  /** The trays are `pitch` m apart on every line; each belt has moved `beltShift` m so far. */
  pitch: number;
  beltShift: number;
}

/** Nothing running (what the state is on a page that is not the third level). */
export function emptyState(): Level3State {
  const station = (name: StationName): Level3Station => ({ name, level: 1, busy: false, done: 0, left: 0, waiting: false, blocked: false });
  const store = (name: StoreName): Level3Store => ({ name, count: 0, cap: 0, open: true, holds: false });
  const upgrade = (name: UpgradeName): Level3Upgrade => ({ name, level: 1, top: 1, price: null, open: true });
  return {
    time: 0,
    lines: [],
    sheep: [],
    goods: [],
    stations: Object.fromEntries(STATIONS.map((n) => [n, station(n)])) as Record<StationName, Level3Station>,
    stores: Object.fromEntries(STORES.map((n) => [n, store(n)])) as Record<StoreName, Level3Store>,
    trough: { drop: 0, end: 0, speed: 0, room: 0, picks: [], cap: 0, lambs: [] },
    trucks: [],
    speed: { level: 1, pace: 1 },
    bank: { wool: 0, cans: 0 },
    upgrades: Object.fromEntries(UPGRADES.map((n) => [n, upgrade(n)])) as Record<UpgradeName, Level3Upgrade>,
    allTop: false,
    ask: { wool: 0, cans: 0 },
    stop: null,
    jams: [],
    beat: { phase: 'work', move: 0, slowest: null, last: 0, held: 0, count: 0 },
    pitch: 0,
    beltShift: 0,
  };
}

let source: (() => Level3State) | null = null;

/** The rules say where the state comes from (./index.ts, on ?dev=level3). */
export function provideLevel3State(read: (() => Level3State) | null): void {
  source = read;
}

/** The lines now (none when no rules are running). */
export function level3State(): Level3State {
  return source ? source() : emptyState();
}

/**
 * Is every upgrade of the third level's line bought to its top (nothing left in the shop)? Read
 * only; false when no rules are running.
 */
export function level3AllTop(): boolean {
  return source ? source().allTop : false;
}

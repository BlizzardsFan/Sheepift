// The third level's lines, as rules only (no three.js, no DOM; tests/level3-*.test.ts): the
// cloning machine drops lambs in the trough, whose floor carries them along it in one queue; on
// every line a claw lifts them one by one, from its own spot on the trough, into the
// trays; the belt takes each sheep to the needle (a lamb grows big), the spray (its wool bursts
// out), the rollers (squeezed through, it comes out bare; its wool, pressed into blocks, drops on
// the goods belt in front of the line) and the canning machine (out come cans, on the goods belt
// too). The goods belts end on the gather belt (one or more pieces, all running to one spot); there
// the wool and the cans part, each on to its store. Trucks of each kind come along their own one-way
// route, queue, are loaded at the bay by their store, and drive on out (through one gate). There is
// no money on this level: what a truck has on it is counted in (so many blocks of wool, so many
// cans; a big one two) only as it drives out, and upgrades are paid for with wool and cans.
//
// All the lines go in one beat. Their trays are `pitch` metres apart, one sheep in each. They move
// on by one tray, then stand; each machine works on the sheep in front of it, on every line at
// once, and each claw sets a lamb in its line's empty first tray; when the slowest is done they move
// on again. The whole line's speed makes all of that quicker together. A store that fills up takes
// nothing more until the next truck stops at its bay; what comes for it waits on the belts, and
// the lines stand only once that reaches a machine's door (below). The cloning
// machine stops while the trough is full back to where the lambs drop in; a claw whose lamb has not
// come along the trough yet lets its first tray go empty. The goods belts, the gather belt and the
// belts to the stores hold only so much: a thing waits where it is while there is no room in front of it. What is on
// a goods belt never makes way for a machine: the rollers' wool and the canning machine's cans wait
// in its door (one place) and hop down where they drop once there is room; a machine whose next
// sheep is done while its door is still taken keeps it until there is, so all the lines stand, as
// for a full store. Where a goods belt comes on to the gather belt, and where the gather belt's pieces come
// together, they take turns.
import type { Tune } from '../config/tune';
import type { GameEvents } from '../game/bus';
import type {
  Level3Good,
  Level3Jam,
  Level3Line,
  Level3Sheep,
  Level3State,
  Level3Station,
  Level3Store,
  Level3Trough,
  Level3Truck,
  SheepForm,
  StationName,
  StoreName,
  TruckName,
  TruckPhase,
  UpgradeName,
} from './api';
import { STATIONS, STORES, TRUCKS, UPGRADES } from './api';
import { clawPick } from './claw-path';
import { BELT_MACHINES, dropOn, joinOn, routeAt, routeLength } from './layout';
import type { BeltMachine, Level3Layout, Pt } from './layout';
import { goodHalf } from './goods-size';
import { LEVELS, OPENS_AFTER, tableFromTune, truckEveryBySize } from './upgrades';
import type { Price, UpgradeTable } from './upgrades';

export interface LineNumbers {
  table: UpgradeTable;
  /** Metres between two trays on a line. */
  pitch: number;
  /** The goods belts: metres free between two things, half a thing's length, metres a second (the gather belt too). */
  gap: number;
  halfGood: number;
  /**
   * How big the goods are drawn (../scene/cargo.ts): the can's own size, and a stack's scale. Two
   * things on a belt are never nearer than half of each one's length as drawn, put together.
   */
  canSize: number;
  stackScale: number;
  /** Seconds a can or block takes to hop from its machine's door down onto the goods belt (the canning machine's hop, as it is drawn). */
  hopTime: number;
  /** How far short of the gather belt's middle a goods belt's first thing waits for its turn (at least a thing's room); metres a second it is pushed on then. */
  joinBack: number;
  joinSpeed: number;
  /** Metres a second on the belts to the stores (the wool and the cans share their first stretch). */
  storeSpeed: number;
  /** The wool's own belt past where the goods part (m/s). */
  woolStoreSpeed: number;
  goodsSpeed: number;
  /** Metres a second on the gather belt and the belts to the stores (they carry what all the lines make). */
  gatherSpeed: number;
  /** Things the gather belt and the belts to the stores may hold (0: no limit). */
  gatherCap: number;
  /** What one block of wool, one can and a big one of either count for when their truck drives out. */
  woolWorth: number;
  canWorth: number;
  bigWorth: number;
  /** How much bigger a big block of wool and a big can are drawn (the belts keep that much more room round them). */
  bigBy: { wool: number; cans: number };
  /** Blocks of wool a layer, and more a layer and more cans for each size bigger. */
  woolPerLayer: number;
  doseWool: number;
  doseCans: number;
  /** The trough: metres a second its floor carries the lambs, from one lamb's middle to the next, where they drop in. */
  troughSpeed: number;
  lambRoom: number;
  troughIn: number;
  /** Lambs in the trough when the lines start, lined up back from its end. */
  troughStart: number;
  /** The share of a claw's round when it has shut on its lamb (and takes it out of the trough). */
  clawGrab: number;
  /** The trucks: metres a second, metres kept clear of the one ahead, how many of a kind may wait for its bay. */
  truckSpeed: number;
  truckRoom: number;
  truckMost: number;
  truckLoad: number;
  /** How long the lines may go again for a moment and still be told standing for a full store (seconds; see toldFor). */
  stopShowGo: number;
  /** Half the map's size across and front to back: a truck whose front is not past it has not come in yet. */
  edge: { x: number; z: number };
}

/** How long a hop from a door down onto the goods belt takes: the canning machine's hop as it is drawn (its crouch and its flight), or HOP_TIME where the tune has no such numbers. */
export function hopTimeOf(tune: Tune): number {
  try {
    const at = (k: string): number => tune.get(`level3actCanner.${k}` as 'level3actCanner.outFrom') as number;
    return Math.max(0, at('hopPre') + at('hopFly'));
  } catch {
    return HOP_TIME;
  }
}

export function numbersFromTune(tune: Tune): LineNumbers {
  const n = (k: string): number => tune.get(`level3.${k}` as 'level3.width') as number;
  return {
    table: tableFromTune(tune),
    pitch: n('pitch'),
    gap: n('gap'),
    halfGood: n('halfGood'),
    canSize: tune.get('level3scene.canSize'),
    stackScale: n('stackScale'),
    hopTime: hopTimeOf(tune),
    joinBack: n('joinBack'),
    joinSpeed: n('joinSpeed'),
    storeSpeed: n('storeSpeed'),
    woolStoreSpeed: n('woolStoreSpeed'),
    goodsSpeed: n('goodsSpeed'),
    gatherSpeed: n('gatherSpeed'),
    gatherCap: Math.max(0, Math.round(n('gatherCap'))),
    woolWorth: n('woolWorth'),
    canWorth: n('canWorth'),
    bigWorth: n('bigWorth'),
    bigBy: { wool: Math.max(1, n('bigWoolBy')), cans: Math.max(1, n('bigCanBy')) },
    woolPerLayer: n('woolPerLayer'),
    doseWool: n('doseWool'),
    doseCans: n('doseCans'),
    troughSpeed: tune.get('level3scene.troughSpeed'),
    lambRoom: n('lambRoom'),
    troughIn: n('troughIn'),
    troughStart: Math.max(0, Math.round(n('troughStart'))),
    clawGrab: Math.max(0, Math.min(1, n('clawGrab'))),
    truckSpeed: n('truckSpeed'),
    truckRoom: n('truckRoom'),
    truckMost: Math.max(1, Math.round(n('truckMost'))),
    truckLoad: n('truckLoad'),
    stopShowGo: Math.max(0, n('stopShowGo')),
    edge: { x: n('width') / 2, z: n('depth') / 2 },
  };
}

type Emit = <K extends keyof GameEvents>(type: K, e: GameEvents[K]) => void;

export interface LineDeps {
  layout: () => Level3Layout;
  /** Read once, when the lines are made (the belts' lengths and the tray places come from it). */
  num: () => LineNumbers;
  emit?: Emit;
}

/** Counted since the lines began. */
export interface LineMade {
  lambs: number;
  cans: number;
  wool: number;
  /** All that the trucks have counted in as they drove out (a big one two). */
  banked: { wool: number; cans: number };
}

export interface Line {
  step(dt: number): void;
  state(): Level3State;
  readonly made: LineMade;
  level(name: UpgradeName): number;
  /** Put an upgrade at a level without paying (tests, the panel). */
  set(name: UpgradeName, level: number): void;
  /** What its next level costs, or null at the top. */
  price(name: UpgradeName): Price | null;
  /** Pay for its next level; false (nothing changes) at the top or without enough wool and enough cans. */
  buy(name: UpgradeName): boolean;
  /** Set how much wool and how many cans the player has. */
  setBank(wool: number, cans: number): void;
  /** Every upgrade at its top level (nothing left to buy). */
  allTop(): boolean;
  /**
   * Top each store up with what the line would have kept by the time the page opens: enough for
   * the truck at its bay (or, with none there yet, the first one coming) to fill up, never so much
   * that the store is full.
   */
  stock(): void;
  /**
   * Put up to `n` more of a kind in its store as if the line had made them (the developer tools
   * only; never past its room): it shuts when that fills it, as when the line fills it.
   */
  fill(kind: 'wool' | 'cans', n: number): void;
}

interface Lamb {
  id: number;
  /** Metres along the trough from its far end. */
  s: number;
  /** The line whose claw asked for it (-1: none yet). */
  line: number;
  /** That claw has started its round for it; standing at its pick; standing still short of where it goes. */
  taken: boolean;
  waiting: boolean;
  held: boolean;
}

interface Sheep {
  id: number;
  form: SheepForm;
  /** Sizes bigger the needle's dose made it, layers of wool the spray gave it, wool left on it by the rollers. */
  size: number;
  layers: number;
  scraps: boolean;
  /** How far the machine it is at is with it, 0 .. 1. */
  work: number;
}

/** A machine on a line, and what it is doing this beat. */
interface Work {
  machine: BeltMachine;
  /** The tray place it stands at, and where on the goods belt what comes out of it drops. */
  slot: number;
  drop: number;
  /** This beat: started on a sheep, seconds in, seconds it needs, done with it. */
  on: boolean;
  t: number;
  need: number;
  done: boolean;
  /** Done with its sheep, but the last thing it made still waits where it drops: it keeps this one. */
  held: boolean;
}

interface Good {
  id: number;
  kind: 'wool' | 'cans';
  line: number;
  s: number;
  /** How many blocks of wool or cans it is (one sheep's), and what all of them count for once their truck drives out. */
  count: number;
  worth: number;
  /** From a sheep the needle's (a can) or the spray's (wool) upgrade made bigger: drawn bigger, counts bigWorth. */
  big: boolean;
  waiting: boolean;
}

/** One thing in a store or on a truck: what it counts for, and whether it is a big one. */
interface Piece {
  worth: number;
  big: boolean;
}

interface Run {
  index: number;
  built: boolean;
  slots: number;
  length: number;
  trays: (Sheep | null)[];
  machines: Work[];
  /** Its claw: the lamb in hand, seconds into its round, a lamb owed to this beat's first tray, when it last asked the trough for a lamb (the line's clock). */
  claw: { holding: Sheep | null; t: number; owes: boolean; asked: number };
  /** On the goods belt, the one furthest along first. */
  goods: Good[];
  /**
   * Where things drop on the goods belt, and what waits in its machine's door to go on (one at
   * most). What comes along the belt never makes way for it: it waits in the door till there is a
   * thing's room at the drop for as long as it takes to hop down (`hop`: null while it waits, else
   * seconds since it set off), and that room stays free for it meanwhile.
   */
  chutes: { drop: number; waits: Good | null; hop: number | null }[];
  goodsLength: number;
  /**
   * Where its goods belt joins the gather belt: which piece of it, metres along that; and whose
   * turn it is there (`side`: this goods belt's, `main`: what comes along the gather belt).
   */
  join: { seg: number; s: number; turn: 'side' | 'main' };
}

interface Store {
  goods: Piece[];
  /** How many of them are big ones. */
  bigs: number;
  /** It takes things (it shuts once full, till a truck stops at its bay). */
  open: boolean;
}

interface Truck {
  id: number;
  kind: TruckName;
  size: number;
  long: number;
  phase: TruckPhase;
  /** Metres along its route. */
  s: number;
  /** Seconds towards the next thing it takes on. */
  timer: number;
  load: Piece[];
  /** How many of them are big ones. */
  bigs: number;
  /** What it has on it has been counted in (it has driven out through the gate). */
  banked: boolean;
}

/** How far a machine that keeps what it made (for want of room on its goods belt) tells it is with its sheep. */
const HELD_WORK = 0.99;
/** Seconds a can or block takes to hop from its machine's door down onto the goods belt when the tune has no number for it (the canning machine's hop). */
const HOP_TIME = 0.267;

/** What each machine wants under it, and what it makes of it. */
const TAKES: Record<BeltMachine, SheepForm> = { needle: 'lamb', spray: 'big', rollers: 'fluffy', canner: 'bare' };
const BECOMES: Record<'needle' | 'spray' | 'rollers', SheepForm> = { needle: 'big', spray: 'fluffy', rollers: 'bare' };

/** The wool on a sheep (`all`, blocks) and what the rollers get off it (`out`; the rest is left on it and lost). */
export function woolOf(layers: number, size: number, perLayer: number, dose: number, left: number): { all: number; out: number } {
  const all = Math.max(1, layers) * (perLayer + dose * size);
  return { all, out: Math.max(1, Math.round(all * (1 - left))) };
}

/** Cans out of a sheep: so many each, and more for each size bigger. */
export function cansOf(each: number, size: number, dose: number): number {
  return Math.max(1, Math.round(each + dose * size));
}

/**
 * Run new lines on until they look as if they had always been going: until the belts have moved
 * on as many times as a line has tray places, then `more` seconds, then on until no truck is on
 * its way out (in steps of `dt`; at most `most` seconds); then the stores hold enough for the
 * first trucks to fill up and go (stock).
 * Returns the seconds it ran.
 */
export function warmUp(line: Line, more: number, dt = 0.05, most = 1200): number {
  const slots = Math.max(0, ...line.state().lines.map((l) => l.slots));
  let t = 0;
  while (t < most && line.state().beat.count < slots) {
    line.step(dt);
    t += dt;
  }
  for (let left = more; left > 1e-9; left -= dt) {
    line.step(Math.min(dt, left));
    t += Math.min(dt, left);
  }
  // (and until no truck is on its way out: what they count in is the warming up's, not kept either)
  while (t < most && line.state().trucks.some((tr) => tr.phase === 'leaving')) {
    line.step(dt);
    t += dt;
  }
  line.stock();
  return t;
}

/** Which tray place a spot `at` metres along a belt is nearest, kept off the first (the claw's). */
export function slotOf(at: number, pitch: number, slots: number): number {
  return Math.max(1, Math.min(slots - 1, Math.round(at / pitch)));
}

/** How far along a route it first comes within (hx, hz) of the middle of the map (0: it starts there; its length: never). */
export function edgeAlong(route: readonly { x: number; z: number }[], hx: number, hz: number): number {
  const inside = (x: number, z: number): boolean => Math.abs(x) <= hx + 1e-9 && Math.abs(z) <= hz + 1e-9;
  let s0 = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (i === 1 && inside(a.x, a.z)) return 0;
    let best = Infinity;
    const tryAt = (k: number): void => {
      if (k >= 0 && k <= 1 && inside(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) best = Math.min(best, k);
    };
    if (b.x !== a.x) for (const x of [-hx, hx]) tryAt((x - a.x) / (b.x - a.x));
    if (b.z !== a.z) for (const z of [-hz, hz]) tryAt((z - a.z) / (b.z - a.z));
    if (inside(b.x, b.z)) best = Math.min(best, 1);
    if (best < Infinity) return s0 + best * len;
    s0 += len;
  }
  return s0;
}

export function createLine(deps: LineDeps): Line {
  const emit: Emit = deps.emit ?? (() => {});
  const levels = Object.fromEntries(UPGRADES.map((u) => [u, 1])) as Record<UpgradeName, number>;
  let time = 0;
  let nextId = 1;
  /** What the player has: blocks of wool and cans counted in by the trucks, less what was paid. */
  const bank = { wool: 0, cans: 0 };
  const made: LineMade = { lambs: 0, cans: 0, wool: 0, banked: { wool: 0, cans: 0 } };

  const layout = deps.layout();
  const first = deps.num();
  const pitch = first.pitch;
  const gatherLength = layout.gather.map(routeLength);
  const toStoreLength = { wool: routeLength(layout.toStore.wool), cans: routeLength(layout.toStore.cans) };
  /** How far along the belts to the stores the goods part (the end of the stretch both share). */
  const partAt = Math.hypot(layout.toStore.wool[1].x - layout.toStore.wool[0].x, layout.toStore.wool[1].z - layout.toStore.wool[0].z);

  const runs: Run[] = layout.lines.map((ll, index) => {
    const length = routeLength(ll.belt);
    /** Tray places: 0 at the start, the last one at (or just short of) the end. */
    const slots = Math.max(2, Math.floor(length / pitch + 1e-6) + 1);
    const machines: Work[] = BELT_MACHINES.map((machine) => ({ machine, slot: slotOf(ll.machines[machine], pitch, slots), drop: dropOn(ll, machine), on: false, t: 0, need: 0, done: false, held: false }));
    const drops = [...new Set(machines.filter((h) => h.machine === 'rollers' || h.machine === 'canner').map((h) => h.drop))];
    return {
      index,
      built: index < first.table.lines[0],
      slots,
      length,
      trays: Array.from({ length: slots }, () => null),
      machines,
      claw: { holding: null, t: 0, owes: false, asked: 0 },
      goods: [],
      chutes: drops.map((drop) => ({ drop, waits: null, hop: null })),
      goodsLength: routeLength(ll.goods),
      join: { ...joinOn(layout, ll), turn: 'side' },
    };
  });

  /** The lambs in the trough, the one furthest along first. */
  const trough: Lamb[] = [];
  /** The trough's line: its length and where each line's claw takes from on it (metres from its far end). */
  const troughLong = Math.hypot(layout.trough.to.x - layout.trough.from.x, layout.trough.to.z - layout.trough.from.z);
  const alongTrough = (p: { x: number; z: number }): number => {
    const { from, to } = layout.trough;
    const k = ((p.x - from.x) * (to.x - from.x) + (p.z - from.z) * (to.z - from.z)) / Math.max(1e-9, troughLong);
    return Math.max(0, Math.min(troughLong, k));
  };
  // (where they drop in and the room between two are read once, when the lines are made; no pick
  // nearer where they drop in than a lamb's room: one waiting there would keep the next from
  // dropping in)
  const troughIn = first.troughIn;
  const lambRoom = first.lambRoom;
  const picks = layout.lines.map((_, i) => Math.max(troughIn + lambRoom, alongTrough(clawPick(layout, i))));
  /** On each piece of the gather belt, and on each kind's belt to its store (furthest along first). */
  const gather: Good[][] = layout.gather.map(() => []);
  const toStore: Record<'wool' | 'cans', Good[]> = { wool: [], cans: [] };
  const stores: Record<'wool' | 'cans', Store> = { wool: { goods: [], bigs: 0, open: true }, cans: { goods: [], bigs: 0, open: true } };
  /** On their routes. */
  const trucks: Truck[] = [];
  /** Seconds since a truck of each kind last set off (the first ones set off at once). */
  const sinceTruck: Record<TruckName, number> = { wool: Infinity, cans: Infinity };
  const routeLong = { wool: routeLength(layout.routes.wool), cans: routeLength(layout.routes.cans) };
  /**
   * Where each route leaves the map on the way out (the last time it crosses the map's edge, through
   * the gate): metres along it, and the spot. A truck going out is counted in as it gets there.
   */
  const outAlong = Object.fromEntries(TRUCKS.map((kind) => [kind, routeLong[kind] - edgeAlong([...layout.routes[kind]].reverse(), first.edge.x, first.edge.z)])) as Record<TruckName, number>;
  const offMap = Object.fromEntries(
    TRUCKS.map((kind) => {
      const p = routeAt(layout.routes[kind], outAlong[kind]);
      return [kind, { x: p.x, z: p.z }];
    }),
  ) as Record<TruckName, { x: number; z: number }>;
  /** A truck of the size just bought is to set off at once, however many wait already. */
  const fresh: Record<TruckName, boolean> = { wool: false, cans: false };
  /** The cloning machine: seconds towards its next drop, lambs made that wait for room where they drop in. */
  const clone = { t: 0, ready: 0, blocked: false };
  const beat = { phase: 'work' as 'work' | 'move', t: 0, beatT: 0, heldT: 0, last: 0, lastHeld: 0, count: 0, slowest: null as StationName | null, lastBy: null as StationName | null };
  let shift = 0;
  /** The line whose claw takes from the trough first this beat (it goes round, so the gaps go round too). */
  let firstClaw = 0;

  const num = deps.num;
  const built = (): Run[] => runs.filter((r) => r.built);
  const lineCount = (): number => num().table.lines[levels.lines - 1];
  /** The whole line's speed now: what the machines', the claws' and the belts' seconds are multiplied by. */
  const pace = (): number => num().table.speed[levels.speed - 1];
  const shiftTime = (): number => num().table.shiftTime * pace();
  const clawTime = (): number => num().table.clawTime * pace();
  const storeCap = (s: 'wool' | 'cans'): number => (s === 'wool' ? num().table.woolStore[levels.woolStore - 1].cap : num().table.canStore[levels.canStore - 1].cap);
  const truckCap = (kind: TruckName, size: number): number => num().table.truckSize[size - 1][kind];

  /**
   * Do the lines stand for this store: only when the way out is really blocked. A full store takes
   * nothing more; what comes for it waits on the belts in the order it came, back along the gather
   * belt to the goods belts, and only once a machine's door is still taken when it is done with its
   * sheep (jammed) do the lines stand; they stand for this store then if it is the full one. They
   * go again as soon as a door is free: no store holds them any longer than that (a truck that
   * takes a few lets a few on, and the lines go on as far as that lets them).
   */
  const standsFor = (kind: 'wool' | 'cans'): boolean => {
    if (!jammed()) return false;
    const st = stores[kind];
    return !st.open || st.goods.length >= storeCap(kind);
  };

  /**
   * When the lines last stood for each store (as at the end of the last step). Told (state: stop,
   * a store's holds) while they stand for it, and while they have gone again for less than
   * stopShowGo s since: a truck that takes a few lets them go one tray on and stand again, and the
   * bubble over the store and the lines' stopping sound would come and go with every one.
   */
  const stoodFor: Record<'wool' | 'cans', number> = { wool: -Infinity, cans: -Infinity };
  const trackStores = (): void => {
    for (const kind of ['wool', 'cans'] as const) if (standsFor(kind)) stoodFor[kind] = time;
  };
  const toldFor = (kind: 'wool' | 'cans'): boolean => standsFor(kind) || time - stoodFor[kind] < num().stopShowGo - 1e-9;

  /** A full store shuts: it takes nothing more till a truck stops at its bay (or it is made bigger). */
  const shut = (st: Store): void => {
    st.open = false;
  };

  /** A truck of this kind stands at its bay with room on it. */
  const loadingInto = (kind: TruckName): boolean => trucks.some((t) => t.kind === kind && t.phase === 'loading' && t.load.length < truckCap(kind, t.size));

  /**
   * Put a block or a stack in a store, each of the things in it counted on its own; it shuts when
   * that fills it (the last one may take it a few over its size).
   */
  const putIn = (name: 'wool' | 'cans', g: Good): boolean => {
    const st = stores[name];
    if (!st.open || st.goods.length >= storeCap(name)) return false;
    for (let i = 0; i < g.count; i++) st.goods.push({ worth: g.worth / g.count, big: g.big });
    if (g.big) st.bigs += g.count;
    // (not while a truck at the bay takes from it: it is emptied faster than it fills, and the
    // lines would stop and start again with each thing loaded)
    if (st.goods.length >= storeCap(name) && !loadingInto(name)) shut(st);
    emit('level3:store', { store: name, count: st.goods.length });
    return true;
  };

  // ----- the cloning machine and the trough (they go by themselves, not in the beat)
  /** Where the trough ends now: the pick of the front-most line bought; where the lambs drop in. */
  const troughEnd = (): number => Math.max(troughIn, ...built().map((r) => picks[r.index]));
  /** How many it holds: as many as fit back from its end to where they drop in. */
  const troughCap = (): number => Math.floor((troughEnd() - troughIn) / Math.max(1e-6, lambRoom) + 1e-6) + 1;
  /** Room where they drop in for one more (the last one in has gone a lamb's room on). */
  const roomIn = (): boolean => {
    const last = trough[trough.length - 1];
    return !last || last.s >= troughIn + lambRoom - 1e-6;
  };

  const stepClone = (dt: number): void => {
    const n = num();
    const lv = n.table.clone[levels.clone - 1];
    if (clone.ready === 0) {
      clone.t += dt;
      if (clone.t >= lv.every) {
        clone.ready = lv.batch;
        clone.t = Math.min(clone.t - lv.every, lv.every);
      }
    }
    // (one at a time, each as soon as the one before has gone a lamb's room on)
    let count = 0;
    while (clone.ready > 0 && roomIn()) {
      trough.push({ id: nextId++, s: troughIn, line: -1, taken: false, waiting: false, held: false });
      clone.ready--;
      count++;
    }
    clone.blocked = clone.ready > 0;
    if (count > 0) {
      made.lambs += count;
      emit('level3:made', { count });
    }
  };

  /**
   * The trough's floor carries every lamb on towards the front at troughSpeed, keeping lambRoom
   * behind the one in front of it. Each claw asks for its next lamb as soon as it has none coming
   * (it has shut on the one before, or has had none): the furthest along of those no claw has
   * asked for that have not passed its pick yet; the line that got its last one longest ago asks
   * first, so the front lines are not left for the back ones. That lamb stops at that pick and
   * waits there for the claw; the others go on by. Lambs are all alike, so the ones asked for are
   * always matched to the picks in order (the one furthest along to the pick furthest on): none
   * stands in the way of one going further; and while its claw is still busy, one that waits at a
   * pick lets the one that comes up behind it wait there in its place and goes on, so it holds up
   * no others for long. A lamb no claw has asked for goes to the trough's end
   * (the front-most line's pick) and waits there, the ones after it behind it.
   */
  const stepTrough = (dt: number): void => {
    const n = num();
    const asked = new Set(trough.filter((l) => l.line >= 0).map((l) => l.line));
    const asking = runs.filter((r) => r.built && !asked.has(r.index)).sort((a, b) => a.claw.asked - b.claw.asked || a.index - b.index);
    for (const r of asking) {
      const lamb = trough.find((l) => l.line < 0 && l.s <= picks[r.index] + 1e-6);
      if (!lamb) continue;
      lamb.line = r.index;
      r.claw.asked = time;
    }
    // (in trough order, furthest along first; so are the lines asked for, by their picks)
    const free = trough.filter((l) => l.line >= 0 && !l.taken);
    const lines = free.map((l) => l.line).sort((a, b) => picks[b] - picks[a] || b - a);
    free.forEach((l, i) => (l.line = lines[i]));
    // one that waits at its pick for a claw still busy with the lamb before goes on and lets the one
    // behind it wait there instead (it would stand in the way of all that comes after it), unless
    // it could not go on anyway
    const end = troughEnd();
    for (let i = 0; i < trough.length - 1; i++) {
      const l = trough[i];
      const next = trough[i + 1];
      if (l.line < 0 || l.taken || !l.waiting || runs[l.line].claw.holding === null) continue;
      if (next.line >= 0 || next.s < l.s - lambRoom - 1e-6) continue;
      const ahead = i > 0 ? trough[i - 1].s : Infinity;
      if (l.s >= end - 1e-6 || ahead < l.s + lambRoom + 1e-6) continue;
      next.line = l.line;
      l.line = -1;
    }
    const move = n.troughSpeed * dt;
    let ahead: Lamb | null = null;
    for (const l of trough) {
      let limit = l.line >= 0 ? picks[l.line] : end;
      if (ahead) limit = Math.min(limit, ahead.s - lambRoom);
      const was = l.s;
      l.s = Math.max(l.s, Math.min(l.s + move, limit));
      l.waiting = l.line >= 0 && l.s >= picks[l.line] - 1e-6;
      l.held = !l.waiting && l.s - was < move * 0.5;
      ahead = l;
    }
  };

  // ----- the claws: each starts its round when the lamb it asked for stands at its pick (it leaves
  // the trough when the claw shuts on it), and sets it in its line's empty first tray while the
  // belts stand
  const stepClaws = (dt: number): void => {
    const round = clawTime();
    // (when in its round a claw's fingers have shut on the lamb: tune level3.clawGrab)
    const grab = num().clawGrab * round;
    for (let k = 0; k < runs.length; k++) {
      const r = runs[(firstClaw + k) % runs.length];
      if (!r.built) continue;
      const c = r.claw;
      if (c.holding === null) {
        const lamb = trough.find((l) => l.line === r.index && l.waiting && !l.taken);
        if (!lamb) continue;
        lamb.taken = true;
        c.holding = { id: lamb.id, form: 'lamb', size: 0, layers: 0, scraps: false, work: 0 };
        c.t = 0;
        emit('level3:pick', { id: c.holding.id, line: r.index });
        continue;
      }
      c.t = Math.min(c.t + dt, round);
      if (c.t >= grab - 1e-9) {
        const id = c.holding.id;
        const at = trough.findIndex((l) => l.id === id);
        if (at >= 0) trough.splice(at, 1);
      }
      if (c.t < round) continue;
      // (with a lamb ready it waits for the belts to stand with its first tray empty)
      if (beat.phase !== 'work' || r.trays[0] !== null) continue;
      r.trays[0] = c.holding;
      c.holding = null;
      c.t = 0;
      emit('level3:put', { id: r.trays[0].id, line: r.index });
    }
  };

  /**
   * Is a claw done for this beat: its first tray has a lamb in it, or it had none in hand when the
   * belts stopped (then the tray goes empty; a lamb it gets now may still go in if it is quick).
   */
  const clawReady = (r: Run): boolean => r.trays[0] !== null || !r.claw.owes;

  /** Some machine keeps what it made for want of room on its goods belt (then no line moves on). */
  const jammed = (): boolean => built().some((r) => r.machines.some((h) => h.held));

  /** Start the machine on the sheep in front of it, if it is one for it (once a beat). */
  const startWork = (r: Run, h: Work): void => {
    if (h.on || h.done) return;
    const th = r.trays[h.slot];
    if (th === null || th.form !== TAKES[h.machine]) return;
    h.on = true;
    h.t = 0;
    h.need = num().table.time[h.machine] * pace();
    emit('level3:in', { station: h.machine, id: th.id, line: r.index });
  };

  /** Metres a thing takes on a belt, with the room kept free in front of it. */
  const room = (): number => 2 * num().halfGood + num().gap;

  const chuteOf = (r: Run, h: Work): Run['chutes'][number] | undefined => r.chutes.find((c) => c.drop === h.drop);

  /** How big the goods are drawn (read again each step: it is wanted for every two things on a belt). */
  const drawn = { canSize: first.canSize, stackScale: first.stackScale, bigBy: first.bigBy };
  /** Half a thing's length along its belt, as it is drawn (every one stackScale of its size, on its own or in a stack). */
  const halfOf = (g: Pick<Good, 'kind' | 'count' | 'big'>): number => goodHalf(g.kind, g.count, drawn.canSize, drawn.stackScale) * (g.big ? drawn.bigBy[g.kind] : 1);
  /** Centre to centre, how near two things on a belt may be: a thing's room, or more if they are drawn longer. */
  const spaced = (a: Pick<Good, 'kind' | 'count' | 'big'>, b: Pick<Good, 'kind' | 'count' | 'big'>, room: number): number => Math.max(room, halfOf(a) + halfOf(b));

  /**
   * May what waits in a door set off down onto the belt now: nothing on the belt is within a
   * thing's room of the drop, and nothing coming along at the belt's speed gets that near it before
   * it is down (`hop` s). What is on the belt never stops or slows for it.
   */
  const clearToHop = (r: Run, c: Run['chutes'][number], it: Good, hop: number): boolean =>
    r.goods.every((g) => (g.s >= c.drop ? g.s - c.drop : c.drop - (g.s + num().goodsSpeed * hop)) >= spaced(g, it, room()) - 1e-9);

  /** The machine is done with a sheep: it changes, or (the canning machine) it is cans now. */
  const finish = (r: Run, h: Work, th: Sheep): void => {
    const n = num();
    const sp = n.table.special;
    th.work = 0;
    // (a sheep gives one block of wool and one can, each worth all it gives of that kind;
    // it waits in the door until there is room on the belt, and nothing else waits there: stepWork
    // saw to that)
    const chute = chuteOf(r, h);
    const drop = (kind: 'wool' | 'cans', count: number, each: number, big: boolean): void => {
      const g: Good = { id: nextId++, kind, line: r.index, s: h.drop, count, worth: count * each, big, waiting: true };
      if (chute) chute.waits = g;
      emit('level3:item', { station: h.machine, kind: kind === 'cans' ? 'can' : 'wool', id: g.id, line: r.index, count, big });
    };
    emit('level3:out', { station: h.machine, id: th.id });
    if (h.machine === 'canner') {
      // (one can a sheep, always: canWorth, or a big one, bigWorth, from a sheep the needle made bigger)
      const big = th.size > 0;
      drop('cans', 1, big ? n.bigWorth : n.canWorth, big);
      made.cans += 1;
      r.trays[h.slot] = null;
      return;
    }
    if (h.machine === 'needle') th.size = sp.needleDose[levels.needleDose - 1];
    if (h.machine === 'spray') th.layers = sp.sprayThick[levels.sprayThick - 1];
    if (h.machine === 'rollers') {
      const w = woolOf(th.layers, th.size, n.woolPerLayer, n.doseWool, sp.rollersDense[levels.rollersDense - 1]);
      // (one block a sheep, always: woolWorth, or a big one, bigWorth, off a sheep the spray made fluffier)
      const big = th.layers > 1;
      drop('wool', 1, big ? n.bigWorth : n.woolWorth, big);
      made.wool += 1;
      th.scraps = w.out < w.all;
    }
    const from = th.form;
    th.form = BECOMES[h.machine];
    emit('level3:change', { id: th.id, from, to: th.form, line: r.index });
  };

  const stepWork = (r: Run, h: Work, dt: number): void => {
    startWork(r, h);
    if (!h.on || h.done) return;
    const th = r.trays[h.slot];
    if (th === null) {
      h.done = true;
      return;
    }
    h.t += dt;
    const k = h.need > 0 ? Math.min(1, h.t / h.need) : 1;
    th.work = k;
    if (k < 1) return;
    // what it makes drops on the goods belt: while the last one still waits there it keeps it (and
    // the lines stand)
    h.held = (h.machine === 'rollers' || h.machine === 'canner') && (chuteOf(r, h)?.waits ?? null) !== null;
    if (h.held) {
      // (all but done: done 1 is for a sheep in its new form)
      th.work = HELD_WORK;
      return;
    }
    h.done = true;
    finish(r, h, th);
  };

  /** Seconds this machine still has to go this beat. */
  const workLeft = (h: Work): number => (h.on && !h.done ? Math.max(0, h.need - h.t) : 0);

  /** The station with the most still to do now (null when all are done). */
  const slowestNow = (): StationName | null => {
    let best: StationName | null = null;
    let most = 0;
    for (const r of built()) {
      if (!clawReady(r)) {
        const l = r.claw.holding ? Math.max(0, clawTime() - r.claw.t) + 1e-6 : 1e-6;
        if (best === null || l > most) {
          best = 'claw';
          most = l;
        }
      }
      for (const h of r.machines) {
        if (!h.on || h.done || h.held) continue;
        const l = workLeft(h) + 1e-6;
        if (best === null || l > most) {
          best = h.machine;
          most = l;
        }
      }
    }
    return best;
  };

  const stepBelts = (dt: number): void => {
    if (beat.phase === 'work') {
      beat.t += dt;
      for (const r of built()) for (const h of r.machines) stepWork(r, h, dt);
      const s = slowestNow();
      if (s !== null) beat.lastBy = s;
      beat.slowest = s;
      if (s !== null) return;
      // (they stand only while a machine keeps what it made for want of room in front of it: the
      // way out is blocked; a full store only stops taking things, standsFor)
      if (jammed()) {
        beat.heldT += dt;
        return;
      }
      beat.phase = 'move';
      beat.t = 0;
      return;
    }
        const step = Math.min(dt, shiftTime() - beat.t);
    beat.t += step;
    shift += (pitch * step) / Math.max(1e-6, shiftTime());
    if (beat.t < shiftTime() - 1e-9) return;
    // moved on by one tray (what is on the last tray goes off the end: nothing should be, the
    // canning machine's last head finishes every sheep)
    for (const r of runs) {
      for (let i = r.slots - 1; i > 0; i--) r.trays[i] = r.trays[i - 1];
      r.trays[0] = null;
      for (const h of r.machines) {
        h.on = false;
        h.done = false;
        h.held = false;
        h.t = 0;
        h.need = 0;
      }
      r.claw.owes = r.built && r.claw.holding !== null;
    }
    firstClaw = (firstClaw + 1) % Math.max(1, runs.length);
    beat.phase = 'work';
    beat.count++;
    beat.last = beat.beatT + shiftTime();
    beat.lastHeld = beat.heldT;
    beat.beatT = 0;
    beat.heldT = 0;
    beat.t = 0;
  };

  // ----- the goods belts, the gather belt and the belts to the stores (they run by themselves;
  // on each piece things keep their room apart, and one that cannot go on waits where it is)
  const gatherHolds = (): number => gather.reduce((a, g) => a + g.length, 0) + toStore.wool.length + toStore.cans.length;

  /**
   * Run a belt on by `move` metres (`list` furthest along first; things keep `room` apart, or more
   * if they are drawn longer, none comes nearer the first of `stops` it is short of than it would to one there, and none but `hold.but` past `hold.at`); the one
   * at its end goes off it when `off` lets it (and is taken out), or waits there.
   */
  const runBelt = (list: Good[], length: number, move: number, room: number, off: (g: Good) => boolean, stops: { at: number; it: Pick<Good, 'kind' | 'count' | 'big'> }[] = [], hold?: { at: number; but: Good | undefined }): void => {
    let ahead: Good | null = null;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      let limit = length;
      if (ahead) limit = Math.min(limit, ahead.s - spaced(ahead, g, room));
      // (short of a spot where `it` is: as far from it as from one ahead)
      for (const st of stops) {
        const at = st.at - spaced(st.it, g, room);
        if (g.s <= at + 1e-9) limit = Math.min(limit, at);
      }
      // (`hold`: none but `but` goes past `at`)
      if (hold && g !== hold.but) limit = Math.min(limit, Math.max(g.s, hold.at));
      const was = g.s;
      g.s = Math.max(g.s, Math.min(g.s + move, limit));
      g.waiting = g.s - was < move - 1e-9;
      if (i === 0 && g.s >= length - 1e-9) {
        if (off(g)) {
          list.shift();
          i--;
          ahead = null;
          continue;
        }
        g.waiting = true;
      }
      ahead = g;
    }
  };

  /** Put a thing on a belt at `s`, if nothing there is within `room` of it (or nearer than the two are long). */
  const putOn = (list: Good[], g: Good, s: number, room: number): boolean => {
    if (list.some((x) => Math.abs(x.s - s) < spaced(x, g, room) - 1e-9)) return false;
    g.s = s;
    g.waiting = false;
    let at = list.findIndex((x) => x.s < s);
    if (at < 0) at = list.length;
    list.splice(at, 0, g);
    return true;
  };

  /** Is something on the gather belt's piece coming up to a spot: within two things' room short of it. */
  const coming = (list: Good[], s: number, room: number): boolean => list.some((x) => x.s < s - 1e-9 && x.s >= s - 2 * room);

  /** Is anything on a belt within `room` of a spot (either side), or nearer than it and `g` are long. */
  const near = (list: Good[], s: number, room: number, g: Good): boolean => list.some((x) => Math.abs(x.s - s) < spaced(x, g, room) - 1e-9);

  // Where a goods belt meets the gather belt, its first thing waits joinBack short of the gather
  // belt's middle (off the gather belt) and is let go when its turn comes and nothing on the gather
  // belt is near the spot; it is pushed the rest of the way on at joinSpeed, and what comes along the
  // gather belt keeps a thing's room from it (as the crow flies) meanwhile.
  /** The thing on its way from a goods belt onto the gather belt, by line. */
  const goingOn = new Map<number, Good>();
  /** How far short of its end a goods belt's first thing waits. */
  const joinBack = (): number => Math.max(room(), num().joinBack);
  /** The half of the gather belt that last put a thing on a belt to a store. */
  let lastHalf = -1;
  /** How near (along the belt) something may come to a spot `off` m square to the belt from it, keeping `room` as the crow flies. */
  const besideRoom = (room: number, off: number): number => (off >= room ? 0 : Math.sqrt(room * room - off * off));
  /**
   * How far along `route` (from `from`, at most `to`) a thing may go and stay `room` as the crow
   * flies from (x, z), which is ahead of it: `from` if it is too near there already.
   */
  const keepFrom = (route: readonly Pt[], from: number, to: number, x: number, z: number, room: number): number => {
    const far = (s: number): boolean => {
      const p = routeAt(route, s);
      return Math.hypot(p.x - x, p.z - z) >= room - 1e-9;
    };
    if (far(to)) return to;
    if (!far(from)) return from;
    let lo = from;
    let hi = to;
    for (let k = 0; k < 20; k++) {
      const mid = (lo + hi) / 2;
      if (far(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  };

  /**
   * Run both belts to the stores on by `move`: a thing keeps `room` behind the one ahead of its kind,
   * and, on the stretch they share, behind any of the other kind (one just turned off the other
   * way at the end of the stretch is `room` off as the crow flies); the one at the end of its belt
   * goes into its store when the store takes it.
   */
  const runStores = (dt: number, speed: number, woolSpeed: number, room: number): void => {
    const all = [...toStore.wool, ...toStore.cans].sort((a, b) => b.s - a.s);
    const ahead: { g: Good; x: number; z: number }[] = [];
    const part = partAt;
    for (const g of all) {
      const list = toStore[g.kind];
      const route = layout.toStore[g.kind];
      const length = toStoreLength[g.kind];
      // (the wool's own stretch past where the goods part runs at its own speed)
      const move = g.kind !== 'wool' || woolSpeed === speed ? speed * dt : g.s >= part ? woolSpeed * dt : Math.min(part - g.s, speed * dt) + Math.max(0, dt - (part - g.s) / speed) * woolSpeed;
      let limit = length;
      for (const o of ahead) if (o.g.kind === g.kind) limit = Math.min(limit, o.g.s - spaced(o.g, g, room));
      limit = Math.max(g.s, Math.min(g.s + move, limit));
      // (and as the crow flies from any ahead of it, of either kind: round a corner, and where the
      // two belts share their first stretch and part)
      for (const o of ahead) limit = keepFrom(route, g.s, limit, o.x, o.z, spaced(o.g, g, room));
      const was = g.s;
      g.s = limit;
      g.waiting = g.s - was < move - 1e-9;
      if (list[0] === g && g.s >= length - 1e-9) {
        if (putIn(g.kind, g)) {
          list.shift();
          continue;
        }
        g.waiting = true;
      }
      const p = routeAt(route, g.s);
      ahead.push({ g, x: p.x, z: p.z });
    }
  };

  /**
   * Run both halves of the gather belt on by `move`, as one: they come at the spot where they meet
   * from either side, in a line through it, and the belts to the stores go off it square to them. The
   * things go in the order they come up to that spot (on a tie, the half that did not go last goes
   * first): each keeps `room` behind the one ahead on its own half, and half a `room` short of the
   * spot while one nearer it on the other half has not gone through, and as the crow flies from any
   * just put on a belt to a store. The one at the spot goes on to its store's belt.
   */
  const runGather = (move: number, room: number): void => {
    const all = gather.flatMap((list, seg) => list.map((g) => ({ g, seg, list, length: gatherLength[seg], stops: holdShort(seg) })));
    const left = (x: (typeof all)[number]): number => x.length - x.g.s;
    all.sort((a, b) => left(a) - left(b) || (a.seg === lastHalf ? 1 : 0) - (b.seg === lastHalf ? 1 : 0));
    const meet = room / 2;
    const startNear = [...toStore.wool, ...toStore.cans].filter((x) => x.s < room);
    const done: (typeof all)[number][] = [];
    for (const x of all) {
      const { g, seg, list, length } = x;
      let limit = length;
      for (const o of done) {
        if (o.seg === seg) limit = Math.min(limit, o.g.s - spaced(o.g, g, room));
        // (one ahead on the other half comes through the spot itself: half a thing's room short of
        // it till it has gone on; a whole room there and the spot passes too few for four lines)
        else limit = Math.min(limit, length - meet);
      }
      for (const t of startNear) limit = Math.min(limit, length - besideRoom(meet, t.s));
      for (const st of x.stops) {
        const at = st.at - spaced(st.it, g, room);
        if (g.s <= at + 1e-9) limit = Math.min(limit, at);
      }
      const was = g.s;
      g.s = Math.max(g.s, Math.min(g.s + move, limit));
      g.waiting = g.s - was < move - 1e-9;
      if (list[0] === g && g.s >= length - 1e-9) {
        // (the two kinds share the belt's first stretch: none of the other kind there within its room either)
        if (!near(toStore[g.kind === 'wool' ? 'cans' : 'wool'], 0, room, g) && putOn(toStore[g.kind], g, 0, room)) {
          list.shift();
          lastHalf = seg;
          startNear.push(g);
          continue;
        }
        g.waiting = true;
      }
      done.push(x);
    }
  };

  const stepGoods = (dt: number): void => {
    const n = num();
    const rm = room();
    const move = n.goodsSpeed * dt;
    // (from the stores back, so what goes off a belt makes room for what comes after it)
    runStores(dt, n.storeSpeed, n.woolStoreSpeed, rm);
    const before = gather.map((list) => new Map(list.map((g) => [g, g.s])));
    runGather(n.gatherSpeed * dt, rm);
    // something on the gather belt going past where a goods belt joins gives that goods belt the turn
    for (const r of runs) {
      const j = r.join;
      if (gather[j.seg].some((g) => (before[j.seg].get(g) ?? Infinity) < j.s - 1e-9 && g.s >= j.s - 1e-9)) j.turn = 'side';
    }
    // (counting those already let go onto it)
    const roomLeft = (): boolean => n.gatherCap <= 0 || gatherHolds() + goingOn.size < n.gatherCap;
    const jb = joinBack();
    for (const r of runs) {
      const j = r.join;
      const list = gather[j.seg];
      const stop = r.goodsLength - jb;
      const head = r.goods[0];
      if (goingOn.has(r.index) && goingOn.get(r.index) !== head) goingOn.delete(r.index);
      // its turn, or nothing on the gather belt coming up to where it joins; and nothing near the spot
      if (head && !goingOn.has(r.index) && head.s >= stop - 1e-9 && (j.turn === 'side' || !coming(list, j.s, rm)) && roomLeft() && !near(list, j.s, rm, head)) goingOn.set(r.index, head);
      const going = goingOn.get(r.index);
      // (the room a can or block hopping down from its door lands in is its: nothing coming along
      // gets into it; it set off only when nothing would, so this never holds anything up)
      const stops = r.chutes.flatMap((c) => (c.waits && c.hop !== null ? [{ at: c.drop, it: c.waits }] : []));
      runBelt(
        r.goods,
        r.goodsLength,
        move,
        rm,
        (g) => {
          if (going !== g) return false;
          if (!putOn(list, g, j.s, rm)) return false;
          goingOn.delete(r.index);
          j.turn = 'main';
          return true;
        },
        stops,
        { at: stop, but: going },
      );
      // (the one let go is pushed on the rest of the way quicker)
      if (going && r.goods[0] === going && going.s >= stop - 1e-9) {
        going.s = Math.min(r.goodsLength, going.s + (n.joinSpeed - n.goodsSpeed) * dt);
        going.waiting = false;
        if (going.s >= r.goodsLength - 1e-9 && putOn(list, going, j.s, rm)) {
          r.goods.shift();
          goingOn.delete(r.index);
          j.turn = 'main';
        }
      }
      // what waits in a door hops down once there is room for it all the way down, and is on the
      // belt (at the drop) when it has
      for (const c of r.chutes) {
        if (!c.waits) continue;
        if (c.hop === null) {
          if (clearToHop(r, c, c.waits, n.hopTime)) c.hop = 0;
          else continue;
        } else c.hop += dt;
        if (c.hop >= n.hopTime - 1e-9 && putOn(r.goods, c.waits, c.drop, rm)) {
          c.waits = null;
          c.hop = null;
        }
      }
    }
  };

  /**
   * Where things on a piece of the gather belt wait this step: short of where a goods belt joins it
   * (as far as from that goods belt's first thing, were it there), while that thing is being pushed
   * on, or waits for its turn and the turn is its.
   */
  const holdShort = (seg: number): { at: number; it: Good }[] => {
    const stops: { at: number; it: Good }[] = [];
    const jb = joinBack();
    for (const r of runs) {
      const j = r.join;
      if (!r.built || j.seg !== seg || j.s <= 1e-9) continue;
      const head = r.goods[0];
      if (head !== undefined && goingOn.get(r.index) === head) stops.push({ at: j.s, it: head });
      else if (j.turn === 'side' && head !== undefined && head.s >= r.goodsLength - jb - 1e-9) stops.push({ at: j.s, it: head });
    }
    return stops;
  };

  // ----- the trucks: set off along their kind's route -> queue -> loaded at the bay -> on round and
  // out (on the stretch both routes share, behind whichever is ahead), where what is on them is counted in
  /** Centre to centre, how far two trucks keep apart. */
  const apart = (a: Truck, b: Truck): number => (a.long + b.long) / 2 + num().truckRoom;
  /** How far along the shared stretch out a truck is (below 0: not on it yet). */
  const outAt = (t: Truck): number => t.s - layout.exits[t.kind];

  const stepTrucks = (dt: number): void => {
    const n = num();
    const move = n.truckSpeed * dt;
    // (the ones furthest along first, so the ones behind see where they have got to; those going
    // out first of all, by how far along the shared stretch)
    const order = [...trucks].sort((a, b) => {
      const la = a.phase === 'leaving';
      const lb = b.phase === 'leaving';
      if (la !== lb) return la ? -1 : 1;
      return la ? outAt(b) - outAt(a) : b.s - a.s;
    });
    for (const tr of order) {
      const st = stores[tr.kind];
      const bay = layout.bays[tr.kind];
      if (tr.phase === 'loading') {
        tr.timer += dt;
        const cap = truckCap(tr.kind, tr.size);
        let took = 0;
        while (tr.load.length < cap && st.goods.length > 0 && tr.timer >= n.truckLoad) {
          tr.timer -= n.truckLoad;
          const p = st.goods.shift()!;
          tr.load.push(p);
          if (p.big) {
            st.bigs--;
            tr.bigs++;
          }
          took++;
        }
        if (st.goods.length === 0 || tr.load.length >= cap) tr.timer = Math.min(tr.timer, n.truckLoad);
        if (took > 0) {
          emit('level3:load', { truck: tr.kind, count: took, load: tr.load.length });
        }
        // a store that filled up while this truck was loading takes things again once it has room
        // (or the truck would wait to be full, and the lines for the store, for ever)
        if (st.goods.length < storeCap(tr.kind)) st.open = true;
        // it goes only once it is full: never with part of a load, however long it has stood there,
        // whoever waits behind it, or when bigger trucks have been bought since it came
        if (tr.load.length >= cap) {
          tr.phase = 'leaving';
          // a store left full when its truck goes shuts now (it stayed open while the truck loaded)
          if (st.goods.length >= storeCap(tr.kind) && !loadingInto(tr.kind)) shut(st);
        }
        continue;
      }
      const end = routeLong[tr.kind];
      let limit = tr.phase === 'leaving' ? end : bay;
      for (const o of trucks) {
        if (o === tr) continue;
        // the one ahead on the same route, and on the stretch out, the one ahead of either kind
        if (o.kind === tr.kind && o.s > tr.s + 1e-9) limit = Math.min(limit, o.s - apart(tr, o));
        else if (o.kind !== tr.kind && outAt(o) >= 0 && outAt(o) > outAt(tr) - 1e-9) limit = Math.min(limit, layout.exits[tr.kind] + outAt(o) - apart(tr, o));
        // two going out of either kind, not on the stretch out yet: the one nearer it goes first (the
        // first to set off, if they are as near), the other keeps as far back from it
        else if (o.kind !== tr.kind && tr.phase === 'leaving' && o.phase === 'leaving' && (outAt(o) > outAt(tr) + 1e-9 || (Math.abs(outAt(o) - outAt(tr)) <= 1e-9 && o.id < tr.id)))
          limit = Math.min(limit, layout.exits[tr.kind] + outAt(o) - apart(tr, o));
      }
      const was = tr.s;
      tr.s = Math.max(tr.s, Math.min(tr.s + move, limit));
      if (tr.phase !== 'leaving') {
        if (tr.s >= bay - 1e-9) {
          // at the bay: a store that was full takes things again
          tr.phase = 'loading';
          tr.timer = 0;
          st.open = true;
        } else tr.phase = tr.s - was < move * 0.5 ? 'queued' : 'coming';
        continue;
      }
      // driven out through the gate (its middle past the map's edge; at the latest at its route's
      // end): only now is what it has on it counted in (a big one counts bigWorth). It drives on
      // off the picture with it, then goes.
      if (!tr.banked && (tr.s >= Math.min(end, outAlong[tr.kind]) - 1e-9)) {
        tr.banked = true;
        const amount = tr.load.reduce((a, b) => a + b.worth, 0);
        bank[tr.kind] += amount;
        made.banked[tr.kind] += amount;
        const at = routeAt(layout.routes[tr.kind], tr.s);
        emit('level3:bank', {
          id: tr.id,
          truck: tr.kind,
          pieces: tr.load.length,
          big: tr.bigs,
          wool: tr.kind === 'wool' ? amount : 0,
          cans: tr.kind === 'cans' ? amount : 0,
          total: { ...bank },
          at: { x: at.x, z: at.z },
          out: { ...offMap[tr.kind] },
        });
        emit('level3:earn', { wool: tr.kind === 'wool' ? amount : 0, cans: tr.kind === 'cans' ? amount : 0 });
      }
      if (tr.s >= end - 1e-9) trucks.splice(trucks.indexOf(tr), 1);
    }
    // a truck of each kind sets off every so often, unless enough wait for the bay already
    // (with the trucks' coming not sold on its own, a bigger truck comes more often: ./upgrades.ts)
    const every = n.table.truckEvery[(truckEveryBySize() ? levels.truckSize : levels.truckEvery) - 1];
    for (const kind of TRUCKS) {
      sinceTruck[kind] += dt;
      if (sinceTruck[kind] < every && !fresh[kind]) continue;
      const size = levels.truckSize;
      const t: Truck = { id: nextId++, kind, size, long: n.table.truckSize[size - 1].long, phase: 'coming', s: 0, timer: 0, load: [], bigs: 0, banked: false };
      const waiting = trucks.filter((o) => o.kind === kind && (o.phase === 'coming' || o.phase === 'queued')).length;
      if ((waiting >= n.truckMost && !fresh[kind]) || trucks.some((o) => o.kind === kind && o.s < apart(t, o))) continue;
      trucks.push(t);
      sinceTruck[kind] = 0;
      fresh[kind] = false;
    }
  };

  /**
   * The trucks' size has changed: every truck that is not at its bay yet (out on the road or
   * queued in by the gate) turns into the new size where it is, its front where it was, pushed
   * back, with the ones behind it, only as far as the one ahead needs. One that would be pushed
   * behind the start of its route goes (it has nothing on, and it is out of the picture there),
   * and so does one that has only just set off and would be behind the start grown back from its
   * front: a new one of the new size sets off in its place. The one loading at the
   * bay stays as it is and goes as soon as its store has nothing more for it now (stepTrucks). A
   * kind with none coming sends a new one off at once.
   */
  const resizeComing = (): void => {
    const size = levels.truckSize;
    const long = num().table.truckSize[size - 1].long;
    for (const kind of TRUCKS) {
      const mine = trucks.filter((t) => t.kind === kind).sort((a, b) => b.s - a.s);
      let any = false;
      let ahead: Truck | null = null;
      for (const t of mine) {
        if (t.phase === 'leaving' || t.phase === 'loading') {
          ahead = t;
          continue;
        }
        if (t.size !== size) {
          t.s += (t.long - long) / 2;
          t.size = size;
          t.long = long;
        }
        const most = ahead ? ahead.s - apart(t, ahead) : Infinity;
        // (behind the start, grown back from its front or pushed back: it goes, and a new one of
        // the new size sets off as soon as there is room)
        if (Math.min(most, t.s) < -1e-9) {
          trucks.splice(trucks.indexOf(t), 1);
          if (t.s < -1e-9) fresh[kind] = true;
          continue;
        }
        t.s = Math.max(0, Math.min(t.s, most));
        any = true;
        ahead = t;
      }
      if (!any) fresh[kind] = true;
    }
  };

  // the trough has lambs in it from the start, one behind another back from its end
  {
    const end = troughEnd();
    for (let k = 0; k < Math.min(first.troughStart, troughCap()); k++) trough.push({ id: nextId++, s: end - k * lambRoom, line: -1, taken: false, waiting: false, held: true });
    made.lambs += trough.length;
  }

  // ----- reading it out
  /**
   * Where the queue in front of a line's goods belt begins: its end waits for the gather belt, the
   * gather belt's end for a belt to a store, that belt's end for a store that is shut; or none of
   * that (the goods belt is just full).
   */
  const jamAt = (r: Run): Pick<Level3Jam, 'at' | 'seg' | 'kind'> => {
    const atEnd = (list: Good[], length: number): Good | null => (list[0] && list[0].s >= length - 1e-9 && list[0].waiting ? list[0] : null);
    if (!atEnd(r.goods, r.goodsLength - joinBack())) return { at: 'goods', seg: -1, kind: null };
    const head = atEnd(gather[r.join.seg], gatherLength[r.join.seg]);
    if (!head) return { at: 'gather', seg: r.join.seg, kind: null };
    if (!atEnd(toStore[head.kind], toStoreLength[head.kind])) return { at: 'toStore', seg: -1, kind: head.kind };
    return { at: 'store', seg: -1, kind: head.kind };
  };

  const price = (name: UpgradeName): Price | null => (levels[name] >= LEVELS[name] ? null : { ...num().table.price[name][levels[name]] });
  const allTop = (): boolean => UPGRADES.every((u) => levels[u] >= LEVELS[u]);
  /** In the shop yet: the ones it waits for (OPENS_AFTER) are all at their top. */
  const isOpen = (name: UpgradeName): boolean => (OPENS_AFTER[name] ?? []).every((u) => levels[u] >= LEVELS[u]);

  const troughState = (n: LineNumbers): Level3Trough => ({
    drop: troughIn,
    end: troughEnd(),
    speed: n.troughSpeed,
    room: lambRoom,
    picks: [...picks],
    cap: troughCap(),
    lambs: trough.map((l) => ({ id: l.id, s: l.s, line: l.line, waiting: l.waiting, taken: l.taken, held: l.held })),
  });

  const state = (): Level3State => {
    const n = num();
    const moving = beat.phase === 'move' ? Math.min(1, beat.t / Math.max(1e-6, shiftTime())) : 0;
    const sheep: Level3Sheep[] = [];
    const goods: Level3Good[] = [];
    const lines: Level3Line[] = runs.map((r) => {
      const c = r.claw;
      if (c.holding) {
        sheep.push({ id: c.holding.id, line: r.index, form: 'lamb', on: 'claw', s: 0, slot: -1, in: null, done: 0, size: 0, layers: 0, scraps: false });
      }
      r.trays.forEach((th, i) => {
        if (th === null) return;
        // (the head working on it this beat; none while the belts move)
        const h = beat.phase === 'work' ? r.machines.find((x) => x.slot === i && x.on) : undefined;
        sheep.push({
          id: th.id,
          line: r.index,
          form: th.form,
          on: 'belt',
          s: (i + moving) * pitch,
          slot: i,
          in: h ? h.machine : null,
          // (just finished: done, in its new form, until the belts move)
          done: h && h.done ? 1 : th.work,
          size: th.size,
          layers: th.layers,
          scraps: th.scraps,
        });
      });
      r.goods.forEach((g) => goods.push({ id: g.id, kind: g.kind, line: g.line, on: 'goods', seg: -1, s: g.s, waiting: g.waiting, count: g.count, worth: g.worth, big: g.big }));
      for (const c of r.chutes) if (c.waits) goods.push({ id: c.waits.id, kind: c.waits.kind, line: r.index, on: 'goods', seg: -1, s: c.drop, waiting: true, count: c.waits.count, worth: c.waits.worth, big: c.waits.big, door: { hop: c.hop } });
      return { index: r.index, built: r.built, slots: r.slots, length: r.length, claw: { holding: c.holding ? c.holding.id : null, done: c.holding ? Math.min(1, c.t / Math.max(1e-6, clawTime())) : 0, waiting: r.built && beat.phase === 'work' && clawReady(r) } };
    });
    gather.forEach((list, seg) => list.forEach((g) => goods.push({ id: g.id, kind: g.kind, line: g.line, on: 'gather', seg, s: g.s, waiting: g.waiting, count: g.count, worth: g.worth, big: g.big })));
    for (const kind of ['wool', 'cans'] as const) toStore[kind].forEach((g) => goods.push({ id: g.id, kind: g.kind, line: g.line, on: 'toStore', seg: -1, s: g.s, waiting: g.waiting, count: g.count, worth: g.worth, big: g.big }));

    const stations = {} as Record<StationName, Level3Station>;
    const cloneLv = n.table.clone[levels.clone - 1];
    for (const name of STATIONS) {
      if (name === 'clone') {
        stations.clone = { name, level: levels.clone, busy: !clone.blocked, done: Math.min(1, clone.t / Math.max(1e-6, cloneLv.every)), left: clone.blocked ? 0 : Math.max(0, cloneLv.every - clone.t), waiting: false, blocked: clone.blocked };
      } else if (name === 'claw') {
        const rs = built();
        const holding = rs.filter((r) => r.claw.holding !== null);
        const left = Math.max(0, ...rs.filter((r) => !clawReady(r) && r.claw.holding).map((r) => clawTime() - r.claw.t));
        const done = holding.length ? Math.min(...holding.map((r) => Math.min(1, r.claw.t / Math.max(1e-6, clawTime())))) : 0;
        stations.claw = { name, level: levels.lines, busy: holding.length > 0, done, left, waiting: beat.phase === 'work' && rs.every(clawReady), blocked: false };
      } else {
        const hs = built().flatMap((r) => r.machines.filter((h) => h.machine === name));
        // (one that keeps what it made for want of room on its goods belt is done with its sheep)
        const working = hs.filter((h) => beat.phase === 'work' && h.on && !h.done && !h.held);
        const left = Math.max(0, ...working.map(workLeft));
        const slowest = working.find((h) => workLeft(h) === left);
        stations[name] = {
          name,
          level: levels.speed,
          busy: working.length > 0,
          done: slowest ? Math.min(1, slowest.t / Math.max(1e-6, slowest.need)) : hs.some((h) => h.done || h.held) ? 1 : 0,
          left,
          waiting: beat.phase === 'work' && working.length === 0,
          blocked: false,
        };
      }
    }
    const storeState = (name: StoreName): Level3Store => {
      // (the lambs in the trough no claw has started on: one a claw is coming down for is on the claw already)
      if (name === 'pile') return { name, count: trough.filter((l) => !l.taken).length, cap: troughCap(), open: roomIn(), holds: false };
      return { name, count: stores[name].goods.length, cap: storeCap(name), open: stores[name].open, holds: toldFor(name), bigs: stores[name].bigs };
    };
    const stop = toldFor('cans') ? ({ at: 'cans', why: 'full' } as const) : toldFor('wool') ? ({ at: 'wool', why: 'full' } as const) : null;
    const jams: Level3Jam[] = [];
    for (const r of built()) {
      for (const h of r.machines) {
        if (!h.held || (h.machine !== 'rollers' && h.machine !== 'canner')) continue;
        jams.push({ line: r.index, machine: h.machine, s: h.drop, ...jamAt(r) });
      }
    }
    return {
      time,
      lines,
      sheep,
      goods,
      stations,
      stores: Object.fromEntries(STORES.map((s) => [s, storeState(s)])) as Record<StoreName, Level3Store>,
      trough: troughState(n),
      trucks: [...trucks]
        .sort((a, b) => b.s - a.s)
        .map((tr): Level3Truck => ({ id: tr.id, kind: tr.kind, size: tr.size, long: tr.long, phase: tr.phase, s: tr.s, load: tr.load.length, cap: truckCap(tr.kind, tr.size), bigs: tr.bigs, banked: tr.banked })),
      speed: { level: levels.speed, pace: pace() },
      bank: { ...bank },
      upgrades: Object.fromEntries(UPGRADES.map((u) => [u, { name: u, level: levels[u], top: LEVELS[u], price: price(u), open: isOpen(u) }])) as Level3State['upgrades'],
      allTop: allTop(),
      ask: { ...n.table.ask },
      stop,
      jams,
      beat: { phase: beat.phase, move: moving, slowest: beat.phase === 'work' ? beat.slowest : beat.lastBy, last: beat.last, held: beat.lastHeld, count: beat.count },
      pitch,
      beltShift: shift,
    };
  };

  const set = (name: UpgradeName, level: number): void => {
    levels[name] = Math.max(1, Math.min(LEVELS[name], Math.round(level)));
    // a new line comes empty, with the machines as they are; it joins in at the next beat
    if (name === 'lines') {
      runs.forEach((r, i) => (r.built = i < lineCount()));
      // (fewer lines, only in tests and on the panel: what was for a line gone is for none, and what
      // is past the trough's new end goes back to it, one behind another)
      let limit = troughEnd();
      for (const l of trough) {
        if (l.line >= 0 && !runs[l.line].built) l.line = -1;
        l.s = Math.max(troughIn, Math.min(l.s, limit));
        limit = l.s - lambRoom;
      }
    }
    // a bigger store takes things again if it has room now
    if (name === 'woolStore' && stores.wool.goods.length < storeCap('wool')) stores.wool.open = true;
    if (name === 'canStore' && stores.cans.goods.length < storeCap('cans')) stores.cans.open = true;
    if (name === 'truckSize') resizeComing();
  };

  return {
    step(dt) {
      if (!(dt > 0)) return;
      time += dt;
      beat.beatT += beat.phase === 'work' ? dt : 0;
      const n = num();
      drawn.canSize = n.canSize;
      drawn.stackScale = n.stackScale;
      drawn.bigBy = n.bigBy;
      stepTrucks(dt);
      stepGoods(dt);
      // (a claw starts on a lamb that was standing at its pick already, then the trough moves on)
      stepClaws(dt);
      stepTrough(dt);
      stepBelts(dt);
      stepClone(dt);
      trackStores();
    },
    state,
    made,
    stock() {
      const n = num();
      for (const kind of TRUCKS) {
        const st = stores[kind];
        const first = trucks.filter((t) => t.kind === kind && t.phase !== 'leaving').sort((a, b) => b.s - a.s)[0];
        const want = first ? truckCap(kind, first.size) - first.load.length : truckCap(kind, levels.truckSize);
        const add = Math.min(want - st.goods.length, storeCap(kind) - 1 - st.goods.length);
        for (let i = 0; i < add; i++) st.goods.push({ worth: kind === 'wool' ? n.woolWorth : n.canWorth, big: false });
      }
    },
    fill(kind, n) {
      const st = stores[kind];
      const worth = kind === 'wool' ? num().woolWorth : num().canWorth;
      const add = Math.min(Math.floor(n), storeCap(kind) - st.goods.length);
      for (let i = 0; i < add; i++) st.goods.push({ worth, big: false });
    },
    level: (name) => levels[name],
    set,
    price,
    allTop,
    buy(name) {
      const p = price(name);
      // (both at once: enough wool and enough cans, or nothing is paid)
      if (p === null || !isOpen(name) || bank.wool < p.wool - 1e-9 || bank.cans < p.cans - 1e-9) return false;
      bank.wool -= p.wool;
      bank.cans -= p.cans;
      set(name, levels[name] + 1);
      emit('level3:buy', { thing: name, level: levels[name], wool: p.wool, cans: p.cans });
      return true;
    },
    setBank(wool, cans) {
      bank.wool = wool;
      bank.cans = cans;
    },
  };
}

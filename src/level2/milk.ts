// The milk bar of the second level (no three.js; ./milk-view.ts draws it): one stand with a row
// of bottles of milk hung teat down, where the lambs and the half-grown sheep grow up (./lambs.ts
// keeps who is what). Bought again, the same stand grows longer at both ends and has as many
// bottles more. A grown sheep never comes here: it eats at the troughs.
//   - A lamb or a teen that has wandered `rest` seconds (since it was made, or since it last grew)
//     wants to grow: it walks over to a bottle with milk in it that nobody drinks at, turns to it a
//     step before it, hops that step, and drinks there, the bar's own all the while (it stands as
//     ./eat-pose.ts says: under the bottle, its head up at the teat): after `first` seconds one
//     sip, then one every `sip` seconds. Every sip takes one of the bottle's `sips` out of it (the
//     milk is drawn lower) and counts towards the sheep's next stage: it is a little bigger at
//     once (./lambs.ts), and stands a little further back.
//   - Its last sip taken, it is still and pressed down for `hold` seconds, then it is a stage
//     bigger (lambs.growUp: the pop), stands there `out` seconds, hops a step back and wanders off;
//     `rest` seconds later, if it is still not grown, it wants to grow again.
//   - A bottle drunk dry sends its sheep away (it wants to come back at once, to this bottle or
//     another) and is full again `refill` seconds later, by itself. What is drunk out of a bottle
//     stays out: a bottle fills only once it is empty.
//   - One sheep at a bottle at a time: each sip is seen to take the milk down in the bottle over
//     that sheep, and it grows where it stands. More bottles (the bar grown, as bought) are more
//     sheep at once.
//   - The others that want to grow wait in a patch in front of the bar, first come first served:
//     when a bottle is free the one that has waited longest goes to the nearest free bottle.
//   - Nobody comes, or waits, for a bottle when every bottle out is dry: those waiting wander off
//     where they are and come back when one is full again. (Before the bar is bought they
//     wait in front of where it will be.)
//   - A sheep taken by the hand or by a thing is none of the bar's business; what it drank counts
//     still. Taken while it was pressed down, it grows by itself once it is put down (./lambs.ts).
//   - The hand may put a lamb or a teen straight under a bottle (./drop-spots.ts), rested or not:
//     let go while it hangs over the spot under a bottle with milk in it that nobody drinks at (or
//     over the stand: the nearest such bottle of it), it comes down there and drinks at once. A
//     bottle kept for one still on its way on foot may be had so too: that one waits again, the
//     first. With no such bottle, or grown, it hops off to the floor beside the bars.
import type { Box } from '../factory/rules';
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import type { SheepSim } from '../sheep/sim';
import type { Crouch } from './crouch';
import { DROP, dropNumbers, overThing } from './drop-spots';
import type { DropNumbers, DropSpot } from './drop-spots';
import { drinkPose } from './eat-pose';
import type { Lambs } from './lambs';
import { airTurn } from './turn';
import type { Turner } from './turn';
import type { MakeRoom } from './make-room';

export interface MilkNumbers {
  /** Bottles out (milkBottlesAt the level bought). */
  count: number;
  /** Bottles each level bought brings. */
  perLevel: number;
  /** Sips a full bottle has. */
  sips: number;
  /** The bottles hang `space` m apart, the outermost `end` m from the stand's ends. */
  space: number;
  end: number;
  /** The stand is `deep` m across (what stands on the sheep's map). */
  deep: number;
  /** A teat's tip is this far out from the bar's middle line (m). */
  teat: number;
  /** A sheep's middle stands this far from the teat's tip (m, for a sheep of size 1). */
  nose: number;
  /** Seconds on its spot before the first sip; from one sip to the next; still and pressed before it grows; there grown before it leaves. */
  first: number;
  sip: number;
  hold: number;
  out: number;
  /** Seconds an empty bottle takes to be full again. */
  refill: number;
  /** Seconds a lamb or teen wanders (made, or grown a stage) before it wants to grow. */
  rest: number;
  /** It walks over at `pace` times its stroll. */
  pace: number;
  /** A hop to its spot: so high, so long; away again: so high, so long. */
  hopIn: number;
  hopInTime: number;
  hopOut: number;
  hopOutTime: number;
  /** The patch the waiting stand in: from `waitOff` m in front of the drinking spots, `waitDeep` m deep. */
  waitOff: number;
  waitDeep: number;
  /** A sheep let go by the hand under a bottle (./drop-spots.ts). Left out: DROP. */
  drop?: DropNumbers;
}

/** Where the bar stands: its middle (it grows to both sides of it), the way it runs (a unit vector), the side the sheep drink from (a unit vector). */
export interface MilkRow {
  x: number;
  z: number;
  ax: number;
  az: number;
  ox: number;
  oz: number;
}

/** The most levels there are to buy (0: no bar, 1: the bar, 2: the bar grown; 3, grown again, with ?variant=l2more=on, ./more.ts). */
export let MILK_LEVELS = 2;
/** Set by ./more.ts. */
export function setMilkLevels(n: number): void {
  MILK_LEVELS = n;
}

type Lay = Pick<MilkNumbers, 'perLevel' | 'space' | 'end'>;

/** Bottles a level bought brings, 1 or more. */
export function milkPerLevel(n: Pick<MilkNumbers, 'perLevel'>): number {
  return Math.max(1, Math.round(n.perLevel));
}

/** Bottles out at a level bought (0 to 2). */
export function milkBottlesAt(level: number, perLevel: number): number {
  return Math.max(0, Math.min(MILK_LEVELS, Math.round(level))) * milkPerLevel({ perLevel });
}

/**
 * How far along the bar from its middle each bottle hangs, every one there may be. The first
 * level's hang round the middle; those a later level brings hang outside them, one to the one
 * side, the next to the other: the ones that were there stay where they are.
 */
export function milkOffsets(n: Lay): number[] {
  const per = milkPerLevel(n);
  const half = (per - 1) / 2;
  return Array.from({ length: MILK_LEVELS * per }, (_, k) => {
    if (k < per) return (k - half) * n.space;
    const more = k - per;
    return (more % 2 === 0 ? 1 : -1) * (half + 1 + Math.floor(more / 2)) * n.space;
  });
}

/** Every bottle there may be, on the bar's middle line. */
export function milkBottles(row: MilkRow, n: Lay): { x: number; z: number }[] {
  return milkOffsets(n).map((along) => ({ x: row.x + row.ax * along, z: row.z + row.az * along }));
}

/** Bottles out, 0 .. all there may be (none until the bar is bought). */
export function milkCount(n: Pick<MilkNumbers, 'count' | 'perLevel'>): number {
  return Math.max(0, Math.min(MILK_LEVELS * milkPerLevel(n), Math.round(n.count)));
}

/** The stand's two ends along the bar from its middle with `count` bottles out (m): `end` beyond its outermost bottles. With none out: as for the first level's. */
export function milkEnds(n: Lay, count: number): { from: number; to: number } {
  const out = milkOffsets(n).slice(0, Math.max(milkPerLevel(n), Math.round(count)));
  return { from: Math.min(...out) - n.end, to: Math.max(...out) + n.end };
}

/** The bar as it is out: its stand's middle, its length, and how it is turned (its own +z to the side the sheep drink from, radians). None out: null. */
export function milkBar(row: MilkRow, n: Lay & Pick<MilkNumbers, 'count'>): { x: number; z: number; long: number; turn: number } | null {
  const count = milkCount(n);
  if (count === 0) return null;
  const { from, to } = milkEnds(n, count);
  const mid = (from + to) / 2;
  return { x: row.x + row.ax * mid, z: row.z + row.az * mid, long: to - from, turn: Math.atan2(row.ox, row.oz) };
}

/**
 * Where a sheep of size `scale` stands to drink at bottle `at`, and the way it faces (radians,
 * 0 = +z): its middle `off` m from the teat's tip (left out: `nose` times its size).
 */
export function milkSpot(row: MilkRow, at: { x: number; z: number }, n: Pick<MilkNumbers, 'teat' | 'nose'>, scale: number, off?: number): { x: number; z: number; heading: number } {
  const far = n.teat + (off ?? n.nose * scale);
  return { x: at.x + row.ox * far, z: at.z + row.oz * far, heading: Math.atan2(-row.ox, -row.oz) };
}

/** The bar's stand as it is out, as a thing in the sheep's way. */
export function milkBoxes(row: MilkRow, n: Lay & Pick<MilkNumbers, 'count' | 'deep'>): Box[] {
  // (the stand's own x along the bar, its z to the side the sheep drink from)
  const b = milkBar(row, n);
  return b ? [{ x: b.x, z: b.z, hx: b.long / 2, hz: n.deep / 2, turn: b.turn }] : [];
}

/**
 * A spot spread over the patch in front of the bar for the i-th sheep sent there (an even scatter
 * that never repeats): the patch is as long as the stand is now.
 */
export function milkWaitSpot(row: MilkRow, n: Lay & Pick<MilkNumbers, 'count' | 'teat' | 'nose' | 'waitOff' | 'waitDeep'>, i: number): { x: number; z: number } {
  const u = (0.5 + i * 0.7548776662) % 1;
  const v = (0.5 + i * 0.5698402911) % 1;
  // (with none out yet, the patch in front of where the bar will be)
  const { from, to } = milkEnds(n, milkCount(n));
  const along = from + (to - from) * u;
  const out = n.teat + n.nose + n.waitOff + n.waitDeep * v;
  return { x: row.x + row.ax * along + row.ox * out, z: row.z + row.az * along + row.oz * out };
}

/** The numbers as tune level2 has them (`num` reads one of its keys). */
export function milkNumbers(num: (key: string) => number): MilkNumbers {
  const perLevel = num('milkPerBar');
  return {
    // (the level bought: the bar's bottles, or twice as many)
    count: milkBottlesAt(num('milk'), perLevel),
    perLevel,
    sips: num('milkSips'),
    space: num('milkSpace'),
    end: num('milkEnd'),
    deep: num('milkDeep'),
    teat: num('milkTeat'),
    nose: num('milkNose'),
    first: num('milkFirst'),
    sip: num('milkSipTime'),
    hold: num('milkHold'),
    out: num('milkOut'),
    refill: num('milkRefill'),
    rest: num('milkRest'),
    pace: num('milkPace'),
    hopIn: num('milkHopIn'),
    hopInTime: num('milkHopInTime'),
    hopOut: num('milkHopOut'),
    hopOutTime: num('milkHopOutTime'),
    waitOff: num('milkWaitOff'),
    waitDeep: num('milkWaitDeep'),
    drop: dropNumbers(num),
  };
}

export interface MilkBottle {
  /** Where it hangs: on its bar's middle line. */
  x: number;
  z: number;
  /** Out (bought) or not. */
  on: boolean;
  /** Sips left (0: empty, filling). */
  left: number;
  /** Sips a full bottle has. */
  full: number;
  /** The sheep at it, or on its way to it (null: free). */
  id: number | null;
  /** That sheep: on its way on foot, in the air, drinking, pressed, grown. */
  how: MilkHow;
  /** Clock when it was last drunk from, went empty, was full again (-Infinity: never). */
  bitAt: number;
  emptyAt: number;
  freshAt: number;
}

export type MilkHow = 'walk' | 'hop' | 'drink' | 'hold' | 'grown';

export interface MilkDeps {
  num: () => MilkNumbers;
  row: () => MilkRow;
  sim: () => SheepSim;
  stations: StationHost;
  lambs: Pick<Lambs, 'stageOf' | 'ready' | 'drank' | 'growUp'>;
  /** Is anything else busy with this sheep (the hand, a trough, a machine)? */
  busy: (id: number) => boolean;
  /** May it come over from where it is (as a rule: it is in the pen)? Default: yes. */
  may?: (id: number) => boolean;
  /** It is this far into being pressed down before it grows, 0 .. 1 (for LambDeps.ripe's look). */
  ripe?: (id: number, u: number) => void;
  /** Something to see or hear: a sip, the pop, a bottle empty, a bottle full again. */
  beat?: (what: 'sip' | 'pop' | 'empty' | 'fresh', at: { x: number; z: number; id?: number; bottle: number }) => void;
  /** Turns a sheep round where it stands (./turn.ts). Without it, it is put round at once. */
  turn?: Turner;
  /** Clears the spot it hops onto of the free sheep standing in it, and keeps it waiting till then (./make-room.ts). */
  room?: MakeRoom;
  /** With this, it stands still and ducks a moment before it hops to its place (./crouch.ts). */
  crouch?: Crouch;
  /** How far from the teat's tip this sheep's middle stands to drink, m (its muzzle at the teat: ./keep-off.ts drinkFrom). Without it, `nose` times its size. */
  stand?: (id: number) => number;
}

export interface Milk {
  station: Station;
  /** Every bottle there may be, those not out too. */
  readonly bottles: readonly Readonly<MilkBottle>[];
  /** Those waiting for a bottle, the next first. */
  readonly waiting: readonly number[];
  readonly clock: number;
  /** Where the bar stands. */
  row(): MilkRow;
  /** Is this sheep at a bottle, on its way to one, or waiting? */
  has(id: number): boolean;
  /** Seconds until it wants to grow (0: now or not a lamb). */
  restOf(id: number): number;
  /** Every bottle full again (tools). */
  fill(): void;
  /** Under every bottle that is out, the spot the hand may put this sheep on (bottle after bottle). */
  drops(id: number): DropSpot[];
  /** Which of those the sheep in the hand hangs over now (-1: none). */
  readonly dropAt: number;
  boxes(): Box[];
  step(dt: number): void;
}

/** Close enough to its spot (m); further than this it walks back to it. */
const NEAR = 0.35;
const STRAY = 0.7;
/**
 * It walks to the spot straight before its place, this far off the stand's side (m: on its way a
 * sheep keeps more than a metre off a thing), turns to the bottle there and hops the last step
 * straight on. There: within AT_STEP m of that spot, or as near as the sim gets it.
 */
const HOP_FROM = 1.5;
const AT_STEP = 0.5;
/** Held up (no nearer for STALL s) this near its place, it hops from where it is; further off, it walks on. */
const HOP_STUCK = 3.2;
const STALL = 1.5;
/** One waiting this near its spot in the patch (m) has come there. */
const ARRIVED = 3;
/** Done, it hops this far back from its spot (m), turned this much off straight back (radians). */
const HOP_BACK = 1.6;
const HOP_TURN = 0.5;
/** Facing its way to within this (rad). */
const FACED = 0.02;
/** Let go over a stand itself, a sheep counts as over it this far past its sides (m). */
const DROP_SLACK = 0.3;
/** Bigger after a sip, it is drawn back to where one of its new size stands at this rate (per second); grown, faster (it is a lot bigger at once). */
const STEP_BACK = 14;
const STEP_BACK_GROWN = 32;

export function createMilk(deps: MilkDeps): Milk {
  let clock = 0;
  let lastSim: SheepSim | null = null;
  let bottles: MilkBottle[] = [];
  let waiting: number[] = [];
  /** When each lamb or teen wants to grow (clock). */
  const wants = new Map<number, number>();
  const waitAt = new Map<number, { x: number; z: number }>();
  const faced = new Set<number>();
  let sent = 0;
  /** Per bottle: the nearest its sheep has been on foot, and seconds since it came nearer; seconds into drinking, pressed, grown; sips taken this time; where it is drawn. */
  const trip: { best: number; stall: number; t: number; sips: number; at: { x: number; z: number } | null }[] = [];
  const blank = (): (typeof trip)[number] => ({ best: Infinity, stall: 0, t: 0, sips: 0, at: null });

  const fullOf = (n: MilkNumbers): number => Math.max(1, Math.round(n.sips));
  /** As many bottles as there may be now (more on a bar: the new ones are not out yet). */
  const lay = (): void => {
    const n = deps.num();
    const spots = milkBottles(deps.row(), n);
    while (bottles.length < spots.length) {
      bottles.push({ x: 0, z: 0, on: false, left: fullOf(n), full: fullOf(n), id: null, how: 'walk', bitAt: -Infinity, emptyAt: -Infinity, freshAt: -Infinity });
      trip.push(blank());
    }
    spots.forEach((at, k) => {
      bottles[k].x = at.x;
      bottles[k].z = at.z;
    });
  };
  const reset = (): void => {
    bottles = [];
    trip.length = 0;
    lay();
    const count = milkCount(deps.num());
    bottles.forEach((b, k) => {
      b.on = k < count;
      if (b.on) b.freshAt = clock;
    });
    waiting = [];
    wants.clear();
    waitAt.clear();
    faced.clear();
  };

  const young = (id: number): boolean => deps.lambs.stageOf(id) !== 'adult';
  /** On the ground and nobody else's. */
  const ok = (sim: SheepSim, id: number): boolean => {
    const s = sim.get(id);
    return !!s && !s.held && !deps.busy(id) && !deps.stations.has(id);
  };
  const going = (sim: SheepSim, id: number, at: { x: number; z: number }): boolean => {
    const t = sim.tripOf(id);
    return t !== null && Math.abs(t.x - at.x) < 1e-3 && Math.abs(t.z - at.z) < 1e-3;
  };
  const go = (sim: SheepSim, id: number, at: { x: number; z: number }, pace: number): void => {
    faced.delete(id);
    sim.trip(id, { x: at.x, z: at.z, r: NEAR, pace });
  };
  const spotOf = (k: number, id: number): { x: number; z: number; heading: number } => {
    const s = deps.sim().get(id);
    return milkSpot(deps.row(), bottles[k], deps.num(), s?.scale ?? 1, deps.stand?.(id));
  };
  /** Where it hops to its place at bottle k from: straight before it, clear of the stand. */
  const stepOf = (k: number): { x: number; z: number } => {
    const n = deps.num();
    const row = deps.row();
    const far = n.deep / 2 + HOP_FROM;
    return { x: bottles[k].x + row.ox * far, z: bottles[k].z + row.oz * far };
  };
  const free = (b: MilkBottle): boolean => b.on && b.id === null && b.left > 0;
  const say = (what: 'sip' | 'pop' | 'empty' | 'fresh', k: number, id?: number): void => deps.beat?.(what, { x: bottles[k].x, z: bottles[k].z, id, bottle: k });

  /** The sheep at bottle k is gone from it (taken, or done): the bottle is free. */
  const clear = (k: number): void => {
    const b = bottles[k];
    if (b.id !== null && b.how === 'hold') deps.ripe?.(b.id, 0);
    b.id = null;
    b.how = 'walk';
    trip[k] = blank();
  };
  /** Done at bottle k: it hops a step back and off, and wants to grow again `rest` s later (at once when it did not grow). */
  const leave = (k: number, grew: boolean): void => {
    const sim = deps.sim();
    const b = bottles[k];
    const id = b.id!;
    const n = deps.num();
    clear(k);
    wants.set(id, clock + (grew ? n.rest : 0));
    const row = deps.row();
    const at = milkSpot(row, b, n, sim.get(id)?.scale ?? 1, deps.stand?.(id));
    const a = Math.atan2(row.ox, row.oz) + (k % 2 === 0 ? HOP_TURN : -HOP_TURN);
    const to = { x: at.x + Math.sin(a) * HOP_BACK, z: at.z + Math.cos(a) * HOP_BACK };
    // (it hops back, turning a little; it does not turn round there, it turns as it walks off)
    const from = sim.get(id)?.heading ?? a;
    if (deps.stations.seize(id, station)) {
      deps.stations.letOut(id, { x: to.x, z: to.z, height: n.hopOut, time: n.hopOutTime, heading: deps.turn ? airTurn(from, a, deps.turn.hop) : a });
    }
  };

  // ----- the hand (./drop-spots.ts)
  /** The bottle the sheep in the hand hangs over, as drops() counts them (-1: none). */
  let under = -1;
  /** A sheep the hand may put under a bottle: a lamb or a teen that still wants milk. */
  const takes = (id: number): boolean => !!deps.sim().get(id) && young(id) && !deps.lambs.ready(id);
  /** May the hand put sheep `id` under this bottle: milk in it, and nobody drinking or in the air (free, or kept for one still on foot)? */
  const mayDrop = (b: MilkBottle, id: number): boolean => b.on && b.left > 0 && (b.id === null || b.id === id || b.how === 'walk');
  /** The bottles that are out, by their number. */
  const out = (): number[] => bottles.flatMap((b, k) => (b.on ? [k] : []));
  const drops = (id: number): DropSpot[] => {
    const may = takes(id);
    return out().map((k) => ({ ...spotOf(k, id), open: may && mayDrop(bottles[k], id) }));
  };
  /** Where a sheep that hangs at these points would go: under a bottle, or the stands' own floor with none for it; null: neither. */
  const dropOver = (id: number, points: [number, number][]): { k: number; d: number } | null => {
    const n = deps.num();
    return overThing(drops(id), milkBoxes(deps.row(), n), Math.max(DROP_SLACK, (n.drop ?? DROP).slack ?? 0), (n.drop ?? DROP).reach, (n.drop ?? DROP).far ?? n.teat + n.nose + n.space, points);
  };
  const station: Station = {
    name: 'milk',
    takes,
    free: () => bottles.filter((b) => b.on && b.left > 0 && (b.id === null || b.how === 'walk')).length,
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
      const list = drops(id);
      const pick = under >= 0 && list[under]?.open ? under : (dropOver(id, [[entry.x, entry.z]])?.k ?? -1);
      under = -1;
      if (pick < 0) {
        // (no bottle for it here: off to the floor beside the bars)
        deps.stations.letOut(id, { x: entry.x, z: entry.z });
        return;
      }
      const k = out()[pick];
      const b = bottles[k];
      const other = b.id;
      if (other !== null) clear(k);
      if (other !== null && other !== id) {
        // (kept for one still on its way on foot: that one waits again, the first)
        deps.room?.done(other);
        sim.trip(other, null);
        faced.delete(other);
        wants.set(other, clock);
        waiting = [other, ...waiting.filter((x) => x !== other)];
      }
      waiting = waiting.filter((x) => x !== id);
      waitAt.delete(id);
      b.id = id;
      b.how = 'hop';
      trip[k] = blank();
      const at = spotOf(k, id);
      const d = deps.num().drop ?? DROP;
      deps.stations.pose(id, { grab: true });
      deps.stations.hop(id, { x: at.x, z: at.z, height: d.hop, time: d.hopTime, heading: at.heading, then: () => land(k, id) });
    },
    lost() {},
    // (one it has no bottle for hops off from where it hangs: the host lands it on the nearest floor it may stand on)
    off(id) {
      const s = deps.sim().get(id);
      return s ? { x: s.x, z: s.z } : { x: 0, z: 0 };
    },
  };

  /**
   * Its hop to bottle k has come down on its spot: there it drinks, the bar's own still (the sim
   * would put it where a sheep may walk, a step short of the stand, and it would graze there, its
   * head down at the floor).
   */
  const land = (k: number, id: number): void => {
    const b = bottles[k];
    if (b.id !== id || b.how !== 'hop' || deps.stations.ownerOf(id) !== station) return;
    b.how = 'drink';
    Object.assign(trip[k], { t: 0, sips: 0, at: null });
  };

  /** One sheep at a bottle, one frame: on its way, in the air, drinking, pressed, grown. */
  const tend = (k: number, dt: number): void => {
    const sim = deps.sim();
    const n = deps.num();
    const b = bottles[k];
    const tr = trip[k];
    const id = b.id!;
    const s = sim.get(id);
    // Taken by something else (or gone): the bottle is free; what it drank counts still.
    const lost =
      !s ||
      deps.busy(id) ||
      (b.how === 'walk' ? !ok(sim, id) : b.how === 'hop' ? s.held && !deps.stations.has(id) : deps.stations.ownerOf(id) !== station);
    if (lost) {
      // (one the bar still has is let go where it stands: step())
      clear(k);
      wants.set(id, clock);
      return;
    }
    const at = spotOf(k, id);
    if (b.how === 'walk') {
      // At the spot before its place (or as near as it gets), it hops in.
      const from = stepOf(k);
      const d = Math.hypot(s.x - from.x, s.z - from.z);
      if (d < tr.best - 0.05) {
        tr.best = d;
        tr.stall = 0;
      } else tr.stall += dt;
      const there = d < AT_STEP || (going(sim, id, from) && sim.tripOf(id)!.there);
      // (a hop is never more than a step's: one held up further off, going round something on its
      // way, sets off afresh)
      if (there || (tr.stall > STALL && Math.hypot(s.x - at.x, s.z - at.z) < HOP_STUCK)) {
        // (first it turns where it stands, all the way: it hops in facing the bottle)
        if (deps.turn && deps.turn.left(id, at.heading) > FACED) {
          if (!deps.turn.turning(id)) {
            sim.trip(id, null);
            sim.stand(id, 1);
            deps.turn.to(id, at.heading);
          }
        } else if (deps.room && !deps.room.ready(id, at)) {
          // (another stands under the bottle: it waits where it is for that one to hop off)
          sim.trip(id, null);
          sim.stand(id, 0.5);
        } else if (deps.crouch?.still(id) === false) {
          // (with a duck before the hop: it comes to a stop first)
        } else if (deps.stations.seize(id, station)) {
          deps.room?.done(id);
          b.how = 'hop';
          // (the bar's own till it is down: the arc ends on its spot, which is nearer the stand
          // than a sheep may walk; let out, it would come down a step short of it)
          const fly = (): void => {
            if (b.id === id && b.how === 'hop') deps.stations.hop(id, { x: at.x, z: at.z, height: n.hopIn, time: n.hopInTime, heading: at.heading, then: () => land(k, id) });
          };
          if (deps.crouch) deps.crouch.start(id, station, fly);
          else fly();
        }
      } else if (tr.stall > STALL) {
        Object.assign(tr, { best: Infinity, stall: 0 });
        sim.trip(id, null);
        go(sim, id, from, n.pace);
      } else if (!going(sim, id, from)) go(sim, id, from, n.pace);
      return;
    }
    if (b.how === 'hop') {
      // Landed: it drinks (land() above). One put down short of its place after all walks to it again.
      if (!deps.stations.has(id)) {
        b.how = 'walk';
        Object.assign(tr, { best: Infinity, stall: 0 });
      }
      return;
    }
    tr.t += dt;
    // Where it stands and how (./eat-pose.ts). A sip bigger, its place is a little further back:
    // it is drawn there little by little, not put there.
    tr.at ??= { x: at.x, z: at.z };
    const pull = Math.min(1, (b.how === 'grown' ? STEP_BACK_GROWN : STEP_BACK) * dt);
    tr.at.x += (at.x - tr.at.x) * pull;
    tr.at.z += (at.z - tr.at.z) * pull;
    const next = n.first + tr.sips * n.sip;
    deps.stations.pose(id, {
      x: tr.at.x,
      z: tr.at.z,
      heading: at.heading,
      ...drinkPose(b.how, tr.t, tr.sips > 0 ? clock - b.bitAt : Infinity, next - tr.t, s.scale),
    });
    if (b.how === 'drink') {
      while (b.how === 'drink' && tr.t >= n.first + tr.sips * n.sip) {
        tr.sips++;
        b.left = Math.max(0, b.left - 1);
        b.bitAt = clock;
        deps.lambs.drank(id, 1);
        say('sip', k, id);
        if (b.left === 0) {
          b.emptyAt = clock;
          say('empty', k, id);
        }
        if (deps.lambs.ready(id)) {
          b.how = 'hold';
          tr.t = 0;
        } else if (b.left === 0) leave(k, false);
      }
      return;
    }
    if (b.how === 'hold') {
      const u = n.hold > 0 ? Math.min(1, tr.t / n.hold) : 1;
      if (u < 1) {
        deps.ripe?.(id, u);
        return;
      }
      // (bigger where it stands, and back to its spot for its new size)
      deps.lambs.growUp(id);
      b.how = 'grown';
      tr.t = 0;
      say('pop', k, id);
      return;
    }
    if (tr.t >= n.out) leave(k, true);
  };

  /** Keep a waiting sheep at its spot in the patch, facing the bar. */
  const keepAt = (sim: SheepSim, id: number, at: { x: number; z: number }, pace: number): void => {
    const s = sim.get(id);
    if (!s) return;
    if (going(sim, id, at) && !sim.tripOf(id)!.there) return;
    if (Math.hypot(s.x - at.x, s.z - at.z) > STRAY) {
      go(sim, id, at, pace);
      return;
    }
    const row = deps.row();
    if (!faced.has(id) && s.state !== 'Jump') {
      // (turned little by little, deps.turn; at once without one)
      const heading = Math.atan2(-row.ox, -row.oz);
      const turn = deps.turn;
      if (!turn) {
        sim.face(id, heading);
        faced.add(id);
      } else if (turn.left(id, heading) < FACED) faced.add(id);
      else if (!turn.turning(id)) turn.to(id, heading);
    }
    sim.stand(id, 2);
  };

  const milk: Milk = {
    station,
    get bottles() {
      return bottles;
    },
    get waiting() {
      return [...waiting];
    },
    get clock() {
      return clock;
    },
    row: () => deps.row(),
    has: (id) => waiting.includes(id) || bottles.some((b) => b.id === id),
    restOf: (id) => Math.max(0, (wants.get(id) ?? clock) - clock),
    fill() {
      for (let k = 0; k < bottles.length; k++) {
        const b = bottles[k];
        if (b.left === b.full) continue;
        b.left = b.full;
        b.freshAt = clock;
        if (b.on) say('fresh', k);
      }
    },
    boxes: () => milkBoxes(deps.row(), deps.num()),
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
      clock += dt;
      const n = deps.num();
      const count = milkCount(n);
      const full = fullOf(n);
      lay();

      // As many bottles as are out now; a new one comes out full; the sheep at one put away wants another.
      bottles.forEach((b, k) => {
        const on = k < count;
        if (b.full !== full) {
          b.left = Math.min(full, b.left === b.full ? full : b.left);
          b.full = full;
        }
        if (on === b.on) return;
        if (!on && b.id !== null) {
          const id = b.id;
          clear(k);
          wants.set(id, clock);
        }
        b.on = on;
        if (on) {
          b.left = full;
          b.freshAt = clock;
          say('fresh', k);
        }
      });

      // An empty bottle is full again after a while, by itself.
      bottles.forEach((b, k) => {
        if (!b.on || b.left > 0 || b.id !== null || clock - b.emptyAt < n.refill) return;
        b.left = b.full;
        b.freshAt = clock;
        say('fresh', k);
      });

      // Those at the bottles.
      bottles.forEach((b, k) => {
        if (b.on && b.id !== null) tend(k, dt);
      });
      // One the bar has, down on its feet, but no bottle's any more (it was sent away in the air,
      // while it ducked or while it drank: the belt, a bar put away): the meadow's again where it
      // stands. Else nobody would ever let it go.
      for (const id of deps.stations.inside(station)) {
        if (deps.stations.flying(id) || bottles.some((b) => b.on && b.id === id && b.how !== 'walk')) continue;
        deps.stations.settle(id);
      }

      // Who wants to grow: a lamb or a teen, free, that has rested (first seen: it rests first).
      for (const id of [...wants.keys()]) if (!sim.get(id) || !young(id)) wants.delete(id);
      for (const s of sim.sheep) if (young(s.id) && !wants.has(s.id)) wants.set(s.id, clock + n.rest);
      const want = (id: number): boolean => young(id) && !deps.lambs.ready(id) && ok(sim, id) && clock >= (wants.get(id) ?? Infinity) && (deps.may?.(id) ?? true);
      // (with bottles out but every one dry there is nothing to wait for: those waiting wander
      // where they are, and come back when a bottle is full again)
      const none = bottles.some((b) => b.on) && !bottles.some((b) => b.on && b.left > 0);
      if (none)
        for (const id of waiting.filter(want)) {
          const s = sim.get(id);
          faced.delete(id);
          sim.trip(id, null);
          if (s) sim.setHome(id, s.x, s.z);
        }
      waiting = none ? [] : waiting.filter(want);
      if (!none) for (const s of sim.sheep) if (!waiting.includes(s.id) && !bottles.some((b) => b.id === s.id) && want(s.id)) waiting.push(s.id);

      // A free bottle takes the one that has waited longest (to the nearest free bottle) of those
      // that have come to the patch in front: one on its way there from the far side of the field
      // walks there first, and the bottle is not kept for it all that while.
      const near = (id: number): boolean => {
        const s = sim.get(id);
        const at = waitAt.get(id);
        return !!s && !!at && Math.hypot(s.x - at.x, s.z - at.z) < ARRIVED;
      };
      while (waiting.length > 0 && bottles.some(free)) {
        const first = waiting.findIndex(near);
        if (first < 0) break;
        const id = waiting.splice(first, 1)[0];
        const s = sim.get(id)!;
        let best = -1;
        let bestD = Infinity;
        bottles.forEach((b, k) => {
          if (!free(b)) return;
          const d = Math.hypot(b.x - s.x, b.z - s.z);
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        });
        const b = bottles[best];
        b.id = id;
        b.how = 'walk';
        trip[best] = blank();
        waitAt.delete(id);
        go(sim, id, stepOf(best), n.pace);
      }

      // The others wait in the patch in front of the bar.
      for (const id of [...waitAt.keys()]) if (!waiting.includes(id)) waitAt.delete(id);
      for (const id of waiting) {
        if (!waitAt.has(id)) waitAt.set(id, milkWaitSpot(deps.row(), n, sent++));
        keepAt(sim, id, waitAt.get(id)!, n.pace);
      }
    },
  };
  return milk;
}

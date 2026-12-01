// What every level of every upgrade on the third level's line does, and what it costs: one
// table, read from the `level3.` tune group (no three.js, no DOM). The rules (./rules.ts) only
// look things up in it; nothing about a level is written into them.
//
// Tune keys: `<upgrade>Wool<level>` and `<upgrade>Cans<level>`, what the level costs (levels 2
// and up; level 1 is what the line starts with: there is no money on this level, every level is
// paid for with so many blocks of wool and so many cans together), and for each level the values
// below, `<what><level>`.
import type { Tune } from '../config/tune';
import type { Level3Price, UpgradeName } from './api';
import type { BeltMachine } from './layout';
import { BELT_MACHINES } from './layout';
import { balanceVariant } from '../world/variant-balance';

/** The cloning machine, one level. */
export interface CloneLevel {
  /** Seconds between two drops. */
  every: number;
  /** Lambs it drops each time (how many, not settled yet: 1 at every level for now). */
  batch: number;
}

/**
 * Each machine's own upgrade, one value a level. needleDose: how many sizes bigger the needle
 * makes a sheep (0 at level 1). sprayThick: layers of wool the spray gives it. rollersDense:
 * the share of its wool the rollers leave on it (lost; the denser brush gets it all). cannerCans:
 * cans out of one sheep.
 */
export interface SpecialTable {
  needleDose: number[];
  sprayThick: number[];
  rollersDense: number[];
  cannerCans: number[];
}

export interface StoreLevel {
  cap: number;
}

/** A truck size (pickup, van, lorry): its length, metres, and how much one takes of wool, and of cans. */
export interface TruckSize {
  long: number;
  wool: number;
  cans: number;
}

/** What a level costs: so many blocks of wool and so many cans, both paid at once. */
export type Price = Level3Price;

export interface UpgradeTable {
  /** How many lines there are at each level of `lines`. */
  lines: number[];
  clone: CloneLevel[];
  /** Seconds a machine takes with a sheep at the first speed level. */
  time: Record<BeltMachine, number>;
  /** At each speed level, what the machines', the claws' and the belts' seconds are multiplied by. */
  speed: number[];
  /** Seconds a claw takes to lift a lamb out of the trough and set it on its line. */
  clawTime: number;
  /** Seconds the belts take to move on by one tray. */
  shiftTime: number;
  special: SpecialTable;
  woolStore: StoreLevel[];
  canStore: StoreLevel[];
  /** At each level of the trucks' coming: seconds between two trucks of a kind setting off. */
  truckEvery: number[];
  truckSize: TruckSize[];
  /** What each level costs: price[name][level - 1] (nothing for level 1, which the line starts with). */
  price: Record<UpgradeName, Price[]>;
  /** What the last "?" upgrade costs (it comes once every other one is at its top). */
  ask: Price;
}

/**
 * How many levels each upgrade has. lines: 1, 2, then all 4 lines (how many at each level: the
 * table's `lines`). truckSize: pickup, van, lorry.
 */
const LEVELS_OLD: Record<UpgradeName, number> = {
  lines: 3,
  clone: 5,
  speed: 3,
  // (the needle's and the spray's: one level to buy each, late in the shop: a bigger sheep gives a
  // big can, a fluffier one a big block of wool, each counted as two; the rollers' and the canning
  // machine's: none to buy, a sheep always gives one of each)
  needleDose: 2,
  sprayThick: 2,
  rollersDense: 1,
  cannerCans: 1,
  woolStore: 2,
  canStore: 2,
  truckEvery: 3,
  truckSize: 3,
};

/**
 * With ?variant=balance=new (the default, src/market/balance.ts): fewer, bigger purchases. The
 * cloning machine has three levels (it looks as its first, third and fifth did), the whole line's
 * speed two (its first and its third look), the stores none to buy (they are as big as their second
 * level from the start), and the trucks' coming none of its own: a bigger truck also comes more
 * often (truckEvery<level> follows truckSize's level).
 */
export const LEVELS_NEW: Record<UpgradeName, number> = { ...LEVELS_OLD, clone: 3, speed: 2, woolStore: 1, canStore: 1, truckEvery: 1 };

/** The levels in force on this page (chosen as the page loads, by ?variant=balance; plain Node: the old ones). */
export const LEVELS: Record<UpgradeName, number> = { ...(typeof window !== 'undefined' && balanceVariant(window.location.search) === 'new' ? LEVELS_NEW : LEVELS_OLD) };

/**
 * The level an upgrade is drawn as: with fewer levels than it had (balance=new), each level looks as
 * the old one it stands for, the first and the last kept (the cloning machine's three: the old first,
 * third and fifth, its vats). Otherwise the level itself.
 */
export function lookLevel(name: UpgradeName, level: number): number {
  const had = LEVELS_OLD[name];
  const now = LEVELS[name];
  if (now >= had || now <= 1) return level;
  return Math.round(1 + ((level - 1) * (had - 1)) / (now - 1));
}

/** Whether the trucks' coming goes with their size (not bought on its own). */
export const truckEveryBySize = (): boolean => LEVELS.truckEvery <= 1;

/**
 * Upgrades that only come into the shop once others are at their top: the spray's and the needle's
 * once there are all the lines and the whole line's speed is at its top (they come late;
 * which ones, from the balance run that set the prices).
 */
export const OPENS_AFTER: Partial<Record<UpgradeName, readonly UpgradeName[]>> = {
  sprayThick: ['lines', 'speed'],
  needleDose: ['lines', 'speed'],
};

type Num = (key: string) => number;

const levels = <T>(n: number, row: (level: number) => T): T[] => Array.from({ length: n }, (_, i) => row(i + 1));

/** The table from a lookup of `level3.<key>` numbers (tests may give their own). */
export function readTable(num: Num): UpgradeTable {
  const special = (u: keyof SpecialTable, what: string): number[] => levels(LEVELS[u], (l) => (u === 'needleDose' ? l - 1 : num(`${u}${what}${l}`)));
  const store = (s: 'woolStore' | 'canStore'): StoreLevel[] => levels(LEVELS[s], (l) => ({ cap: num(`${s}Cap${l}`) }));
  const price = Object.fromEntries(
    (Object.keys(LEVELS) as UpgradeName[]).map((u) => [
      u,
      levels(LEVELS[u], (l) => (l === 1 ? { wool: 0, cans: 0 } : { wool: Math.max(0, Math.round(num(`${u}Wool${l}`))), cans: Math.max(0, Math.round(num(`${u}Cans${l}`))) })),
    ]),
  ) as Record<UpgradeName, Price[]>;
  return {
    lines: levels(LEVELS.lines, (l) => Math.max(1, Math.round(num(`linesCount${l}`)))),
    clone: levels(LEVELS.clone, (l) => ({
      every: num(`cloneEvery${l}`),
      batch: Math.max(1, Math.round(num(`cloneBatch${l}`))),
    })),
    time: Object.fromEntries(BELT_MACHINES.map((m) => [m, num(`${m}Time`)])) as Record<BeltMachine, number>,
    clawTime: num('clawTime'),
    shiftTime: num('shiftTime'),
    speed: levels(LEVELS.speed, (l) => num(`speed${l}`)),
    special: {
      needleDose: special('needleDose', ''),
      sprayThick: special('sprayThick', 'Layers'),
      rollersDense: special('rollersDense', 'Left'),
      cannerCans: special('cannerCans', 'Per'),
    },
    woolStore: store('woolStore'),
    canStore: store('canStore'),
    truckEvery: levels(truckEveryBySize() ? LEVELS.truckSize : LEVELS.truckEvery, (l) => num(`truckEvery${l}`)),
    truckSize: levels(LEVELS.truckSize, (l) => ({ long: num(`truckLong${l}`), wool: num(`woolTruckCap${l}`), cans: num(`canTruckCap${l}`) })),
    price,
    ask: { wool: Math.max(0, Math.round(num('askWool'))), cans: Math.max(0, Math.round(num('askCans'))) },
  };
}

/** The table as the tune values have it now. */
export function tableFromTune(tune: Tune): UpgradeTable {
  return readTable((k) => tune.get(`level3.${k}` as 'level3.width') as number);
}

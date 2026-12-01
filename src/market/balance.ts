// ?variant=balance=new|old: the levels' numbers as reworked for fewer, bigger purchases (new, the
// default) or as they were before (old). The new numbers are tune values of their own (the
// `balance` group), put in place of the old ones as a level starts, so ?tune shows both and the old
// ones are never changed: with old nothing is put in place and every number is what it was.
import type { Tune } from '../config/tune';
import type { Shop } from './order';
import { ORDER2_MORE, START2 } from '../level2/order';
import type { Icon2, RowId2, Thing2 } from '../level2/order';
import type { CardPicture } from './order';
import { balanceVariant } from '../world/variant-balance';
import type { Balance } from '../world/variant-balance';

export { balanceVariant };
export type { Balance };

/** The page's own (new without a window: plain Node runs set it themselves). */
export function balanceHere(): Balance {
  return typeof window === 'undefined' ? 'new' : balanceVariant(window.location.search);
}

/** The first level's numbers that are not prices: the number that is replaced, and the one that replaces it. */
export const BALANCE1 = [
  // (wool grows back faster: a shorn sheep is full again in about 46 s, not 65, so that there is
  // something to buy soon after the opening wool is spent)
  ['market.pacePerFood', 'balance.perFood1'],
  // (the best grass, bought at once, makes the wool of a bite so many times; the big jump of the level)
  ['market.paceFood3', 'balance.food3'],
  ['level1.most', 'balance.most1'],
] as const;

/** Put the first level's new numbers in place (with balance=new). */
export function applyBalance1(tune: Tune, balance: Balance): void {
  if (balance !== 'new') return;
  for (const [key, by] of BALANCE1) tune.set(key, tune.get(by));
}

/**
 * The second level's cards with balance=new: a second trough, then a second wool cart (each holds
 * the other up: together they double the wool), the milk bar once (two bottles to six, as its third
 * level looks; early, while the flock is small), a second cloning machine, a third trough and cart,
 * the "?". No third cloning machine: past about 20 sheep the carts take no more wool, more sheep
 * only crowd the pen (tests/human-play.ts runs). Prices: tune
 * balance.<id>; the first three (the cart, the machine and the milk bar at their first level, sold
 * only when the level is opened straight, ?dev=level2) cost what they did.
 */
export const ORDER2_NEW_IDS = ['shear1', 'clone1', 'milk1', 'trough2', 'shear2', 'milk3', 'clone2', 'trough3', 'shear3', 'belt'] as const;

/**
 * The pictures of the cards after the first of a thing (balance=new): one more of it is the thing
 * and "+1", no sheep going in and coming out; the milk bar grown is its bottles and "+4" (two to six).
 */
const MORE2: Partial<Record<(typeof ORDER2_NEW_IDS)[number], CardPicture<Icon2>>> = {
  trough2: { in: [], into: 'trough', out: [], times: 1, more: { word: '+1' } },
  shear2: { in: [], into: 'shear', out: [], times: 1, more: { word: '+1' } },
  milk3: { in: [], into: 'milk', out: [], times: 1, more: { word: '+4' } },
  clone2: { in: [], into: 'clone', out: [], times: 1, more: { word: '+1' } },
  trough3: { in: [], into: 'trough', out: [], times: 1, more: { word: '+1' } },
  shear3: { in: [], into: 'shear', out: [], times: 1, more: { word: '+1' } },
};

/** The tune key of a second-level card's price with balance=new (null: as it was). */
export function balancePrice2(id: string): string | null {
  return id === 'shear1' || id === 'clone1' || id === 'milk1' ? null : `balance.${id}`;
}

/** The second level's shop with balance=new: every card on show, three lit (the first three one at a time, as before). */
export function level2ShopNew(): Shop<RowId2, Thing2, Icon2> {
  const order = ORDER2_NEW_IDS.map((id) => {
    const row = ORDER2_MORE.find((r) => r.id === id)!;
    return { ...row, picture: MORE2[id] ?? row.picture };
  });
  // (the dots count what is bought on top of what is there on coming from the first level: the same opened straight)
  return { order, start: START2, most: 3, all: true, dotsFrom: { clone: 1, shear: 1, milk: 1, trough: 1, belt: 0 } };
}

/** The third level's numbers with balance=new: tune balance.l3<key> goes on level3.<key> (./../config/tune.ts). */
export const BALANCE3 = [
  'cloneEvery1', 'cloneEvery2', 'cloneEvery3', 'woolStoreCap1', 'canStoreCap1', 'truckEvery1', 'truckEvery2', 'truckEvery3',
  'woolTruckCap1', 'woolTruckCap2', 'woolTruckCap3', 'canTruckCap1', 'canTruckCap2', 'canTruckCap3', 'speed2',
  'linesWool2', 'linesCans2', 'cloneWool2', 'cloneCans2', 'truckSizeWool2', 'truckSizeCans2', 'linesWool3', 'linesCans3',
  'cloneWool3', 'cloneCans3', 'speedWool2', 'speedCans2', 'truckSizeWool3', 'truckSizeCans3', 'sprayThickWool2', 'sprayThickCans2',
  'needleDoseWool2', 'needleDoseCans2', 'askWool', 'askCans',
] as const;

/** Put the third level's new numbers in place (with balance=new; its levels are chosen as the page loads, src/level3/upgrades.ts). */
export function applyBalance3(tune: Tune, balance: Balance): void {
  if (balance !== 'new') return;
  for (const key of BALANCE3) tune.set(`level3.${key}` as 'level3.askWool', tune.get(`balance.l3${key}` as 'balance.l3askWool'));
}

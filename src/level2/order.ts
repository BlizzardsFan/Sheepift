// What the second level sells and in which order: one table, the same shape as the first level's
// (../market/order.ts). To change the order, move the rows; to change a price, tune `market2`.
// Plain data (tests/level2-shop.test.ts).
//
// Free at the start: one trough (only the grown sheep eat at it; it fills again by itself); no wool
// but what the flock brought from the first level, shaken off by hand. For sale, ten times: the
// wool cart (bought, then a second and a third), the cloning machine (bought, then a
// second), the milk bar the lambs grow up at (with two bottles, then the same bar longer, with four), a second and a
// third trough, and last, alone once everything else is bought, a "?" that takes the flock to
// the next level (as the first level's cloth: the level ends when there is the wool for it; how it
// goes out is ./out/super-vac.ts, or the belt with ?variant=out2=belt).
import type { CardPicture, Row, Shop } from '../market/order';

export type Thing2 = 'clone' | 'shear' | 'milk' | 'trough' | 'belt';

export type RowId2 = 'shear1' | 'clone1' | 'milk1' | 'shear2' | 'trough2' | 'clone2' | 'milk2' | 'shear3' | 'trough3' | 'clone3' | 'milk3' | 'belt';

/** Its pictures: some of the first level's files, the rest drawn on the page (./shop-icons.ts). */
export type Icon2 = 'sheep-full' | 'sheep-bare' | 'wool' | 'arrow' | 'clone' | 'lamp' | 'lamb' | 'teen' | 'shear' | 'trough' | 'milk' | 'milk-long' | 'milk-six' | 'belt' | 'question';


// (one sheep in, two out, at one machine, whichever of the three it is; the sheep small by it, as they are on the field)
const clone: CardPicture<Icon2> = { in: ['sheep-full'], into: 'clone', out: ['sheep-full'], times: 2, beside: 0.72 };
// (a sheep in wool in, wool out, at one cart, whichever of the three it is; the sheep and the wool small by it, as by the machine)
const shear: CardPicture<Icon2> = { in: ['sheep-full'], into: 'shear', out: ['wool'], times: 1, beside: 0.72 };
// (a bare sheep in, a sheep in wool out, at one trough, whichever it is; the sheep small by it too)
const trough: CardPicture<Icon2> = { in: ['sheep-bare'], into: 'trough', out: ['sheep-full'], times: 1, beside: 0.72 };
// (a lamb in, so many young sheep out at once: the bar with 2 bottles, then the same bar longer, with 4)
const milk = (bottles: 2 | 4 | 6): CardPicture<Icon2> => ({ in: ['lamb'], into: bottles === 6 ? 'milk-six' : bottles === 4 ? 'milk-long' : 'milk', out: ['teen'], times: bottles });

/** The order things come up in. The first wool cart first, alone (till then the wool is shaken off by hand), then the cloning machine, alone, then the first milk bar, alone; then two at once, of different things. */
export const ORDER2: readonly Row<RowId2, Thing2, Icon2>[] = [
  { id: 'shear1', thing: 'shear', level: 1, alone: true, picture: shear },
  { id: 'clone1', thing: 'clone', level: 1, alone: true, picture: clone },
  { id: 'milk1', thing: 'milk', level: 1, alone: true, picture: milk(2) },
  { id: 'trough2', thing: 'trough', level: 2, picture: trough },
  { id: 'clone2', thing: 'clone', level: 2, picture: clone },
  { id: 'shear2', thing: 'shear', level: 2, picture: shear },
  { id: 'milk2', thing: 'milk', level: 2, picture: milk(4) },
  // (the third cart up right after the milk bar grows, well before the end)
  { id: 'shear3', thing: 'shear', level: 3, picture: shear },
  { id: 'trough3', thing: 'trough', level: 3, picture: trough },
  // (the last card, alone once everything else is bought: a "?", not turned over; bought, the level goes out. Its id is still `belt`, as its price's is)
  { id: 'belt', thing: 'belt', level: 1, alone: true, picture: { in: [], into: 'question', out: [], times: 1 } },
];

/**
 * The level every thing starts at: no cloning machine, no wool cart, no milk bar, one trough,
 * no belt. The levels are what tune level2.clone / shearers / milk / troughs are set to.
 */
export const START2: Readonly<Record<Thing2, number>> = { clone: 0, shear: 0, milk: 0, trough: 1, belt: 0 };

/** The tune value each thing's level is (the belt has none: it ends the level). */
export const LEVEL_KEY = { clone: 'level2.clone', shear: 'level2.shearers', milk: 'level2.milk', trough: 'level2.troughs' } as const;

export const SHOP2: Shop<RowId2, Thing2, Icon2> = { order: ORDER2, start: START2, most: 2 };

/**
 * With ?variant=l2more=on (./more.ts): a third cloning machine and the milk bar grown once more, in
 * among the last ones (where the balance run put them, tools/balance.mjs: so that it is never long
 * between two purchases). Their cards as the level before's: one more of the same.
 */
export const ORDER2_MORE: readonly Row<RowId2, Thing2, Icon2>[] = [
  ...ORDER2.slice(0, -2),
  { id: 'clone3', thing: 'clone', level: 3, picture: clone },
  { id: 'trough3', thing: 'trough', level: 3, picture: trough },
  { id: 'milk3', thing: 'milk', level: 3, picture: milk(6) },
  ORDER2[ORDER2.length - 1],
];
export const SHOP2_MORE: Shop<RowId2, Thing2, Icon2> = { order: ORDER2_MORE, start: START2, most: 2 };

/** The cards that cost tune market2.<id>More instead of market2.<id> with l2more (the balance run's prices). */
export const REPRICED: ReadonlySet<RowId2> = new Set(['trough2', 'clone2', 'shear2', 'milk2', 'shear3', 'trough3', 'belt']);

/** The tune key of a card's price, with or without l2more. */
export const priceKey = (id: RowId2, more: boolean): string => (more && REPRICED.has(id) ? `market2.${id}More` : `market2.${id}`);

/**
 * The shop when the flock came from the first level (src/trans1/**): every thing is there at level
 * 1 already, free (the cloning machine, a wool cart, the milk bar, a trough), so those first cards
 * are left out; the rest as in the shop it is given (SHOP2, or SHOP2_MORE with l2more).
 */
export function carriedShop(base: Shop<RowId2, Thing2, Icon2> = SHOP2): Shop<RowId2, Thing2, Icon2> {
  const start: Record<Thing2, number> = { clone: 1, shear: 1, milk: 1, trough: 1, belt: 0 };
  return { ...base, start, order: base.order.filter((row) => row.thing === 'belt' || row.level > start[row.thing]) };
}

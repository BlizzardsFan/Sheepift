// What the first level sells and in which order: one table. To change the order, move the rows; to
// change a price, tune `market`. Plain data (tests/market-logic.test.ts). The shape of a table
// (Row, Shop) is the same for every level; the second level's is src/level2/order.ts.

export type Thing = 'stand' | 'house' | 'cake' | 'grass' | 'cloth';

/** The little pictures a card is put together from (./icons.ts). */
export type Icon =
  | 'sheep-full'
  | 'sheep-bare'
  | 'lamb'
  | 'teen'
  | 'wool'
  | 'heart'
  | 'cake'
  | 'grass-1'
  | 'grass-2'
  | 'grass-3'
  | 'stand'
  | 'house'
  | 'arrow'
  | 'cloth'
  | 'question';

/** What a card shows: this goes in, into this, and that comes out. `I`: the names of the pictures (./icons.ts). */
export interface CardPicture<I extends string = Icon> {
  in: readonly I[];
  /** The thing itself, in the middle (null: an arrow only). */
  into: I | null;
  out: readonly I[];
  /** So many at once (1, 2, 4, 6): the pictures on the right come so many times, and the one on the left. */
  times: 1 | 2 | 4 | 6;
  /** A row of so many of these over the left side. */
  mark?: { icon: I; times: 1 | 2 | 3 | 4 };
  /** The pictures at its sides are drawn this many times as big (left out: 1): by a thing much bigger than a sheep the sheep are small. */
  beside?: number;
  /**
   * One more of a thing there already, or more of it at once: the thing alone (`into`, no sheep
   * going in and out), and by it a word in the digits' hand (`word`: "+1", "×4") or a bigger stamp
   * (`icon`: the heart). `in` and `out` are left empty.
   */
  more?: { word?: string; icon?: I };
}

/** One row of a table. `Id`: its name (also the key of its price); `T`: the thing it sets; `I`: its pictures. */
export interface Row<Id extends string = RowId, T extends string = Thing, I extends string = Icon> {
  /** Also the key of its price: tune market.<id> (the first level). */
  id: Id;
  thing: T;
  /** The level the thing is set to when this is bought. */
  level: number;
  /** Nothing further down the table is for sale before this is bought. */
  alone?: boolean;
  /** Not for sale before this is so (asked of the level: MarketRules.holds). */
  when?: string;
  picture: CardPicture<I>;
}

/** What a level sells: its table, the level every thing starts at, how many cards are up at once at most. */
export interface Shop<Id extends string = string, T extends string = string, I extends string = string> {
  order: readonly Row<Id, T, I>[];
  start: Readonly<Record<T, number>>;
  most: number;
  /**
   * Every card not bought yet shows, in the table's order, from the start: those up (at most `most`)
   * as always, the rest dark with their price ('locked', not to be bought yet). Left out: only
   * those up show.
   */
  all?: boolean;
  /** The level each thing is counted from for the level dots, where not `start` (a level that is opened straight sells what is always there when it is come to). */
  dotsFrom?: Readonly<Record<T, number>>;
}

export type RowId =
  | 'stand1'
  | 'stand2'
  | 'stand3'
  | 'house1'
  | 'house2'
  | 'house3'
  | 'cake1'
  | 'cake2'
  | 'cake3'
  | 'grass2'
  | 'grass3'
  | 'cloth';

const stand = (times: 1 | 2 | 4): CardPicture => ({ in: ['sheep-full'], into: 'stand', out: ['wool'], times });
// (one pair and one lamb at every level: what is new is the hearts)
const house = (hearts: 1 | 2 | 3): CardPicture => ({ in: ['sheep-full', 'sheep-full'], into: 'house', out: ['lamb'], times: 1, mark: { icon: 'heart', times: hearts } });
const cake = (times: 1 | 2 | 4): CardPicture => ({ in: ['lamb'], into: 'cake', out: ['teen'], times });

/** The order things come up in. The first three come one at a time; after them MOST are up at once, of different things. */
export const ORDER: readonly Row[] = [
  { id: 'stand1', thing: 'stand', level: 1, alone: true, picture: stand(1) },
  { id: 'house1', thing: 'house', level: 1, alone: true, picture: house(1) },
  { id: 'cake1', thing: 'cake', level: 1, alone: true, picture: cake(1) },
  { id: 'stand2', thing: 'stand', level: 2, picture: stand(2) },
  { id: 'grass2', thing: 'grass', level: 2, picture: { in: ['grass-1'], into: null, out: ['grass-2'], times: 1 } },
  { id: 'cake2', thing: 'cake', level: 2, picture: cake(2) },
  { id: 'house2', thing: 'house', level: 2, picture: house(2) },
  { id: 'stand3', thing: 'stand', level: 3, picture: stand(4) },
  { id: 'grass3', thing: 'grass', level: 3, picture: { in: ['grass-2'], into: null, out: ['grass-3'], times: 1 } },
  { id: 'cake3', thing: 'cake', level: 3, picture: cake(4) },
  { id: 'house3', thing: 'house', level: 3, picture: house(3) },
  { id: 'cloth', thing: 'cloth', level: 1, when: 'scarce', picture: { in: [], into: 'cloth', out: [], times: 1 } },
];

/**
 * The order with ?variant=balance=new (the default, ./balance.ts): fewer, bigger purchases. The
 * stand, the house and the cake go from nothing to their first level and then straight to their
 * last (the second level is left out: each looks as that level always did), the grass straight to
 * its best, then the cloth. Prices: tune balance.<id>.
 */
const row = (id: RowId): Row => ORDER.find((r) => r.id === id)!;
export const ORDER_NEW: readonly Row[] = [
  row('stand1'),
  row('house1'),
  { ...row('cake1'), alone: false },
  // (after the first of a thing, no sheep going in and coming out: the thing and what it gets, a
  // bigger heart; four seats at the stand, four plates of cake; the better grass itself, drawn as
  // its second level, the way the meadow shows it once bought)
  { ...row('house3'), picture: { in: [], into: 'house', out: [], times: 1, more: { icon: 'heart' } } },
  { ...row('grass3'), picture: { in: [], into: 'grass-2', out: [], times: 1 } },
  { ...row('stand3'), picture: { in: [], into: 'stand', out: [], times: 1, more: { word: '×4' } } },
  { ...row('cake3'), picture: { in: [], into: 'cake', out: [], times: 1, more: { word: '×4' } } },
  row('cloth'),
];

/** How many cards are up at once with balance=new, at most (after the first two, which come one at a time). */
export const MOST_NEW = 3;

/** The tune key of a card's price, with balance=new or old. */
export const priceKey1 = (id: RowId, balance: 'new' | 'old'): string => (balance === 'new' ? `balance.${id}` : `market.${id}`);

/** The level every thing starts at. */
export const START: Readonly<Record<Thing, number>> = { stand: 0, house: 0, cake: 0, grass: 1, cloth: 0 };

/** How many cards are up at once, at most. */
export const MOST = 2;

/** The first level's shop, all in one. */
export const LEVEL1_SHOP: Shop<RowId, Thing, Icon> = { order: ORDER, start: START, most: MOST };

/**
 * The last card (the cloth) as the three levels' ends are alike (?variant=q1=all, the default): a
 * "?" (never turned over), up only once every other card is bought. ?variant=q1=old: the cloth's
 * own picture, up once the grass runs short or nothing else has been left to buy for a while.
 * Bought, it is the cloth either way (what comes after is the same).
 */
export type LastCard = 'all' | 'old';

/** What ?variant=q1=all|old asks for (pure); all without it. */
export function lastCardVariant(search: string): LastCard {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'q1' && (setting === 'all' || setting === 'old')) return setting;
    }
  }
  return 'all';
}

/** The first level's shop with its last card as `mode` has it, and its cards as `balance` has them (old without it). */
export function level1Shop(mode: LastCard, balance: 'new' | 'old' = 'old'): Shop<RowId, Thing, Icon> {
  const rows = balance === 'new' ? ORDER_NEW : ORDER;
  const most = balance === 'new' ? MOST_NEW : MOST;
  const all = balance === 'new';
  if (mode === 'old') return balance === 'new' ? { order: rows, start: START, most, all } : LEVEL1_SHOP;
  const order = rows.map((row) => (row.thing === 'cloth' ? { ...row, picture: { in: [], into: 'question' as const, out: [], times: 1 as const } } : row));
  return all ? { order, start: START, most, all } : { order, start: START, most };
}

/**
 * May the last card come up (pure)? all: every other card had (`levels`: each thing's level now;
 * `order`: the shop's table, the first level's old one without it); old: the grass short
 * (`scarce`), or nothing else left to buy for `wait` s (`idle`).
 */
export function lastCardHolds(mode: LastCard, levels: Readonly<Record<string, number>>, scarce: boolean, idle: number, wait: number, order: readonly Row[] = ORDER): boolean {
  if (mode === 'old') return scarce || idle >= wait;
  return order.every((row) => row.when !== undefined || (levels[row.thing] ?? 0) >= row.level);
}

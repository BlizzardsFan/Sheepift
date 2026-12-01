// A level's shop: what is for sale now, what shows of it, paying for it, from the level's table
// (./order.ts: the first level's, the default; ../level2/order.ts). Plain numbers on the wool bank
// and the bus; no three.js and no DOM (tests/market-logic.test.ts, tests/level2-shop.test.ts).
import type { Bus } from '../game/bus';
import type { WoolBank } from '../wool/bank';
import { LEVEL1_SHOP } from './order';
import type { Row, RowId, Shop, Thing } from './order';

/**
 * hidden: not shown yet; shadow: a grey outline, saving up; ready: there is enough wool for it;
 * locked: shown dark with its price but not for sale yet (a shop that shows every card, Shop.all).
 */
export type CardState = 'hidden' | 'shadow' | 'ready' | 'locked';

export interface Card<Id extends string = RowId, T extends string = Thing> {
  row: Row<Id, T, string>;
  price: number;
  state: CardState;
  /** How much of the price there is, 0 .. 1. */
  share: number;
}

export interface MarketRules<Id extends string = RowId> {
  price(id: Id): number;
  /** A card shows once there is this share of its price (and stays). */
  reveal(): number;
  /** Is this so now? */
  holds(when: string): boolean;
}

export interface Market<Id extends string = RowId, T extends string = Thing> {
  /** What is up now, in the order of the table (the hidden ones too). */
  cards(): Card<Id, T>[];
  /** Pay for it: true and `market:buy`, or false, `market:deny` and nothing changes. */
  buy(id: Id): boolean;
  /** The level each thing is at. */
  readonly levels: Readonly<Record<T, number>>;
  readonly bought: readonly Id[];
  /** Everything but the last card is had, for nothing, and that one is up (to look at the end of the level). */
  rush(): void;
  /**
   * A saved game put back: every row up to the level saved for its thing is had, as if bought, but
   * nothing is paid and nothing is said on the bus (the things on the meadow follow `levels`).
   */
  grant(levels: Readonly<Record<string, number>>): void;
  /** Look again: cards that show and that light up are told on the bus. */
  step(): void;
}

/** The rows that are up now: at most `most`, of different things, from the top of the table. */
export function rowsUp<R extends Row<string, string, string>>(order: readonly R[], bought: ReadonlySet<string>, holds: (when: string) => boolean, most: number): R[] {
  const up: R[] = [];
  for (const row of order) {
    if (up.length >= most) break;
    if (bought.has(row.id)) continue;
    if (row.when && !holds(row.when)) continue;
    if (up.some((r) => r.thing === row.thing)) continue;
    if (row.alone) {
      if (up.length === 0) up.push(row);
      break;
    }
    up.push(row);
  }
  return up;
}

/** The first level's shop by default; another level passes its own (`shop`). */
export function createMarket(bank: WoolBank, bus: Bus, rules: MarketRules): Market;
export function createMarket<Id extends string, T extends string>(bank: WoolBank, bus: Bus, rules: MarketRules<Id>, shop: Shop<Id, T>): Market<Id, T>;
export function createMarket(bank: WoolBank, bus: Bus, rules: MarketRules<string>, shop: Shop = LEVEL1_SHOP): Market<string, string> {
  const { order, most, all } = shop;
  const bought: string[] = [];
  const have = new Set<string>();
  const shown = new Set<string>();
  const lit = new Set<string>();
  /** Up once: up until it is bought (a meadow that grew back does not take a card away). */
  const held = new Set<string>();
  const levels: Record<string, number> = { ...shop.start };
  const price = (id: string): number => Math.max(1, Math.round(rules.price(id)));

  const holds = (when: string): boolean => order.some((r) => r.when === when && held.has(r.id)) || rules.holds(when);
  const cards = (): Card<string, string>[] => {
    const up = rowsUp(order, have, holds, most);
    const of = (row: Row<string, string, string>, locked: boolean): Card<string, string> => {
      const cost = price(row.id);
      const share = Math.min(1, bank.total / cost);
      const state: CardState = locked ? 'locked' : share >= 1 ? 'ready' : all || shown.has(row.id) || share >= rules.reveal() ? 'shadow' : 'hidden';
      return { row, price: cost, state, share };
    };
    if (!all) return up.map((row) => of(row, false));
    // (every card not bought, in the table's order; those not up are dark)
    return order.filter((row) => !have.has(row.id)).map((row) => of(row, !up.includes(row)));
  };

  return {
    cards,
    levels,
    bought,
    buy(id) {
      const card = cards().find((c) => c.row.id === id);
      if (!card || card.state !== 'ready' || !bank.spend(card.price)) {
        bus.emit('market:deny', { id });
        return false;
      }
      have.add(id);
      bought.push(id);
      held.delete(id);
      levels[card.row.thing] = card.row.level;
      bus.emit('market:buy', { id, thing: card.row.thing, level: card.row.level, price: card.price });
      return true;
    },
    grant(saved) {
      for (const row of order) {
        const to = saved[row.thing];
        if (to === undefined || row.level > to || have.has(row.id)) continue;
        have.add(row.id);
        bought.push(row.id);
        held.delete(row.id);
        levels[row.thing] = Math.max(levels[row.thing] ?? 0, row.level);
      }
    },
    rush() {
      for (const row of order) {
        if (row.when) held.add(row.id);
        else if (!have.has(row.id)) {
          have.add(row.id);
          bought.push(row.id);
          levels[row.thing] = Math.max(levels[row.thing], row.level);
          bus.emit('market:buy', { id: row.id, thing: row.thing, level: row.level, price: 0 });
        }
      }
      for (const row of order) if (row.when) bus.emit('market:up', { id: row.id });
    },
    step() {
      for (const c of cards()) {
        const id = c.row.id;
        // (a dark card is not up yet: nothing is said of it)
        if (c.state === 'locked') continue;
        if (c.row.when && !held.has(id)) {
          held.add(id);
          bus.emit('market:up', { id });
        }
        if (c.state !== 'hidden' && !shown.has(id)) {
          shown.add(id);
          bus.emit('market:show', { id });
        }
        if (c.state === 'ready' && !lit.has(id)) {
          lit.add(id);
          bus.emit('market:ready', { id });
        } else if (c.state !== 'ready') lit.delete(id);
      }
    },
  };
}

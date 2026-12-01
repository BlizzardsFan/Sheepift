// The seed shop's rules: what a bag costs, paying for it, the bag in the hand, giving it back.
// Plain numbers on the wool bank and the bus; no three.js and no DOM (tests/shop-logic.test.ts).
import type { Bus } from '../game/bus';
import type { WoolBank } from '../wool/bank';

/** The grades on sale, one slot each, left to right. */
export const SHOP_GRADES = [2, 3, 4] as const;
export type ShopGrade = (typeof SHOP_GRADES)[number];

/** The sets of prices that can be picked (tune shop.prices, ?variant=prices=). */
export const PRICE_SETS = ['a', 'b', 'c'] as const;
export type PriceSet = (typeof PRICE_SETS)[number];

/** The tune key of the price of one grade in one set: shop.b3 = set b, grade 3. */
export function priceKey(set: PriceSet, grade: ShopGrade): `shop.${PriceSet}${ShopGrade}` {
  return `shop.${set}${grade}`;
}

/** A bag that was paid for and is in the hand: which grade, and what was paid (what comes back if it is given back). */
export interface Bag {
  grade: ShopGrade;
  price: number;
}

export type BuyResult =
  /** Paid; the bag is in the hand. `swapped`: the bag that was in the hand before, given back. */
  | { ok: true; bag: Bag; swapped: Bag | null }
  /** Not enough wool (counting what the bag in hand would bring back): nothing changed. */
  | { ok: false; why: 'poor' }
  /** The same bag again: it went back on its shelf and its wool came back. */
  | { ok: true; bag: null; swapped: Bag };

export interface Shop {
  /** The bag in the hand, or null. */
  readonly hand: Bag | null;
  /** What a bag of this grade costs now. */
  price(grade: ShopGrade): number;
  /** Would buy(grade) work now (a bag in hand counts with what it would bring back)? */
  canBuy(grade: ShopGrade): boolean;
  /**
   * Pay for a bag of `grade` and take it in the hand. A bag already in the hand is given back
   * first (its wool too); the same grade again just puts the bag back.
   */
  buy(grade: ShopGrade): BuyResult;
  /** Give the bag in hand back: its wool comes back. Returns it, or null if the hand was empty. */
  refund(): Bag | null;
  /** The bag in hand was used up (sown). Returns it, or null if the hand was empty. */
  use(): Bag | null;
}

export function createShop(bank: WoolBank, bus: Bus, priceOf: (grade: ShopGrade) => number): Shop {
  let hand: Bag | null = null;
  const price = (grade: ShopGrade): number => Math.max(1, Math.round(priceOf(grade)));
  const giveBack = (): Bag | null => {
    const bag = hand;
    if (!bag) return null;
    hand = null;
    bus.emit('seed:refund', { grade: bag.grade, price: bag.price });
    bank.add(bag.price);
    return bag;
  };
  return {
    get hand() {
      return hand;
    },
    price,
    canBuy(grade) {
      if (hand?.grade === grade) return true;
      return bank.total + (hand?.price ?? 0) >= price(grade);
    },
    buy(grade) {
      if (hand?.grade === grade) return { ok: true, bag: null, swapped: giveBack()! };
      const cost = price(grade);
      if (bank.total + (hand?.price ?? 0) < cost) {
        bus.emit('shop:deny', { grade, why: 'poor' });
        return { ok: false, why: 'poor' };
      }
      const swapped = giveBack();
      if (!bank.spend(cost)) {
        // Cannot happen (checked above); never leave the hand holding something unpaid.
        bus.emit('shop:deny', { grade, why: 'poor' });
        return { ok: false, why: 'poor' };
      }
      hand = { grade, price: cost };
      bus.emit('shop:buy', { grade, price: cost });
      return { ok: true, bag: hand, swapped };
    },
    refund: giveBack,
    use() {
      const bag = hand;
      hand = null;
      return bag;
    },
  };
}

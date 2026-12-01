// How much wool there is. One number, kept here and nowhere else; it is not saved.
// No three.js and no DOM (tests/wool-bank.test.ts).
import type { Bus } from '../game/bus';

export interface WoolBank {
  readonly total: number;
  /** Add wool (whole puffs; nothing happens for 0 or less) and tell everyone: `wool:bank` with the amount and the new total. */
  add(amount: number): void;
  /**
   * Pay wool (whole puffs): true and `wool:spend` with the amount and the new total if there is
   * that much; false and nothing changes if there is not (or for 0 or less).
   */
  spend(amount: number): boolean;
}

export function createWoolBank(bus: Bus): WoolBank {
  let total = 0;
  return {
    get total() {
      return total;
    },
    add(amount) {
      const n = Math.floor(amount);
      if (!(n > 0)) return;
      total += n;
      bus.emit('wool:bank', { amount: n, total });
    },
    spend(amount) {
      const n = Math.floor(amount);
      if (!(n > 0) || n > total) return false;
      total -= n;
      bus.emit('wool:spend', { amount: n, total });
      return true;
    },
  };
}

// The third level's state (rules.ts state()) is made anew on every call: a full copy of every
// sheep, good, truck and lamb. Many things read it each frame. This keeps the copy made last until
// the line changes (a step, a buy, a level set, the wool and cans the player has, the stores, or numbers read anew), so
// the readers between two changes share one object. Readers must not write into it.
import type { Level3State } from './api';
import type { Line } from './rules';

export interface StateOnce extends Line {
  /** Something the state is made from changed outside the line (its numbers): make it anew. */
  changed(): void;
}

export function stateOnce(line: Line): StateOnce {
  let kept: Level3State | null = null;
  // (also forgotten before a change: a reader in the middle of one, such as a bus listener during
  // a step, gets a copy of that moment, and it is not kept past the change)
  const changing =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): R => {
      kept = null;
      try {
        return fn(...args);
      } finally {
        kept = null;
      }
    };
  return {
    step: changing(line.step),
    set: changing(line.set),
    buy: changing(line.buy),
    setBank: changing(line.setBank),
    stock: changing(line.stock),
    fill: changing(line.fill),
    state: () => (kept ??= line.state()),
    changed: () => {
      kept = null;
    },
    get made() {
      return line.made;
    },
    level: (name) => line.level(name),
    price: (name) => line.price(name),
    allTop: () => line.allTop(),
  };
}

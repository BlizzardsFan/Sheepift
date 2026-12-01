// The third level's last card: a "?" (it is never turned over; the player does not know what it is).
// It comes into the shop once every upgrade is at its top (Level3State.allTop), costs wool and cans
// as the other cards do (Level3State.ask, tune level3.askWool / askCans), and is bought at a press
// with enough of both: that is the end of the game (src/ending/**). Bought once, it stays bought in
// the saved game (held.asked = 1). A level opened again from that save (the game kept after its end,
// ./ask-end.ts, or a reload while the end was on) has the "?" up again: pressed, nothing is paid and
// the end begins again. From the first purchase on, the running counts stand still (the end's
// numbers are this game's, src/game/stats.ts holdStats).
//
// The rules (./rules.ts) keep only its price; what is paid comes off the bank here, through the
// line's own setBank, and the bus hears it as any purchase (level3:buy, thing 'ask').
import type { Bus } from '../game/bus';
import { keepLevel } from '../game/saving';
import { holdStats } from '../game/stats';
import type { Level3Price, Level3State } from './api';

/** The name the card and the purchase go by. */
export const ASK = 'ask';

/**
 * Is the "?" in the shop now (pure)? Every upgrade at its top, and not bought yet, or bought in a
 * game before this page (`again`: the save says so; it is up again, for nothing).
 */
export function askUp(s: Pick<Level3State, 'allTop'>, bought: boolean, again = false): boolean {
  return s.allTop && (!bought || again);
}

/** What it costs now (pure): its price; nothing when it was bought before this page; null when not up. */
export function askPrice(s: Pick<Level3State, 'allTop' | 'ask'>, bought: boolean, again = false): Level3Price | null {
  if (!askUp(s, bought, again)) return null;
  return again ? { wool: 0, cans: 0 } : s.ask;
}

/** Is there enough of both for it (pure)? `have`: what the tags show. */
export function askPaid(price: Level3Price, have: { wool: number; cans: number }): boolean {
  return have.wool >= price.wool && have.cans >= price.cans;
}

export interface Level3Ask {
  /** Has it been bought (on this page, or before, as the save has it)? */
  readonly bought: boolean;
  /** Is it in the shop now? */
  up(): boolean;
  /** What its tag shows: its price, nothing to pay (bought in a game before this page), or null (not up). */
  price(): Level3Price | null;
  /**
   * The player presses it: paid and begun when it is up and there is enough of both (`have`, what
   * the tags show); false (nothing paid) otherwise.
   */
  buy(have: { wool: number; cans: number }): boolean;
}

export interface Level3AskDeps {
  state: () => Level3State;
  setBank: (wool: number, cans: number) => void;
  bus: Bus;
  /** What buying it begins (the ending). */
  begin: () => void;
}

export function createLevel3Ask(deps: Level3AskDeps): Level3Ask {
  let bought = false;
  /** Bought in a game before this page (the save says so): up again, for nothing, until pressed. */
  let again = false;
  // (its part of the save: src/game/saving.ts merges what each part holds)
  keepLevel({
    read: () => (bought ? { held: { asked: 1 } } : {}),
    apply(saved) {
      if ((saved.held.asked ?? 0) < 1) return;
      bought = true;
      again = true;
      holdStats(true);
    },
  });
  const up = (): boolean => askUp(deps.state(), bought, again);
  return {
    get bought() {
      return bought;
    },
    up,
    price: () => askPrice(deps.state(), bought, again),
    buy(have) {
      if (!up()) return false;
      if (again) {
        // (paid for in the game before: the end again, nothing paid, nothing counted)
        again = false;
        deps.begin();
        return true;
      }
      const s = deps.state();
      if (!askPaid(s.ask, have)) return false;
      bought = true;
      deps.setBank(Math.max(0, s.bank.wool - s.ask.wool), Math.max(0, s.bank.cans - s.ask.cans));
      deps.bus.emit('level3:buy', { thing: ASK, level: 1, wool: s.ask.wool, cans: s.ask.cans });
      // (the game is over: its counts stand as they are now, for the end's numbers and after)
      holdStats(true);
      deps.begin();
      return true;
    },
  };
}

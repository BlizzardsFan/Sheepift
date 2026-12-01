// What the player did in the first level, and when: how often a sheep was shaken, where sheep were
// carried to, what was bought. For balancing. Plain numbers (tests/market-log.test.ts).
import { logWords } from '../dev/level-log-words';
import type { Drag } from './drags';

export type LogEntry =
  /** One sheep held once and shaken: how many shakes, how many puffs came off. `t`: the first shake. */
  | { t: number; what: 'shake'; id: number; times: number; puffs: number }
  /** A sheep carried somewhere: to a station by its name, or put down on the ground so far from where it was. */
  | { t: number; what: 'drag'; id: number; to: string; metres: number }
  | { t: number; what: 'buy'; id: string; price: number }
  | { t: number; what: 'lamb' }
  | { t: number; what: 'done' };

export interface LogReport {
  /** Seconds since the start. */
  seconds: number;
  /** Wool made so far, in puffs (spent or not). */
  wool: number;
  /** Times a sheep was held and shaken, single shakes, and the puffs they brought. */
  shaken: number;
  shakes: number;
  shakenPuffs: number;
  /** Sheep carried, by where to. */
  drags: Record<string, number>;
  bought: { id: string; price: number; t: number }[];
  lambs: number[];
  events: LogEntry[];
  /** The same in words, to copy. */
  text: string;
}

export interface LevelLog {
  shake(t: number, id: number, puffs: number): void;
  drag(t: number, drag: Drag): void;
  buy(t: number, id: string, price: number): void;
  lamb(t: number): void;
  done(t: number): void;
  wool(puffs: number): void;
  report(now: number): LogReport;
}

/** Put down nearer than this to where it was taken: not a drag (it was only held, or shaken). */
export const DRAG_FROM = 1.5;

export function createLevelLog(): LevelLog {
  const events: LogEntry[] = [];
  let made = 0;
  return {
    shake(t, id, puffs) {
      const last = events[events.length - 1];
      if (last?.what === 'shake' && last.id === id) {
        last.times++;
        last.puffs += puffs;
        return;
      }
      events.push({ t, what: 'shake', id, times: 1, puffs });
    },
    drag(t, d) {
      const metres = Math.hypot(d.x - d.fromX, d.z - d.fromZ);
      if (d.to === 'ground' && metres < DRAG_FROM) return;
      events.push({ t, what: 'drag', id: d.id, to: d.to, metres });
    },
    buy(t, id, price) {
      events.push({ t, what: 'buy', id, price });
    },
    lamb(t) {
      events.push({ t, what: 'lamb' });
    },
    done(t) {
      events.push({ t, what: 'done' });
    },
    wool(puffs) {
      made += puffs;
    },
    report(now) {
      const shaken = events.filter((e) => e.what === 'shake');
      const drags: Record<string, number> = {};
      for (const e of events) if (e.what === 'drag') drags[e.to] = (drags[e.to] ?? 0) + 1;
      const bought = events.filter((e) => e.what === 'buy').map((e) => ({ id: e.id, price: e.price, t: e.t }));
      const lambs = events.filter((e) => e.what === 'lamb').map((e) => e.t);
      const shakes = shaken.reduce((n, e) => n + e.times, 0);
      const shakenPuffs = shaken.reduce((n, e) => n + e.puffs, 0);
      return { seconds: now, wool: made, shaken: shaken.length, shakes, shakenPuffs, drags, bought, lambs, events: events.map((e) => ({ ...e })), text: logWords({ now, made, shaken: shaken.length, shakes, shakenPuffs, drags, bought, lambs, events }) };
    },
  };
}

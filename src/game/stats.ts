// The running counts of what the player has done since the game began: all the wool, all the
// cans, how many times a sheep was thrown, patted, picked up... They are kept with the saved game
// (src/game/save.ts), go on from one level to the next, and start again from 0 with a new game.
// Read from the bus only: nothing here changes what happens in the game.
import type { Bus } from './bus';

/** Every count there is, and what it counts. */
export const STAT_KEYS = [
  /** All the wool that came in (banked on the first and second level; made on the third). */
  'wool',
  /** All the cans made (the third level). */
  'cans',
  /** Sheep thrown: let go while it was swung hard enough to fly. */
  'flings',
  /** Pats on a sheep's head (a click on it, not picking it up). */
  'pats',
  /** Sheep picked up. */
  'grabs',
  /** Wool puffs shaken off a sheep in the hand. */
  'shaken',
  /** Two sheep made into one. */
  'merges',
  /** Lambs born. */
  'lambs',
  /** Upgrades bought, on all the levels. */
  'upgrades',
  /** Wool spent. */
  'spent',
  /** Levels done. */
  'levels',
] as const;

export type StatKey = (typeof STAT_KEYS)[number];

const zero = (): Record<StatKey, number> => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
let counts: Record<StatKey, number> = zero();
/** The game is over (its last "?" bought, src/level3/ask.ts): the counts stand still from then on. */
let held = false;

/** The counts now. */
export function stats(): Readonly<Record<StatKey, number>> {
  return counts;
}

/** Start from these (a saved game's; unknown names are left out, missing ones are 0). */
export function setStats(from: Readonly<Record<string, number>> = {}): void {
  const next = zero();
  for (const k of STAT_KEYS) {
    const n = from[k];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) next[k] = n;
  }
  counts = next;
}

/** Hold the counts as they are (the game is over), or let them go on (a new game). */
export function holdStats(on: boolean): void {
  held = on;
}

/** Are the counts held still? */
export function statsHeld(): boolean {
  return held;
}

export function addStat(key: StatKey, by = 1): void {
  if (held || !(by > 0) || !Number.isFinite(by)) return;
  counts[key] += by;
}

/** Count from this page's bus. Returns the unsubscribe. */
export function countStats(bus: Bus): () => void {
  const offs = [
    bus.on('wool:bank', (e) => addStat('wool', e.amount)),
    bus.on('level3:earn', (e) => {
      addStat('wool', e.wool);
      addStat('cans', e.cans);
    }),
    bus.on('sheep:fling', () => addStat('flings')),
    bus.on('sheep:pat', () => addStat('pats')),
    bus.on('sheep:grab', () => addStat('grabs')),
    bus.on('sheep:shear', (e) => {
      // (only what came off in the hand: shaken wool says how fast it was swung)
      if (e.vx !== undefined) addStat('shaken', e.puffs);
    }),
    bus.on('sheep:merge', () => addStat('merges')),
    bus.on('sheep:born', () => addStat('lambs')),
    bus.on('market:buy', () => addStat('upgrades')),
    bus.on('level3:buy', () => addStat('upgrades')),
    bus.on('wool:spend', (e) => addStat('spent', e.amount)),
    bus.on('level1:done', () => addStat('levels')),
    bus.on('level2:done', () => addStat('levels')),
  ];
  return () => offs.forEach((off) => off());
}

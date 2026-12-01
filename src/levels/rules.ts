// Which level this page is, and what is different on it. Plain data, read before the scene is
// built (src/dev/early.ts, src/dev/saved.ts) and by the shared systems that are not the same on
// every level (the sheep, the sounds, the hints, the pointer, the grass). What each level installs
// on the page is in ./index.ts; this file imports nothing heavy, so early.ts can run first.
//
//   older    ?dev=older, or any other ?dev= tool without a level: the older game (cutting grass, the seed shop)
//   level1   no ?dev= at all (the game itself starts here), or ?dev=level1 (src/level1/**)
//   level2   ?level=2 (the game going on, src/flow/onward.ts), or ?dev=level2 (src/level2/**)
//   level3   ?level=3, or ?dev=level3 (src/level3/**)
//
// A new level: a row in RULES and one in ./index.ts, and its DevMode in src/dev/params.ts.
import type { Tune } from '../config/tune';
import { parseParams } from '../dev/params';
import type { DevMode } from '../dev/params';
import { setUpLevel2 } from '../level2/setup';
import { setUpLevel3 } from '../level3/setup';

export type LevelId = 'older' | 'level1' | 'level2' | 'level3';

export interface LevelRules {
  readonly id: LevelId;
  /** Where this page's tune values are kept in the browser (src/dev/saved.ts). */
  readonly storageKey: string;
  /**
   * Before the scene is built, over the saved values and under ?seed / ?dpr (src/dev/early.ts):
   * the values only this page has. The tune defaults, and so the other levels, stay as they are.
   */
  readonly setup?: (tune: Tune) => void;
  /**
   * The meadow's shared things are put on the page after the grass (src/scene.ts): the older
   * game's tools, the shop along the bottom, the hints, the held piece on top, the factory. false:
   * the level is a place of its own and only what it installs itself comes after the grass.
   */
  readonly meadow: boolean;
  /** The older game's own tools: cutting grass with a drawn loop (and the scissors pointer), the seed shop. */
  readonly older: boolean;
  /** The pointer is the paper scissors over the ground (src/hud/pointer.ts); else the plain arrow. */
  readonly scissors: boolean;
  /** The first level's shop along the bottom (src/market/**). */
  readonly market: boolean;
  /** Which first hints (src/guide/**): the older game's, the first level's, or none. */
  readonly guide: 'older' | 'level1' | null;
  /**
   * The sheep live as on the first level (src/level1/life.ts): the flock starts from level1.start,
   * all in full wool, and where each head is is kept for what is drawn over it.
   */
  readonly life: boolean;
  /** What pops up over a pleased sheep (the pointer resting on it). */
  readonly pleased: 'heart' | 'note';
  /** The first level's loudspeaker button for the volume (src/ui/**). */
  readonly speaker: boolean;
  /** The grass and the flowers bend in the first level's blast of wind (src/grass/blast.ts). */
  readonly blast: boolean;
}

/** The first level and the older game share the values saved before there were levels. */
const STORAGE_KEY = 'paper-pasture.tune.v1';

export const RULES: Readonly<Record<LevelId, LevelRules>> = {
  older: {
    id: 'older',
    storageKey: STORAGE_KEY,
    meadow: true,
    older: true,
    scissors: true,
    market: false,
    guide: 'older',
    life: false,
    pleased: 'heart',
    speaker: false,
    blast: false,
  },
  level1: {
    id: 'level1',
    storageKey: STORAGE_KEY,
    meadow: true,
    older: false,
    scissors: false,
    market: true,
    guide: 'level1',
    life: true,
    // (a heart over a sheep says it may have a lamb)
    pleased: 'note',
    speaker: true,
    blast: true,
  },
  level2: {
    id: 'level2',
    // (kept apart, so its bigger map does not come back on the first level)
    storageKey: 'paper-pasture.tune.level2.v1',
    setup: setUpLevel2,
    meadow: true,
    older: false,
    scissors: false,
    market: false,
    // (none yet: the older game's are about cutting grass)
    guide: null,
    life: false,
    // (no lambs here, but pleased it is a note, as on the first level)
    pleased: 'note',
    speaker: false,
    blast: false,
  },
  level3: {
    id: 'level3',
    // (as before it had a row: with the first level's, so what was kept for it stays)
    storageKey: STORAGE_KEY,
    setup: setUpLevel3,
    // (its own line in the factory: none of the meadow's things)
    meadow: false,
    older: false,
    // (the plain arrow over the factory floor: nothing is cut there)
    scissors: false,
    market: false,
    guide: null,
    life: false,
    pleased: 'heart',
    speaker: false,
    blast: false,
  },
};

/** The ?dev= names that ask for a level. With more than one, the last level wins. */
const ASKED: readonly [DevMode, LevelId][] = [
  ['older', 'older'],
  ['level1', 'level1'],
  // (the title is the sky over the first level)
  ['title', 'level1'],
  ['level2', 'level2'],
  ['level3', 'level3'],
  // (the ending is the third level's)
  ['ending', 'level3'],
];

/** ?level= in the address: the game's own way to say which level (the first needs none). */
const NUMBERED: Readonly<Record<string, LevelId>> = { 1: 'level1', 2: 'level2', 3: 'level3' };

/**
 * Which level a page is: the one ?dev= names; else the one ?level= says; else, with any other
 * ?dev= tool, the older game (those tools are its own); else the first level.
 */
export function levelOf(dev: ReadonlySet<DevMode>, level: string | null = null): LevelId {
  let id: LevelId | null = null;
  for (const [mode, l] of ASKED) if (dev.has(mode)) id = l;
  if (id) return id;
  const n = level === null ? undefined : NUMBERED[level.trim()];
  if (n) return n;
  return dev.size > 0 ? 'older' : 'level1';
}

/** Which level an address is (levelOf over its ?dev= and ?level=). */
export function levelIn(search: string): LevelId {
  return levelOf(parseParams(search).dev, new URLSearchParams(search).get('level'));
}

/** The rules of the level in an address (default: this page's; without a window, the older game). */
export function rulesHere(search: string | null = typeof window !== 'undefined' ? window.location.search : null): LevelRules {
  return RULES[search === null ? 'older' : levelIn(search)];
}

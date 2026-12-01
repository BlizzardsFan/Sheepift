// Which sound files a page reads, and in what order (src/audio/player.ts reads them). The page's own
// pictures and models come first: no sound file is asked for until they are in. Then the few that
// sound at once (the first press, a sheep picked up, a card bought, the page's bed), then the rest
// of what this page's parts of the game can play. A sound of another page is read only if it is
// asked for. Plain data (tests/audio-load-plan.test.ts).
import { CATALOG } from './catalog';
import type { SfxArea } from './catalog';
import { LEVEL1_SOUNDS, takesOf } from './files';

export type SoundPage = 'level1' | 'level2' | 'level3';

/** The parts of the game (catalog areas) heard on each page. The title is the first level's page. */
export const PAGE_AREAS: Readonly<Record<SoundPage, readonly SfxArea[]>> = {
  level1: ['title', 'ui', 'level1', 'trans1'],
  level2: ['ui', 'level1', 'trans1', 'level2', 'trans2'],
  // (the big vacuum is the second level's, but its page may hand over while it still sounds)
  level3: ['ui', 'trans2', 'level3', 'ending'],
};

/** The older sounds (src/audio/cues.ts SoundId): the sheep in the hand and the grass, on every page. */
export const OLD_SOUNDS: readonly string[] = ['snip', 'lift', 'paste', 'cancel', 'baa', 'land', 'merge', 'shear', 'tick'];
/** The first level's own older sounds (its stations, its cards, its sheep's voices) on the pages that have them. */
export const OLD_PAGES: readonly SoundPage[] = ['level1', 'level2'];

/** Keys of another part of the game that a page plays as well (the third level's shop uses the first level's market sounds). */
export const ALSO: Readonly<Record<SoundPage, readonly string[]>> = {
  level1: [],
  level2: [],
  level3: ['market-ask', 'market-deny', 'market-ready', 'card-pop'],
};

/** The sheep's own voices and moves (catalog keys starting with this) are heard on every page. */
const SHEEP = 'sheep-';

/** What may sound within a moment of the page being there: read before anything else. */
export const FIRST: Readonly<Record<SoundPage, readonly string[]>> = {
  level1: [
    'ui-press', 'ui-hover', 'ui-open', 'ui-close',
    'title-write', 'title-wake', 'title-part', 'title-land', 'title-letter', 'title-button', 'title-start', 'title-wind',
    'sheep-grab-lamb', 'sheep-lift', 'sheep-swing', 'sheep-bounce', 'sheep-pat-lamb', 'lift', 'land', 'baa-lamb',
    'card-pop', 'buy-stamp', 'grass-sweep',
  ],
  level2: [
    'l2-farm', 'ui-press', 'ui-hover', 'ui-open', 'ui-close',
    'trans1-place', 'trans1-done', 'trans1-bump',
    'sheep-grab-lamb', 'sheep-grab-teen', 'sheep-grab-adult', 'sheep-lift', 'sheep-swing', 'sheep-bounce', 'lift', 'land',
    'card-pop', 'buy-stamp',
  ],
  level3: [
    'l3-hall', 'l3-enter', 'ui-press', 'ui-hover', 'ui-open', 'ui-close',
    'l3-belt-go', 'l3-clone', 'l3-claw-grab', 'l3-claw-put', 'l3-needle', 'l3-grow', 'l3-spray', 'l3-fluff', 'l3-rollers', 'l3-press',
    'l3-buy', 'l3-count',
  ],
};

/** The files that play for a key: its own takes, else (with none) those of the sound it stands in for. */
function filesFor(key: string, names: readonly string[]): string[] {
  const own = takesOf(key, names);
  if (own.length > 0) return own;
  const instead = CATALOG.find((x) => x.key === key)?.instead;
  return instead === undefined ? [] : takesOf(instead, names);
}

/**
 * The files of this page (`names`: all the files there are, by name), in the order to read them:
 * `first` those of FIRST, `then` the rest of what the page can play. Keys switched off are left out.
 */
export function pagePlan(page: SoundPage, names: readonly string[]): { first: string[]; then: string[] } {
  const first = new Set<string>();
  for (const key of FIRST[page]) for (const name of filesFor(key, names)) first.add(name);
  const then = new Set<string>();
  const add = (name: string): void => {
    if (!first.has(name)) then.add(name);
  };
  const areas = PAGE_AREAS[page];
  for (const entry of CATALOG) {
    if (entry.off) continue;
    if (!areas.includes(entry.area) && !entry.key.startsWith(SHEEP) && !ALSO[page].includes(entry.key)) continue;
    for (const name of filesFor(entry.key, names)) add(name);
  }
  for (const id of [...OLD_SOUNDS, ...(OLD_PAGES.includes(page) ? LEVEL1_SOUNDS : []), ...ALSO[page]]) for (const name of takesOf(id, names)) add(name);
  return { first: [...first], then: [...then] };
}

/** The page's sounds by the level it is (rulesHere().id); anything else reads the first level's. */
export const soundPageOf = (id: string): SoundPage => (id === 'level2' || id === 'level3' ? id : 'level1');

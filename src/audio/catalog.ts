// Every sound the game asks for by its own name (its key), next to the part of the game it is
// for. A key's files are `key.ogg` / `key.mp3`, or its takes `key-1`, `key-2` ... (src/audio/files.ts);
// until it has a file, the sound named in `instead` (one there is already) plays in its place, or
// nothing does. Plain data (tests/audio-catalog.test.ts).

/** Which part of the game a sound belongs to: each part has its own level in tune (`sfx.*`). */
export type SfxArea = 'title' | 'ui' | 'level1' | 'trans1' | 'level2' | 'trans2' | 'level3' | 'ending';

export interface SfxEntry {
  key: string;
  area: SfxArea;
  /** The sound to play while this one has no file of its own. */
  instead?: string;
  /** How loud next to the file as it is (first values: 1, a few set by ear against the sounds they stand next to). */
  level?: number;
  /** Its pitch differs by up to this share either way each time (for the ones heard over and over). */
  vary?: number;
  /** Goes round and round until stopped. */
  loop?: boolean;
  /** Sounds that are too alike to pile up are one kind (src/audio/crowd.ts); by default the key itself. */
  kind?: string;
  /** Heard even when a lot else is going on. */
  big?: boolean;
  /** Seconds before it may start again (the same sound; the usual gap is tune audio.sameGap): for one the game asks for many times a second. */
  gap?: number;
  /**
   * One of a short row the game plays one by one, every one of them meant (the ending's five
   * tickets, the title's letters and buttons, the four things put down on the way to the second
   * level): never left out or turned down for others of its kind still sounding.
   */
  each?: boolean;
  /** The player chose to have no sound here: never played in the game (its wiring stays, the board still plays it). */
  off?: boolean;
  /** A bed under a whole page (wind, the farm, the factory hall, the flock): its level is in tune (`sfx.bed*`), it fades in and out slowly. */
  bed?: boolean;
}

const e = (key: string, area: SfxArea, more: Omit<SfxEntry, 'key' | 'area'> = {}): SfxEntry => ({ key, area, ...more });
const VOICE = { kind: 'voice', vary: 0.05 } as const;

export const CATALOG: readonly SfxEntry[] = [
  // --- The title.
  e('title-write', 'title', { vary: 0.03 }),
  e('title-wake', 'title'),
  e('title-part', 'title'),
  e('title-land', 'title', { instead: 'land' }),
  e('title-letter', 'title', { instead: 'birth-pop', level: 0.7, each: true }),
  e('title-button', 'title', { instead: 'buy-stamp', level: 0.45, each: true }),
  e('title-sheep-yawn', 'title', { ...VOICE, level: 0.5 }),
  e('title-sheep-sniff', 'title', { level: 0.5, vary: 0.05 }),
  e('title-sheep-huh', 'title', { ...VOICE, level: 0.5 }),
  e('title-start', 'title', { instead: 'grass-sweep', level: 0.6 }),
  e('title-over', 'title'),
  e('title-wind', 'title', { loop: true, bed: true }),
  // --- Menus and buttons, everywhere.
  e('ui-hover', 'ui', { level: 0.5, vary: 0.05 }),
  e('ui-press', 'ui', { instead: 'buy-stamp', level: 0.5, vary: 0.04 }),
  e('ui-open', 'ui', { instead: 'card-pop', level: 0.8 }),
  e('ui-close', 'ui', { instead: 'lift', level: 0.8 }),
  e('ui-sample', 'ui', { instead: 'card-pop' }),
  e('ui-tape-on', 'ui'),
  e('ui-tape-off', 'ui'),
  e('ui-lang', 'ui', { instead: 'card-pop', level: 0.6 }),
  e('ui-cloud', 'ui', { instead: 'grass-sweep', level: 0.7 }),
  e('ui-note', 'ui', { level: 0.5, vary: 0.05 }),
  e('ui-again', 'ui', { instead: 'card-pop', level: 0.7 }),
  e('sheep-pleased', 'ui', { level: 0.4, vary: 0.06, kind: 'voice' }),
  // --- The sheep in the hand (first and second level).
  e('sheep-grab-lamb', 'level1', { ...VOICE, instead: 'baa-lamb' }),
  e('sheep-grab-teen', 'level1', { ...VOICE, instead: 'baa-mid' }),
  e('sheep-grab-adult', 'level1', { ...VOICE, instead: 'baa-big' }),
  e('sheep-pat-lamb', 'level1', { ...VOICE, instead: 'baa-lamb' }),
  e('sheep-pat-teen', 'level1', { ...VOICE, instead: 'baa-mid' }),
  e('sheep-pat-adult', 'level1', { ...VOICE, instead: 'baa-big' }),
  e('sheep-lift', 'level1', { vary: 0.05 }),
  e('sheep-swing', 'level1', { vary: 0.06, level: 0.6 }),
  e('sheep-shear', 'level1', { instead: 'shear', vary: 0.05 }),
  e('sheep-fling', 'level1', { vary: 0.05 }),
  e('sheep-fling-baa', 'level1', { ...VOICE }),
  e('sheep-bounce', 'level1', { instead: 'land', vary: 0.06, kind: 'land' }),
  e('sheep-drop', 'level1', { instead: 'land', vary: 0.05, kind: 'land' }),
  e('sheep-grow', 'level1', { level: 0.35, vary: 0.08 }),
  e('sheep-grow-full', 'level1', { instead: 'grow-pop', level: 0.4, vary: 0.05 }),
  e('sheep-heart', 'level1', { instead: 'heart-pop' }),
  e('sheep-refuse', 'level1', { ...VOICE, instead: 'refuse' }),
  e('sheep-first-baa', 'level1', { ...VOICE, instead: 'baa-newborn' }),
  e('sheep-giggle', 'level1', { ...VOICE, instead: 'giggle' }),
  e('sheep-chew', 'level1', { level: 0.3, vary: 0.08 }),
  e('wool-puff-small', 'level1', { instead: 'candy-puff-small', vary: 0.05 }),
  e('wool-puff-big', 'level1', { instead: 'candy-puff-big', big: true }),
  // --- The first level's things and shop.
  e('cake-lamb', 'level1', { ...VOICE, level: 0.7 }),
  e('house-shut', 'level1'),
  e('market-ready', 'level1', { instead: 'card-pop' }),
  e('market-deny', 'level1', { instead: 'cancel', vary: 0.04 }),
  e('market-ask', 'level1', { instead: 'card-pop' }),
  e('thing-pop', 'level1', { instead: 'house-boing', level: 0.8, vary: 0.04, big: true }),
  e('cloth-show', 'level1', { instead: 'house-boing' }),
  e('cloth-push', 'level1', { instead: 'house-rock', vary: 0.05 }),
  e('cloth-pull', 'level1', { instead: 'lift' }),
  e('cloth-fly', 'level1', { instead: 'cake-blow', big: true }),
  e('burst-layer', 'level1', { instead: 'candy-puff-small', vary: 0.06 }),
  e('burst-full', 'level1', { instead: 'candy-puff-big', level: 0.6, vary: 0.05 }),
  e('burst-stop', 'level1', { big: true }),
  e('wool-leave', 'level1', { loop: true, level: 0.6 }),
  e('wool-last', 'level1', { instead: 'cake-ding' }),
  // --- From the first level to the second.
  e('trans1-start', 'trans1', { instead: 'grass-sweep' }),
  e('trans1-sweep', 'trans1', { loop: true, level: 0.6 }),
  e('trans1-pull', 'trans1', { instead: 'grass-sweep' }),
  e('trans1-stick', 'trans1', { instead: 'paste', vary: 0.04 }),
  e('trans1-place', 'trans1', { instead: 'paste', each: true }),
  e('trans1-walkoff', 'trans1', { ...VOICE, level: 0.6 }),
  e('trans1-fence', 'trans1', { vary: 0.04 }),
  e('trans1-counter', 'trans1', { instead: 'tick' }),
  e('trans1-cards', 'trans1', { instead: 'card-pop' }),
  e('trans1-done', 'trans1'),
  e('trans1-bump', 'trans1', { ...VOICE, level: 0.4 }),
  // --- The second level.
  e('l2-bubble', 'level2', { loop: true, level: 0.3 }),
  e('l2-lift', 'level2', { level: 0.6 }),
  e('l2-door', 'level2', { vary: 0.04 }),
  e('l2-spit', 'level2', { instead: 'birth-pop', vary: 0.05 }),
  e('l2-dizzy', 'level2', { ...VOICE, instead: 'sheep-shake' }),
  e('l2-hop', 'level2', { level: 0.4, vary: 0.06 }),
  e('l2-sip', 'level2', { vary: 0.07, kind: 'sip' }),
  e('l2-grow', 'level2', { instead: 'grow-pop', vary: 0.04 }),
  e('l2-bottle', 'level2', { level: 0.6 }),
  e('l2-munch', 'level2', { level: 0.35, vary: 0.08, kind: 'munch' }),
  e('l2-full', 'level2', { ...VOICE }),
  e('l2-suck', 'level2', { loop: true, level: 0.6 }),
  e('l2-scuff', 'level2', { vary: 0.08 }),
  e('l2-free', 'level2', { instead: 'birth-pop', vary: 0.05 }),
  e('l2-bag', 'level2', { vary: 0.05 }),
  e('l2-land', 'level2', { instead: 'house-boing', big: true, vary: 0.04 }),
  e('l2-clear', 'level2', { ...VOICE, level: 0.5 }),
  e('l2-count', 'level2', { instead: 'tick' }),
  e('l2-farm', 'level2', { loop: true, bed: true }),
  // --- The super wool cart.
  e('vac-thud', 'trans2', { big: true }),
  e('vac-shadow', 'trans2'),
  e('vac-drive', 'trans2'),
  e('vac-stop', 'trans2', { big: true }),
  e('vac-huh', 'trans2', { ...VOICE }),
  e('vac-on', 'trans2', { big: true }),
  e('vac-hum', 'trans2', { loop: true, level: 0.6 }),
  e('vac-strip', 'trans2', { vary: 0.06 }),
  e('vac-lamb', 'trans2', { ...VOICE }),
  e('vac-sheep', 'trans2', { ...VOICE }),
  e('vac-stuck', 'trans2', { big: true }),
  e('vac-pop', 'trans2', { instead: 'candy-puff-big', big: true }),
  e('vac-off', 'trans2', { big: true }),
  e('vac-leave', 'trans2'),
  e('vac-out', 'trans2', { level: 0.6 }),
  e('vac-sneeze', 'trans2', { big: true, off: true }),
  e('vac-count', 'trans2', { instead: 'tick' }),
  // --- The third level.
  e('l3-enter', 'level3', { level: 0.6 }),
  e('l3-hall', 'level3', { loop: true, bed: true }),
  e('l3-belt-go', 'level3', { vary: 0.03 }),
  e('l3-belt-stop', 'level3', { vary: 0.03 }),
  e('l3-clone', 'level3', { vary: 0.05 }),
  e('l3-fidget', 'level3', { ...VOICE, level: 0.3 }),
  e('l3-claw-grab', 'level3', { vary: 0.04 }),
  e('l3-claw-put', 'level3', { vary: 0.04 }),
  e('l3-needle', 'level3', { vary: 0.04 }),
  e('l3-grow', 'level3', { instead: 'grow-pop', vary: 0.04 }),
  e('l3-spray', 'level3', { vary: 0.04 }),
  e('l3-fluff', 'level3', { instead: 'candy-puff-big', vary: 0.04 }),
  e('l3-rollers', 'level3', { loop: true }),
  e('l3-press', 'level3', { vary: 0.04 }),
  e('l3-wool-drop', 'level3', { vary: 0.05 }),
  e('l3-canner', 'level3', { vary: 0.04 }),
  e('l3-can-pop', 'level3', { vary: 0.05 }),
  e('l3-sorter', 'level3', { vary: 0.05 }),
  e('l3-store-wool', 'level3', { vary: 0.05 }),
  e('l3-store-can', 'level3', { vary: 0.05 }),
  e('l3-halt', 'level3', { big: true }),
  e('l3-go', 'level3', { big: true }),
  e('l3-wait', 'level3', { level: 0.6 }),
  e('l3-wait-off', 'level3', { level: 0.5 }),
  e('l3-truck-in', 'level3'),
  e('l3-load-can', 'level3', { vary: 0.05 }),
  e('l3-load-wool', 'level3', { vary: 0.05 }),
  e('l3-truck-sink', 'level3'),
  e('l3-truck-out', 'level3'),
  e('l3-sell', 'level3', { instead: 'buy-stamp', big: true }),
  e('l3-count', 'level3', { instead: 'tick' }),
  e('l3-buy', 'level3', { instead: 'buy-stamp', big: true }),
  e('l3-burst', 'level3', { instead: 'birth-pop', vary: 0.05 }),
  e('l3-rise', 'level3', { instead: 'house-boing', vary: 0.04 }),
  e('l3-max', 'level3', { instead: 'cake-ding' }),
  // --- The ending.
  e('end-stop', 'ending', { big: true }),
  e('end-strain', 'ending'),
  e('end-band-pop', 'ending', { vary: 0.08, kind: 'band' }),
  e('end-band-fall', 'ending', { level: 0.5, vary: 0.08 }),
  e('end-jump', 'ending', { vary: 0.06 }),
  e('end-jump-baa', 'ending', { ...VOICE }),
  e('end-break', 'ending', { big: true }),
  e('end-spark', 'ending', { loop: true, level: 0.5 }),
  e('end-spark-big', 'ending', { vary: 0.06 }),
  e('end-foam', 'ending', { loop: true, level: 0.4 }),
  e('end-foam-puff', 'ending', { vary: 0.06 }),
  // (the rollers jerk about 11 times a second, four of them together; the arrow lights flicker on
  // about twice a second: heard a few times a second at most, first values)
  e('end-rollers', 'ending', { vary: 0.06, gap: 0.22 }),
  e('end-cough', 'ending', { vary: 0.06 }),
  e('end-thump', 'ending', { vary: 0.06 }),
  e('end-chimney', 'ending', { vary: 0.04 }),
  e('end-clang', 'ending', { vary: 0.06 }),
  e('end-relay', 'ending', { level: 0.5, vary: 0.06, gap: 0.45 }),
  e('end-can-spit', 'ending', { vary: 0.05 }),
  e('end-can-kick', 'ending', { vary: 0.06 }),
  e('end-can-land', 'ending', { vary: 0.06 }),
  e('end-canhead', 'ending', { ...VOICE }),
  e('end-chew', 'ending', { vary: 0.07 }),
  e('end-snap', 'ending', { vary: 0.05 }),
  e('end-strike', 'ending', { vary: 0.06 }),
  e('end-out', 'ending', { vary: 0.03 }),
  e('end-snore', 'ending', { level: 0.4, vary: 0.05, off: true }),
  e('end-happy', 'ending', { ...VOICE }),
  e('end-spit-lamb', 'ending', { instead: 'birth-pop', vary: 0.05 }),
  e('end-flock', 'ending', { loop: true, bed: true }),
  e('end-rise', 'ending', { level: 0.6, off: true }),
  e('end-tally', 'ending', { instead: 'tick' }),
  e('end-stamp', 'ending', { instead: 'buy-stamp', each: true }),
  e('end-wind', 'ending', { instead: 'grass-sweep', big: true, off: true }),
  e('end-tail', 'ending', { level: 0.6 }),
];

export const ENTRY: ReadonlyMap<string, SfxEntry> = new Map(CATALOG.map((x) => [x.key, x]));

/** Is this key never heard in the game (the player chose no sound there)? Nothing stands in for it either. */
export const silenced = (key: string): boolean => ENTRY.get(key)?.off === true;
export const AREAS: readonly SfxArea[] = ['title', 'ui', 'level1', 'trans1', 'level2', 'trans2', 'level3', 'ending'];

// Which sound files there are. The files themselves are not in the repository (see
// src/assets/sfx/README.md); whatever is in that folder when the game is built gets used, and
// with none the game is silent. Plain data in here (tests/audio-files.test.ts).

/** The first level's sounds; each has its level in tune (`sound.*`). */
export const LEVEL1_SOUNDS = [
  'barber-hop',
  'barber-spin',
  'barber-wind',
  'candy-puff-big',
  'candy-puff-small',
  'sheep-shake',
  'cake-blow',
  'cake-bite1',
  'cake-bite2',
  'cake-bite3',
  'cake-plate',
  'grow-pop',
  'party-confetti',
  'party-horn',
  'cake-ding',
  'candle-lit',
  'house-in',
  'house-rock',
  'house-heart',
  'house-boing',
  'land-bounce',
  'baa-newborn',
  'heart-pop',
  'birth-pop',
  'giggle',
  'refuse',
  'drop-hint',
  'baa-lamb',
  'baa-mid',
  'baa-big',
  'card-pop',
  'buy-stamp',
  'grass-sweep',
] as const;
export type Level1Sound = (typeof LEVEL1_SOUNDS)[number];
export const isLevel1Sound = (id: string): id is Level1Sound => (LEVEL1_SOUNDS as readonly string[]).includes(id);

/** The level of each sound's file, on top of which tune (`audio.*`) and the master volume go. */
export const FILE_GAIN: Readonly<Record<string, number>> = {
  snip: 1,
  lift: 1,
  paste: 1,
  cancel: 1,
  land: 1,
  merge: 1,
  shear: 1,
  tick: 1,
  baa1: 1,
  baa2: 1,
  baa3: 1,
};

/**
 * The level of the files made for each key of src/audio/catalog.ts, as they came (1 = at the level
 * the short ones are all made to); filled in from the list that comes with them.
 */
export const KEY_GAIN: Readonly<Record<string, number>> = {
  'end-flock': 0.8,
  'end-rise': 0,
  'end-snore': 0,
  'end-spark': 0.7,
  'end-wind': 0,
  'l2-scuff': 0.7,
  'l2-sip': 0.8,
  'l2-suck': 0.8,
  'sheep-shear': 0.8,
  'trans1-sweep': 0.8,
  'ui-press': 0.9,
  'vac-hum': 0.8,
  'vac-sneeze': 0,
};

/** The level of a file by its name: a key's takes (`key-2`) have the key's. */
export const keyGain = (name: string): number => KEY_GAIN[name] ?? KEY_GAIN[name.replace(/-\d+$/, '')] ?? 1;

/**
 * From the list of files found (path -> address) to name -> addresses to try in order. The file
 * name without its ending is the name; of a .ogg and a .mp3 with the same name the .ogg (Opus)
 * comes first where the browser plays Opus, the .mp3 where it does not.
 */
export function soundFiles(found: Readonly<Record<string, string>>, opus: boolean): Map<string, string[]> {
  const byName = new Map<string, { ogg?: string; mp3?: string }>();
  for (const path of Object.keys(found).sort()) {
    const match = /([^/\\]+)\.(ogg|mp3)$/i.exec(path);
    if (!match) continue;
    const entry = byName.get(match[1]) ?? {};
    entry[match[2].toLowerCase() as 'ogg' | 'mp3'] = found[path];
    byName.set(match[1], entry);
  }
  const out = new Map<string, string[]>();
  for (const [name, { ogg, mp3 }] of byName) {
    out.set(name, (opus ? [ogg, mp3] : [mp3, ogg]).filter((url): url is string => url !== undefined));
  }
  return out;
}

/**
 * The files that can stand for sound `id`: the one called `id`, and its numbered takes, either
 * `id` plus a number (baa1, baa2 ...) or `id`, a dash and a number (sheep-grab-lamb-1 ...).
 */
export function takesOf(id: string, names: Iterable<string>): string[] {
  const out: string[] = [];
  for (const name of names) {
    if (name === id || (name.startsWith(id) && /^-?\d+$/.test(name.slice(id.length)))) out.push(name);
  }
  return out.sort();
}

/** How many of the latest takes are kept out of the next pick: about half of them, never all. */
export const keptOut = (takes: number): number => Math.max(0, Math.min(takes - 1, Math.floor(takes / 2)));

/**
 * One of `takes` at random, but not one of the latest (`last`: the one before, or the latest first)
 * again while there are others: with two they take turns, with six none of the last three comes back.
 */
export function pickTake(takes: readonly string[], last: string | readonly string[] | undefined, rand: () => number): string | undefined {
  if (takes.length === 0) return undefined;
  const recent = last === undefined ? [] : typeof last === 'string' ? [last] : last;
  const out = new Set(recent.slice(0, keptOut(takes.length)));
  const pool = takes.filter((name) => !out.has(name));
  const from = pool.length > 0 ? pool : takes;
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}

/** A sound with one file only: the pitch steps it goes to (shares of tune sfx.oneTake either way). */
export const PITCH_STEPS = [-1, -0.5, 0, 0.5, 1] as const;

/** Which of PITCH_STEPS next: any but `last`. */
export function pitchStep(last: number | undefined, rand: () => number): number {
  const pool = PITCH_STEPS.map((_, i) => i).filter((i) => i !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

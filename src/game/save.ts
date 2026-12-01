// The saved game: one place in the browser (localStorage), under a key of this game's own (itch
// serves every game from one shared address, so a plain "save" would be someone else's too).
//
// What is kept: which level the player is on, and on it what they hold: each upgrade's level,
// the wool / cans, the sheep (how many and how grown each is), and the running counts
// (src/game/stats.ts). Not kept: where things are, how far a machine is through what it does.
// "Continue" opens that level with these back; everything else starts as the level starts.
//
// A save that cannot be read, or one written by another version of this format, is no save at
// all (it is dropped, never half read). Bump SAVE_VERSION when the shape changes so that an old
// one would not fit. No DOM here besides the storage, which tests replace (tests/save.test.ts).

export const SAVE_KEY = 'sheepift.save';
export const SAVE_VERSION = 1;

export type SavedLevel = 1 | 2 | 3;

export interface SaveFile {
  v: number;
  /** When it was written (ms since 1970). */
  at: number;
  level: SavedLevel;
  /** Each upgrade on this level and the level it is at (names are the level's own: 'stand', 'clone', ...). */
  ups: Record<string, number>;
  /** What the player holds on this level, under the level's own names ('wool'; the third level's 'bank.wool', 'bank.cans'; ...). */
  held: Record<string, number>;
  /** Each sheep, how grown it is (1 lamb, 2 teen, 3 grown: the first and second level, where sheep are never merged). Empty: as the level starts. */
  sheep: number[];
  /**
   * Each sheep's wool on it, in puffs, in the order of `sheep` (left out by an older save: each sheep
   * then as the level makes it). Kept so that wool already taken off is not on the sheep again once
   * the game is put back, and counted a second time.
   */
  fleece?: number[];
  /** The running counts since the game began (src/game/stats.ts). */
  stats: Record<string, number>;
  /** What the player has been shown once and is not shown again on this level (the first hints learned: 'guide:shake', ...). */
  seen: string[];
}

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let store: SaveStorage | null = null;
/** Tests: a storage of their own (null: the browser's again). */
export function setSaveStorage(s: SaveStorage | null): void {
  store = s;
}
function storage(): SaveStorage | null {
  if (store) return store;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
function counts(o: unknown): Record<string, number> | null {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(o as Record<string, unknown>)) {
    if (!isCount(n)) return null;
    out[k] = n;
  }
  return out;
}

/** The save in `text`, or null when it is not one this version wrote (pure). */
export function parseSave(text: string | null): SaveFile | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  if (f.v !== SAVE_VERSION) return null;
  if (f.level !== 1 && f.level !== 2 && f.level !== 3) return null;
  const ups = counts(f.ups);
  const held = counts(f.held);
  const stats = counts(f.stats);
  if (!ups || !held || !stats) return null;
  if (!Array.isArray(f.sheep) || !f.sheep.every((s) => isCount(s) && s > 0)) return null;
  if (!Array.isArray(f.seen) || !f.seen.every((s) => typeof s === 'string')) return null;
  if (f.fleece !== undefined && (!Array.isArray(f.fleece) || !f.fleece.every(isCount))) return null;
  const out: SaveFile = { v: SAVE_VERSION, at: isCount(f.at) ? f.at : 0, level: f.level, ups, held, sheep: [...(f.sheep as number[])], stats, seen: [...(f.seen as string[])] };
  if (Array.isArray(f.fleece)) out.fleece = [...(f.fleece as number[])];
  return out;
}

/** A fresh save for `level`: nothing held yet, the counts as they are. */
export function freshSave(level: SavedLevel, stats: Readonly<Record<string, number>> = {}): SaveFile {
  return { v: SAVE_VERSION, at: Date.now(), level, ups: {}, held: {}, sheep: [], stats: { ...stats }, seen: [] };
}

/** The save in this browser, or null (none, unreadable, or another version's: that one is dropped). */
export function loadSave(): SaveFile | null {
  const s = storage();
  if (!s) return null;
  let text: string | null = null;
  try {
    text = s.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  const save = parseSave(text);
  if (!save && text !== null) clearSave();
  return save;
}

/** Is there a save to continue? */
export function hasSave(): boolean {
  return loadSave() !== null;
}

/** Write it (false when the browser would not keep it: the game goes on without). */
export function writeSave(save: SaveFile): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(SAVE_KEY, JSON.stringify({ ...save, v: SAVE_VERSION, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  try {
    storage()?.removeItem(SAVE_KEY);
  } catch {
    // (nothing kept)
  }
}

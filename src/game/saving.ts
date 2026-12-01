// The saved game on the page: when it is written, and how a level hands over what it holds and
// takes it back. Only the game's own pages keep a save (the first level under the title, and
// ?level=2 / 3 as the game goes on to them); a page opened by a developer name (?dev=level2 ...),
// a test page or the older game never reads or writes it.
//
// Written: when something is bought, when the level is done (then as the next level, fresh), every
// save.every seconds while the level is played, and when the page is hidden or closed.
import { parseParams } from '../dev/params';
import { rulesHere } from '../levels/rules';
import type { Ctx } from '../main';
import { keepFrameNow, keepFrameOnLeave } from '../render/hold';
import { inFrame } from '../onepage/api';
import { freshSave, loadSave, writeSave } from './save';
import type { SaveFile, SavedLevel } from './save';
import { countStats, holdStats, setStats, stats } from './stats';

/** What a level holds, as the save keeps it. */
export interface LevelHeld {
  ups: Record<string, number>;
  held: Record<string, number>;
  sheep: number[];
  /** Each sheep's wool on it (puffs), in the order of `sheep`; absent: as the level makes them. */
  fleece?: number[];
  seen: string[];
}

/**
 * One part of a level's side of the save (its shop, its wool, its sheep): what it holds now, and
 * putting a saved state back (once, before play). Each part fills in only its own names.
 */
export interface LevelKeeper {
  read(): Partial<LevelHeld>;
  apply(saved: LevelHeld): void;
}

/** On window.__game.save. */
export interface SaveTools {
  stats(): Record<string, number>;
  load(): SaveFile | null;
  /** Write the save now (on a page that keeps one). */
  now(): void;
  back(): void;
}

export interface Saving {
  /** Write the save now (nothing on a page that keeps none). */
  saveNow(): void;
  /** Stop writing this level's state (it is done, or the page is leaving). */
  stop(): void;
  /**
   * Once the level is done: what the next level begins with, if not its own start (the first level's
   * flock going on to the second, src/trans1/**). Written now and whenever the save is written after.
   */
  nextHolds(part: Partial<LevelHeld>): void;
}

const keepers: LevelKeeper[] = [];
let page: Ctx | null = null;
let current: Saving | null = null;
/**
 * Has this page's level come (always on a page of its own)? A level built ahead in one of the
 * one-page frames (src/onepage/api.ts) comes only once the level before has handed over: until then
 * the save is still that level's, and this one does not know yet whether it is its to write.
 */
let come = !inFrame();
const onCome: Array<() => void> = [];

/** src/main.ts, in one of the one-page frames: the level before has handed over, this one is here now. */
export function levelCome(): void {
  come = true;
  for (const fn of onCome.splice(0)) fn();
}

/** A part of the level on this page says how it is saved (its install calls this). */
export function keepLevel(k: LevelKeeper): void {
  keepers.push(k);
}

/** What the level holds now, all its parts together. */
function readLevel(): LevelHeld {
  const all: LevelHeld = { ups: {}, held: {}, sheep: [], seen: [] };
  for (const k of keepers) {
    const part = k.read();
    Object.assign(all.ups, part.ups);
    Object.assign(all.held, part.held);
    if (part.sheep) all.sheep = part.sheep;
    if (part.fleece) all.fleece = part.fleece;
    if (part.seen) all.seen.push(...part.seen);
  }
  return all;
}

/** This page's saving, once installSaving has run; null on pages that keep no save. */
export function saving(): Saving | null {
  return current;
}

/**
 * Put the saved game back on this level (the counts, and what the level holds): "continue".
 * False when there is no save for this level.
 */
export function restoreLevel(level: SavedLevel, save: SaveFile | null = loadSave()): boolean {
  if (!save || save.level !== level) return false;
  for (const k of keepers) k.apply({ ups: save.ups, held: save.held, sheep: save.sheep, fleece: save.fleece, seen: save.seen });
  // (after: putting things back may tell the bus about them, which is not the player doing anything)
  setStats(save.stats);
  return true;
}

/** A new game: the counts from 0 and a fresh save on the first level. */
export function beginNewGame(): void {
  holdStats(false);
  setStats();
  writeSave(freshSave(1));
}

/**
 * Which level this page is to the save (pure): the game's own pages only (no developer name, not a
 * test page); null on every other page. The first level is the one under the title.
 */
export function savedLevelIn(search: string): SavedLevel | null {
  const p = parseParams(search);
  if (p.dev.size > 0 || p.test || p.step) return null;
  const id = rulesHere(search).id;
  const level = new URLSearchParams(search).get('level');
  if (id === 'level1') return level === null ? 1 : null;
  return id === 'level2' ? 2 : id === 'level3' ? 3 : null;
}

/**
 * buildScene calls this once, after the level is installed. `level`: which level this page is
 * to the save (null: a page that keeps none). `live`: has play begun (the title holds it back).
 */
export function installSaving(ctx: Ctx, live: () => boolean, level: SavedLevel | null = savedLevelIn(window.location.search)): Saving | null {
  page = ctx;
  countStats(ctx.bus);
  // (window.__game.save, tests and tools: the counts, the save as it is kept, back to the title; state().stats)
  const offTools = ctx.time.onTick(() => {
    const g = window.__game;
    if (!g) return;
    offTools();
    (g as unknown as { save: SaveTools }).save = { stats: () => ({ ...stats() }), load: loadSave, now: () => current?.saveNow(), back: backToTitle };
    g._register({ state: () => ({ stats: { ...stats() } }) });
  });
  if (level === null) return null;
  // (a later level's page writes only over a save of its own level: one opened again from the
  // browser's history, back or forward, or by its address, never writes over the game the save is
  // in now, a later level's or a new one's; the first level's is written once the title has begun it)
  let owns = false;
  const own = (): void => void (owns = level === 1 || loadSave()?.level === level);
  if (come) own();
  else onCome.push(own);
  // (a later level's page puts the saved game back before its first played tick, once the level's things are all there; the first level's is put back by "continue" on the title)
  let restored = level === 1;
  const { bus, tune, time } = ctx;
  let stopped = false;
  /** Once the level is done: the level the save is on now (it starts there). */
  let onward: SavedLevel | null = null;
  let since = 0;
  let soon = false;
  /** What the next level begins with (nextHolds), over its own fresh start. */
  let nextPart: Partial<LevelHeld> = {};

  const saveNow = (): void => {
    if (!owns) return;
    // (done: the next level as it starts, with the counts as they are by now)
    if (onward !== null) {
      writeSave({ ...freshSave(onward, stats()), ...nextPart });
      return;
    }
    if (stopped || !live()) return;
    writeSave({ ...freshSave(level, stats()), ...readLevel() });
    since = 0;
    soon = false;
  };
  /** The level is done: from now on the save is the next level, as it starts. */
  const onTo = (next: SavedLevel): void => {
    if (stopped) return;
    stopped = true;
    onward = next;
    saveNow();
  };

  // (on the next tick, so what was bought is counted in what the level holds)
  bus.on('market:buy', () => void (soon = true));
  bus.on('level3:buy', () => void (soon = true));
  if (level === 1) bus.on('level1:done', () => onTo(2));
  if (level === 2) bus.on('level2:out', () => onTo(3));
  time.onTick((dt) => {
    if (!restored) {
      restored = true;
      restoreLevel(level);
    }
    if (stopped || !live()) return;
    since += dt;
    if (soon || since >= tune.get('save.every')) saveNow();
  });
  // (a later level's page, reloaded: its last frame stays up until it has drawn again, not the empty paper)
  if (level !== 1) keepFrameOnLeave(ctx.time, ctx.renderer.domElement, () => tune.get('hold.freshMs'));
  const flush = (): void => saveNow();
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  current = {
    saveNow,
    stop: () => void (stopped = true),
    nextHolds(part) {
      nextPart = { ...part };
      if (onward !== null) saveNow();
    },
  };
  return current;
}

/**
 * The title's address from a level's (pure): only the ?variant= picks go along (how the game was
 * asked to play, kept for the game after the title); the level, developer tools and the rest stay behind.
 */
export function titleSearch(search: string): string {
  const q = new URLSearchParams(search);
  const out = new URLSearchParams();
  for (const v of q.getAll('variant')) out.append('variant', v);
  const text = out.toString().replace(/%2C/gi, ',').replace(/%3D/gi, '=');
  return text ? `?${text}` : '';
}

/**
 * Back to the title from a level (the menu's "back to title", the game's end): the game is saved
 * first, then the title's page opens from this last frame, with the short opening. `then`: after the
 * save, before the page changes (the end of the game may drop the save there).
 */
export function backToTitle(then?: () => void): void {
  current?.saveNow();
  current?.stop();
  then?.();
  try {
    // (the title's own mark that its opening was seen in this tab: src/title/index.ts)
    sessionStorage.setItem('title-seen', '1');
  } catch {
    // (the whole opening, then)
  }
  const go = (): void => window.location.assign(window.location.pathname + titleSearch(window.location.search));
  if (!page) return go();
  const { time, renderer, tune } = page;
  // (a frame drawn just now and copied at once: called from a tick, the canvas holds nothing yet,
  // the frame before it has gone to the screen and been cleared; called from a click, the same)
  queueMicrotask(() => void Promise.resolve(keepFrameNow(time, renderer.domElement, tune.get('hold.freshMs'))).then(go, go));
}

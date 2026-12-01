// Tune values saved in this browser (localStorage), and the text the Save button copies.
// Only values that differ from the defaults are stored, so a value nobody touched follows
// tune.ts when its default changes later.
//
// Text format, one value per line, ready to paste back and write into tune.ts:
//   # paper-pasture tune: 2 values differ from the defaults
//   light.sun = 2.5
//   paper.color = #c8dfea

import type { TuneItem, TuneSnapshot, TuneValue } from '../config/tune-core';
import { rulesHere } from '../levels/rules';
import { LAID_OVER } from '../world/sun';

/** Each level keeps its own (src/levels/rules.ts: the first level's and the older game's are the same). */
const storageKey = (): string => rulesHere().storageKey;

/** Paths whose value is only read when the page loads. */
export const RELOAD_PATHS: ReadonlySet<string> = new Set(['render.antialias']);

/**
 * Items whose current value differs from the default. While sun.on, the light.* / shadow.* keys
 * the sun lays its own values over are not counted when they still hold exactly those values:
 * nobody set them, and saved they would come back with the sun off (look=classic).
 */
export function changedItems(items: readonly TuneItem[]): TuneItem[] {
  const byPath = new Map<string, TuneItem>(items.map((i) => [i.path, i]));
  const sun = byPath.get('sun.on')?.value === true;
  const laid = new Map<string, TuneValue | undefined>(sun ? LAID_OVER.map(([from, to]) => [to, byPath.get(from)?.value]) : []);
  return items.filter((i) => i.value !== i.default && !(laid.has(i.path) && laid.get(i.path) === i.value));
}

/** { group: { key: value } } holding only the changed values. */
export function changedSnapshot(items: readonly TuneItem[]): TuneSnapshot {
  const out: TuneSnapshot = {};
  for (const i of changedItems(items)) (out[i.group] ??= {})[i.key] = i.value;
  return out;
}

export function countValues(snapshot: TuneSnapshot): number {
  return Object.values(snapshot).reduce((n, g) => n + Object.keys(g).length, 0);
}

export function formatSaveText(items: readonly TuneItem[]): string {
  const changed = changedItems(items);
  const head =
    changed.length === 0
      ? '# paper-pasture tune: every value is at its default'
      : `# paper-pasture tune: ${changed.length} value${changed.length === 1 ? '' : 's'} differ${changed.length === 1 ? 's' : ''} from the defaults`;
  return [head, ...changed.map((i) => `${i.path} = ${String(i.value)}`)].join('\n') + '\n';
}

/**
 * Read text in the Save format back into a snapshot. Types come from `items` (an option value
 * "true" stays a string). Blank lines and lines starting with # are skipped; unknown paths and
 * unreadable lines are returned in `bad`.
 */
export function parseSaveText(
  text: string,
  items: readonly TuneItem[],
): { snapshot: TuneSnapshot; bad: string[] } {
  const byPath = new Map(items.map((i) => [i.path, i]));
  const snapshot: TuneSnapshot = {};
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([^\s=]+)\s*=\s*(.*)$/.exec(line);
    const item = m ? byPath.get(m[1]) : undefined;
    if (!m || !item) {
      bad.push(line);
      continue;
    }
    let value: TuneValue;
    const v = m[2].trim();
    if (item.kind === 'number') {
      value = Number(v);
      if (v === '' || !Number.isFinite(value)) {
        bad.push(line);
        continue;
      }
    } else if (item.kind === 'toggle') {
      if (v !== 'true' && v !== 'false') {
        bad.push(line);
        continue;
      }
      value = v === 'true';
    } else {
      value = v;
    }
    (snapshot[item.group] ??= {})[item.key] = value;
  }
  return { snapshot, bad };
}

/** The saved snapshot, or null when there is none, storage is blocked, or the data is broken. */
export function readSaved(): TuneSnapshot | null {
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const values = (data as { values?: unknown }).values;
    if (typeof values !== 'object' || values === null) return null;
    return values as TuneSnapshot;
  } catch {
    return null;
  }
}

/** Returns false when storage is not available (private mode, blocked). */
export function writeSaved(snapshot: TuneSnapshot): boolean {
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify({ version: 1, values: snapshot }));
    return true;
  } catch {
    return false;
  }
}

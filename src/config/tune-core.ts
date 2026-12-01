// The machinery behind src/config/tune.ts. The values themselves live in tune.ts;
// nothing in here knows about any particular group or key.

/** A slider. `set` clamps to [min, max]; `step` is only a hint for the panel. */
export interface NumberEntry {
  value: number;
  min: number;
  max: number;
  step: number;
}
/** A colour, stored as a '#rrggbb' hex string. */
export interface ColorEntry {
  value: string;
}
/** A pick-one list. Build it with `option()` to keep the union type of the choices. */
export interface OptionEntry<T extends string = string> {
  value: T;
  options: readonly T[];
}
/** An on/off switch. */
export interface ToggleEntry {
  value: boolean;
}

export type TuneEntry = NumberEntry | ColorEntry | OptionEntry | ToggleEntry;
export type TuneKind = 'number' | 'color' | 'option' | 'toggle';
export type TuneValue = number | string | boolean;
/** group -> key -> entry. Group and key names must not contain a dot. */
export type TuneDefs = Record<string, Record<string, TuneEntry>>;

/** 'group.key' for every entry in D. */
export type TunePath<D> = {
  [G in keyof D & string]: `${G}.${keyof D[G] & string}`;
}[keyof D & string];

/** The value type of one entry: the union of the choices for an option, otherwise number / boolean / string. */
type EntryValue<E> = E extends { options: readonly (infer O)[] }
  ? O
  : E extends { value: infer V }
    ? V extends number
      ? number
      : V extends boolean
        ? boolean
        : string
    : never;

/** The value type stored at path P. */
export type TuneValueAt<D, P extends string> = P extends `${infer G}.${infer K}`
  ? G extends keyof D
    ? K extends keyof D[G]
      ? EntryValue<D[G][K]>
      : never
    : never
  : never;

/** One row for the panel: everything needed to draw a control. */
export interface TuneItem<P extends string = string> {
  path: P;
  group: string;
  key: string;
  kind: TuneKind;
  value: TuneValue;
  default: TuneValue;
  /** number only */
  min?: number;
  max?: number;
  step?: number;
  /** option only */
  options?: readonly string[];
}

/** Values only, grouped the same way as the definitions: { group: { key: value } }. */
export type TuneSnapshot = Record<string, Record<string, TuneValue>>;

export interface TuneImportResult {
  /** Paths whose value was accepted (changed or not). */
  applied: string[];
  /** Paths that were ignored: unknown path, or a value of the wrong type. */
  skipped: string[];
}

export type TuneListener<P extends string = string> = (
  path: P,
  value: TuneValue,
  previous: TuneValue,
) => void;

export interface TuneStore<D extends TuneDefs = TuneDefs> {
  /** Current value. Throws on an unknown path. */
  get<P extends TunePath<D>>(path: P): TuneValueAt<D, P>;
  /**
   * Set a value and notify listeners if it changed. Numbers are clamped to [min, max],
   * colours are lower-cased. Throws on an unknown path or a value of the wrong type.
   */
  set<P extends TunePath<D>>(path: P, value: TuneValueAt<D, P>): void;
  /** Called after every real change (not when the new value equals the old one). Returns an unsubscribe function. */
  onChange(cb: TuneListener<TunePath<D>>): () => void;
  /** Every entry in definition order, for building a panel. */
  all(): TuneItem<TunePath<D>>[];
  /** Plain JSON-safe copy of all current values. */
  export(): TuneSnapshot;
  /** Apply a snapshot from `export()`. Unknown paths and bad values are skipped, not thrown. */
  import(snapshot: unknown): TuneImportResult;
  /** Back to the default: one path, or everything when called without arguments. */
  reset(path?: TunePath<D>): void;
}

/** Helper for an option entry that keeps the union type: option('a', ['a', 'b']). */
export function option<const T extends string>(value: NoInfer<T>, options: readonly T[]): OptionEntry<T> {
  return { value, options };
}

const HEX = /^#[0-9a-f]{6}$/i;

interface Slot {
  group: string;
  key: string;
  kind: TuneKind;
  entry: TuneEntry;
  value: TuneValue;
  default: TuneValue;
}

function kindOf(entry: TuneEntry): TuneKind {
  if ('options' in entry) return 'option';
  if ('min' in entry) return 'number';
  return typeof entry.value === 'boolean' ? 'toggle' : 'color';
}

/** Returns the value as it will be stored, or throws with a readable message. */
function normalize(path: string, kind: TuneKind, entry: TuneEntry, value: unknown): TuneValue {
  switch (kind) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new TypeError(`tune "${path}" needs a finite number, got ${String(value)}`);
      }
      const { min, max } = entry as NumberEntry;
      return Math.min(max, Math.max(min, value));
    }
    case 'color': {
      if (typeof value !== 'string' || !HEX.test(value)) {
        throw new TypeError(`tune "${path}" needs a '#rrggbb' colour, got ${String(value)}`);
      }
      return value.toLowerCase();
    }
    case 'option': {
      const { options } = entry as OptionEntry;
      if (typeof value !== 'string' || !options.includes(value)) {
        throw new TypeError(`tune "${path}" needs one of ${options.join(' | ')}, got ${String(value)}`);
      }
      return value;
    }
    case 'toggle': {
      if (typeof value !== 'boolean') {
        throw new TypeError(`tune "${path}" needs true or false, got ${String(value)}`);
      }
      return value;
    }
  }
}

/**
 * Build a store from definitions. The definitions object is read once and never written to,
 * so each call gives an independent store (tests use this).
 */
export function createTune<D extends TuneDefs>(defs: D): TuneStore<D> {
  const slots = new Map<string, Slot>();
  const listeners = new Set<TuneListener>();

  for (const [group, entries] of Object.entries(defs)) {
    for (const [key, entry] of Object.entries(entries)) {
      if (group.includes('.') || key.includes('.')) {
        throw new Error(`tune names must not contain a dot: "${group}" / "${key}"`);
      }
      const path = `${group}.${key}`;
      const kind = kindOf(entry);
      if (kind === 'number') {
        const { value, min, max, step } = entry as NumberEntry;
        const ok = [value, min, max, step].every(Number.isFinite) && min <= value && value <= max && step > 0;
        if (!ok) throw new RangeError(`tune "${path}" default must satisfy min <= value <= max and step > 0`);
      }
      const value = normalize(path, kind, entry, entry.value);
      slots.set(path, { group, key, kind, entry, value, default: value });
    }
  }

  const slot = (path: string): Slot => {
    const s = slots.get(path);
    if (!s) throw new Error(`unknown tune path "${path}"`);
    return s;
  };

  const write = (path: string, s: Slot, next: TuneValue): void => {
    const previous = s.value;
    if (next === previous) return;
    s.value = next;
    for (const cb of [...listeners]) cb(path, next, previous);
  };

  const store = {
    get(path: string): TuneValue {
      return slot(path).value;
    },
    set(path: string, value: unknown): void {
      const s = slot(path);
      write(path, s, normalize(path, s.kind, s.entry, value));
    },
    onChange(cb: TuneListener): () => void {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    all(): TuneItem[] {
      return [...slots].map(([path, s]) => {
        const item: TuneItem = {
          path,
          group: s.group,
          key: s.key,
          kind: s.kind,
          value: s.value,
          default: s.default,
        };
        if (s.kind === 'number') {
          const { min, max, step } = s.entry as NumberEntry;
          Object.assign(item, { min, max, step });
        } else if (s.kind === 'option') {
          item.options = (s.entry as OptionEntry).options;
        }
        return item;
      });
    },
    export(): TuneSnapshot {
      const out: TuneSnapshot = {};
      for (const s of slots.values()) (out[s.group] ??= {})[s.key] = s.value;
      return out;
    },
    import(snapshot: unknown): TuneImportResult {
      const result: TuneImportResult = { applied: [], skipped: [] };
      if (typeof snapshot !== 'object' || snapshot === null) return result;
      for (const [group, values] of Object.entries(snapshot)) {
        if (typeof values !== 'object' || values === null) {
          result.skipped.push(group);
          continue;
        }
        for (const [key, value] of Object.entries(values)) {
          const path = `${group}.${key}`;
          const s = slots.get(path);
          if (!s) {
            result.skipped.push(path);
            continue;
          }
          let next: TuneValue;
          try {
            next = normalize(path, s.kind, s.entry, value);
          } catch {
            result.skipped.push(path);
            continue;
          }
          result.applied.push(path);
          write(path, s, next);
        }
      }
      return result;
    },
    reset(path?: string): void {
      if (path !== undefined) {
        const s = slot(path);
        write(path, s, s.default);
        return;
      }
      for (const [p, s] of slots) write(p, s, s.default);
    },
  };
  // The implementation works on plain strings; the typed paths only exist at compile time.
  return store as unknown as TuneStore<D>;
}

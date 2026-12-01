// Many sounds at once: which of them are let through, and how loud. Plain numbers, no Web Audio
// (tests/audio-level1.test.ts).
//   - the same sound does not start twice within `gap` seconds;
//   - of one kind (all the bleats are one) at most `most` sound together, each quieter than the one before;
//   - at most `all` sound together; past that only the big moments are heard.
import { ENTRY } from './catalog';

export interface CrowdParams {
  gap: number;
  /** The counting ticks come faster than anything else: their own gap, and no limit. */
  tickGap: number;
  most: number;
  /** How loud each further one of a kind is next to the one before it. */
  thin: number;
  all: number;
}

export interface Crowd {
  /** May `id` start at `at` (seconds) and sound for `seconds`? How loud, 0 = not at all. */
  admit(id: string, at: number, seconds: number, p: CrowdParams): number;
  /** `id` was ended at `at`. */
  ended(id: string, at: number): void;
}

/** The moments each thing is there for: never left out because there is a lot going on. */
const BIG: ReadonlySet<string> = new Set(['candy-puff-big', 'grow-pop', 'house-boing', 'buy-stamp', 'barber-spin', 'barber-wind', 'shear', 'merge']);

/** Sounds that are too alike to pile up. */
export function kindOf(id: string): string {
  const kind = ENTRY.get(id)?.kind;
  if (kind !== undefined) return kind;
  if (id.startsWith('baa') || id === 'giggle') return 'voice';
  if (id.startsWith('cake-bite')) return 'bite';
  if (id.startsWith('land')) return 'land';
  return id;
}

export function createCrowd(): Crowd {
  let voices: { id: string; kind: string; from: number; to: number }[] = [];
  const last = new Map<string, number[]>();
  return {
    admit(id, at, seconds, p) {
      const tick = id === 'tick';
      const gap = tick ? p.tickGap : (ENTRY.get(id)?.gap ?? p.gap);
      // (some are asked for ahead of time, so the latest to be asked is not always the latest to start)
      const starts = (last.get(id) ?? []).filter((s) => Math.abs(at - s) < 2);
      if (starts.some((s) => Math.abs(at - s) < gap - 1e-6)) return 0;
      let level = 1;
      // (one of a row that is all meant, one by one: only its own gap holds it back)
      if (!tick && ENTRY.get(id)?.each !== true) {
        voices = voices.filter((v) => v.to > at - 2);
        const now = voices.filter((v) => v.from <= at && v.to > at);
        const kind = kindOf(id);
        const same = now.filter((v) => v.kind === kind).length;
        if (same >= p.most) return 0;
        if (now.length >= p.all && !BIG.has(id) && ENTRY.get(id)?.big !== true) return 0;
        level = p.thin ** same;
        voices.push({ id, kind, from: at, to: at + seconds });
      }
      starts.push(at);
      last.set(id, starts);
      return level;
    },
    ended(id, at) {
      for (const v of voices) if (v.id === id) v.to = Math.min(v.to, at);
    },
  };
}

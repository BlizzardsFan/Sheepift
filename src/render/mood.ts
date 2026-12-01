// The meadow turning, little by little, into something else (a trial: ?dev=mood, tune `mood`).
// One slider, mood.amount, 0 to 100, and a direction (./mood-directions.ts). It works by writing
// the tune values of the world: the colours of the paper, soil, grass, trees, things and cloud,
// the tints of sun and shade, how many flowers. The last full-screen pass is left alone, and no
// colour of the sheep is in any set, so the flock is drawn exactly as before at any amount.
//
// At 0 nothing is written at all. When the amount leaves 0 the values as they are then are
// remembered; every amount after that is worked out from those, and 0 puts them back.
import type { Tune } from '../config/tune';
import type { TuneValue } from '../config/tune-core';
import { MOOD_DIRECTIONS, MOOD_SETS } from './mood-directions';
import type { MoodDirection, MoodName, MoodTrack } from './mood-directions';
import { hexToLab, hexToLinear, labToHex, linearToHex, mixLab } from './oklab';
import type { Lab } from './oklab';

/** How far along a track the slider position t (0..1) is: 0 before its start, 1 after its end, eased at both ends. */
export function trackProgress(track: MoodTrack<unknown>, t: number): number {
  const from = track.from ?? 0;
  const to = track.to ?? 1;
  const u = Math.min(1, Math.max(0, (t - from) / Math.max(1e-6, to - from)));
  return u * u * (3 - 2 * u);
}

/** Where on the slider (0..1) the yard and the factory begin. */
export interface MoodStages {
  yard: number;
  factory: number;
}

/** As tune `stage.yardAt` and `stage.factoryAt` are set. */
export const MOOD_STAGES: MoodStages = { yard: 0.33, factory: 0.66 };

/**
 * The slider position t (0..1) in stages: 0..1 across the meadow, 1..2 across the yard, 2..3
 * across the factory. A direction written in stages (MoodDirection.stages) has its tracks in these.
 */
export function stageOf(t: number, at: MoodStages = MOOD_STAGES): number {
  const yard = Math.min(1, Math.max(0, at.yard));
  const factory = Math.min(1, Math.max(yard, at.factory));
  if (t <= 0) return 0;
  if (t >= 1) return 3;
  if (t < yard) return t / yard;
  if (t < factory) return 1 + (t - yard) / (factory - yard);
  return 2 + (t - factory) / (1 - factory);
}

/**
 * No channel of a colour the mood makes is quite 0: the ground works out some of its colours as
 * one colour over another, channel by channel, and a 0 there turns the soil black.
 */
function offZero(hex: string): string {
  let out = '#';
  for (let i = 1; i < 7; i += 2) out += Math.max(8, Number.parseInt(hex.slice(i, i + 2), 16)).toString(16).padStart(2, '0');
  return out;
}

/** Every tune path a direction writes. */
export function moodPaths(direction: MoodDirection): string[] {
  const paths = new Set<string>();
  for (const name of Object.keys(direction.colours)) for (const path of MOOD_SETS[name] ?? [name]) paths.add(path);
  for (const path of Object.keys(direction.values)) paths.add(path);
  if (paths.has('paper.color')) paths.add('post.vignetteColor');
  return [...paths];
}

/**
 * The tune values of a direction at slider position t (0..1), from the values before the mood
 * (`base`). Colours are mixed in OKLab. A track that has not started gives the base value itself.
 * `stages`: where the yard and the factory begin, for a direction written in stages.
 */
export function moodValues(direction: MoodDirection, slider: number, base: (path: string) => TuneValue, stages: MoodStages = MOOD_STAGES): Map<string, TuneValue> {
  const out = new Map<string, TuneValue>();
  const t = direction.stages ? stageOf(slider, stages) : slider;
  for (const [name, track] of Object.entries(direction.colours)) {
    const set = MOOD_SETS[name] ?? [name];
    const u = trackProgress(track, t);
    const first = hexToLab(String(base(set[0])));
    const keep = track.keep ?? 1;
    for (const path of set) {
      const own = String(base(path));
      if (u <= 0 && !(track.then && trackProgress(track.then, t) > 0)) {
        out.set(path, own);
        continue;
      }
      const c = hexToLab(own);
      // what this colour of the set becomes when the set's first colour becomes `hex`
      const turned = (hex: string): Lab => {
        const g = hexToLab(hex);
        return [g[0] + (c[0] - first[0]) * keep, g[1] + (c[1] - first[1]) * keep, g[2] + (c[2] - first[2]) * keep];
      };
      let lab: Lab;
      if (track.mid === undefined) lab = mixLab(c, turned(track.end), u);
      else if (u < 0.5) lab = mixLab(c, turned(track.mid), u * 2);
      else lab = mixLab(turned(track.mid), turned(track.end), u * 2 - 1);
      if (track.then) lab = mixLab(lab, turned(track.then.end), trackProgress(track.then, t));
      out.set(path, offZero(labToHex(lab)));
    }
  }
  for (const [path, track] of Object.entries(direction.values)) {
    const own = Number(base(path));
    const u = trackProgress(track, t);
    let v = track.mid === undefined ? own + (track.end - own) * u : u < 0.5 ? own + (track.mid - own) * u * 2 : track.mid + (track.end - track.mid) * (u * 2 - 1);
    if (track.then) v += (track.then.end - v) * trackProgress(track.then, t);
    out.set(path, v);
  }
  // The corners of the picture are the paper times a ratio (post.vignetteColor / paper.color, in
  // linear light): the ratio stays, so the corners follow the paper and nothing else changes.
  const paper = out.get('paper.color');
  if (typeof paper === 'string') {
    const p0 = hexToLinear(String(base('paper.color')));
    const v0 = hexToLinear(String(base('post.vignetteColor')));
    const p = hexToLinear(paper);
    out.set(
      'post.vignetteColor',
      paper === String(base('paper.color'))
        ? String(base('post.vignetteColor'))
        : linearToHex([(p[0] * v0[0]) / Math.max(1e-6, p0[0]), (p[1] * v0[1]) / Math.max(1e-6, p0[1]), (p[2] * v0[2]) / Math.max(1e-6, p0[2])]),
    );
  }
  return out;
}

export interface Mood {
  /** Set the amount (0..100) and, if given, the direction. Returns what they are afterwards. */
  set(amount: number, direction?: string): { amount: number; direction: string };
}

interface Store {
  get(path: string): TuneValue;
  set(path: string, value: TuneValue): void;
  onChange(cb: (path: string) => void): () => void;
}

const made = new WeakMap<object, Mood>();

/** The mood of this tune store: one for each store, however often it is asked for (two would each take the other's colours for the ones to put back). */
export function createMood(tune: Tune): Mood {
  const have = made.get(tune);
  if (have) return have;
  // the paths in the tables are plain strings (an unknown one throws on first use)
  const store = tune as unknown as Store;
  const directions: Record<string, MoodDirection> = MOOD_DIRECTIONS;
  const paths = [...new Set(Object.values(directions).flatMap(moodPaths))];
  let base: Map<string, TuneValue> | null = null;

  const apply = (): void => {
    const amount = Number(store.get('mood.amount'));
    if (!base) {
      if (amount <= 0) return;
      base = new Map(paths.map((path) => [path, store.get(path)]));
    }
    const before = base;
    const direction = directions[String(store.get('mood.direction'))];
    let stages = MOOD_STAGES;
    if (direction?.stages) {
      // (a store without the stage group takes them as they are set by default)
      try {
        stages = { yard: Number(store.get('stage.yardAt')) / 100, factory: Number(store.get('stage.factoryAt')) / 100 };
      } catch {
        stages = MOOD_STAGES;
      }
    }
    const next = amount > 0 && direction ? moodValues(direction, amount / 100, (path) => before.get(path) as TuneValue, stages) : null;
    for (const path of paths) store.set(path, next?.get(path) ?? (before.get(path) as TuneValue));
    // back at 0 everything is as it was: forget it, so a value changed by hand meanwhile is the one remembered next time
    if (amount <= 0) base = null;
  };
  store.onChange((path) => {
    if (path === 'mood.amount' || path === 'mood.direction' || path === 'stage.yardAt' || path === 'stage.factoryAt') apply();
  });
  apply();

  const mood: Mood = {
    set(amount, direction) {
      if (direction !== undefined) {
        if (!(direction in directions)) throw new Error(`unknown mood direction "${direction}": ${Object.keys(directions).join(', ')}`);
        tune.set('mood.direction', direction as MoodName);
      }
      tune.set('mood.amount', amount);
      return { amount: tune.get('mood.amount'), direction: tune.get('mood.direction') };
    },
  };
  made.set(tune, mood);
  return mood;
}

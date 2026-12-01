// Runs when the module graph loads: main.ts imports dev/index.ts, which imports this file
// first, so everything here happens BEFORE main.ts creates the renderer and calls buildScene.
// That is what lets ?seed and ?dpr reach scene code that reads tune once while it builds.
//
// Order: start counting errors -> read the URL -> apply values saved in this browser
// (not with ?test=1) -> the level's own values (src/levels/rules.ts) -> apply ?seed and ?dpr
// (the URL wins over saved values).

import { tune } from '../config/tune';
import type { TuneValue } from '../config/tune-core';
import { levelIn, RULES } from '../levels/rules';
import { installErrorLog } from './errors';
import { parseParams } from './params';
import type { DevParams } from './params';
import { changedSnapshot, countValues, readSaved } from './saved';

/** The map seed lives in tune as world.seed. */
export const SEED_PATH = 'world.seed';

export interface EarlyState {
  params: DevParams;
  /** How many saved values were applied on load and differ from the defaults (0 with ?test=1). */
  savedApplied: number;
  /** The seed in use: world.seed when tune has it, otherwise ?seed, otherwise 0. */
  seed(): number;
}

/** Set a tune value by a path that may not exist yet. Returns false when it does not. */
function setIfPresent(path: string, value: TuneValue): boolean {
  if (!tune.all().some((i) => i.path === path)) return false;
  (tune.set as (p: string, v: TuneValue) => void)(path, value);
  return true;
}

function boot(): EarlyState {
  installErrorLog();
  const params = parseParams(window.location.search);

  let savedApplied = 0;
  if (!params.test) {
    const saved = readSaved();
    if (saved) {
      tune.import(saved);
      savedApplied = countValues(changedSnapshot(tune.all()));
    }
  }

  const level = levelIn(window.location.search);
  // (this level's own values, e.g. the second level's map and flock, the third level's factory, over what was saved)
  RULES[level].setup?.(tune);

  if (params.seed !== null) setIfPresent(SEED_PATH, params.seed);
  if (params.dpr !== null) setIfPresent('render.dprMax', params.dpr);

  return {
    params,
    savedApplied,
    seed() {
      const item = tune.all().find((i) => (i.path as string) === SEED_PATH);
      if (item && typeof item.value === 'number') return item.value;
      return params.seed ?? 0;
    },
  };
}

export const early: EarlyState = boot();

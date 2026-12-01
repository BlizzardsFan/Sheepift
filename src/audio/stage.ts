// What the sounds ask the level on the page about, where it is not the first (whose sheep the sound
// asks ctx.level1 about): the level says how to tell. Nobody has said: null.
import type { Level3State } from '../level3/api';

let ask: ((id: number) => string | null) | null = null;
let line: (() => Level3State) | null = null;

/** Which stage of its life a sheep is at, for the size of its bleat (the second level's lambs, src/level2/index.ts). */
export function soundStages(fn: ((id: number) => string | null) | null): void {
  ask = fn;
}

export function soundStageOf(id: number): string | null {
  return ask ? ask(id) : null;
}

/** The third level's line as it is now (src/level3/index.ts). */
export function soundLine(fn: (() => Level3State) | null): void {
  line = fn;
}

export function soundLineState(): Level3State | null {
  return line ? line() : null;
}

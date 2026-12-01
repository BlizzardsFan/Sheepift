// What the first level offers the rest of the game, as plain interfaces on ctx.level1 (only with
// ?dev=level1 is anything behind them; otherwise `on` is false and every call does nothing).
//
// Two parts:
//   life      one sheep's life: its stage, whether its wool is full, its heart, lambs
//   stations  the first level's things on the meadow (the house, the cakes, the stand) in the host
//             every level shares (src/host/**: what a station is and how it takes a sheep over)
import type { Stations } from '../host/api';

export type Stage = 'lamb' | 'teen' | 'adult';
export const STAGES: readonly Stage[] = ['lamb', 'teen', 'adult'];

/** One sheep, as the rules see it. */
export interface LifeRow {
  id: number;
  stage: Stage;
  /** How far it is to the next stage by itself, 0 .. 1 (always 0 on an adult). */
  grown: number;
  /** Whole layers of wool on it, and the most it can carry at this stage. */
  layers: number;
  fullLayers: number;
  /** Its wool is full for its stage. */
  full: boolean;
  /** The heart over its head: it may have one lamb (with another that has one, in the house). */
  heart: boolean;
}

/** A lamb comes into the world: it pops out of (x, y, z) and flies in an arc to (toX, toZ). */
export interface BirthPlan {
  x: number;
  /** Height its feet start at, metres. Default 0. */
  y?: number;
  z: number;
  /** Where it lands (the nearest spot a sheep may stand on). Default: a little way off, to a free side. */
  toX?: number;
  toZ?: number;
  /** How high over the higher end of its way the top of the arc is, metres, and how long it flies, seconds. Default from tune level1. */
  height?: number;
  time?: number;
}

export interface Life {
  /** Null for an unknown sheep. */
  row(id: number): LifeRow | null;
  /** 'adult' for an unknown sheep. */
  stageOf(id: number): Stage;
  /** Its wool is full for its stage (a lamb's never counts). */
  isFull(id: number): boolean;
  hasHeart(id: number): boolean;
  /** More lambs that may be born before the meadow is as full as it may get. */
  room(): number;
  /** A lamb, or null when there is no room. Its id from now on. */
  birth(plan: BirthPlan): number | null;
  /** One stage up, with the pop. The stage it has now, or null when it is an adult already (or unknown). */
  growUp(id: number): Stage | null;
  /** The heart is spent. False when it had none. */
  useHeart(id: number): boolean;
  /** A heart pops up over its head (in a station: once it is out again). False when it has one, or is no adult. */
  giveHeart(id: number): boolean;
  /**
   * Take its wool off it, all whole layers or only so many: returns the puffs (0: none). Nothing
   * flies off, the caller shows where they go (bus `sheep:shear` sends them to the counter).
   */
  takeWool(id: number, layers?: number): number;
}

export interface Level1 {
  readonly on: boolean;
  readonly life: Life;
  readonly stations: Stations;
}

/** Without ?dev=level1: nothing lives, nothing is taken. */
export function createNoLevel1(): Level1 {
  return {
    on: false,
    life: {
      row: () => null,
      stageOf: () => 'adult',
      isFull: () => false,
      hasHeart: () => false,
      room: () => 0,
      birth: () => null,
      growUp: () => null,
      useHeart: () => false,
      giveHeart: () => false,
      takeWool: () => 0,
    },
    stations: {
      add: () => () => {},
      all: [],
      ownerOf: () => null,
      inside: () => [],
      pose: () => false,
      poseOf: () => null,
      hop: () => false,
      letOut: () => false,
      seize: () => false,
      shakeHead: () => false,
      moved: () => {},
    },
  };
}

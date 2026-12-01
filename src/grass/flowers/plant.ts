// Where the flowers can stand, and which colour each grade shows: plain numbers (tests/grass-flowers.test.ts).
//
// Every flower that could ever show is planted once, scattered over the paper at the highest
// density any grade asks for. Each has a rank: at a spot whose grade wants a share s of the most,
// the flowers with rank under s show. Grade, fullness and the thin edge are read on the GPU from
// the grass's own texture, which is sent block by block when the grass changes, so nothing is
// worked out again on the CPU when grass is grazed, cut, laid down or grows back.
import type { Tune } from '../../config/tune';

export const FLOWER_COLOURS = ['white', 'yellow', 'blue', 'pink', 'red'] as const;
export const GRADES = 4;

export interface FlowerArea {
  /** Corner of the area on the ground and its size, metres. */
  x0: number;
  z0: number;
  width: number;
  depth: number;
}

export interface FlowerPlanting {
  count: number;
  /** Per flower: x, z (m), rank (0..1), colour pick (0..1). */
  spots: Float32Array;
  /** Per flower: size pick, height pick, outline turn, unused (all 0..1). */
  looks: Float32Array;
  /** Flowers per square metre planted (the most any grade shows). */
  perSquareMetre: number;
}

/** mulberry32: same seed, same numbers. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Scatter flowers over the area at `perSquareMetre`, keeping those `keep` allows (on the paper).
 * Every number is drawn even for a flower left out, so the others never depend on `keep`.
 */
export function plantFlowers(area: FlowerArea, perSquareMetre: number, seed: number, keep: (x: number, z: number) => boolean, apart = 0): FlowerPlanting {
  if (apart > 0) return plantApart(area, perSquareMetre, seed, keep, apart);
  const total = Math.max(0, Math.round(perSquareMetre * area.width * area.depth));
  const rnd = rng(seed);
  const spots: number[] = [];
  const looks: number[] = [];
  for (let i = 0; i < total; i++) {
    const x = area.x0 + rnd() * area.width;
    const z = area.z0 + rnd() * area.depth;
    const rank = rnd();
    const pick = rnd();
    const size = rnd();
    const height = rnd();
    const turn = rnd();
    if (!keep(x, z)) continue;
    spots.push(x, z, rank, pick);
    looks.push(size, height, turn, 0);
  }
  return { count: spots.length / 4, spots: new Float32Array(spots), looks: new Float32Array(looks), perSquareMetre };
}

/**
 * The same with no two nearer each other than `apart`, however many of them show: they come one after
 * the other, each where there is room for it, and the earlier ones have the lower ranks. (As many as
 * asked for, if there is room for so many.)
 */
function plantApart(area: FlowerArea, perSquareMetre: number, seed: number, keep: (x: number, z: number) => boolean, apart: number): FlowerPlanting {
  const total = Math.max(0, Math.round(perSquareMetre * area.width * area.depth));
  const rnd = rng(seed);
  const cell = apart / Math.SQRT2;
  const cols = Math.ceil(area.width / cell) + 1;
  const rows = Math.ceil(area.depth / cell) + 1;
  // (a cell is too small for two)
  const at = new Int32Array(cols * rows).fill(-1);
  const xs: number[] = [];
  const zs: number[] = [];
  for (let tries = 0; xs.length < total && tries < total * 12; tries++) {
    const x = rnd() * area.width;
    const z = rnd() * area.depth;
    const c = Math.floor(x / cell);
    const r = Math.floor(z / cell);
    let free = true;
    for (let rr = Math.max(0, r - 2); free && rr <= Math.min(rows - 1, r + 2); rr++) {
      for (let cc = Math.max(0, c - 2); free && cc <= Math.min(cols - 1, c + 2); cc++) {
        const k = at[rr * cols + cc];
        if (k >= 0 && Math.hypot(xs[k] - x, zs[k] - z) < apart) free = false;
      }
    }
    if (!free) continue;
    at[r * cols + c] = xs.length;
    xs.push(x);
    zs.push(z);
  }
  const spots: number[] = [];
  const looks: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = area.x0 + xs[i];
    const z = area.z0 + zs[i];
    const pick = rnd();
    const size = rnd();
    const height = rnd();
    const turn = rnd();
    if (!keep(x, z)) continue;
    spots.push(x, z, (i + 0.5) / Math.max(1, total), pick);
    looks.push(size, height, turn, 0);
  }
  return { count: spots.length / 4, spots: new Float32Array(spots), looks: new Float32Array(looks), perSquareMetre };
}

/** How the flowers stand (tune flowers.mix): how many times a grade's density in a drift and between drifts, the drifts, the room round each, how big, and the most planted to a square metre (null: the most a grade asks for). */
export interface FlowerMix {
  gain: number;
  gap: number;
  size: number;
  stretch: number;
  soft: number;
  apart: number;
  big: number;
  most: number | null;
}

export function flowerMix(tune: Tune): FlowerMix {
  const f = (key: string): number => tune.get(`flowers.${key}` as never) as number;
  const own: FlowerMix = { gain: f('clumpGain'), gap: f('clumpGap'), size: f('clumpSize'), stretch: f('clumpStretch'), soft: f('clumpSoft'), apart: 0, big: 1, most: null };
  const mix = tune.get('flowers.mix');
  if (mix === 'own') return own;
  const big = mix === 'small' || mix === 'small-drifts' ? f('smallSize') : 1;
  if (mix === 'drifts' || mix === 'small-drifts') return { gain: f('driftGain'), gap: f('driftGap'), size: f('driftSize'), stretch: f('driftStretch'), soft: f('driftSoft'), apart: f('driftApart'), big, most: f('driftMost') };
  return { ...own, gain: f('evenGain'), gap: f('evenGap'), apart: f('evenApart'), big, most: f('evenMost') };
}

/** The density each grade asks for, flowers per square metre (grade 0 = soil = none). */
export function flowerDensities(tune: Tune): [number, number, number, number, number] {
  return [0, tune.get('flowers.density1'), tune.get('flowers.density2'), tune.get('flowers.density3'), tune.get('flowers.density4')];
}

/**
 * For each grade 1..4, the running total of its colour shares, normalised so the last is 1:
 * a flower whose pick is under entry k (and not under k - 1) has colour k. A grade with every
 * share 0 shows white.
 */
export function colourTable(tune: Tune): number[] {
  const out: number[] = [];
  for (let g = 1; g <= GRADES; g++) {
    const shares = FLOWER_COLOURS.map((c) => Math.max(0, tune.get(`flowers.${c}${g}` as never) as number));
    const sum = shares.reduce((a, b) => a + b, 0);
    let run = 0;
    for (let k = 0; k < shares.length; k++) {
      run += sum > 0 ? shares[k] / sum : k === 0 ? 1 : 0;
      out.push(k === shares.length - 1 ? 1 : Math.min(1, run));
    }
  }
  return out;
}

/** Which colour a pick (0..1) gives at a grade (1..4), from colourTable: the index into FLOWER_COLOURS. */
export function colourOf(table: readonly number[], grade: number, pick: number): number {
  const g = Math.min(GRADES, Math.max(1, Math.round(grade))) - 1;
  for (let k = 0; k < FLOWER_COLOURS.length; k++) if (pick < table[g * FLOWER_COLOURS.length + k]) return k;
  return FLOWER_COLOURS.length - 1;
}

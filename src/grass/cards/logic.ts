// The numbers behind the grass cards: where each tuft stands and what it is (fixed when it is
// planted), which tufts show for a given state of the grass and how big (the rules the vertex
// shader follows, written again here so they can be tested), and which tufts are handed to the
// GPU at all (only those in blocks of the map that have grass in or next to them).
// No three.js, no DOM and no tune in here (tests/grass-cards.test.ts).

/** Values at grade 0, 1, 2, 3 and 4. */
export type Curve = readonly [number, number, number, number, number];

/** A curve read at a grade that may lie between two whole ones (along an edge). */
export function curveAt(curve: Curve, level: number): number {
  if (!(level > 0)) return curve[0];
  if (level >= 4) return curve[4];
  const i = Math.floor(level);
  return curve[i] + (curve[i + 1] - curve[i]) * (level - i);
}

/** Same as GLSL smoothstep. */
export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------------------------------------------
// The edge of the grass

export interface EdgeRules {
  /** The two layers of noise that break the edge up: strength (in presence) of the coarse one and of the fine one. */
  coarse: number;
  fine: number;
  /** Along a cut the noise is only this share as strong: a hole stays clean. */
  hole: number;
}

/**
 * How far inside the grass a spot is, 0.5 = on its edge (glsl.ts cgEdge): the presence of grass
 * blurred wide where the grass grew out by itself, and sharp next to a cut (`cutNear` 0..1),
 * then pushed in and out by two noises (`n1` coarse, `n2` fine, 0..1 each; the fine one counts 1.6 times
 * because it is the mean of two lattices and so swings less). Grass shows where this is over
 * 0.5; deep inside it is about 1.
 */
export function edgeValue(r: EdgeRules, sharp: number, soft: number, cutNear: number, n1: number, n2: number): number {
  const clean = smoothstep(0.05, 0.35, cutNear);
  const pres = soft + (Math.min(1, Math.max(0, sharp)) - soft) * clean;
  const amp = 1 + (r.hole - 1) * clean;
  return pres + amp * (r.coarse * (n1 - 0.5) + 1.6 * r.fine * (n2 - 0.5));
}

// ------------------------------------------------------------------------------------------
// How grazed grass looks

export interface GrazedRules {
  /** Gain on how short the grass is, blurred round the spot: over 1, a bite's middle stays short while its rim softens. */
  gain: number;
  /** How full it looks = fullness^curve: over 1, grass half grown back still reads short. */
  curve: number;
}

/**
 * How full the grass looks (glsl.ts cgSeenFull, cgCurveFull), from `blurred`: how full it is,
 * averaged round the spot, and `least`: the least full of the spots averaged. Grazed grass is
 * never soil: this only says how short the grass is drawn (0 = stubble .. 1 = full); the ground
 * colour and the tufts both follow it.
 */
export function seenFull(r: GrazedRules, blurred: number, least = blurred): number {
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  const s = clamp(Math.min(r.gain * (1 - clamp(blurred)), 1 - clamp(least)));
  return (1 - s) ** r.curve;
}

// ------------------------------------------------------------------------------------------
// One tuft

export interface CardRules {
  /** Share of the tufts shown at each grade. */
  density: Curve;
  /** Edge value over which the tufts thin out towards the edge (from, to): sparser first ... */
  thin: readonly [number, number];
  /** ... and shorter only right at the edge (from, to). */
  short: readonly [number, number];
  /** A tuft swells into view over this much of the density. */
  band: number;
  /** Size a tuft has the moment it comes into view (share). */
  smallest: number;
  /** Share of the tufts that are still there when the grass is grazed to stubble. */
  grazedKeep: number;
  /** Growth a tuft keeps at stubble: g = stubble + (1 - stubble) * fullness. */
  stubble: number;
  /** In a clump (clump = 1) the density is times clumpDensity and the size times clumpBig; between clumps times gapDensity and gapSize. */
  clumpDensity: number;
  clumpBig: number;
  gapDensity: number;
  gapSize: number;
}

export interface CardLook {
  /** 0 = not drawn. */
  show: number;
  /** Height and width as a share of the full-grown size of this kind of tuft. */
  height: number;
  width: number;
  /** Column of the atlas: grade 1 .. 4 -> 0 .. 3. */
  col: number;
}

/**
 * One tuft (glsl.ts cards vertex shader, same rules): `rank` 0..1 decides at what density it
 * shows; `edge` is edgeValue() at its root; `level` the grade there; `full` how full the grass is;
 * `clump` 0..1 how much it stands in a clump.
 * Fullness drives the size as in a growing plant (height g^1.25, width g^0.4: it shrinks to a
 * point instead of fading), and grazed grass also loses some tufts.
 */
export function cardAt(r: CardRules, rank: number, edge: number, level: number, full: number, clump = 0.5): CardLook {
  const f = Math.min(1, Math.max(0, full));
  const lv = Math.max(level, 1);
  const gather = r.gapDensity + (r.clumpDensity - r.gapDensity) * clump;
  const density = curveAt(r.density, lv) * smoothstep(r.thin[0], r.thin[1], edge) * (r.grazedKeep + (1 - r.grazedKeep) * f) * gather;
  const t = (density - rank) / Math.max(r.band, 1e-6);
  const show = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const col = Math.min(3, Math.max(0, Math.floor(lv + 0.5) - 1));
  // Where the ground shows soil (at the very edge) there is no tuft either.
  if (show <= 0 || edge <= r.short[0]) return { show: 0, height: 0, width: 0, col };
  const g = r.stubble + (1 - r.stubble) * f;
  const swell = r.smallest + (1 - r.smallest) * show;
  const near = smoothstep(r.short[0], r.short[1], edge);
  const big = (r.gapSize + (r.clumpBig - r.gapSize) * clump) * (1 - 0.2 * (1 - f));
  return { show, height: big * swell * near * g ** 1.25, width: big * swell * (0.6 + 0.4 * near) * g ** 0.4, col };
}

// ------------------------------------------------------------------------------------------
// Where the tufts stand

/** Kinds of tuft: rows of the atlas. */
export const SIZES = 3;

export interface Planting {
  count: number;
  /** Per tuft: x, z (m), rank (0..1), a random number. */
  roots: Float32Array;
  /** Per tuft: size row (0 small, 1 middle, 2 large), lean (-1..1), mirrored (0 / 1), colour jitter (-1..1). */
  looks: Float32Array;
  /** Tufts of block b are first[b] .. first[b] + count[b] - 1. */
  first: Uint32Array;
  perBlock: Uint32Array;
}

/** A small seeded random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlantGrid {
  x0: number;
  z0: number;
  /** Size of a block, metres. */
  block: number;
  blockCols: number;
  blockRows: number;
}

/**
 * One tuft in each cell of a grid `spacing` metres across, moved about by up to `jitter` of a
 * cell, wherever `keep(x, z)` says yes; sorted by block. The share of small and middle tufts is
 * `small` and `middle` (the rest are large). Same seed, same tufts.
 */
export function plant(grid: PlantGrid, spacing: number, jitter: number, small: number, middle: number, seed: number, keep: (x: number, z: number) => boolean): Planting {
  const w = grid.blockCols * grid.block;
  const h = grid.blockRows * grid.block;
  const cols = Math.max(0, Math.floor(w / spacing));
  const rows = Math.max(0, Math.floor(h / spacing));
  const rnd = rng(seed);
  const tmp: number[][] = [];
  const blocks = grid.blockCols * grid.blockRows;
  const perBlock = new Uint32Array(blocks);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Every number is drawn even for a tuft left out, so the others never depend on `keep`.
      const jx = rnd();
      const jz = rnd();
      const rank = rnd();
      const extra = rnd();
      const kind = rnd();
      const lean = rnd();
      const mirror = rnd();
      const tint = rnd();
      const x = grid.x0 + (c + 0.5 + (jx - 0.5) * jitter) * spacing;
      const z = grid.z0 + (r + 0.5 + (jz - 0.5) * jitter) * spacing;
      if (!keep(x, z)) continue;
      const bc = Math.min(grid.blockCols - 1, Math.max(0, Math.floor((x - grid.x0) / grid.block)));
      const br = Math.min(grid.blockRows - 1, Math.max(0, Math.floor((z - grid.z0) / grid.block)));
      const b = br * grid.blockCols + bc;
      const size = kind < small ? 0 : kind < small + middle ? 1 : 2;
      tmp.push([b, x, z, rank, extra, size, 2 * lean - 1, mirror < 0.5 ? 0 : 1, 2 * tint - 1]);
      perBlock[b] += 1;
    }
  }
  // Blocks in order; inside a block, the nearer tufts (larger z: towards the camera) first.
  tmp.sort((a, b) => a[0] - b[0] || b[2] - a[2]);
  const first = new Uint32Array(blocks);
  for (let b = 1; b < blocks; b++) first[b] = first[b - 1] + perBlock[b - 1];
  const n = tmp.length;
  const roots = new Float32Array(4 * n);
  const looks = new Float32Array(4 * n);
  tmp.forEach((t, i) => {
    roots.set([t[1], t[2], t[3], t[4]], 4 * i);
    looks.set([t[5], t[6], t[7], t[8]], 4 * i);
  });
  return { count: n, roots, looks, first, perBlock };
}

// ------------------------------------------------------------------------------------------
// Which blocks are drawn

export interface BlockRect {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/**
 * Keeps, per block of `block` x `block` cells, how many cells have grass, and which blocks are
 * worth drawing: those with grass, or next to a block with grass (an edge breaks up a little way
 * out). Only the blocks a change touched are counted again.
 */
export interface CardBlocks {
  readonly blockCols: number;
  readonly blockRows: number;
  /** Cells with grass, per block. */
  readonly grassy: Uint32Array;
  /** 1 = drawn. */
  readonly active: Uint8Array;
  /** Count the blocks under these rectangles of cells again. Returns how many blocks were counted, and whether the drawn set changed. */
  recount(present: ArrayLike<number>, rects: readonly BlockRect[]): { counted: number; changed: boolean };
  /** Copy the tufts of the drawn blocks, the front rows first, into `outRoots` / `outLooks`. Returns how many. */
  gather(p: Planting, outRoots: Float32Array, outLooks: Float32Array): number;
}

export function createCardBlocks(cols: number, rows: number, block: number): CardBlocks {
  const blockCols = Math.ceil(cols / block);
  const blockRows = Math.ceil(rows / block);
  const grassy = new Uint32Array(blockCols * blockRows);
  const active = new Uint8Array(blockCols * blockRows);
  const counted = new Uint8Array(blockCols * blockRows);

  const activity = (bc: number, br: number): number => {
    for (let y = Math.max(0, br - 1); y <= Math.min(blockRows - 1, br + 1); y++) {
      for (let x = Math.max(0, bc - 1); x <= Math.min(blockCols - 1, bc + 1); x++) if (grassy[y * blockCols + x] > 0) return 1;
    }
    return 0;
  };

  return {
    blockCols,
    blockRows,
    grassy,
    active,
    recount(present, rects) {
      counted.fill(0);
      let n = 0;
      let changed = false;
      const touched: number[] = [];
      for (const r of rects) {
        const bc0 = Math.max(0, Math.floor(r.col / block));
        const br0 = Math.max(0, Math.floor(r.row / block));
        const bc1 = Math.min(blockCols - 1, Math.floor((r.col + r.cols - 1) / block));
        const br1 = Math.min(blockRows - 1, Math.floor((r.row + r.rows - 1) / block));
        for (let br = br0; br <= br1; br++) {
          for (let bc = bc0; bc <= bc1; bc++) {
            const b = br * blockCols + bc;
            if (counted[b]) continue;
            counted[b] = 1;
            n += 1;
            let s = 0;
            for (let y = br * block; y < Math.min(rows, (br + 1) * block); y++) {
              const o = y * cols;
              for (let x = bc * block; x < Math.min(cols, (bc + 1) * block); x++) s += present[o + x] > 0 ? 1 : 0;
            }
            if ((s > 0) !== (grassy[b] > 0)) touched.push(b);
            grassy[b] = s;
          }
        }
      }
      // A block that gained or lost all its grass may change whether its neighbours are drawn.
      for (const b of touched) {
        const bc = b % blockCols;
        const br = (b - bc) / blockCols;
        for (let y = Math.max(0, br - 1); y <= Math.min(blockRows - 1, br + 1); y++) {
          for (let x = Math.max(0, bc - 1); x <= Math.min(blockCols - 1, bc + 1); x++) {
            const k = y * blockCols + x;
            const a = activity(x, y);
            if (a !== active[k]) {
              active[k] = a;
              changed = true;
            }
          }
        }
      }
      return { counted: n, changed };
    },
    gather(p, outRoots, outLooks) {
      let n = 0;
      for (let br = blockRows - 1; br >= 0; br--) {
        for (let bc = 0; bc < blockCols; bc++) {
          const b = br * blockCols + bc;
          if (!active[b] || p.perBlock[b] === 0) continue;
          const s = 4 * p.first[b];
          const e = s + 4 * p.perBlock[b];
          outRoots.set(p.roots.subarray(s, e), 4 * n);
          outLooks.set(p.looks.subarray(s, e), 4 * n);
          n += p.perBlock[b];
        }
      }
      return n;
    },
  };
}

/** The tufts of a planting whose roots lie inside a rectangle (corner x, z and size), copied into `out`. Returns how many. */
export function plantedIn(p: Planting, x: number, z: number, w: number, h: number, outRoots: Float32Array, outLooks: Float32Array): number {
  let n = 0;
  for (let i = 0; i < p.count; i++) {
    const rx = p.roots[4 * i];
    const rz = p.roots[4 * i + 1];
    if (rx < x || rz < z || rx >= x + w || rz >= z + h) continue;
    outRoots.set(p.roots.subarray(4 * i, 4 * i + 4), 4 * n);
    outLooks.set(p.looks.subarray(4 * i, 4 * i + 4), 4 * n);
    n += 1;
  }
  return n;
}

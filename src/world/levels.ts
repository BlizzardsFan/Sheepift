// What grass grows on each spot of the ground: a grid of cells, the one truth that cutting,
// pasting, the sheep and the shaders all read. No three.js, no DOM and no tune in here
// (tests/world-levels.test.ts).
//
// Every cell holds two things:
//   grade    0 = bare soil, 1..GRADE_MAX = which kind of grass grows there;
//   fullness 0 = grazed down to stubble .. 1 = grown full. 0 on soil.
// Grass grows taller by itself until it is full (rules.regrowBare: slower while it is shorter than
// short grass). Only full grass spreads: slowly, from its edge,
// onto soil (which starts as short sprouts) and onto lower grades (which take its grade). Grazing
// only takes fullness: the grass keeps its grade and its ground. A piece cut out carries the
// grade and fullness of every cell; laid down it keeps its shape: on a lower grade or on soil it
// takes over those cells, on the same grade it tops it up, and whatever does not fit there flows
// out from where it lies over a fraction of a second: first into the holes near by (soil the grass
// closes round, grazed grass), the nearest first and each one filled before the next, and only
// what is left after that on to the nearest room further out (the soil at the grass's edge).
//
// Axes as in layout.ts: x to the right, z towards the camera. Cell (col, row) covers
// x0 + col * cell .. x0 + (col + 1) * cell, and the same along z from z0.
import { roundRectSdf } from './layout';
import type { MapShape } from './layout';

/** What a rasterized outline (raster.ts) holds in a cell it covers completely. */
export const LEVEL_UNIT = 256;
/** The best grass there is. */
export const GRADE_MAX = 4;
/** Side of a cell, metres. About 1.5 pixels of the default view at devicePixelRatio 1. */
export const LEVEL_CELL = 0.05;
/** Cells to a side of a block: growth, change marks and texture uploads go block by block. */
export const BLOCK = 16;
/** Empty cells kept around a piece that is cut out. */
const PIECE_MARGIN = 4;
/** Cells of bare ground kept around the paper, so an edge near its rim still has both of its sides. */
const MARGIN_CELLS = 8;
/** Fullness at or above this counts as full (and is stored as exactly 1). */
const FULL_AT = 0.9999;
/** The most rules.pourThrough counts for (it keeps a flood's steps short enough for its queue). */
const MAX_THROUGH = 20;
/** Less than this much grass left to place is nothing. */
const EPS = 1e-6;
/** Grass no more than this much fuller than short grass (it has just begun to grow back) counts as short for a mouth. */
const SHORT_NEAR = 0.06;

export interface Grid {
  cols: number;
  rows: number;
  /** Side of a cell, metres. */
  cell: number;
  /** World position of the outer corner of cell (0, 0). */
  x0: number;
  z0: number;
}

/** A rectangle of cells with one number each, somewhere on a grid (an outline rasterized, raster.ts). */
export interface Patch {
  col: number;
  row: number;
  cols: number;
  rows: number;
  /** Row by row, 0 .. LEVEL_UNIT: how much of each cell the outline covers. */
  data: Uint16Array;
}

/** Grass lifted off the ground: what it holds cell by cell. */
export interface Piece extends Patch {
  /** LEVEL_UNIT where the piece holds grass, 0 elsewhere. */
  data: Uint16Array;
  /** The grade that lay on the ground under each cell before the piece came off, times LEVEL_UNIT. */
  before: Uint16Array;
  /** The grade of the grass in each cell of the piece (0 where it holds none). */
  grade: Uint8Array;
  /** Its fullness. */
  full: Float32Array;
  /** Square metres of grass in the piece. */
  area: number;
  /** Its centre of mass, world metres. */
  x: number;
  z: number;
}

export interface Rect {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/** How the grass grows, how far a top-up looks, how much a grade feeds. Set from the tune by src/world/grass.ts. */
export interface GrowthRules {
  /** Seconds for grazed grass to grow from stubble back to full. */
  regrow: number;
  /** Fullness new grass starts at when it spreads onto soil. */
  sproutFull: number;
  /** Seconds for such a sprout to grow full. */
  sproutTime: number;
  /** How fast the edge of full grass moves out, metres a second. */
  spread: number;
  /** How unevenly it does: 0 = the same speed everywhere, 1 = from nearly still to twice as fast. */
  ragged: number;
  /**
   * Seconds for grass a paste could not fit to flow out to the furthest cell it reaches (nearer
   * cells sooner, in step with the distance it went). 0 = all of it at once, inside paste().
   */
  pourTime: number;
  /** Seconds after the paste before the first of it shows. */
  pourStart: number;
  /**
   * How many times further a metre through grass that is already full counts than a metre over
   * ground the flow has just filled: above 1, grass that has found a hole fills that hole before
   * it looks further on through the grass.
   */
  pourThrough: number;
  /**
   * Metres from the piece within which a hole counts as near: grass that does not fit fills the
   * holes it reaches within this far (through grass, the nearest first, each one whole) before any
   * of it goes to the soil at the grass's edge. 0 = no hole comes first.
   */
  pourReach: number;
  /** Food from a whole cell of grass by grade (index 0 unused). */
  food: readonly number[];
  /**
   * A mouth (crop) takes grass down to this fullness and no further: short grass. From there on it
   * takes shortBites more bites in one spot to eat it to the soil. 0 = no such stop: every bite
   * takes what it asks for.
   */
  shortAt: number;
  shortBites: number;
  /** Food a bite gets out of short grass, as a share of what it asked for. */
  shortFood: number;
  /** How unevenly it wears: 0 = the same everywhere, 1 = in some places (a couple of metres across) hardly at all, in others twice as fast. */
  wearUneven: number;
  /** Seconds for grass below shortAt to grow back to it from 0 (0 = as fast as the rest, `regrow`). */
  regrowBare: number;
  /** How far the rim of a mouthful strays in and out, as a share of its radius (0 = a disc). */
  biteRagged: number;
}

export const DEFAULT_RULES: GrowthRules = {
  regrow: 60,
  sproutFull: 0.15,
  sproutTime: 2.5,
  spread: 0.5 / 60,
  ragged: 0.6,
  pourTime: 0,
  pourStart: 0,
  pourThrough: 5,
  pourReach: 3,
  food: [0, 1, 1.6, 2.4, 3.4],
  shortAt: 0,
  shortBites: 8,
  shortFood: 0.25,
  wearUneven: 0,
  regrowBare: 0,
  biteRagged: 0,
};

export interface PasteResult {
  /** Square metres of the piece that stuck. */
  area: number;
  /** The best grade under the piece now. */
  level: number;
  /** The cells the piece lies on. */
  rect: Rect;
  /** Grass (in full cells' worth, square metres) that did not fit under the piece and flowed out to the nearest room. */
  spilled: number;
  /** ... of which this much found no room anywhere it could flow to on the paper, and is gone. */
  lost: number;
  /** How that grass flows out, cell by cell over time; null when nothing spilled. */
  pour: Pour | null;
}

/**
 * Grass flowing out of a paste. Cells in the order they are reached, each with the seconds after
 * the paste at which it shows: `cells` that change (grass grows or is topped up there) and, along
 * the way from the piece to them, `trail` cells of full grass it flows through (they do not change).
 */
export interface Pour {
  /** Grid indices of the cells that change. */
  cells: Int32Array;
  /** Seconds after the paste at which each of them changes. */
  at: Float32Array;
  /** 1 where that cell was bare soil before. */
  soil: Uint8Array;
  /** Grid indices of the full grass it passes through on its way, and when it passes. */
  trail: Int32Array;
  trailAt: Float32Array;
  /** Seconds after the paste when the last cell changes. */
  end: number;
  /** Seconds gone since the paste (stops at `end`; jumps there when another edit comes first). */
  readonly elapsed: number;
}

/** What one kind of change touches, for a reader that wants to know where to look again. */
export type ChangeKind = 'any' | 'grade' | 'edit';

export interface Levels extends Grid {
  /** 0 = soil, 1..GRADE_MAX for each cell, row by row. */
  readonly grade: Uint8Array;
  /** 0..1 for each cell. */
  readonly full: Float32Array;
  /** 1 where the cell's centre is on the paper (within `reach` of the map outline), 0 beyond it. */
  readonly inside: Uint8Array;
  /** Counts up on every change, so a reader can tell that it has to look again. */
  readonly revision: number;
  /** The revision at which a grade last changed anywhere. */
  readonly gradeRevision: number;
  /** The revision of the last cut, paste, put back or planting (not growth or grazing). */
  readonly editRevision: number;
  /** Blocks of BLOCK x BLOCK cells. */
  readonly blockCols: number;
  readonly blockRows: number;
  /** The rules growth, pastes and grazing follow. Change the fields; they are read every time. */
  readonly rules: GrowthRules;
  /**
   * The rectangles (whole blocks, runs along a row of blocks merged) where something of that
   * kind changed after revision `since`.
   */
  changed(since: number, kind?: ChangeKind): Rect[];
  /** Grade at a point, world metres: 0 = bare soil. Off the map it is 0. */
  gradeAt(x: number, z: number): number;
  /** Same as gradeAt (the older name). */
  levelAt(x: number, z: number): number;
  /** Fullness at a point: 0 on soil and off the map. */
  fullnessAt(x: number, z: number): number;
  /** The grade of one cell; 0 outside the grid. */
  valueAt(col: number, row: number): number;
  /**
   * Take the grass off wherever `cover` covers at least half a cell: the ground there is soil.
   * Returns the piece that came off, or null (and changes nothing) when it would hold less than
   * `minArea` square metres.
   */
  cut(cover: Patch, minArea?: number): Piece | null;
  /** Put a piece back where it was cut: the exact opposite of cut(). */
  restore(piece: Piece): void;
  /**
   * Lay a piece down, moved by whole cells from where it was cut. Cell by cell: on lower grass
   * or soil it takes over with its own grade and fullness; on the same grade or better it tops
   * the grass up, and what does not fit flows on (spill). What sticks out past the map outline
   * does not fit either and flows on the same way. Returns null (and changes nothing) when all of
   * it is off the map.
   */
  paste(piece: Piece, dcol: number, drow: number): PasteResult | null;
  /** Square metres of the piece that would stick if it were pasted there (0 = all of it is off the map). */
  room(piece: Patch, dcol: number, drow: number): number;
  /** Grass of this grade and fullness wherever `cover` covers at least half a cell, on the map only (it replaces what was there). */
  plant(cover: Patch, grade: number, fullness?: number): void;
  /**
   * Graze a disc: every cell in it (but the worn ones) loses up to `amount` of fullness (less towards the rim).
   * Returns the food: fullness taken weighted by rules.food, as a share of the disc (so full
   * grade 1 everywhere gives back `amount`).
   */
  graze(x: number, z: number, radius: number, amount: number, worn?: ((x: number, z: number) => boolean) | null): number;
  /**
   * A mouthful: as graze, but down to short grass only (rules.shortAt), and from there on a little
   * a bite; its rim follows the lumps of the ground (rules.biteRagged). With both 0 it is graze.
   */
  crop(x: number, z: number, radius: number, amount: number, worn?: ((x: number, z: number) => boolean) | null): number;
  /**
   * Let `dt` seconds of growing pass. With `slices` > 1 only every slices-th block (starting at
   * `slice`) is grown, by `dt` each: call it once per frame with the next slice and dt times
   * slices, and the work is spread evenly over the frames.
   */
  grow(dt: number, slices?: number, slice?: number): void;
  /**
   * Let `dt` seconds of the latest paste's pour pass: the cells whose time has come change.
   * Any cut, paste, put back or planting finishes a pour that is still going first.
   */
  pour(dt: number): void;
  /** True while a paste's grass is still flowing out. */
  readonly pouring: boolean;
  /** Square metres of grass (full cells' worth) pastes could find no room for, since the grid was made. */
  readonly lost: number;
  /** Square metres of each grade on the map: index 0 = soil, 1..GRADE_MAX. */
  areas(): number[];
  /** Mean fullness of each grade on the map (index 0 = soil, always 0). */
  fullness(): number[];
  /** Grass of each grade on the map, in square metres of full grass (area times fullness). */
  amounts(): number[];
  /**
   * The whole meadow a grade better, from one side: every cell with grass below `grade` whose x,
   * strayed by up to `ragged` metres, lies in from .. to takes the grade. Its fullness stays: where
   * it was grazed it is still grazed, and grows back as it did. Soil stays soil. Returns the cells raised.
   */
  raise(grade: number, from: number, to: number, ragged?: number): number;
  /** New grass on these cells where there is none: short sprouts (rules.sproutFull) that grow up (rules.sproutTime). Returns how many. */
  sprout(cells: ArrayLike<number>, grade: number): number;
  /** Bare soil everywhere. */
  clear(): void;
}

/** A grid that covers the map outline, `reach` metres more on every side, and a few cells to spare. */
export function gridFor(shape: MapShape, cell: number = LEVEL_CELL, reach = 0): Grid {
  const cols = 2 * (Math.ceil((shape.width / 2 + reach) / cell) + MARGIN_CELLS);
  const rows = 2 * (Math.ceil((shape.depth / 2 + reach) / cell) + MARGIN_CELLS);
  return { cols, rows, cell, x0: (-cols / 2) * cell, z0: (-rows / 2) * cell };
}

/** The cell a world position falls in (may be outside the grid). */
export function cellAt(grid: Grid, x: number, z: number): [number, number] {
  return [Math.floor((x - grid.x0) / grid.cell), Math.floor((z - grid.z0) / grid.cell)];
}

/** A smooth random field over the grid, -1..1: big swells `size` metres across plus a little per cell. */
function roughField(grid: Grid, seed: number, size: number): Float32Array {
  const { cols, rows, cell } = grid;
  const hash = (i: number, j: number): number => {
    let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, z: number): number => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const fx = x - i;
    const fz = z - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
    const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
    return a + (b - a) * v;
  };
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c * cell) / size;
      const z = (r * cell) / size;
      const n = 0.6 * noise(x, z) + 0.3 * noise(2.3 * x + 17, 2.3 * z + 5) + 0.1 * hash(c + 9001, r + 77);
      out[r * cols + c] = 2 * n - 1;
    }
  }
  return out;
}

/** Neighbour steps: dc, dr, and whether it is along an axis. */
const NEAR: readonly (readonly [number, number, boolean])[] = [
  [-1, 0, true],
  [1, 0, true],
  [0, -1, true],
  [0, 1, true],
  [-1, -1, false],
  [1, -1, false],
  [-1, 1, false],
  [1, 1, false],
];

/**
 * `reach`: the paper's ragged rim wanders up to this far outside the map outline (metres); grass
 * may lie that far out, and the rim then frays it like everything else. `seed` decides where
 * grass spreads a little faster or slower.
 */
export function createLevels(shape: MapShape, cell: number = LEVEL_CELL, reach = 0, seed = 1): Levels {
  const grid = gridFor(shape, cell, reach);
  const { cols, rows, x0, z0 } = grid;
  const n = cols * rows;
  const grade = new Uint8Array(n);
  const full = new Float32Array(n);
  /** 1 while grass that spread onto soil is still growing up (it grows faster than grazed grass grows back). */
  const young = new Uint8Array(n);
  /** How far along a cell is to being taken over by the full grass next to it, 0..1. */
  const claim = new Float32Array(n);
  const inside = new Uint8Array(n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      inside[r * cols + c] = roundRectSdf(x0 + (c + 0.5) * cell, z0 + (r + 0.5) * cell, shape) < reach ? 1 : 0;
    }
  }
  const rough = roughField(grid, seed, 0.8);
  const rules: GrowthRules = { ...DEFAULT_RULES, food: [...DEFAULT_RULES.food] };

  /** Where short grass wears away sooner or later (rules.wearUneven), or null while that is off; made as soon as it is on. */
  let weak: Float32Array | null = null;
  const weakness = (): Float32Array | null => (rules.shortAt > 0 && rules.wearUneven > 0 ? (weak ??= roughField(grid, seed + 7919, 2.4)) : null);

  const bcols = Math.ceil(cols / BLOCK);
  const brows = Math.ceil(rows / BLOCK);
  const nb = bcols * brows;
  /** Revision at which each block last changed: anything, a grade, by an edit. */
  const blockRev = new Uint32Array(nb);
  const blockGradeRev = new Uint32Array(nb);
  const blockEditRev = new Uint32Array(nb);
  /** 1 where growing has something to do: grass that is not full, or a cell next to full grass better than itself. */
  const active = new Uint8Array(nb);
  let revision = 0;
  let gradeRevision = 0;
  let editRevision = 0;

  // The blocks an operation touched, stamped with one new revision when it is done.
  const touched: number[] = [];
  const touchedMark = new Uint8Array(nb); // 1 = touched, 2 = touched and a grade changed
  const touchCell = (at: number, gradeChanged: boolean): void => {
    const c = at % cols;
    const b = Math.floor((at - c) / cols / BLOCK) * bcols + Math.floor(c / BLOCK);
    const m = touchedMark[b];
    if (m === 0) touched.push(b);
    if (gradeChanged) touchedMark[b] = 2;
    else if (m === 0) touchedMark[b] = 1;
  };
  const touchRect = (col: number, row: number, w: number, h: number, gradeChanged: boolean): void => {
    const bc0 = Math.max(0, Math.floor(col / BLOCK));
    const br0 = Math.max(0, Math.floor(row / BLOCK));
    const bc1 = Math.min(bcols - 1, Math.floor((col + w - 1) / BLOCK));
    const br1 = Math.min(brows - 1, Math.floor((row + h - 1) / BLOCK));
    for (let br = br0; br <= br1; br++) {
      for (let bc = bc0; bc <= bc1; bc++) {
        const b = br * bcols + bc;
        if (touchedMark[b] === 0) touched.push(b);
        if (gradeChanged) touchedMark[b] = 2;
        else if (touchedMark[b] === 0) touchedMark[b] = 1;
      }
    }
  };
  /** Stamp what was touched; wake it and the blocks round it for growing. */
  const commit = (edit: boolean): void => {
    if (touched.length === 0) return;
    revision += 1;
    let grades = false;
    for (const b of touched) {
      blockRev[b] = revision;
      if (touchedMark[b] === 2) {
        blockGradeRev[b] = revision;
        grades = true;
      }
      if (edit) blockEditRev[b] = revision;
      const bc = b % bcols;
      const br = (b - bc) / bcols;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const c = bc + dc;
          const r = br + dr;
          if (c >= 0 && r >= 0 && c < bcols && r < brows) active[r * bcols + c] = 1;
        }
      }
      touchedMark[b] = 0;
    }
    touched.length = 0;
    if (grades) gradeRevision = revision;
    if (edit) editRevision = revision;
  };

  /** Calls fn for every cell of the patch that lies on the grid: index into the grid, index into the patch. */
  const each = (p: Rect, dcol: number, drow: number, fn: (at: number, i: number) => void): void => {
    const c0 = Math.max(0, -(p.col + dcol));
    const c1 = Math.min(p.cols, cols - (p.col + dcol));
    const r0 = Math.max(0, -(p.row + drow));
    const r1 = Math.min(p.rows, rows - (p.row + drow));
    for (let r = r0; r < r1; r++) {
      const at = (p.row + drow + r) * cols + p.col + dcol;
      for (let c = c0; c < c1; c++) fn(at + c, r * p.cols + c);
    }
  };

  const cellOf = (x: number, z: number): number => {
    const [c, r] = cellAt(grid, x, z);
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1;
    return r * cols + c;
  };

  // ------------------------------------------------------------------------------------------
  // Spilling what a paste could not fit: a flood out from where the piece lies, nearest first.
  // Distances are whole numbers (10 along an axis, 14 across, both stretched by the rough
  // field), so a ring of buckets serves as the queue.

  // These working arrays (and the others a spill uses below: sortMark, sortHole, subSeen, subDist,
  // trailMark, filled) are a grid's worth each, some 60 MB together on a big map, and only a spill
  // uses them: they are made the first time one runs (see work()), not with the grid.
  let seen!: Uint32Array;
  let dist!: Int32Array;
  /** The cell the flood reached each cell from (-1 for a seed). */
  let from!: Int32Array;
  /** How long that way is, plainly (10 a cell along an axis, 14 across), whatever made it cheap or dear. */
  let way!: Int32Array;
  let floodStamp = 0;
  /** Longer than any one step can be (an even step of 14 times the most rules.pourThrough allows, MAX_THROUGH). */
  const RING = 512;
  const buckets: number[][] = Array.from({ length: RING }, () => []);
  const stepCost = (at: number, axis: boolean): number => Math.max(1, Math.round((axis ? 10 : 14) * (1 + 0.45 * rough[at])));

  /**
   * Flood from `seeds` through cells where `pass` holds, nearest first, calling `visit` on each
   * cell as it comes out of the queue (true = stop). `edge(at)` marks cells the flood may step
   * onto but not through until `visit` has changed them; `maxDist` bounds how far it goes;
   * `pace(at)` (default 1: steps stretched by the rough field) makes every step out of a cell
   * that many times an even step instead.
   */
  const flood = (
    seeds: readonly number[],
    pass: (at: number) => boolean,
    visit: (at: number, d: number) => boolean,
    maxDist: number,
    pace?: (at: number) => number,
  ): void => {
    floodStamp += 1;
    for (const b of buckets) b.length = 0;
    let queued = 0;
    for (const s of seeds) {
      if (seen[s] === floodStamp) continue;
      seen[s] = floodStamp;
      dist[s] = 0;
      from[s] = -1;
      way[s] = 0;
      buckets[0].push(s);
      queued += 1;
    }
    let d = 0;
    let idle = 0;
    while (queued > 0 && idle < RING) {
      const bucket = buckets[d % RING];
      if (bucket.length === 0) {
        d += 1;
        idle += 1;
        continue;
      }
      idle = 0;
      const at = bucket.pop()!;
      queued -= 1;
      if (dist[at] !== d) continue; // reached more cheaply since
      if (visit(at, d)) return;
      if (!pass(at)) continue;
      const c = at % cols;
      const r = (at - c) / cols;
      const k = pace ? pace(at) : 1;
      for (const [dc, dr, axis] of NEAR) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const j = rr * cols + cc;
        if (!inside[j]) continue;
        // stretched by the rough field where it is 1; else an even pace (through grass, say)
        const nd = d + (k === 1 ? stepCost(j, axis) : Math.round((axis ? 10 : 14) * k));
        if (nd > maxDist) continue;
        if (seen[j] === floodStamp && dist[j] <= nd) continue;
        seen[j] = floodStamp;
        dist[j] = nd;
        from[j] = at;
        way[j] = way[at] + (axis ? 10 : 14);
        buckets[nd % RING].push(j);
        queued += 1;
      }
    }
  };

  /** One cell a spill changes: grass of grade g grows there (f = its fullness), or tops it up by f (add). */
  interface Change {
    at: number;
    g: number;
    f: number;
    add: boolean;
    /** How far the grass went to get there, plainly (see `way`): when it comes. */
    d: number;
    // what the cell held before, to take the change back while it waits its turn
    wasGrade: number;
    wasFull: number;
    wasYoung: number;
    wasClaim: number;
  }

  /**
   * Give cell `at` (soil, lower grass, or grass of grade g that is not full) as much grade-g grass
   * as it takes of `left`, record the change (reached `d` plain units out) and mark it filled.
   * Returns what is left.
   */
  const fillCell = (at: number, g: number, left: number, d: number, out: Change[]): number => {
    const k = grade[at];
    const change: Change = { at, g, f: 0, add: k === g, d, wasGrade: k, wasFull: full[at], wasYoung: young[at], wasClaim: claim[at] };
    if (k === g) {
      const give = Math.min(1 - full[at], left);
      const v = full[at] + give;
      full[at] = v >= FULL_AT ? 1 : v;
      change.f = give;
      left -= give;
    } else {
      const f = Math.min(1, left);
      grade[at] = g;
      full[at] = f >= FULL_AT ? 1 : f;
      change.f = full[at];
      left -= f;
    }
    young[at] = 0;
    claim[at] = 0;
    filled[at] = fillStamp;
    out.push(change);
    return left;
  };

  /**
   * Whether the ground below grade g at `at` (soil or lower grass) is a hole in the grass (true) or
   * part of the ground outside it (false): outside when it joins the paper's rim along rows and
   * columns through ground below grade g. Worked out patch by patch as the flow meets them (a
   * breadth-first walk that stops at the rim, or at ground already known to be outside), and kept
   * for the rest of this spill (stamped per spill by `sortStamp`).
   */
  const isHole = (at: number, g: number): boolean => {
    if (sortMark[at] === sortStamp) return sortHole[at] === 1;
    const queue = sortQueue;
    queue.length = 0;
    queue.push(at);
    sortMark[at] = sortStamp;
    sortHole[at] = 2; // being looked at
    let outside = false;
    for (let q = 0; q < queue.length && !outside; q++) {
      const i = queue[q];
      const c = i % cols;
      if (c === 0 || i < cols || c === cols - 1 || i >= n - cols || !inside[i - 1] || !inside[i + 1] || !inside[i - cols] || !inside[i + cols]) {
        outside = true;
        break;
      }
      for (let e = 0; e < 4; e++) {
        const j = e === 0 ? i - 1 : e === 1 ? i + 1 : e === 2 ? i - cols : i + cols;
        if (grade[j] >= g) continue;
        if (sortMark[j] === sortStamp) {
          if (sortHole[j] === 0) outside = true;
          continue;
        }
        sortMark[j] = sortStamp;
        sortHole[j] = 2; // being looked at
        queue.push(j);
      }
    }
    const v = outside ? 0 : 1;
    for (const i of queue) sortHole[i] = v;
    queue.length = 0;
    return v === 1;
  };
  let sortMark!: Uint32Array;
  let sortHole!: Uint8Array;
  const sortQueue: number[] = [];
  let sortStamp = 0;
  // A flood inside one hole (holeFill): its own marks and distances, steps no longer than SUB_RING.
  let subSeen!: Uint32Array;
  let subDist!: Int32Array;
  let subStamp = 0;
  const SUB_RING = 32;
  const subBuckets: number[][] = Array.from({ length: SUB_RING }, () => []);

  /**
   * The holes near the piece first: out from `seeds` through full grass (no further than
   * rules.pourReach along the way), the nearest hole first. A hole of soil or lower grass (ground
   * below grade g the grass closes round, see isHole) is filled whole, out from where the flow
   * reached it, before the flow goes on; grazed grass of grade g is topped up as it is reached.
   * The ground outside the grass is not touched here. Returns what is left.
   */
  const fillNear = (g: number, seeds: readonly number[], amount: number, out: Change[]): number => {
    const reach = Math.round((Math.max(0, rules.pourReach) / cell) * 10);
    if (reach <= 0 || amount <= EPS) return amount;
    const through = Math.min(MAX_THROUGH, Math.max(1, rules.pourThrough));
    let left = amount;
    sortStamp += 1;
    floodStamp += 1;
    for (const b of buckets) b.length = 0;
    let queued = 0;
    for (const s of seeds) {
      if (seen[s] === floodStamp) continue;
      seen[s] = floodStamp;
      dist[s] = 0;
      from[s] = -1;
      way[s] = 0;
      buckets[0].push(s);
      queued += 1;
    }
    /** Ground below grade g inside the grass (not outside it), that is not filled yet. */
    const hole = (j: number): boolean => inside[j] === 1 && grade[j] < g && filled[j] !== fillStamp && isHole(j, g);
    /** When the holes filled so far are full (plain units, as Change.d): a later hole only starts then. */
    let holesEnd = 0;
    /**
     * Fill the hole `entry` lies in, nearest `entry` first; its cells join the main flood at
     * distance d. It comes after the holes before it are full: in time, it starts no sooner.
     */
    const holeFill = (entry: number, d: number): void => {
      const shift = Math.max(0, holesEnd - way[entry]);
      subStamp += 1;
      for (const b of subBuckets) b.length = 0;
      subSeen[entry] = subStamp;
      subDist[entry] = 0;
      subBuckets[0].push(entry);
      let subQueued = 1;
      let sd = 0;
      let idle = 0;
      while (subQueued > 0 && idle < SUB_RING) {
        const bucket = subBuckets[sd % SUB_RING];
        if (bucket.length === 0) {
          sd += 1;
          idle += 1;
          continue;
        }
        idle = 0;
        const at = bucket.pop()!;
        subQueued -= 1;
        if (subDist[at] !== sd || filled[at] === fillStamp) continue;
        left = fillCell(at, g, left, way[at] + shift, out);
        holesEnd = Math.max(holesEnd, way[at] + shift);
        // into the main flood: a filled hole is ground the flow goes on over
        seen[at] = floodStamp;
        dist[at] = d;
        buckets[d % RING].push(at);
        queued += 1;
        if (left <= EPS) return;
        const c = at % cols;
        const r = (at - c) / cols;
        for (const [dc, dr, axis] of NEAR) {
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          const j = rr * cols + cc;
          if (!hole(j)) continue;
          // across a corner only inside the hole: never onto a hole the grass parts from this one
          if (!axis && !hole(r * cols + cc) && !hole(rr * cols + c) && filled[r * cols + cc] !== fillStamp && filled[rr * cols + c] !== fillStamp) continue;
          const nd = sd + stepCost(j, axis);
          if (subSeen[j] === subStamp && subDist[j] <= nd) continue;
          subSeen[j] = subStamp;
          subDist[j] = nd;
          from[j] = at;
          way[j] = way[at] + (axis ? 10 : 14);
          subBuckets[nd % SUB_RING].push(j);
          subQueued += 1;
        }
      }
    };
    let d = 0;
    let idle = 0;
    while (queued > 0 && idle < RING) {
      const bucket = buckets[d % RING];
      if (bucket.length === 0) {
        d += 1;
        idle += 1;
        continue;
      }
      idle = 0;
      const at = bucket.pop()!;
      queued -= 1;
      if (dist[at] !== d) continue;
      let k = 1;
      if (filled[at] !== fillStamp) {
        const kg = grade[at];
        if (way[at] > reach) continue; // too far along to be near
        if (kg > g || (kg === g && full[at] >= 1)) k = through;
        else if (kg < g) {
          if (!isHole(at, g)) continue; // the edge: later, if anything is left
          holeFill(at, d);
          if (left <= EPS) return 0;
          continue; // its cells are queued at d: the flood goes on from all of them
        } else {
          left = fillCell(at, g, left, way[at], out);
          if (left <= EPS) return 0;
        }
      }
      const c = at % cols;
      const r = (at - c) / cols;
      for (const [dc, dr, axis] of NEAR) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const j = rr * cols + cc;
        if (!inside[j] || filled[j] === fillStamp) continue;
        const nd = d + (k === 1 ? stepCost(j, axis) : Math.round((axis ? 10 : 14) * k));
        if (seen[j] === floodStamp && dist[j] <= nd) continue;
        seen[j] = floodStamp;
        dist[j] = nd;
        from[j] = at;
        way[j] = way[at] + (axis ? 10 : 14);
        buckets[nd % RING].push(j);
        queued += 1;
      }
    }
    return left;
  };

  /**
   * Add to `trail` the full grass between the piece and each of out[first..], as the last flood
   * went (cell, distance pairs): a change that comes later than its distance (Change.d over `way`)
   * has the grass on its way light up that much later too.
   */
  const trailOf = (out: readonly Change[], first: number, trail: number[]): void => {
    for (let k = first; k < out.length; k++) trailMark[out[k].at] = trailStamp;
    for (let k = first; k < out.length; k++) {
      const late = out[k].d - way[out[k].at];
      let at = from[out[k].at];
      while (at >= 0 && dist[at] > 0 && trailMark[at] !== trailStamp) {
        trailMark[at] = trailStamp;
        trail.push(at, way[at] + late);
        at = from[at];
      }
    }
  };

  /**
   * Place `amount` (cells' worth of fullness) of grade-g grass that did not fit, out from `seeds`
   * (where the piece lies): grass of grade g that is not full is topped up, soil and lower grades
   * take grade g; better grass is left as it is. First the holes near by (fillNear), then what is
   * left nearest first wherever there is room. It flows on only through grass that is full or
   * better (and through what it has just filled), so where it ends up always joins where it
   * started. Changes the cells, records them in `out` and the full grass it went through on the
   * way in `trail` (cell, distance pairs); what goes further out comes after the holes are full.
   * Returns what found no room.
   */
  const spill = (g: number, seeds: readonly number[], amount: number, out: Change[], trail: number[]): number => {
    work();
    fillStamp += 1;
    trailStamp += 1;
    const first = out.length;
    let left = fillNear(g, seeds, amount, out);
    trailOf(out, first, trail);
    if (left <= EPS) return 0;
    // The rest goes on from where the holes are: it comes after them.
    let after = 0;
    for (let k = first; k < out.length; k++) after = Math.max(after, out[k].d);
    const next = out.length;
    const through = Math.min(MAX_THROUGH, Math.max(1, rules.pourThrough));
    flood(
      seeds,
      (at) => grade[at] > g || (grade[at] === g && full[at] >= 1),
      (at) => {
        const k = grade[at];
        if (k > g || (k === g && full[at] >= 1)) return false;
        left = fillCell(at, g, left, way[at] + after, out);
        return left <= EPS;
      },
      Number.MAX_SAFE_INTEGER,
      (at) => (filled[at] === fillStamp ? 1 : through),
    );
    trailOf(out, next, trail);
    return Math.max(0, left);
  };
  let trailMark!: Uint32Array;
  let trailStamp = 0;
  /** Cells the current spill has filled (stamped per spill). */
  let filled!: Uint32Array;
  let fillStamp = 0;
  /** The spill's working arrays, made on its first run (all zero, as they were made with the grid before). */
  let worked = false;
  const work = (): void => {
    if (worked) return;
    worked = true;
    seen = new Uint32Array(n);
    dist = new Int32Array(n);
    from = new Int32Array(n);
    way = new Int32Array(n);
    sortMark = new Uint32Array(n);
    sortHole = new Uint8Array(n);
    subSeen = new Uint32Array(n);
    subDist = new Int32Array(n);
    trailMark = new Uint32Array(n);
    filled = new Uint32Array(n);
  };

  /** Do one change (now that its time has come), against whatever the cell holds by then. */
  const apply = (c: Change): void => {
    const at = c.at;
    if (c.add || grade[at] > c.g) {
      // topped up (grass of its grade, or better that grew there meanwhile)
      if (grade[at] === 0) grade[at] = c.g;
      const v = full[at] + c.f;
      full[at] = v >= FULL_AT ? 1 : v;
    } else {
      grade[at] = c.g;
      full[at] = c.f;
    }
    young[at] = 0;
    claim[at] = 0;
    touchCell(at, !c.add || c.wasGrade !== grade[at]);
  };

  // The pour still going: its changes by time, and how far along it is.
  let pending: Change[] = [];
  let pendingAt: Float32Array = new Float32Array(0);
  let pendingNext = 0;
  let pourClock = 0;
  let pourEnd = 0;
  let lostTotal = 0;

  const pourDone = (): boolean => pendingNext >= pending.length;
  /** Finish the pour at once (an edit is about to change the ground under it). */
  const finishPour = (): void => {
    if (pourDone()) return;
    while (pendingNext < pending.length) apply(pending[pendingNext++]);
    pourClock = pourEnd;
    commit(false);
  };

  /**
   * Give each change its time (near first: in step with how many metres the grass went, the furthest at
   * pourStart + pourTime) and, unless that is all at once, take the changes back to come one by one.
   */
  const schedule = (changes: Change[], trail: readonly number[]): Pour => {
    let far = 1;
    for (const c of changes) far = Math.max(far, c.d);
    for (let k = 1; k < trail.length; k += 2) far = Math.max(far, trail[k]);
    const start = Math.max(0, rules.pourStart);
    const span = Math.max(0, rules.pourTime);
    const when = (d: number): number => start + (span * d) / far;
    const order = changes.map((_, k) => k).sort((p, q) => changes[p].d - changes[q].d || p - q);
    const cells = new Int32Array(order.length);
    const at = new Float32Array(order.length);
    const soil = new Uint8Array(order.length);
    order.forEach((k, j) => {
      cells[j] = changes[k].at;
      at[j] = when(changes[k].d);
      soil[j] = changes[k].wasGrade === 0 ? 1 : 0;
    });
    const trailCells = new Int32Array(trail.length / 2);
    const trailAt = new Float32Array(trail.length / 2);
    for (let k = 0; k < trailCells.length; k++) {
      trailCells[k] = trail[2 * k];
      trailAt[k] = when(trail[2 * k + 1]);
    }
    const end = at.length > 0 ? at[at.length - 1] : 0;
    if (end > 0) {
      // Taken back, newest first, to come again as their time comes.
      for (let k = changes.length - 1; k >= 0; k--) {
        const c = changes[k];
        grade[c.at] = c.wasGrade;
        full[c.at] = c.wasFull;
        young[c.at] = c.wasYoung;
        claim[c.at] = c.wasClaim;
      }
      pending = order.map((k) => changes[k]);
      pendingAt = at;
      pendingNext = 0;
      pourClock = 0;
      pourEnd = end;
    } else {
      for (const c of changes) touchCell(c.at, true);
      pending = [];
      pendingNext = 0;
      pourClock = 0;
      pourEnd = 0;
    }
    const self = { cells, at, soil, trail: trailCells, trailAt, end, elapsed: 0 };
    const clock = (): number => (pending === mine ? pourClock : end);
    const mine = pending;
    Object.defineProperty(self, 'elapsed', { get: clock, enumerable: true });
    return self;
  };

  // ------------------------------------------------------------------------------------------
  // Growing

  /** Wake the blocks round a cell: its neighbours may now have something to do. */
  const wake = (c: number, r: number): void => {
    for (const [dc, dr] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const cc = Math.min(cols - 1, Math.max(0, c + dc));
      const rr = Math.min(rows - 1, Math.max(0, r + dr));
      active[Math.floor(rr / BLOCK) * bcols + Math.floor(cc / BLOCK)] = 1;
    }
  };

  const growBlock = (b: number, dt: number): void => {
    const bc = b % bcols;
    const br = (b - bc) / bcols;
    const c0 = bc * BLOCK;
    const r0 = br * BLOCK;
    const c1 = Math.min(cols, c0 + BLOCK);
    const r1 = Math.min(rows, r0 + BLOCK);
    // Seconds for the edge to move one cell, onto soil (the sprout then still has to grow up) and onto lower grass.
    const perCell = cell / Math.max(1e-6, rules.spread);
    const soilTime = Math.max(0.05, perCell - rules.sproutTime * (1 - rules.sproutFull));
    const grassTime = perCell;
    const regrow = 1 / Math.max(1e-3, rules.regrow);
    const low = rules.regrowBare > 0 ? rules.shortAt : 0;
    const regrowLow = low > 0 ? low / rules.regrowBare : regrow;
    const sprout = 1 / Math.max(1e-3, rules.sproutTime);
    let busy = false;
    for (let r = Math.max(1, r0); r < Math.min(rows - 1, r1); r++) {
      for (let c = Math.max(1, c0); c < Math.min(cols - 1, c1); c++) {
        const i = r * cols + c;
        if (!inside[i]) continue;
        const g = grade[i];
        if (g > 0 && full[i] < 1) {
          const v = full[i] + dt * (young[i] ? sprout : full[i] < low ? regrowLow : regrow);
          busy = true;
          if (v >= FULL_AT) {
            full[i] = 1;
            young[i] = 0;
            wake(c, r);
          } else full[i] = v;
          touchCell(i, false);
        }
        if (g >= GRADE_MAX || rules.spread <= 0) continue;
        let near = 0;
        let best = 0;
        for (const [dc, dr, axis] of NEAR) {
          const j = i + dr * cols + dc;
          const gj = grade[j];
          if (gj > g && full[j] >= 1) {
            near += axis ? 1 : 0.7;
            if (gj > best) best = gj;
          }
        }
        if (near === 0) continue;
        busy = true;
        const speed = Math.max(0.05, 1 + rules.ragged * rough[i]);
        const v = claim[i] + (dt * Math.min(1, near / 2) * speed) / (g === 0 ? soilTime : grassTime);
        if (v < 1) {
          claim[i] = v;
          continue;
        }
        // Taken over when the whole pass is done: a cell taken over now must not count as full
        // grass for the cells after it in this same pass (the edge would run along the loop).
        claim[i] = 0;
        takeovers.push(i, best);
      }
    }
    if (!busy) active[b] = 0;
  };

  /** Cells taken over in the current pass, as pairs: cell, its new grade. */
  const takeovers: number[] = [];
  const applyTakeovers = (): void => {
    for (let k = 0; k < takeovers.length; k += 2) {
      const i = takeovers[k];
      const was = grade[i];
      grade[i] = takeovers[k + 1];
      if (was === 0) {
        full[i] = rules.sproutFull;
        young[i] = 1;
      }
      touchCell(i, true);
      const c = i % cols;
      wake(c, (i - c) / cols);
    }
    takeovers.length = 0;
  };

  // ------------------------------------------------------------------------------------------

  const sumBy = (fn: (i: number) => number): number[] => {
    const out = new Array<number>(GRADE_MAX + 1).fill(0);
    for (let i = 0; i < n; i++) if (inside[i]) out[grade[i]] += fn(i);
    return out;
  };

  return {
    ...grid,
    grade,
    full,
    inside,
    rules,
    blockCols: bcols,
    blockRows: brows,
    get revision() {
      return revision;
    },
    get gradeRevision() {
      return gradeRevision;
    },
    get editRevision() {
      return editRevision;
    },
    changed(since, kind = 'any') {
      const stamps = kind === 'grade' ? blockGradeRev : kind === 'edit' ? blockEditRev : blockRev;
      const out: Rect[] = [];
      for (let br = 0; br < brows; br++) {
        let start = -1;
        for (let bc = 0; bc <= bcols; bc++) {
          const hit = bc < bcols && stamps[br * bcols + bc] > since;
          if (hit && start < 0) start = bc;
          if (!hit && start >= 0) {
            const col = start * BLOCK;
            const row = br * BLOCK;
            out.push({ col, row, cols: Math.min(cols, bc * BLOCK) - col, rows: Math.min(rows, row + BLOCK) - row });
            start = -1;
          }
        }
      }
      return out;
    },
    gradeAt(x, z) {
      const i = cellOf(x, z);
      return i < 0 ? 0 : grade[i];
    },
    levelAt(x, z) {
      const i = cellOf(x, z);
      return i < 0 ? 0 : grade[i];
    },
    fullnessAt(x, z) {
      const i = cellOf(x, z);
      return i < 0 || grade[i] === 0 ? 0 : full[i];
    },
    valueAt(col, row) {
      if (col < 0 || row < 0 || col >= cols || row >= rows) return 0;
      return grade[row * cols + col];
    },
    cut(cover, minArea = 0) {
      // First what would come off, without touching the grid.
      let count = 0;
      let sx = 0;
      let sz = 0;
      let c0 = Infinity;
      let c1 = -Infinity;
      let r0 = Infinity;
      let r1 = -Infinity;
      const half = LEVEL_UNIT / 2;
      each(cover, 0, 0, (at, i) => {
        if (cover.data[i] < half || grade[at] === 0) return;
        const c = at % cols;
        const r = (at - c) / cols;
        count += 1;
        sx += c;
        sz += r;
        c0 = Math.min(c0, c);
        c1 = Math.max(c1, c);
        r0 = Math.min(r0, r);
        r1 = Math.max(r1, r);
      });
      const area = count * cell * cell;
      if (count === 0 || area < minArea) return null;
      finishPour();
      // A few spare cells all round: drawn on its own, the piece's edge wanders a little and shows a side.
      c0 = Math.max(0, c0 - PIECE_MARGIN);
      r0 = Math.max(0, r0 - PIECE_MARGIN);
      c1 = Math.min(cols - 1, c1 + PIECE_MARGIN);
      r1 = Math.min(rows - 1, r1 + PIECE_MARGIN);
      const w = c1 - c0 + 1;
      const h = r1 - r0 + 1;
      const piece: Piece = {
        col: c0,
        row: r0,
        cols: w,
        rows: h,
        data: new Uint16Array(w * h),
        before: new Uint16Array(w * h),
        grade: new Uint8Array(w * h),
        full: new Float32Array(w * h),
        area,
        x: x0 + (sx / count + 0.5) * cell,
        z: z0 + (sz / count + 0.5) * cell,
      };
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const at = (r0 + r) * cols + c0 + c;
          const k = r * w + c;
          piece.before[k] = grade[at] * LEVEL_UNIT;
          const cc = c0 + c - cover.col;
          const cr = r0 + r - cover.row;
          if (cc < 0 || cr < 0 || cc >= cover.cols || cr >= cover.rows) continue;
          if (cover.data[cr * cover.cols + cc] < half || grade[at] === 0) continue;
          piece.data[k] = LEVEL_UNIT;
          piece.grade[k] = grade[at];
          piece.full[k] = full[at];
          grade[at] = 0;
          full[at] = 0;
          young[at] = 0;
          claim[at] = 0;
        }
      }
      touchRect(c0, r0, w, h, true);
      commit(true);
      return piece;
    },
    restore(piece) {
      finishPour();
      each(piece, 0, 0, (at, i) => {
        if (!piece.data[i]) return;
        grade[at] = piece.grade[i];
        full[at] = piece.full[i];
        young[at] = 0;
        claim[at] = 0;
      });
      touchRect(piece.col, piece.row, piece.cols, piece.rows, true);
      commit(true);
    },
    room(piece, dcol, drow) {
      let count = 0;
      each(piece, dcol, drow, (at, i) => {
        if (inside[at] && piece.data[i] >= LEVEL_UNIT / 2) count += 1;
      });
      return count * cell * cell;
    },
    paste(piece, dcol, drow) {
      let count = 0;
      each(piece, dcol, drow, (at, i) => {
        if (inside[at] && piece.data[i] >= LEVEL_UNIT / 2 && piece.grade[i] > 0) count += 1;
      });
      if (count === 0) return null;
      finishPour();
      const over = new Array<number>(GRADE_MAX + 1).fill(0);
      const seeds: number[] = [];
      let top = 0;
      each(piece, dcol, drow, (at, i) => {
        const p = piece.grade[i];
        if (!inside[at] || piece.data[i] < LEVEL_UNIT / 2 || p === 0) return;
        const f = piece.full[i];
        if (p > grade[at]) {
          // Better grass than lay here (or soil): it takes over.
          grade[at] = p;
          full[at] = f;
        } else {
          // The same grass or better: topped up, and what does not fit flows on.
          const v = full[at] + f;
          full[at] = v >= FULL_AT ? 1 : v;
          over[p] += Math.max(0, v - 1);
        }
        young[at] = 0;
        claim[at] = 0;
        seeds.push(at);
        top = Math.max(top, grade[at]);
      });
      // What lies past the map outline does not fit either: it flows on with the rest (it is not lost).
      for (let r = 0; r < piece.rows; r++) {
        const row = piece.row + drow + r;
        for (let c = 0; c < piece.cols; c++) {
          const i = r * piece.cols + c;
          const p = piece.grade[i];
          if (piece.data[i] < LEVEL_UNIT / 2 || p === 0) continue;
          const col = piece.col + dcol + c;
          if (col >= 0 && row >= 0 && col < cols && row < rows && inside[row * cols + col]) continue;
          over[p] += piece.full[i];
        }
      }
      const rect = { col: piece.col + dcol, row: piece.row + drow, cols: piece.cols, rows: piece.rows };
      touchRect(rect.col, rect.row, rect.cols, rect.rows, true);
      let spilled = 0;
      let lost = 0;
      const changes: Change[] = [];
      const trail: number[] = [];
      for (let g = GRADE_MAX; g >= 1; g--) {
        if (over[g] <= EPS) continue;
        spilled += over[g];
        lost += spill(g, seeds, over[g], changes, trail);
      }
      const a = cell * cell;
      lostTotal += lost * a;
      const pour = changes.length > 0 ? schedule(changes, trail) : null;
      commit(true);
      return { area: count * a, level: Math.max(1, top), rect, spilled: spilled * a, lost: lost * a, pour };
    },
    plant(cover, g, fullness = 1) {
      finishPour();
      const half = LEVEL_UNIT / 2;
      const f = Math.min(1, Math.max(0, fullness));
      each(cover, 0, 0, (at, i) => {
        if (!inside[at] || cover.data[i] < half) return;
        grade[at] = g;
        full[at] = g > 0 ? (f >= FULL_AT ? 1 : f) : 0;
        young[at] = 0;
        claim[at] = 0;
      });
      touchRect(cover.col, cover.row, cover.cols, cover.rows, true);
      commit(true);
    },
    graze(x, z, radius, amount, worn = null) {
      const r = Math.max(cell * 0.5, radius);
      const [c0, r0] = cellAt(grid, x - r, z - r);
      const [c1, r1] = cellAt(grid, x + r, z + r);
      // The disc's edge is soft: the outer part of it is grazed less.
      const soft = 0.6 * r;
      let food = 0;
      let weight = 0;
      for (let row = Math.max(0, r0); row <= Math.min(rows - 1, r1); row++) {
        for (let col = Math.max(0, c0); col <= Math.min(cols - 1, c1); col++) {
          const dx = x0 + (col + 0.5) * cell - x;
          const dz = z0 + (row + 0.5) * cell - z;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d >= r) continue;
          const t = Math.min(1, Math.max(0, (r - d) / soft));
          const w = t * t * (3 - 2 * t);
          weight += w;
          const i = row * cols + col;
          const g = grade[i];
          if (!inside[i] || g === 0 || full[i] <= 0) continue;
          if (worn && worn(x + dx, z + dz)) continue;
          const take = Math.min(full[i], amount * w);
          if (take <= 0) continue;
          full[i] -= take;
          if (full[i] < EPS) full[i] = 0;
          claim[i] = 0;
          food += take * (rules.food[g] ?? 1);
          touchCell(i, false);
        }
      }
      commit(false);
      return weight > 0 ? food / weight : 0;
    },
    crop(x, z, radius, amount, worn = null) {
      const short = rules.shortAt;
      const ragged = Math.max(0, rules.biteRagged);
      if (!(short > 0) && ragged === 0) return this.graze(x, z, radius, amount, worn);
      const r = Math.max(cell * 0.5, radius);
      const far = r * (1 + ragged);
      const [c0, r0] = cellAt(grid, x - far, z - far);
      const [c1, r1] = cellAt(grid, x + far, z + far);
      const soft = 0.6 * r;
      const wear = short / Math.max(1, rules.shortBites);
      const weakHere = weakness();
      let food = 0;
      let weight = 0;
      for (let row = Math.max(0, r0); row <= Math.min(rows - 1, r1); row++) {
        for (let col = Math.max(0, c0); col <= Math.min(cols - 1, c1); col++) {
          const i = row * cols + col;
          const dx = x0 + (col + 0.5) * cell - x;
          const dz = z0 + (row + 0.5) * cell - z;
          const d = Math.sqrt(dx * dx + dz * dz) / Math.max(0.1, 1 + ragged * rough[i]);
          if (d >= r) continue;
          const t = Math.min(1, Math.max(0, (r - d) / soft));
          const w = t * t * (3 - 2 * t);
          weight += w;
          const g = grade[i];
          if (!inside[i] || g === 0 || full[i] <= 0) continue;
          if (worn && worn(x + dx, z + dz)) continue;
          const ask = amount * w;
          // Down to short grass; grass that is short already (or next to it) wears away bit by bit.
          const top = Math.min(ask, Math.max(0, full[i] - short));
          const nibbled = full[i] <= short + SHORT_NEAR ? Math.min(full[i] - top, wear * w * (weakHere ? Math.min(2, Math.max(0, 1 + 2 * rules.wearUneven * weakHere[i])) : 1)) : 0;
          if (top + nibbled <= 0) continue;
          full[i] -= top + nibbled;
          if (full[i] < EPS) full[i] = 0;
          claim[i] = 0;
          food += (top + (nibbled > 0 ? Math.max(0, ask - top) * rules.shortFood : 0)) * (rules.food[g] ?? 1);
          touchCell(i, false);
        }
      }
      commit(false);
      return weight > 0 ? food / weight : 0;
    },
    grow(dt, slices = 1, slice = 0) {
      if (!(dt > 0)) return;
      weakness();
      const k = Math.max(1, Math.floor(slices));
      for (let b = ((slice % k) + k) % k; b < nb; b += k) if (active[b]) growBlock(b, dt);
      applyTakeovers();
      commit(false);
    },
    pour(dt) {
      if (pourDone() || !(dt > 0)) return;
      pourClock = Math.min(pourEnd, pourClock + dt);
      while (pendingNext < pending.length && pendingAt[pendingNext] <= pourClock) apply(pending[pendingNext++]);
      if (pourDone()) pourClock = pourEnd;
      commit(false);
    },
    get pouring() {
      return !pourDone();
    },
    get lost() {
      return lostTotal;
    },
    areas() {
      return sumBy(() => cell * cell);
    },
    fullness() {
      const area = sumBy(() => 1);
      const sum = sumBy((i) => full[i]);
      return sum.map((s, g) => (g === 0 || area[g] === 0 ? 0 : s / area[g]));
    },
    amounts() {
      return sumBy((i) => full[i] * cell * cell).map((v, g) => (g === 0 ? 0 : v));
    },
    raise(g, from, to, ragged = 0) {
      finishPour();
      const stray = Math.max(0, ragged);
      const c0 = Math.max(0, Math.floor((from - stray - x0) / cell) - 1);
      const c1 = Math.min(cols - 1, Math.ceil((to + stray - x0) / cell) + 1);
      const best = Math.min(GRADE_MAX, Math.max(1, Math.round(g)));
      let count = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = c0; c <= c1; c++) {
          const i = r * cols + c;
          if (grade[i] === 0 || grade[i] >= best) continue;
          const x = x0 + (c + 0.5) * cell + stray * rough[i];
          if (x < from || x >= to) continue;
          grade[i] = best;
          claim[i] = 0;
          count += 1;
          touchCell(i, true);
        }
      }
      commit(false);
      return count;
    },
    sprout(cells, g) {
      const best = Math.min(GRADE_MAX, Math.max(1, Math.round(g)));
      let count = 0;
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k];
        if (!inside[i] || grade[i] !== 0) continue;
        grade[i] = best;
        full[i] = rules.sproutFull;
        young[i] = 1;
        claim[i] = 0;
        count += 1;
        touchCell(i, true);
      }
      commit(false);
      return count;
    },
    clear() {
      pending = [];
      pendingNext = 0;
      grade.fill(0);
      full.fill(0);
      young.fill(0);
      claim.fill(0);
      touchRect(0, 0, cols, rows, true);
      commit(true);
    },
  };
}

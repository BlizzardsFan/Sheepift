// The numbers behind the tufts of grass: where each tuft stands, which ones show at a level,
// how tall they are, and the soft copy of the layer counts the tufts read. No three.js, no DOM
// and no tune in here (tests/grass-tufts.test.ts).
//
// Every tuft that could ever be needed is placed once, on a jittered grid over the whole map,
// with a fixed random rank. A tuft shows where the grass is good enough for its rank: at level 1
// only the low ranks, at level 2 and up nearly all. Its height and colour follow the same level.
// Cutting and pasting never move a tuft; they change the field the tufts read, and the tufts
// that stand there grow, shrink, come or go.

/** Values at level 0, 1, 2, 3 and 4. Read between them in straight lines; past 4 the last one holds. */
export type Curve = readonly [number, number, number, number, number];

/** A curve read at a level that may lie between two whole ones (an edge, a blur). */
export function curveAt(curve: Curve, level: number): number {
  if (!(level > 0)) return curve[0];
  if (level >= 4) return curve[4];
  const i = Math.floor(level);
  const t = level - i;
  return curve[i] + (curve[i + 1] - curve[i]) * t;
}

/**
 * How much of a tuft of this rank shows where the grass allows `density` of the tufts
 * (0 = none, 1 = all): 0 while the density is below its rank, then it swells over `band` to
 * full size. So a tuft near the threshold is small, never one that pops in or out at full size.
 */
export function tuftShow(rank: number, density: number, band: number): number {
  const t = (density - rank) / Math.max(band, 1e-6);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/** Same as GLSL smoothstep. */
export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * What a tuft standing at a spot is: how much of it shows (0 = not there), how tall it is as a
 * share of the tallest, and the level it reads (between whole levels along an edge).
 * `sharp`: the layer count right at its root. `soft`: the same blurred over a short reach, so
 * it fades out past an edge. `cutNear`: how close a cut edge is (0 .. 1). The grass keeps its
 * height right up to a cut (a cut is clean), but thins out into the soil at an edge that grew.
 */
export interface TuftAt {
  show: number;
  level: number;
  /** A stub left by the scissors instead of a tuft, 0..1. */
  stub: number;
}

export interface TuftRules {
  /** Share of tufts shown at each level (index = level). */
  density: Curve;
  /** Width of the band over which a tuft swells from nothing to full size, in density. */
  band: number;
  /** Share of the tufts just inside a cut that are left standing as stubs. */
  stubs: number;
}

/** Same as the vertex shader (glsl.ts tuftsMain): kept in step by tests/grass-tufts.test.ts. */
export function tuftAt(rules: TuftRules, rank: number, sharp: number, soft: number, cutNear: number): TuftAt {
  // Next to a cut the grass keeps the level at its root; elsewhere it reads the soft field.
  const clean = smoothstep(0.05, 0.35, cutNear);
  const level = soft + (Math.max(sharp, soft) - soft) * clean;
  // Where the grass stood before and the scissors took it: a ring of stubs along the inside of the hole.
  const bare = 1 - smoothstep(0.35, 0.65, sharp);
  // Only in a narrow ring: the cut mark is blurred, so it reads about a half at the edge of a
  // hole and climbs to 1 a little way in. The middle of a hole is clean soil.
  const stub = bare * stubRing(cutNear) * smoothstep(0.04, 0.2, soft) * (rank < rules.stubs ? 1 : 0);
  const show = tuftShow(rank, curveAt(rules.density, level), rules.band) * (1 - bare * clean);
  return { show, level, stub };
}

/** How much a spot with this much of the cut mark around it lies on the ring of stubs inside a hole. */
export function stubRing(cutNear: number): number {
  return smoothstep(0.35, 0.5, cutNear) * (1 - smoothstep(0.75, 0.92, cutNear));
}

/** Where the tufts stand. */
export interface Scatter {
  count: number;
  /** Per tuft: x, z (metres), rank (0..1, which level it needs), one more random number. */
  roots: Float32Array;
  /** Per tuft: turn (radians), height, width and colour jitter (each 0..1). */
  looks: Float32Array;
}

/** A small seeded random generator (same as layout.ts mulberry32, kept here so this file stays standalone). */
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

/**
 * One tuft in each cell of a grid `spacing` metres across over x0..x1, z0..z1, moved about
 * inside its cell by up to `jitter` of a cell, wherever `keep(x, z)` says yes. Same seed, same
 * tufts. Rows run along x, front to back along z.
 */
export function scatter(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  spacing: number,
  jitter: number,
  seed: number,
  keep: (x: number, z: number) => boolean = () => true,
): Scatter {
  const cols = Math.max(0, Math.floor((x1 - x0) / spacing));
  const rows = Math.max(0, Math.floor((z1 - z0) / spacing));
  const rnd = rng(seed);
  const roots = new Float32Array(cols * rows * 4);
  const looks = new Float32Array(cols * rows * 4);
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Draw every number even for a tuft that is left out, so the others do not change with `keep`.
      const jx = rnd();
      const jz = rnd();
      const rank = rnd();
      const extra = rnd();
      const turn = rnd();
      const h = rnd();
      const w = rnd();
      const col = rnd();
      const x = x0 + (c + 0.5 + (jx - 0.5) * jitter) * spacing;
      const z = z0 + (r + 0.5 + (jz - 0.5) * jitter) * spacing;
      if (!keep(x, z)) continue;
      roots.set([x, z, rank, extra], 4 * n);
      looks.set([turn * Math.PI * 2, h, w, col], 4 * n);
      n += 1;
    }
  }
  return { count: n, roots: roots.subarray(0, 4 * n), looks: looks.subarray(0, 4 * n) };
}

/** The tufts of a scatter whose roots lie inside a rectangle (corner x, z and size), copied into `out`. Returns how many. */
export function scatterIn(s: Scatter, x: number, z: number, w: number, h: number, outRoots: Float32Array, outLooks: Float32Array): number {
  let n = 0;
  for (let i = 0; i < s.count; i++) {
    const rx = s.roots[4 * i];
    const rz = s.roots[4 * i + 1];
    if (rx < x || rz < z || rx >= x + w || rz >= z + h) continue;
    outRoots.set(s.roots.subarray(4 * i, 4 * i + 4), 4 * n);
    outLooks.set(s.looks.subarray(4 * i, 4 * i + 4), 4 * n);
    n += 1;
  }
  return n;
}

// ------------------------------------------------------------------------------------------
// The soft field

/** Most layers the soft field can hold (it is sent as bytes: level / FIELD_TOP). */
export const FIELD_TOP = 5;

export interface SoftField {
  cols: number;
  rows: number;
  /** Fine cells to a side of one of these. */
  factor: number;
  /** False until the first read: what is there then was always there, not fresh. */
  primed: boolean;
  /** Side of a cell, metres. */
  cell: number;
  /** World position of the outer corner of cell (0, 0). */
  x0: number;
  z0: number;
  /** Layers in each cell now, averaged over the finer cells it holds. */
  now: Float32Array;
  /** 1 where grass was taken off and nothing has been laid there since. */
  cut: Uint8Array;
  /** 1 where the last change added grass. */
  fresh: Uint8Array;
  /** Blurred: now and cut. */
  soft: Float32Array;
  softCut: Float32Array;
  /** 0..1: how far a cell is inside the paper (no tufts on its ragged edge). */
  keep: Float32Array;
  /** The field as bytes, RGBA per cell: soft / FIELD_TOP, softCut, fresh, keep. */
  bytes: Uint8Array;
}

/**
 * A soft copy of a grid of layer counts, `factor` times coarser. `inside(x, z)` gives how far a
 * spot is inside the paper (0..1).
 */
export function createSoftField(
  grid: { cols: number; rows: number; cell: number; x0: number; z0: number },
  factor: number,
  inside: (x: number, z: number) => number,
): SoftField {
  const cols = Math.ceil(grid.cols / factor);
  const rows = Math.ceil(grid.rows / factor);
  const cell = grid.cell * factor;
  const n = cols * rows;
  const keep = new Float32Array(n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) keep[r * cols + c] = inside(grid.x0 + (c + 0.5) * cell, grid.z0 + (r + 0.5) * cell);
  }
  return {
    cols,
    rows,
    factor,
    primed: false,
    cell,
    x0: grid.x0,
    z0: grid.z0,
    now: new Float32Array(n),
    cut: new Uint8Array(n),
    fresh: new Uint8Array(n),
    soft: new Float32Array(n),
    softCut: new Float32Array(n),
    keep,
    bytes: new Uint8Array(4 * n),
  };
}

/** A blur of `radius` cells (three box passes each way, near enough a gaussian of sigma ~ radius). In place; `tmp` as long as `a`. */
export function blur(a: Float32Array, cols: number, rows: number, radius: number, tmp: Float32Array): void {
  const r = Math.max(0, Math.round(radius / Math.sqrt(3)));
  if (r === 0) return;
  const w = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < rows; y++) {
      const o = y * cols;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[o + Math.min(cols - 1, Math.max(0, k))];
      for (let x = 0; x < cols; x++) {
        tmp[o + x] = sum / w;
        sum += a[o + Math.min(cols - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += tmp[Math.min(rows - 1, Math.max(0, k)) * cols + x];
      for (let y = 0; y < rows; y++) {
        a[y * cols + x] = sum / w;
        sum += tmp[Math.min(rows - 1, y + r + 1) * cols + x] - tmp[Math.max(0, y - r) * cols + x];
      }
    }
  }
}

/** A rectangle of cells of a soft field (or of the finer grid it is made from). */
export interface FieldRect {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/** How far (cells) a blur of this radius moves anything: three box passes of round(radius / sqrt 3). */
export function blurReach(radius: number): number {
  return 3 * Math.max(0, Math.round(radius / Math.sqrt(3))) + 1;
}

const grow = (r: FieldRect, by: number, cols: number, rows: number): FieldRect => {
  const col = Math.max(0, r.col - by);
  const row = Math.max(0, r.row - by);
  return { col, row, cols: Math.min(cols, r.col + r.cols + by) - col, rows: Math.min(rows, r.row + r.rows + by) - row };
};

/** Blur `src` over `radius` cells and write the result into `dst`, but only inside `out`: worked out over `out` grown by the blur's reach, so it is the same as blurring the whole grid. */
function blurInto(src: ArrayLike<number>, dst: Float32Array, cols: number, rows: number, radius: number, out: FieldRect): void {
  const win = grow(out, blurReach(radius), cols, rows);
  const n = win.cols * win.rows;
  const a = new Float32Array(n);
  const tmp = new Float32Array(n);
  for (let r = 0; r < win.rows; r++) {
    const o = (win.row + r) * cols + win.col;
    for (let c = 0; c < win.cols; c++) a[r * win.cols + c] = src[o + c];
  }
  blur(a, win.cols, win.rows, radius, tmp);
  for (let r = out.row; r < out.row + out.rows; r++) {
    const o = (r - win.row) * win.cols + out.col - win.col;
    dst.set(a.subarray(o, o + out.cols), r * cols + out.col);
  }
}

/**
 * Read the grades again over one rectangle of the soft field (`data` = grade * unit per fine
 * cell, `fineCols` x `fineRows`): what went down is marked cut, what went up is no longer cut
 * and, when `edit` (a paste, not grass that spread by itself), marked fresh. Then the blurred
 * copies and the bytes are worked out again where that can have changed them. Returns that
 * rectangle of the field, or null when nothing changed.
 */
export function updateSoftRegion(
  f: SoftField,
  data: ArrayLike<number>,
  fineCols: number,
  fineRows: number,
  unit: number,
  radius: number,
  cutRadius: number,
  rect: FieldRect,
  edit: boolean,
): FieldRect | null {
  const k = f.factor;
  const first = !f.primed;
  f.primed = true;
  let changed = first;
  let cutChanged = first;
  const r0 = Math.max(0, rect.row);
  const r1 = Math.min(f.rows, rect.row + rect.rows);
  const c0 = Math.max(0, rect.col);
  const c1 = Math.min(f.cols, rect.col + rect.cols);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      let sum = 0;
      let cnt = 0;
      for (let y = r * k; y < Math.min(fineRows, (r + 1) * k); y++) {
        for (let x = c * k; x < Math.min(fineCols, (c + 1) * k); x++) {
          sum += data[y * fineCols + x];
          cnt += 1;
        }
      }
      const v = cnt ? sum / (cnt * unit) : 0;
      const i = r * f.cols + c;
      const was = f.now[i];
      if (v < was - 0.02) {
        if (!f.cut[i]) cutChanged = true;
        f.cut[i] = 1;
        changed = true;
      } else if (v > was + 0.02) {
        if (f.cut[i]) cutChanged = true;
        f.cut[i] = 0;
        // The meadow the game starts with is not fresh: it was always there.
        if (edit && !first) f.fresh[i] = 1;
        changed = true;
      } else if (v !== was) changed = true;
      f.now[i] = v;
    }
  }
  if (!changed) return null;
  const inner = { col: c0, row: r0, cols: c1 - c0, rows: r1 - r0 };
  const out = grow(inner, Math.max(blurReach(radius), cutChanged ? blurReach(cutRadius) : 0), f.cols, f.rows);
  blurInto(f.now, f.soft, f.cols, f.rows, radius, out);
  if (cutChanged) blurInto(f.cut, f.softCut, f.cols, f.rows, cutRadius, out);
  packSoftField(f, out);
  return out;
}

/** The field's bytes over one rectangle: soft / FIELD_TOP, softCut, fresh, keep. */
export function packSoftField(f: SoftField, rect: FieldRect): void {
  const b = f.bytes;
  for (let r = rect.row; r < rect.row + rect.rows; r++) {
    for (let c = rect.col; c < rect.col + rect.cols; c++) {
      const i = r * f.cols + c;
      b[4 * i] = Math.round(255 * Math.min(1, f.soft[i] / FIELD_TOP));
      b[4 * i + 1] = Math.round(255 * Math.min(1, f.softCut[i]));
      b[4 * i + 2] = f.fresh[i] ? 255 : 0;
      b[4 * i + 3] = Math.round(255 * Math.min(1, Math.max(0, f.keep[i])));
    }
  }
}

/** Take every fresh mark off (a new paste starts its own). Returns the rectangle they were in, or null. */
export function clearFresh(f: SoftField): FieldRect | null {
  let c0 = Infinity;
  let c1 = -1;
  let r0 = Infinity;
  let r1 = -1;
  for (let i = 0; i < f.fresh.length; i++) {
    if (!f.fresh[i]) continue;
    f.fresh[i] = 0;
    f.bytes[4 * i + 2] = 0;
    const c = i % f.cols;
    const r = (i - c) / f.cols;
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
    r0 = Math.min(r0, r);
    r1 = Math.max(r1, r);
  }
  return c1 < 0 ? null : { col: c0, row: r0, cols: c1 - c0 + 1, rows: r1 - r0 + 1 };
}

/**
 * Read the whole grid again (see updateSoftRegion; every change counts as an edit, and the
 * fresh marks of the last one are taken off first). Returns whether anything changed.
 */
export function updateSoftField(
  f: SoftField,
  data: ArrayLike<number>,
  fineCols: number,
  fineRows: number,
  unit: number,
  radius: number,
  cutRadius: number,
): boolean {
  const cleared = clearFresh(f);
  const out = updateSoftRegion(f, data, fineCols, fineRows, unit, radius, cutRadius, { col: 0, row: 0, cols: f.cols, rows: f.rows }, true);
  return out !== null || cleared !== null;
}

/** Forget every cut and every fresh mark: for a new map, where the meadow was always there. */
export function resetSoftField(f: SoftField): void {
  f.now.fill(0);
  f.cut.fill(0);
  f.fresh.fill(0);
  f.primed = false;
}

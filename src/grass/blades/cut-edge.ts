// The soft edge of a cut, for the blade grass. Next to a cut the ground's edge follows where the
// grass is cell by cell (cards/glsl.ts cgEdge: a cut is clean), so the blades stand at full
// height right up to a knife line. Here the grass is blurred over a short reach instead (much
// shorter than the meadow's own edge, so a hole still shows where it was cut): the edge stays
// on the line the scissors went, but the grass thins out and gets shorter over the last few
// tens of centimetres, and a few blades and specks stray onto the soil.
// The newest cut is marked too, so it can be crisp the moment it is cut and loosen after.
// No three.js and no tune in here (tests/grass-blades-cut-edge.test.ts).
import { blur, blurReach } from '../tufts/field';
import type { FieldRect } from '../tufts/field';

export interface CutEdge {
  cols: number;
  rows: number;
  /** Fine cells to a side of one of these. */
  factor: number;
  /** Side of a cell (m), and the outer corner of cell (0, 0). */
  cell: number;
  x0: number;
  z0: number;
  /** False until the first read: what is there then was not cut. */
  primed: boolean;
  /** How much of each cell has grass (0..1). */
  now: Float32Array;
  /** 1 where the newest cut took grass off. */
  newest: Uint8Array;
  /** The cells the newest cut marked, or null. */
  newestRect: FieldRect | null;
  /**
   * One change of the grass comes in several rectangles: the caller counts batch up before each
   * change, and a cut in a new batch takes the marks of the cut before off (markBatch: the batch
   * the marks are from).
   */
  batch: number;
  markBatch: number;
  /** Blurred: now (over the reach of the soft edge), newest (a little further). */
  soft: Float32Array;
  softNewest: Float32Array;
  /** RGBA per cell: r = soft, g = softNewest, b = a = 0. */
  bytes: Uint8Array;
}

export function createCutEdge(grid: { cols: number; rows: number; cell: number; x0: number; z0: number }, factor: number): CutEdge {
  const cols = Math.ceil(grid.cols / factor);
  const rows = Math.ceil(grid.rows / factor);
  const n = cols * rows;
  return {
    cols,
    rows,
    factor,
    cell: grid.cell * factor,
    x0: grid.x0,
    z0: grid.z0,
    primed: false,
    now: new Float32Array(n),
    newest: new Uint8Array(n),
    newestRect: null,
    batch: 0,
    markBatch: -1,
    soft: new Float32Array(n),
    softNewest: new Float32Array(n),
    bytes: new Uint8Array(4 * n),
  };
}

/** The newest cut's mark is blurred this much wider than the grass, so it covers all of its soft band. */
export const NEWEST_WIDER = 1.5;

const grow = (r: FieldRect, by: number, cols: number, rows: number): FieldRect => {
  const col = Math.max(0, r.col - by);
  const row = Math.max(0, r.row - by);
  return { col, row, cols: Math.min(cols, r.col + r.cols + by) - col, rows: Math.min(rows, r.row + r.rows + by) - row };
};

const union = (a: FieldRect | null, b: FieldRect | null): FieldRect | null => {
  if (!a) return b;
  if (!b) return a;
  const col = Math.min(a.col, b.col);
  const row = Math.min(a.row, b.row);
  return { col, row, cols: Math.max(a.col + a.cols, b.col + b.cols) - col, rows: Math.max(a.row + a.rows, b.row + b.rows) - row };
};

/** Blur `src` over `radius` cells into `dst`, inside `out` only (worked out over `out` grown by the blur's reach). */
function blurInto(src: ArrayLike<number>, dst: Float32Array, cols: number, rows: number, radius: number, out: FieldRect): void {
  const win = grow(out, blurReach(radius), cols, rows);
  const a = new Float32Array(win.cols * win.rows);
  const tmp = new Float32Array(win.cols * win.rows);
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

function pack(e: CutEdge, rect: FieldRect): void {
  for (let r = rect.row; r < rect.row + rect.rows; r++) {
    for (let c = rect.col; c < rect.col + rect.cols; c++) {
      const i = r * e.cols + c;
      e.bytes[4 * i] = Math.round(255 * Math.min(1, Math.max(0, e.soft[i])));
      e.bytes[4 * i + 1] = Math.round(255 * Math.min(1, Math.max(0, e.softNewest[i])));
    }
  }
}

export interface CutEdgeChange {
  /** The rectangle of the bytes written again (to upload), or null. */
  out: FieldRect | null;
  /** True when this change was a new cut (the newest cut's clock starts again). */
  cut: boolean;
}

/**
 * Read where grass is again over a rectangle of the fine grid (`present`: 1 = grass, fineCols x
 * fineRows), blur it over `radius` cells of this grid, and when `edit` (a cut or a paste, not
 * grass spreading by itself) mark what went down as the newest cut, taking the marks of the cut
 * before off.
 */
export function updateCutEdge(
  e: CutEdge,
  present: ArrayLike<number>,
  fineCols: number,
  fineRows: number,
  radius: number,
  rect: FieldRect,
  edit: boolean,
): CutEdgeChange {
  const k = e.factor;
  const first = !e.primed;
  e.primed = true;
  const c0 = Math.max(0, Math.floor(rect.col / k));
  const r0 = Math.max(0, Math.floor(rect.row / k));
  const c1 = Math.min(e.cols, Math.ceil((rect.col + rect.cols) / k));
  const r1 = Math.min(e.rows, Math.ceil((rect.row + rect.rows) / k));
  let changed = first;
  const went: number[] = [];
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      let sum = 0;
      let cnt = 0;
      for (let y = r * k; y < Math.min(fineRows, (r + 1) * k); y++) {
        for (let x = c * k; x < Math.min(fineCols, (c + 1) * k); x++) {
          sum += present[y * fineCols + x] > 0 ? 1 : 0;
          cnt += 1;
        }
      }
      const v = cnt ? sum / cnt : 0;
      const i = r * e.cols + c;
      if (v !== e.now[i]) changed = true;
      if (edit && !first && v < e.now[i] - 0.02) went.push(i);
      e.now[i] = v;
    }
  }
  if (!changed) return { out: null, cut: false };
  const inner = { col: c0, row: r0, cols: c1 - c0, rows: r1 - r0 };
  const wide = radius * NEWEST_WIDER;
  let out: FieldRect | null = grow(inner, blurReach(radius), e.cols, e.rows);
  blurInto(e.now, e.soft, e.cols, e.rows, radius, out);
  if (went.length > 0) {
    // a new cut: the one before is no longer the newest (the rest of the same change adds to it)
    const old = e.newestRect;
    let rc: FieldRect | null = null;
    if (e.markBatch !== e.batch) {
      e.markBatch = e.batch;
      if (old) {
        for (let r = old.row; r < old.row + old.rows; r++) e.newest.fill(0, r * e.cols + old.col, r * e.cols + old.col + old.cols);
      }
    } else rc = old;
    for (const i of went) {
      e.newest[i] = 1;
      const c = i % e.cols;
      rc = union(rc, { col: c, row: (i - c) / e.cols, cols: 1, rows: 1 });
    }
    e.newestRect = rc;
    const marks = grow(union(old, rc)!, blurReach(wide), e.cols, e.rows);
    blurInto(e.newest, e.softNewest, e.cols, e.rows, wide, marks);
    out = union(out, marks);
  }
  pack(e, out!);
  return { out, cut: went.length > 0 };
}

/** Read all of it again (on a new map or a new reach); the newest cut is kept. */
export function refreshCutEdge(e: CutEdge, present: ArrayLike<number>, fineCols: number, fineRows: number, radius: number): FieldRect {
  const all = { col: 0, row: 0, cols: e.cols, rows: e.rows };
  e.now.fill(-1);
  updateCutEdge(e, present, fineCols, fineRows, radius, { col: 0, row: 0, cols: fineCols, rows: fineRows }, false);
  blurInto(e.newest, e.softNewest, e.cols, e.rows, radius * NEWEST_WIDER, all);
  pack(e, all);
  return all;
}

/**
 * How far the newest cut has loosened `since` seconds after it was cut, over `loose` seconds:
 * 0 = as cut, 1 = as soft as the rest. It holds still for a moment first (the piece comes off on
 * a clean line), then eases out.
 */
export function loosened(since: number, loose: number): number {
  if (!(loose > 0)) return 1;
  const t = Math.min(1, Math.max(0, since / loose));
  return t * t * (3 - 2 * t);
}

/** The cells of the fine grid the newest cut's soft band can reach (the blades' state is drawn again there while it loosens). */
export function newestReach(e: CutEdge, radius: number): FieldRect | null {
  if (!e.newestRect) return null;
  const r = grow(e.newestRect, blurReach(radius * NEWEST_WIDER) + 1, e.cols, e.rows);
  return { col: r.col * e.factor, row: r.row * e.factor, cols: r.cols * e.factor, rows: r.rows * e.factor };
}

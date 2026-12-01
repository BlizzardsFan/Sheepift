// Mowing: the band the pointer sweeps over the ground while the button is down, and the grass it
// takes as it goes, gathered into one piece when the hand lets go. Plain numbers only
// (tests/cut-swath.test.ts).
import { LEVEL_UNIT } from '../world/levels';
import type { Grid, Levels, Patch, Piece } from '../world/levels';

/** Empty cells kept around the piece, as levels.cut() does. */
const MARGIN = 4;
/** A cell comes off once the band covers this much of it. */
const HALF = LEVEL_UNIT / 2;

export interface Swath {
  /**
   * The band now also covers `cover`. Returns only what is new - LEVEL_UNIT in each cell the band
   * now covers at least half of for the first time in this stroke (levels.cut() takes a cell
   * whole once it is half covered) - or null if there is nothing new. Going over the same spot
   * twice takes nothing the second time.
   */
  sweep(cover: Patch): Patch | null;
  /** Forget the band (a new stroke). */
  clear(): void;
}

export function createSwath(grid: Grid): Swath {
  const swept = new Uint16Array(grid.cols * grid.rows);
  let c0 = Infinity;
  let r0 = Infinity;
  let c1 = -Infinity;
  let r1 = -Infinity;
  return {
    sweep(cover) {
      const out = new Uint16Array(cover.cols * cover.rows);
      let any = false;
      for (let r = 0; r < cover.rows; r++) {
        const row = cover.row + r;
        if (row < 0 || row >= grid.rows) continue;
        for (let c = 0; c < cover.cols; c++) {
          const col = cover.col + c;
          if (col < 0 || col >= grid.cols) continue;
          const at = row * grid.cols + col;
          const v = cover.data[r * cover.cols + c];
          if (v <= swept[at]) continue;
          if (v >= HALF && swept[at] < HALF) {
            out[r * cover.cols + c] = LEVEL_UNIT;
            any = true;
          }
          swept[at] = v;
          c0 = Math.min(c0, col);
          c1 = Math.max(c1, col);
          r0 = Math.min(r0, row);
          r1 = Math.max(r1, row);
        }
      }
      return any ? { col: cover.col, row: cover.row, cols: cover.cols, rows: cover.rows, data: out } : null;
    },
    clear() {
      if (c1 < c0) return;
      for (let r = r0; r <= r1; r++) swept.fill(0, r * grid.cols + c0, r * grid.cols + c1 + 1);
      c0 = r0 = Infinity;
      c1 = r1 = -Infinity;
    },
  };
}

export interface Harvest {
  /** Keep what this cut took off the ground. */
  add(piece: Piece): void;
  /** Square metres taken so far. */
  readonly area: number;
  /** Everything taken since the last clear(), as one piece (as levels.cut() would have cut it), or null. */
  gather(): Piece | null;
  clear(): void;
}

/** The pieces a stroke cuts one after another, put together into one. */
export function createHarvest(levels: Levels): Harvest {
  const { cols, rows, cell } = levels;
  const taken = new Uint16Array(cols * rows);
  // What lay under a cell before this stroke took it, and the grass it took (valid where taken > 0).
  const before = new Uint16Array(cols * rows);
  const grade = new Uint8Array(cols * rows);
  const full = new Float32Array(cols * rows);
  let c0 = Infinity;
  let r0 = Infinity;
  let c1 = -Infinity;
  let r1 = -Infinity;
  let sum = 0;

  const clear = (): void => {
    if (c1 >= c0) {
      for (let r = r0; r <= r1; r++) taken.fill(0, r * cols + c0, r * cols + c1 + 1);
    }
    c0 = r0 = Infinity;
    c1 = r1 = -Infinity;
    sum = 0;
  };

  return {
    add(piece) {
      for (let r = 0; r < piece.rows; r++) {
        for (let c = 0; c < piece.cols; c++) {
          const k = r * piece.cols + c;
          if (piece.data[k] < HALF || piece.grade[k] === 0) continue;
          const col = piece.col + c;
          const row = piece.row + r;
          const at = row * cols + col;
          // A cell comes off whole, once a stroke.
          if (taken[at] > 0) continue;
          before[at] = piece.before[k];
          grade[at] = piece.grade[k];
          full[at] = piece.full[k];
          taken[at] = LEVEL_UNIT;
          sum += LEVEL_UNIT;
          c0 = Math.min(c0, col);
          c1 = Math.max(c1, col);
          r0 = Math.min(r0, row);
          r1 = Math.max(r1, row);
        }
      }
    },
    get area() {
      return (sum / LEVEL_UNIT) * cell * cell;
    },
    gather() {
      if (sum <= 0) return null;
      const pc0 = Math.max(0, c0 - MARGIN);
      const pr0 = Math.max(0, r0 - MARGIN);
      const pc1 = Math.min(cols - 1, c1 + MARGIN);
      const pr1 = Math.min(rows - 1, r1 + MARGIN);
      const w = pc1 - pc0 + 1;
      const h = pr1 - pr0 + 1;
      const data = new Uint16Array(w * h);
      const was = new Uint16Array(w * h);
      const g = new Uint8Array(w * h);
      const f = new Float32Array(w * h);
      let sx = 0;
      let sz = 0;
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const at = (pr0 + r) * cols + pc0 + c;
          const v = taken[at];
          data[r * w + c] = v;
          was[r * w + c] = v > 0 ? before[at] : levels.valueAt(pc0 + c, pr0 + r) * LEVEL_UNIT;
          if (v > 0) {
            g[r * w + c] = grade[at];
            f[r * w + c] = full[at];
          }
          sx += v * (pc0 + c);
          sz += v * (pr0 + r);
        }
      }
      return {
        col: pc0,
        row: pr0,
        cols: w,
        rows: h,
        data,
        before: was,
        grade: g,
        full: f,
        area: (sum / LEVEL_UNIT) * cell * cell,
        x: levels.x0 + (sx / sum + 0.5) * cell,
        z: levels.z0 + (sz / sum + 0.5) * cell,
      };
    },
    clear,
  };
}

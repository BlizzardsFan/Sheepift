// A ring of new grass growing out of the edge of the meadow (the first level's, when better grass is
// bought: tune meadow.sized): behind the front that sweeps over it from the right the edge runs out
// over the soil, in some places ahead of others. No three.js (tests/world-meadow.test.ts).
import { mulberry32 } from './layout';
import type { Levels } from './levels';

export interface GrowOutRules {
  /** The front: where it starts (map x) and how fast it goes to the left, metres a second. */
  from: number;
  speed: number;
  /** How fast the edge runs out behind it, metres a second, and how unevenly (seconds sooner or later). */
  pace: number;
  ragged: number;
  seed: number;
}

export interface GrowOut {
  /** On by `dt` seconds: `grow` is given the cells whose time has come. True when all of it is grass. */
  step(dt: number, grow: (cells: Int32Array, grade: number) => void): boolean;
  /** Seconds from the start at which the edge gets to each cell that is soil now (in the ring or not; 0 on grass). */
  readonly when: Float32Array;
  /** How far each cell is from the grass there is now, metres. */
  readonly far: Float32Array;
  /** When the last cell of the ring comes up, seconds (0 with no ring). */
  readonly last: number;
}

/** Seconds from one lot of cells to the next. */
const LOOK = 0.08;

/** The cells of `reach` up to `upTo` (`grade` without it) that are soil now, each in its time; they come up at `grade`. */
export function growOut(levels: Pick<Levels, 'cols' | 'rows' | 'cell' | 'x0' | 'grade'>, reach: Uint8Array, grade: number, rules: GrowOutRules, upTo = grade): GrowOut {
  const { cols, rows, cell, x0 } = levels;
  const n = cols * rows;
  // How far every cell is from the grass there is, metres (steps of 1 and 1.4 cells).
  const far = new Float32Array(n);
  for (let i = 0; i < n; i++) far[i] = levels.grade[i] > 0 ? 0 : 1e6;
  const one = cell;
  const diag = cell * Math.SQRT2;
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const i = r * cols + c;
      far[i] = Math.min(far[i], far[i - 1] + one, far[i - cols] + one, far[i - cols - 1] + diag, far[i - cols + 1] + diag);
    }
  }
  for (let r = rows - 2; r >= 0; r--) {
    for (let c = cols - 2; c >= 1; c--) {
      const i = r * cols + c;
      far[i] = Math.min(far[i], far[i + 1] + one, far[i + cols] + one, far[i + cols + 1] + diag, far[i + cols - 1] + diag);
    }
  }
  const list: number[] = [];
  for (let i = 0; i < n; i++) if (reach[i] > 0 && reach[i] <= upTo && levels.grade[i] === 0) list.push(i);
  const rnd = mulberry32((rules.seed ^ 0x6a09e667 ^ grade) >>> 0);
  // (sooner or later by patches, not cell by cell)
  const LUMP = 8;
  const lumps = new Float32Array(Math.ceil(cols / LUMP) * Math.ceil(rows / LUMP));
  for (let i = 0; i < lumps.length; i++) lumps[i] = rnd();
  const lumpCols = Math.ceil(cols / LUMP);
  const when = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (levels.grade[i] > 0) continue;
    const c = i % cols;
    const r = (i - c) / cols;
    const x = x0 + (c + 0.5) * cell;
    // (read between the lumps, so they do not show as squares)
    const u = Math.min(lumpCols - 1.001, c / LUMP);
    const v = Math.min(Math.ceil(rows / LUMP) - 1.001, r / LUMP);
    const k = Math.floor(v) * lumpCols + Math.floor(u);
    const a = lumps[k] + (lumps[k + 1] - lumps[k]) * (u % 1);
    const b = lumps[k + lumpCols] + (lumps[k + lumpCols + 1] - lumps[k + lumpCols]) * (u % 1);
    when[i] = Math.max(0, (rules.from - x) / Math.max(0.1, rules.speed)) + far[i] / Math.max(0.05, rules.pace) + rules.ragged * (a + (b - a) * (v % 1));
  }
  const cells = Int32Array.from(list).sort((p, q) => when[p] - when[q]);
  let t = 0;
  let looked = 0;
  let next = 0;
  return {
    when,
    far,
    last: cells.length > 0 ? when[cells[cells.length - 1]] : 0,
    step(dt, grow) {
      t += dt;
      // (a few times a second is enough: everything that draws it has to look at it again)
      if (t - looked < LOOK) return next >= cells.length;
      looked = t;
      const from = next;
      while (next < cells.length && when[cells[next]] <= t) next++;
      if (next > from) grow(cells.subarray(from, next), grade);
      return next >= cells.length;
    },
  };
}

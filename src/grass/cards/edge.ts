// How soft the edge of a patch of card grass is, by its size. The presence of grass is blurred
// wide (grassCards.edgeBlur) so a big meadow thins out into the soil; on its own that blur also
// washes out a patch not much wider than it (a piece laid on bare soil, a narrow strip): its
// middle never gets back to full and most of it falls under the line where grass shows. Here
// each spot is measured against the most grass the blur left anywhere near it: next to a big
// meadow that is full grass and nothing changes; round a small patch it is the patch's own
// middle, so the patch is lifted back to full there; and the smaller that most, the more of a
// narrow blur takes over from the wide one, so a strip keeps its width and a crescent its bite,
// made steep through the outline and more than full inside it, so all of what the piece covers
// shows as grass and none of it more.
// No three.js and no tune in here (tests/grass-cards-edge.test.ts).
import { blurReach, FIELD_TOP } from '../tufts/field';
import type { FieldRect, SoftField } from '../tufts/field';

export interface LiftRules {
  /** How far (field cells) round a spot to look for the most grass. */
  reach: number;
  /** A patch whose most is under this is not lifted any further (a speck stays a speck). */
  floor: number;
  /** 0 = as blurred, 1 = lifted all the way. */
  strength: number;
  /** The narrow blur (field cells), and the most below which it has all of a spot, above which none (0..1). */
  narrow: number;
  narrowFrom: number;
  narrowTo: number;
  /**
   * Where the narrow blur has it: how steeply the presence climbs through its outline (0.5), and
   * how far over 1 it may go inside (the field holds up to FIELD_TOP). Over 1 inside, the noise
   * that breaks up an edge can no longer push a spot the piece covered down to bare soil; steep,
   * the tufts (which thin out a little further out than the ground's grass colour) stay on it.
   */
  sharp: number;
  top: number;
  /** The narrow presence that is put on the line: under 0.5, the corners and the ends of thin arms stay in. */
  at: number;
}

/** Scratch rows for maxRun, grown as needed. */
let pre = new Float32Array(0);
let suf = new Float32Array(0);
let line = new Float32Array(0);

/** The most of `src` within `r` cells of each cell along rows (dir 0) or columns (dir 1); van Herk / Gil-Werman, padded with 0. */
function maxRun(src: Float32Array, dst: Float32Array, cols: number, rows: number, r: number, along: 0 | 1): void {
  const len = along === 0 ? cols : rows;
  const lines = along === 0 ? rows : cols;
  const step = along === 0 ? 1 : cols;
  const w = 2 * r + 1;
  const n = len + 2 * r;
  if (pre.length < n) {
    pre = new Float32Array(n);
    suf = new Float32Array(n);
    line = new Float32Array(n);
  }
  for (let l = 0; l < lines; l++) {
    const base = along === 0 ? l * cols : l;
    line.fill(0, 0, n);
    for (let k = 0, o = base; k < len; k++, o += step) line[k + r] = src[o];
    for (let k = 0, c = 0; k < n; k++) {
      const v = line[k];
      pre[k] = c === 0 || v > pre[k - 1] ? v : pre[k - 1];
      if (++c === w) c = 0;
    }
    // suf restarts at the last cell of each block of w (blocks start at 0, w, 2w, ...)
    for (let k = n - 1; k >= 0; k--) {
      const v = line[k];
      suf[k] = k === n - 1 || (k + 1) % w === 0 || v > suf[k + 1] ? v : suf[k + 1];
    }
    for (let k = 0, o = base; k < len; k++, o += step) {
      const p = pre[Math.min(n - 1, k + 2 * r)];
      dst[o] = suf[k] > p ? suf[k] : p;
    }
  }
}

/**
 * A blur of three box passes of `r` each way (as field.ts blur), in place, without clamping at
 * the sides: the outermost cells are only roughly blurred, so keep a margin of blurReach round
 * what is read.
 */
function boxBlur(a: Float32Array, cols: number, rows: number, r: number, tmp: Float32Array): void {
  if (r <= 0) return;
  const w = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < rows; y++) {
      const o = y * cols;
      let sum = 0;
      for (let k = 0; k < w && k < cols; k++) sum += a[o + k];
      for (let x = 0; x < cols; x++) {
        if (x > r && x + r < cols) sum += a[o + x + r] - a[o + x - r - 1];
        tmp[o + x] = x >= r && x + r < cols ? sum / w : a[o + x];
      }
    }
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      for (let k = 0; k < w && k < rows; k++) sum += tmp[k * cols + x];
      for (let y = 0; y < rows; y++) {
        if (y > r && y + r < rows) sum += tmp[(y + r) * cols + x] - tmp[(y - r - 1) * cols + x];
        a[y * cols + x] = y >= r && y + r < rows ? sum / w : tmp[y * cols + x];
      }
    }
  }
}

/**
 * Write the field's presence bytes (r) again over `rect` (where the blur was worked out again),
 * lifted by the size of the patch round each spot. Returns the rectangle written (to upload).
 */
export function liftSmall(f: SoftField, rect: FieldRect, rules: LiftRules): FieldRect {
  const r = Math.max(0, Math.round(rules.reach));
  // Only where the blur changed (`rect`): the most round a spot a little further out moves by
  // as little as the blur did there, and is put right with the next change near it.
  const out = rect;
  const win = grow(out, Math.max(r, blurReach(rules.narrow)), f.cols, f.rows);
  const n = win.cols * win.rows;
  // The most round each spot, worked out on cells twice as big (a 2 x 2 most each): a quarter of the work.
  const hc = Math.ceil(win.cols / 2);
  const hr = Math.ceil(win.rows / 2);
  const a = new Float32Array(hc * hr);
  for (let y = 0; y < win.rows; y++) {
    const o = (win.row + y) * f.cols + win.col;
    const ho = (y >> 1) * hc;
    for (let x = 0; x < win.cols; x++) {
      const v = f.soft[o + x];
      if (v > a[ho + (x >> 1)]) a[ho + (x >> 1)] = v;
    }
  }
  const tmp = new Float32Array(Math.max(n, hc * hr));
  const most = new Float32Array(hc * hr);
  const hr2 = Math.ceil(r / 2);
  maxRun(a, tmp, hc, hr, hr2, 0);
  maxRun(tmp, most, hc, hr, hr2, 1);
  // the narrow blur, over `out` and a margin only
  const nw = grow(out, blurReach(rules.narrow) + 1, f.cols, f.rows);
  const thin = new Float32Array(nw.cols * nw.rows);
  for (let y = 0; y < nw.rows; y++) thin.set(f.now.subarray((nw.row + y) * f.cols + nw.col, (nw.row + y) * f.cols + nw.col + nw.cols), y * nw.cols);
  boxBlur(thin, nw.cols, nw.rows, Math.max(0, Math.round(rules.narrow / Math.sqrt(3))), tmp);
  const floor = Math.max(1e-3, rules.floor);
  const s = Math.min(1, Math.max(0, rules.strength));
  const top = Math.min(FIELD_TOP, Math.max(1, rules.top));
  for (let y = out.row; y < out.row + out.rows; y++) {
    for (let x = out.col; x < out.col + out.cols; x++) {
      const i = y * f.cols + x;
      const v = f.soft[i];
      const m = Math.min(1, most[((y - win.row) >> 1) * hc + ((x - win.col) >> 1)]);
      const lifted = Math.min(1, v / Math.max(floor, m));
      const t = Math.min(1, Math.max(0, (m - rules.narrowFrom) / Math.max(1e-3, rules.narrowTo - rules.narrowFrom)));
      const wide = t * t * (3 - 2 * t);
      const th = thin[(y - nw.row) * nw.cols + (x - nw.col)];
      const small = Math.min(top, Math.max(0, 0.5 + rules.sharp * (th - rules.at)));
      const shaped = small + (lifted - small) * wide;
      f.bytes[4 * i] = Math.round(255 * Math.min(1, Math.max(0, v + (shaped - v) * s) / FIELD_TOP));
    }
  }
  return out;
}

function grow(rc: FieldRect, by: number, cols: number, rows: number): FieldRect {
  const col = Math.max(0, rc.col - by);
  const row = Math.max(0, rc.row - by);
  return { col, row, cols: Math.min(cols, rc.col + rc.cols + by) - col, rows: Math.min(rows, rc.row + rc.rows + by) - row };
}

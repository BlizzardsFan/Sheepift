// Sowing a bag of seed: a small patch of one grade of grass, as a piece laid on the ground with
// the same rules as a cut piece (src/world/levels.ts paste): on soil and on lower grass it takes
// over and starts short; on the same grade or better it only tops the grass up. The patch is a
// wobbly blob, fuller in the middle than at its rim, so it never reads as a stamped disc.
// No three.js, no DOM and no tune in here (tests/shop-sow.test.ts).
import { cellAt, LEVEL_UNIT } from '../world/levels';
import type { Levels, PasteResult, Piece } from '../world/levels';
import { blobOutline } from '../world/meadow';
import { rasterize } from '../world/raster';

export interface SowParams {
  /** Half the patch's width, metres (its outline swings around this). */
  radius: number;
  /** How far the outline swings in and out, share of the radius. */
  wobble: number;
  /** Fullness the new grass starts at in the middle. */
  full: number;
  /** ... and this share less at the rim. */
  edge: number;
}

/** True when (x, z) is on the paper: a seed can land there. */
export function sowable(levels: Pick<Levels, 'inside' | 'cols' | 'rows' | 'cell' | 'x0' | 'z0'>, x: number, z: number): boolean {
  const [c, r] = cellAt(levels, x, z);
  if (c < 0 || r < 0 || c >= levels.cols || r >= levels.rows) return false;
  return levels.inside[r * levels.cols + c] === 1;
}

/**
 * Sow `grade` round (x, z). `rnd` shapes the outline (0..1, seeded by the caller). Returns what
 * the paste did, or null (and changes nothing) when the point is off the paper or nothing would
 * change (the same grade or better, already full, everywhere under the patch).
 */
export function sowPatch(levels: Levels, x: number, z: number, grade: number, p: SowParams, rnd: () => number): PasteResult | null {
  if (!sowable(levels, x, z) || !(grade >= 1)) return null;
  const r = Math.max(levels.cell * 2, p.radius);
  const outline = blobOutline(rnd, x, z, r, r, Math.max(0, p.wobble), 40);
  const cover = rasterize(levels, outline);
  if (!cover) return null;

  const n = cover.cols * cover.rows;
  const piece: Piece = {
    col: cover.col,
    row: cover.row,
    cols: cover.cols,
    rows: cover.rows,
    data: new Uint16Array(n),
    before: new Uint16Array(n),
    grade: new Uint8Array(n),
    full: new Float32Array(n),
    area: 0,
    x,
    z,
  };
  const { cols, cell, x0, z0, grade: ground, full: groundFull } = levels;
  const reach = r * (1 + Math.max(0, p.wobble));
  const start = Math.min(1, Math.max(0, p.full));
  let any = false;
  for (let row = 0; row < cover.rows; row++) {
    const gr = cover.row + row;
    if (gr < 0 || gr >= levels.rows) continue;
    for (let col = 0; col < cover.cols; col++) {
      const gc = cover.col + col;
      if (gc < 0 || gc >= cols) continue;
      const i = row * cover.cols + col;
      if (cover.data[i] < LEVEL_UNIT / 2) continue;
      const at = gr * cols + gc;
      if (!levels.inside[at]) continue;
      // Fuller in the middle: the share of the way out to the rim, eased.
      const d = Math.hypot(x0 + (gc + 0.5) * cell - x, z0 + (gr + 0.5) * cell - z) / reach;
      const f = start * (1 - Math.min(1, Math.max(0, p.edge)) * Math.min(1, d * d));
      // On the same grade or better: only what fits (nothing spills out past the patch).
      const add = ground[at] >= grade ? Math.min(f, 1 - groundFull[at]) : f;
      if (!(add > 1e-4)) continue;
      piece.data[i] = LEVEL_UNIT;
      piece.grade[i] = grade;
      piece.full[i] = add;
      piece.area += cell * cell;
      any = true;
    }
  }
  if (!any) return null;
  return levels.paste(piece, 0, 0);
}

export interface SowGround {
  gradeAt(x: number, z: number): number;
  fullnessAt(x: number, z: number): number;
  /** True on the paper (a seed can land there). */
  onPaper(x: number, z: number): boolean;
}

/**
 * How many points of a `step` grid within `radius` of (x, z) a bag of `grade` would change: soil
 * or a lower grade there (it takes over), or the same grade or better with more than `room` of
 * fullness still missing (it tops it up). 0 = sowing here changes nothing worth the wool: the
 * bag is not to be poured.
 */
export function sowChanges(ground: SowGround, x: number, z: number, grade: number, radius: number, step: number, room: number): number {
  const s = Math.max(1e-3, step);
  const n = Math.ceil(radius / s);
  let changes = 0;
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const px = x + i * s;
      const pz = z + j * s;
      if (Math.hypot(px - x, pz - z) > radius || !ground.onPaper(px, pz)) continue;
      const g = ground.gradeAt(px, pz);
      if (g < grade || 1 - ground.fullnessAt(px, pz) > room) changes++;
    }
  }
  return changes;
}

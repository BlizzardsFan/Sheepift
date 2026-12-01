import { DataTexture, LinearFilter, RedFormat } from 'three';
import type { Ground } from '../world/ground';
import { LEVEL_UNIT } from '../world/levels';
import type { Grid, Rect } from '../world/levels';
import { rasterize } from '../world/raster';
import type { Point } from '../world/raster';

/** The preview is drawn on a grid this many times coarser than the grass: it is only a soft wash. */
const COARSE = 2;

export interface LoopMask {
  /** Fill the inside of this closed outline (null or too few points: nothing). */
  set(outline: readonly Point[] | null): void;
}

/** What the loop being drawn would take, as a texture the ground shader washes the grass with. */
export function buildLoopMask(ground: Ground): LoopMask {
  let grid!: Grid;
  let bytes!: Uint8Array;
  let last: Rect | null = null;
  const texture = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;

  const rebuild = (): void => {
    const levels = ground.grass.levels;
    grid = {
      cols: Math.ceil(levels.cols / COARSE),
      rows: Math.ceil(levels.rows / COARSE),
      cell: levels.cell * COARSE,
      x0: levels.x0,
      z0: levels.z0,
    };
    bytes = new Uint8Array(grid.cols * grid.rows);
    last = null;
    texture.dispose();
    texture.image = { data: bytes, width: grid.cols, height: grid.rows };
    texture.needsUpdate = true;
    ground.overlay.uLoopMask.value = texture;
    ground.overlay.uLoopGrid.value.set(grid.x0, grid.z0, 1 / (grid.cols * grid.cell), 1 / (grid.rows * grid.cell));
  };
  rebuild();
  ground.grass.onReset(rebuild);

  return {
    set(outline) {
      if (last) {
        for (let r = last.row; r < last.row + last.rows; r++) bytes.fill(0, r * grid.cols + last.col, r * grid.cols + last.col + last.cols);
        texture.needsUpdate = true;
        last = null;
      }
      const cover = outline && outline.length >= 3 ? rasterize(grid, outline, 1) : null;
      if (!cover) return;
      for (let r = 0; r < cover.rows; r++) {
        for (let c = 0; c < cover.cols; c++) {
          bytes[(cover.row + r) * grid.cols + cover.col + c] = Math.min(255, Math.round((cover.data[r * cover.cols + c] * 255) / LEVEL_UNIT));
        }
      }
      last = cover;
      texture.needsUpdate = true;
    },
  };
}

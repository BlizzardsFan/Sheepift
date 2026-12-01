// A closed outline on the ground -> how much of each grid cell it covers (levels.ts Patch).
// Plain numbers only, so it runs the same in the page and in unit tests.
//
// The outline may cross itself; whatever it winds around counts as inside (non-zero rule), so a
// loop drawn as a figure of eight takes both halves. Cells on the outline get a share, and the
// result is then softened over a few cells: the ground shader draws a sheet's edge where the
// cover crosses a half, and the soft slope either side of that is what lets it fray the edge and
// measure how far a pixel is from it.
import { LEVEL_UNIT } from './levels';
import type { Grid, Patch } from './levels';

export type Point = readonly [x: number, z: number];

/** Scan lines per cell. Along x the cover of a span is exact. */
const SUB = 4;

/**
 * `soft`: how many times the cover is smoothed with a 1-2-1 kernel. 2 gives an edge that goes
 * from none to full over about four cells.
 */
export function rasterize(grid: Grid, outline: readonly Point[], soft = 2): Patch | null {
  if (outline.length < 3) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of outline) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const pad = soft + 1;
  const col = Math.max(0, Math.floor((minX - grid.x0) / grid.cell) - pad);
  const row = Math.max(0, Math.floor((minZ - grid.z0) / grid.cell) - pad);
  const colEnd = Math.min(grid.cols, Math.floor((maxX - grid.x0) / grid.cell) + 1 + pad);
  const rowEnd = Math.min(grid.rows, Math.floor((maxZ - grid.z0) / grid.cell) + 1 + pad);
  const w = colEnd - col;
  const h = rowEnd - row;
  if (w <= 0 || h <= 0) return null;

  // The outline in cell units of the patch.
  const n = outline.length;
  const px = new Float64Array(n);
  const pz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = (outline[i][0] - grid.x0) / grid.cell - col;
    pz[i] = (outline[i][1] - grid.z0) / grid.cell - row;
  }

  const acc = new Float32Array(w * h);
  const weight = 1 / SUB;
  const hits: { x: number; dir: number }[] = [];
  for (let s = 0; s < h * SUB; s++) {
    const zs = (s + 0.5) / SUB;
    hits.length = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const az = pz[i];
      const bz = pz[j];
      if (az <= zs === bz <= zs) continue;
      hits.push({ x: px[i] + ((zs - az) / (bz - az)) * (px[j] - px[i]), dir: bz > az ? 1 : -1 });
    }
    if (hits.length < 2) continue;
    hits.sort((a, b) => a.x - b.x);
    const base = Math.floor(s / SUB) * w;
    let winding = 0;
    let from = 0;
    for (const hit of hits) {
      const was = winding;
      winding += hit.dir;
      if (was === 0) from = hit.x;
      else if (winding === 0) {
        const u0 = Math.max(0, from);
        const u1 = Math.min(w, hit.x);
        if (u1 <= u0) continue;
        const i0 = Math.floor(u0);
        const i1 = Math.floor(u1);
        if (i0 === i1) acc[base + i0] += (u1 - u0) * weight;
        else {
          acc[base + i0] += (i0 + 1 - u0) * weight;
          for (let i = i0 + 1; i < i1; i++) acc[base + i] += weight;
          if (i1 < w) acc[base + i1] += (u1 - i1) * weight;
        }
      }
    }
  }

  // Soften: 1-2-1 along x, then along z, `soft` times.
  const tmp = new Float32Array(w * h);
  for (let pass = 0; pass < soft; pass++) {
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const i = r * w + c;
        tmp[i] = 0.25 * acc[r * w + Math.max(0, c - 1)] + 0.5 * acc[i] + 0.25 * acc[r * w + Math.min(w - 1, c + 1)];
      }
    }
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const i = r * w + c;
        acc[i] = 0.25 * tmp[Math.max(0, r - 1) * w + c] + 0.5 * tmp[i] + 0.25 * tmp[Math.min(h - 1, r + 1) * w + c];
      }
    }
  }

  const data = new Uint16Array(w * h);
  let any = false;
  for (let i = 0; i < data.length; i++) {
    const v = Math.round(Math.min(1, Math.max(0, acc[i])) * LEVEL_UNIT);
    data[i] = v;
    if (v > 0) any = true;
  }
  return any ? { col, row, cols: w, rows: h, data } : null;
}

/** Area inside a closed outline, square metres (shoelace; a figure of eight counts its halves against each other). */
export function outlineArea(outline: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    twice += ax * bz - bx * az;
  }
  return Math.abs(twice) / 2;
}

// The numbers behind the layered grass: how tall and how thick it grows at a level, where the
// layers sit, the softened copy of the level grid the blades read, and how tall the grass may
// be anywhere in a tile of the ground. No three.js, no DOM and no tune in here
// (tests/grass-shell.test.ts). The fragment shader (./glsl.ts) works out height and density
// with the same formulas; keep the two in step.

/** Four numbers, one for each grass level 1 .. 4. */
export type PerLevel = readonly [number, number, number, number];

export interface GrowthCurve {
  /** Height of the tallest blades at levels 1 .. 4, metres. */
  heights: PerLevel;
  /** Share of the cells that carry a blade, levels 1 .. 4. */
  densities: PerLevel;
  /** At the very edge of a patch, the height and the share of blades are this much of level 1's. */
  edgeHeight: number;
  edgeDensity: number;
  /** The softened level at which the edge begins (edgeFrom, still edgeHeight / edgeDensity) and ends (edgeTo, a full level 1). */
  edgeFrom: number;
  edgeTo: number;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One value per level, run into each other: 1 and below give level 1's, 4 and above level 4's. */
export function perLevel(values: PerLevel, level: number): number {
  const g = Math.min(4, Math.max(1, level));
  const i = Math.min(2, Math.floor(g - 1));
  return values[i] + (values[i + 1] - values[i]) * (g - 1 - i);
}

/** 1 inside a patch, falling to `share` towards its edge (the softened level running from edgeTo down to edgeFrom). */
export function edgeFactor(curve: GrowthCurve, level: number, share: number): number {
  return share + (1 - share) * smoothstep(curve.edgeFrom, curve.edgeTo, level);
}

/** Height of the tallest blades where the softened level is `level`; 0 on bare soil. */
export function grassHeight(curve: GrowthCurve, level: number): number {
  if (level <= 0) return 0;
  return perLevel(curve.heights, level) * edgeFactor(curve, level, curve.edgeHeight);
}

/** Share of the cells that carry a blade where the softened level is `level`; 0 on bare soil. */
export function grassDensity(curve: GrowthCurve, level: number): number {
  if (level <= 0) return 0;
  return perLevel(curve.densities, level) * edgeFactor(curve, level, curve.edgeDensity);
}

/**
 * Heights of the layers, metres: the first lies on the ground, the last at `top`. With
 * `power` above 1 they crowd towards the ground, where the short grass of the low levels is.
 */
export function layerHeights(count: number, top: number, power: number): Float32Array {
  const n = Math.max(1, Math.round(count));
  const out = new Float32Array(n);
  for (let i = 1; i < n; i++) out[i] = top * Math.pow(i / (n - 1), power);
  return out;
}

/**
 * The level grid blurred over `radius` cells each way (a box blur run twice along each axis,
 * so close to a gaussian): how deep inside its patch a spot of grass lies. The blades read it
 * to grow shorter and sparser towards an edge, and taller where one level runs into the next.
 */
export function softenLevels(src: Float32Array, cols: number, rows: number, radius: number): Float32Array {
  const r = Math.max(0, Math.round(radius));
  let a = Float32Array.from(src);
  if (r === 0) return a;
  let b = new Float32Array(src.length);
  const across = (from: Float32Array, to: Float32Array): void => {
    const w = 2 * r + 1;
    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += from[row + Math.min(cols - 1, Math.max(0, k))];
      for (let x = 0; x < cols; x++) {
        to[row + x] = sum / w;
        sum += from[row + Math.min(cols - 1, x + r + 1)] - from[row + Math.max(0, x - r)];
      }
    }
  };
  const down = (from: Float32Array, to: Float32Array): void => {
    const w = 2 * r + 1;
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += from[Math.min(rows - 1, Math.max(0, k)) * cols + x];
      for (let y = 0; y < rows; y++) {
        to[y * cols + x] = sum / w;
        sum += from[Math.min(rows - 1, y + r + 1) * cols + x] - from[Math.max(0, y - r) * cols + x];
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    across(a, b);
    [a, b] = [b, a];
    down(a, b);
    [a, b] = [b, a];
  }
  return a;
}

export interface TileGrid {
  /** Tiles along x and z. */
  cols: number;
  rows: number;
  /** Level-grid cells along one side of a tile. */
  step: number;
}

/** How many tiles of `step` cells it takes to cover a grid of cols x rows cells. */
export function tileGrid(cols: number, rows: number, step: number): TileGrid {
  const s = Math.max(1, Math.round(step));
  return { cols: Math.ceil(cols / s), rows: Math.ceil(rows / s), step: s };
}

/**
 * tileHeights for a block of tiles only (t0..t1 along x, s0..s1 along z, inclusive), written into
 * `out` (the whole tile grid): the same numbers tileHeights gives those tiles.
 */
export function tileHeightsIn(
  sharp: Float32Array,
  soft: Float32Array,
  cols: number,
  rows: number,
  tiles: TileGrid,
  margin: number,
  curve: GrowthCurve,
  headroom: number,
  out: Float32Array,
  t0: number,
  t1: number,
  s0: number,
  s1: number,
): void {
  const m = Math.max(0, Math.round(margin));
  for (let s = s0; s <= s1; s++) for (let t = t0; t <= t1; t++) out[s * tiles.cols + t] = -1;
  const c0 = Math.max(0, t0 * tiles.step - m);
  const c1 = Math.min(cols - 1, (t1 + 1) * tiles.step - 1 + m);
  const r0 = Math.max(0, s0 * tiles.step - m);
  const r1 = Math.min(rows - 1, (s1 + 1) * tiles.step - 1 + m);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * cols + c;
      if (sharp[i] < 0.5 && soft[i] < curve.edgeFrom) continue;
      const g = Math.max(soft[i], sharp[i], 1e-3);
      const ta = Math.max(t0, Math.floor((c - m) / tiles.step));
      const tb = Math.min(t1, Math.floor((c + m) / tiles.step));
      const sa = Math.max(s0, Math.floor((r - m) / tiles.step));
      const sb = Math.min(s1, Math.floor((r + m) / tiles.step));
      for (let ss = sa; ss <= sb; ss++) {
        for (let tt = ta; tt <= tb; tt++) {
          const k = ss * tiles.cols + tt;
          if (g > out[k]) out[k] = g;
        }
      }
    }
  }
  for (let s = s0; s <= s1; s++) {
    for (let t = t0; t <= t1; t++) {
      const k = s * tiles.cols + t;
      out[k] = out[k] < 0 ? -1 : grassHeight(curve, out[k]) * headroom;
    }
  }
}

/**
 * For each tile: the height the grass may reach anywhere in it (metres, times `headroom` for
 * the tallest clumps), or -1 where there is no grass at all (grass = on the level grid, or
 * where its softened copy is still over edgeFrom: the edge reaches past the line). A cell counts for the tiles within
 * `margin` cells of it too, so a blade leaning over a tile border, or rooted just outside it,
 * is never cut off. `sharp` and `soft` are the level grid and its softened copy. Heights are
 * taken to grow with the level (each level at least as tall as the one below).
 */
export function tileHeights(
  sharp: Float32Array,
  soft: Float32Array,
  cols: number,
  rows: number,
  tiles: TileGrid,
  margin: number,
  curve: GrowthCurve,
  headroom: number,
): Float32Array {
  const most = new Float32Array(tiles.cols * tiles.rows).fill(-1);
  const m = Math.max(0, Math.round(margin));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (sharp[i] < 0.5 && soft[i] < curve.edgeFrom) continue;
      const g = Math.max(soft[i], sharp[i], 1e-3);
      const t0 = Math.max(0, Math.floor((c - m) / tiles.step));
      const t1 = Math.min(tiles.cols - 1, Math.floor((c + m) / tiles.step));
      const s0 = Math.max(0, Math.floor((r - m) / tiles.step));
      const s1 = Math.min(tiles.rows - 1, Math.floor((r + m) / tiles.step));
      for (let s = s0; s <= s1; s++) {
        for (let t = t0; t <= t1; t++) {
          const k = s * tiles.cols + t;
          if (g > most[k]) most[k] = g;
        }
      }
    }
  }
  return most.map((g) => (g < 0 ? -1 : grassHeight(curve, g) * headroom));
}

/** The layers that are needed to draw grass up to `height` metres: those at or below it. */
export function layersBelow(heights: Float32Array, height: number): number {
  if (height < 0) return 0;
  let n = 0;
  while (n < heights.length && heights[n] <= height) n++;
  return n;
}

/**
 * Smooth noise that tiles: `size` x `size` texels, `period` lattice cells across (so it repeats
 * after `period` cells), two octaves (the second twice as fine, at `fine` of the weight), 0..1.
 * The same seed gives the same numbers.
 */
export function tilingNoise(size: number, period: number, fine: number, seed: number): Float32Array {
  const lattice = (p: number, s: number): Float32Array => {
    const out = new Float32Array(p * p);
    let x = (seed * 2654435761 + s * 40503) >>> 0;
    for (let i = 0; i < out.length; i++) {
      x = (x + 0x6d2b79f5) >>> 0;
      let t = Math.imul(x ^ (x >>> 15), 1 | x);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      out[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return out;
  };
  const octave = (p: number, values: Float32Array, u: number, v: number): number => {
    const x = u * p;
    const y = v * p;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let tx = x - x0;
    let ty = y - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number): number => values[(((j % p) + p) % p) * p + (((i % p) + p) % p)];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
  const coarse = lattice(period, 1);
  const finer = lattice(2 * period, 2);
  const out = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size;
      const v = (j + 0.5) / size;
      out[j * size + i] = (1 - fine) * octave(period, coarse, u, v) + fine * octave(2 * period, finer, u, v);
    }
  }
  return out;
}

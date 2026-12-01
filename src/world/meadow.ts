// Where the grass lies when a game starts: one loose patch of grade 1 in the middle of the soil,
// drawn by hand as it were, and a smaller one beside it; inside the big one a little patch of
// grade 2 (a seed to move about) and a spot or two grazed short. Plain numbers, same seed same
// meadow (tests/world-meadow.test.ts).
import type { Tune } from '../config/tune';
import { mulberry32, roundRectSdf } from './layout';
import type { MapShape } from './layout';
import type { Levels } from './levels';
import { rasterize } from './raster';
import type { Point } from './raster';

export interface MeadowParams {
  seed: number;
  /** Share of the map's width and depth the main patch reaches across, 0..1. */
  spread: number;
  /** How far its outline swings in and out, as a share of its radius. */
  wobble: number;
  /** The grade-2 patch: where in the big patch (share of its radius, x and z, from its middle) and how big (radius, m; 0 = none). */
  seedX?: number;
  seedZ?: number;
  seedRadius?: number;
  /** The spots grazed short: their radius (m; 0 = none) and how full the grass is there. */
  shortRadius?: number;
  shortFull?: number;
  /** A bigger opening meadow (tune green.on): the big patch drawn this way instead; the spots stay where they are. */
  green?: GreenMeadow;
}

/** The bigger opening meadow: green is most of the paper, with a ring of soil round it. */
export interface GreenMeadow {
  /** Share of the map's width and depth the big patch reaches across. */
  spread: number;
  /** Its outline is a rounded box: 2 = an ellipse, higher = squarer. */
  square: number;
  /** How far its outline swings in and out, as a share of its radius. */
  wobble: number;
  /** Keep the small patch beside it. */
  side: boolean;
}

/** The bigger meadow when tune green.on is set, else undefined (the meadow as it always was). */
export function greenMeadow(tune: Tune): GreenMeadow | undefined {
  if (!tune.get('green.on')) return undefined;
  return {
    spread: tune.get('meadow.greenSpread'),
    square: tune.get('meadow.greenSquare'),
    wobble: tune.get('meadow.greenWobble'),
    side: tune.get('meadow.greenSide'),
  };
}

/** Like blobOutline, round a rounded box (|x|^n + |z|^n = 1) instead of an ellipse. */
export function boxOutline(
  rnd: () => number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  square: number,
  wobble: number,
  points = 160,
): Point[] {
  const waves = [2, 3, 5, 8].map((k, i) => ({ k, amp: wobble / (1 + i), phase: rnd() * Math.PI * 2 }));
  const out: Point[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let r = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
    let w = 1;
    for (const wave of waves) w += wave.amp * Math.sin(wave.k * a + wave.phase);
    r *= w;
    out.push([cx + rx * r * c, cz + rz * r * s]);
  }
  return out;
}

/** A spot inside the big patch: the share of its radii from its middle, x and z. */
export interface MeadowSpot {
  x: number;
  z: number;
  r: number;
}

/** A closed outline around (cx, cz): an ellipse whose radius swings with a few waves of random phase. */
export function blobOutline(
  rnd: () => number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  wobble: number,
  points = 120,
): Point[] {
  const waves = [2, 3, 5, 8].map((k, i) => ({ k, amp: wobble / (1 + i), phase: rnd() * Math.PI * 2 }));
  const out: Point[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    let r = 1;
    for (const w of waves) r += w.amp * Math.sin(w.k * a + w.phase);
    out.push([cx + rx * r * Math.cos(a), cz + rz * r * Math.sin(a)]);
  }
  return out;
}

/** The middle and radii of the big patch. */
function mainPatch(shape: MapShape, p: MeadowParams): { rnd: () => number; cx: number; cz: number; rx: number; rz: number } {
  const rnd = mulberry32((Math.round(p.seed) ^ 0x2f6e2b1) >>> 0);
  const rx = 0.5 * shape.width * p.spread;
  const rz = 0.5 * shape.depth * p.spread;
  const cx = (rnd() - 0.5) * 0.12 * shape.width;
  const cz = (rnd() - 0.5) * 0.1 * shape.depth;
  return { rnd, cx, cz, rx, rz };
}

/** Where the grade-2 patch and the short spots lie, world metres (circles; their outlines wobble). */
export function meadowSpots(shape: MapShape, p: MeadowParams): { seed: MeadowSpot | null; short: MeadowSpot[] } {
  const { cx, cz, rx, rz } = mainPatch(shape, p);
  const at = (fx: number, fz: number, r: number): MeadowSpot => ({ x: cx + fx * rx, z: cz + fz * rz, r });
  const seedR = p.seedRadius ?? 0;
  const shortR = p.shortRadius ?? 0;
  return {
    seed: seedR > 0 ? at(p.seedX ?? -0.35, p.seedZ ?? 0.3, seedR) : null,
    short: shortR > 0 ? [at(0.42, -0.22, shortR), at(-0.02, -0.5, 0.8 * shortR)] : [],
  };
}

/** The outlines of the opening meadow, biggest first. */
export function meadowOutlines(shape: MapShape, p: MeadowParams): Point[][] {
  const { rnd, cx, cz, rx, rz } = mainPatch(shape, p);
  if (p.green) {
    const g = p.green;
    // near the middle of the map (a quarter of the big patch's own offset), so the ring of soil is there on every side
    const big = boxOutline(rnd, 0.25 * cx, 0.25 * cz, 0.5 * shape.width * g.spread, 0.5 * shape.depth * g.spread, g.square, g.wobble);
    if (!g.side) return [big];
    const sideG = rnd() < 0.5 ? -1 : 1;
    const sx = sideG * (0.5 * shape.width - 0.2 * rx - 1.5);
    const sz = (rnd() - 0.5) * 0.6 * shape.depth;
    return [big, blobOutline(rnd, sx, sz, 0.22 * rx, 0.26 * rz, p.wobble * 1.2, 60)];
  }
  const main = blobOutline(rnd, cx, cz, rx, rz, p.wobble);
  // A small patch off to one side, clear of the main one more often than not.
  const side = rnd() < 0.5 ? -1 : 1;
  const sx = side * (0.5 * shape.width - 0.2 * rx - 1.5);
  const sz = (rnd() - 0.5) * 0.6 * shape.depth;
  const small = blobOutline(rnd, sx, sz, 0.22 * rx, 0.26 * rz, p.wobble * 1.2, 60);
  return [main, small];
}

/**
 * Bare soil, then grade 1 inside each outline (or, with `reach`, on the cells meadowReach gives to
 * grade 1), the grade-2 patch and the short spots.
 */
export function seedMeadow(levels: Levels, shape: MapShape, p: MeadowParams, reach?: Uint8Array): void {
  levels.clear();
  if (reach) {
    const data = new Uint16Array(reach.length);
    for (let i = 0; i < reach.length; i++) if (reach[i] === 1) data[i] = 256;
    levels.plant({ col: 0, row: 0, cols: levels.cols, rows: levels.rows, data }, 1, 1);
  } else {
    for (const outline of meadowOutlines(shape, p)) {
      const cover = rasterize(levels, outline);
      if (cover) levels.plant(cover, 1, 1);
    }
  }
  const spots = meadowSpots(shape, p);
  const rnd = mulberry32((Math.round(p.seed) ^ 0x51ed27) >>> 0);
  const blob = (s: MeadowSpot, grade: number, fullness: number): void => {
    const cover = rasterize(levels, blobOutline(rnd, s.x, s.z, s.r, s.r, 0.14, 48));
    if (!cover) return;
    // Only where the big patch is: a short spot is grazed grass, not new grass on the soil.
    const only = { ...cover, data: cover.data.slice() };
    for (let r = 0; r < cover.rows; r++) {
      for (let c = 0; c < cover.cols; c++) {
        if (levels.valueAt(cover.col + c, cover.row + r) === 0) only.data[r * cover.cols + c] = 0;
      }
    }
    levels.plant(only, grade, fullness);
  };
  for (const s of spots.short) blob(s, 1, p.shortFull ?? 0.3);
  if (spots.seed) blob(spots.seed, 2, 1);
}

// ----- the first level's meadow: so much of the map, and more of it with every grade

/** How much of the map is grass at grades 1, 2 and 3, and what its edge is like. */
export interface SizedMeadow {
  seed: number;
  /** Shares of the map's ground, 0..1. */
  shares: readonly number[];
  /** A ring this wide inside the map's outline is soil whatever the share, metres. */
  rim: number;
  /** How far its outline strays in and out, metres: in bays some eight metres across, and in small ones. */
  bays: number;
  nooks: number;
  /** Tufts on their own out on the soil: so many per metre of the outline, up to so far out, up to this radius (metres). */
  tufts: number;
  tuftFar: number;
  tuftSize: number;
}

/** Cells of a grid on the map (inside its outline). */
export interface SizedGrid {
  cols: number;
  rows: number;
  cell: number;
  x0: number;
  z0: number;
}

/** Where the grass of each grade reaches: for every cell of the grid the grade from which there is grass (0: never any). */
export function meadowReach(grid: SizedGrid, shape: MapShape, p: SizedMeadow): Uint8Array {
  const { cols, rows, cell } = grid;
  const n = cols * rows;
  const out = new Uint8Array(n);
  const hw = shape.width / 2;
  const hd = shape.depth / 2;
  const seed = Math.round(p.seed) | 0;
  const hash = (i: number, j: number, k: number): number => {
    let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul((seed + k * 7919) | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, z: number, k: number): number => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = (x - i) ** 2 * (3 - 2 * (x - i));
    const v = (z - j) ** 2 * (3 - 2 * (z - j));
    const a = hash(i, j, k) + (hash(i + 1, j, k) - hash(i, j, k)) * u;
    const b = hash(i, j + 1, k) + (hash(i + 1, j + 1, k) - hash(i, j + 1, k)) * u;
    return 2 * (a + (b - a) * v) - 1;
  };
  // Far out of the middle: an ellipse in the middle of the map, more and more the map's own shape
  // towards its outline; strayed by moving the spot that is asked for about.
  const far = (x: number, z: number): number => {
    const u = Math.abs(x) / hw;
    const v = Math.abs(z) / hd;
    return u * u + v * v + 6 * (u ** 18 + v ** 18);
  };
  const f = new Float32Array(n).fill(Infinity);
  let land = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = grid.x0 + (c + 0.5) * cell;
      const z = grid.z0 + (r + 0.5) * cell;
      const edge = roundRectSdf(x, z, shape);
      if (edge >= 0) continue;
      land++;
      if (edge > -p.rim * (1 + 0.5 * noise(x / 1.9, z / 1.9, 6))) continue;
      const wx = p.bays * noise(x / 4.3, z / 4.3, 1) + p.nooks * noise(x / 1.5, z / 1.5, 2);
      const wz = p.bays * noise(x / 4.3, z / 4.3, 3) + p.nooks * noise(x / 1.5, z / 1.5, 4);
      f[r * cols + c] = far(x + wx, z + wz);
    }
  }
  // The most of f that is grass at each grade: from how many cells there are of each value.
  const TOP = 12;
  const BINS = 6000;
  const count = new Uint32Array(BINS + 1);
  for (let i = 0; i < n; i++) if (f[i] < TOP) count[Math.floor((f[i] / TOP) * BINS)]++;
  const limit = (cells: number): number => {
    let sum = 0;
    for (let b = 0; b <= BINS; b++) {
      sum += count[b];
      if (sum >= cells) return ((b + 1) / BINS) * TOP;
    }
    return TOP;
  };
  const perimeter = 2 * Math.PI * Math.sqrt((hw * hw + hd * hd) / 2);
  p.shares.forEach((share, k) => {
    const level = k + 1;
    const want = share * land;
    const had = new Uint8Array(out);
    let over = 0;
    // (what the tufts cover comes off what the rest of it covers)
    for (let pass = 0; pass < 3; pass++) {
      out.set(had);
      const t = limit(want - over);
      for (let i = 0; i < n; i++) if (out[i] === 0 && f[i] <= t) out[i] = level;
      const rnd = mulberry32((seed ^ (0x3c6ef372 + level * 977)) >>> 0);
      const tufts = Math.round(p.tufts * perimeter * Math.sqrt(share));
      for (let m = 0, tries = 0; m < tufts && tries < tufts * 60; tries++) {
        const x = (2 * rnd() - 1) * hw;
        const z = (2 * rnd() - 1) * hd;
        // (more of them, and bigger, near the grass)
        const near = rnd();
        const size = p.tuftSize * (0.45 + 0.55 * rnd()) * (1 - 0.4 * near);
        const squash = 0.7 + 0.6 * rnd();
        const turn = rnd() * Math.PI;
        if (roundRectSdf(x, z, shape) > -p.rim - 0.2) continue;
        const c = Math.floor((x - grid.x0) / cell);
        const r = Math.floor((z - grid.z0) / cell);
        if (f[r * cols + c] <= t) continue;
        const away = near * near * p.tuftFar;
        // (so much nearer the middle it would be on the grass)
        const s = 1 - (away + size) / (Math.hypot(x, z) || 1);
        const ic = Math.floor((x * s - grid.x0) / cell);
        const ir = Math.floor((z * s - grid.z0) / cell);
        if (f[ir * cols + ic] > t) continue;
        m++;
        const reach = Math.ceil((size * 1.4) / cell);
        for (let dr = -reach; dr <= reach; dr++) {
          for (let dc = -reach; dc <= reach; dc++) {
            const cc = c + dc;
            const rr = r + dr;
            if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
            const i = rr * cols + cc;
            if (out[i] !== 0 || !(f[i] < Infinity)) continue;
            const a = dc * Math.cos(turn) + dr * Math.sin(turn);
            const b = -dc * Math.sin(turn) + dr * Math.cos(turn);
            const ragged = 1 + 0.7 * noise((cc * cell) / 0.24, (rr * cell) / 0.24, 5);
            if (Math.hypot(a * squash, b / squash) * cell < size * ragged) out[i] = level;
          }
        }
      }
      let sum = 0;
      for (let i = 0; i < n; i++) if (out[i] > 0) sum++;
      over += sum - want;
    }
  });
  return out;
}

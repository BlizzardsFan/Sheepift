// The troughs as drawn (no rules here; ./trough.ts has them): each a low, fat block of cells, a
// thick frame with round corners over a base on four short feet. A trough's two rows lie back to
// back along its middle (./plans.ts), so the block has two rows of cells: one cell before each
// place, that place's own meal in it as a heap of grain.
//   - The block is the model public/props/level2/trough.glb, in flat colours seen through the
//     models' three tones (tune level2Models.light, mid, dark): its frame in the colour of the
//     cloning machines' bodies (level2Models.cloneBody), the insides of its cells a shade darker, its
//     base and feet in the fence's (level2Models.fence). The model has three cells a side: a trough with
//     another number of places, a file that cannot be read, or ?variant=trough=code, and the
//     block is made in code instead, in the same colours.
//   - The grain is made in code (level2.feedColor). A heap goes down and in as its sheep eats it,
//     with a dip at every bite; the last of it puffs up and is gone, a few grains thrown out of
//     the cell, and the cell stands empty till the place is full again (level2.troughRefill).
//   - Full again, the heap is back at once with a pop: up from little past its size, a short
//     hold there, then down past it and back (our bounce: ../stations/curves.ts), in a puff of
//     dust (parts.puff).
//   - A new trough comes with a small bounce.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ExtrudeGeometry, Group, Mesh, Path, Shape, SphereGeometry } from 'three';
import type { Object3D } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { loadModelFile } from '../props/factory-models';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { bounce, track } from '../stations/curves';
import type { Key } from '../stations/curves';
import { parseVariants } from '../world/variant';
import { slice, unitBox } from './props-models';
import type { TroughRow } from './trough';

/** A cell of a trough: the row and the place it is before, and where it is in its block: along the block's length from its middle, and on which side of its middle line (m; -1 or 1). */
export interface TroughCell {
  row: number;
  place: number;
  along: number;
  side: 1 | -1;
}

/** A trough as one block: its middle, the way its length runs (a unit vector), its length, and its cells. */
export interface TroughBlock {
  x: number;
  z: number;
  ax: number;
  az: number;
  long: number;
  cells: TroughCell[];
}

/** The rows as blocks: rows along the same middle line are the two sides of one block. */
export function troughBlocks(rows: readonly TroughRow[]): TroughBlock[] {
  const out: TroughBlock[] = [];
  rows.forEach((r, row) => {
    let b = out.find((o) => Math.abs(o.x - r.x) < 1e-6 && Math.abs(o.z - r.z) < 1e-6 && Math.abs(o.ax * r.az - o.az * r.ax) < 1e-6);
    if (!b) out.push((b = { x: r.x, z: r.z, ax: r.ax, az: r.az, long: 2 * r.half, cells: [] }));
    // (the block's own left as one looks along it: -az, ax)
    const side = -r.ox * b.az + r.oz * b.ax >= 0 ? 1 : -1;
    const at = b;
    r.places.forEach((p, place) => at.cells.push({ row, place, along: (p.x - at.x) * at.ax + (p.z - at.z) * at.az, side }));
  });
  return out;
}

export interface TroughLook {
  /** The frame's outer bar and the bars between the cells are so thick (m); its corners and the cells' are round by so much. */
  rim: number;
  bar: number;
  corner: number;
  cellCorner: number;
  /** Its edges are rounded off by this (m). */
  bevel: number;
  /** Of the trough's height: the feet reach up to `foot`, the base from `baseFrom` to `frameFrom`, the frame from there to the top; a cell is `deep` deep. */
  foot: number;
  baseFrom: number;
  frameFrom: number;
  deep: number;
  /** A foot is so many metres across; the base and the feet stand this far in from the frame's outer side. */
  footWide: number;
  inset: number;
  /** A full heap of grain fills this share of its cell across, and stands this far over the trough's top (m). */
  heapWide: number;
  heapOver: number;
  /** Eaten down to its last, a heap is still this share of its size across. */
  heapLeast: number;
}

export const TROUGH_LOOK: TroughLook = {
  rim: 0.32,
  bar: 0.36,
  corner: 0.5,
  cellCorner: 0.3,
  bevel: 0.07,
  foot: 0.34,
  baseFrom: 0.3,
  frameFrom: 0.55,
  deep: 0.36,
  footWide: 0.85,
  inset: 0.05,
  heapWide: 0.9,
  heapOver: 0.2,
  heapLeast: 0.45,
};

/** How fast a heap follows what is left of its meal (per second). */
const FOLLOW = 6;
/** A meal come back this much at once (of 1) is a cell filled again: the heap pops in. */
const FILLED = 0.5;
/**
 * A heap filled again, its height and its width against its own over POP_TIME s: up from little
 * past its size (taller than wide: it springs out of the cell), a short hold there, then down
 * past it, pressed wide, and back.
 */
const POP_TIME = 0.44;
const POP_RISE = 0.1;
const POP_TALL: readonly Key[] = [
  [0, 0.2],
  [POP_RISE, 1.4, 'out'],
  [0.16, 1.4, 'line'],
  [0.28, 0.88, 'both'],
  [POP_TIME, 1, 'back'],
];
const POP_WIDE: readonly Key[] = [
  [0, 0.3],
  [POP_RISE, 1.12, 'out'],
  [0.16, 1.12, 'line'],
  [0.28, 1.14, 'both'],
  [POP_TIME, 1, 'back'],
];
/** The puff of dust over a cell filled again is this much of the cell across: small, the heap's pop is seen through it. */
const PUFF = 0.9;
/** A bite: the heap is pressed down by this share of its height for DIP s, and as much wider as keeps it there. */
const DIP = 0.18;
const DIP_BY = 0.2;
/**
 * With less than LAST of its meal left a heap is at its last bite: what there is of it puffs up
 * a little and is gone within GONE_TIME s, and GRAINS single grains fly out of the cell: up and
 * outwards, down again within GRAIN_TIME s, gone as they land.
 */
const LAST = 0.03;
const GONE_TIME = 0.22;
const GONE: readonly Key[] = [
  [0, 1],
  [0.06, 1.2, 'out'],
  [GONE_TIME, 0, 'in'],
];
const GRAINS = 6;
const GRAIN_TIME = 0.5;
const GRAIN_FALL = 14;

/** A rectangle with round corners round (cx, cy), 2 hx by 2 hy, on a path. */
function roundRect<T extends Path>(path: T, hx: number, hy: number, r: number, cx = 0, cy = 0): T {
  const q = Math.max(0.001, Math.min(r, hx, hy));
  path.moveTo(cx - hx + q, cy - hy);
  path.lineTo(cx + hx - q, cy - hy);
  path.absarc(cx + hx - q, cy - hy + q, q, -Math.PI / 2, 0, false);
  path.lineTo(cx + hx, cy + hy - q);
  path.absarc(cx + hx - q, cy + hy - q, q, 0, Math.PI / 2, false);
  path.lineTo(cx - hx + q, cy + hy);
  path.absarc(cx - hx + q, cy + hy - q, q, Math.PI / 2, Math.PI, false);
  path.lineTo(cx - hx, cy - hy + q);
  path.absarc(cx - hx + q, cy - hy + q, q, Math.PI, 1.5 * Math.PI, false);
  return path;
}

/** An outline (its x along the block, its y across) as a slab lying from y0 up to y1, its edges rounded off by `bevel`. */
function slab(outline: Shape, y0: number, y1: number, bevel: number): BufferGeometry {
  const b = Math.max(0, Math.min(bevel, (y1 - y0) / 2 - 0.005));
  const g = new ExtrudeGeometry(outline, { depth: y1 - y0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + b, 0);
  g.deleteAttribute('uv');
  return g;
}

/** The same numbers every time, 0 .. 1 (the heaps are the same at every start). */
function numbers(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A heap of grain, 2 by 2 across on y 0 and 1 high: a low mound, squarer than round as its cell
 * is, a little lumpy, with single grains lying on it.
 */
export function heapShape(seed: number): BufferGeometry {
  const next = numbers(seed);
  /** A spot on the mound: `a` round it, `t` from its top (0) down to its foot (1). */
  const spot = (a: number, t: number): [number, number, number] => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    // (towards a square with round corners: further out on the diagonals)
    const square = 1 / (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** 0.25;
    const r = Math.sin((t * Math.PI) / 2) * (1 + 0.55 * (square - 1));
    return [r * c, Math.cos((t * Math.PI) / 2) ** 0.8, r * s];
  };
  // (its corners along the seam and at the top made one, so it is shaded as one smooth lump)
  const ball = new SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const mound = mergeVertices(ball, 1e-4);
  ball.dispose();
  const pos = mound.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = (Math.acos(Math.max(-1, Math.min(1, pos.getY(i)))) * 2) / Math.PI;
    const [px, py, pz] = spot(Math.atan2(z, x), t);
    // (lumps: the same for the corners that are one spot, the seam and the top)
    const lump = 1 + 0.09 * Math.sin(7.3 * px + seed) * Math.cos(6.1 * pz - seed);
    pos.setXYZ(i, px * lump, py * (0.92 + 0.08 * lump), pz * lump);
  }
  mound.computeVertexNormals();
  const bits: BufferGeometry[] = [mound.toNonIndexed()];
  mound.dispose();
  const grain = new SphereGeometry(1, 5, 3);
  for (let k = 0; k < 44; k++) {
    const [x, y, z] = spot(next() * Math.PI * 2, 0.12 + 0.8 * Math.sqrt(next()));
    const g = grain.clone();
    g.scale(0.15 + 0.06 * next(), 0.06, 0.065);
    g.rotateZ((next() - 0.5) * 0.9);
    g.rotateY(next() * Math.PI * 2);
    g.translate(x, y + 0.01, z);
    bits.push(g.toNonIndexed());
    g.dispose();
  }
  grain.dispose();
  for (const b of bits) if (b.hasAttribute('uv')) b.deleteAttribute('uv');
  const out = mergeGeometries(bits);
  for (const b of bits) b.dispose();
  return out;
}

/** Where a block's cells are, as it is drawn: each one's middle (along the block and across, m), half a heap's room in it along and across, and its floor's height. */
export interface CellPlan {
  spot(c: { along: number; side: number }): { x: number; z: number };
  hx: number;
  hz: number;
  floor: number;
}

/** A block made in code: its shapes (the feet: one shape at each of `feet`) and its cells. */
export interface BlockShapes {
  frame: BufferGeometry;
  pit: BufferGeometry;
  base: BufferGeometry;
  foot: BufferGeometry;
  feet: [number, number][];
  cells: CellPlan;
}

/**
 * A block's shapes, for a trough `long` by `wide` and `high` (m) with these cells: one before each
 * place, its middle where the place's is along the block. Its length along x, its middle on 0.
 */
export function blockShapes(long: number, wide: number, high: number, cells: readonly { along: number; side: number }[], look: TroughLook = TROUGH_LOOK): BlockShapes {
  const hx = long / 2;
  const hz = wide / 2;
  const alongs = [...new Set(cells.map((c) => Math.round(c.along * 1000) / 1000))].sort((a, b) => a - b);
  // (as far apart as the places are; one alone: all the block's length)
  const pitch = alongs.length > 1 ? (alongs[alongs.length - 1] - alongs[0]) / (alongs.length - 1) : long - 2 * look.rim + look.bar;
  const cellX = Math.max(0.05, (pitch - look.bar) / 2);
  const cellZ = Math.max(0.05, (wide - 2 * look.rim - look.bar) / 4);
  const spot = (c: { along: number; side: number }): { x: number; z: number } => ({ x: c.along, z: Math.sign(c.side) * (look.bar / 2 + cellZ) });
  const frameAt = high * look.frameFrom;
  const outline = roundRect(new Shape(), hx, hz, look.corner);
  for (const c of cells) {
    const at = spot(c);
    // (the shape's y is the block's -z once it lies flat)
    outline.holes.push(roundRect(new Path(), cellX, cellZ, look.cellCorner, at.x, -at.z));
  }
  const frame = slab(outline, frameAt, high, look.bevel);
  const floor = high * (1 - look.deep);
  const pit = new BoxGeometry(long - look.rim, Math.max(0.01, floor - frameAt + 0.02), wide - look.rim).translate(0, (floor + frameAt - 0.02) / 2, 0);
  pit.deleteAttribute('uv');
  const base = slab(roundRect(new Shape(), hx - look.inset, hz - look.inset, look.corner - look.inset), high * look.baseFrom, frameAt + 0.01, look.bevel * 0.6);
  const f = Math.min(look.footWide, long / 3, wide / 3) / 2;
  const foot = slab(roundRect(new Shape(), f, f, Math.min(look.corner - look.inset, f)), 0, high * look.foot, look.bevel * 0.6);
  const fx = hx - look.inset - f;
  const fz = hz - look.inset - f;
  return {
    frame,
    pit,
    base,
    foot,
    feet: [
      [-fx, -fz],
      [fx, -fz],
      [-fx, fz],
      [fx, fz],
    ],
    cells: { spot, hx: cellX * look.heapWide, hz: cellZ * look.heapWide, floor },
  };
}

/**
 * The trough's model as it is made (shares of its length, its width and its height): its frame
 * begins `seam` up, the base and the feet below; its three cells a side have their middles
 * `along` of its length apart and `across` of its width from its middle line, their floors
 * `floor` up; a heap has `heapLong` by `heapWide` of room in one (half of it, of the block's
 * length and width).
 */
export const TROUGH_MODEL = { cells: 3, seam: 0.68, along: 0.3, across: 0.215, floor: 0.6, heapLong: 0.118, heapWide: 0.16 } as const;

/**
 * The model for the block (its length along z as made) with its length along x, 1 x 1 x 1 on the
 * middle of its foot, in three parts: the base and the feet (all below the seam), the frame, and
 * the insides of the cells (their walls and floors: drawn a shade darker). Cut at the seam, so
 * base and frame meet in a straight line. Not indexed.
 */
export function troughModelShapes(model: BufferGeometry, m: typeof TROUGH_MODEL = TROUGH_MODEL): { base: BufferGeometry; frame: BufferGeometry; pit: BufferGeometry } {
  const unit = unitBox(model).rotateY(Math.PI / 2);
  const cut = [slice(unit, 1, -1, m.seam), slice(unit, 1, m.seam, 2)];
  unit.dispose();
  const lists: Record<'base' | 'frame' | 'pit', number[][]> = { base: [[], []], frame: [[], []], pit: [[], []] };
  cut.forEach((g, upper) => {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    for (let k = 0; k + 2 < pos.count; k += 3) {
      const mid = [0, 1, 2].map((c) => (pos.getComponent(k, c) + pos.getComponent(k + 1, c) + pos.getComponent(k + 2, c)) / 3);
      // (a cell's walls and floor: under the top, well inside the block's sides, down to below the seam)
      const inCell = mid[1] > m.floor - 0.08 && mid[1] < 0.95 && Math.abs(mid[0]) < 0.5 - 0.06 && Math.abs(mid[2]) < 0.5 - 0.09;
      const to = lists[inCell ? 'pit' : upper === 1 ? 'frame' : 'base'];
      for (let i = k; i < k + 3; i++) {
        to[0].push(pos.getX(i), pos.getY(i), pos.getZ(i));
        to[1].push(nor.getX(i), nor.getY(i), nor.getZ(i));
      }
    }
    g.dispose();
  });
  const made = (of: 'base' | 'frame' | 'pit'): BufferGeometry => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(lists[of][0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(lists[of][1]), 3));
    return g;
  };
  return { base: made('base'), frame: made('frame'), pit: made('pit') };
}

/** The model's cells in a block `long` by `wide` and `high`, for these cells: null when the model does not have as many. */
export function modelCells(long: number, wide: number, high: number, cells: readonly { along: number; side: number }[], m: typeof TROUGH_MODEL = TROUGH_MODEL): CellPlan | null {
  const alongs = [...new Set(cells.map((c) => Math.round(c.along * 1000) / 1000))].sort((a, b) => a - b);
  if (alongs.length !== m.cells) return null;
  return {
    spot: (c) => ({ x: (alongs.indexOf(Math.round(c.along * 1000) / 1000) - (m.cells - 1) / 2) * m.along * long, z: Math.sign(c.side) * m.across * wide }),
    hx: m.heapLong * long,
    hz: m.heapWide * wide,
    floor: m.floor * high,
  };
}

export interface TroughViewParts {
  rows: () => TroughRow[];
  /** For each row, how much is left of the meal at each of its places, 0 .. 1. */
  feedAt: () => number[][];
  /** For each row, seconds since the sheep at each place last bit at its feed (Infinity: none). Without it: no dips. */
  biteAt?: () => number[][];
  /** A cell is full again at (x, y, z) on the map, `wide` m across: a puff of dust there. */
  puff?: (x: number, y: number, z: number, wide: number) => void;
}

export interface TroughView {
  /** For tests: how many blocks are drawn, whether as the model, and how much of each cell's heap (by row, then place). */
  state(): { blocks: number; model: boolean; heaps: number[][] };
  step(dt: number, now: number): void;
}

export function buildTroughView(tune: Tune, parent: Object3D, parts: TroughViewParts, look: TroughLook = TROUGH_LOOK, search = typeof window === 'undefined' ? '' : window.location.search): TroughView {
  const num = (k: 'troughWide' | 'troughHigh'): number => tune.get(`level2Models.${k}`);
  /** A thing's colour through the models' three tones, each `by` times as light. */
  const tones = (of: 'cloneBody' | 'fence', by = 1): { light: string; mid: string; dark: string } => {
    const tone = (k: 'light' | 'mid' | 'dark'): string => `#${new Color(tune.get(`level2Models.${of}`)).multiply(new Color(tune.get(`level2Models.${k}`))).multiplyScalar(by).getHexString()}`;
    return { light: tone('light'), mid: tone('mid'), dark: tone('dark') };
  };
  const grainTones = (): { light: string; mid: string; dark: string } => {
    const mid = new Color(tune.get('level2.feedColor'));
    return { light: `#${mid.clone().lerp(new Color('#ffe7a0'), 0.25).getHexString()}`, mid: `#${mid.getHexString()}`, dark: `#${mid.clone().lerp(new Color('#6b3f1c'), 0.4).getHexString()}` };
  };
  /** The floor of a cell lies in the shade of its walls. */
  const PIT = 0.86;
  const frame = createToon(tune, { ...PLAIN_LOOK, ...tones('cloneBody') });
  const pit = createToon(tune, { ...PLAIN_LOOK, ...tones('cloneBody', PIT) });
  const base = createToon(tune, { ...PLAIN_LOOK, ...tones('fence') });
  const grain = createToon(tune, { ...PLAIN_LOOK, ...grainTones() });
  tune.onChange((path) => {
    if (path === 'level2.feedColor') grain.set(grainTones());
    if (!['level2Models.cloneBody', 'level2Models.fence', 'level2Models.light', 'level2Models.mid', 'level2Models.dark'].includes(path)) return;
    frame.set(tones('cloneBody'));
    pit.set(tones('cloneBody', PIT));
    base.set(tones('fence'));
  });

  const root = new Group();
  root.name = 'level2-troughs';
  addToScene(parent, root, { cast: true });
  const heaps = [heapShape(3), heapShape(11), heapShape(29)];
  // a single grain, as long as those lying on a heap (m)
  const single = new SphereGeometry(1, 5, 3).scale(0.15, 0.06, 0.07);
  single.deleteAttribute('uv');
  const chance = numbers(7);

  // the model, once its file is in (till then, and without it: the block made in code)
  let model: ReturnType<typeof troughModelShapes> | null = null;
  if (parseVariants(search).trough !== 'code' && typeof window !== 'undefined') {
    void loadModelFile('level2/trough.glb')
      .then((file) => {
        model = troughModelShapes(file.geometry);
        file.geometry.dispose();
        file.map?.dispose();
      })
      .catch(() => {
        // (the block made in code stays)
      });
  }

  interface Heap {
    mesh: Mesh;
    /** How much of it is drawn, what was left of its meal a step ago, and when it was last filled again. */
    shown: number;
    was: number;
    freshAt: number;
    /** When its last bite went, and how much of it was drawn then. */
    goneAt: number;
    goneFrom: number;
  }
  /** A grain in the air: where it left from and how fast (in its block, m and m/s), when, and how it tumbles. */
  interface Grain {
    mesh: Mesh;
    at: number;
    from: [number, number, number];
    go: [number, number, number];
    spin: number;
  }
  interface Block {
    group: Group;
    /** What it was made for; its cells; its solid parts, and of those the shapes that are its own (freed when it is made again). */
    key: string;
    cells: CellPlan | null;
    solid: Mesh[];
    own: BufferGeometry[];
    model: boolean;
    heaps: Heap[];
    grains: Grain[];
    born: number;
  }
  /** GRAINS grains fly out of a cell of this block, from (x, y, z) in it. */
  const scatter = (b: Block, now: number, x: number, y: number, z: number): void => {
    for (let k = 0; k < GRAINS; k++) {
      let g = b.grains.find((o) => now - o.at >= GRAIN_TIME);
      if (!g) {
        const mesh = new Mesh(single, grain.material);
        addToScene(b.group, mesh, { cast: false });
        b.grains.push((g = { mesh, at: -Infinity, from: [0, 0, 0], go: [0, 0, 0], spin: 0 }));
      }
      // (all round, each its own way)
      const a = ((k + chance()) / GRAINS) * Math.PI * 2;
      const out = 1.3 + 1.2 * chance();
      Object.assign(g, { at: now, from: [x, y, z], go: [Math.cos(a) * out, 2.8 + 1.2 * chance(), Math.sin(a) * out], spin: (chance() - 0.5) * 30 });
    }
  };
  const blocks: Block[] = [];
  const lay = (b: Block, at: TroughBlock, wide: number, high: number): void => {
    const fits = model ? modelCells(at.long, wide, high, at.cells) : null;
    const key = JSON.stringify([!!fits, at.long, wide, high, at.cells.map((c) => [c.along, c.side])]);
    if (key === b.key) return;
    b.key = key;
    for (const g of b.own) g.dispose();
    b.group.remove(...b.solid);
    b.model = !!fits;
    if (model && fits) {
      b.solid = [new Mesh(model.frame, frame.material), new Mesh(model.pit, pit.material), new Mesh(model.base, base.material)];
      for (const m of b.solid) m.scale.set(at.long, high, wide);
      b.own = [];
      b.cells = fits;
    } else {
      const s = blockShapes(at.long, wide, high, at.cells, look);
      const feet = s.feet.map(([x, z]) => {
        const m = new Mesh(s.foot, base.material);
        m.position.set(x, 0, z);
        return m;
      });
      b.solid = [new Mesh(s.frame, frame.material), new Mesh(s.pit, pit.material), new Mesh(s.base, base.material), ...feet];
      b.own = [s.frame, s.pit, s.base, s.foot];
      b.cells = s.cells;
    }
    for (const m of b.solid) addToScene(b.group, m, { cast: true });
  };
  let shownNow: number[][] = [];

  return {
    state: () => ({ blocks: blocks.filter((b) => b.group.visible).length, model: blocks.some((b) => b.group.visible && b.model), heaps: shownNow }),
    step(dt, now) {
      const rows = parts.rows();
      const left = parts.feedAt();
      const bites = parts.biteAt?.() ?? [];
      const at = troughBlocks(rows);
      const wide = num('troughWide');
      const high = num('troughHigh');
      while (blocks.length < at.length) {
        const group = new Group();
        root.add(group);
        blocks.push({ group, key: '', cells: null, solid: [], own: [], model: false, heaps: [], grains: [], born: now });
      }
      shownNow = rows.map((r) => r.places.map(() => 0));
      blocks.forEach((b, i) => {
        const t = at[i];
        b.group.visible = t !== undefined;
        if (!t) {
          b.born = now;
          return;
        }
        lay(b, t, wide, high);
        const cells = b.cells!;
        // (its own x runs along the block, its own z to the block's left: troughBlocks)
        b.group.position.set(t.x, 0, t.z);
        b.group.rotation.y = Math.atan2(-t.az, t.ax);
        const swell = bounce(now - b.born, 0.5, 0, 0.16).size;
        b.group.scale.set(swell, 1 / swell, swell);
        while (b.heaps.length < t.cells.length) {
          const mesh = new Mesh(heaps[b.heaps.length % heaps.length], grain.material);
          addToScene(b.group, mesh, { cast: false });
          b.heaps.push({ mesh, shown: -1, was: 0, freshAt: -Infinity, goneAt: -Infinity, goneFrom: 0 });
        }
        b.heaps.forEach((h, k) => {
          const c = t.cells[k];
          h.mesh.visible = c !== undefined;
          if (!c) return;
          const want = Math.max(0, Math.min(1, left[c.row]?.[c.place] ?? 1));
          const spot = cells.spot(c);
          // (as it is first seen: no pop)
          if (h.shown < 0) h.shown = want;
          else if (want - h.was > FILLED) {
            h.freshAt = now;
            // (the block's own x and z on the map: along it, and to its left)
            parts.puff?.(t.x + spot.x * t.ax - spot.z * t.az, high, t.z + spot.x * t.az + spot.z * t.ax, PUFF * Math.max(cells.hx, cells.hz));
          } else if (want <= LAST && h.was > LAST) {
            // its last bite
            h.goneAt = now;
            h.goneFrom = h.shown;
            scatter(b, now, spot.x, cells.floor + 0.1, spot.z);
          }
          h.was = want;
          const fresh = now - h.freshAt;
          const popping = fresh >= 0 && fresh < POP_TIME;
          if (fresh >= 0 && fresh < POP_RISE) h.shown = want;
          h.shown += ((want <= LAST ? 0 : want) - h.shown) * Math.min(1, FOLLOW * dt);
          if (Math.abs(want - h.shown) < 0.004) h.shown = want;
          shownNow[c.row][c.place] = h.shown;
          const going = now - h.goneAt;
          const last = going >= 0 && going < GONE_TIME && !popping;
          const size = last ? h.goneFrom : h.shown;
          const puff = last ? track(going, GONE) : 1;
          const bit = bites[c.row]?.[c.place] ?? Infinity;
          const dip = bit < DIP && !popping && !last ? Math.sin((bit / DIP) * Math.PI) * DIP_BY : 0;
          // Eaten, it goes in from its sides and down into the cell.
          const across = (look.heapLeast + (1 - look.heapLeast) * size) * puff * (popping ? track(fresh, POP_WIDE) : 1) * (1 + dip * 0.4);
          const tall = (high - cells.floor + look.heapOver) * (0.25 + 0.75 * size) * puff * (popping ? track(fresh, POP_TALL) : 1) * (1 - dip);
          h.mesh.visible = last || h.shown > LAST;
          h.mesh.position.set(spot.x, cells.floor, spot.z);
          h.mesh.rotation.y = (k % 4) * (Math.PI / 2);
          // (a heap turned a quarter lies across its cell)
          const turned = k % 2 === 1;
          h.mesh.scale.set(across * (turned ? cells.hz : cells.hx), tall, across * (turned ? cells.hx : cells.hz));
        });
        for (const g of b.grains) {
          const t = now - g.at;
          g.mesh.visible = t >= 0 && t < GRAIN_TIME;
          if (!g.mesh.visible) continue;
          g.mesh.position.set(g.from[0] + g.go[0] * t, Math.max(0.05, g.from[1] + g.go[1] * t - (GRAIN_FALL / 2) * t * t), g.from[2] + g.go[2] * t);
          g.mesh.rotation.set(0, g.spin * t, g.spin * 0.7 * t);
          // (gone as it lands: smaller over the last of its flight)
          g.mesh.scale.setScalar(Math.min(1, (GRAIN_TIME - t) / 0.12));
        }
      });
    },
  };
}

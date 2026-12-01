// Ways round what stands on the map, for a sheep that is on its way somewhere: a grid of where it
// may walk and, for a goal, how far each cell is from it by a way that keeps off the edge and the
// things where it can. The sheep walks towards the furthest point of its way that it could walk
// straight to, so it goes round a thing in a bend and not along the cells. Plain numbers; nothing
// in here is random, and nothing moves.

/** Distance into the open: how far a point is inside the map and off the things on it, metres (below 0: off the map or in one). */
export type Room = (x: number, z: number) => number;

/** Where a sheep heads for on its way: the goal itself (`straight`), or a point of its way round what is before it. */
export interface Bend {
  x: number;
  z: number;
  straight: boolean;
}

export interface Ways {
  /**
   * Where a sheep at (x, z) on its way to the goal heads for: the goal itself when nothing is in
   * the way, else a point of its way round. Null when there is no way (it is shut in, or the goal is).
   */
  next(x: number, z: number, goalX: number, goalZ: number): Bend | null;
  /** Can a sheep get from here to the goal at all? */
  reaches(x: number, z: number, goalX: number, goalZ: number): boolean;
  /** Is this a place from which (and to which) most of the map can be walked to? */
  open(x: number, z: number): boolean;
}

/** Cells, metres across. */
const CELL = 0.4;
/** This much more room than the least costs nothing; a cell with no more than the least costs this much more. */
const SHY = 0.6;
const SHY_COST = 1.6;
/**
 * Goals whose ways are kept: at least this many, and as many more as fit in KEPT_BYTES. A way is
 * the same whenever it is worked out again (the map does not change), so this only saves time: a
 * hundred sheep each on the way to a place of its own used to work theirs out again and again.
 */
const KEPT = 24;
const KEPT_BYTES = 24 * 1024 * 1024;
/** Straight for its goal with this much room to spare all along (m), or else by its way, which keeps off things where it can. */
const SPARE = 0.3;
/** It looks for a point to walk straight to this far along its way, metres; every so far on the line is looked at. */
const SEE = 5;
const LOOK = 0.2;
/** A point in a wall (a sheep pushed against one, a goal by one) is taken to be the nearest open cell this near, in cells. */
const NEAR = 6;

const AROUND: readonly (readonly [number, number, number])[] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

/** `room` and the least of it a sheep stands in (`least`), over the box `half` (half its width and depth) about the middle of the map. */
export function createWays(room: Room, least: number, half: readonly [number, number]): Ways {
  const cols = Math.max(1, Math.ceil((2 * half[0]) / CELL));
  const rows = Math.max(1, Math.ceil((2 * half[1]) / CELL));
  const n = cols * rows;
  const kept = Math.max(KEPT, Math.floor(KEPT_BYTES / (4 * n)));
  /** The point of each cell a sheep walks through: its middle, or where it is roomiest when its middle is in a wall. */
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  const xOf = (i: number): number => px[i];
  const zOf = (i: number): number => pz[i];
  /** What a step in a cell costs a metre (0: a wall). */
  const cost = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mx = -half[0] + ((i % cols) + 0.5) * CELL;
    const mz = -half[1] + (Math.floor(i / cols) + 0.5) * CELL;
    px[i] = mx;
    pz[i] = mz;
    let d = room(mx, mz) - least;
    // (a gap narrower than a cell)
    if (d < 0 && d > -0.5 * CELL) {
      for (const [ox, oz] of AROUND) {
        for (const k of [0.16, 0.32, 0.48]) {
          const e = room(mx + ox * k * CELL, mz + oz * k * CELL) - least;
          if (!(e > d)) continue;
          d = e;
          px[i] = mx + ox * k * CELL;
          pz[i] = mz + oz * k * CELL;
        }
      }
    }
    if (d >= 0) cost[i] = 1 + SHY_COST * Math.max(0, 1 - d / SHY);
  }

  // The parts of the map that hang together, and the biggest of them.
  const part = new Int32Array(n).fill(-1);
  let main = -1;
  let mainSize = 0;
  const stack: number[] = [];
  for (let from = 0, parts = 0; from < n; from++) {
    if (!(cost[from] > 0) || part[from] >= 0) continue;
    let size = 0;
    part[from] = parts;
    stack.push(from);
    while (stack.length > 0) {
      const i = stack.pop()!;
      size++;
      eachNext(i, (j) => {
        if (part[j] >= 0) return;
        part[j] = parts;
        stack.push(j);
      });
    }
    if (size > mainSize) {
      mainSize = size;
      main = parts;
    }
    parts++;
  }

  /** The cells one step from this one. Never round a corner of a wall. */
  function eachNext(i: number, fn: (j: number, far: number) => void): void {
    const c = i % cols;
    const r = (i - c) / cols;
    for (const [dc, dr, far] of AROUND) {
      const c2 = c + dc;
      const r2 = r + dr;
      if (c2 < 0 || r2 < 0 || c2 >= cols || r2 >= rows) continue;
      const j = r2 * cols + c2;
      if (!(cost[j] > 0)) continue;
      if (dc !== 0 && dr !== 0 && !(cost[r * cols + c2] > 0 && cost[r2 * cols + c] > 0)) continue;
      fn(j, far * CELL);
    }
  }

  /** The open cell at a point, or the nearest to it (-1: none near). */
  function cellAt(x: number, z: number): number {
    const c = Math.floor((x + half[0]) / CELL);
    const r = Math.floor((z + half[1]) / CELL);
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k <= NEAR; k++) {
      for (let dr = -k; dr <= k; dr++) {
        for (let dc = -k; dc <= k; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== k) continue;
          const c2 = c + dc;
          const r2 = r + dr;
          if (c2 < 0 || r2 < 0 || c2 >= cols || r2 >= rows) continue;
          const i = r2 * cols + c2;
          if (!(cost[i] > 0)) continue;
          const d = Math.hypot(xOf(i) - x, zOf(i) - z);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      // (a cell of the next ring may be nearer than the corner of this one)
      if (best >= 0 && k * CELL > bestD) break;
    }
    return best;
  }

  /** How far every cell is from a goal's (Infinity: cannot get there), by goal cell; the latest used last. */
  const fields = new Map<number, Float32Array>();
  function fieldOf(goal: number): Float32Array {
    let f = fields.get(goal);
    if (f) {
      fields.delete(goal);
      fields.set(goal, f);
      return f;
    }
    f = new Float32Array(n).fill(Infinity);
    f[goal] = 0;
    // A heap of [how far, cell].
    const heap: [number, number][] = [[0, goal]];
    while (heap.length > 0) {
      const [d, i] = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[k] = heap[c];
          k = c;
        }
        heap[k] = last;
      }
      if (d > f[i]) continue;
      eachNext(i, (j, far) => {
        // (as it is kept: else, far off, a way no shorter than the one kept is taken again and again, and those it leads on to again too)
        const to = Math.fround(d + far * 0.5 * (cost[i] + cost[j]));
        if (!(to < f![j] - 1e-6)) return;
        f![j] = to;
        let k = heap.push([f![j], j]) - 1;
        while (k > 0) {
          const up = (k - 1) >> 1;
          if (heap[up][0] <= heap[k][0]) break;
          [heap[up], heap[k]] = [heap[k], heap[up]];
          k = up;
        }
      });
    }
    fields.set(goal, f);
    if (fields.size > kept) fields.delete(fields.keys().next().value!);
    return f;
  }

  /** Can it walk straight from one point to another? (Out of a tight place it stands in: as tight as that.) */
  function clear(x: number, z: number, tx: number, tz: number, spare = 0): boolean {
    const far = Math.hypot(tx - x, tz - z);
    const steps = Math.max(1, Math.ceil(far / LOOK));
    const here = room(x, z);
    const there = spare > 0 ? room(tx, tz) : 0;
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      const d = room(x + (tx - x) * u, z + (tz - z) * u);
      if (d < least && (d < here - 0.02 || u > 0.5)) return false;
      // (no more is asked for than there is at either end)
      if (spare > 0 && d < least + spare && d < Math.min(here, there) - 0.02) return false;
    }
    return true;
  }

  return {
    next(x, z, goalX, goalZ) {
      const goal = cellAt(goalX, goalZ);
      if (goal < 0) return null;
      const inside = room(goalX, goalZ) >= least;
      const gx = inside ? goalX : xOf(goal);
      const gz = inside ? goalZ : zOf(goal);
      if (clear(x, z, gx, gz, SPARE)) return { x: gx, z: gz, straight: true };
      const from = cellAt(x, z);
      if (from < 0) return null;
      const f = fieldOf(goal);
      if (!(f[from] < Infinity)) return null;
      let at = from;
      let best = from;
      for (let far = 0; far < SEE && at !== goal; ) {
        let to = at;
        let step = 0;
        eachNext(at, (j, d) => {
          if (f[j] < f[to]) {
            to = j;
            step = d;
          }
        });
        if (to === at) break;
        at = to;
        far += step;
        if (clear(x, z, xOf(at), zOf(at))) best = at;
      }
      return { x: xOf(best), z: zOf(best), straight: false };
    },
    reaches(x, z, goalX, goalZ) {
      const a = cellAt(x, z);
      const b = cellAt(goalX, goalZ);
      return a >= 0 && b >= 0 && part[a] === part[b];
    },
    open(x, z) {
      const a = cellAt(x, z);
      return a >= 0 && part[a] === main;
    },
  };
}

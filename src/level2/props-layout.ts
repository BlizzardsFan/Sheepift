// Where the pieces of the second level's models go, as plain numbers (no three.js;
// tests/level2-props-models.test.ts): a fence laid span by span along a line or round a
// rectangle. ./props-models.ts draws them.
import type { Box } from '../factory/rules';

/** A straight line of fence: from (x, z) `long` metres along (dx, dz) (a unit vector), post middle to post middle. */
export interface FenceRun {
  x: number;
  z: number;
  dx: number;
  dz: number;
  long: number;
  /** A post at its far end too (not where another run starts there). */
  end?: boolean;
}

/**
 * A piece of fence on the map. A span is a post and the rails after it: its post's middle at (x, z),
 * the rails `long` metres on along `turn` (radians round y; 0 = +z) to the next post's middle. A
 * post is one more post by itself.
 */
export interface FencePiece {
  kind: 'span' | 'post';
  x: number;
  z: number;
  turn: number;
  long: number;
}

/** The pieces of a run: as many spans as come nearest to `span` metres each, all the same length. */
export function fencePieces(run: FenceRun, span: number): FencePiece[] {
  if (!(run.long > 1e-6)) return [];
  const n = Math.max(1, Math.round(run.long / Math.max(span, 0.1)));
  const long = run.long / n;
  const turn = Math.atan2(run.dx, run.dz);
  const out: FencePiece[] = [];
  for (let k = 0; k < n; k++) out.push({ kind: 'span', x: run.x + run.dx * long * k, z: run.z + run.dz * long * k, turn, long });
  if (run.end) out.push({ kind: 'post', x: run.x + run.dx * run.long, z: run.z + run.dz * run.long, turn, long });
  return out;
}

/** A rectangle on the floor, from x0 to x1 across and z0 (back) to z1 (front). */
export interface FenceRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The four runs round a rectangle, head to tail: each starts with the post in its corner, so every corner has one post. */
export function fenceRing(r: FenceRect): FenceRun[] {
  const wide = r.x1 - r.x0;
  const deep = r.z1 - r.z0;
  return [
    { x: r.x0, z: r.z0, dx: 1, dz: 0, long: wide },
    { x: r.x1, z: r.z0, dx: 0, dz: 1, long: deep },
    { x: r.x1, z: r.z1, dx: -1, dz: 0, long: wide },
    { x: r.x0, z: r.z1, dx: 0, dz: -1, long: deep },
  ];
}

/**
 * The runs with an opening wherever something crosses them (the belt going out over the fence):
 * each run that a box comes over is cut short `room` m before the box, with a post at its end, and
 * goes on `room` m after it. Nothing goes through a rail or a post there.
 */
export function fenceGaps(runs: readonly FenceRun[], boxes: readonly Box[], room: number): FenceRun[] {
  let out = [...runs];
  for (const b of boxes) {
    // (the box's corners: how far along a run it reaches, and on which sides of it it is)
    const c = Math.cos(b.turn);
    const s = Math.sin(b.turn);
    const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: b.x + i * b.hx * c + j * b.hz * s, z: b.z - i * b.hx * s + j * b.hz * c })));
    out = out.flatMap((r) => {
      const along = corners.map((p) => (p.x - r.x) * r.dx + (p.z - r.z) * r.dz);
      const across = corners.map((p) => (p.x - r.x) * -r.dz + (p.z - r.z) * r.dx);
      // (not across this run: all on one side of it, or all before or after it)
      if (Math.min(...across) > 0 || Math.max(...across) < 0) return [r];
      const from = Math.min(...along) - room;
      const to = Math.max(...along) + room;
      if (to <= 0 || from >= r.long) return [r];
      const cut: FenceRun[] = [];
      if (from > 0) cut.push({ ...r, long: from, end: true });
      if (to < r.long) cut.push({ ...r, x: r.x + r.dx * to, z: r.z + r.dz * to, long: r.long - to });
      return cut;
    });
  }
  return out;
}

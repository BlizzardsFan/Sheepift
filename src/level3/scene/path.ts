// A way across the ground as plain numbers (no three.js; tests/level3-scene-path.test.ts): corner
// points joined by straight runs, every corner rounded by an arc. The belts, the roads and the
// trucks all follow one of these, so a line is moved by moving its corner points.

/** A way: its corner points [x, z] in order, and how round its corners are (metres; a corner too tight for it gets what fits). */
export interface Way {
  points: readonly (readonly [number, number])[];
  radius: number;
}

/** A spot on a way: where it is, and which way the way runs there (a unit vector). */
export interface WaySpot {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

interface Piece {
  /** Metres from the start of the way to the start of this piece, and its length. */
  from: number;
  length: number;
  /** A straight run from (x, z) along (dx, dz), or (arc) round (cx, cz) from angle a0, turning `turn` radians in all. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  arc?: { cx: number; cz: number; r: number; a0: number; turn: number };
}

export interface WayLine {
  readonly length: number;
  /** The spot `s` metres along (kept within the way). */
  at(s: number): WaySpot;
  /** Spots every `step` metres or closer, from `from` to `to`, both ends included (arcs are cut finer, by `arcStep`). */
  walk(step: number, from?: number, to?: number, arcStep?: number): (WaySpot & { s: number })[];
  /** How far along the way the nearest spot to (x, z) is. */
  nearest(x: number, z: number): number;
}

/** The way as one line to walk along. */
export function wayLine(way: Way): WayLine {
  const pts = way.points;
  if (pts.length < 2) throw new Error('a way needs two points');
  const pieces: Piece[] = [];
  let total = 0;
  const add = (p: Omit<Piece, 'from'>): void => {
    if (!(p.length > 1e-9)) return;
    pieces.push({ ...p, from: total });
    total += p.length;
  };
  // where the straight run into each corner ends and the one out of it begins
  let startX = pts[0][0];
  let startZ = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const inLen = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / (inLen || 1);
    const uz = (bz - az) / (inLen || 1);
    if (i === pts.length - 1) {
      add({ x: startX, z: startZ, dx: ux, dz: uz, length: Math.hypot(bx - startX, bz - startZ) });
      break;
    }
    const [cx, cz] = pts[i + 1];
    const outLen = Math.hypot(cx - bx, cz - bz);
    const vx = (cx - bx) / (outLen || 1);
    const vz = (cz - bz) / (outLen || 1);
    // (how far it turns: + = towards the left of the way it was going, seen from above with z down)
    const cross = ux * vz - uz * vx;
    const dot = Math.max(-1, Math.min(1, ux * vx + uz * vz));
    const turn = Math.atan2(cross, dot);
    const half = Math.abs(turn) / 2;
    // a corner takes at most half of each run next to it (the first and last run: all of it)
    const roomIn = i === 1 ? inLen : inLen / 2;
    const roomOut = i === pts.length - 2 ? outLen : outLen / 2;
    const tan = Math.tan(half);
    const cut = tan > 1e-6 ? Math.min(way.radius * tan, roomIn, roomOut) : 0;
    const r = tan > 1e-6 ? cut / tan : 0;
    const endX = bx - ux * cut;
    const endZ = bz - uz * cut;
    add({ x: startX, z: startZ, dx: ux, dz: uz, length: Math.hypot(endX - startX, endZ - startZ) });
    if (r > 1e-6) {
      // the middle of the arc is on the side the way turns to
      const side = Math.sign(turn) || 1;
      const mx = endX - uz * side * r;
      const mz = endZ + ux * side * r;
      add({ x: endX, z: endZ, dx: ux, dz: uz, length: r * Math.abs(turn), arc: { cx: mx, cz: mz, r, a0: Math.atan2(endZ - mz, endX - mx), turn } });
    }
    startX = bx + vx * cut;
    startZ = bz + vz * cut;
  }
  if (pieces.length === 0) throw new Error('a way of no length');

  const spotOn = (p: Piece, d: number): WaySpot => {
    if (!p.arc) return { x: p.x + p.dx * d, z: p.z + p.dz * d, dx: p.dx, dz: p.dz };
    const a = p.arc.a0 + (d / p.length) * p.arc.turn;
    const side = Math.sign(p.arc.turn) || 1;
    return { x: p.arc.cx + Math.cos(a) * p.arc.r, z: p.arc.cz + Math.sin(a) * p.arc.r, dx: -Math.sin(a) * side, dz: Math.cos(a) * side };
  };
  const at = (s: number): WaySpot => {
    const d = Math.max(0, Math.min(total, s));
    let p = pieces[pieces.length - 1];
    for (const q of pieces) {
      if (d <= q.from + q.length) {
        p = q;
        break;
      }
    }
    return spotOn(p, d - p.from);
  };
  return {
    length: total,
    at,
    walk(step, from = 0, to = total, arcStep = step) {
      const a = Math.max(0, Math.min(total, from));
      const b = Math.max(a, Math.min(total, to));
      const out: (WaySpot & { s: number })[] = [];
      const push = (s: number): void => {
        if (out.length > 0 && s - out[out.length - 1].s < 1e-6) return;
        out.push({ ...at(s), s });
      };
      for (const p of pieces) {
        const lo = Math.max(a, p.from);
        const hi = Math.min(b, p.from + p.length);
        if (hi < lo) continue;
        const n = Math.max(1, Math.ceil((hi - lo) / Math.max(1e-3, p.arc ? arcStep : step)));
        for (let k = 0; k <= n; k++) push(lo + ((hi - lo) * k) / n);
      }
      return out;
    },
    nearest(x, z) {
      let best = 0;
      let bestD = Infinity;
      for (const p of pieces) {
        let d: number;
        if (!p.arc) d = Math.max(0, Math.min(p.length, (x - p.x) * p.dx + (z - p.z) * p.dz));
        else {
          const side = Math.sign(p.arc.turn) || 1;
          // (the angle round the middle, counted the way the arc turns, from where it starts)
          let a = (Math.atan2(z - p.arc.cz, x - p.arc.cx) - p.arc.a0) * side;
          a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          const most = Math.abs(p.arc.turn);
          if (a > most) a = a - most < 2 * Math.PI - a ? most : 0;
          d = a * p.arc.r;
        }
        const q = spotOn(p, d);
        const far = Math.hypot(q.x - x, q.z - z);
        if (far < bestD) {
          bestD = far;
          best = p.from + d;
        }
      }
      return best;
    },
  };
}

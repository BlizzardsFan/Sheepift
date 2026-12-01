// The ending's floor, as plain numbers: how high it is anywhere (the belts are on it), where a
// sheep hopping along a way lands, where the nearest bare spot is (tests/ending-plan.test.ts).

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

/** Something on the floor a sheep goes over (its top `top` m up): a belt, from x0 to x1 and z0 to z1. */
export interface FloorBand {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
  /** How high what stands on it reaches (a hop over it clears that; it is stood on at `top`). */
  over?: number;
}

/** A box on the floor (x0 .. x1, z0 .. z1). */
export interface Room {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(b.x - a.x, b.z - a.z);
export const pathLength = (pts: readonly { x: number; z: number }[]): number => pts.reduce((s, p, i) => (i === 0 ? 0 : s + dist(pts[i - 1], p)), 0);
export const onFloor = (bands: readonly FloorBand[], p: { x: number; z: number }): Pt3 => ({ x: p.x, y: groundAt(bands, p.x, p.z), z: p.z });

/** How high the floor is at (x, z): the top of the highest band over it, else 0. */
export function groundAt(bands: readonly FloorBand[], x: number, z: number): number {
  let top = 0;
  for (const b of bands) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) top = Math.max(top, b.top);
  return top;
}

/**
 * Where along a way (`pts`) a sheep hopping it lands, metres from its start (0 first, the whole
 * way last), hops about `step` long: never next to the edge of a belt, so that a hop that goes up
 * onto one or down off it goes over the edge in the middle of its arc (a belt narrower than a
 * hop is crossed in one). And the highest the floor is under each hop.
 */
export function hopMarks(pts: readonly { x: number; z: number }[], bands: readonly FloorBand[], step: number, body = 0, wide = 0): { marks: number[]; tops: number[] } {
  const total = pathLength(pts);
  const at = (d: number): { x: number; z: number } => {
    let left = d;
    for (let i = 1; i < pts.length; i++) {
      const len = dist(pts[i - 1], pts[i]);
      if (left <= len || i === pts.length - 1) {
        const k = len > 1e-9 ? Math.min(1, left / len) : 1;
        return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k };
      }
      left -= len;
    }
    return pts[pts.length - 1];
  };
  const g = (d: number): number => {
    const p = at(d);
    return groundAt(bands, p.x, p.z);
  };
  // (what is on the belts, for how high a hop over them goes)
  const h = (d: number): number => {
    const p = at(d);
    let top = 0;
    for (const b of bands) if (p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1) top = Math.max(top, b.over ?? b.top);
    return top;
  };
  const L = Math.max(0.3, step);
  // the edges on the way: where the floor under it changes
  const edges: number[] = [];
  const fine = 0.05;
  let was = g(0);
  // (how much further from an edge it must land when it goes over it aslant: its side comes nearer the
  // edge by half its width over the tangent of the angle it crosses at; `wide` is that half width)
  const slant: number[] = [];
  for (let d = fine; d <= total; d += fine) {
    const now = g(d);
    if (now !== was) {
      edges.push(d - fine / 2);
      const p = at(d - fine);
      const q = at(d);
      // (which way the edge runs: along x if z is what took it over, else along z)
      let acrossZ = true;
      for (const b of bands) {
        const inP = p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;
        const inQ = q.x >= b.x0 && q.x <= b.x1 && q.z >= b.z0 && q.z <= b.z1;
        if (inP !== inQ) acrossZ = (p.z >= b.z0 && p.z <= b.z1) !== (q.z >= b.z0 && q.z <= b.z1);
      }
      const len = Math.max(1e-9, Math.hypot(q.x - p.x, q.z - p.z));
      const sin = Math.abs(acrossZ ? q.z - p.z : q.x - p.x) / len;
      const cos = Math.sqrt(Math.max(0, 1 - sin * sin));
      slant.push(wide * Math.min(2.5, cos / Math.max(1e-6, sin)));
    }
    was = now;
  }
  // a hop over each edge (as long as a hop, the edge in its middle); those that overlap are one
  const over: [number, number][] = [];
  // (and lands at least `body` m from the edge: a sheep is longer than its hop, and it lands facing the way it goes)
  const reach0 = Math.max(L / 2, body);
  for (const [k, e] of edges.entries()) {
    const reach = reach0 + (body > 0 ? slant[k] : 0);
    const span: [number, number] = [Math.max(0, e - reach), Math.min(total, e + reach)];
    const last = over[over.length - 1];
    if (last && span[0] <= last[1]) last[1] = span[1];
    else over.push(span);
  }
  // and between them (and before the first, after the last) as many even hops as fit
  const marks: number[] = [0];
  const fill = (from: number, to: number): void => {
    const len = to - from;
    if (len < 1e-6) return;
    const k = Math.max(1, Math.round(len / L));
    for (let i = 1; i <= k; i++) marks.push(from + (len * i) / k);
  };
  let d0 = 0;
  for (const [a, b] of over) {
    // (a stretch shorter than a third of a hop before it goes into the hop over the edge)
    if (a - d0 >= L / 3) fill(d0, a);
    marks.push(b);
    d0 = b;
  }
  fill(d0, total);
  if (marks[marks.length - 1] < total - 1e-6) marks.push(total);
  const tops = marks.slice(1).map((m, i) => {
    let top = 0;
    for (let d = marks[i]; d <= m; d += fine) top = Math.max(top, h(d));
    return Math.max(top, h(m));
  });
  return { marks, tops };
}

/** The nearest spot on the bare floor from (x, z) going `dz` (+1 / -1) along z, at least `least` m off (and off the blocks' feet, grown by `pad`). */
export function bareSpot(bands: readonly FloorBand[], x: number, z: number, dz: number, least: number, room: Room, blocks: readonly Room[] = [], pad = 0, side = 0.6): { x: number; z: number } | null {
  for (let d = least; d < least + 12; d += 0.25) {
    const zz = z + dz * d;
    if (zz < room.z0 || zz > room.z1) return null;
    // (with room either side of it, `side`: for a sheep, about half its length, as it lands facing that way)
    if (groundAt(bands, x, zz) === 0 && groundAt(bands, x, zz - side) === 0 && groundAt(bands, x, zz + side) === 0 && !blocks.some((b) => x > b.x0 - pad && x < b.x1 + pad && zz > b.z0 - pad && zz < b.z1 + pad)) return { x, z: zz };
  }
  return null;
}


/** A thing standing on the floor that a sheep goes round, not over (a machine's foot), from x0 to x1 and z0 to z1. */
export type Block = Room;

const EPS = 1e-6;
const grow = (b: Block, pad: number): Block => ({ x0: b.x0 - pad, x1: b.x1 + pad, z0: b.z0 - pad, z1: b.z1 + pad });
const holds = (b: Block, p: { x: number; z: number }): boolean => p.x > b.x0 + EPS && p.x < b.x1 - EPS && p.z > b.z0 + EPS && p.z < b.z1 - EPS;

/** Is (x, z) on the foot of a block (grown by `pad`)? */
export function inBlock(blocks: readonly Block[], p: { x: number; z: number }, pad = 0): boolean {
  return blocks.some((b) => holds(grow(b, pad), p));
}

/** Does the straight line a to b go through the inside of b? */
export function cuts(b: Block, a: { x: number; z: number }, c: { x: number; z: number }): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = c.x - a.x;
  const dz = c.z - a.z;
  for (const [p, q] of [
    [-dx, a.x - (b.x0 + EPS)],
    [dx, b.x1 - EPS - a.x],
    [-dz, a.z - (b.z0 + EPS)],
    [dz, b.z1 - EPS - a.z],
  ]) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return t1 - t0 > 1e-4;
}

/**
 * A way through `pts` that goes round the blocks (each grown by `pad`: how far the sheep reaches
 * out from its middle) instead of through them: each straight piece that would go through one goes
 * the shortest way round the corners of the blocks near it. A block the piece starts or ends in is
 * left to it (it is there already, or must get there).
 */
export function around(blocks: readonly Block[], pts: readonly { x: number; z: number }[], pad: number, room?: Room): { x: number; z: number }[] {
  if (blocks.length === 0 || pts.length < 2) return [...pts];
  const big = blocks.map((b) => grow(b, pad));
  const out: { x: number; z: number }[] = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1];
    const b = pts[k];
    const near = big.filter((r) => !holds(r, a) && !holds(r, b) && r.x1 > Math.min(a.x, b.x) - 12 && r.x0 < Math.max(a.x, b.x) + 12 && r.z1 > Math.min(a.z, b.z) - 12 && r.z0 < Math.max(a.z, b.z) + 12);
    const free = (p: { x: number; z: number }, q: { x: number; z: number }): boolean => !near.some((r) => cuts(r, p, q));
    if (free(a, b)) {
      out.push(b);
      continue;
    }
    // (the corners, a hair outside, that are on no other block and on the floor)
    const nodes: { x: number; z: number }[] = [a, b];
    for (const r of near)
      for (const c of [
        { x: r.x0 - 0.05, z: r.z0 - 0.05 },
        { x: r.x1 + 0.05, z: r.z0 - 0.05 },
        { x: r.x0 - 0.05, z: r.z1 + 0.05 },
        { x: r.x1 + 0.05, z: r.z1 + 0.05 },
      ])
        if (!near.some((o) => holds(o, c)) && (!room || (c.x >= room.x0 && c.x <= room.x1 && c.z >= room.z0 && c.z <= room.z1))) nodes.push(c);
    // (shortest way from a (0) to b (1) over the corners)
    const n = nodes.length;
    const best = new Array<number>(n).fill(Infinity);
    const from = new Array<number>(n).fill(-1);
    const done = new Array<boolean>(n).fill(false);
    best[0] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done[i] && best[i] < Infinity && (u < 0 || best[i] < best[u])) u = i;
      if (u < 0 || u === 1) break;
      done[u] = true;
      for (let v = 0; v < n; v++) {
        if (done[v] || v === u) continue;
        const d = best[u] + dist(nodes[u], nodes[v]);
        if (d < best[v] && free(nodes[u], nodes[v])) {
          best[v] = d;
          from[v] = u;
        }
      }
    }
    if (from[1] < 0) {
      // (no way round: straight on, as before)
      out.push(b);
      continue;
    }
    const way: { x: number; z: number }[] = [];
    for (let v = 1; v > 0; v = from[v]) way.unshift(nodes[v]);
    out.push(...way);
  }
  return out;
}

/** How far along the straight line a to b (0 .. 1) it first comes onto a block (grown by `pad`; not one that a is on): 1 when it never does. */
export function firstBlock(blocks: readonly Block[], a: { x: number; z: number }, b: { x: number; z: number }, pad: number): number {
  let least = 1;
  for (const r0 of blocks) {
    const r = grow(r0, pad);
    if (holds(r, a)) continue;
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    let ok = true;
    for (const [p, q] of [
      [-dx, a.x - r.x0],
      [dx, r.x1 - a.x],
      [-dz, a.z - r.z0],
      [dz, r.z1 - a.z],
    ]) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) ok = false;
      } else {
        const v = q / p;
        if (p < 0) t0 = Math.max(t0, v);
        else t1 = Math.min(t1, v);
      }
    }
    if (ok && t0 < t1) least = Math.min(least, t0);
  }
  return least;
}

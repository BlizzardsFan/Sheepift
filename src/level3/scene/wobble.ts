// Hand-made outlines for the back row: no ruler-straight edges, no perfectly round windows. A
// shape's faces are first cut into pieces about a metre long (there must be points to move), then
// every point is moved by a slow, smooth push that depends only on where it is in the world: the
// same point always moves the same way (two pictures are the same to the pixel), and points that
// touch (a wall and its cap, a roof and its rim) move together, so nothing comes apart.
import type { BufferGeometry } from 'three';
import { BufferAttribute } from 'three';

/** A whole-number hash of a lattice corner and a channel, to 0 .. 1. */
function corner(x: number, y: number, z: number, ch: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(ch, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Smooth value noise in -1 .. 1, one bump about a lattice step (1) across; `ch` picks an unrelated field. */
export function softNoise(x: number, y: number, z: number, ch = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number): number => corner(xi + dx, yi + dy, zi + dz, ch);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u);
  const x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u);
  const x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
}

/**
 * The push at a point (x, y, z), for the most `1`: a slow smooth field `size` metres to a bump,
 * never longer than 1. Near a gap that must stay open (`clear`: [x, z] middles and how far round
 * them it holds), nothing is pushed towards the middle of the gap.
 */
export function wobbleAt(x: number, y: number, z: number, size: number, clear: readonly (readonly [number, number])[] = [], clearR = 0): [number, number, number] {
  const s = 1 / size;
  let dx = softNoise(x * s, y * s, z * s, 1);
  let dy = softNoise(x * s, y * s, z * s, 2);
  let dz = softNoise(x * s, y * s, z * s, 3);
  const l = Math.hypot(dx, dy, dz);
  if (l > 1) {
    dx /= l;
    dy /= l;
    dz /= l;
  }
  for (const [cx, cz] of clear) {
    const ox = cx - x;
    const oz = cz - z;
    const d = Math.hypot(ox, oz);
    if (d > clearR || d < 1e-6) continue;
    // (the part of the push towards the gap's middle, taken away)
    const toward = (dx * ox + dz * oz) / d;
    if (toward > 0) {
      dx -= (toward * ox) / d;
      dz -= (toward * oz) / d;
    }
  }
  return [dx, dy, dz];
}

/**
 * Cut an indexed geometry's triangles until no edge is longer than `most`. Positions are kept, and
 * the one-number attributes named in `carry` (a new point gets the mean of its edge's two ends);
 * the rest are dropped (the normals are to be worked out again after). Edges are cut where they
 * are long, the same cut for both triangles that share one, so the surface stays closed.
 */
export function subdivide(g: BufferGeometry, most: number, carry: readonly string[] = []): BufferGeometry {
  const pos = g.getAttribute('position');
  const p: number[] = Array.from(pos.array as ArrayLike<number>);
  const extra = carry.map((name) => Array.from(g.getAttribute(name).array as ArrayLike<number>));
  let tri: number[] = g.index ? Array.from(g.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i);
  const len2 = (a: number, b: number): number => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;
  const most2 = most * most;
  for (let pass = 0; pass < 12; pass++) {
    const mid = new Map<string, number>();
    const key = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
    const cut = (a: number, b: number): number | undefined => {
      if (len2(a, b) <= most2) return undefined;
      const k = key(a, b);
      let m = mid.get(k);
      if (m === undefined) {
        m = p.length / 3;
        p.push((p[a * 3] + p[b * 3]) / 2, (p[a * 3 + 1] + p[b * 3 + 1]) / 2, (p[a * 3 + 2] + p[b * 3 + 2]) / 2);
        for (const e of extra) e.push((e[a] + e[b]) / 2);
        mid.set(k, m);
      }
      return m;
    };
    const out: number[] = [];
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
      const ab = cut(a, b);
      const bc = cut(b, c);
      const ca = cut(c, a);
      const n = (ab !== undefined ? 1 : 0) + (bc !== undefined ? 1 : 0) + (ca !== undefined ? 1 : 0);
      if (n === 0) out.push(a, b, c);
      else if (n === 3) out.push(a, ab!, ca!, ab!, b, bc!, ca!, bc!, c, ab!, bc!, ca!);
      else if (n === 1) {
        if (ab !== undefined) out.push(a, ab, c, ab, b, c);
        else if (bc !== undefined) out.push(a, b, bc, a, bc, c);
        else out.push(a, b, ca!, ca!, b, c);
      } else {
        // two cut: the corner between them alone, the rest in two
        if (ab === undefined) out.push(c, ca!, bc!, a, b, bc!, a, bc!, ca!);
        else if (bc === undefined) out.push(a, ab, ca!, b, c, ca!, b, ca!, ab);
        else out.push(b, bc, ab, c, a, ab, c, ab, bc);
      }
    }
    tri = out;
    if (mid.size === 0) break;
  }
  const outG = g.clone();
  for (const name of Object.keys(outG.attributes)) outG.deleteAttribute(name);
  outG.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  carry.forEach((name, i) => outG.setAttribute(name, new BufferAttribute(new Float32Array(extra[i]), 1)));
  outG.setIndex(tri);
  return outG;
}

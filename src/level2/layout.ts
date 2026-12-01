// The second level's field, as plain numbers (no three.js): the one fence round the map and the
// field inside it, and spots and patches on it. Where each thing stands on it: ./plans.ts.
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';
import type { Terrain } from '../world/layout';

/** A fenced square of floor: its middle, half its size across (x) and front to back (z), and how thick its fence is. */
export interface Pen {
  x: number;
  z: number;
  hx: number;
  hz: number;
  wall: number;
}

/** The field: everything inside the one fence, `fenceIn` metres in from the map's sides (the map's middle is at 0, 0). */
export function fieldOf(n: { width: number; depth: number; fenceIn: number; wall: number }): Pen {
  return { x: 0, z: 0, hx: Math.max(1, n.width / 2 - n.fenceIn), hz: Math.max(1, n.depth / 2 - n.fenceIn), wall: n.wall };
}

/** The fence, for the sheep's map: a ring they keep off. */
export function penRing(p: Pen): Box & { wall: number } {
  return { x: p.x, z: p.z, hx: p.hx, hz: p.hz, turn: 0, wall: p.wall };
}

/**
 * The sheep's map with everything outside the fence off it: the field's side of the fence as
 * before, and the strip between the fence and the map's edge no place to stand. A sheep let go
 * over that strip comes down at the nearest spot inside instead, as anywhere off the map.
 */
export function insideFence(terrain: Terrain, p: Pen): Terrain {
  const box = penRing(p);
  return {
    riverDist: (x, z) => terrain.riverDist(x, z),
    roadDist: (x, z) => terrain.roadDist(x, z),
    fieldSdf: (x, z) => Math.max(terrain.fieldSdf(x, z), boxDist(box, x, z) + p.wall / 2),
    // (the map's own edge, whatever stands on it: the sheep's ways are laid over all of it, also
    // with a thing in the map's very middle)
    edgeSdf: (x, z) => boxDist(box, x, z) + p.wall / 2,
  };
}

/**
 * The floor behind each of these tall things as the camera sees it (from the front, looking down):
 * nobody goes there, where it would not be seen. As wide as the thing reaches across, from its
 * back edge towards the back fence, `deep` m of it at the most (left out: all the way to the
 * fence, as for things that stand along the back).
 */
export function behindThings(things: readonly Box[], p: Pen, deep = Infinity): Box[] {
  const back = p.z - p.hz;
  const out: Box[] = [];
  for (const b of things) {
    // (a turned thing: as far as it reaches across and towards the back)
    const c = Math.abs(Math.cos(b.turn));
    const s = Math.abs(Math.sin(b.turn));
    const hx = b.hx * c + b.hz * s;
    const edge = b.z - (b.hz * c + b.hx * s);
    if (edge <= back) continue;
    const far = Math.max(back, edge - deep);
    out.push({ x: b.x, z: (far + edge) / 2, hx, hz: (edge - far) / 2, turn: 0 });
  }
  return out;
}

/**
 * How far behind a thing `high` m tall a sheep `sheep` m tall is not seen at all, the camera
 * looking down at `pitch` degrees (m).
 */
export function hiddenBehind(high: number, sheep: number, pitch: number): number {
  return Math.max(0, high - sheep) / Math.tan((Math.max(1, Math.min(89, pitch)) * Math.PI) / 180);
}

/** Is the spot inside the fence? */
export function inPen(p: Pen, x: number, z: number): boolean {
  return Math.abs(x - p.x) < p.hx && Math.abs(z - p.z) < p.hz;
}

/** A spot in the field for the n-th sheep put in (spread over it, clear of its fence by `margin`). */
export function spotInPen(p: Pen, n: number, margin: number): { x: number; z: number } {
  const a = n * 2.399963;
  const r = Math.sqrt((n % 97) / 97);
  return { x: p.x + Math.cos(a) * r * (p.hx - margin), z: p.z + Math.sin(a) * r * (p.hz - margin) };
}

/** A rectangle on the floor, from x0 to x1 across and z0 (back) to z1 (front). */
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** A box on the map as a rectangle, grown by `pad` all round. */
export function rectOf(b: { x: number; z: number; hx: number; hz: number }, pad = 0): Rect {
  return { x0: b.x - b.hx - pad, x1: b.x + b.hx + pad, z0: b.z - b.hz - pad, z1: b.z + b.hz + pad };
}

/**
 * The floor a thing reaches over before it, as a rectangle: all that is no further than `reach` m
 * from (x, z) on the side (nx, nz) points to (a half disc), and `pad` m round that.
 */
export function floorBefore(x: number, z: number, nx: number, nz: number, reach: number, pad = 0): Rect {
  // (the half disc's two ends across the way, and as far along x and along z as it goes on the way's side)
  const xs = [x - nz * reach, x + nz * reach];
  const zs = [z + nx * reach, z - nx * reach];
  if (nx >= 0) xs.push(x + reach);
  if (nx <= 0) xs.push(x - reach);
  if (nz >= 0) zs.push(z + reach);
  if (nz <= 0) zs.push(z - reach);
  return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, z0: Math.min(...zs) - pad, z1: Math.max(...zs) + pad };
}

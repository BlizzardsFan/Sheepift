// The little things of the first level that have no model of their own, as a few big smooth shapes
// in plain colours (look 'clay'): a candle, its flame, a party hat. Drawn with the paints of
// ./lump-material.ts. In the same frames as ./level1-puffs.ts.
import { BufferAttribute, BufferGeometry, LatheGeometry, SphereGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPOTS } from '../stations/spots';
import { paintOf } from './lump-material';
import type { Paint } from './lump-material';

export type ClayShape = 'candle' | 'flame' | 'hat';

/** A smooth piece in one paint. */
function piece(g: BufferGeometry, paint: Paint): BufferGeometry {
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  g.setAttribute('puffCrease', new BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('lumpPaint', new BufferAttribute(new Float32Array(n).fill(paintOf(paint)), 1));
  return g.index ? g.toNonIndexed() : g;
}

/** Turned on a lathe: [radius, height] from the bottom up, rounded between. */
const turned = (points: readonly (readonly [number, number])[], paint: Paint, n = 24): BufferGeometry => piece(new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), n), paint);

const ball = (r: number, y: number, paint: Paint, z = 0, tall = 1): BufferGeometry => piece(new SphereGeometry(r, 20, 14).scale(1, tall, 1).translate(0, y, z), paint);

/** A ring from y0 to y1, r0 to r1 wide, its edges rounded. */
function band(y0: number, y1: number, r0: number, r1: number, paint: Paint): BufferGeometry {
  const points: [number, number][] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    // (fat in the middle, drawn in at both edges)
    const fat = 1 + 0.07 * Math.sin(Math.PI * u) - 0.05 * (1 - Math.sin(Math.PI * u)) ** 4;
    points.push([(r0 + (r1 - r0) * u) * fat, y0 + (y1 - y0) * u]);
  }
  return turned(points, paint);
}

function candle(): BufferGeometry[] {
  const h = SPOTS.clay.cake.candle.h;
  const r = 0.056;
  const out: BufferGeometry[] = [];
  const paints: Paint[] = ['cream', 'flame', 'cream', 'flame'];
  paints.forEach((p, i) => out.push(band((i / 4) * h, ((i + 1) / 4) * h, r, r, p)));
  out.push(ball(r * 0.96, h, 'cream', 0, 0.35));
  return out;
}

function flame(): BufferGeometry[] {
  const drop = (s: number, paint: Paint, y: number): BufferGeometry => {
    const points: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      points.push([s * 0.07 * Math.sin(Math.PI * u ** 0.62) * (1 - 0.35 * u), y + s * 0.24 * u]);
    }
    return turned(points, paint, 18);
  };
  return [drop(1, 'flame', 0), drop(0.52, 'glow', 0.014).translate(0, 0, 0.045)];
}

function hat(): BufferGeometry[] {
  const h = 1.15;
  const paints: Paint[] = ['straw', 'cream', 'straw', 'cream'];
  const out: BufferGeometry[] = [];
  paints.forEach((p, i) => {
    const u0 = i / paints.length;
    const u1 = (i + 1) / paints.length;
    out.push(band(u0 * h, u1 * h, 0.48 * (1 - u0 * 0.92), 0.48 * (1 - u1 * 0.92), p));
  });
  out.push(ball(0.17, h + 0.04, 'cocoa'));
  // Its inside, for when it falls off and is seen into: the same cone a little narrower, from its
  // point down to the rim it shares with the outside, so that its faces look inwards.
  // (shut under the knob, which reaches down into the point)
  const top = 0.84;
  const lining: [number, number][] = [[0, top * h]];
  for (let i = 12; i >= 0; i--) {
    const u = (i / 12) * top;
    lining.push([0.48 * (1 - u * 0.92) * 0.95 * (1 - 0.04 * Math.min(1, 6 * u)), u * h]);
  }
  out.push(turned(lining, 'cream'));
  return out;
}

const MADE: Record<ClayShape, () => BufferGeometry[]> = { candle, flame, hat };
const built = new Map<ClayShape, BufferGeometry>();

/** Made the first time it is asked for, then shared. */
export function clayShape(name: ClayShape): BufferGeometry {
  let g = built.get(name);
  if (!g) {
    g = mergeGeometries(MADE[name]()) as BufferGeometry;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    built.set(name, g);
  }
  return g;
}

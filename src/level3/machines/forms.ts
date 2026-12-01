// A few more fat clay shapes for the machines (the floor's own are in ../scene/shapes.ts): a round
// pipe bent along a few points, a spiral stripe round a roller, a closed jar. All smooth-shaded,
// with no colour picture, never thinner than 0.3 m across.
import { CatmullRomCurve3, TubeGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, turned } from '../scene/shapes';

function smooth(g: BufferGeometry): BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const out = mergeVertices(g, 1e-4);
  out.computeVertexNormals();
  return out;
}

/** A round pipe `radius` thick through [x, y, z] points (bent smoothly), its two ends closed with a ball. */
export function pipe(points: readonly (readonly [number, number, number])[], radius: number): BufferGeometry {
  const r = Math.max(0.15, radius);
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  const tube = smooth(new TubeGeometry(curve, Math.max(8, points.length * 10), r, 12, false));
  const caps = [points[0], points[points.length - 1]].map(([x, y, z]) => {
    const b = ball(r, 0);
    b.translate(x, y, z);
    return b;
  });
  const out = mergeGeometries([tube, ...caps], false);
  for (const g of [tube, ...caps]) g.dispose();
  return out;
}

/**
 * A fat stripe wound round the z axis: `radius` out from it, from z0 to z1, `turns` times round,
 * starting at angle `from` (radians), `fat` thick.
 */
export function spiral(radius: number, z0: number, z1: number, turns: number, from: number, fat: number): BufferGeometry {
  const steps = Math.max(12, Math.round(turns * 24));
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const a = from + u * turns * Math.PI * 2;
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius, z0 + (z1 - z0) * u]);
  }
  return pipe(pts, fat / 2);
}

/** A closed round jar standing on the ground: `radius` round, `high` tall, its edges rounded by `round`. */
export function jar(radius: number, high: number, round: number): BufferGeometry {
  const c = Math.min(round, radius * 0.5, high * 0.3);
  return turned([
    [0, 0],
    [radius - c, 0],
    [radius - c * 0.3, c * 0.3],
    [radius, c],
    [radius, high - c],
    [radius - c * 0.3, high - c * 0.3],
    [radius - c, high],
    [0, high],
  ], 28);
}

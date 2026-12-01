// The shapes the floor's things are made of: fat, rounded, a little like clay pressed by hand. A
// band is one thick strip laid along a line on the ground (a belt, a wall, a road); the rest are
// turned shapes (a plate, a post, a tub) and boxes with every edge rounded. Each comes with its
// foot on the ground at the origin; all are smooth-shaded, with no colour picture.
import { BufferAttribute, BufferGeometry, LatheGeometry, Matrix4, Mesh, Vector2 } from 'three';
import type { Material, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { addToScene } from '../../props/add';
import type { Paint, Paints } from './paint';

/** The outline of a band across its line: [across, up] pairs round a rectangle with rounded corners, `half` wide either side, from y0 to y1. */
export function bandOutline(half: number, y0: number, y1: number, round: number, steps = 4): [number, number][] {
  const r = Math.max(0, Math.min(round, half, (y1 - y0) / 2));
  const out: [number, number][] = [];
  // the four corners, round from the bottom left going up
  const corners: [number, number, number][] = [
    [-half + r, y0 + r, Math.PI * 1.5],
    [-half + r, y1 - r, Math.PI],
    [half - r, y1 - r, Math.PI * 0.5],
    [half - r, y0 + r, 0],
  ];
  for (const [cx, cy, from] of corners) {
    for (let k = 0; k <= steps; k++) {
      const a = from - (k / steps) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return out;
}

export interface BandOptions {
  /** The line it lies along: [x, z] points. */
  points: readonly (readonly [number, number])[];
  half: number;
  y0: number;
  y1: number;
  /** How round its long edges are. */
  round: number;
  /** A ring: its last point joins its first. */
  closed?: boolean;
  /**
   * How it ends (an open one): 'drum' rolls over the end as a belt goes round its drum, 'round'
   * is a half circle seen from above, 'flat' is cut straight.
   */
  ends?: 'drum' | 'round' | 'flat';
}

/** One thick strip along a line. */
export function band(o: BandOptions): BufferGeometry {
  const pts = o.points;
  const n = pts.length;
  const outline = bandOutline(o.half, o.y0, o.y1, o.round);
  const m = outline.length;
  const positions: number[] = [];
  const index: number[] = [];
  const midY = (o.y0 + o.y1) / 2;
  let rings = 0;
  /** A ring of the outline at (x, z), the line going along (tx, tz) there: across is scaled by `wide`, the height about the middle by `tall`. */
  const ring = (x: number, z: number, tx: number, tz: number, wide: number, tall: number): void => {
    // across the line: to its right
    const nx = -tz;
    const nz = tx;
    for (const [u, y] of outline) positions.push(x + nx * u * wide, midY + (y - midY) * tall, z + nz * u * wide);
    rings++;
  };
  const dirOf = (i: number, j: number): [number, number] => {
    const dx = pts[j][0] - pts[i][0];
    const dz = pts[j][1] - pts[i][1];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  const capSteps = 5;
  const ends = o.closed ? 'flat' : (o.ends ?? 'flat');
  const [sx, sz] = dirOf(0, 1);
  const [ex, ez] = dirOf(n - 2, n - 1);
  const reach = ends === 'drum' ? (o.y1 - o.y0) / 2 : o.half;
  const cap = (x: number, z: number, tx: number, tz: number, k: number, way: number): void => {
    const a = (k / capSteps) * (Math.PI / 2);
    const out = Math.sin(a) * reach * way;
    // (never quite to nothing: the last ring is a thin line, closed below)
    const thin = Math.max(Math.cos(a), 0.02);
    ring(x + tx * out, z + tz * out, tx, tz, ends === 'round' ? thin : 1, ends === 'drum' ? thin : 1);
  };
  if (ends !== 'flat') for (let k = capSteps; k >= 1; k--) cap(pts[0][0], pts[0][1], sx, sz, k, -1);
  for (let i = 0; i < n; i++) {
    const before = o.closed ? (i + n - 1) % n : Math.max(0, i - 1);
    const after = o.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const [ax, az] = before === i ? dirOf(i, after) : dirOf(before, i);
    const [bx, bz] = after === i ? dirOf(before, i) : dirOf(i, after);
    let tx = ax + bx;
    let tz = az + bz;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    // (wider at a corner, so the strip keeps its width either side of it)
    const mitre = 1 / Math.max(0.5, tx * ax + tz * az);
    ring(pts[i][0], pts[i][1], tx, tz, mitre, 1);
  }
  if (ends !== 'flat') for (let k = 1; k <= capSteps; k++) cap(pts[n - 1][0], pts[n - 1][1], ex, ez, k, 1);
  const joins = o.closed ? rings : rings - 1;
  for (let r = 0; r < joins; r++) {
    const a = r * m;
    const b = ((r + 1) % rings) * m;
    for (let k = 0; k < m; k++) {
      const k2 = (k + 1) % m;
      index.push(a + k, a + k2, b + k, a + k2, b + k2, b + k);
    }
  }
  if (!o.closed) {
    // the two ends, closed with a fan
    for (const [r, flip] of [
      [0, false],
      [rings - 1, true],
    ] as const) {
      const a = r * m;
      for (let k = 1; k < m - 1; k++) index.push(a, flip ? a + k + 1 : a + k, flip ? a + k : a + k + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A box with every edge rounded, standing on the ground. */
export function block(w: number, h: number, d: number, round: number): BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 4, Math.min(round, w / 2, h / 2, d / 2));
  g.translate(0, h / 2, 0);
  return smooth(g);
}

/** A shape turned round the up axis from an outline of [radius, height] pairs (bottom first). */
export function turned(outline: readonly (readonly [number, number])[], segments = 28): BufferGeometry {
  return smooth(new LatheGeometry(outline.map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), segments));
}

/** A quarter circle of an outline: from angle a0 to a1 (radians, 0 = outwards, + = up) round (cr, cy). */
function arc(cr: number, cy: number, r: number, a0: number, a1: number, steps = 5): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const a = a0 + ((a1 - a0) * k) / steps;
    return [cr + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });
}

/** A flat round plate with a fat rounded rim. */
export function plate(radius: number, thick: number): BufferGeometry {
  const r = thick / 2;
  return turned([[0, 0], ...arc(radius - r, r, r, -Math.PI / 2, Math.PI / 2, 6), [0, thick]]);
}

/** A shallow round dish: a plate with a fat raised rim, its floor `dip` lower than the rim's top. */
export function dish(radius: number, thick: number, dip: number): BufferGeometry {
  const r = thick / 2;
  const rim = Math.min(radius * 0.22, 3 * r);
  return turned([[0, 0], ...arc(radius - r, r, r, -Math.PI / 2, Math.PI / 2, 6), [radius - rim * 0.6, thick], [radius - rim, thick - dip], [0, thick - dip]]);
}

/** A squat can: a short round drum with its edges taken off. */
export function drum(radius: number, high: number): BufferGeometry {
  const c = Math.min(radius, high) * 0.22;
  return turned([[0, 0], [radius - c, 0], [radius, c], [radius, high - c], [radius - c, high], [0, high]], 18);
}

/** A fat round post with a domed top. */
export function post(radius: number, height: number): BufferGeometry {
  const r = Math.min(radius, height) * 0.6;
  const foot = Math.min(radius * 0.25, height / 4);
  return turned([[0, 0], ...arc(radius - foot, foot, foot, -Math.PI / 2, 0, 3), ...arc(radius - r, height - r, r, 0, Math.PI / 2, 5), [0, height]]);
}

/** A ball sitting at height y. */
export function ball(radius: number, y: number): BufferGeometry {
  return turned(arc(0, y, radius, -Math.PI / 2, Math.PI / 2, 10), 20);
}

/** A fat hoop lying flat at height y: `fat` thick, its middle line `radius` out. */
export function hoop(radius: number, fat: number, y: number): BufferGeometry {
  return turned(arc(radius, y, fat / 2, -Math.PI, Math.PI, 12), 36);
}

/** A round tub: a floor `floor` thick and a fat wall with a rounded rim, `high` in all. */
export function tub(outer: number, wall: number, high: number, floor: number): BufferGeometry {
  const r = wall / 2;
  const foot = Math.min(0.25, high / 4);
  return turned([
    [0, 0],
    ...arc(outer - foot, foot, foot, -Math.PI / 2, 0, 3),
    ...arc(outer - r, high - r, r, 0, Math.PI, 8),
    [outer - wall, floor + 0.08],
    [outer - wall - 0.08, floor],
    [0, floor],
  ], 36);
}

/** Shaded as one soft lump: its corners' normals joined, no colour picture. */
function smooth(g: BufferGeometry): BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const out = mergeVertices(g, 1e-4);
  out.computeVertexNormals();
  return out;
}

/** Things of the same paint gathered into one mesh each. */
export interface Kit {
  /** Put a shape in, moved by `at` (it is changed in place). */
  add(paint: Paint, shape: BufferGeometry, at?: Matrix4): void;
  /** Build the meshes under `parent`. */
  build(parent: Object3D, name: string): void;
}

export function createKit(paints: Paints): Kit {
  const parts = new Map<Paint, BufferGeometry[]>();
  return {
    add(paint, shape, at) {
      const g = shape.index ? shape : mergeVertices(shape);
      if (at) g.applyMatrix4(at);
      g.deleteAttribute('uv');
      const list = parts.get(paint) ?? [];
      list.push(g);
      parts.set(paint, list);
    },
    build(parent, name) {
      for (const [paint, list] of parts) {
        const merged = mergeGeometries(list, false);
        if (!merged) continue;
        const mesh = new Mesh(merged, paints.of(paint) as Material);
        mesh.name = `${name}-${paint}`;
        addToScene(parent, mesh, { cast: true, receive: true });
        for (const g of list) g.dispose();
      }
      parts.clear();
    },
  };
}

/** A move to (x, y, z), turned `turn` about the up axis. */
export function placed(x: number, y: number, z: number, turn = 0): Matrix4 {
  return new Matrix4().makeRotationY(turn).setPosition(x, y, z);
}

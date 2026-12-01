// The field's fence as drawn without its model, in a soft light grey with few faces and hard edges:
// square posts with a pyramid cap, two rails between. Only plain shapes; the sheep's map is
// elsewhere (./layout.ts), this only draws.
import { BoxGeometry, BufferGeometry, ConeGeometry, Mesh } from 'three';
import type { Material, Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Pen } from './layout';

/** Non-indexed with one normal per face, so each face takes one flat tone. */
function flat(g: BufferGeometry): BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  n.computeVertexNormals();
  return n;
}

/** A unit box (1 x 1 x 1, its middle at 0). */
const box = (): BufferGeometry => flat(new BoxGeometry(1, 1, 1));
/** A four-sided pyramid on a 1 x 1 base, 1 high, the base at y = 0. */
const pyramid = (): BufferGeometry => flat(new ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0));

/** How a fence is made: posts `post` m across and `top` high with a pyramid cap `cap` high, at most `space` apart; rails `rail` high and `deep` thick at the heights in `rails`; gaps 2 * `half` wide. */
interface FenceLook {
  top: number;
  half: number;
  post: number;
  cap: number;
  space: number;
  rail: number;
  deep: number;
  rails: number[];
}

/** The fence's look from tune, `top` m high. */
function fenceLook(tune: Tune, top: number): FenceLook {
  const num = (k: string): number => tune.get(`level2.${k}` as 'level2.top');
  return {
    top,
    // (no gaps in the one fence)
    half: 0,
    post: num('fencePost'),
    cap: num('fenceCap'),
    space: Math.max(0.3, num('fenceSpace')),
    rail: num('fenceRail'),
    deep: num('fenceRailDeep'),
    rails: [num('fenceRailLow'), num('fenceRailHigh')].map((k) => k * top),
  };
}

/** A straight run of fence: from (sx, sz) `long` m along (dx, dz) (along x or along z), with a gap round each spot in `gaps` (metres along it). */
interface FenceWall {
  sx: number;
  sz: number;
  dx: number;
  dz: number;
  long: number;
  gaps?: number[];
}

/** Posts with caps and two rails along each wall, as one geometry (a post where two walls meet only once). */
function fenceGeometry(walls: readonly FenceWall[], f: FenceLook): BufferGeometry {
  const unit = box();
  const cap = pyramid();
  const bits: BufferGeometry[] = [];
  const corners = new Set<string>();
  const addPost = (x: number, z: number): void => {
    const k = `${x.toFixed(3)},${z.toFixed(3)}`;
    if (corners.has(k)) return;
    corners.add(k);
    bits.push(unit.clone().scale(f.post, f.top, f.post).translate(x, f.top / 2, z));
    if (f.cap > 0) bits.push(cap.clone().scale(f.post, f.cap, f.post).translate(x, f.top, z));
  };
  for (const s of walls) {
    if (s.long <= 1e-6) continue;
    const gaps = [...(s.gaps ?? [])].sort((a, b) => a - b);
    const runs: { a: number; b: number; postA: boolean; postB: boolean }[] = [];
    let from = 0;
    let postFrom = true;
    for (const t of gaps) {
      if (t - f.half > from) runs.push({ a: from, b: t - f.half, postA: postFrom, postB: false });
      from = Math.max(from, t + f.half);
      postFrom = false;
    }
    if (from < s.long) runs.push({ a: from, b: s.long, postA: postFrom, postB: true });
    for (const r of runs) {
      const n = Math.max(1, Math.ceil((r.b - r.a) / f.space - 1e-6));
      const step = (r.b - r.a) / n;
      for (let k = 0; k <= n; k++) {
        const t = r.a + k * step;
        const x = s.sx + s.dx * t;
        const z = s.sz + s.dz * t;
        if ((k > 0 && k < n) || (k === 0 && r.postA) || (k === n && r.postB)) addPost(x, z);
        if (k === n) continue;
        const mx = x + s.dx * (step / 2);
        const mz = z + s.dz * (step / 2);
        for (const y of f.rails) bits.push(unit.clone().scale(Math.abs(s.dx) * step + Math.abs(s.dz) * f.deep, f.rail, Math.abs(s.dz) * step + Math.abs(s.dx) * f.deep).translate(mx, y, mz));
      }
    }
  }
  const out = bits.length > 0 ? mergeGeometries(bits) : new BufferGeometry();
  for (const b of bits) b.dispose();
  unit.dispose();
  cap.dispose();
  return out;
}

export interface PenView {
  step(): void;
}

export interface PenParts {
  /** The field the fence goes round. */
  pen: () => Pen;
  /** While this is true nothing is drawn (the fence's model is shown instead, ./props-view.ts). */
  bare?: () => boolean;
}

export function buildPenView(tune: Tune, root: Object3D, parts: PenParts): PenView {
  const get = (k: string): string => tune.get(`level2.${k}` as 'level2.penLight') as string;
  const num = (k: string): number => tune.get(`level2.${k}` as 'level2.top');
  const toon = (part: string): Material =>
    createToon(tune, { ...PLAIN_LOOK, light: get(`${part}Light`), mid: get(`${part}Mid`), dark: get(`${part}Dark`) }).material;
  const penMat = toon('pen');
  const mesh = (g: BufferGeometry, m: Material, parent: Object3D, cast = true): Mesh => {
    const x = new Mesh(g, m);
    addToScene(parent, x, { cast });
    return x;
  };

  // ----- the fence: one mesh, made again only when the field or the fence's look changes
  const fence = mesh(new BufferGeometry(), penMat, root);
  let fenceKey = '';
  const layFence = (): void => {
    const p = parts.pen();
    const look = fenceLook(tune, num('top'));
    const key = JSON.stringify([p, look]);
    if (key === fenceKey) return;
    fenceKey = key;
    // each side: where it starts, the way it runs, how long it is
    const walls: FenceWall[] = [
      { sx: p.x - p.hx, sz: p.z - p.hz, dx: 0, dz: 1, long: 2 * p.hz },
      { sx: p.x + p.hx, sz: p.z - p.hz, dx: 0, dz: 1, long: 2 * p.hz },
      { sx: p.x - p.hx, sz: p.z - p.hz, dx: 1, dz: 0, long: 2 * p.hx },
      { sx: p.x - p.hx, sz: p.z + p.hz, dx: 1, dz: 0, long: 2 * p.hx },
    ];
    const old = fence.geometry;
    fence.geometry = fenceGeometry(walls, look);
    old.dispose();
  };

  return {
    step() {
      const bare = parts.bare?.() ?? false;
      fence.visible = !bare;
      if (!bare) layFence();
    },
  };
}

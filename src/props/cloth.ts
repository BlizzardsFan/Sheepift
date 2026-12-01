// A cloth laid over something big: our smooth lumps melted into one (a big one, a few on top, a ring
// of folds down at the hem that stand a little in the grass), in the three toon colours. It pushes,
// shakes, is pulled up to a peak, and flies off as a sheet that flaps. One mesh, moved on the CPU
// while it is seen. clothShape() is plain numbers.
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh } from 'three';
import type { Tune } from '../config/tune';
import { mulberry32 } from '../world/layout';
import { createToon, PLAIN_LOOK } from './toon';
import type { Toon } from './toon';

const RINGS = 30;
const SEGS = 72;
/** The rays the shape is found with start here, and go down to this far from straight up (radians). */
const MIDDLE = 0.8;
const DOWN = 2.12;

export interface ClothShape {
  /** xyz per point: the top first, then ring after ring. */
  positions: Float32Array;
  /** 0 at the top .. 1 at the hem, and the way round (radians), per point. */
  along: Float32Array;
  around: Float32Array;
  indices: Uint32Array;
  /** Half its width and its height. */
  half: number;
  height: number;
}

interface Lump {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

/** The surface, about 3 across and 2 high: the hem a little under 0. */
export function clothShape(seed = 11): ClothShape {
  const rand = mulberry32(seed);
  const lumps: Lump[] = [
    { x: 0, y: 0.85, z: 0, rx: 1.16, ry: 1.2, rz: 1.02 },
    // (what is under it: one high, a lower one beside it, something sticking out in front)
    { x: -0.38, y: 1.86, z: -0.1, rx: 0.55, ry: 0.62, rz: 0.52 },
    { x: 0.56, y: 1.48, z: 0.04, rx: 0.5, ry: 0.54, rz: 0.5 },
    { x: 0.0, y: 1.22, z: 0.66, rx: 0.5, ry: 0.5, rz: 0.4 },
  ];
  // The folds: upright, from under the top down to the ground, spread a little at the foot.
  const folds = 14;
  for (let i = 0; i < folds; i++) {
    const a = ((i + 0.36 * (rand() - 0.5)) / folds) * Math.PI * 2;
    const far = 1.04 + 0.1 * rand();
    const size = 0.2 + 0.06 * rand();
    const tall = 0.82 + 0.3 * rand();
    lumps.push({ x: Math.cos(a) * far * 1.12, y: tall * 0.42, z: Math.sin(a) * far, rx: size, ry: tall, rz: size });
    lumps.push({ x: Math.cos(a) * (far + 0.13) * 1.12, y: 0.0, z: Math.sin(a) * (far + 0.13), rx: size * 1.15, ry: 0.4, rz: size * 1.15 });
  }
  const melt = 0.2;
  const dist = (x: number, y: number, z: number): number => {
    let d = Infinity;
    for (const l of lumps) {
      const q = Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry, (z - l.z) / l.rz);
      const g = Math.hypot((x - l.x) / (l.rx * l.rx), (y - l.y) / (l.ry * l.ry), (z - l.z) / (l.rz * l.rz));
      const e = g > 1e-6 ? (q * (q - 1)) / g : -Math.min(l.rx, l.ry, l.rz);
      const h = Math.max(melt - Math.abs(d - e), 0) / melt;
      d = d === Infinity ? e : Math.min(d, e) - h * h * melt * 0.25;
    }
    return d;
  };
  const count = 1 + RINGS * SEGS;
  const positions = new Float32Array(count * 3);
  const along = new Float32Array(count);
  const around = new Float32Array(count);
  const put = (i: number, s: number, a: number): void => {
    const p = DOWN * s;
    const dx = Math.sin(p) * Math.cos(a);
    const dy = Math.cos(p);
    const dz = Math.sin(p) * Math.sin(a);
    // Inwards from outside: the outermost surface.
    let r = 3.6;
    for (let k = 0; k < 140; k++) {
      const d = dist(dx * r, MIDDLE + dy * r, dz * r);
      if (d < 0.002) break;
      r -= Math.max(0.002, d * 0.8);
      if (r < 0.1) break;
    }
    positions[i * 3] = dx * r;
    positions[i * 3 + 1] = MIDDLE + dy * r;
    positions[i * 3 + 2] = dz * r;
    along[i] = s;
    around[i] = a;
  };
  put(0, 0, 0);
  // (closer rings on top, where the lumps are small)
  for (let r = 0; r < RINGS; r++) for (let c = 0; c < SEGS; c++) put(1 + r * SEGS + c, ((r + 1) / RINGS) ** 0.95, (c / SEGS) * Math.PI * 2);
  const tris: number[] = [];
  for (let c = 0; c < SEGS; c++) tris.push(0, 1 + ((c + 1) % SEGS), 1 + c);
  for (let r = 0; r + 1 < RINGS; r++)
    for (let c = 0; c < SEGS; c++) {
      const a = 1 + r * SEGS + c;
      const b = 1 + r * SEGS + ((c + 1) % SEGS);
      tris.push(a, b, a + SEGS, b, b + SEGS, a + SEGS);
    }
  let half = 0;
  let height = 0;
  for (let i = 0; i < count; i++) {
    half = Math.max(half, Math.abs(positions[i * 3]));
    height = Math.max(height, positions[i * 3 + 1]);
  }
  return { positions, along, around, indices: new Uint32Array(tris), half, height };
}

/** How it is drawn now. */
export interface ClothForm {
  /** Seconds, for what goes on by itself. */
  time: number;
  /** Something under it pushes: how hard (shares of its size), and which way round (radians). */
  push: number;
  pushWay: number;
  /** Swollen by this share; trembling by this much (metres). */
  swell: number;
  shake: number;
  /** Pulled up by this (metres) at its top, its peak leaning (metres). */
  pull: number;
  leanX: number;
  leanZ: number;
  /** 0 lying over it .. 1 a sheet in the air. */
  sheet: number;
}

export interface Cloth {
  readonly mesh: Mesh;
  readonly shape: ClothShape;
  write(form: ClothForm): void;
  look(): void;
}

export function buildCloth(tune: Tune): Cloth {
  const shape = clothShape();
  const { positions: base, along, around } = shape;
  const n = along.length;
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(base), 3);
  position.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  const unit = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    unit[i * 3] = base[i * 3] / shape.half;
    unit[i * 3 + 1] = (2 * base[i * 3 + 1]) / shape.height - 1;
    unit[i * 3 + 2] = base[i * 3 + 2] / shape.half;
  }
  geometry.setAttribute('puffUnit', new BufferAttribute(unit, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(new Float32Array(n), 1));
  geometry.setIndex(new BufferAttribute(shape.indices, 1));
  geometry.computeVertexNormals();
  const colours = (): { light: string; mid: string; dark: string; under: number } => ({
    light: tune.get('burst.clothLight'),
    mid: tune.get('burst.clothMid'),
    dark: tune.get('burst.clothDark'),
    under: tune.get('burst.clothUnder'),
  });
  const toon: Toon = createToon(tune, { ...PLAIN_LOOK, ...colours(), underFrom: -0.9, underTo: 0.5 });
  toon.material.side = DoubleSide;
  const mesh = new Mesh(geometry, toon.material);
  mesh.name = 'level1-cloth';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    shape,
    look: () => toon.set(colours()),
    write(f) {
      const out = position.array as Float32Array;
      const t = f.time;
      const pc = Math.cos(f.pushWay);
      const ps = Math.sin(f.pushWay);
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        let x = base[j];
        let y = base[j + 1];
        let z = base[j + 2];
        const s = along[i];
        const a = around[i];
        const free = Math.min(1, Math.max(0, y / shape.height));
        // Pushed from inside: a round bump on one side, and the whole of it up a bit.
        if (f.push !== 0) {
          const d = Math.hypot(x - 0.7 * pc, y - 0.95, z - 0.7 * ps);
          const bump = Math.exp(-(d * d) / 0.42) * f.push;
          x += pc * bump * 0.55;
          z += ps * bump * 0.55;
          y += bump * 0.45 + 0.1 * f.push * free;
        }
        if (f.swell !== 0) {
          const k = 1 + f.swell * Math.sin(Math.PI * Math.min(1, 0.25 + free));
          x *= k;
          z *= k;
          y *= 1 + f.swell * 0.8;
        }
        if (f.shake !== 0) {
          x += f.shake * free * Math.sin(t * 46 + y * 3 + a);
          z += f.shake * 0.7 * free * Math.sin(t * 39 + a * 2);
          y += f.shake * 0.6 * Math.sin(t * 43 + 4 * x) * free;
        }
        if (f.pull !== 0) {
          // Drawn up to a peak: the top goes all the way, the sides are drawn in to it, the hem comes up last.
          const top = Math.max(0, 1 - s) ** 1.6;
          const all = Math.min(1, f.pull / 1.6);
          const tight = 1 - 0.34 * all * (1 - top) * Math.sin(Math.PI * Math.min(1, s * 1.1));
          x = x * tight + f.leanX * top;
          z = z * tight + f.leanZ * top;
          y += f.pull * (top + 0.16 * all * (1 - top));
        }
        if (f.sheet > 0) {
          // A square of cloth: straight edges, four corners that trail and turn over, folds running
          // across it on the slant, deeper towards the edges.
          const ca = Math.abs(Math.cos(a));
          const sa = Math.abs(Math.sin(a));
          const edge = 1 / Math.max(ca, sa);
          const r = 1.75 * s * (1 + (edge - 1) * 0.92);
          let sx = r * Math.cos(a) * 1.2;
          let sz = r * Math.sin(a);
          const corner = Math.max(0, edge - 1.12) * 3.4 * s * s;
          const deep = 0.12 + 0.5 * s;
          const slant = 2.5 * sx + 1.5 * sz;
          let sy = 0.5 + deep * (0.46 * Math.sin(slant - 10 * t) + 0.2 * Math.sin(1.9 * slant - 15 * t + 1.3) + 0.22 * Math.sin(3.1 * sz - 1.3 * sx + 8 * t));
          // the side it is dragged by hangs back, the corners flip over one after the other
          sy -= 0.16 * sx * Math.abs(sx);
          const flip = corner * (0.75 + 0.6 * Math.sin(6.5 * t + 3 * a));
          sy += flip;
          sx *= 1 - 0.28 * Math.min(1, flip);
          sz *= 1 - 0.28 * Math.min(1, flip);
          x += (sx - x) * f.sheet;
          y += (sy - y) * f.sheet;
          z += (sz - z) * f.sheet;
        }
        out[j] = x;
        out[j + 1] = y;
        out[j + 2] = z;
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

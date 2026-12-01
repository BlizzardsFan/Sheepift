// The small paper things that fly about the first level's things: hearts (from a chimney), confetti,
// crumbs, and the thin smoke of a candle. One instanced mesh per shape, made the first time
// something is thrown; nothing here goes on by itself.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, ShapeGeometry, SphereGeometry, Vector3 } from 'three';
import type { Camera, Material, Object3D } from 'three';
import { addToScene } from '../props/add';
import { heartShape } from '../props/level1-models';
import { mulberry32 } from '../world/layout';

const MOST = 320;

type Kind = 'heart' | 'paper' | 'crumb' | 'smoke' | 'wool';

interface Bit {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  size: number;
  age: number;
  life: number;
  delay: number;
  ax: number;
  ay: number;
  turn: number;
  spin: number;
  colour: Color;
  floor: number;
}

export interface Bits {
  /** Hearts out of (x, y, z), up and to one side, `n` of them one after another over `over` seconds. */
  hearts(x: number, y: number, z: number, n: number, over: number, size: number, seed: number): void;
  /** Confetti all round (x, y, z). */
  confetti(x: number, y: number, z: number, n: number, reach: number, seed: number): void;
  crumbs(x: number, y: number, z: number, n: number, size: number, seed: number): void;
  /** One curl of smoke going up. */
  smoke(x: number, y: number, z: number, size: number, seed: number): void;
  /** A breath blown from a to b: little white balls. */
  breath(ax: number, ay: number, az: number, bx: number, by: number, bz: number, size: number, seed: number): void;
  /** Tufts of wool thrown out all round. */
  wool(x: number, y: number, z: number, n: number, reach: number, size: number, seed: number): void;
  step(dt: number): void;
  readonly count: number;
}

// (straw, wood, cream and the meadow's small flowers; pink is for hearts)
const PAPER = ['#ebc985', '#b98d68', '#fdf2df', '#f0c57c', '#97a6d6', '#d9b27c'];
const HEARTS = ['#e58d9b', '#eba3a7', '#f0bab4', '#db7f91'];
const CRUMBS = ['#f3dcab', '#e3c08c', '#c49a70', '#fdf2df'];

/** A heart cut out of paper: white paper with the coloured heart on it. */
function paperHeart(): BufferGeometry {
  const inner = new ShapeGeometry(heartShape(), 10);
  const outer = inner.clone().scale(1.3, 1.28, 1).translate(0, -0.015, -0.02);
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  for (const [g, white] of [
    [outer, true],
    [inner, false],
  ] as const) {
    const base = pos.length / 3;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      // (the instance's colour is multiplied in: over 1 on the rim, so it stays near white)
      col.push(...(white ? [1.25, 3.2, 2.5] : [1, 1, 1]));
    }
    for (let i = 0; i < g.index!.count; i++) index.push(base + g.index!.getX(i));
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  out.setIndex(index);
  return out;
}

export function buildBits(parent: Object3D, camera: Camera, woolMaterial: () => Material): Bits {
  const bits: Bit[] = [];
  const meshes = new Map<Kind, InstancedMesh>();
  const build = (): void => {
    if (meshes.size > 0) return;
    const shapes: Record<Kind, BufferGeometry> = { heart: paperHeart(), paper: new PlaneGeometry(1, 0.55), crumb: new IcosahedronGeometry(0.6, 2), smoke: new SphereGeometry(1, 10, 8), wool: new IcosahedronGeometry(1, 2) };
    for (const kind of Object.keys(shapes) as Kind[]) {
      const material = kind === 'wool' ? woolMaterial() : new MeshBasicMaterial({ side: DoubleSide, vertexColors: kind === 'heart' });
      if (kind === 'smoke') {
        material.transparent = true;
        material.opacity = 0.75;
        material.depthWrite = false;
      }
      const mesh = new InstancedMesh(shapes[kind], material, MOST);
      mesh.name = `level1-bits-${kind}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MOST * 3).fill(1), 3);
      mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      addToScene(parent, mesh, { cast: false });
      meshes.set(kind, mesh);
    }
  };
  const add = (b: Partial<Bit> & Pick<Bit, 'kind' | 'x' | 'y' | 'z'>): void => {
    build();
    if (bits.length >= MOST) bits.shift();
    bits.push({ vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, size: 0.2, age: 0, life: 1, delay: 0, ax: 0, ay: 0, turn: 0, spin: 0, colour: new Color('#ffffff'), floor: 0.03, ...b });
  };
  const pick = (list: readonly string[], r: number): Color => new Color(list[Math.min(list.length - 1, Math.floor(r * list.length))]);

  const m4 = new Matrix4();
  const q = new Quaternion();
  const spin = new Quaternion();
  const axis = new Vector3();
  const pos = new Vector3();
  const scl = new Vector3();

  return {
    get count() {
      return bits.length;
    },
    hearts(x, y, z, n, over, size, seed) {
      const rand = mulberry32(seed >>> 0);
      for (let i = 0; i < n; i++) {
        add({ kind: 'heart', x: x + (rand() - 0.5) * 0.3, y, z: z + 0.1, vx: 1.2 + rand() * 2.6 + i * 0.18, vy: 2.2 + rand() * 1.8, vz: (rand() - 0.5) * 0.8, gravity: -0.9, drag: 1.3, size: size * (0.55 + rand() * 0.75), life: 1.2 + rand() * 0.5, delay: (i / Math.max(1, n)) * over, turn: (rand() - 0.5) * 0.7, spin: (rand() - 0.5) * 1.6, colour: pick(HEARTS, rand()) });
      }
    },
    confetti(x, y, z, n, reach, seed) {
      const rand = mulberry32(seed >>> 0);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand() * 0.6;
        const out = reach * (2.6 + rand() * 4.6);
        add({ kind: 'paper', x, y, z, vx: Math.cos(a) * out, vy: reach * (3.5 + rand() * 6), vz: Math.sin(a) * out * 0.7, gravity: 9, drag: 2.4, size: 0.3 + rand() * 0.2, life: 1.5 + rand() * 0.9, ax: rand(), ay: rand(), turn: rand() * 6, spin: (rand() - 0.5) * 22, colour: pick(PAPER, rand()) });
      }
    },
    crumbs(x, y, z, n, size, seed) {
      const rand = mulberry32(seed >>> 0);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const out = 1.2 + rand() * 1.8;
        add({ kind: 'crumb', x, y, z, vx: Math.cos(a) * out, vy: 2.2 + rand() * 2.6, vz: Math.sin(a) * out * 0.8, gravity: 13, drag: 0.6, size: size * (0.6 + rand() * 0.8), life: 0.75 + rand() * 0.4, ax: rand(), ay: rand(), turn: rand() * 6, spin: (rand() - 0.5) * 16, colour: pick(CRUMBS, rand()) });
      }
    },
    smoke(x, y, z, size, seed) {
      const rand = mulberry32(seed >>> 0);
      for (let i = 0; i < 7; i++) add({ kind: 'smoke', x: x + (rand() - 0.5) * 0.05, y, z, vx: Math.sin(i * 1.3) * 0.4, vy: 1.25 + 0.1 * i, vz: 0, drag: 0.9, size: size * (0.55 + 0.1 * i), life: 0.8 + 0.06 * i, delay: i * 0.055, colour: new Color('#cfc9d6'), floor: -10 });
    },
    breath(ax, ay, az, bx, by, bz, size, seed) {
      const rand = mulberry32(seed >>> 0);
      const T = 0.2;
      for (let i = 0; i < 9; i++) {
        const s = 1.1 + rand() * 0.5;
        add({ kind: 'smoke', x: ax, y: ay, z: az, vx: ((bx - ax) / T) * s * (0.8 + rand() * 0.4), vy: ((by - ay) / T) * s + (rand() - 0.5) * 2.4, vz: ((bz - az) / T) * s + (rand() - 0.5) * 2.4, drag: 2.5, size: size * (0.4 + rand() * 0.5), life: 0.26 + rand() * 0.12, delay: i * 0.012, colour: new Color('#ffffff'), floor: -10 });
      }
    },
    wool(x, y, z, n, reach, size, seed) {
      const rand = mulberry32(seed >>> 0);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand() * 0.7;
        const out = reach * (0.7 + rand() * 0.6);
        add({ kind: 'wool', x: x + Math.cos(a) * 0.4, y: y + (rand() - 0.5) * 0.5, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * out, vy: reach * (rand() * 0.9 - 0.1), vz: Math.sin(a) * out * 0.8, gravity: 9, drag: 4, size: size * (0.5 + rand() * 0.7), life: 0.34 + rand() * 0.2 });
      }
    },
    step(dt) {
      if (meshes.size === 0) return;
      const n: Record<Kind, number> = { heart: 0, paper: 0, crumb: 0, smoke: 0, wool: 0 };
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.age += dt;
        const t = b.age - b.delay;
        if (t >= b.life) {
          bits.splice(i, 1);
          continue;
        }
        if (t < 0) continue;
        const drag = Math.exp(-b.drag * dt);
        b.vx *= drag;
        b.vz *= drag;
        b.vy = (b.vy - b.gravity * dt) * drag;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y += b.vy * dt;
        if (b.y < b.floor) {
          b.y = b.floor;
          b.vy = b.kind === 'crumb' || b.kind === 'wool' ? -b.vy * 0.35 : 0;
          b.vx *= 0.5;
          b.vz *= 0.5;
          b.spin *= 0.4;
        }
        b.turn += b.spin * dt;
        const u = t / b.life;
        const s = b.size * (b.kind === 'smoke' ? Math.min(1, t / 0.08) * (1 - u * u) : Math.min(1, 0.4 + t / 0.06) * (b.kind === 'wool' ? 1 - u * u : u < 0.7 ? 1 : 1 - ((u - 0.7) / 0.3) ** 2));
        if (b.kind === 'heart') {
          q.copy(camera.quaternion).multiply(spin.setFromAxisAngle(axis.set(0, 0, 1), b.turn + 0.2 * Math.sin(t * 5 + b.delay * 9)));
          scl.setScalar(s);
        } else {
          q.setFromAxisAngle(axis.set(b.ax - 0.5, b.ay - 0.5, 0.35).normalize(), b.turn);
          scl.setScalar(s);
        }
        const mesh = meshes.get(b.kind)!;
        const k = n[b.kind]++;
        mesh.setMatrixAt(k, m4.compose(pos.set(b.x, b.y, b.z), q, scl));
        mesh.setColorAt(k, b.colour);
      }
      for (const [kind, mesh] of meshes) {
        mesh.count = n[kind];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    },
  };
}

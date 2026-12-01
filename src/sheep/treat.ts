// The bite you can see (a tug, src/sheep/anim.ts) throws something from the mouth: on plain
// grass a few crumbs of grass hop up and fall back (tune sheepLook.crumb*); on grass better than
// grade 1, with tune reward.mode other than 'off', a few little bits in that grade's colour pop
// out and float up over its head, fading (tune reward.treat*). The bits are the loose wool puffs'
// shape (src/wool/look.ts) in the toon shading.
import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon } from '../props/toon';
import type { Toon } from '../props/toon';
import { woolLook, woolPuffGeometry } from '../wool/look';
import { mulberry32 } from '../world/layout';
import type { SheepParams } from './params';
import { mouthOf } from './sim';
import type { Sheep } from './sim';

/** Bits in the air at most, per grade. */
const POOL = 64;
/** Grades that have a colour (2 .. 4); the first pool (index 0) is the plain crumbs. */
const GRADES = [2, 3, 4] as const;
/** Gravity on a crumb, m/s^2 (it hops and falls back, a little floaty). */
const CRUMB_FALL = 9;
/** Height of a grazing sheep's mouth above the ground, metres per unit of size (by eye from the 48 deg camera). */
const MOUTH_Y = 0.32;

interface Bit {
  x: number;
  y: number;
  z: number;
  /** Drift sideways over its life, metres. */
  dx: number;
  dz: number;
  rise: number;
  size: number;
  age: number;
  life: number;
  delay: number;
  spin: number;
  /** A crumb hops up and falls back; a treat floats up. */
  hop: boolean;
}

export interface Treats {
  /** Follow the flock: new bits for every tug (tugsOf(id) going up), and move the ones in the air. */
  step(flock: readonly Readonly<Sheep>[], p: SheepParams, dt: number, tugsOf: (id: number) => number): void;
  /** Bits in the air now. */
  readonly count: number;
  /** Treats shown so far (one per tug on better grass), and tugs that threw crumbs. */
  readonly shown: number;
  readonly crumbs: number;
}

/** Our pop on the scale of one bit: 1 + amount * sin(50.8 t) * decay^3. */
function popScale(t: number, time: number, amount: number): number {
  if (!(t >= 0) || !(t < time)) return 1;
  const d = 1 - t / time;
  return 1 + amount * Math.sin(50.8 * t) * d * d * d;
}

/** A darker, less bright copy of a colour, for the toon's middle and shade. */
function shade(hex: string, k: number): string {
  const c = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * (0.9 + 0.1 * k)), hsl.l * k);
  return `#${c.getHexString()}`;
}

export function buildTreats(parent: Object3D, tune: Tune): Treats {
  const group = new Group();
  group.name = 'treats';
  addToScene(parent, group, { cast: false });

  // The crumbs' numbers: the second sheep has its own (tune sheepLook2.crumb*).
  const crumb = <K extends 'crumbBits' | 'crumbSize' | 'crumbHop' | 'crumbSpread' | 'crumbLife'>(key: K): number =>
    tune.get(`${tune.get('sheepLook2.on') ? 'sheepLook2' : 'sheepLook'}.${key}` as 'sheepLook.crumbBits');
  const crumbColor = (): string => tune.get(tune.get('sheepLook2.on') ? 'sheepLook2.crumbColor' : 'sheepLook.crumbColor');
  const geometry = woolPuffGeometry(tune, 1);
  const looks = (g: number): { light: string; mid: string; dark: string } => {
    const light = g === 1 ? crumbColor() : tune.get(`reward.treat${g}` as 'reward.treat2');
    return { light, mid: shade(light, 0.86), dark: shade(light, 0.66) };
  };
  const toons: Toon[] = [];
  const meshes: InstancedMesh[] = [];
  const bits: Bit[][] = [];
  for (const g of [1, ...GRADES]) {
    const toon = createToon(tune, { ...woolLook(tune), ...looks(g) });
    const mesh = new InstancedMesh(geometry, toon.material, POOL);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    addToScene(group, mesh, { cast: false });
    toons.push(toon);
    meshes.push(mesh);
    bits.push([]);
  }
  tune.onChange((path) => {
    if (path === 'sheepLook.crumbColor' || path === 'sheepLook2.crumbColor' || path === 'sheepLook2.on') toons[0].set(looks(1));
    GRADES.forEach((g, i) => {
      if (path === `reward.treat${g}`) toons[i + 1].set(looks(g));
    });
  });

  /** Per sheep: its tug count when last seen. */
  const seen = new Map<number, number>();
  const rand = mulberry32(0x7ea7);
  let shown = 0;
  let crumbs = 0;

  const m = new Matrix4();
  const pos = new Vector3();
  const scl = new Vector3();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);

  /** Grade 1: crumbs that hop; 2 .. 4: that grade's treat. */
  const emit = (s: Readonly<Sheep>, p: SheepParams, grade: number): void => {
    const hop = grade < 2;
    const list = bits[hop ? 0 : grade - 1];
    const [mx, mz] = mouthOf(p, s);
    const n = Math.round(hop ? crumb('crumbBits') : tune.get('reward.treatBits'));
    const spread = (hop ? crumb('crumbSpread') * p.grazeRadius : tune.get('reward.treatSpread')) * s.scale;
    const life = hop ? crumb('crumbLife') : tune.get('reward.treatLife');
    const rise = (hop ? crumb('crumbHop') : tune.get('reward.treatRise')) * s.scale;
    const size = hop ? crumb('crumbSize') : tune.get('reward.treatSize');
    for (let i = 0; i < n; i++) {
      if (list.length >= POOL) list.shift();
      const a = ((i + rand() * 0.7) / n) * Math.PI * 2;
      list.push({
        x: mx,
        y: (hop ? 0.4 : 1) * MOUTH_Y * s.scale,
        z: mz,
        dx: Math.cos(a) * spread,
        dz: Math.sin(a) * spread,
        rise: rise * (0.75 + 0.5 * rand()),
        size: size * (0.75 + 0.5 * rand()),
        age: 0,
        life: life * (0.8 + 0.4 * rand()),
        // One after another, not all on one frame.
        delay: i * (hop ? 0.025 : 0.06),
        spin: rand() * Math.PI * 2,
        hop,
      });
    }
    if (hop) crumbs++;
    else shown++;
  };

  return {
    get count() {
      return bits.reduce((t, l) => t + l.length, 0);
    },
    get shown() {
      return shown;
    },
    get crumbs() {
      return crumbs;
    },
    step(flock, p, dt, tugsOf) {
      const on = p.reward.mode !== 'off';
      const alive = new Set<number>();
      for (const s of flock) {
        alive.add(s.id);
        const tugs = tugsOf(s.id);
        const last = seen.get(s.id) ?? tugs;
        seen.set(s.id, tugs);
        // A tug that brought food (stubble and soil throw nothing).
        if (tugs === last || s.held || !(s.food > 0)) continue;
        const g = Math.round(s.biteGrade);
        emit(s, p, on && g >= 2 && g <= 4 ? g : 1);
      }
      for (const id of [...seen.keys()]) if (!alive.has(id)) seen.delete(id);

      meshes.forEach((mesh, gi) => {
        const list = bits[gi];
        for (let i = list.length - 1; i >= 0; i--) {
          const b = list[i];
          b.age += dt;
          if (b.age >= b.delay + b.life) list.splice(i, 1);
        }
        let n = 0;
        for (const b of list) {
          const t = b.age - b.delay;
          if (t < 0) continue;
          const u = Math.min(1, t / b.life);
          // A treat: up fast, then slowing, out of the mouth and hanging over the head as it fades.
          // A crumb: thrown up to `rise` and falling back to the grass.
          const lift = 1 - (1 - u) * (1 - u);
          const v0 = Math.sqrt(2 * CRUMB_FALL * Math.max(b.rise, 0));
          const y = b.hop ? Math.max(0.02, b.y + v0 * t - 0.5 * CRUMB_FALL * t * t) : b.y + b.rise * lift;
          // (a crumb flies off fast and slows, so it leaves the head at once)
          const out = lift;
          const grow = Math.min(1, t / 0.06) * (1 - (b.hop ? u ** 6 : u * u * u));
          const s = b.size * grow * popScale(t, 0.45, 0.35);
          q.setFromAxisAngle(up, b.spin + (b.hop ? 6 : 2) * u);
          m.compose(pos.set(b.x + b.dx * out, y, b.z + b.dz * out), q, scl.setScalar(Math.max(s, 1e-4)));
          mesh.setMatrixAt(n++, m);
        }
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
  };
}

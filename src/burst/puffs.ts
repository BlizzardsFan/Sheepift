// The balls of wool of the burst, drawn: they fly off the sheep towards the camera until there is
// nothing else in the picture, then go to the counter one after another. Their shapes and shading
// are the loose wool's (src/wool/look.ts); they are drawn in front of everything on the map whatever
// its depth, behind the counter until they leave, over it on their way in. Also the white puffs of
// the wind, which are on the map like anything else.
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { createToon } from '../props/toon';
import type { Toon } from '../props/toon';
import { mulberry32 } from '../world/layout';
import { woolLook, woolPuffGeometry } from '../wool/look';
import type { FlyTarget } from '../wool/sim';
import { coverGrid, coverPlan, coverRadius } from './cover';
import type { CoverBall } from './cover';

const VARIANTS = 3;
/** Over everything on the map, under the counter (10 ..) and not blurred with the picture's rims (src/render/lens.ts marks at 9.999). */
const COVER_ORDER = 9.9995;
/** As the wool on its way to the counter (src/wool/puffs.ts). */
const AIR_ORDER = 15;

const smooth = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/** Draw a toon material in front of everything: its depths squeezed into a thin slice at the front (nearest first as ever). */
function inFront(toon: Toon, key: string, at: number): void {
  const compile = toon.material.onBeforeCompile;
  toon.material.onBeforeCompile = (shader, renderer) => {
    compile.call(toon.material, shader, renderer);
    if (!shader.vertexShader.includes('#include <fog_vertex>')) throw new Error('burst puffs: #include <fog_vertex> not found in the three.js shader');
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\ngl_Position.z = ${at.toFixed(3)} * gl_Position.w - 0.05;`);
  };
  toon.material.customProgramCacheKey = () => `paper-pasture-toon-3-${key}`;
  toon.material.transparent = true;
}

interface Ball extends CoverBall {
  sx: number;
  sy: number;
  sz: number;
  /** How far it is thrown first. */
  px: number;
  py: number;
  pz: number;
  spin: Vector3;
  /** Where it was as it left for the counter. */
  from: number;
  lx: number;
  ly: number;
  lz: number;
  size: number;
  left: boolean;
  gone: boolean;
}

export interface Source {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** A white puff of the wind on the map. */
interface Dust {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  age: number;
  life: number;
  drag: number;
}

export interface BurstPuffs {
  /** Make everything now (so nothing has to wait for it later). */
  prepare(): void;
  /** The balls come out of the sheep. */
  start(sources: readonly Source[], worth: number, goal: FlyTarget): void;
  /** Where they are `t` seconds after the burst; `open`: seconds since they began to leave (below 0: not yet). True once the last is in. */
  step(t: number, open: number, goal: FlyTarget, arrive: (worth: number) => void): boolean;
  dust(d: Omit<Dust, 'age'>): void;
  /** The white cloud that gushes out of a spot: 0 none .. 1. */
  gush(x: number, z: number, share: number, dirX: number, dirZ: number, time: number): void;
  stepDust(dt: number): void;
  clear(): void;
  readonly count: number;
  /** Wool still on its way. */
  readonly owed: number;
  /** Share of the picture's points with wool in front of them, for tests (a grid of them). */
  covered(): number;
}

const DUST = 220;
const GUSH = 34;

export function buildBurstPuffs(ctx: Ctx): BurstPuffs {
  const { scene, tune, camera } = ctx;
  const get = (k: string): number => tune.get(`burst.${k}` as 'burst.cover');
  let group: Group | null = null;
  let cover: InstancedMesh[] = [];
  let air: InstancedMesh[] = [];
  let dustMesh: InstancedMesh | null = null;
  let geometries: BufferGeometry[] = [];
  let balls: Ball[] = [];
  const dusts: Dust[] = [];
  let gushed = { x: 0, z: 0, share: 0, dx: 0, dz: 0, time: 0 };

  const build = (): void => {
    if (group) return;
    group = new Group();
    group.name = 'burst-puffs';
    addToScene(scene, group, { cast: false });
    geometries = Array.from({ length: VARIANTS }, (_, v) => woolPuffGeometry(tune, v, true));
    const front = createToon(tune, woolLook(tune));
    inFront(front, 'front', -0.9);
    const over = createToon(tune, woolLook(tune));
    inFront(over, 'over', -0.96);
    const plain = createToon(tune, woolLook(tune));
    const most = Math.ceil(get('balls') * 1.6) + Math.ceil(get('giants')) + 16;
    const mesh = (geometry: BufferGeometry, toon: Toon, count: number, order: number): InstancedMesh => {
      const m = new InstancedMesh(geometry, toon.material, count);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = order;
      addToScene(group!, m, { cast: false, receive: false });
      return m;
    };
    cover = geometries.map((g, v) => mesh(g, front, most, COVER_ORDER + 1e-4 * v));
    // What is drawn over the picture (the counter, the shop, what flies) comes after and does not
    // know how near these are: for it there is nothing there.
    cover[VARIANTS - 1].onAfterRender = (renderer) => {
      if (cover.some((m) => m.count > 0)) renderer.clearDepth();
    };
    air = geometries.map((g) => mesh(g, over, most, AIR_ORDER));
    dustMesh = mesh(woolPuffGeometry(tune, 0), plain, DUST + GUSH, 0);
  };

  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const slot = new Vector3();
  const m4 = new Matrix4();
  const q = new Quaternion();
  const pos = new Vector3();
  const scl = new Vector3();
  let cols = 2;
  let rows = 2;
  /** Where a ball ends up in front of the camera as it is now, and its radius there. */
  const slotOf = (b: Ball, out: Vector3): number => {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const depth = b.giant ? get('giantDepth') : get('depth') + get('deep') * b.deep;
    const h = half * depth;
    out.copy(camera.position).addScaledVector(back, -depth).addScaledVector(right, b.u * h * camera.aspect).addScaledVector(up, b.v * h);
    return b.giant ? get('giantSize') * h : coverRadius(cols, rows, camera.aspect) * h * b.big;
  };
  const basis = (): void => {
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, back);
  };
  const put = (set: InstancedMesh[], b: Ball, p: Vector3, size: number, turn: number): void => {
    const mesh = set[Math.min(VARIANTS - 1, Math.floor(b.own * VARIANTS))];
    q.setFromAxisAngle(b.spin, turn + b.own * 6);
    mesh.setMatrixAt(mesh.count++, m4.compose(p, q, scl.setScalar(Math.max(size, 1e-4))));
  };
  const shown: { x: number; y: number; r: number }[] = [];

  return {
    prepare: build,
    get count() {
      return balls.length;
    },
    get owed() {
      return balls.reduce((n, b) => n + (b.gone ? 0 : b.worth), 0);
    },
    start(sources, worth, goal) {
      build();
      basis();
      const g = new Vector3(goal.x, goal.y, goal.z).project(camera);
      const grid = coverGrid(get('balls'), camera.aspect);
      cols = grid.cols;
      rows = grid.rows;
      const T = get('cover');
      const plan = coverPlan({ count: get('balls'), giants: get('giants'), aspect: camera.aspect, sheep: sources.length, worth, spread: 0.3 * T, time: 0.62 * T, goalU: g.x, goalV: g.y, seed: 4051 });
      balls = plan.map((b) => {
        const s = sources[Math.min(sources.length - 1, b.from)] ?? { x: 0, y: 0.8, z: 0, r: 0.8 };
        const dx = Math.cos(b.way);
        const dz = Math.sin(b.way);
        const rise = 0.15 + 0.95 * ((b.own * 5.7) % 1);
        const far = get('throw') * (0.75 + 0.5 * ((b.own * 7.3) % 1));
        return {
          ...b,
          sx: s.x + dx * s.r * 0.6,
          sy: s.y + s.r * 0.5 * rise,
          sz: s.z + dz * s.r * 0.6,
          px: s.x + dx * far,
          py: s.y + far * rise,
          pz: s.z + dz * far,
          spin: new Vector3(Math.sin(b.own * 40), Math.cos(b.own * 23), Math.sin(b.own * 11 + 1)).normalize(),
          lx: 0,
          ly: 0,
          lz: 0,
          size: 0,
          left: false,
          gone: false,
        } as Ball;
      });
    },
    step(t, open, goal, arrive) {
      for (const m of cover) m.count = 0;
      for (const m of air) m.count = 0;
      shown.length = 0;
      if (balls.length === 0) return true;
      basis();
      const drain = get('drain');
      const fly = Math.max(get('fly'), 0.05);
      let all = true;
      for (const b of balls) {
        if (b.gone) continue;
        const u = Math.min(1, Math.max(0, (t - b.delay) / Math.max(b.time, 1e-3)));
        if (t < b.delay) {
          all = false;
          continue;
        }
        const full = slotOf(b, slot);
        // Out with a bang, then on towards us.
        const e = b.giant ? u : 0.75 * u + 0.25 * (1 - (1 - u) ** 5);
        const a = (1 - e) * (1 - e);
        const c = 2 * e * (1 - e);
        const d = e * e;
        pos.set(a * b.sx + c * b.px + d * slot.x, a * b.sy + c * b.py + d * slot.y, a * b.sz + c * b.pz + d * slot.z);
        // (out of the coat as big as they were in it: the wool is not gone for a frame)
        const first = get('first') * Math.min(1, 0.85 + (t - b.delay) / 0.1);
        let size = first + (full - first) * smooth(e) ** 1.25;
        const turn = 2.2 * (1 - e) + 0.08 * Math.sin(1.7 * t + 9 * b.own);
        if (b.giant) {
          // It comes close by and is out at the side of the picture.
          const far = t - b.delay - b.time;
          if (far > 0) pos.addScaledVector(right, Math.sign(b.u) * far * get('giantDepth') * 0.9).addScaledVector(up, -far * 0.6);
          if (far > 1.6) {
            b.gone = true;
            continue;
          }
          all = false;
          put(cover, b, pos, size, turn);
          continue;
        }
        if (u >= 1) pos.addScaledVector(up, 0.03 * full * Math.sin(2.3 * t + 12 * b.own)).addScaledVector(right, 0.03 * full * Math.cos(1.9 * t + 7 * b.own));
        const at = b.leave ** 0.85 * drain;
        if (open < at) {
          all = false;
          // (about to go: it is drawn in a little)
          if (open >= 0) size *= 1 - 0.07 * smooth(1 - (at - open) / 0.14);
          put(cover, b, pos, size, turn);
          shown.push({ x: pos.x, y: pos.y, r: size });
          if (u >= 1) {
            const p = slot.copy(pos).project(camera);
            const w = -pos.sub(camera.position).dot(back);
            shown[shown.length - 1] = { x: p.x * camera.aspect, y: p.y, r: size / (Math.tan((camera.fov * Math.PI) / 360) * w) };
          } else shown.pop();
          continue;
        }
        if (!b.left) {
          b.left = true;
          b.lx = pos.x;
          b.ly = pos.y;
          b.lz = pos.z;
          b.size = size;
        }
        const w = Math.min(1, (open - at) / (fly * (0.85 + 0.3 * b.own)));
        if (w >= 1) {
          b.gone = true;
          if (b.worth > 0) arrive(b.worth);
          continue;
        }
        all = false;
        // Off to the counter, small at once and quicker and quicker, in an arc.
        const k = w ** 1.55;
        const dist = Math.hypot(goal.x - b.lx, goal.y - b.ly, goal.z - b.lz);
        const lift = 0.16 * dist * 4 * k * (1 - k) * (b.own < 0.5 ? 1 : -0.6);
        pos.set(b.lx + (goal.x - b.lx) * k + goal.upX * lift, b.ly + (goal.y - b.ly) * k + goal.upY * lift, b.lz + (goal.z - b.lz) * k + goal.upZ * lift);
        const shrink = Math.min(1, w / 0.4);
        const mid = Math.min(b.size, get('flySize'));
        const s1 = b.size + (mid - b.size) * (1 - (1 - shrink) ** 2.2);
        size = s1 + (goal.size - s1) * k;
        put(air, b, pos, size, turn + 5 * w);
      }
      for (const m of [...cover, ...air]) m.instanceMatrix.needsUpdate = true;
      if (all) balls = [];
      return all;
    },
    dust(d) {
      build();
      if (dusts.length >= DUST) dusts.shift();
      dusts.push({ ...d, age: 0 });
    },
    gush(x, z, share, dx, dz, time) {
      if (share > 0) build();
      gushed = { x, z, share, dx, dz, time };
    },
    stepDust(dt) {
      if (!dustMesh) return;
      let n = 0;
      for (let i = dusts.length - 1; i >= 0; i--) {
        const d = dusts[i];
        d.age += dt;
        if (d.age >= d.life) {
          dusts.splice(i, 1);
          continue;
        }
        const drag = Math.exp(-d.drag * dt);
        d.vx *= drag;
        d.vz *= drag;
        d.vy *= drag;
        d.x += d.vx * dt;
        d.y = Math.max(0.05, d.y + d.vy * dt);
        d.z += d.vz * dt;
        const u = d.age / d.life;
        const s = d.size * Math.min(1, 0.35 + d.age / 0.1) * (u < 0.35 ? 1 : 1 - ((u - 0.35) / 0.65) ** 1.7);
        q.setFromAxisAngle(up.set(0, 1, 0), d.size * 40);
        dustMesh.setMatrixAt(n++, m4.compose(pos.set(d.x, d.y, d.z), q, scl.set(s * 1.1, s, s * 1.1)));
      }
      if (gushed.share > 0) {
        const g = gushed;
        const rand = mulberry32(977);
        for (let i = 0; i < GUSH; i++) {
          const core = i < 9;
          const a = rand() * Math.PI * 2;
          const own = rand();
          const rise = rand();
          const rate = core ? 0 : 1.1 + 0.5 * rand();
          const phase = (g.time * rate + own) % 1;
          let x = g.x;
          let y = 0;
          let z = g.z;
          let s = 0;
          if (core) {
            // (always over the spot, rolling)
            const far = i === 0 ? 0 : 0.62;
            x += Math.cos((i * Math.PI) / 4 + 0.8 * g.time) * far;
            z += Math.sin((i * Math.PI) / 4 + 0.8 * g.time) * far * 0.8;
            y = 0.5 + 0.32 * rise + 0.12 * Math.sin(5 * g.time + 6 * own);
            s = 0.72 + 0.12 * Math.sin(6.5 * g.time + 9 * own);
          } else {
            const out = 3.3 * phase ** 0.75;
            x += (Math.cos(a) * 0.42 + g.dx * 1.5) * out;
            z += (Math.sin(a) * 0.42 + g.dz * 1.5) * out;
            y = 0.35 + 1.5 * rise * Math.sin(phase * Math.PI * 0.8) + 0.5 * phase;
            s = (0.3 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.12 + phase * 0.88))) * (0.75 + 0.5 * own) * (phase > 0.8 ? (1 - phase) / 0.2 : 1);
          }
          s *= Math.min(1.5, g.share);
          if (s < 0.01) continue;
          q.setFromAxisAngle(up.set(0, 1, 0), 6 * own + (core ? 1.4 : 3) * g.time);
          dustMesh.setMatrixAt(n++, m4.compose(pos.set(x, y * Math.min(1, g.share + 0.2), z), q, scl.setScalar(s)));
        }
      }
      dustMesh.count = n;
      dustMesh.instanceMatrix.needsUpdate = true;
    },
    clear() {
      balls = [];
      dusts.length = 0;
      gushed.share = 0;
      for (const m of [...cover, ...air]) m.count = 0;
      if (dustMesh) dustMesh.count = 0;
    },
    covered() {
      const asp = camera.aspect;
      let hit = 0;
      let n = 0;
      for (let i = 0; i <= 24; i++)
        for (let j = 0; j <= 16; j++) {
          const x = asp * (-1 + i / 12);
          const y = -1 + j / 8;
          n++;
          if (shown.some((s) => Math.hypot(s.x - x, s.y - y) < s.r * 0.8)) hit++;
        }
      return hit / n;
    },
  };
}

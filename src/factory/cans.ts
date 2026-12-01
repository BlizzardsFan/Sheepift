// Cans: each one pops out of the machine's chute spinning like a pinwheel, lands on its side
// with a squash, bounces once, rolls half a turn and rocks still; then (by itself, or when
// pressed or passed over, tune factory.collect) it crouches and hops to the can counter.
//
// stepCan is the whole of a can's motion as plain numbers; buildCanMeshes draws them (two
// instanced meshes: the tin and its paper label, which has a gap so the roll can be seen).
import { CylinderGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { FlyTarget } from '../wool/sim';
import { backOut } from './rules';

export type CanPhase = 'air' | 'roll' | 'rest' | 'crouch' | 'fly' | 'done';

export interface Can {
  id: number;
  phase: CanPhase;
  /** Seconds in this phase. */
  t: number;
  /** Its middle on the map, metres, and its speed. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** The way it was thrown along the ground (unit), which it rolls along. */
  dx: number;
  dz: number;
  /** Turned about the way it goes (the pinwheel spin; pi / 2 = lying on its side) and about its own axis (the roll). */
  spin: number;
  spinRate: number;
  roll: number;
  /** Landings so far. */
  bounces: number;
  /** Pressed flat (+) or stretched (-) along the world's up, share of its size, and how that swings back. */
  press: number;
  pressT: number;
  pressAmp: number;
  /** Size as drawn (1 = its own). */
  size: number;
  /** Where a roll or a flight started, and where the roll ends. */
  sx: number;
  sy: number;
  sz: number;
  rollTo: number;
  spinFrom: number;
  spinTo: number;
  startSize: number;
  /** Free to go to the counter (collect auto: once it has rested; else when picked). */
  picked: boolean;
}

/** The numbers stepCan reads (tune factory.can*). */
export interface CanParams {
  radius: number;
  height: number;
  gravity: number;
  bounce: number;
  squash: number;
  roll: number;
  rest: number;
  crouch: number;
  fly: number;
  arc: number;
  flyEase: number;
  flySpin: number;
  auto: boolean;
}

export function readCanParams(tune: Tune): CanParams {
  return {
    radius: tune.get('factory.canRadius'),
    height: tune.get('factory.canHeight'),
    gravity: tune.get('factory.canGravity'),
    bounce: tune.get('factory.canBounce'),
    squash: tune.get('factory.canSquash'),
    roll: tune.get('factory.canRoll'),
    rest: tune.get('factory.canRest'),
    crouch: tune.get('factory.canCrouch'),
    fly: tune.get('factory.canFly'),
    arc: tune.get('factory.canArc'),
    flyEase: tune.get('factory.canFlyEase'),
    flySpin: tune.get('factory.canFlySpin'),
    auto: tune.get('factory.collect') === 'auto',
  };
}

/** A new can at (x, y, z) thrown with speed (vx, vy, vz), spinning `spinRate` rad/s. */
export function newCan(id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, spinRate: number): Can {
  const along = Math.hypot(vx, vz);
  return {
    id,
    phase: 'air',
    t: 0,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    dx: along > 1e-6 ? vx / along : 0,
    dz: along > 1e-6 ? vz / along : 1,
    spin: 0,
    spinRate,
    roll: 0,
    bounces: 0,
    press: 0,
    pressT: 0,
    pressAmp: 0,
    size: 0.6,
    sx: x,
    sy: y,
    sz: z,
    rollTo: 0,
    spinFrom: 0,
    spinTo: 0,
    startSize: 1,
    picked: false,
  };
}

/** Swing of a squash after a hit: amp times a dying cosine (5 swings a second). */
function pressAt(amp: number, t: number): number {
  return amp * Math.exp(-11 * t) * Math.cos(2 * Math.PI * 5 * t);
}

/** Squash it now by `amp` (and let it swing back). */
function hit(c: Can, amp: number): void {
  c.pressAmp = amp;
  c.pressT = 0;
}

/**
 * One step of a can. `target`: where the counter's icon is (for the hop). Returns true on the
 * step it reaches the counter (it is then 'done').
 */
export function stepCan(c: Can, dt: number, p: CanParams, target: FlyTarget): boolean {
  c.t += dt;
  c.pressT += dt;
  c.press = pressAt(c.pressAmp, c.pressT);
  // Lying on its side, its middle is a radius up; standing, half its height.
  const lying = p.radius;
  switch (c.phase) {
    case 'air': {
      // Out of the chute it swells to its size at once (our pop), and spins like a pinwheel.
      c.size = Math.min(1, c.size + dt / 0.08);
      c.vy -= p.gravity * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.spin += c.spinRate * dt;
      if (c.y <= lying && c.vy < 0) {
        c.y = lying;
        c.bounces++;
        // On its side from the first landing: the spin eases to the nearest lying angle.
        if (c.bounces === 1) {
          c.spinFrom = c.spin;
          c.spinTo = Math.round((c.spin - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
        }
        hit(c, p.squash * Math.min(1, -c.vy / 6) * (c.bounces === 1 ? 1 : 0.6));
        if (c.bounces === 1 && p.bounce > 0) {
          c.vy = -c.vy * p.bounce;
          c.vx *= 0.6;
          c.vz *= 0.6;
          c.t = 0;
        } else {
          // Down for good: it rolls half a turn on along the way it was going, and rocks still.
          c.phase = 'roll';
          c.t = 0;
          c.sx = c.x;
          c.sz = c.z;
          c.rollTo = c.roll + Math.PI;
          c.spin = c.spinTo;
          c.vx = c.vz = c.vy = 0;
        }
      }
      // After the first landing the spin settles onto its side quickly.
      if (c.bounces >= 1 && c.phase === 'air') c.spin += (c.spinTo - c.spin) * (1 - Math.exp(-28 * dt));
      return false;
    }
    case 'roll': {
      const u = Math.min(1, c.t / Math.max(p.roll, 1e-3));
      // Half a turn with a little rock past it and back (back.out).
      const e = backOut(u, 1.4);
      const way = Math.PI * p.radius * e;
      c.x = c.sx + c.dx * way;
      c.z = c.sz + c.dz * way;
      c.roll = c.rollTo - Math.PI + Math.PI * e;
      c.y = lying;
      if (u >= 1) {
        c.phase = 'rest';
        c.t = 0;
        c.roll = c.rollTo;
      }
      return false;
    }
    case 'rest': {
      if (p.auto && c.t >= p.rest) c.picked = true;
      if (c.picked) {
        c.phase = 'crouch';
        c.t = 0;
        hit(c, 0.3);
      }
      return false;
    }
    case 'crouch': {
      if (c.t < p.crouch) return false;
      c.phase = 'fly';
      c.t = 0;
      c.sx = c.x;
      c.sy = c.y;
      c.sz = c.z;
      c.startSize = c.size;
      c.spinFrom = c.spin;
      // Let go: it springs up taller, then swings back.
      hit(c, -0.25);
      return false;
    }
    case 'fly': {
      const u = p.fly > 0 ? Math.min(1, c.t / p.fly) : 1;
      const e = u ** Math.max(0.01, p.flyEase);
      const dx = target.x - c.sx;
      const dy = target.y - c.sy;
      const dz = target.z - c.sz;
      const far = Math.hypot(dx, dy, dz);
      const a = u ** (0.5 + 0.5 * Math.max(0.01, p.flyEase));
      const lift = p.arc * far * 4 * a * (1 - a);
      c.x = c.sx + dx * e + target.upX * lift;
      c.y = c.sy + dy * e + target.upY * lift;
      c.z = c.sz + dz * e + target.upZ * lift;
      // It ends as big as the counter's icon (target.size is a radius), standing up.
      const end = target.size / Math.max(p.height * 0.5, 1e-3);
      c.size = c.startSize + (end - c.startSize) * e;
      // Whole turns on the way, ending up standing (as on the counter's icon).
      const up = Math.max(1, Math.round(p.flySpin)) * 2 * Math.PI * Math.sign(c.spinFrom || 1);
      c.spin = c.spinFrom + (up - c.spinFrom) * e;
      if (u >= 1) {
        c.phase = 'done';
        return true;
      }
      return false;
    }
    default:
      return false;
  }
}

export interface CanMeshes {
  /** Draw these cans (any beyond the most there is room for are left out). */
  draw(cans: readonly Can[]): void;
  /** Colours from tune again. */
  applyLook(): void;
}

/** Most cans drawn at once. */
export const MAX_CANS = 64;

export function buildCanMeshes({ scene, tune }: Ctx): CanMeshes {
  const tin = createToon(tune, { ...PLAIN_LOOK, light: tune.get('factory.tinLight'), mid: tune.get('factory.tinMid'), dark: tune.get('factory.tinDark') });
  const paper = createToon(tune, { ...PLAIN_LOOK, light: tune.get('factory.label'), mid: tune.get('factory.label'), dark: tune.get('factory.labelShade') });
  // A unit can (radius 1, height 2, its middle at the origin): scaled to size when drawn.
  const body = new CylinderGeometry(1, 1, 2, 18, 1, false);
  // The label goes three quarters of the way round, so the tin shows in the gap as it rolls.
  const label = new CylinderGeometry(1.04, 1.04, 1.2, 18, 1, true, 0.3, Math.PI * 1.5);
  const tins = new InstancedMesh(body, tin.material, MAX_CANS);
  const labels = new InstancedMesh(label, paper.material, MAX_CANS);
  tins.name = 'cans';
  labels.name = 'can-labels';
  for (const m of [tins, labels]) {
    m.count = 0;
    m.frustumCulled = false;
  }
  addToScene(scene, tins, { cast: true });
  addToScene(scene, labels, { cast: true });

  const m = new Matrix4();
  const r = new Matrix4();
  const s = new Matrix4();
  const q = new Quaternion();
  const qa = new Quaternion();
  const axis = new Vector3();
  const side = new Vector3();
  return {
    draw(cans) {
      let n = 0;
      for (const c of cans) {
        if (c.phase === 'done' || n >= MAX_CANS) continue;
        // Spin about the way it was thrown, then roll about its own axis.
        axis.set(c.dx, 0, c.dz);
        q.setFromAxisAngle(axis, c.spin);
        side.set(0, 1, 0).applyQuaternion(q);
        qa.setFromAxisAngle(side, c.roll);
        q.premultiply(qa);
        r.makeRotationFromQuaternion(q);
        const k = c.size;
        const rad = tune.get('factory.canRadius') * k;
        const half = tune.get('factory.canHeight') * 0.5 * k;
        // Its own size first, then turned, then squashed along the world's up (keeping its volume).
        s.makeScale(rad, half, rad);
        m.multiplyMatrices(r, s);
        const press = Math.max(-0.5, Math.min(0.6, c.press));
        const wide = 1 / Math.sqrt(Math.max(0.2, 1 - press));
        s.makeScale(wide, 1 - press, wide);
        m.premultiply(s);
        // Squashed about the point it stands on (its middle is lying-radius or half-height up).
        m.setPosition(c.x, c.y * (1 - press), c.z);
        tins.setMatrixAt(n, m);
        labels.setMatrixAt(n, m);
        n++;
      }
      tins.count = labels.count = n;
      tins.instanceMatrix.needsUpdate = true;
      labels.instanceMatrix.needsUpdate = true;
    },
    applyLook() {
      tin.set({ light: tune.get('factory.tinLight'), mid: tune.get('factory.tinMid'), dark: tune.get('factory.tinDark') });
      paper.set({ light: tune.get('factory.label'), mid: tune.get('factory.label'), dark: tune.get('factory.labelShade') });
    },
  };
}

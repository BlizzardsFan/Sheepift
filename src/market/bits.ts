// Bits of paper in the air: petals thrown up as better grass sweeps over the meadow, confetti when
// the level is done. One instanced quad; they fly up, flutter down and fade.
import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, Euler } from 'three';
import type { Ctx } from '../main';
import { mulberry32 } from '../world/layout';
import { bitFragment, bitVertex } from './glsl';

export interface BitPlan {
  x: number;
  y: number;
  z: number;
  /** Metres a second. */
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  color: Color;
  /** Falls this fast at most, metres a second (a petal sinks, a leaf drops). */
  sink: number;
}

interface Bit extends BitPlan {
  age: number;
  turn: number;
  spin: number;
  tip: number;
  phase: number;
}

const MOST = 400;
const GRAVITY = 7;

export interface Bits {
  throw(plan: BitPlan): void;
  readonly count: number;
  /** 0 .. 1, its own row of numbers (the same every run). */
  rnd(): number;
}

export function buildBits(ctx: Ctx): Bits {
  const material = new ShaderMaterial({ name: 'market-bits', vertexShader: bitVertex, fragmentShader: bitFragment, transparent: true, depthWrite: false });
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, MOST);
  const look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  look.setUsage(DynamicDrawUsage);
  mesh.geometry.setAttribute('aBit', look);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.name = 'market-bits';
  mesh.visible = false;
  ctx.scene.add(mesh);
  const bits: Bit[] = [];
  const rnd = mulberry32(2207);
  const m = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  const face = new Quaternion();
  const euler = new Euler();
  const size = new Vector3();

  ctx.time.onTick((dt) => {
    let n = 0;
    face.copy(ctx.camera.quaternion);
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.age += dt;
      if (b.age >= b.life || b.y < 0) {
        bits.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-1.6 * dt);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = Math.max(-b.sink, b.vy - GRAVITY * dt);
      b.x += (b.vx + 0.5 * Math.sin(b.age * 6 + b.phase)) * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.turn += b.spin * dt;
      const u = b.age / b.life;
      const grow = Math.min(1, b.age / 0.08);
      // it flutters: seen edge on now and then
      const flat = 0.35 + 0.65 * Math.abs(Math.cos(b.age * 7 + b.tip));
      turn.setFromEuler(euler.set(0, 0, b.turn)).premultiply(face);
      m.compose(at.set(b.x, b.y, b.z), turn, size.set(b.size * grow, b.size * grow * flat, 1));
      mesh.setMatrixAt(n, m);
      look.setXYZW(n, b.color.r, b.color.g, b.color.b, u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3);
      n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    look.needsUpdate = true;
  });

  return {
    throw(plan) {
      if (bits.length >= MOST) return;
      bits.push({ ...plan, age: 0, turn: rnd() * 6.28, spin: (rnd() * 2 - 1) * 8, tip: rnd() * 6.28, phase: rnd() * 6.28 });
    },
    get count() {
      return bits.length;
    },
    rnd,
  };
}

import { Color, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Scene } from 'three';
import type { Point } from '../world/raster';

/** Most snippets in the air at once; older ones make room. */
const MAX = 96;

interface Fleck {
  life: number;
  age: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  spin: number;
  turn: number;
  ax: number;
  ay: number;
  az: number;
}

export interface FleckBurst {
  /** Where they start: points along a line on the ground; they fly away from (cx, cz). */
  from: readonly Point[];
  cx: number;
  cz: number;
  count: number;
  /** Colours to pick from. */
  colors: readonly Color[];
  /** Speed outwards and upwards, m/s (each snippet gets 0.5 to 1 of it), size in metres, life in seconds, fall in m/s^2. */
  out: number;
  up: number;
  size: number;
  life: number;
}

export interface Flecks {
  burst(b: FleckBurst): void;
  step(dt: number, gravity: number): void;
}

/**
 * Snippets of grass that jump up where the scissors went through or a piece came down: small
 * flat squares that tumble, fall and shrink away. Positions are worked out here each tick; one
 * instanced mesh draws them all. `random` 0..1 (the game's, so a fixed seed gives the same burst).
 */
export function buildFlecks(scene: Scene, random: () => number): Flecks {
  const material = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide });
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, MAX);
  mesh.name = 'grass snippets';
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // (a colour for every snippet from the start, so the shader is built once, with the first frame)
  mesh.setColorAt(0, new Color('#ffffff'));
  mesh.count = 0;
  scene.add(mesh);

  const flecks: Fleck[] = [];
  const colors: Color[] = [];
  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const axis = new Vector3();
  const turn = new Quaternion();
  const color = new Color();

  return {
    burst(b) {
      if (b.from.length === 0) return;
      for (let i = 0; i < b.count; i++) {
        const p = b.from[Math.floor(random() * b.from.length)];
        const dx = p[0] - b.cx;
        const dz = p[1] - b.cz;
        const d = Math.hypot(dx, dz) || 1;
        const out = b.out * (0.5 + 0.5 * random());
        // mostly away from the middle, a little to either side
        const side = (random() - 0.5) * 0.9;
        const fleck: Fleck = {
          life: b.life * (0.7 + 0.3 * random()),
          age: 0,
          x: p[0],
          y: 0.05,
          z: p[1],
          vx: (dx / d) * out - (dz / d) * out * side,
          vy: b.up * (0.5 + 0.5 * random()),
          vz: (dz / d) * out + (dx / d) * out * side,
          size: b.size * (0.6 + 0.4 * random()),
          spin: (random() - 0.5) * 30,
          turn: random() * 6.28,
          ax: random() - 0.5,
          ay: random() - 0.5,
          az: random() - 0.5,
        };
        if (flecks.length >= MAX) {
          flecks.shift();
          colors.shift();
        }
        flecks.push(fleck);
        colors.push(b.colors[Math.floor(random() * b.colors.length)].clone());
      }
    },
    step(dt, gravity) {
      for (let i = flecks.length - 1; i >= 0; i--) {
        const f = flecks[i];
        f.age += dt;
        if (f.age >= f.life) {
          flecks.splice(i, 1);
          colors.splice(i, 1);
          continue;
        }
        f.vy -= gravity * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;
        if (f.y < 0.03) {
          // lands and lies still
          f.y = 0.03;
          f.vx = f.vz = f.vy = 0;
          f.spin = 0;
        }
        f.turn += f.spin * dt;
      }
      mesh.count = flecks.length;
      for (let i = 0; i < flecks.length; i++) {
        const f = flecks[i];
        const left = 1 - f.age / f.life;
        // full size for most of its life, then gone quickly
        const s = f.size * Math.min(1, left * 3.5);
        axis.set(f.ax, f.ay, f.az).normalize();
        turn.setFromAxisAngle(axis, f.turn);
        matrix.compose(position.set(f.x, f.y, f.z), turn, scale.set(s, s * 0.6, s));
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color.copy(colors[i]));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

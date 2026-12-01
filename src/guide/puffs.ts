// Wool puffs that are not really there: the shake hint throws one or two off the sheep at each
// end of a swing, and they drift a little way towards the counter and fade. Same lumps and
// shading as the real puffs (src/wool/look.ts); nothing is counted and no event is sent.
import { Mesh } from 'three';
import type { Scene } from 'three';
import type { Tune } from '../config/tune';
import { createToon } from '../props/toon';
import { woolLook, woolPuffGeometry } from '../wool/look';

export interface GhostPuffs {
  /** Puff `i`: where (metres), its size (radius, m) and opacity; opacity 0 hides it. */
  set(i: number, x: number, y: number, z: number, radius: number, turn: number, opacity: number): void;
  hideAll(): void;
  readonly count: number;
}

export function buildGhostPuffs(scene: Scene, tune: Tune, count = 8): GhostPuffs {
  const shapes = [0, 1, 2].map((v) => woolPuffGeometry(tune, v));
  const puffs = Array.from({ length: count }, (_, i) => {
    const toon = createToon(tune, woolLook(tune));
    toon.material.transparent = true;
    toon.material.depthWrite = false;
    const mesh = new Mesh(shapes[i % shapes.length], toon.material);
    mesh.name = 'guide puff';
    mesh.renderOrder = 24;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, toon };
  });
  return {
    count,
    set(i, x, y, z, radius, turn, opacity) {
      const p = puffs[i];
      if (!p) return;
      p.mesh.visible = opacity > 0.001;
      p.mesh.position.set(x, y, z);
      p.mesh.rotation.set(turn * 0.7, turn, 0);
      p.mesh.scale.setScalar(Math.max(radius, 1e-4));
      p.toon.material.opacity = opacity;
    },
    hideAll() {
      for (const p of puffs) p.mesh.visible = false;
    },
  };
}

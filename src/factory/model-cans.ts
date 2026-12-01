// The cans of the cannery as models (public/props/factory-can-*.glb): each can is drawn with the
// model of the machine's age when it popped out (early: a hand-labelled tin; mid: a printed one;
// late: a tall promotional one). Moved exactly as the stand-in cans (./cans.ts), the model in
// place of the cylinder: its middle at the can's middle, its height tune factory.canHeight.
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { FACTORY_AGES, factoryMaterial } from '../props/factory-models';
import type { FactoryAge, FactoryModels } from '../props/factory-models';
import type { Can } from './cans';
import { MAX_CANS } from './cans';

export interface ModelCans {
  /** Draw these cans with their models; returns the ones that could not be (their model is not in yet). */
  draw(cans: readonly Can[], ageOf: (id: number) => FactoryAge): Can[];
}

export function buildModelCans(parent: Object3D, tune: Tune, models: FactoryModels): ModelCans {
  const meshes = new Map<FactoryAge, InstancedMesh>();
  for (const age of FACTORY_AGES) {
    void models.get('can', age).then((model) => {
      if (!model) return;
      // middle at the origin, height 2 (a unit can is 2 high, as the stand-in's cylinder)
      const g: BufferGeometry = model.geometry.clone();
      g.computeBoundingBox();
      const box = g.boundingBox!;
      const mid = box.getCenter(new Vector3());
      g.translate(-mid.x, -mid.y, -mid.z);
      const h = Math.max(1e-4, box.max.y - box.min.y);
      g.scale(2 / h, 2 / h, 2 / h);
      const mesh = new InstancedMesh(g, factoryMaterial(tune, model.map).material, MAX_CANS);
      mesh.name = `factory-cans-${age}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      addToScene(parent, mesh, { cast: true });
      meshes.set(age, mesh);
    });
  }

  const m = new Matrix4();
  const r = new Matrix4();
  const s = new Matrix4();
  const q = new Quaternion();
  const qa = new Quaternion();
  const axis = new Vector3();
  const side = new Vector3();
  const counts = new Map<FactoryAge, number>();
  return {
    draw(cans, ageOf) {
      const left: Can[] = [];
      counts.clear();
      for (const c of cans) {
        if (c.phase === 'done') continue;
        const age = ageOf(c.id);
        const mesh = meshes.get(age);
        const n = counts.get(age) ?? 0;
        if (!mesh || n >= MAX_CANS) {
          left.push(c);
          continue;
        }
        // as ./cans.ts: spun about the way it was thrown, rolled about its own axis, squashed on landing
        axis.set(c.dx, 0, c.dz);
        q.setFromAxisAngle(axis, c.spin);
        side.set(0, 1, 0).applyQuaternion(q);
        qa.setFromAxisAngle(side, c.roll);
        q.premultiply(qa);
        r.makeRotationFromQuaternion(q);
        const half = tune.get('factory.canHeight') * 0.5 * c.size;
        s.makeScale(half, half, half);
        m.multiplyMatrices(r, s);
        const press = Math.max(-0.5, Math.min(0.6, c.press));
        const wide = 1 / Math.sqrt(Math.max(0.2, 1 - press));
        s.makeScale(wide, 1 - press, wide);
        m.premultiply(s);
        m.setPosition(c.x, c.y * (1 - press), c.z);
        mesh.setMatrixAt(n, m);
        counts.set(age, n + 1);
      }
      for (const [age, mesh] of meshes) {
        mesh.count = counts.get(age) ?? 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
      return left;
    },
  };
}

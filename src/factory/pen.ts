// The pen: a ring of short wooden posts with two rails round a patch of meadow (stand-in look).
// Its rule is on the sheep's map (rules.ts withPen): sheep inside cannot walk out, nor others in;
// the hand lifts them over it either way.
import { CylinderGeometry, Group, Mesh, TorusGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';

export function buildPen({ scene, tune }: Ctx): Group {
  const root = new Group();
  root.name = 'pen';
  const wood = createToon(tune, { ...PLAIN_LOOK, light: tune.get('rocks.wood'), mid: tune.get('rocks.wood'), dark: tune.get('rocks.woodShade') });
  const build = (): void => {
    root.children.forEach((c) => (c as Mesh).geometry.dispose());
    root.clear();
    const x = tune.get('factory.penX');
    const z = tune.get('factory.penZ');
    const r = tune.get('factory.penR');
    const h = tune.get('factory.penPostH');
    const n = Math.max(3, Math.round(tune.get('factory.penPosts')));
    const parts: BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const tall = h * (1 + 0.1 * Math.sin(i * 1.7));
      const g = new CylinderGeometry(0.07, 0.085, tall, 7);
      g.rotateZ(0.06 * Math.sin(i * 2.3));
      g.translate(x + Math.sin(a) * r, tall / 2, z + Math.cos(a) * r);
      parts.push(g);
    }
    for (const at of [0.45, 0.82]) {
      const g = new TorusGeometry(r, 0.04, 6, 64);
      g.rotateX(Math.PI / 2);
      g.translate(x, h * at, z);
      parts.push(g);
    }
    for (const g of parts) g.deleteAttribute('uv');
    const merged = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    if (!merged) return;
    const mesh = new Mesh(merged, wood.material);
    mesh.name = 'pen-fence';
    addToScene(root, mesh, { cast: true });
  };
  addToScene(scene, root, { cast: true });
  build();
  tune.onChange((path) => {
    if (path.startsWith('factory.pen')) build();
  });
  return root;
}

// What stands outside the second level's fence, drawn (where: ./backdrop-layout.ts): each thing's
// model in its own colours, brought to its height, its foot on the ground. The trees are the first
// level's (../props/trees.ts: a crown of balls on a short trunk, the same shape and shading) in
// three autumn colours, each colour its own shape of crown, swaying in the same wind. With level2Backdrop.blocks a plain block for each thing
// instead, the size the layout takes it to be (to try sizes and places).
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, Vector4 } from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { loadModelFile } from '../props/factory-models';
import type { PlainModel } from '../props/factory-models';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { crownGeometry, trunkGeometry, withSway } from '../props/trees';
import type { TreeSpot } from '../props/trees';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setGroundFeet } from '../world/feet';
import { BACKDROP_SIZES, backdropGround, backdropSpots } from './backdrop-layout';
import type { BackdropKind, BackdropSpot, TreeKind } from './backdrop-layout';
import type { Pen } from './layout';
import { modelMaterial } from './props-models';

/** The models there are, in public/props/. A kind without one is not drawn (but as a block). */
export const BACKDROP_FILES: Partial<Record<BackdropKind, string>> = {
  barn: 'level2/backdrop-barn.glb',
};
/** A model as it comes is turned this much (degrees about the vertical) to have its front towards +z (the barn's front: the long side with the row of windows). */
const MODEL_TURN: Readonly<Partial<Record<BackdropKind, number>>> = { barn: -90 };
/** A tree kind's crown colours: tune level2Backdrop.<this>Light / Mid / Dark. */
const CROWN: Readonly<Record<TreeKind, string>> = { treeOrange: 'orange', treeGold: 'gold', treeRed: 'red' };
const TREE_KINDS = Object.keys(CROWN) as TreeKind[];
/** How high a kind's crown is, times the first level's: the orange one round, the gold one tall and slim, the red one low and broad. */
export const CROWN_TALL: Readonly<Record<TreeKind, number>> = { treeOrange: 1, treeGold: 1.45, treeRed: 0.7 };
const isTree = (kind: BackdropKind): kind is TreeKind => kind in CROWN;
/** The crowns differ as the first level's do: balls all told (a share of tree.clumps) and big balls more or fewer, by turns. */
const CROWNS: readonly { lumps: number; big: number }[] = [
  { lumps: 1, big: 0 },
  { lumps: 0.85, big: 1 },
  { lumps: 0.75, big: -1 },
  { lumps: 0.9, big: 0 },
];

/** A block's colour for each kind (light; its shaded sides a step darker). */
const BLOCK: Readonly<Record<BackdropKind, string>> = {
  barn: '#d9523f',
  treeOrange: '#e8772e',
  treeGold: '#f2b23e',
  treeRed: '#b5392a',
};

export interface Level2Backdrop {
  state(): { blocks: boolean; models: string[]; failed: string[]; ready: boolean };
}

export function buildLevel2Backdrop(tune: Tune, parent: Object3D, pen: () => Pen, time?: Ctx['time']): Level2Backdrop {
  const num = (k: string): number => tune.get(`level2Backdrop.${k}` as 'level2Backdrop.back');
  const root = new Group();
  root.name = 'level2-backdrop';
  parent.add(root);
  /** The blocks' shapes and paints: made anew with every build. */
  const made: { geometry: BufferGeometry; material: Material }[] = [];
  const models = new Map<BackdropKind, { model: PlainModel; material: Material; lift: (by: number) => void }>();
  const failed: string[] = [];
  // the trees' paints: one for each crown colour and one for the trunks, the first level's look
  const leaves = Object.fromEntries(TREE_KINDS.map((kind) => [kind, createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' })])) as Record<TreeKind, ReturnType<typeof createToon>>;
  const bark = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  /** Drawn into nothing (but the sun's shadow map): the trunks' shadow posts. */
  const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // (they sway as the first level's trees do, their shadows with them)
  const wind = { value: new Vector4() };
  const depth = new MeshDepthMaterial();
  for (const kind of TREE_KINDS) withSway(leaves[kind].material, wind, 'leaves');
  withSway(bark.material, wind, 'bark');
  withSway(depth, wind, 'depth');
  time?.onTick((_dt, now) => {
    wind.value.set(tune.get('tree.wind'), tune.get('grassCards.windWaves'), tune.get('grassCards.windSpeed') * tune.get('tree.windSpeed'), now);
  });
  /** The trees' shapes: made anew with every build. */
  const grown: BufferGeometry[] = [];
  const col = (k: string): string => tune.get(`level2Backdrop.${k}` as 'level2Backdrop.shadeMid');
  /** A tree of the layout as one of the first level's: as high as the layout has it, top of the crown to the ground. */
  const treeSpot = (p: BackdropSpot, i: number): TreeSpot => {
    const high = BACKDROP_SIZES[p.kind].size[1] * p.size;
    const tall = CROWN_TALL[p.kind as TreeKind];
    const size = high / (tune.get('tree.lift') + tune.get('tree.squash') * (2 * tall - 1)) / tune.get('tree.scale');
    return { x: p.x, z: p.z, size, seed: 41 + i, tall, ...CROWNS[i % CROWNS.length] };
  };
  const buildTrees = (spots: readonly BackdropSpot[]): void => {
    const trees = spots.filter((p) => isTree(p.kind)).map((p, i) => ({ kind: p.kind as TreeKind, spot: treeSpot(p, i) }));
    const add = (name: string, parts: BufferGeometry[], material: Material): void => {
      if (parts.length === 0) return;
      const all = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      grown.push(all);
      const mesh = new Mesh(all, material);
      mesh.name = `level2-backdrop-${name}`;
      mesh.customDepthMaterial = depth;
      addToScene(root, mesh, { cast: true, receive: tune.get('tree.receive') });
    };
    for (const kind of TREE_KINDS) {
      const c = CROWN[kind];
      leaves[kind].set({
        light: col(`${c}Light`),
        mid: col(`${c}Mid`),
        dark: col(`${c}Dark`),
        blend: tune.get('tree.normalBlend'),
        round: [1, 1 / (tune.get('tree.squash') * CROWN_TALL[kind]), 1],
        crease: tune.get('tree.crease'),
        inside: tune.get('tree.inside'),
        insideFrom: tune.get('tree.insideFrom'),
        insideTo: tune.get('tree.insideTo'),
        under: tune.get('tree.under'),
        underFrom: tune.get('tree.underFrom'),
        underTo: tune.get('tree.underTo'),
        rampSoft: tune.get('tree.rampSoft'),
        rampShift: tune.get('tree.rampShift'),
      });
      add(`crowns-${c}`, trees.filter((t) => t.kind === kind).map((t) => crownGeometry(tune, t.spot)), leaves[kind].material);
    }
    bark.set({ light: tune.get('tree.trunk'), mid: tune.get('tree.trunkShade'), dark: tune.get('tree.trunkShade') });
    add('trunks', trees.map((t) => trunkGeometry(tune, t.spot)), bark.material);
    // (each trunk's streak on the ground, as the first level's trees have (src/world/glsl/ground.ts,
    // sun.trunk*): a post as wide and as high as that streak is made for, unseen, that only throws
    // a shadow, so the trunk is joined to its crown's shadow)
    if (tune.get('level2Backdrop.trunkShadows')) {
      const posts = trees.map((t) => {
        const size = t.spot.size * tune.get('tree.scale');
        const high = tune.get('sun.trunkHeight') * size;
        const g = new CylinderGeometry((tune.get('sun.trunkWidth') / 2) * size, (tune.get('sun.trunkWidth') / 2) * size, high, 8, 1);
        g.translate(t.spot.x, high / 2, t.spot.z);
        return g;
      });
      const all = mergeGeometries(posts);
      for (const g of posts) g.dispose();
      grown.push(all);
      const post = new Mesh(all, unseen);
      post.name = 'level2-backdrop-trunk-shadows';
      addToScene(root, post, { cast: true });
    }
  };
  const shade = (hex: string, k: number): string =>
    '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

  const build = (): void => {
    for (const m of made) {
      m.geometry.dispose();
      m.material.dispose();
    }
    made.length = 0;
    for (const g of grown) g.dispose();
    grown.length = 0;
    root.clear();
    const blocks = tune.get('level2Backdrop.blocks');
    // (a model's sides towards the camera are away from the sun: drawn so far up its ramp, as the cream machines on the field are)
    for (const m of models.values()) m.lift(num('frontLift'));
    const spots = backdropSpots(pen(), { back: num('back'), scale: num('scale') });
    // the ground goes on under them in one flat band, bare soil as round the first level's meadow (../world/feet.ts)
    const ground = num('ground');
    setGroundFeet(tune, ground > 0 ? backdropGround(spots, ground, pen()) : []);
    if (!blocks) buildTrees(spots);
    for (const p of spots) {
      if (!blocks && isTree(p.kind)) continue;
      const [w, h, d] = BACKDROP_SIZES[p.kind].size.map((v) => v * p.size);
      const turn = (p.turn * Math.PI) / 180;
      const have = models.get(p.kind);
      let mesh: Mesh;
      if (blocks) {
        const geometry = new BoxGeometry(w, h, d);
        const material = createToon(tune, { ...PLAIN_LOOK, light: BLOCK[p.kind], mid: shade(BLOCK[p.kind], 0.86), dark: shade(BLOCK[p.kind], 0.7) }).material;
        made.push({ geometry, material });
        mesh = new Mesh(geometry, material);
        mesh.position.set(p.x, h / 2, p.z);
        mesh.rotation.y = turn;
      } else if (have) {
        // (as high as its kind, its foot's middle on the spot)
        const box = have.model.geometry.boundingBox!;
        const k = h / Math.max(1e-6, have.model.size.y);
        const own = turn + ((MODEL_TURN[p.kind] ?? 0) * Math.PI) / 180;
        const cx = ((box.min.x + box.max.x) / 2) * k;
        const cz = ((box.min.z + box.max.z) / 2) * k;
        mesh = new Mesh(have.model.geometry, have.material);
        mesh.scale.setScalar(k);
        mesh.rotation.y = own;
        mesh.position.set(p.x - (cx * Math.cos(own) + cz * Math.sin(own)), -box.min.y * k, p.z - (-cx * Math.sin(own) + cz * Math.cos(own)));
      } else continue;
      mesh.name = `level2-backdrop-${p.key}`;
      addToScene(root, mesh, { cast: true });
    }
  };
  build();
  tune.onChange((path) => {
    if (path.startsWith('level2Backdrop.') || path.startsWith('tree.') || path === 'sun.trunkHeight' || path === 'sun.trunkWidth' || path === 'level2.width' || path === 'level2.depth' || path === 'level2.fenceIn') build();
  });
  const kinds = Object.keys(BACKDROP_FILES) as BackdropKind[];
  for (const kind of kinds) {
    loadModelFile(BACKDROP_FILES[kind]!)
      .then((model) => {
        model.geometry.computeBoundingBox();
        const toon = modelMaterial(tune, model.map, ['fence'], 'own', undefined, { mid: 'level2Backdrop.shadeMid', dark: 'level2Backdrop.shadeDark' });
        models.set(kind, { model, material: toon.material, lift: (by) => toon.set({ rampShift: by }) });
        build();
      })
      .catch(() => {
        failed.push(kind);
      });
  }

  return {
    state: () => ({ blocks: tune.get('level2Backdrop.blocks'), models: [...models.keys()], failed: [...failed], ready: models.size + failed.length >= kinds.length }),
  };
}

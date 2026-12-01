// The things on the paper (tune `rocks`, where they stand: ./meadow-things.ts): squat puffs of
// stone with a cushion of grass on top, a bush like a tree crown sat on the ground, a bit of
// fence. The same toon as the sheep, trees and clouds; they throw their shadows onto the ground
// like the trees do. Four meshes in all (stone, grass, bush, wood); with rocks.on off, none.
import { CylinderGeometry, Group, Mesh } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { addToScene } from './add';
import { poseGoing, standAlone } from './away';
import type { Away } from './away';
import { fencePosts, shownThings } from './meadow-things';
import type { MeadowThing } from './meadow-things';
import { puffGeometry } from './puff';
import type { PuffSpec } from './puff';
import { createToon, PLAIN_LOOK } from './toon';

/** A puff of these half sizes and this seed, lumpy like a tree crown but smoother. */
function lump(tune: Tune, seed: number, size: [number, number, number], big: number): PuffSpec {
  const mean = (size[0] + size[1] + size[2]) / 3;
  return {
    seed,
    count: Math.max(4, Math.round(10 * Math.min(1.5, mean))),
    size,
    core: 0.8,
    bigCount: big,
    bigSize: 0.5,
    lobeMin: 0.2,
    lobeMax: 0.34,
    sink: 0.25,
    chain: 0.3,
    lobeScale: [1.1, 0.85, 1.1],
    bump: tune.get('rocks.bump'),
    detail: 2,
    fillet: 0.6,
    creaseWidth: 0.45,
  };
}

/** A puff placed on the map with its middle at (x, y, z). */
function placed(spec: PuffSpec, x: number, y: number, z: number): BufferGeometry {
  const g = puffGeometry(spec);
  g.deleteAttribute('puffCenter');
  g.translate(x, y, z);
  return g;
}

function rockParts(tune: Tune, t: MeadowThing): { stone: BufferGeometry; cap: BufferGeometry } {
  const r = t.size * tune.get('rocks.scale');
  const h = r * tune.get('rocks.squash');
  const y = h * (1 - 2 * tune.get('rocks.sink'));
  const stone = placed(lump(tune, t.seed, [r, h, r], 3), t.x, y, t.z);
  const cw = r * tune.get('rocks.capWidth');
  const ch = h * tune.get('rocks.capHeight');
  const cap = placed(lump(tune, t.seed + 100, [cw, ch, cw], 4), t.x, y + h * tune.get('rocks.capLift'), t.z);
  return { stone, cap };
}

function bushPart(tune: Tune, t: MeadowThing): BufferGeometry {
  const r = t.size * tune.get('rocks.scale');
  const h = r * tune.get('rocks.bushSquash');
  return placed(lump(tune, t.seed, [r, h, r], 5), t.x, 0.8 * h, t.z);
}

function fenceParts(tune: Tune, t: MeadowThing): BufferGeometry[] {
  const posts = fencePosts(t);
  const tall = tune.get('rocks.postHeight');
  const pr = tune.get('rocks.postRadius');
  const rr = tune.get('rocks.railRadius');
  const out: BufferGeometry[] = [];
  posts.forEach(([x, z], i) => {
    // posts a little uneven in height and lean, as if knocked in by hand
    const lean = 0.06 * Math.sin(t.seed * 3.1 + i * 2.3);
    const h = tall * (1 + 0.08 * Math.sin(t.seed + i * 1.7));
    const g = new CylinderGeometry(pr, pr * 1.15, h, 7, 1, false);
    g.rotateZ(lean);
    g.translate(x, h / 2, z);
    out.push(g);
  });
  for (let i = 0; i + 1 < posts.length; i++) {
    const [ax, az] = posts[i];
    const [bx, bz] = posts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    for (const at of [0.42, 0.78]) {
      const g = new CylinderGeometry(rr, rr, len + 2 * pr, 6, 1, false);
      g.rotateZ(Math.PI / 2);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, tall * at, (az + bz) / 2);
      out.push(g);
    }
  }
  for (const g of out) g.deleteAttribute('uv');
  return out;
}

/** Changing one of these means the meshes are built again; the colours are only uniforms. */
const SHAPE_KEYS: ReadonlySet<string> = new Set(
  ['on', 'scale', 'squash', 'bump', 'sink', 'capWidth', 'capHeight', 'capLift', 'bushSquash', 'postHeight', 'postRadius', 'railRadius'].map((k) => `rocks.${k}`),
);

export function buildMeadowThings({ scene, tune }: Ctx): Group {
  const root = new Group();
  root.name = 'meadow things';
  const puffLook = { ...PLAIN_LOOK, blend: 0.45, crease: 0.45, under: 0.45, underFrom: -0.6, underTo: 0.4 };
  const stone = createToon(tune, { ...puffLook, light: tune.get('rocks.stoneLight'), mid: tune.get('rocks.stoneMid'), dark: tune.get('rocks.stoneDark') });
  const grass = createToon(tune, { ...puffLook, light: tune.get('rocks.capLight'), mid: tune.get('rocks.capMid'), dark: tune.get('rocks.capDark') });
  const bush = createToon(tune, { ...puffLook, light: tune.get('rocks.bushLight'), mid: tune.get('rocks.bushMid'), dark: tune.get('rocks.bushDark') });
  const wood = createToon(tune, { ...PLAIN_LOOK, light: tune.get('rocks.wood'), mid: tune.get('rocks.wood'), dark: tune.get('rocks.woodShade') });

  const applyLook = (): void => {
    const squash = tune.get('rocks.squash');
    stone.set({ light: tune.get('rocks.stoneLight'), mid: tune.get('rocks.stoneMid'), dark: tune.get('rocks.stoneDark'), round: [1, 1 / squash, 1] });
    grass.set({ light: tune.get('rocks.capLight'), mid: tune.get('rocks.capMid'), dark: tune.get('rocks.capDark'), round: [1, 1 / (squash * tune.get('rocks.capHeight')), 1] });
    bush.set({ light: tune.get('rocks.bushLight'), mid: tune.get('rocks.bushMid'), dark: tune.get('rocks.bushDark'), round: [1, 1 / tune.get('rocks.bushSquash'), 1] });
    wood.set({ light: tune.get('rocks.wood'), mid: tune.get('rocks.wood'), dark: tune.get('rocks.woodShade') });
  };

  // Each thing by itself, for taking them away one by one (userData.away below): made the first
  // time that is asked for, never in a game that does not ask.
  const alone = new Group();
  alone.name = 'meadow things going';
  alone.visible = false;
  let alonePivots: Group[] = [];
  const clearAlone = (): void => {
    alone.traverse((child) => {
      if (child instanceof Mesh) child.geometry.dispose();
    });
    alone.clear();
    alonePivots = [];
  };
  const buildAlone = (): void => {
    clearAlone();
    alonePivots = shownThings(tune).map((t) => {
      let pivot: Group;
      if (t.kind === 'rock') {
        const { stone: s, cap } = rockParts(tune, t);
        pivot = standAlone(t.x, t.z, [new Mesh(s, stone.material), new Mesh(cap, grass.material)]);
      } else if (t.kind === 'bush') {
        pivot = standAlone(t.x, t.z, [new Mesh(bushPart(tune, t), bush.material)]);
      } else {
        const parts = fenceParts(tune, t);
        const merged = mergeGeometries(parts) ?? parts[0];
        for (const part of parts) if (part !== merged) part.dispose();
        pivot = standAlone((t.x + (t.toX ?? t.x)) / 2, (t.z + (t.toZ ?? t.z)) / 2, [new Mesh(merged, wood.material)]);
      }
      addToScene(alone, pivot, { cast: true, receive: false });
      return pivot;
    });
  };
  // How far each thing is gone (0 = it stands .. 1 = gone), in the order of shownThings. With all
  // at 0 the merged meshes are drawn, as always.
  const away: Away = (gone) => {
    const things = shownThings(tune);
    if (alonePivots.length !== things.length) buildAlone();
    const any = things.some((_, i) => (gone[i] ?? 0) > 0);
    root.visible = !any;
    alone.visible = any;
    if (any) alonePivots.forEach((pivot, i) => poseGoing(pivot, gone[i] ?? 0, i % 2 === 0 ? 1 : -1, things[i].kind === 'fence'));
  };
  root.userData.away = away;

  const applyShape = (): void => {
    root.children.forEach((child) => (child as Mesh).geometry.dispose());
    root.clear();
    clearAlone();
    const things = shownThings(tune);
    if (things.length === 0) return;
    const stones: BufferGeometry[] = [];
    const caps: BufferGeometry[] = [];
    const bushes: BufferGeometry[] = [];
    const fences: BufferGeometry[] = [];
    for (const t of things) {
      if (t.kind === 'rock') {
        const { stone: s, cap } = rockParts(tune, t);
        stones.push(s);
        caps.push(cap);
      } else if (t.kind === 'bush') bushes.push(bushPart(tune, t));
      else fences.push(...fenceParts(tune, t));
    }
    const add = (parts: BufferGeometry[], material: Mesh['material'], name: string): void => {
      if (parts.length === 0) return;
      const merged = mergeGeometries(parts);
      for (const p of parts) p.dispose();
      if (!merged) return;
      const mesh = new Mesh(merged, material);
      mesh.name = name;
      addToScene(root, mesh, { cast: true, receive: false });
    };
    add(stones, stone.material, 'meadow-stones');
    add(caps, grass.material, 'meadow-stone-grass');
    add(bushes, bush.material, 'meadow-bushes');
    add(fences, wood.material, 'meadow-fence');
  };

  addToScene(scene, root, { cast: true });
  addToScene(scene, alone, { cast: true });
  applyShape();
  applyLook();
  tune.onChange((path) => {
    if (!path.startsWith('rocks.')) return;
    if (SHAPE_KEYS.has(path)) applyShape();
    applyLook();
  });
  return root;
}

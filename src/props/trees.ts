import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, MeshDepthMaterial, Mesh, Vector4 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { addToScene } from './add';
import { poseGoing, standAlone } from './away';
import type { Away } from './away';
import { buildPuff } from './puff';
import type { PuffSpec } from './puff';
import { createToon, PLAIN_LOOK } from './toon';

export interface TreeSpot {
  /** Where the trunk stands on the map, metres. */
  x: number;
  z: number;
  /** Radius of the crown, metres. */
  size: number;
  /** Balls in the crown, as a share of tune `tree.clumps`. */
  lumps: number;
  /** Big balls that give the crown its outline (tune `tree.bigClumps` is added to this). */
  big: number;
  /** Shape of the crown: same seed, same crown. */
  seed: number;
  /** The crown is this many times as high as tune `tree.squash` has it, the same length of trunk under it (not given: 1). */
  tall?: number;
}

/**
 * A few trees on the soil along the far edge of the paper, in three loose groups: three in the
 * far left corner, a small one near the middle (left of where the cloud starts), one in the far right corner. On the far edge a
 * crown stands up over the paper beyond the map, so it hides no ground where grass can grow, the
 * open meadow or the counter in the top right. The trunks stand 0.45 to 0.8 m in from the map's
 * outline: sheep turn back well before that (tests/props-trees.test.ts runs the flock to check).
 *
 * The order matters: tune `tree.count` shows the first N, and the first three are one of each group.
 */
export const TREES: readonly TreeSpot[] = [
  { x: -14.0, z: -11.7, size: 1.35, lumps: 1, big: 0, seed: 21 },
  { x: 13.8, z: -11.75, size: 1.22, lumps: 0.85, big: 1, seed: 22 },
  { x: 1.2, z: -12.05, size: 0.78, lumps: 0.7, big: -1, seed: 23 },
  { x: -11.6, z: -11.85, size: 0.95, lumps: 0.8, big: -1, seed: 24 },
  { x: -15.75, z: -9.6, size: 0.82, lumps: 0.75, big: 0, seed: 25 },
]

/** The trees that are shown: the first tune `tree.count` of TREES. */
export function shownTrees(tune: Tune): readonly TreeSpot[] {
  return TREES.slice(0, Math.max(0, Math.min(TREES.length, Math.round(tune.get('tree.count')))));
}

/** The crown of one tree as a puff, from the shared settings in tune `tree.*` and the spot's own. */
export function crownSpec(tune: Tune, spot: TreeSpot): PuffSpec {
  const size = spot.size * tune.get('tree.scale');
  return {
    seed: spot.seed,
    count: Math.max(1, Math.round(tune.get('tree.clumps') * spot.lumps)),
    size: [size, size * tune.get('tree.squash') * (spot.tall ?? 1), size],
    core: tune.get('tree.core'),
    bigCount: Math.max(0, tune.get('tree.bigClumps') + spot.big),
    bigSize: tune.get('tree.bigSize'),
    lobeMin: tune.get('tree.lobeMin'),
    lobeMax: tune.get('tree.lobeMax'),
    sink: tune.get('tree.sink'),
    chain: tune.get('tree.chain'),
    lobeScale: [tune.get('tree.lobeWide'), tune.get('tree.lobeHigh'), tune.get('tree.lobeWide')],
    bump: tune.get('tree.bump'),
    detail: tune.get('tree.detail'),
    fillet: tune.get('tree.fillet'),
    creaseWidth: tune.get('tree.creaseWidth'),
  };
}

/** Height of the middle of a tree's crown, and of the top of the crown, metres. */
export function treeHeights(tune: Tune, spot: TreeSpot): { crown: number; top: number } {
  const size = spot.size * tune.get('tree.scale');
  const tall = spot.tall ?? 1;
  const crown = size * (tune.get('tree.lift') + tune.get('tree.squash') * (tall - 1));
  return { crown, top: crown + size * tune.get('tree.squash') * tall };
}

// How much of each tree of TREES stands (1; less while it is taken away, 0 once gone), for the
// ground, which paints round each tree's foot. One list for each tune store.
const standing = new WeakMap<object, { share: number[]; heard: (() => void)[] }>();
const standOf = (tune: Tune): { share: number[]; heard: (() => void)[] } => {
  let s = standing.get(tune);
  if (!s) {
    s = { share: TREES.map(() => 1), heard: [] };
    standing.set(tune, s);
  }
  return s;
};

/** How much of each tree of TREES stands, 0 .. 1 (all 1 unless something is taking them away). */
export function treeStand(tune: Tune): readonly number[] {
  return standOf(tune).share;
}

/** Call `heard` whenever that changes. */
export function onTreeStand(tune: Tune, heard: () => void): void {
  standOf(tune).heard.push(heard);
}

function setTreeStand(tune: Tune, share: readonly number[]): void {
  const s = standOf(tune);
  let changed = false;
  for (let i = 0; i < s.share.length; i++) {
    const next = share[i] ?? 1;
    if (next !== s.share[i]) {
      s.share[i] = next;
      changed = true;
    }
  }
  if (changed) for (const heard of s.heard) heard();
}

/** Changing one of these means the trees are built again; every other `tree.*` value is a uniform. */
const SHAPE_KEYS: ReadonlySet<string> = new Set(
  ['count', 'scale', 'receive', 'clumps', 'squash', 'core', 'bigClumps', 'bigSize', 'lobeMin', 'lobeMax', 'sink', 'chain', 'lobeWide', 'lobeHigh', 'bump', 'detail', 'fillet', 'creaseWidth', 'lift', 'trunkRadius', 'trunkTaper'].map(
    (key) => `tree.${key}`,
  ),
);

/** One geometry out of several with the same attributes (all indexed). */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = new BufferGeometry();
  const names = Object.keys(parts[0].attributes);
  const vertices = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  for (const name of names) {
    const size = parts[0].attributes[name].itemSize;
    const data = new Float32Array(vertices * size);
    let at = 0;
    for (const g of parts) {
      const a = g.attributes[name];
      for (let i = 0; i < a.count * size; i++) data[at + i] = (a.array as ArrayLike<number>)[i];
      at += a.count * size;
    }
    merged.setAttribute(name, new BufferAttribute(data, size));
  }
  const indexCount = parts.reduce((n, g) => n + (g.index as BufferAttribute).count, 0);
  const index = vertices > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let at = 0;
  let base = 0;
  for (const g of parts) {
    const ix = (g.index as BufferAttribute).array;
    for (let i = 0; i < ix.length; i++) index[at + i] = ix[i] + base;
    at += ix.length;
    base += g.attributes.position.count;
  }
  merged.setIndex(new BufferAttribute(index, 1));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * `treeSway` for every vertex: the foot of its tree (x, z) and how much it sways (0 at the
 * ground, 1 at the top of the crown, growing with the square of the height).
 */
function swayAttribute(positions: ArrayLike<number>, count: number, spot: TreeSpot, top: number, dy = 0): BufferAttribute {
  const sway = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    const h = Math.min(Math.max((positions[v * 3 + 1] + dy) / top, 0), 1);
    sway[v * 3] = spot.x;
    sway[v * 3 + 1] = spot.z;
    sway[v * 3 + 2] = h * h;
  }
  return new BufferAttribute(sway, 3);
}

/** The crown of one tree, in map coordinates. */
export function crownGeometry(tune: Tune, spot: TreeSpot): BufferGeometry {
  const data = buildPuff(crownSpec(tune, spot));
  const { crown, top } = treeHeights(tune, spot);
  const positions = new Float32Array(data.positions);
  for (let v = 0; v < data.vertexCount; v++) {
    positions[v * 3] += spot.x;
    positions[v * 3 + 1] += crown;
    positions[v * 3 + 2] += spot.z;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(data.normals, 3));
  g.setAttribute('puffCrease', new BufferAttribute(data.creases, 1));
  g.setAttribute('puffUnit', new BufferAttribute(data.units, 3));
  g.setAttribute('treeSway', swayAttribute(positions, data.vertexCount, spot, top));
  g.setIndex(new BufferAttribute(data.indices, 1));
  return g;
}

/** A short trunk from the ground up into the middle of the crown, a little thicker at the foot. */
export function trunkGeometry(tune: Tune, spot: TreeSpot): BufferGeometry {
  const { crown, top } = treeHeights(tune, spot);
  const radius = spot.size * tune.get('tree.scale') * tune.get('tree.trunkRadius');
  const g = new CylinderGeometry(radius, radius * tune.get('tree.trunkTaper'), crown, 8, 1, true);
  g.translate(spot.x, crown / 2, spot.z);
  g.deleteAttribute('uv');
  g.setAttribute('treeSway', swayAttribute(g.attributes.position.array, g.attributes.position.count, spot, top));
  return g;
}

// ASCII only (tests/glsl-ascii.test.ts). The same two waves as the grass tops (src/grass/cards/glsl.ts),
// phased by where the tree stands, so trees and grass move with one wind along x.
const SWAY_PARS = /* glsl */ `
attribute vec3 treeSway;   // foot of the tree (x, z), share of the sway (0 at the ground, 1 at the top)
uniform vec4 uTreeWind;    // metres at the top, waves per metre, speed, game time
`;
const SWAY_MAIN = /* glsl */ `
#include <begin_vertex>
transformed.x += treeSway.z * uTreeWind.x * (sin(dot(treeSway.xy, vec2(0.83, 0.37)) * uTreeWind.y + uTreeWind.w * uTreeWind.z)
  + 0.5 * sin(dot(treeSway.xy, vec2(-0.29, 0.91)) * uTreeWind.y * 2.3 + uTreeWind.w * uTreeWind.z * 1.7)) / 1.5;
`;

/** Adds the sway to a material (its own onBeforeCompile runs first). */
export function withSway(material: Material, wind: { value: Vector4 }, key: string): void {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uTreeWind = wind;
    if (!shader.vertexShader.includes('#include <begin_vertex>')) throw new Error('tree sway: begin_vertex not found');
    shader.vertexShader = SWAY_PARS + shader.vertexShader.replace('#include <begin_vertex>', SWAY_MAIN);
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-tree-sway-${key}`;
}

/**
 * The trees: all crowns in one mesh, all trunks in another, so a few trees cost two draws (and
 * two more in the shadow pass). They throw shadows that sway with them; whether they take any
 * is tune `tree.receive`.
 */
export function buildTrees({ scene, tune, time }: Ctx): Group {
  const root = new Group();
  root.name = 'trees';

  const wind = { value: new Vector4() };
  const leaves = createToon(tune, { ...PLAIN_LOOK, light: tune.get('tree.leafLight'), mid: tune.get('tree.leafMid'), dark: tune.get('tree.leafDark') });
  const bark = createToon(tune, { ...PLAIN_LOOK, light: tune.get('tree.trunk'), mid: tune.get('tree.trunk'), dark: tune.get('tree.trunk') });
  const depth = new MeshDepthMaterial();
  withSway(leaves.material, wind, 'leaves');
  withSway(bark.material, wind, 'bark');
  withSway(depth, wind, 'depth');

  const applyLook = (): void => {
    leaves.set({
      light: tune.get('tree.leafLight'),
      mid: tune.get('tree.leafMid'),
      dark: tune.get('tree.leafDark'),
      blend: tune.get('tree.normalBlend'),
      // The normal of an ellipsoid: its unit position over its half sizes.
      round: [1, 1 / tune.get('tree.squash'), 1],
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
    const brown = tune.get('tree.trunk');
    bark.set({ light: brown, mid: tune.get('tree.trunkShade'), dark: tune.get('tree.trunkShade') });
  };

  // Each tree by itself, for taking them away one by one (userData.away below): made the first
  // time that is asked for, never in a game that does not ask.
  const alone = new Group();
  alone.name = 'trees going';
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
    alonePivots = shownTrees(tune).map((spot) => {
      const meshes = [new Mesh(crownGeometry(tune, spot), leaves.material), new Mesh(trunkGeometry(tune, spot), bark.material)];
      for (const mesh of meshes) mesh.customDepthMaterial = depth;
      const pivot = standAlone(spot.x, spot.z, meshes);
      addToScene(alone, pivot, { cast: true, receive: tune.get('tree.receive') });
      return pivot;
    });
  };
  // How far each tree is gone (0 = it stands .. 1 = gone), in the order of shownTrees. With all at
  // 0 the merged meshes are drawn, as always. The ground is told too (treeStand).
  const away: Away = (gone) => {
    const spots = shownTrees(tune);
    if (alonePivots.length !== spots.length) buildAlone();
    const any = spots.some((_, i) => (gone[i] ?? 0) > 0);
    root.visible = !any;
    alone.visible = any;
    if (any) alonePivots.forEach((pivot, i) => poseGoing(pivot, gone[i] ?? 0, i % 2 === 0 ? -1 : 1));
    setTreeStand(tune, TREES.map((_, i) => 1 - Math.min(1, Math.max(0, gone[i] ?? 0))));
  };
  root.userData.away = away;

  const applyShape = (): void => {
    root.children.forEach((child) => (child as Mesh).geometry.dispose());
    root.clear();
    clearAlone();
    const spots = shownTrees(tune);
    if (spots.length === 0) return;
    const crowns = new Mesh(merge(spots.map((spot) => crownGeometry(tune, spot))), leaves.material);
    crowns.name = 'tree-crowns';
    const trunks = new Mesh(merge(spots.map((spot) => trunkGeometry(tune, spot))), bark.material);
    trunks.name = 'tree-trunks';
    for (const mesh of [crowns, trunks]) {
      mesh.customDepthMaterial = depth;
      addToScene(root, mesh, { cast: true, receive: tune.get('tree.receive') });
    }
  };

  addToScene(scene, root, { cast: true });
  addToScene(scene, alone, { cast: true });
  applyShape();
  applyLook();
  tune.onChange((path) => {
    if (!path.startsWith('tree.')) return;
    if (SHAPE_KEYS.has(path)) applyShape();
    applyLook();
  });
  time.onTick((_dt, now) => {
    wind.value.set(
      tune.get('tree.wind'),
      tune.get('grassCards.windWaves'),
      tune.get('grassCards.windSpeed') * tune.get('tree.windSpeed'),
      now,
    );
  });

  return root;
}

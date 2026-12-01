import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  DataTexture,
  DstColorFactor,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MinEquation,
  OneFactor,
  MeshDepthMaterial,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import type { Material, MeshStandardMaterial, Object3D, Texture, WebGLProgramParametersWithUniforms } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { mulberry32 } from '../world/layout';
import { readTerrain } from '../world/params';
import { parseVariants } from '../world/variant';
import { addToScene } from './add';
import {
  blobFragment,
  blobVertex,
  gradedColourLine,
  gradeFragmentPars,
  growFragmentMain,
  growFragmentPars,
  growVertexMain,
  growVertexPars,
  patchFragment,
  TOON_COLOUR_LINE,
} from './glsl/farm';
import { HAY_SPREAD, LAYOUTS, MODEL_KINDS, MODELS, placeLayout, swapKind } from './farm-layout';
import type { Layout, LayoutName, ModelKind, Placed, PropSizes, SizeKey } from './farm-layout';
import { buildPuff } from './puff';
import type { PuffSpec } from './puff';
import { createToon, PLAIN_LOOK } from './toon';
import type { ToonLook } from './toon';

// Farm things on the edge of the paper: fences, a barn, a shed, small things (models in
// public/props/) and haystacks (puffs). Three layouts to compare, tune scene.layout / ?variant=scene=.
//
// Cost: all models share one material, their colour pictures drawn into one atlas, and are merged
// into one mesh; the haystacks are a second mesh and the soft shadows on the paper a third (no
// shadow pass). So 2 + 2 draws in the shadow pass, 1 more in the picture.
//
// The models load in the background; until they are there nothing is drawn, then the things
// grow in. A missing file means that thing is left out, nothing more.

const LAYOUT_NAMES: readonly LayoutName[] = ['none', 'a', 'b', 'c'];

/** Atlas: 4 x 4 tiles of TILE pixels, one per model kind, each with a GUTTER of stretched edge round it. */
const TILE = 512;
const GUTTER = 8;
const GRID = 4;
const ATLAS = TILE * GRID;

/** Haystack shape (src/props/puff.ts), radii as a share of its half width. Set on screen. */
const HAY_SHAPE = {
  count: 14,
  core: 0.72,
  bigCount: 4,
  bigSize: 0.46,
  lobeMin: 0.2,
  lobeMax: 0.32,
  sink: 0.2,
  chain: 0.4,
  lobeScale: [1.15, 0.8, 1.15],
  bump: 0.35,
  detail: 2,
  fillet: 0.6,
  creaseWidth: 0.45,
  /** The middle of the puff is this share of its half height above the ground (below 1: sunk in a little). */
  lift: 0.85,
} as const;

/** A model ready to be copied into the merged mesh, in its own coordinates (foot at the origin, front +z). */
interface Part {
  positions: Float32Array;
  normals: Float32Array;
  smooth: Float32Array;
  uvs: Float32Array;
  index: ArrayLike<number>;
  /** Middle and half size of its bounding box, for puffUnit. */
  center: Vector3;
  half: Vector3;
}

/** Changing one of these lays the things out again; the rest of scene.* are uniforms. */
const SHAPE_KEYS: ReadonlySet<string> = new Set(
  [
    'layout',
    'barn',
    'shed',
    'scale',
    'fenceSize',
    'barnSize',
    'shedSize',
    'troughSize',
    'barrelSize',
    'scarecrowSize',
    'signSize',
    'milkCanSize',
    'vaneSize',
    'haySize',
    'fenceOverlap',
    'smooth',
    'shadowPad',
    'shadowReach',
    'shadowSoft',
    'patchPad',
    'patchBand',
    'patchBridge',
    'shadowFrom',
    'growSpread',
  ].map((k) => `scene.${k}`),
);
/** ... and of these, the ones after which the things grow in again. */
const REGROW_KEYS: ReadonlySet<string> = new Set(['scene.layout', 'scene.barn', 'scene.shed']);

const SIZE_KEYS: readonly SizeKey[] = ['fenceSize', 'barnSize', 'shedSize', 'troughSize', 'barrelSize', 'scarecrowSize', 'signSize', 'milkCanSize', 'vaneSize', 'haySize'];

export function readSizes(tune: Tune): PropSizes {
  const sizes = {} as Record<SizeKey, number>;
  for (const key of SIZE_KEYS) sizes[key] = tune.get(`scene.${key}`);
  return { scale: tune.get('scene.scale'), sizes, fenceOverlap: tune.get('scene.fenceOverlap') };
}

/** The layout tune scene.layout names, with the barn and shed swapped as scene.barn / scene.shed say. */
export function currentLayout(tune: Tune): Layout {
  const layout = LAYOUTS[tune.get('scene.layout')];
  const barn = tune.get('scene.barn');
  const shed = tune.get('scene.shed');
  return { spots: layout.spots.map((s) => ({ ...s, kind: swapKind(s.kind, barn, shed) })), fences: layout.fences };
}

/** The things of the current layout in their places. */
export function placedThings(tune: Tune): Placed[] {
  return placeLayout(currentLayout(tune), readSizes(tune));
}

/** Normals smoothed across every edge: area-weighted face normals summed per position. */
function smoothNormals(positions: Float32Array, index: ArrayLike<number>): Float32Array {
  const key = (i: number): string =>
    `${Math.round(positions[i * 3] * 1e4)},${Math.round(positions[i * 3 + 1] * 1e4)},${Math.round(positions[i * 3 + 2] * 1e4)}`;
  const count = positions.length / 3;
  const slot = new Int32Array(count);
  const slots = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const k = key(i);
    let s = slots.get(k);
    if (s === undefined) {
      s = slots.size;
      slots.set(k, s);
    }
    slot[i] = s;
  }
  const sum = new Float32Array(slots.size * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
    a.fromArray(positions, i * 3);
    b.fromArray(positions, j * 3).sub(a);
    c.fromArray(positions, k * 3).sub(a);
    b.cross(c); // length = twice the area
    for (const v of [i, j, k]) {
      sum[slot[v] * 3] += b.x;
      sum[slot[v] * 3 + 1] += b.y;
      sum[slot[v] * 3 + 2] += b.z;
    }
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    a.fromArray(sum, slot[i] * 3).normalize();
    a.toArray(out, i * 3);
  }
  return out;
}

function findMesh(root: Object3D): Mesh | null {
  let found: Mesh | null = null;
  root.traverse((o) => {
    if (!found && (o as Mesh).isMesh) found = o as Mesh;
  });
  return found;
}

/** The model as plain arrays; its colour picture is drawn into the atlas tile `tile`. */
function toPart(root: Object3D, draw: (image: CanvasImageSource) => void): Part | null {
  root.updateMatrixWorld(true);
  const mesh = findMesh(root);
  if (!mesh) return null;
  const geometry = (mesh.geometry as BufferGeometry).clone().applyMatrix4(mesh.matrixWorld);
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  // The loader may hand out interleaved attributes: copy them out one item at a time.
  const flat = (name: string, size: number): Float32Array => {
    const a = geometry.getAttribute(name);
    const out = new Float32Array(geometry.attributes.position.count * size);
    if (!a) return out;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    return out;
  };
  const positions = flat('position', 3);
  const count = positions.length / 3;
  const index = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: count }, (_, i) => i);
  const normals = flat('normal', 3);
  const uvs = flat('uv', 2);
  // Keep the picture inside its tile, whatever the model's wrapping.
  for (let i = 0; i < uvs.length; i++) uvs[i] = Math.min(1, Math.max(0, uvs[i]));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const center = box.getCenter(new Vector3());
  const half = box.getSize(new Vector3()).multiplyScalar(0.5).max(new Vector3(1e-3, 1e-3, 1e-3));

  const material = mesh.material as MeshStandardMaterial;
  const map: Texture | null = material.map ?? null;
  if (map?.image) draw(map.image as CanvasImageSource);
  // Only the colour picture is used: free everything the loader made.
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of ([] as Material[]).concat(m.material)) {
      for (const value of Object.values(mat)) if ((value as Texture)?.isTexture) (value as Texture).dispose();
      mat.dispose();
    }
  });
  const image = map?.image as { close?: () => void } | undefined;
  image?.close?.();
  geometry.dispose();

  return { positions, normals, smooth: smoothNormals(positions, index), uvs, index, center, half };
}

/** Adds the grow-in to a material (its own onBeforeCompile runs first). */
function withGrow(material: Material, grow: { value: Vector4 }, key: string, fade: boolean): void {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPropGrow = grow;
    if (!shader.vertexShader.includes('#include <begin_vertex>')) throw new Error('farm: begin_vertex not found');
    shader.vertexShader = growVertexPars + shader.vertexShader.replace('#include <begin_vertex>', growVertexMain);
    if (fade) {
      if (!shader.fragmentShader.includes('void main() {')) throw new Error('farm: fragment main not found');
      shader.fragmentShader = growFragmentPars + shader.fragmentShader.replace('void main() {', `void main() {\n${growFragmentMain}`);
    }
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-farm-grow-${key}`;
}

/** The toon colours multiply the graded colour picture instead of standing alone. */
function withGrade(material: Material, grade: { value: Vector4 }, tint: { value: Color }, grain: { value: Vector3 }): void {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPropGrade = grade;
    shader.uniforms.uPropTint = tint;
    shader.uniforms.uPropGrain = grain;
    if (!shader.fragmentShader.includes(TOON_COLOUR_LINE)) throw new Error('farm: toon colour line not found');
    shader.fragmentShader = gradeFragmentPars + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine);
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-farm-grade`;
}

/** Where on the map the shadows fall, as a unit vector (x, z), and how long a shadow is per metre of height. */
function shadowFall(tune: Tune): { dir: Vector2; perMetre: number } {
  const az = (tune.get('light.azimuth') * Math.PI) / 180;
  const el = (Math.max(5, tune.get('light.elevation')) * Math.PI) / 180;
  return { dir: new Vector2(Math.cos(az), Math.sin(az)), perMetre: 1 / Math.tan(el) };
}

/** How late each thing starts growing: a wave from left to right, with a little noise. */
function growDelays(placed: Placed[], spread: number): number[] {
  if (placed.length === 0) return [];
  const xs = placed.map((p) => p.x);
  const lo = Math.min(...xs);
  const span = Math.max(1e-3, Math.max(...xs) - lo);
  const rand = mulberry32(7);
  return placed.map((p) => spread * (0.75 * ((p.x - lo) / span) + 0.25 * rand()));
}

/** All models of `placed` in one geometry, in map coordinates. */
function thingsGeometry(placed: Placed[], parts: Map<ModelKind, Part>, delays: number[], smooth: number): BufferGeometry | null {
  const items = placed.map((p, i) => ({ p, part: p.kind === 'hay' ? undefined : parts.get(p.kind), delay: delays[i] })).filter((it) => it.part);
  if (items.length === 0) return null;
  const vertices = items.reduce((n, it) => n + it.part!.positions.length / 3, 0);
  const indices = items.reduce((n, it) => n + it.part!.index.length, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const unit = new Float32Array(vertices * 3);
  const grow = new Float32Array(vertices * 3);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const n = new Vector3();
  const s = new Vector3();
  let v0 = 0;
  let i0 = 0;
  for (const { p, part, delay } of items) {
    const pt = part!;
    const tile = MODEL_KINDS.indexOf(p.kind as ModelKind);
    const tu = (tile % GRID) * TILE + GUTTER;
    const tv = Math.floor(tile / GRID) * TILE + GUTTER;
    const inner = TILE - 2 * GUTTER;
    const c = Math.cos(p.turn);
    const sn = Math.sin(p.turn);
    const count = pt.positions.length / 3;
    for (let v = 0; v < count; v++) {
      const x = pt.positions[v * 3] * p.scale;
      const y = pt.positions[v * 3 + 1] * p.scale;
      const z = pt.positions[v * 3 + 2] * p.scale;
      const o = (v0 + v) * 3;
      // three's rotation.y.
      position[o] = p.x + x * c + z * sn;
      position[o + 1] = y;
      position[o + 2] = p.z - x * sn + z * c;
      n.fromArray(pt.normals, v * 3);
      s.fromArray(pt.smooth, v * 3);
      n.lerp(s, smooth).normalize();
      normal[o] = n.x * c + n.z * sn;
      normal[o + 1] = n.y;
      normal[o + 2] = -n.x * sn + n.z * c;
      // puffUnit: the position in a box of half size 1 round the model's middle, turned with it.
      const ux = (pt.positions[v * 3] - pt.center.x) / pt.half.x;
      const uz = (pt.positions[v * 3 + 2] - pt.center.z) / pt.half.z;
      unit[o] = ux * c + uz * sn;
      unit[o + 1] = (pt.positions[v * 3 + 1] - pt.center.y) / pt.half.y;
      unit[o + 2] = -ux * sn + uz * c;
      grow[o] = p.x;
      grow[o + 1] = p.z;
      grow[o + 2] = delay;
      uv[(v0 + v) * 2] = (tu + pt.uvs[v * 2] * inner) / ATLAS;
      uv[(v0 + v) * 2 + 1] = (tv + pt.uvs[v * 2 + 1] * inner) / ATLAS;
    }
    for (let k = 0; k < pt.index.length; k++) index[i0 + k] = pt.index[k] + v0;
    v0 += count;
    i0 += pt.index.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('puffUnit', new BufferAttribute(unit, 3));
  g.setAttribute('propGrow', new BufferAttribute(grow, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** A haystack as a puff, its foot on the map. */
export function haySpec(p: Placed): PuffSpec {
  const r = p.width / 2;
  return {
    seed: p.seed,
    count: HAY_SHAPE.count,
    size: [r, p.height / 2, r],
    core: HAY_SHAPE.core,
    bigCount: HAY_SHAPE.bigCount,
    bigSize: HAY_SHAPE.bigSize,
    lobeMin: HAY_SHAPE.lobeMin,
    lobeMax: HAY_SHAPE.lobeMax,
    sink: HAY_SHAPE.sink,
    chain: HAY_SHAPE.chain,
    lobeScale: HAY_SHAPE.lobeScale,
    bump: HAY_SHAPE.bump,
    detail: HAY_SHAPE.detail,
    fillet: HAY_SHAPE.fillet,
    creaseWidth: HAY_SHAPE.creaseWidth,
  };
}

function hayGeometry(placed: Placed[], delays: number[]): BufferGeometry | null {
  const stacks = placed.map((p, i) => ({ p, delay: delays[i] })).filter((it) => it.p.kind === 'hay');
  if (stacks.length === 0) return null;
  const built = stacks.map(({ p }) => buildPuff(haySpec(p)));
  const vertices = built.reduce((n, d) => n + d.vertexCount, 0);
  const indices = built.reduce((n, d) => n + d.indices.length, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const crease = new Float32Array(vertices);
  const unit = new Float32Array(vertices * 3);
  const grow = new Float32Array(vertices * 3);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  let v0 = 0;
  let i0 = 0;
  stacks.forEach(({ p, delay }, k) => {
    const d = built[k];
    const lift = (p.height / 2) * HAY_SHAPE.lift;
    for (let v = 0; v < d.vertexCount; v++) {
      const o = (v0 + v) * 3;
      position[o] = d.positions[v * 3] + p.x;
      position[o + 1] = Math.max(0, d.positions[v * 3 + 1] + lift);
      position[o + 2] = d.positions[v * 3 + 2] + p.z;
      normal.set(d.normals.subarray(v * 3, v * 3 + 3), o);
      unit.set(d.units.subarray(v * 3, v * 3 + 3), o);
      crease[v0 + v] = d.creases[v];
      grow[o] = p.x;
      grow[o + 1] = p.z;
      grow[o + 2] = delay;
    }
    for (let j = 0; j < d.indices.length; j++) index[i0 + j] = d.indices[j] + v0;
    v0 += d.vertexCount;
    i0 += d.indices.length;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('puffCrease', new BufferAttribute(crease, 1));
  g.setAttribute('puffUnit', new BufferAttribute(unit, 3));
  g.setAttribute('propGrow', new BufferAttribute(grow, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** One soft shadow quad per thing on the paper; none for things well inside the ground's own shadow. */
function blobGeometry(tune: Tune, placed: Placed[], delays: number[]): BufferGeometry | null {
  const terrain = readTerrain(tune);
  const from = tune.get('scene.shadowFrom');
  const pad = tune.get('scene.shadowPad');
  const reach = tune.get('scene.shadowReach');
  const soft = tune.get('scene.shadowSoft');
  // The soil patch reaches this far past the footprint box (and a little more on a ragged speck).
  const patch = tune.get('scene.patchPad') + tune.get('scene.patchBand');
  const fall = shadowFall(tune);
  const bridge = tune.get('scene.patch') > 0 ? tune.get('scene.patchBridge') : 0;
  // Things whose shadow and patch would lie wholly on the ground (inside where they fade in) get no quad.
  const quads = placed
    .map((p, i) => ({ p, delay: delays[i], strength: 1 }))
    .filter(({ p }) => terrain.fieldSdf(p.x, p.z) + Math.hypot(p.width, p.depth) / 2 + pad + patch + p.height * fall.perMetre * reach > from);
  if (quads.length === 0) return null;
  const n = quads.length * 4;
  const position = new Float32Array(n * 3);
  const grow = new Float32Array(n * 3);
  const box = new Float32Array(n * 4);
  const spin = new Float32Array(n * 4);
  const strength = new Float32Array(n);
  const index = new Uint16Array(quads.length * 6);
  quads.forEach(({ p, delay, strength: st }, k) => {
    const sweep = p.height * fall.perMetre * reach;
    const sx = fall.dir.x * sweep;
    const sz = fall.dir.y * sweep;
    const hw = p.width / 2 + pad;
    const hd = p.depth / 2 + pad;
    // The quad: the turned box's bounds, at both ends of the sweep, plus the soft edge.
    const c = Math.cos(p.turn);
    const s = Math.sin(p.turn);
    // The soft edge and the patch are measured on an ellipse scaled to the box's shorter side, so
    // along its longer side they reach further, by the ratio of the two.
    const longer = Math.min(4, (Math.max(hw, hd) + patch) / Math.max(Math.min(hw, hd), 0.05));
    const edge = Math.max(soft, patch) * longer;
    const ex = Math.abs(hw * c) + Math.abs(hd * s) + edge;
    const ez = Math.abs(hw * s) + Math.abs(hd * c) + edge;
    // ... and back to the map's outline, where the soil patch reaches (patchBridge).
    const foot = terrain.fieldSdf(p.x, p.z);
    const e = 0.05;
    const nx = (terrain.fieldSdf(p.x + e, p.z) - terrain.fieldSdf(p.x - e, p.z)) / (2 * e);
    const nz = (terrain.fieldSdf(p.x, p.z + e) - terrain.fieldSdf(p.x, p.z - e)) / (2 * e);
    const back = Math.max(0, foot + 0.3) * bridge;
    const bx = -nx * back;
    const bz = -nz * back;
    const x0 = p.x - ex + Math.min(0, sx, bx);
    const x1 = p.x + ex + Math.max(0, sx, bx);
    const z0 = p.z - ez + Math.min(0, sz, bz);
    const z1 = p.z + ez + Math.max(0, sz, bz);
    const corners = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    corners.forEach(([x, z], j) => {
      const o = k * 4 + j;
      position.set([x, 0.02, z], o * 3);
      grow.set([p.x, p.z, delay], o * 3);
      // The shader turns a point back by the thing's turn: (x c - z s, x s + z c) undoes three's rotation.y.
      box.set([p.x, p.z, hw, hd], o * 4);
      spin.set([c, s, sx, sz], o * 4);
      strength[o] = st;
    });
    index.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4, k * 4 + 3, k * 4 + 2], k * 6);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('propGrow', new BufferAttribute(grow, 3));
  g.setAttribute('blobBox', new BufferAttribute(box, 4));
  g.setAttribute('blobSpin', new BufferAttribute(spin, 4));
  g.setAttribute('blobStrength', new BufferAttribute(strength, 1));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

export interface FarmState {
  /** The layout drawn (or being loaded). */
  layout: LayoutName;
  /** True once the models of this layout have arrived (or failed) and the meshes are built. */
  ready: boolean;
  /** Things drawn, haystacks included. */
  shown: number;
  /** Each of them: what, where, and its size once scaled (metres). */
  things: { kind: string; x: number; z: number; width: number; height: number; depth: number; turn: number }[];
  /** Model kinds that did not load. */
  missing: string[];
  /** Why, one line each (they are not reported as errors: a missing thing is simply left out). */
  failed: string[];
}

/** The farm things. The group is named 'farm' and carries a FarmState in userData.farm. */
/** No grass anywhere (until the ground's own grass levels are found). */
const NO_GRASS = new DataTexture(new Uint8Array(4), 1, 1);
NO_GRASS.needsUpdate = true;

export function buildFarm({ scene, tune, time, renderer }: Ctx): Group {
  const root = new Group();
  root.name = 'farm';
  const state: FarmState = { layout: tune.get('scene.layout'), ready: false, shown: 0, things: [], missing: [], failed: [] };
  root.userData.farm = state;
  addToScene(scene, root, { cast: true });

  // ?variant=scene=a|b|c|none picks the layout, read here when the farm is built.
  const pick = parseVariants(window.location.search).scene as LayoutName | undefined;
  if (pick && LAYOUT_NAMES.includes(pick)) tune.set('scene.layout', pick);

  const grow = { value: new Vector4(1e3, 1, 1, 0) };
  const grade = { value: new Vector4() };
  const tint = { value: new Color() };
  const grain = { value: new Vector3() };
  let arrived = -1e3;

  // --- the atlas, made when the first model arrives
  let atlas: CanvasTexture | null = null;
  let paint: CanvasRenderingContext2D | null = null;
  const tileOf = (kind: ModelKind): ((image: CanvasImageSource) => void) => (image) => {
    if (!paint) {
      const canvas = document.createElement('canvas');
      canvas.width = ATLAS;
      canvas.height = ATLAS;
      const fresh = canvas.getContext('2d');
      if (!fresh) return;
      paint = fresh;
      paint.fillStyle = '#a08c78';
      paint.fillRect(0, 0, ATLAS, ATLAS);
      atlas = new CanvasTexture(canvas);
      atlas.flipY = false;
      atlas.colorSpace = SRGBColorSpace;
      atlas.minFilter = LinearMipmapLinearFilter;
      atlas.magFilter = LinearFilter;
      atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      things.material.map = atlas;
      things.material.needsUpdate = true;
    }
    const tile = MODEL_KINDS.indexOf(kind);
    const x = (tile % GRID) * TILE;
    const y = Math.floor(tile / GRID) * TILE;
    // The whole tile stretched first, so the gutter holds colours from the picture's edge.
    paint.drawImage(image, x, y, TILE, TILE);
    paint.drawImage(image, x + GUTTER, y + GUTTER, TILE - 2 * GUTTER, TILE - 2 * GUTTER);
    if (atlas) atlas.needsUpdate = true;
  };

  // --- the models, each loaded once
  const loader = new GLTFLoader();
  const parts = new Map<ModelKind, Promise<Part | null>>();
  const loadPart = (kind: ModelKind): Promise<Part | null> => {
    let p = parts.get(kind);
    if (!p) {
      p = loader
        .loadAsync(`${import.meta.env.BASE_URL}props/${MODELS[kind].file}`)
        .then((gltf) => toPart(gltf.scene, tileOf(kind)))
        .catch((error: unknown) => {
          state.failed.push(`${kind}: ${String(error)}`);
          return null;
        });
      parts.set(kind, p);
    }
    return p;
  };

  // --- materials
  const look = (): Partial<ToonLook> => ({
    light: tune.get('scene.light'),
    mid: tune.get('scene.mid'),
    dark: tune.get('scene.dark'),
    blend: tune.get('scene.round'),
    round: [1, 1, 1],
    under: tune.get('scene.under'),
    underFrom: tune.get('scene.underFrom'),
    underTo: tune.get('scene.underTo'),
    rampSoft: tune.get('scene.rampSoft'),
    rampShift: tune.get('scene.rampShift'),
  });
  const things = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  withGrade(things.material, grade, tint, grain);
  withGrow(things.material, grow, 'things', true);
  const hay = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  withGrow(hay.material, grow, 'hay', true);
  const depth = new MeshDepthMaterial();
  withGrow(depth, grow, 'depth', false);
  const blobUniforms = {
    uPropGrow: grow,
    uBlobColour: { value: new Color() },
    uBlob: { value: new Vector3() },
    uMapShape: { value: new Vector3() },
    uOnPaper: { value: new Vector2() },
  };
  const patchUniforms = {
    uPropGrow: grow,
    uPatchSoil: { value: new Color() },
    uPatch: { value: new Vector4() },
    uPatchSpeck: { value: new Vector2() },
    uMapShape: blobUniforms.uMapShape,
    uPatchFrom: { value: new Vector2() },
    uPatchBridge: { value: 1 },
    // the ground's grass levels (taken from the ground once it is there; until then no grass)
    uLevels: { value: NO_GRASS as Texture },
    uLevelGrid: { value: new Vector4() },
  };
  const blobMaterial = new ShaderMaterial({
    uniforms: blobUniforms,
    vertexShader: blobVertex,
    fragmentShader: blobFragment,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: DstColorFactor,
    blendDst: ZeroFactor,
  });
  // The soil patches: the smaller of the two kept, channel by channel (paper becomes soil, soil stays).
  const patchMaterial = new ShaderMaterial({
    uniforms: patchUniforms,
    vertexShader: blobVertex,
    fragmentShader: patchFragment,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: MinEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });

  const applyLook = (): void => {
    things.set(look());
    hay.set({
      light: tune.get('scene.hayLight'),
      mid: tune.get('scene.hayMid'),
      dark: tune.get('scene.hayDark'),
      // Shaded like the tree crowns.
      blend: tune.get('tree.normalBlend'),
      // The normal of the squashed puff: its unit position over its half sizes (height / width = 1 / HAY_SPREAD).
      round: [1, HAY_SPREAD, 1],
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
    grade.value.set(tune.get('scene.desat'), tune.get('scene.tintMix'), tune.get('scene.bright'), 0);
    tint.value.set(tune.get('scene.tint'));
    blobUniforms.uBlobColour.value.set(tune.get('scene.shadowColor'));
    blobUniforms.uBlob.value.set(tune.get('scene.shadow'), tune.get('scene.shadowSoft'), tune.get('scene.shadowFade'));
    blobUniforms.uMapShape.value.set(tune.get('world.width') / 2, tune.get('world.depth') / 2, tune.get('world.corner'));
    blobUniforms.uOnPaper.value.set(tune.get('scene.shadowFrom'), Math.max(tune.get('scene.shadowFrom') + 1e-3, tune.get('scene.shadowTo')));
    patchUniforms.uPatchSoil.value.set(tune.get('soil.color'));
    patchUniforms.uPatch.value.set(tune.get('scene.patch'), tune.get('scene.patchPad'), tune.get('scene.patchBand'), tune.get('scene.patchGrain'));
    patchUniforms.uPatchSpeck.value.set(tune.get('scene.patchSpeck'), tune.get('scene.patchSpeckSize'));
    patchUniforms.uPatchBridge.value = tune.get('scene.patchBridge');
    patchUniforms.uPatchFrom.value.set(tune.get('scene.patchFrom'), Math.max(tune.get('scene.patchFrom') + 1e-3, tune.get('scene.patchTo')));
    grain.value.set(tune.get('scene.grain'), tune.get('scene.grainSpeck'), tune.get('scene.grainSize'));
  };

  // --- laying out
  let token = 0;
  const clear = (): void => {
    for (const child of [...root.children]) {
      (child as Mesh).geometry.dispose();
      root.remove(child);
    }
  };
  const build = (regrow: boolean): void => {
    const mine = ++token;
    const layoutName = tune.get('scene.layout');
    state.layout = layoutName;
    state.ready = false;
    const placed = placedThings(tune);
    const kinds = [...new Set(placed.map((p) => p.kind).filter((k): k is ModelKind => k !== 'hay'))];
    void Promise.all(kinds.map(loadPart)).then((loaded) => {
      if (mine !== token) return;
      const got = new Map<ModelKind, Part>();
      kinds.forEach((k, i) => {
        const part = loaded[i];
        if (part) got.set(k, part);
      });
      const shown = placed.filter((p) => p.kind === 'hay' || got.has(p.kind as ModelKind));
      const delays = growDelays(shown, tune.get('scene.growSpread'));
      clear();
      const blobs = blobGeometry(tune, shown, delays);
      // The patches keep off the grass: share the ground's own uniforms (they follow every change).
      const ground = scene.getObjectByName('ground') as Mesh<BufferGeometry, ShaderMaterial> | undefined;
      const gu = ground?.material?.uniforms;
      if (gu?.uLevels && gu.uLevelGrid) {
        patchUniforms.uLevels = gu.uLevels;
        patchUniforms.uLevelGrid = gu.uLevelGrid;
      }
      const meshes: [BufferGeometry | null, Material, string, boolean][] = [
        [thingsGeometry(shown, got, delays, tune.get('scene.smooth')), things.material, 'farm-things', true],
        [hayGeometry(shown, delays), hay.material, 'farm-hay', true],
        [blobs, patchMaterial, 'farm-patches', false],
        [blobs, blobMaterial, 'farm-shadows', false],
      ];
      for (const [geometry, material, name, cast] of meshes) {
        if (!geometry) continue;
        const mesh = new Mesh(geometry, material);
        mesh.name = name;
        // the patches go down before the shadows (and before anything else see-through)
        if (name === 'farm-patches') mesh.renderOrder = -1;
        if (cast) mesh.customDepthMaterial = depth;
        addToScene(root, mesh, { cast });
      }
      if (regrow) arrived = time.now;
      state.shown = shown.length;
      state.things = shown.map(({ kind, x, z, width, height, depth, turn }) => ({ kind, x, z, width, height, depth, turn }));
      state.missing = kinds.filter((k) => !got.has(k));
      state.ready = true;
    });
  };

  applyLook();
  build(true);
  tune.onChange((path) => {
    if (path.startsWith('scene.') && SHAPE_KEYS.has(path)) build(REGROW_KEYS.has(path));
    if (path.startsWith('scene.') || path.startsWith('toon.') || path.startsWith('tree.') || path === 'soil.color' || path === 'paper.color' || path.startsWith('world.')) applyLook();
    if (path.startsWith('light.') || path.startsWith('world.')) build(false);
  });
  time.onTick((_dt, now) => {
    grow.value.set(now - arrived, tune.get('scene.growTime'), tune.get('scene.growFrom'), tune.get('scene.growPop'));
  });

  return root;
}

// The back of the picture in the factory age (?dev=factory). As the ground grows the old fences
// tip over outwards and go; then the barn, the shed, the trough, the barrel and the haystack
// topple over in a little puff of dust, and one long row of factory buildings pops up along the
// back edge of the bigger ground, one after another: a boiler house, the main hall with a
// billboard on its roof, a gate and a warehouse, end to end, and tall chimneys behind that smoke.
//
// The farm draws all its things as one mesh (src/props/farm.ts), so one of them cannot go alone:
// for the factory age the farm's meshes are hidden and its fences and old buildings are drawn
// again here, from the same models with the same grading; the old ones then go. Back before the
// factory age it is all handed back to the farm.
import { Group, Mesh } from 'three';
import type { BufferGeometry, Object3D, Scene, Texture, Vector3 } from 'three';
import type { Tune } from '../config/tune';
import { MODELS } from '../props/farm-layout';
import type { ModelKind } from '../props/farm-layout';
import { placedThings } from '../props/farm';
import { factoryMaterial, loadModelFile } from '../props/factory-models';
import type { Moments } from '../sheep/moments';
import { popAt } from './stage';
import { readPop } from './staged';

/**
 * The row of factory buildings, in the order they pop up: their file (public/props/), where each
 * stands in the row (sheep lengths: x along it, `on` = up on that one's roof at height y, `behind`
 * = on the ground that far behind the row's back line) and, for a chimney, that it smokes. The
 * four blocks stand end to end with their backs on one line (they are not all as deep).
 */
const ROW = [
  { key: 'boiler', file: 'factory-bg2-boiler.glb', x: -4.125 },
  { key: 'hall', file: 'factory-bg2-hall.glb', x: -1.375 },
  { key: 'gate', file: 'factory-bg2-gate.glb', x: 1.375 },
  { key: 'warehouse', file: 'factory-bg2-warehouse.glb', x: 4.125 },
  { key: 'billboard', file: 'factory-bg2-billboard.glb', x: -1.375, on: 'hall', y: 0.85 },
  { key: 'chimney1', file: 'factory-bg2-chimney.glb', x: -4.75, behind: 0.42, smokes: true },
  { key: 'chimney2', file: 'factory-bg2-chimney.glb', x: -3.55, behind: 0.42, smokes: true },
  { key: 'chimney3', file: 'factory-bg2-chimney.glb', x: -0.55, behind: 0.42, smokes: true },
] as const satisfies readonly { key: string; file: string; x: number; on?: string; y?: number; behind?: number; smokes?: boolean }[];

/** The farm things that topple (the fences go before them, as the ground grows). */
const GOING: ReadonlySet<string> = new Set(['barnA', 'barnRound', 'barnB', 'shed', 'shedRound', 'trough', 'barrel', 'scarecrow', 'sign', 'milkCan', 'weatherVane', 'hay']);
const FENCES: ReadonlySet<string> = new Set(['fence', 'fenceLean', 'fenceFallen']);
/** The farm's meshes of things (its soil patches and soft shadows on the paper stay). */
const FARM_MESHES = ['farm-things', 'farm-hay'];

export interface Backdrop {
  /** Is it the factory age? `now`: game seconds the old buildings start to topple (may be ahead). */
  set(on: boolean, now: number): void;
  /** Seconds since the old fences started to go (< 0: they stand). */
  fences(t: number): void;
  step(now: number): void;
  /** The chimney tops on the map, once they stand (for the smoke). */
  chimneys(): [number, number, number, number][];
  /** Every model is in. */
  readonly loaded: boolean;
  /** Show everything until the next step (drawn once ahead of need); the colour pictures. */
  showAll(): Texture[];
  readonly on: boolean;
}

export function buildBackdrop(scene: Scene, parent: Object3D, tune: Tune, deps: { moments: Moments }): Backdrop {
  const get = tune.get.bind(tune);
  const root = new Group();
  root.name = 'factory-backdrop';
  root.visible = false;
  parent.add(root);
  const maps: Texture[] = [];
  let pending = 0;
  const cast = (m: Mesh): void => {
    m.castShadow = true;
    m.receiveShadow = false;
  };

  // --- the farm's things again: fences and old buildings, which go
  const old: { mesh: Mesh; kind: string; x: number; z: number; scale: number; turn: number; height: number }[] = [];
  const byKind = new Map<string, Promise<{ geometry: Mesh['geometry']; map: Texture | null } | null>>();
  for (const p of placedThings(tune)) {
    if (p.kind === 'hay') continue;
    const kind = p.kind as ModelKind;
    let model = byKind.get(kind);
    if (!model) {
      pending++;
      model = loadModelFile(MODELS[kind].file)
        .then((m) => {
          if (m.map) maps.push(m.map);
          return m;
        })
        .catch(() => null)
        .finally(() => pending--);
      byKind.set(kind, model);
    }
    void model.then((m) => {
      if (!m) return;
      const mesh = new Mesh(m.geometry, factoryMaterial(tune, m.map, true).material);
      mesh.name = `factory-old-${kind}`;
      mesh.rotation.order = 'YXZ';
      cast(mesh);
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.turn;
      mesh.scale.setScalar(p.scale);
      root.add(mesh);
      old.push({ mesh, kind, x: p.x, z: p.z, scale: p.scale, turn: p.turn, height: p.height });
    });
  }
  // the haystack has no model: it goes in the farm's puff of dust with the rest

  // --- the new buildings (one load per file)
  const files = new Map<string, Promise<{ geometry: BufferGeometry; map: Texture | null; size: Vector3 } | null>>();
  const built: { key: string; mesh: Mesh; size: Vector3 }[] = [];
  for (const b of ROW) {
    let file = files.get(b.file);
    if (!file) {
      pending++;
      file = loadModelFile(b.file)
        .then((m) => {
          if (m.map) maps.push(m.map);
          return m;
        })
        .catch(() => null)
        .finally(() => pending--);
      files.set(b.file, file);
    }
    pending++;
    void file
      .then((m) => {
        if (!m) return;
        const mesh = new Mesh(m.geometry, factoryMaterial(tune, m.map).material);
        mesh.name = `factory-${b.key}`;
        cast(mesh);
        mesh.visible = false;
        root.add(mesh);
        built.push({ key: b.key, mesh, size: m.size });
      })
      .finally(() => pending--);
  }
  /** Metres per sheep length of the row. */
  const rowK = (): number => get('stage.unit') * get('stage.rowScale');
  /** Where a building of the row stands, on the map (its foot), and how high up. */
  const spotOf = (b: (typeof ROW)[number], size: Vector3): [number, number, number] => {
    const k = rowK();
    const back = get('stage.rowZ');
    const x = get('stage.rowX') + b.x * k;
    if ('on' in b) {
      const under = built.find((u) => u.key === b.on);
      const depth = under ? under.size.z : 1;
      return [x, b.y * k, back + (depth / 2) * k];
    }
    if ('behind' in b) return [x, 0, back - b.behind * k];
    return [x, 0, back + (size.z / 2) * k];
  };

  let on = false;
  let since = -Infinity;
  let fenceT = -Infinity;
  let shown = false;
  const farm = (visible: boolean): void => {
    for (const name of FARM_MESHES) {
      const o = scene.getObjectByName(name);
      if (o) o.visible = visible;
    }
  };
  const puffed = new Set<string>();

  return {
    get on() {
      return on;
    },
    get loaded() {
      return pending === 0;
    },
    set(next, now) {
      if (next === on) return;
      on = next;
      since = now;
      puffed.clear();
    },
    fences(t) {
      fenceT = t;
    },
    chimneys() {
      if (!on) return [];
      const out: [number, number, number, number][] = [];
      for (const b of ROW) {
        if (!('smokes' in b)) continue;
        const got = built.find((u) => u.key === b.key);
        if (!got || !got.mesh.visible) continue;
        // (the top of the stack, as it stands now: it may still be springing up)
        out.push([got.mesh.position.x, got.size.y * got.mesh.scale.y * 0.97, got.mesh.position.z, get('stage.rowSmoke')]);
      }
      return out;
    },
    showAll() {
      root.visible = true;
      for (const b of built) b.mesh.visible = true;
      shown = true;
      return maps;
    },
    step(now) {
      const t = now - since;
      if (shown) {
        shown = false;
        if (!on) root.visible = false;
      }
      // the farm's own meshes are back once we are out of the factory age
      if (!on) {
        if (root.visible) {
          root.visible = false;
          farm(true);
        }
        return;
      }
      root.visible = true;
      farm(false);
      // the fences tip over outwards, round from the back, and sink away
      const fall = Math.max(get('stage.backFall'), 1e-3);
      const fences = old.filter((o) => FENCES.has(o.kind));
      const reach = Math.max(1, ...fences.map((o) => Math.hypot(o.x, o.z)));
      for (const o of fences) {
        // (the far ones first)
        const order = (o.z + reach) / (2 * reach);
        const u = Math.min(1, Math.max(0, (fenceT - order * get('stage.fenceSpread')) / fall));
        const gone = Math.min(1, Math.max(0, (fenceT - order * get('stage.fenceSpread') - fall) / 0.25));
        o.mesh.visible = gone < 1;
        // over towards the outside: its front (+z) faces the outside or the inside
        const outward = Math.sin(o.turn) * o.x + Math.cos(o.turn) * o.z >= 0 ? 1 : -1;
        o.mesh.rotation.set(outward * (Math.PI / 2) * u * u, o.turn, 0);
        o.mesh.scale.set(o.scale, o.scale * (1 - gone), o.scale);
        if (u >= 1 && !puffed.has(`fence${o.x},${o.z}`)) {
          puffed.add(`fence${o.x},${o.z}`);
          if (puffed.size % 3 === 0) deps.moments.cloud(o.x, 0.2, o.z, 1.2, (Math.round(o.x * 31 + o.z * 17) | 0) + 5);
        }
      }
      if (fenceT < 0) for (const o of fences) puffed.delete(`fence${o.x},${o.z}`);
      // the old ones topple, left to right, a puff of dust each
      const stagger = get('stage.backStagger');
      const going = old.filter((o) => GOING.has(o.kind)).sort((a, b) => a.x - b.x);
      going.forEach((o, i) => {
        const u = Math.min(1, Math.max(0, (t - i * stagger) / fall));
        o.mesh.visible = u < 1;
        // over sideways and down into the ground, squashed
        const e = u * u;
        o.mesh.rotation.set(0, o.turn, (i % 2 === 0 ? 1 : -1) * 1.1 * e);
        o.mesh.scale.set(o.scale * (1 + 0.25 * e), o.scale * (1 - 0.85 * e), o.scale * (1 + 0.25 * e));
        if (u > 0.55 && !puffed.has(`${o.kind}${i}`)) {
          puffed.add(`${o.kind}${i}`);
          const w = Math.max(1.5, o.height * 1.2);
          deps.moments.cloud(o.x, 0.4, o.z + 0.4, w, (i * 977 + Math.round(now * 100)) | 0);
          deps.moments.cloud(o.x + 0.5 * w, 0.3, o.z + 0.2, w * 0.7, (i * 131 + 7) | 0);
        }
      });
      // the haystack (a farm puff, no model here) goes in a puff at the start
      if (t >= 0 && !puffed.has('hay')) {
        puffed.add('hay');
        for (const p of placedThings(tune)) if (p.kind === 'hay') deps.moments.cloud(p.x, 0.4, p.z + 0.3, p.width * 1.2, 41);
      }
      // the new ones pop up in turn, from the left
      const pop = readPop(tune);
      const k = rowK();
      const order = ROW.map((b) => b.key as string);
      for (const b of built) {
        const i = order.indexOf(b.key);
        const row = ROW[i];
        const at = get('stage.backAfter') + going.length * stagger * 0.5 + i * get('stage.rowStagger');
        const p = popAt(t - at + pop.swapOut, pop);
        const [x, y, z] = spotOf(row, b.size);
        b.mesh.position.set(x, y, z);
        if (!p.next) {
          b.mesh.visible = false;
          continue;
        }
        if (!b.mesh.visible) {
          const w = Math.max(b.size.x, b.size.y) * k;
          deps.moments.grow(x, y + 0.2, z, w * 0.6, (i * 53 + 1) | 0, { x, y: y + b.size.y * k, z: z + 0.5 });
        }
        b.mesh.visible = true;
        b.mesh.scale.set(k * p.next.xz, k * p.next.y, k * p.next.xz);
        b.mesh.rotation.y = p.next.turn;
      }
    },
  };
}

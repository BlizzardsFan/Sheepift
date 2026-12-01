// The cannery's own models (public/props/factory-*.glb): a canning machine, a pen, a feeding
// rack, a belt, a cloning tank and a can, each in three ages (early: wood and straw; mid: grey iron and warning stripes; late: red
// paint, black iron and red lamps). Loaded once each, drawn with the toon ramp of the farm things
// over their own colour picture (no metal, no normal map: our light has no reflections to show).
//
// The files are made with one sheep length as their unit, foot in the middle at the origin, front
// towards +z (the camera); `FACTORY_UNIT` turns that into metres here.
import { BufferAttribute, BufferGeometry, Color, Mesh, SRGBColorSpace, Vector3, Vector4 } from 'three';
import type { Material, MeshStandardMaterial, Object3D, Texture, WebGLProgramParametersWithUniforms } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Tune } from '../config/tune';
import { gradedColourLine, gradeFragmentPars, TOON_COLOUR_LINE } from './glsl/farm';
import { createToon, PLAIN_LOOK } from './toon';
import type { Toon } from './toon';

/**
 * The meadow's wool things (a vacuum for the fleece, a shearing stand, a washing and drying
 * stand: levels 1, 2 and 3 as the ages early, mid and late) and the yard's feed silo (one model
 * for every age) are here too.
 */
export type FactoryProp = 'canner' | 'pen' | 'feeder' | 'belt' | 'tank' | 'can' | 'vac' | 'shear' | 'wash' | 'silo';
export type FactoryAge = 'early' | 'mid' | 'late';
export const FACTORY_PROPS: readonly FactoryProp[] = ['canner', 'pen', 'feeder', 'belt', 'tank', 'can', 'vac', 'shear', 'wash', 'silo'];
export const FACTORY_AGES: readonly FactoryAge[] = ['early', 'mid', 'late'];

/** The files of the models that are not named prop-age. */
const FILES: Partial<Record<FactoryProp, Record<FactoryAge, string>>> = {
  vac: { early: 'factory-wool-vac-1.glb', mid: 'factory-wool-vac-2.glb', late: 'factory-wool-vac-3.glb' },
  shear: { early: 'factory-wool-shear-1.glb', mid: 'factory-wool-shear-2.glb', late: 'factory-wool-shear-3.glb' },
  wash: { early: 'factory-wool-wash-1.glb', mid: 'factory-wool-wash-2.glb', late: 'factory-wool-wash-3.glb' },
  silo: { early: 'factory-yard-silo.glb', mid: 'factory-yard-silo.glb', late: 'factory-yard-silo.glb' },
};

/** The file of a model in public/props/. */
export function factoryFile(prop: FactoryProp, age: FactoryAge): string {
  const own = FILES[prop];
  return own ? own[age] : `factory-${prop}-${age}.glb`;
}

/** A model ready to draw: one geometry in sheep lengths (foot at the origin, front +z) and its colour picture. */
export interface FactoryModel {
  prop: FactoryProp;
  age: FactoryAge;
  geometry: BufferGeometry;
  map: Texture | null;
  /** Size of its box, sheep lengths: across (x), up (y), front to back (z). */
  size: Vector3;
}

function findMesh(root: Object3D): Mesh | null {
  let found: Mesh | null = null;
  root.traverse((o) => {
    if (!found && (o as Mesh).isMesh) found = o as Mesh;
  });
  return found;
}

/** The mesh in plain float arrays (the files are quantized), placed as the file places it. */
function toGeometry(root: Object3D): { geometry: BufferGeometry; map: Texture | null } | null {
  root.updateMatrixWorld(true);
  const mesh = findMesh(root);
  if (!mesh) return null;
  const from = mesh.geometry as BufferGeometry;
  const geometry = new BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
  ] as const) {
    const a = from.getAttribute(name);
    if (!a) continue;
    const out = new Float32Array(a.count * size);
    // (getComponent undoes the quantizing: normalized integers come back as -1 .. 1)
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(out, size));
  }
  if (from.index) geometry.setIndex(Array.from(from.index.array));
  geometry.applyMatrix4(mesh.matrixWorld);
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const material = mesh.material as MeshStandardMaterial;
  const map = material.map ?? null;
  if (map) map.colorSpace = SRGBColorSpace;
  // Only the geometry and the colour picture are kept.
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of ([] as Material[]).concat(m.material)) {
      for (const value of Object.values(mat)) if ((value as Texture)?.isTexture && value !== map) (value as Texture).dispose();
      mat.dispose();
    }
  });
  return { geometry, map };
}

export interface FactoryModels {
  /** The model, loaded the first time it is asked for; null if the file could not be read. */
  get(prop: FactoryProp, age: FactoryAge): Promise<FactoryModel | null>;
  /** Files that failed, with why. */
  readonly failed: string[];
}

/** Any model in public/props/ as one geometry and its colour picture (loaded each time it is asked for). */
export interface PlainModel {
  geometry: BufferGeometry;
  map: Texture | null;
  size: Vector3;
}

let shared: GLTFLoader | null = null;
function loaderOf(): GLTFLoader {
  if (!shared) {
    shared = new GLTFLoader();
    shared.setMeshoptDecoder(MeshoptDecoder);
  }
  return shared;
}

export function loadModelFile(file: string): Promise<PlainModel> {
  return loaderOf()
    .loadAsync(`${import.meta.env.BASE_URL}props/${file}`)
    .then((gltf) => {
      const got = toGeometry(gltf.scene);
      if (!got) throw new Error('no mesh');
      got.geometry.computeBoundingBox();
      return { geometry: got.geometry, map: got.map, size: got.geometry.boundingBox!.getSize(new Vector3()) };
    });
}

export function factoryModels(): FactoryModels {
  const loader = loaderOf();
  const have = new Map<string, Promise<FactoryModel | null>>();
  const failed: string[] = [];
  return {
    failed,
    get(prop, age) {
      const file = factoryFile(prop, age);
      let p = have.get(file);
      if (!p) {
        p = loader
          .loadAsync(`${import.meta.env.BASE_URL}props/${file}`)
          .then((gltf) => {
            const got = toGeometry(gltf.scene);
            if (!got) throw new Error('no mesh');
            got.geometry.computeBoundingBox();
            const size = got.geometry.boundingBox!.getSize(new Vector3());
            return { prop, age, geometry: got.geometry, map: got.map, size };
          })
          .catch((error: unknown) => {
            failed.push(`${file}: ${String(error)}`);
            return null;
          });
        have.set(file, p);
      }
      return p;
    },
  };
}

/**
 * A toon material over a model's colour picture, graded like the farm things (some grey taken in,
 * a brightness), but never pulled towards the farm's tint: these keep their own paint. Tune
 * `stage.desat`, `stage.bright` and the shared farm ramp colours (scene.light / mid / dark) and
 * paper grain (scene.grain*). `farm`: graded exactly as the farm things are instead (tune scene.*),
 * for the farm's own models drawn again.
 */
export function factoryMaterial(tune: Tune, map: Texture | null, farm = false): Toon {
  const toon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const grade = { value: new Vector4() };
  const tint = { value: new Color('#ffffff') };
  const grain = { value: new Vector3() };
  const material = toon.material;
  material.map = map;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPropGrade = grade;
    shader.uniforms.uPropTint = tint;
    shader.uniforms.uPropGrain = grain;
    if (!shader.fragmentShader.includes(TOON_COLOUR_LINE)) throw new Error('factory: toon colour line not found');
    shader.fragmentShader = gradeFragmentPars + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine);
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-factory-grade`;
  const apply = (): void => {
    toon.set({
      light: tune.get('scene.light'),
      mid: tune.get('scene.mid'),
      dark: tune.get('scene.dark'),
      rampSoft: tune.get('scene.rampSoft'),
      rampShift: tune.get('scene.rampShift'),
      ...(farm ? { blend: tune.get('scene.round'), under: tune.get('scene.under'), underFrom: tune.get('scene.underFrom'), underTo: tune.get('scene.underTo') } : {}),
    });
    if (farm) {
      // drawn as the farm things are (src/props/farm.ts): graded and pulled towards the farm's tint
      grade.value.set(tune.get('scene.desat'), tune.get('scene.tintMix'), tune.get('scene.bright'), 0);
      tint.value.set(tune.get('scene.tint'));
    } else grade.value.set(tune.get('stage.desat'), 0, tune.get('stage.bright'), 0);
    grain.value.set(tune.get('scene.grain'), tune.get('scene.grainSpeck'), tune.get('scene.grainSize'));
  };
  apply();
  const stop = tune.onChange((path) => {
    if (path.startsWith('scene.') || path === 'stage.desat' || path === 'stage.bright') apply();
  });
  return {
    material,
    set: toon.set,
    dispose() {
      stop();
      toon.dispose();
    },
  };
}

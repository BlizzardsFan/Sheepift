// The third level's machine models (public/props/l3-*.glb), loaded once each and kept as they
// are in the file: a model with moving parts has them as named empty nodes (CLAW_ARM,
// CLAW_HAND, SORT_PADDLE ...) whose origin is on the axis they turn about; only those are moved,
// never the PROP_* meshes under them.
//
// They are painted as the floor is (../scene/paint.ts): each flat colour of a model's picture is
// changed to the floor's paint it stands for (its brick red to the floor's red, its cream to the
// floor's cream ...), keeping how much lighter or darker a spot of it was, and shaded with the same
// clay ramp, so they and the clay machines look one family.
//
// The files: metres, y up, +x the way the belt runs, +z towards the camera, the foot at y = 0.
import { CanvasTexture, Color, SRGBColorSpace } from 'three';
import type { Material, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Tune } from '../../config/tune';
import { TOON_COLOUR_LINE } from '../../props/glsl/farm';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import type { Paint } from '../scene/paint';

export const MACHINE_MODELS = {
  needle: 'l3-shot.glb',
  spray: 'l3-spray.glb',
  rollers: 'l3-roll.glb',
  canner: 'l3-canner.glb',
  claw: 'l3-claw.glb',
} as const;
export type MachineModel = keyof typeof MACHINE_MODELS;

/** The flat colours the models are painted in, and the floor's paint each stands for. */
export const MODEL_COLOURS: readonly { from: string; to: Paint }[] = [
  // brick red (the canning machine's walls, the paddle)
  { from: '#cf6453', to: 'red' },
  // cream, and a deeper cream (the canning machine's badge, so the sheep's head on it shows)
  { from: '#f3e5c8', to: 'cream' },
  { from: '#ecd7ac', to: 'cream' },
  // the chimneys' brown, the claw's post
  { from: '#a8694d', to: 'brickDeep' },
  { from: '#c47c55', to: 'brickDeep' },
  // the claw's arm
  { from: '#efc04f', to: 'yellow' },
  // a pale blue-white (rings and caps of the needle and the spray)
  { from: '#dfeff0', to: 'blank' },
  // the roller's two stripes: red and cream (its pale blue went the floor's dark grey once, and read as dirt)
  { from: '#ce8d85', to: 'red' },
  { from: '#93a7c4', to: 'cream' },
];

/**
 * What is not painted from the picture: the see-through walls of the jars, the bottle and the
 * syringe (their material is named so), and the liquids in them (their meshes are named so).
 */
export interface ModelLooks {
  glass: Material;
  dose: Material;
  spray: Material;
}
const GLASS = 'MAT_glass';
const LIQUIDS: readonly [RegExp, keyof ModelLooks][] = [
  [/potion/, 'dose'],
  [/tonic/, 'spray'],
];

type Rgb = readonly [number, number, number];
const rgbOf = (hex: string): Rgb => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * Each pixel (RGBA, 0 .. 255) to the paint of the nearest of `pairs`' first colours, as much
 * lighter or darker than that paint as it was than its own colour. Changed in place.
 */
export function repaint(data: Uint8ClampedArray | number[], pairs: readonly (readonly [Rgb, Rgb])[]): void {
  if (pairs.length === 0) return;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k < pairs.length; k++) {
      const [sr, sg, sb] = pairs[k][0];
      const d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    const [from, to] = pairs[best];
    const c = (v: number, f: number, t: number): number => Math.max(0, Math.min(255, Math.round((t * v) / Math.max(1, f))));
    data[i] = c(r, from[0], to[0]);
    data[i + 1] = c(g, from[1], to[1]);
    data[i + 2] = c(b, from[2], to[2]);
  }
}

/** The picture of a model in the floor's paints (a new texture; the old one is let go). */
function repainted(map: Texture, tune: Tune): Texture {
  const image = map.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return map;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  repaint(pixels.data, MODEL_COLOURS.map(({ from, to }) => [rgbOf(from), rgbOf(tune.get(`level3scene.${to}`))] as const));
  ctx.putImageData(pixels, 0, 0);
  const out = new CanvasTexture(canvas);
  out.flipY = map.flipY;
  out.wrapS = map.wrapS;
  out.wrapT = map.wrapT;
  out.colorSpace = SRGBColorSpace;
  // (the roller's stripes are seen at a slant, and turn: without this they blur into one another)
  out.anisotropy = 4;
  map.dispose();
  return out;
}

/** The floor's clay ramp (as ../scene/paint.ts uses) over a picture. */
function clayOver(tune: Tune, map: Texture | null): Material {
  const look = () => ({ light: tune.get('stations.clayLight'), mid: tune.get('stations.clayMid'), dark: tune.get('stations.clayDark') });
  const toon = createToon(tune, { ...PLAIN_LOOK, ...look() });
  const material = toon.material;
  material.map = map;
  if (!map) material.color = new Color(tune.get('level3scene.blank'));
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    if (!shader.fragmentShader.includes(TOON_COLOUR_LINE)) throw new Error('machines: toon colour line not found');
    shader.fragmentShader = shader.fragmentShader.replace(TOON_COLOUR_LINE, 'gl_FragColor = vec4(diffuseColor.rgb * mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB), 1.0);');
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-level3-clay`;
  tune.onChange((path) => {
    if (path.startsWith('stations.clay')) toon.set(look());
  });
  return material;
}

export interface MachineModels {
  /** A fresh copy of the model (its meshes and materials shared with the other copies), or null if the file could not be read. */
  get(name: MachineModel): Promise<Object3D | null>;
  /** Files that failed, with why. */
  readonly failed: string[];
}

export function machineModels(tune: Tune, own: ModelLooks): MachineModels {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const have = new Map<MachineModel, Promise<Object3D | null>>();
  const failed: string[] = [];
  const load = (name: MachineModel): Promise<Object3D | null> =>
    loader
      .loadAsync(`${import.meta.env.BASE_URL}props/${MACHINE_MODELS[name]}`)
      .then((gltf) => {
        // one material for each picture in the file
        const made = new Map<Texture | null, Material>();
        gltf.scene.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          const was = m.material as MeshStandardMaterial;
          const liquid = LIQUIDS.find(([name]) => name.test(m.name));
          if (was.name === GLASS || liquid) {
            m.material = was.name === GLASS ? own.glass : own[liquid![1]];
            // (the glass is drawn after what is inside it, and throws no shadow)
            if (was.name === GLASS) {
              m.renderOrder = 2;
              m.castShadow = false;
            }
            was.dispose();
            return;
          }
          const map = was.map ?? null;
          let mat = made.get(map);
          if (!mat) {
            mat = clayOver(tune, map ? repainted(map, tune) : null);
            made.set(map, mat);
          }
          m.material = mat;
          if (was !== mat) was.dispose();
        });
        return gltf.scene as Object3D;
      })
      .catch((error: unknown) => {
        failed.push(`${MACHINE_MODELS[name]}: ${String(error)}`);
        return null;
      });
  return {
    failed,
    get(name) {
      let p = have.get(name);
      if (!p) {
        p = load(name);
        have.set(name, p);
      }
      return p.then((root) => (root ? root.clone(true) : null));
    },
  };
}

/**
 * One node of a model taken out of it, as two copies of the model: one with only that node (where
 * the model has it), one without it. For a part that is not to move with the rest (the canning
 * machine's spout, which stays as it is while the machine is pressed and stretched). Null if the
 * model has no such node, or has it inside one of its meshes (it cannot be taken apart then).
 */
export function takeNode(model: Object3D, name: string): { part: Object3D; rest: Object3D } | null {
  const node = model.getObjectByName(name);
  if (!node) return null;
  for (let up = node.parent; up && up !== model; up = up.parent) if ((up as Mesh).isMesh) return null;
  const rest = model.clone(true);
  rest.getObjectByName(name)!.removeFromParent();
  const part = model.clone(true);
  const keep = part.getObjectByName(name)!;
  const inKeep = (o: Object3D): boolean => {
    for (let up: Object3D | null = o; up; up = up.parent) if (up === keep) return true;
    return false;
  };
  const drop: Object3D[] = [];
  part.traverse((o) => {
    if ((o as Mesh).isMesh && !inKeep(o)) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  return { part, rest };
}

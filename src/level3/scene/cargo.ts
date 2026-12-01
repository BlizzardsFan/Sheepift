// The goods as they are drawn wherever they are (on the belts, in the stores, in the trucks' backs):
// a can is a round tin with a label round its side and a face on its lid (two pictures,
// public/props/l3-can-side.webp and l3-can-top.webp: another label is those two files changed); a
// block of wool is the sheep's own wool colour with a blue band round its middle (a big one's band
// is gold, and a big can's red is: ../tint.ts).
//
// Each kind is a few instanced meshes that are filled together: `put` one thing's matrix into all of
// them. A can always turns its face to the camera (its label's face is a quarter of the way round
// the picture, and the lid's face has its chin towards the camera), wherever it stands.
import { Color, InstancedMesh, LatheGeometry, Matrix4, Quaternion, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from 'three';
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { factoryMaterial } from '../../props/factory-models';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { level3Pose } from './camera';
import type { Paints } from './paint';
import { boxLoop } from './depot';
import { roundBlock } from './round-block';
import { band } from './shapes';
import { bigBand, bigColour } from '../big-look';
import { tintsOn, upgradeTints } from '../tint';
// (a can's and a block of wool's size at full scale: the rules keep the goods apart by them)
import { CAN, WOOL } from '../goods-size';

export { CAN, WOOL };

export type CargoKind = 'cans' | 'wool';

/**
 * A can's side and bottom, turned round the up axis, with its label wrapped once round it: the
 * picture's height up its side (its red edges over the rounded rims), a quarter of the way along
 * the picture where the side faces +z. Its top is left open for the lid.
 */
export function canSide(radius: number, high: number, segments = 32): BufferGeometry {
  const c = Math.min(radius, high) * 0.22;
  const outline = [new Vector2(1e-4, 0), new Vector2(radius - c, 0), new Vector2(radius, c), new Vector2(radius, high - c), new Vector2(radius - c, high)];
  const g = new LatheGeometry(outline, segments);
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    // (three turns the outline from +z towards +x: so the picture runs left to right as seen from +z)
    uv.setXY(i, uv.getX(i) + 0.25, pos.getY(i) / high);
  }
  uv.needsUpdate = true;
  return g;
}

/** A can's lid: a flat round face on its top, the picture's bottom edge towards +z. */
export function canLid(radius: number, high: number, segments = 32): BufferGeometry {
  const c = Math.min(radius, high) * 0.22;
  const r = radius - c;
  // (a lathe of one flat ring, its picture laid on from above)
  const g = new LatheGeometry([new Vector2(1e-4, high), new Vector2(r, high)].reverse(), segments);
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (2 * r), 0.5 - pos.getZ(i) / (2 * r));
  uv.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** A blue band round a block of wool's middle: `share` of its height, a little proud of its sides. */
export function woolBand(share: number, proud: number): BufferGeometry {
  const h = WOOL.high * share;
  const y0 = (WOOL.high - h) / 2;
  const half = WOOL.wide / 2;
  return band({ points: boxLoop(0, 0, half, half, 0, WOOL.round), half: proud, y0, y1: y0 + h, round: Math.min(proud, h / 2) * 0.9, closed: true });
}

/** How wide (across) and high a thing of a kind is at full scale, the can's own size (level3scene.canSize) taken in. */
export function cargoSize(tune: Tune, kind: CargoKind): { wide: number; high: number } {
  if (kind === 'wool') return { wide: WOOL.wide, high: WOOL.high };
  const k = tune.get('level3scene.canSize');
  return { wide: 2 * CAN.radius * k, high: CAN.high * k };
}

/** Where the camera stands on the floor (x, z), for the cans to face it; and the can's own size (`can`). */
export function cameraSpot(tune: Tune): { x: number; z: number; can: number } {
  const p = level3Pose(tune, 1188 / 716, 1188, 716).position;
  return { x: p[0], z: p[2], can: tune.get('level3scene.canSize') };
}

/** The way a can at (x, z) turns (as three.js rotation.y) to face the camera at `cam`. */
export function canFacing(x: number, z: number, cam: { x: number; z: number }): number {
  return Math.atan2(cam.x - x, cam.z - z);
}

/** A colour of the tune drawn as the floor's paints are: its three clay tones multiplied on. */
export function clayTone(tune: Tune, key: string): Material {
  const base = new Color();
  const ramp = new Color();
  const tone = (step: 'clayLight' | 'clayMid' | 'clayDark'): string => `#${base.set(tune.get(key as 'level3scene.blue')).multiply(ramp.set(tune.get(`stations.${step}`))).getHexString()}`;
  const look = (): { light: string; mid: string; dark: string } => ({ light: tone('clayLight'), mid: tone('clayMid'), dark: tone('clayDark') });
  const toon = createToon(tune, { ...PLAIN_LOOK, ...look() });
  tune.onChange((path) => {
    if (path === key || path.startsWith('stations.clay')) toon.set(look());
  });
  return toon.material;
}

/** The sheep's own wool colours (its sunny, middle and shaded tones), for the blocks of wool. */
function woolTone(tune: Tune): Material {
  const look = (): { light: string; mid: string; dark: string } => ({ light: tune.get('sheepLook2.woolLight'), mid: tune.get('sheepLook2.woolMid'), dark: tune.get('sheepLook2.woolDark') });
  const toon = createToon(tune, { ...PLAIN_LOOK, ...look() });
  // (each block's own colour multiplies the three: white, or a big one's tint, ../big-look.ts)
  toon.material.defines = { ...toon.material.defines, TN_TINT: '' };
  tune.onChange((path) => {
    if (path.startsWith('sheepLook2.wool')) toon.set(look());
  });
  return toon.material;
}

interface Shared {
  side: Material;
  lid: Material;
  wool: Material;
  /** The band round a big block of wool. */
  band: Material;
  /** Both pictures are in. */
  loaded: () => boolean;
}

const shared = new WeakMap<Tune, Shared>();

/** The goods' materials, one set for the page: the two pictures load once. */
function materialsOf(tune: Tune): Shared {
  const had = shared.get(tune);
  if (had) return had;
  let pending = 2;
  // (a big can, ../big-look.ts: one whose own colour is not white. Its picture's red, the two rims
  // and the lid's edge, is painted gold, and the rest of it multiplied by a pale tone of that
  // gold: ../tint.ts. The red is told by where it is in the
  // picture and by how little green it has against its red: 0.09 of it, the cream 0.8.)
  const bigRim = { value: new Color() };
  const bigBody = { value: new Color() };
  // (off with ?variant=l3tint=old: a can's own colour multiplies its side, as it did)
  const bigOn = { value: 1 };
  const paintBig = (): void => {
    const tints = upgradeTints(tune);
    bigRim.value.set(tints.canRim);
    bigBody.value.set(tints.canBody);
    bigOn.value = tintsOn(tune) ? 1 : 0;
  };
  paintBig();
  tune.onChange((path) => {
    if (path.startsWith('level3tint.')) paintBig();
  });
  const load = (file: string, wrap: boolean): Material => {
    const material = factoryMaterial(tune, null).material;
    const before = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.uBigRim = bigRim;
      shader.uniforms.uBigBody = bigBody;
      shader.uniforms.uBigOn = bigOn;
      if (!shader.fragmentShader.includes(COLOUR_CHUNK)) throw new Error('cargo: colour chunk not found');
      shader.fragmentShader = `uniform vec3 uBigRim;\nuniform vec3 uBigBody;\nuniform float uBigOn;\n${shader.fragmentShader.replace(COLOUR_CHUNK, bigCanColour(wrap ? SIDE_RED : LID_RED))}`;
    };
    const cacheKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${cacheKey()}-level3-can-${wrap ? 'side' : 'lid'}`;
    void new TextureLoader()
      .loadAsync(`${import.meta.env.BASE_URL}props/${file}`)
      .then((map: Texture) => {
        map.colorSpace = SRGBColorSpace;
        if (wrap) map.wrapS = RepeatWrapping;
        map.anisotropy = 4;
        (material as Material & { map: Texture | null }).map = map;
        material.needsUpdate = true;
      })
      .catch(() => {})
      .finally(() => pending--);
    return material;
  };
  const made: Shared = { side: load('l3-can-side.webp', true), lid: load('l3-can-top.webp', false), wool: woolTone(tune), band: clayTone(tune, 'level3tint.band'), loaded: () => pending === 0 };
  shared.set(tune, made);
  return made;
}

export interface Cargo {
  /**
   * Put thing `i` of a kind where `at` says (its bottom middle; a can's turn is its own business: see
   * `canAt`); `who` names the thing, the same wherever it is drawn (kept on the kind's first mesh,
   * userData.who, for tests that follow one thing from belt to truck).
   */
  put(kind: CargoKind, i: number, at: Matrix4, who?: string, big?: boolean): void;
  /** Show the first `n` of a kind (the rest hidden) after they are put. */
  show(kind: CargoKind, n: number): void;
  readonly most: number;
  readonly meshes: Record<CargoKind, InstancedMesh[]>;
}

/**
 * The goods' meshes, `most` of each kind, under `parent`, named `name`-cans-0 .. and `name`-wool-0 ..
 * (a can's side, its lid; a block of wool, its band).
 */
export function buildCargo(parent: Object3D, tune: Tune, paints: Paints, name: string, most: number): Cargo {
  const m = materialsOf(tune);
  const share = tune.get('level3scene.woolBandHigh');
  const round = Math.max(8, Math.round(tune.get('level3scene.canSteps')));
  const meshes: Record<CargoKind, InstancedMesh[]> = {
    cans: [new InstancedMesh(canSide(CAN.radius, CAN.high, round), m.side, most), new InstancedMesh(canLid(CAN.radius, CAN.high, round), m.lid, most)],
    // (a block, its blue band, and the gold band a big block wears instead, ../big-look.ts bigBand: each block has one of the two, the other drawn as nothing)
    wool: [
      new InstancedMesh(roundBlock(WOOL.wide, WOOL.high, WOOL.wide, WOOL.round, tune.get('level3scene.woolSteps')), m.wool, most),
      new InstancedMesh(woolBand(share, tune.get('level3scene.woolBandProud')), paints.of('blue'), most),
      new InstancedMesh(woolBand(share, tune.get('level3scene.woolBandProud')), m.band, most),
    ],
  };
  for (const [kind, list] of Object.entries(meshes)) {
    list.forEach((mesh, i) => {
      mesh.name = `${name}-${kind}-${i}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      addToScene(parent, mesh, { cast: true, receive: true });
    });
    list[0].userData.who = [] as (string | undefined)[];
    // (a colour for each, white: as it is; a big one's, ../big-look.ts: on a block's body only, on
    // both parts of a can)
    for (const mesh of kind === 'cans' ? list : [list[0]]) for (let i = 0; i < most; i++) mesh.setColorAt(i, WHITE);
    // (no block has the upgrade's band until one is put)
    if (kind === 'wool') for (let i = 0; i < most; i++) list[2].setMatrixAt(i, NOTHING);
  }
  return {
    most,
    meshes,
    put(kind, i, at, who, big = false) {
      if (i >= most) return;
      for (const mesh of meshes[kind]) mesh.setMatrixAt(i, at);
      bigColour(tune, kind, big, colour);
      if (kind === 'cans') {
        // (as it was, a can's own colour was on its side only)
        meshes.cans[0].setColorAt(i, colour);
        meshes.cans[1].setColorAt(i, tintsOn(tune) ? colour : WHITE);
      } else {
        meshes.wool[0].setColorAt(i, colour);
        // (the one band it does not wear: where it is, no size)
        meshes.wool[bigBand(tune, big) ? 1 : 2].setMatrixAt(i, none.copy(at).scale(ZERO));
      }
      (meshes[kind][0].userData.who as (string | undefined)[])[i] = who;
    },
    show(kind, n) {
      for (const mesh of meshes[kind]) {
        mesh.count = Math.min(most, n);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}

/** Whether the goods' pictures are in (for pictures taken of the page). */
export function cargoLoaded(tune: Tune): boolean {
  return materialsOf(tune).loaded();
}

const WHITE = new Color(1, 1, 1);
const colour = new Color();
const ZERO = new Vector3(0, 0, 0);
const NOTHING = new Matrix4().makeScale(0, 0, 0);
const none = new Matrix4();
const COLOUR_CHUNK = '#include <color_fragment>';
/**
 * A big can's colours. `where`: 1 where the picture has its red (glsl, from vMapUv), so that the
 * soft edge between the red and the cream goes with it and nothing of the face does.
 */
const bigCanColour = (where: string): string => /* glsl */ `
#if defined( USE_COLOR ) && defined( USE_MAP )
  float cnBig = uBigOn * step(0.02, 1.0 - min(vColor.r, min(vColor.g, vColor.b)));
  float cnRed = cnBig * (1.0 - smoothstep(0.3, 0.62, diffuseColor.g / max(diffuseColor.r, 1e-3))) * (${where});
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(vColor.rgb, uBigBody, cnBig), uBigRim, cnRed);
#elif defined( USE_COLOR )
  diffuseColor.rgb *= vColor.rgb;
#endif
`;
/** The label's red: its top and bottom edges (the face and the flowers are in the middle band). The lid's: outside its round face. */
const SIDE_RED = 'smoothstep(0.22, 0.27, abs(vMapUv.y - 0.5))';
const LID_RED = 'smoothstep(0.375, 0.395, length(vMapUv - 0.5))';
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const p = new Vector3();
const s = new Vector3();

/**
 * The matrix for a thing at (x, y, z) scaled `scale` (and squashed `sx`, `sy` with a bounce): a can
 * turned to face the camera at `cam` and grown by the can's own size (`cam.can`: read it again each frame),
 * a block of wool turned `turn`.
 */
export function cargoAt(out: Matrix4, kind: CargoKind, x: number, y: number, z: number, turn: number, scale: number, cam: { x: number; z: number; can: number }, sx = 1, sy = 1): Matrix4 {
  const k = kind === 'cans' ? scale * cam.can : scale;
  q.setFromAxisAngle(UP, kind === 'cans' ? canFacing(x, z, cam) : turn);
  return out.compose(p.set(x, y, z), q, s.set(k * sx, k * sy, k * sx));
}

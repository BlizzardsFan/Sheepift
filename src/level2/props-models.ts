// The second level's things as models (public/props/level2/*.glb): a span of fence. Each file is loaded once, cut into the parts that are laid
// (./props-layout.ts says where), and drawn with the toon ramp over its own colours, shaded as the
// first level's clay things are (../props/level1-clay.ts): normals rounded a little towards the
// whole shape's, darker low down, no paper grain. The colours are tune's (level2Models.fence:
// PAINT below); a model's colour picture, a flat grey with flat cream parts, only
// says which part of it gets which. The cloning machines are made in code (./capsule-view.ts), in
// the same stuff, and laid here with the rest.
//
// Every part is brought to a frame of ones, so what it is drawn with is metres: a span of fence is
// 1 thick, 1 high and 1 long from its post's middle to the next post's. Sizes are
// tune level2Models.*.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, Vector4 } from 'three';
import type { Material, Texture, WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import { loadModelFile } from '../props/factory-models';
import type { PlainModel } from '../props/factory-models';
import { gradedColourLine, gradeFragmentPars, TOON_COLOUR_LINE } from '../props/glsl/farm';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Toon } from '../props/toon';
import { buildCapsules } from './capsule-view';
import { MODEL, MODEL_TRIM } from './capsule-shapes';
import type { CapsuleView, CloneAt } from './capsule-view';
import { bubbleMaterial } from './embryo-shapes';
import { fencePieces } from './props-layout';
import type { FencePiece, FenceRun } from './props-layout';

/** The files, in public/props/level2/. */
export const PROP_FILES = { fence: 'fence.glb', clone: 'clone-base.glb' } as const;
export type PropFile = keyof typeof PROP_FILES;
/**
 * What each model is painted, as keys of tune level2Models: the first where its colour picture is
 * grey, the second where it is cream (one key: all of it that). A cloning machine's body has no
 * picture: cream, its trim (./capsule-shapes.ts says where) in the fence's grey.
 */
export const PAINT: Record<PropFile, readonly [string, string?]> = {
  fence: ['fence'],
  clone: ['cloneBody', 'fence'],
};

/** A post of the fence's model is this share of the model's length, along the fence. */
export const FENCE_POST = 0.15;
/** A cloning machine's cream body is drawn this far up the toon's ramp (towards the sunny colour); a wool cart's too (./vacuum-view.ts). */
export const CREAM_SHIFT = 0.55;

// ----- cutting and turning the models

const SIZE = 8;

/** Corners as x, y, z, the normal, u, v. */
type Corner = number[];

/** A polygon cut at `at` along axis `c` (0 x, 1 y, 2 z): the part at or past it (`keep` 1) or at or before it (`keep` -1). */
function clip(poly: Corner[], c: number, at: number, keep: 1 | -1): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a[c] - at) * keep;
    const db = (b[c] - at) * keep;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push(a.map((v, k) => v + (b[k] - v) * t));
    }
  }
  return out;
}

/** The part of a model between `from` and `to` along an axis (0 x, 1 y, 2 z): its triangles cut there, the cuts left open. Not indexed. */
export function slice(g: BufferGeometry, c: 0 | 1 | 2, from: number, to: number): BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const corner = (i: number): Corner => [pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0];
  const count = g.index ? g.index.count : pos.count;
  const at = (k: number): number => (g.index ? g.index.getX(k) : k);
  const flat: number[] = [];
  for (let k = 0; k + 2 < count; k += 3) {
    const tri = [corner(at(k)), corner(at(k + 1)), corner(at(k + 2))];
    const lo = Math.min(tri[0][c], tri[1][c], tri[2][c]);
    const hi = Math.max(tri[0][c], tri[1][c], tri[2][c]);
    // (outside, or only touching a cut from outside; a face lying in a cut is kept)
    if (hi < from || lo > to || (hi <= from && lo < from) || (lo >= to && hi > to)) continue;
    const poly = lo >= from && hi <= to ? tri : clip(clip(tri, c, from, 1), c, to, -1);
    for (let i = 1; i + 1 < poly.length; i++) flat.push(...poly[0], ...poly[i], ...poly[i + 1]);
  }
  const n = flat.length / SIZE;
  const p = new Float32Array(n * 3);
  const m = new Float32Array(n * 3);
  const t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const o = i * SIZE;
    p.set(flat.slice(o, o + 3), i * 3);
    const len = Math.hypot(flat[o + 3], flat[o + 4], flat[o + 5]) || 1;
    m.set([flat[o + 3] / len, flat[o + 4] / len, flat[o + 5] / len], i * 3);
    t.set(flat.slice(o + 6, o + 8), i * 2);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(p, 3));
  out.setAttribute('normal', new BufferAttribute(m, 3));
  out.setAttribute('uv', new BufferAttribute(t, 2));
  return out;
}

/** The part of a model between z0 and z1. */
export function sliceZ(g: BufferGeometry, z0: number, z1: number): BufferGeometry {
  return slice(g, 2, z0, z1);
}

/** The model on the middle of its foot, 1 x 1 x 1 (a copy; the model's own geometry is left). */
export function unitBox(g: BufferGeometry): BufferGeometry {
  const out = g.clone();
  out.computeBoundingBox();
  const b = out.boundingBox!;
  const size = b.getSize(new Vector3());
  out.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  out.scale(1 / Math.max(size.x, 1e-6), 1 / Math.max(size.y, 1e-6), 1 / Math.max(size.z, 1e-6));
  return out;
}

/** The parts that are laid, each in its frame of ones (see the top of this file). */
export interface PropParts {
  fenceSpan: BufferGeometry;
  fencePost: BufferGeometry;
}

/** The fence's model (its length along z) as a span (its first post and the rails) and its last post by itself. */
export function fenceParts(model: BufferGeometry): Pick<PropParts, 'fenceSpan' | 'fencePost'> {
  const unit = unitBox(model);
  // (the rails end a little inside the next span's post)
  const span = sliceZ(unit, -0.5, 0.5 - FENCE_POST + 0.012);
  const post = sliceZ(unit, 0.5 - FENCE_POST, 0.5);
  const pitch = 1 - FENCE_POST;
  span.translate(0, 0, 0.5 - FENCE_POST / 2).scale(1, 1, 1 / pitch);
  post.translate(0, 0, -(0.5 - FENCE_POST / 2)).scale(1, 1, 1 / pitch);
  unit.dispose();
  return { fenceSpan: span, fencePost: post };
}

/**
 * For the toon's rounding and its shade low down (attribute puffUnit): where each corner is in the
 * part's own box, -1 .. 1, along the axes asked for (0 along the others: a part that is laid end
 * to end with others is rounded across its length only, so the joints do not show).
 */
export function withUnit(g: BufferGeometry, along: readonly [boolean, boolean, boolean] = [true, true, true]): BufferGeometry {
  g.computeBoundingBox();
  const mid = g.boundingBox!.getCenter(new Vector3());
  const half = g.boundingBox!.getSize(new Vector3()).multiplyScalar(0.5).max(new Vector3(1e-3, 1e-3, 1e-3));
  const p = g.getAttribute('position');
  const unit = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) for (let a = 0; a < 3; a++) unit[i * 3 + a] = along[a] ? (p.getComponent(i, a) - mid.getComponent(a)) / half.getComponent(a) : 0;
  g.setAttribute('puffUnit', new BufferAttribute(unit, 3));
  return g;
}

// ----- the material

/**
 * A model's picture painted over, in the shader: where the picture is its grey (about 0.53
 * bright, in linear light) the colour is uPaintA, where it is its cream (about 0.81) uPaintB, with
 * a short soft step between them (the shearing cage's picture has a paler grey too, 0.69: that is
 * cream here). So a colour set in tune is drawn just as that colour in the picture would be.
 */
const paintFragmentPars = /* glsl */ `
uniform vec3 uPaintA;
uniform vec3 uPaintB;
vec3 l2Paint(vec3 c) {
  return mix(uPaintA, uPaintB, smoothstep(0.58, 0.66, dot(c, vec3(0.2126, 0.7152, 0.0722))));
}
`;
/** A picture drawn in the colours it has (what stands outside the fence: ./backdrop.ts). */
const ownFragmentPars = /* glsl */ `
vec3 l2Paint(vec3 c) {
  return c;
}
`;
const GRADED = 'pgGrade(diffuseColor.rgb)';

/** A second colour on a model without a colour picture: `glsl` has l2Trim(point, face) (1 where it is), both in the frame `frame` takes the shape's own to. */
export interface Trim {
  glsl: string;
  frame: { value: Matrix4 };
}

/**
 * The toon ramp over a model's colours, graded (some grey taken in, a brightness) and
 * shaded as the first level's clay things are (normals rounded towards the whole shape's, darker
 * low down, no paper grain), with this level's own numbers (tune level2Models.light / mid / dark,
 * desat, bright, round, under*). With a colour picture: painted where the picture is grey and
 * where it is cream (tune level2Models.<paint[0]>, <paint[1]>). Without one: in one flat colour
 * (tune level2Models.<paint[0]>), or in two with `trim`: that says where the second one is. `how`:
 * a picture with colours of its own (not the grey and cream the others have) is drawn in the
 * colours it has ('own'). `shade`: the tune paths of a middle and a shade tone of its own, in
 * place of level2Models.mid and dark.
 */
export function modelMaterial(tune: Tune, map: Texture | null, paint: readonly [string, string?], how: 'paint' | 'own' = 'paint', trim?: Trim, shade?: { mid: string; dark: string }): Toon {
  const get = (k: string): string => tune.get(`level2Models.${k}` as 'level2Models.light') as string;
  const num = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.desat');
  const toon = createToon(tune, { ...PLAIN_LOOK, light: get('light'), mid: get('mid'), dark: get('dark') });
  const grade = { value: new Vector4() };
  const tint = { value: new Color('#ffffff') };
  const grain = { value: new Vector3() };
  const paintA = { value: new Color() };
  const paintB = { value: new Color() };
  const material = toon.material;
  if (map) map.anisotropy = 4;
  material.map = map;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPropGrade = grade;
    shader.uniforms.uPropTint = tint;
    shader.uniforms.uPropGrain = grain;
    if (!shader.fragmentShader.includes(TOON_COLOUR_LINE)) throw new Error('level 2 models: toon colour line not found');
    if (!gradedColourLine.includes(GRADED)) throw new Error('level 2 models: graded colour not found');
    if (trim) {
      // (where it is on the model, and which way its face looks there, in the model's own frame)
      shader.uniforms.uPaintB = paintB;
      shader.uniforms.uL2Frame = trim.frame;
      if (!shader.vertexShader.includes('#include <begin_vertex>')) throw new Error('level 2 models: vertex line not found');
      shader.vertexShader = `varying vec3 vL2At;\nvarying vec3 vL2Face;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL2At = position;\nvL2Face = normal;')}`;
      const pars = `uniform vec3 uPaintB;\nuniform mat4 uL2Frame;\nvarying vec3 vL2At;\nvarying vec3 vL2Face;\n${trim.glsl}`;
      const mixed = 'pgGrade(mix(diffuseColor.rgb, uPaintB, l2Trim((uL2Frame * vec4(vL2At, 1.0)).xyz, normalize(mat3(uL2Frame) * vL2Face))))';
      shader.fragmentShader = gradeFragmentPars + pars + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine.replace(GRADED, mixed));
      return;
    }
    if (!map) {
      shader.fragmentShader = gradeFragmentPars + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine);
      return;
    }
    shader.uniforms.uPaintA = paintA;
    shader.uniforms.uPaintB = paintB;
    shader.fragmentShader = gradeFragmentPars + (how === 'own' ? ownFragmentPars : paintFragmentPars) + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine.replace(GRADED, 'pgGrade(l2Paint(diffuseColor.rgb))'));
  };
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${cacheKey()}-level2-models${trim ? '-trim' : map ? (how === 'own' ? '-own' : '-painted') : ''}`;
  const apply = (): void => {
    const tone = (path: string): string => tune.get(path as 'level2Models.mid');
    toon.set({ light: get('light'), mid: shade ? tone(shade.mid) : get('mid'), dark: shade ? tone(shade.dark) : get('dark'), blend: num('round'), under: num('under'), underFrom: num('underFrom'), underTo: num('underTo') });
    if (map) {
      paintA.value.set(get(paint[0]));
      paintB.value.set(get(paint[1] ?? paint[0]));
    } else {
      material.color.set(get(paint[0]));
      if (trim) paintB.value.set(get(paint[1] ?? paint[0]));
    }
    grade.value.set(num('desat'), 0, num('bright'), 0);
    // (no paper grain: the fibre size only keeps the shader's division sound)
    grain.value.set(0, 0, 1);
  };
  apply();
  const stop = tune.onChange((path) => {
    if (path.startsWith('level2Models.') || path === shade?.mid || path === shade?.dark) apply();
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

// ----- laying them

export type { CloneAt } from './capsule-view';

export interface PropModels {
  /** Everything laid is under this; put it in the scene. */
  readonly group: Group;
  /** True once the files are in (false: one could not be read, see `failed`, and nothing is drawn). */
  readonly ready: Promise<boolean>;
  readonly failed: string[];
  /** Lay the fence along these runs (in place of what was laid). */
  fence(runs: readonly FenceRun[]): void;
  clones(list: readonly CloneAt[]): void;
  /** How many pieces are drawn now, by part. */
  counts(): Record<string, number>;
  dispose(): void;
}

const UP = new Vector3(0, 1, 0);

/** As many copies of one part as are asked for, in one draw. */
class Copies {
  private mesh: InstancedMesh;
  constructor(
    private readonly parent: Group,
    private geometry: BufferGeometry,
    private readonly material: Material,
    private readonly cast: boolean,
    private readonly order = 0,
  ) {
    this.mesh = this.make(8);
  }
  private make(room: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, room);
    mesh.count = 0;
    mesh.castShadow = this.cast;
    mesh.receiveShadow = false;
    // (they are all over the map: no single ball round them to test against the view)
    mesh.frustumCulled = false;
    mesh.renderOrder = this.order;
    this.parent.add(mesh);
    return mesh;
  }
  get count(): number {
    return this.mesh.count;
  }
  /** Drawn with this shape from now on (the one before is the caller's to free). */
  shape(geometry: BufferGeometry): void {
    this.geometry = geometry;
    this.mesh.geometry = geometry;
  }
  set(list: readonly Matrix4[]): void {
    if (list.length > this.mesh.instanceMatrix.count) {
      this.parent.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = this.make(Math.max(list.length, 2 * this.mesh.instanceMatrix.count));
    }
    list.forEach((m, i) => this.mesh.setMatrixAt(i, m));
    this.mesh.count = list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }
}

/** A thing's place: at (x, y, z), turned `turn` round y, its size along x, y, z. */
function placed(x: number, y: number, z: number, turn: number, sx: number, sy: number, sz: number): Matrix4 {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(sx, sy, sz));
}

export function buildPropModels(tune: Tune): PropModels {
  const num = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.fenceHigh');
  const group = new Group();
  group.name = 'level2-models';
  const failed: string[] = [];
  const freeing: { dispose(): void }[] = [];
  let copies: Record<keyof PropParts, Copies> | null = null;
  // what was last asked for, laid again once the files are in
  let wantFence: readonly FenceRun[] = [];
  let wantClones: readonly CloneAt[] = [];

  // a machine's glass: unlit, so it is as light in the shade; and the bright streaks on it
  const glassMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const shineMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  // what is seen through a machine's open door, and down the lift's pit: unlit too (it is in the shade of the frame anyway)
  const darkMat = new MeshBasicMaterial();
  // a bubble in a machine's liquid, and the outline of the lamb in it: unlit and see-through as the glass
  const bubble = bubbleMaterial();
  // a machine's body: cream, its foot, bands and caps in the fence's grey
  const cream = modelMaterial(tune, null, ['cloneBody']);
  const grey = modelMaterial(tune, null, ['fence']);
  // (its front is looked at from the shady side: its body is drawn a step lighter there, so it is cream and not the grey's colour)
  cream.set({ rampShift: CREAM_SHIFT });
  freeing.push(glassMat, shineMat, darkMat, bubble.material, cream, grey);
  const machineLook = (): void => {
    bubble.set({ colour: tune.get('level2Models.bubble'), fill: num('bubbleOpacity'), rim: num('bubbleRim'), sharp: num('bubbleRimSharp') });
    darkMat.color.set(tune.get('level2Models.doorDark'));
    glassMat.color.set(tune.get('level2Models.glass'));
    glassMat.opacity = num('glassOpacity');
    shineMat.color.set(tune.get('level2Models.glassShineColor'));
    shineMat.opacity = num('glassShine');
  };
  machineLook();
  const stop = tune.onChange((path) => {
    if (path.startsWith('level2Models.')) machineLook();
    if (path === 'level2Models.cloneWide') framed();
  });
  let capsules: CapsuleView | null = null;
  /** From a machine's body as drawn (./capsule-shapes.ts bodyOf: metres, its front at +z) to its model's own frame. */
  const bodyFrame = { value: new Matrix4() };
  const framed = (): void => {
    const k = MODEL.long / num('cloneWide');
    bodyFrame.value.makeRotationY(Math.PI / 2).scale(new Vector3(k, k, k));
  };
  framed();

  const layFence = (): void => {
    if (!copies) return;
    const thick = num('fenceThick');
    const high = num('fenceHigh');
    const pieces: FencePiece[] = wantFence.flatMap((r) => fencePieces(r, num('fenceSpan')));
    const at = (p: FencePiece): Matrix4 => placed(p.x, 0, p.z, p.turn, thick, high, p.long);
    copies.fenceSpan.set(pieces.filter((p) => p.kind === 'span').map(at));
    copies.fencePost.set(pieces.filter((p) => p.kind === 'post').map(at));
  };

  const layClones = (): void => {
    capsules?.lay(wantClones);
  };

  const names = Object.keys(PROP_FILES) as PropFile[];
  const ready = Promise.all(
    names.map((name) =>
      loadModelFile(`level2/${PROP_FILES[name]}`).catch((error: unknown) => {
        failed.push(`${PROP_FILES[name]}: ${String(error)}`);
        return null;
      }),
    ),
  ).then((got) => {
    if (got.some((m) => !m)) return false;
    const model = {} as Record<PropFile, PlainModel>;
    const material = {} as Record<PropFile, Material>;
    names.forEach((name, i) => {
      model[name] = got[i]!;
      const toon = name === 'clone' ? modelMaterial(tune, null, PAINT[name], 'paint', { glsl: MODEL_TRIM, frame: bodyFrame }) : modelMaterial(tune, model[name].map, PAINT[name]);
      // (a machine's front is looked at from the shady side, as its parts made in code are)
      if (name === 'clone') toon.set({ rampShift: CREAM_SHIFT });
      freeing.push(toon);
      material[name] = toon.material;
    });
    const parts: PropParts = {
      ...fenceParts(model.fence.geometry),
    };
    // (the fence's spans lie end to end: rounded across their length only)
    for (const k of Object.keys(parts) as (keyof PropParts)[]) withUnit(parts[k], [true, true, false]);
    freeing.push(...Object.values(parts), ...names.map((name) => model[name].geometry));
    const of: Record<keyof PropParts, PropFile> = {
      fenceSpan: 'fence',
      fencePost: 'fence',
    };
    const made = {} as Record<keyof PropParts, Copies>;
    for (const k of Object.keys(of) as (keyof PropParts)[]) made[k] = new Copies(group, parts[k], material[of[k]], true);
    copies = made;
    capsules = buildCapsules(tune, group, { body: material.clone, cream: cream.material, grey: grey.material, glass: glassMat, shine: shineMat, bubble: bubble.material, dark: darkMat }, model.clone.geometry, withUnit);
    freeing.push(...Object.values(copies));
    layFence();
    layClones();
    return true;
  });

  return {
    group,
    ready,
    failed,
    fence(runs) {
      wantFence = runs;
      layFence();
    },
    clones(list) {
      wantClones = list;
      layClones();
    },
    counts() {
      const out: Record<string, number> = {};
      if (copies) for (const [k, c] of Object.entries(copies)) out[k] = c.count;
      out.clone = capsules?.count ?? 0;
      return out;
    },
    dispose() {
      stop();
      capsules?.dispose();
      for (const f of freeing.splice(0)) f.dispose();
      copies = null;
    },
  };
}

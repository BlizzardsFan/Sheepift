// The second sheep's meshes (tune sheepLook2.on): the same job as mesh.ts, other parts. Per wool
// shape one InstancedMesh for the wool clumps and one for the body in short fleece; then heads,
// the tufts on them, eyes and their glints, ears, legs, and the sparks of a sheep just shorn.
//
// The wool is one geometry per wool shape: the coat as a full fleece (fleece2.ts). How much of it a
// sheep wears is two numbers per instance (aWool: its layers as drawn, and metres of swell for the moment
// one grows or goes); the vertex shader draws the coat that thick from them: the under-coat
// nearer the body, every ball smaller and nearer it. The same is done when the sun's shadow map
// is drawn (customDepthMaterial) and when a ray is cast (against the balls as they are now), so
// the shadow and what the pointer can pick are the sheep you see.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OctahedronGeometry,
  Quaternion,
  Ray,
  Sphere,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { Intersection, Material, Object3D, Raycaster, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Toon } from '../props/toon';
import type { SheepLook, SheepPose, SheepShape, WoolFronts } from './anim';
import { buildCap, buildFleece2, coatBallAt, coatShare, coatThick, coatUnder, KIND, NUB_RANK, readCoatLaw, readShape2, TAIL_OUT, UNDER_GAP, UNDER_LEAST } from './fleece2';
import type { CoatBall, CoatLaw, CoatMesh, ClumpMesh } from './fleece2';
import type { SheepMeshes } from './mesh';

// GLSL: ASCII only. (The arithmetic of coatBallAt() and coatUnder() in fleece2.ts.)
const growPars = /* glsl */ `
attribute vec3 puffCenter;   // a ball of the coat: where it stands on the body; any other clump: its middle
attribute vec4 coatOut;      // xyz the way out of the body there, w how far of the coat's thickness it reaches
attribute vec3 coatSize;     // x the ball's radius on a full fleece, y what it is (0 ball of the coat, 1 under-coat, 2 tail, 3 always as built, 4 short fleece: gone under a coat), z the shade of its valley on a coat of one layer
attribute vec2 aWool;        // per sheep: x its layers of wool as drawn, y metres more (or less) of coat for a moment
uniform vec4 uGrow[4];       // [0] the coat's thickness with one layer, with all of them, the curve between, the layers of a full fleece
                             // [1] a ball's radius on no coat, more per metre of coat; depth of the valleys (share of the biggest ball now); how far a smaller ball sits back
                             // [3] x how far the bumps of the short fleece stand out (1 as built, 0 a smooth body)
                             // [2] depth of the valleys with one layer; the biggest ball's radius; the valleys' shade on a coat of one layer (share); the tail grows by this
float tnThick(float first, float share, float swell) {
  float base = uGrow[0].w > 1.5 ? uGrow[0].x * first + (uGrow[0].y - uGrow[0].x) * pow(share, uGrow[0].z) : uGrow[0].y * first;
  return max(0.0, base + swell * first);
}
float tnBall(float radius, float thick, float there) {
  return min(radius, uGrow[1].x + uGrow[1].y * thick) * there;
}
float tnUnder(float thick, float first, float share, float there) {
  float top = tnBall(uGrow[2].y, thick, there);
  return max(${UNDER_LEAST.toFixed(3)} * thick, thick - mix(uGrow[2].x, uGrow[1].z, share) * top) - ${UNDER_GAP.toFixed(3)} * (1.0 - first);
}
`;
const growBegin = /* glsl */ `
float tnLayer = max(aWool.x, 0.0);
float tnFirst = min(tnLayer, 1.0);
float tnShare = uGrow[0].w > 1.5 ? clamp((tnLayer - 1.0) / (uGrow[0].w - 1.0), 0.0, 1.0) : tnFirst;
float tnThere = min(1.0, 2.0 * tnLayer);
float tnNow = tnThick(tnFirst, tnShare, aWool.y);
float tnAll = tnThick(1.0, 1.0, 0.0);
if (coatSize.y < 0.5) {
  float tnR = tnBall(coatSize.x, tnNow, tnThere);
  float tnR1 = tnBall(coatSize.x, tnAll, 1.0);
  float tnUp = coatOut.w * (tnNow - uGrow[1].w * (tnBall(uGrow[2].y, tnNow, tnThere) - tnR)) - tnR;
  float tnUp1 = coatOut.w * (tnAll - uGrow[1].w * (tnBall(uGrow[2].y, tnAll, 1.0) - tnR1)) - tnR1;
  transformed = puffCenter + coatOut.xyz * tnUp + (transformed - puffCenter - coatOut.xyz * tnUp1) * (tnR / max(tnR1, 1e-5));
} else if (coatSize.y < 1.5) {
  transformed = puffCenter + coatOut.xyz * (coatOut.w * tnUnder(tnNow, tnFirst, tnShare, tnThere));
} else if (coatSize.y < 2.5) {
  float tnR = coatSize.x * (1.0 + uGrow[2].w * tnShare);
  float tnR1 = coatSize.x * (1.0 + uGrow[2].w);
  float tnUp = coatOut.w * max(0.0, tnUnder(tnNow, tnFirst, tnShare, tnThere)) + ${TAIL_OUT.toFixed(3)} * tnR;
  float tnUp1 = coatOut.w * max(0.0, tnUnder(tnAll, 1.0, 1.0, 1.0)) + ${TAIL_OUT.toFixed(3)} * tnR1;
  transformed = puffCenter + coatOut.xyz * tnUp + (transformed - puffCenter - coatOut.xyz * tnUp1) * (tnR / tnR1);
} else if (coatSize.y > 3.5) {
  transformed = puffCenter + (transformed - puffCenter) * (1.0 - tnFirst) * uGrow[3].x;
}
`;
// The valleys of a thin coat are shallow: their own shade (worked out on a coat of one layer), and less of it.
const growShade = /* glsl */ `
if (coatSize.y < 1.5) {
  vToonShade += (mix(coatSize.z, puffCrease, tnShare) * mix(uGrow[2].z, 1.0, tnShare) - puffCrease) * uToonDeep.x;
} else if (coatSize.y > 2.5) {
  vToonShade -= puffCrease * uToonDeep.x * (1.0 - uGrow[3].x);
}
`;
const BEGIN = '#include <begin_vertex>';

function patched(source: string, extra: string): string {
  if (!source.includes(BEGIN)) throw new Error(`sheep wool: ${BEGIN} not found in the three.js shader`);
  return growPars + source.replace(BEGIN, `${BEGIN}\n${growBegin}${extra}`);
}

/** A vertex shader of three.js with the coat as thick as on the sheep (needs the uniform uGrow: growOf). */
export function growWool(source: string): string {
  return patched(source, '');
}

/** The value of the uniform uGrow of a wool or body material made here, or null for any other material. */
export function growOf(material: Material): unknown {
  return (material.userData.grow as unknown) ?? null;
}

function geometryOf(mesh: ClumpMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('puffCenter', new BufferAttribute(mesh.centers, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(mesh.creases, 1));
  geometry.setAttribute('puffUnit', new BufferAttribute(mesh.units, 3));
  // As the coat's (coatGeometry): the body is always as built, its bumps of short fleece are gone under a coat.
  const sizes = new Float32Array(mesh.vertexCount * 3);
  for (let i = 0; i < mesh.vertexCount; i++) sizes[i * 3 + 1] = mesh.ranks[i] === NUB_RANK ? KIND.nub : KIND.fixed;
  geometry.setAttribute('coatOut', new BufferAttribute(new Float32Array(mesh.vertexCount * 4), 4));
  geometry.setAttribute('coatSize', new BufferAttribute(sizes, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

function coatGeometry(mesh: CoatMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('puffCenter', new BufferAttribute(mesh.centers, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(mesh.creases, 1));
  geometry.setAttribute('puffUnit', new BufferAttribute(mesh.units, 3));
  geometry.setAttribute('coatOut', new BufferAttribute(mesh.outs, 4));
  geometry.setAttribute('coatSize', new BufferAttribute(mesh.sizes, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** The head: a ball of radius 1, narrower towards the muzzle (+z) and a little flat underneath. */
function headGeometry(taper: number, segments: number): BufferGeometry {
  const round = Math.max(6, Math.round(segments));
  const geometry = new SphereGeometry(1, round, Math.max(3, Math.round(round * 0.7)));
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const narrow = 1 - taper * Math.max(0, position.getZ(i) * 0.5 + 0.5) ** 1.5;
    const y = position.getY(i) * narrow;
    position.setXY(i, position.getX(i) * narrow, y < 0 ? y * 0.88 : y);
  }
  return geometry;
}

const SPARKS = 4;
/** Where the sparks of a sheep just shorn wink: sideways, up, forward (shares of the wool's half sizes), and when (share of sparkTime). */
const SPARK_AT: readonly (readonly [number, number, number, number])[] = [
  [-0.9, 1.5, 0.5, 0],
  [0.95, 1.15, -0.2, 0.18],
  [-0.35, 1.9, -0.6, 0.3],
  [0.5, 1.75, 0.8, 0.1],
];

/** Directions all round a ball, close enough together that the hull of the points is the ball to within a few hundredths of its radius (none straight down: under the wool is the body). */
const ROUND: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 0, 1]) {
      for (const z of [-1, 0, 1]) {
        const l = Math.hypot(x, y, z);
        if (l > 0 && !(x === 0 && z === 0 && y < 0)) out.push([x / l, y / l, z / l]);
      }
    }
  }
  // ... and between those, round the middle and round the upper half.
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * Math.PI * 2;
    out.push([Math.cos(a), 0, Math.sin(a)]);
    out.push([Math.cos(a) * 0.82, 0.57, Math.sin(a) * 0.82]);
    out.push([Math.cos(a) * 0.82, -0.57, Math.sin(a) * 0.82]);
  }
  return out;
})();

const DOWN = new Vector3(0, -1, 0);
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);
/** A body with no tint of its own, once some are tinted. */
const UNTINTED = new Color(1, 1, 1);

export function buildSheepMeshes2(parent: Object3D, tune: Tune): SheepMeshes & { dispose(): void } {
  const group = new Group();
  group.name = 'sheep';
  addToScene(parent, group, { cast: true });
  const get = <K extends string>(key: K): number => tune.get(`sheepLook2.${key}` as 'sheepLook2.clumpBump');
  const hex = <K extends string>(key: K): string => tune.get(`sheepLook2.${key}` as 'sheepLook2.woolLight');

  const white = { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' };
  const uGrow = { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] };
  let law: CoatLaw = readCoatLaw(tune);
  /** A toon material whose coat is as thick as aWool says. */
  const growing = (): Toon => {
    const toon = createToon(tune, white);
    const base = toon.material.onBeforeCompile;
    toon.material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
      base.call(toon.material, shader, renderer);
      shader.uniforms.uGrow = uGrow;
      shader.vertexShader = patched(shader.vertexShader, growShade);
    };
    toon.material.customProgramCacheKey = () => 'paper-pasture-toon-3-coat';
    toon.material.userData.grow = uGrow.value;
    return toon;
  };
  const wool = growing();
  const body = growing();
  const cap = createToon(tune, white);
  const head = createToon(tune, white);
  const flat = (): Toon => createToon(tune, { ...PLAIN_LOOK, light: '#000000', mid: '#000000', dark: '#000000' });
  const eye = flat();
  const glint = flat();
  const ear = flat();
  const leg = flat();
  const nose = flat();
  const spark = new MeshBasicMaterial({ color: '#ffffff' });
  const depth = new MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uGrow = uGrow;
    shader.vertexShader = growWool(shader.vertexShader);
  };
  depth.customProgramCacheKey = () => 'sheep-wool-depth';
  const toons = [wool, body, cap, head, eye, glint, ear, leg, nose];

  let capacity = 0;
  /** The wool and the body for one wool shape, and the sheep drawn with them. */
  interface Part {
    variant: number;
    wool: InstancedMesh;
    body: InstancedMesh;
    amount: InstancedBufferAttribute;
    balls: CoatBall[];
    ids: number[];
  }
  let parts = new Map<number, Part>();
  let shape2 = readShape2(tune);
  let variants = 1;
  let heads: InstancedMesh | null = null;
  let caps: InstancedMesh | null = null;
  let eyes: InstancedMesh | null = null;
  let glints: InstancedMesh | null = null;
  let ears: InstancedMesh | null = null;
  let noses: InstancedMesh | null = null;
  let legs: InstancedMesh | null = null;
  let sparks: InstancedMesh | null = null;
  let shared: InstancedMesh[] = [];
  let geometries: BufferGeometry[] = [];
  // Sheep that are tinted (setTint), by id: the colour the shades of its body and its coat are
  // multiplied by (a shorn sheep's skin is the coat's thin shell). Until the first is, neither has
  // instance colours at all (and they are drawn as they always were).
  const tints = new Map<number, Color>();
  let tinting = false;
  const tintable = (mesh: InstancedMesh): void => {
    if (mesh.instanceColor) return;
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
  };
  const meshes = (): InstancedMesh[] => [...[...parts.values()].flatMap((part) => [part.wool, part.body]), ...shared];

  let ids: readonly number[] = [];
  let slots: { part: Part; index: number }[] = [];
  // Sheep that are not drawn (setHidden), by id. The drawn ones take the first instances of every
  // mesh (in the flock's order) and the counts stop after them; the hidden ones are still written,
  // after them. With none hidden, every sheep's instance is its index in the flock.
  const hidden = new Set<number>();
  /** The wool shape of each sheep of the flock. */
  let variantOf: number[] = [];
  /** The instance of the flock's sheep at each index in the shared meshes (head, eyes, legs ...). */
  let instanceOf: number[] = [];
  /** The flock's ids in the order of their instances in the shared meshes. */
  let drawnIds: number[] = [];

  const instanced = (geometry: BufferGeometry, material: Material, count: number, cast = true): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    addToScene(group, mesh, { cast, receive: cast && tune.get('sheepLook.receive') });
    return mesh;
  };

  // A ray against the wool: against each ball of the coat as it is now, and the under-coat as
  // the body's own shape that much bigger.
  const ray = new Ray();
  const inverse = new Matrix4();
  const instanceMatrix = new Matrix4();
  const ball = new Sphere();
  const hit = new Vector3();
  const squeeze = new Matrix4();
  const at = { c: [0, 0, 0] as [number, number, number], r: 0 };
  const castWool = (part: Part) => (raycaster: Raycaster, intersects: Intersection[]): void => {
    const { wool: mesh, amount } = part;
    for (let i = 0; i < mesh.count; i++) {
      const layer = amount.getX(i);
      const swell = amount.getY(i);
      mesh.getMatrixAt(i, instanceMatrix);
      instanceMatrix.premultiply(mesh.matrixWorld);
      let best = Infinity;
      const tryBall = (frame: Matrix4): void => {
        ray.copy(raycaster.ray).applyMatrix4(inverse.copy(frame).invert());
        if (!ray.intersectSphere(ball, hit)) return;
        const distance = hit.applyMatrix4(frame).distanceTo(raycaster.ray.origin);
        if (distance < best) best = distance;
      };
      for (const b of part.balls) {
        // (a shorn sheep has no coat, only its tail)
        if (b.kind !== KIND.tail && layer < 0.25) continue;
        coatBallAt(law, b, layer, swell, at);
        ball.center.set(at.c[0], at.c[1], at.c[2]);
        ball.radius = at.r;
        tryBall(instanceMatrix);
      }
      if (layer >= 0.25) {
        // The under-coat: a ball of radius 1 squeezed to the body's shape, out by the coat's thickness there (about: the least of it all round).
        const under = Math.max(0, coatUnder(law, coatThick(law, layer, swell), layer)) * Math.min(1, shape2.coatFront, shape2.coatBack, shape2.coatUnder);
        squeeze.makeScale(shape2.bodyHalf[0] + under, shape2.bodyHalf[1] + under, shape2.bodyHalf[2] + under).setPosition(shape2.body[0], shape2.body[1], shape2.body[2]);
        ball.center.set(0, 0, 0);
        ball.radius = 1;
        tryBall(squeeze.premultiply(instanceMatrix));
      }
      // Nothing of the coat on the ray: no hit (best is still Infinity, and so may be raycaster.far).
      if (!Number.isFinite(best) || best < raycaster.near || best > raycaster.far) continue;
      intersects.push({ distance: best, point: raycaster.ray.at(best, new Vector3()), object: mesh, instanceId: i });
    }
  };

  /** The wool and the body of wool shape `variant`: made the first time a sheep needs them. */
  const partFor = (variant: number): Part => {
    let part = parts.get(variant);
    if (part) return part;
    const fleece = buildFleece2(shape2, variant);
    const amount = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    amount.setUsage(DynamicDrawUsage);
    const woolShape = coatGeometry(fleece.wool);
    const bodyShape = geometryOf(fleece.body);
    woolShape.setAttribute('aWool', amount);
    bodyShape.setAttribute('aWool', amount);
    geometries.push(woolShape, bodyShape);
    const woolMesh = instanced(woolShape, wool.material, capacity);
    const bodyMesh = instanced(bodyShape, body.material, capacity);
    woolMesh.customDepthMaterial = depth;
    bodyMesh.customDepthMaterial = depth;
    const receive = tune.get('sheepLook.receive');
    woolMesh.receiveShadow = bodyMesh.receiveShadow = receive;
    if (tinting) {
      tintable(woolMesh);
      tintable(bodyMesh);
    }
    part = { variant, wool: woolMesh, body: bodyMesh, amount, balls: fleece.balls, ids: [] };
    woolMesh.raycast = castWool(part);
    parts.set(variant, part);
    return part;
  };

  const build = (count: number): void => {
    group.clear();
    for (const mesh of meshes()) mesh.dispose();
    geometries.splice(0).forEach((geometry) => geometry.dispose());
    capacity = count;
    shape2 = readShape2(tune);
    law = shape2.law;
    variants = Math.max(1, Math.round(tune.get('sheepLook.variants')));
    parts = new Map();
    const shape = shape2;
    const capShape = geometryOf(buildCap(shape));
    const headShape = headGeometry(get('headTaper'), get('headSegments'));
    const round = Math.max(4, Math.round(get('ballSegments')));
    const ballShape = new SphereGeometry(1, round, Math.max(2, Math.round((round * 2) / 3)));
    const legShape = new CylinderGeometry(1, 0.86, 1, 10).translate(0, -0.5, 0);
    const sparkShape = new OctahedronGeometry(1, 0);
    geometries.push(capShape, headShape, ballShape, legShape, sparkShape);
    heads = instanced(headShape, head.material, capacity);
    caps = instanced(capShape, cap.material, capacity);
    eyes = instanced(ballShape, eye.material, capacity * 2);
    glints = instanced(ballShape, glint.material, capacity * 2);
    ears = instanced(ballShape, ear.material, capacity * 2);
    legs = instanced(legShape, leg.material, capacity * 4);
    sparks = instanced(sparkShape, spark, capacity * SPARKS, false);
    noses = instanced(ballShape, nose.material, capacity);
    for (const mesh of [eyes, glints, noses]) mesh.castShadow = false;
    shared = [heads, caps, eyes, glints, ears, legs, sparks, noses];
  };

  const applyLook = (): void => {
    const round: [number, number, number] = [2 / tune.get('sheepLook.width'), 2 / tune.get('sheepLook.height'), 2 / tune.get('sheepLook.length')];
    wool.set({
      light: hex('woolLight'),
      mid: hex('woolMid'),
      dark: hex('woolDark'),
      blend: get('normalBlend'),
      round,
      crease: get('crease'),
      under: get('under'),
      underFrom: get('underFrom'),
      underTo: get('underTo'),
      rampShift: get('rampShift'),
      rampSoft: get('rampSoft'),
    });
    // The body: shaded as one mass, its underside from the bottom of the body up to its middle.
    const low = (-get('bodyDrop') - get('bodyHeight') / 2) / (tune.get('sheepLook.height') / 2);
    const mid = -get('bodyDrop') / (tune.get('sheepLook.height') / 2);
    body.set({
      light: hex('bodyLight'),
      mid: hex('bodyMid'),
      dark: hex('bodyDark'),
      blend: get('bodyBlend'),
      round,
      crease: get('bodyCrease'),
      under: get('bodyUnder'),
      underFrom: low,
      underTo: mid + 0.15,
      rampShift: get('bodyShift'),
      rampSoft: get('rampSoft'),
    });
    cap.set({ light: hex('woolLight'), mid: hex('woolMid'), dark: hex('woolDark'), blend: 0.3, crease: get('crease'), rampShift: get('rampShift'), rampSoft: get('rampSoft') });
    head.set({ light: hex('head'), mid: hex('headMid'), dark: hex('headDark') });
    const one = (value: string): { light: string; mid: string; dark: string } => ({ light: value, mid: value, dark: value });
    eye.set(one(hex('eye')));
    glint.set(one(hex('glint')));
    ear.set(one(hex('ear')));
    leg.set(one(hex('leg')));
    nose.set(one(hex('nose')));
    spark.color.set(hex('sparkColor'));
    law = readCoatLaw(tune);
    uGrow.value[0].set(law.thin, law.full, law.curve, law.layers);
    uGrow.value[1].set(law.nub, law.swell, law.lump, law.sag);
    uGrow.value[2].set(law.lumpThin, law.big, get('coatCreaseThin'), law.tailGrow);
    uGrow.value[3].set(get('nubShow'), 0, 0, 0);
    const receive = tune.get('sheepLook.receive');
    for (const mesh of meshes()) mesh.receiveShadow = receive && mesh !== sparks && mesh !== eyes && mesh !== glints && mesh !== noses;
  };

  /** Hand out the instances: the drawn sheep first, in the flock's order, then the hidden ones. */
  const assign = (): void => {
    const order = ids.map((_, i) => i);
    const shown = hidden.size > 0 ? order.filter((i) => !hidden.has(ids[i])) : order;
    const all = hidden.size > 0 ? [...shown, ...order.filter((i) => hidden.has(ids[i]))] : order;
    for (const part of parts.values()) part.ids = [];
    instanceOf = new Array<number>(ids.length);
    drawnIds = [];
    slots = new Array<{ part: Part; index: number }>(ids.length);
    const drawnIn = new Map<Part, number>();
    all.forEach((i, k) => {
      instanceOf[i] = k;
      drawnIds.push(ids[i]);
      const part = partFor(variantOf[i]);
      part.ids.push(ids[i]);
      slots[i] = { part, index: part.ids.length - 1 };
      if (k < shown.length) drawnIn.set(part, (drawnIn.get(part) ?? 0) + 1);
    });
    for (const part of parts.values()) {
      part.wool.count = drawnIn.get(part) ?? 0;
      part.body.count = drawnIn.get(part) ?? 0;
    }
    const n = shown.length;
    heads!.count = n;
    caps!.count = n;
    eyes!.count = n * 2;
    glints!.count = n * 2;
    ears!.count = n * 2;
    noses!.count = n;
    legs!.count = n * 4;
    sparks!.count = n * SPARKS;
  };

  const setFlock = (nextIds: readonly number[], shapes: readonly SheepShape[]): void => {
    if (nextIds.length > capacity || shared.length === 0) build(Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, nextIds.length)))));
    ids = nextIds.slice();
    variantOf = shapes.map((shape) => Math.min(shape.variant, variants - 1));
    assign();
  };

  /** Draw a sheep or not (it keeps its place in the flock; nothing is rebuilt). */
  const setHidden = (id: number, hide: boolean): void => {
    if (hidden.has(id) === hide) return;
    if (hide) hidden.add(id);
    else hidden.delete(id);
    if (ids.includes(id)) assign();
  };

  const root = new Matrix4();
  const local = new Matrix4();
  const world = new Matrix4();
  const bodyFrame = new Matrix4();
  const headFrame = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const direction = new Vector3();
  const q = new Quaternion();
  const q2 = new Quaternion();

  const write = (index: number, pose: SheepPose, look: SheepLook): void => {
    root.compose(position.set(pose.x, pose.y, pose.z), q.setFromAxisAngle(Y_AXIS, pose.yaw), scale.setScalar(pose.scale));
    if (pose.swingX !== 0 || pose.swingZ !== 0) {
      q.setFromAxisAngle(X_AXIS, pose.swingX).multiply(q2.setFromAxisAngle(Z_AXIS, pose.swingZ));
      local.compose(position.set(0, pose.pivotY, 0), q, scale.setScalar(1));
      root.multiply(local).multiply(local.makeTranslation(0, -pose.pivotY, 0));
    }

    // Wool and body: roll about the length, then pitch. (The wool is never turned front to back:
    // the coat is thinner in front.)
    q.setFromAxisAngle(X_AXIS, pose.bodyPitch).multiply(q2.setFromAxisAngle(Z_AXIS, pose.bodyRoll));
    const slot = slots[index];
    local.compose(position.set(0, pose.bodyY, 0), q, scale.set(pose.bodySx, pose.bodySy, pose.bodySz));
    slot.part.wool.setMatrixAt(slot.index, world.multiplyMatrices(root, local));
    local.compose(position.set(0, pose.bodyY, 0), q, scale.set(pose.skinSx, pose.skinSy, pose.skinSz));
    slot.part.body.setMatrixAt(slot.index, bodyFrame.multiplyMatrices(root, local));
    slot.part.amount.setXY(slot.index, Math.max(0, pose.coat), pose.swell);
    if (tinting) {
      const tint = tints.get(ids[index]) ?? UNTINTED;
      slot.part.wool.setColorAt(slot.index, tint);
      slot.part.body.setColorAt(slot.index, tint);
    }

    // Head: turned, then pitched muzzle down; everything on it is in its frame.
    const hs = pose.headSize;
    const hw = (look.headWidth / 2) * hs;
    const hh = (look.headHeight / 2) * hs;
    const hl = (look.headLength / 2) * hs;
    q.setFromAxisAngle(Y_AXIS, pose.headYaw).multiply(q2.setFromAxisAngle(X_AXIS, pose.headPitch));
    headFrame.compose(position.set(pose.headX, pose.headY, pose.headZ), q, scale.setScalar(1)).premultiply(root);
    // (its instance in the shared meshes)
    const own = instanceOf[index];
    heads!.setMatrixAt(own, world.multiplyMatrices(headFrame, local.makeScale(hw, hh, hl)));
    // The tuft grows with the coat.
    const tuft = hs * (1 + get('capGrow') * coatShare(law, pose.coat));
    caps!.setMatrixAt(own, world.multiplyMatrices(headFrame, local.makeScale(tuft, tuft, tuft)));

    const taper = get('headTaper');
    const eyeSize = get('eyeSize') * hs * pose.wide;
    // The nose: a pink dot on the tip of the muzzle (it says which way the face points).
    const noseSize = get('noseSize') * hs;
    local.compose(position.set(0, hh * -0.05, hl * (1 - taper * 0.12)), q.identity(), scale.set(noseSize, noseSize * 0.8, noseSize * 0.7));
    noses!.setMatrixAt(own, world.multiplyMatrices(headFrame, local));
    const eyeZ = get('eyeForward');
    const eyeY = get('eyeUp');
    // The head's half width where the eyes are (it narrows towards the muzzle).
    const narrow = 1 - taper * Math.max(0, eyeZ * 0.5 + 0.5) ** 1.5;
    const eyeOut = hw * narrow * Math.sqrt(Math.max(0, 1 - eyeZ * eyeZ - eyeY * eyeY));
    const open = Math.max(0.12, 1 - pose.blink);
    // (The thicker the coat, the further forward and up the ears sit and the bigger they are:
    // out of the wool behind the head.)
    const thick = coatShare(law, pose.coat);
    const earLength = get('earLength') * hs * (1 + get('earGrow') * thick);
    const earWidth = get('earWidth') * hs * (1 + get('earGrow') * thick);
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      // Eyes: balls half sunk into the side of the head; a blink flattens them to a line.
      position.set(sign * eyeOut * 0.96, hh * eyeY * narrow, hl * eyeZ);
      local.compose(position, q.identity(), scale.set(eyeSize * 0.62, eyeSize * open, eyeSize));
      eyes!.setMatrixAt(own * 2 + side, world.multiplyMatrices(headFrame, local));
      const g = eyeSize * get('glintSize') * (pose.blink > 0.5 ? 1e-3 : 1);
      position.set(sign * (eyeOut * 0.96 + eyeSize * 0.5), hh * eyeY * narrow + eyeSize * 0.42, hl * eyeZ + eyeSize * 0.3);
      local.compose(position, q, scale.setScalar(g));
      glints!.setMatrixAt(own * 2 + side, world.multiplyMatrices(headFrame, local));
      // Ears: flat ovals out to the side behind the eyes, drooping; a flick lifts one.
      const droop = get('earDroop') - (side === 0 ? pose.earL : pose.earR);
      q.setFromAxisAngle(Z_AXIS, -sign * droop).multiply(q2.setFromAxisAngle(Y_AXIS, sign * 0.3));
      direction.set(sign * (earLength / 2), 0, 0).applyQuaternion(q);
      position.set(sign * hw * 0.78, hh * (0.4 + get('earLift') * thick), -hl * (0.46 - get('earFore') * thick)).add(direction);
      local.compose(position, q, scale.set(earLength / 2, earWidth * 0.22, earWidth / 2));
      ears!.setMatrixAt(own * 2 + side, world.multiplyMatrices(headFrame, local));
    }

    for (let i = 0; i < 4; i++) {
      const { hip, foot } = pose.legs[i];
      direction.set(foot[0] - hip[0], foot[1] - hip[1], foot[2] - hip[2]);
      const length = direction.length();
      if (length > 1e-6) q.setFromUnitVectors(DOWN, direction.divideScalar(length));
      else q.identity();
      local.compose(position.set(hip[0], hip[1], hip[2]), q, scale.set(look.legRadius, length, look.legRadius));
      legs!.setMatrixAt(own * 4 + i, world.multiplyMatrices(root, local));
    }

    // Just shorn: sparks wink round it, each a little later than the last.
    const sparkTime = get('sparkTime');
    const sparkSize = get('sparkSize');
    for (let i = 0; i < SPARKS; i++) {
      const [sx, sy, sz, wait] = SPARK_AT[i];
      const t = ((pose.fresh - tune.get('sheepMotion.freshWait')) / Math.max(sparkTime, 1e-3) - wait) / (1 - 0.3);
      const size = t > 0 && t < 1 ? sparkSize * Math.sin(Math.PI * t) : 0;
      q.setFromAxisAngle(Y_AXIS, 2.5 * Math.max(0, t));
      position.set((sx * tune.get('sheepLook.width')) / 2, pose.bodyY * 0.6 + (sy * tune.get('sheepLook.height')) / 2, (sz * tune.get('sheepLook.length')) / 2);
      local.compose(position, q, scale.set(size * 0.55, Math.max(size, 1e-5), size * 0.55));
      sparks!.setMatrixAt(own * SPARKS + i, world.multiplyMatrices(root, local));
    }
  };

  const commit = (): void => {
    for (const mesh of meshes()) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
    for (const part of parts.values()) {
      part.amount.needsUpdate = true;
      for (const mesh of [part.wool, part.body]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

  const setTint = (id: number, colour: string | null): void => {
    if (colour === null) {
      tints.delete(id);
      return;
    }
    const c = tints.get(id) ?? new Color();
    tints.set(id, c.set(colour));
    if (tinting) return;
    tinting = true;
    for (const toon of [wool, body]) {
      toon.material.defines = { ...toon.material.defines, TN_TINT: '' };
      toon.material.needsUpdate = true;
    }
    for (const part of parts.values()) {
      tintable(part.wool);
      tintable(part.body);
    }
  };

  const idAt = (object: Object3D, instanceId: number | undefined): number | null => {
    if (instanceId === undefined || instanceId < 0) return null;
    for (const part of parts.values()) if (object === part.wool || object === part.body) return part.ids[instanceId] ?? null;
    if (object === heads || object === caps) return drawnIds[instanceId] ?? null;
    if (object === ears || object === eyes || object === glints) return drawnIds[Math.floor(instanceId / 2)] ?? null;
    if (object === legs) return drawnIds[Math.floor(instanceId / 4)] ?? null;
    return null;
  };

  /**
   * A place on top of the coat of the sheep at `index` of the flock, in the world as last
   * written: the top of one of its bigger balls, another one for each `turn`.
   */
  const coatAt = (index: number, turn: number, out: Vector3): Vector3 | null => {
    const slot = slots[index];
    if (!slot) return null;
    const tops = slot.part.balls.filter((b) => b.kind === KIND.ball && b.out[1] > 0.55);
    if (tops.length === 0) return null;
    const b = tops[((Math.round(turn) % tops.length) + tops.length) % tops.length];
    coatBallAt(law, b, slot.part.amount.getX(slot.index), 0, at);
    slot.part.wool.getMatrixAt(slot.index, instanceMatrix);
    return out.set(at.c[0] + b.out[0] * at.r, at.c[1] + b.out[1] * at.r, at.c[2] + b.out[2] * at.r).applyMatrix4(instanceMatrix).applyMatrix4(slot.part.wool.matrixWorld);
  };

  /**
   * Points on the outside of the coat of the sheep at `index` as it is now (every ball of it, and
   * the tail), in the wool's own space (before the sheep's stretch): what a press beside its wool
   * is measured against.
   */
  const woolPoints = (index: number, put: (x: number, y: number, z: number) => void): boolean => {
    const slot = slots[index];
    if (!slot) return false;
    const layer = slot.part.amount.getX(slot.index);
    const swell = Math.max(0, slot.part.amount.getY(slot.index));
    for (const b of slot.part.balls) {
      if (b.kind !== KIND.tail && layer < 0.5) continue;
      coatBallAt(law, b, layer, swell, at);
      // (out to the tops of its bumps)
      const r = at.r * (1 + 0.2 * b.bump);
      for (const [dx, dy, dz] of ROUND) put(at.c[0] + dx * r, at.c[1] + dy * r, at.c[2] + dz * r);
    }
    return true;
  };

  // The neck is on the body, which does not change with the wool: the same for every shape.
  const woolFronts = (): WoolFronts => Array.from({ length: variants }, () => [tune.get('sheepLook.length') / 2, tune.get('sheepLook.length') / 2] as const);

  applyLook();

  return {
    group,
    get meshes() {
      // What the pointer can pick: the wool and the body of every part, the head, its tuft, ears and legs.
      return [...[...parts.values()].flatMap((part) => [part.wool, part.body]), heads!, caps!, ears!, legs!];
    },
    setFlock,
    setHidden,
    write,
    commit,
    setTint,
    applyLook,
    rebuild(): void {
      build(Math.max(capacity, 16));
      applyLook();
    },
    woolFronts,
    idAt,
    coatAt,
    woolPoints,
    dispose(): void {
      parent.remove(group);
      for (const mesh of meshes()) mesh.dispose();
      geometries.splice(0).forEach((geometry) => geometry.dispose());
      for (const toon of toons) toon.dispose();
      spark.dispose();
      depth.dispose();
    },
  };
}

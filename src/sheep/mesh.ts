// What a sheep is drawn with: a wool body (a puff, src/props/puff.ts), a smoother skin inside it
// that shows once the wool is shorn, a head, two ears and four legs. All sheep share the geometries, so each kind of part is one InstancedMesh (the wool:
// one per shape variant), and a pose from src/sheep/anim.ts is written into their instance
// matrices every frame.
import {
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { puffGeometry } from '../props/puff';
import type { PuffSpec } from '../props/puff';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { SheepLook, SheepPose, SheepShape, WoolFronts } from './anim';
import { SHAPE2_KEYS } from './fleece2';
import { buildSheepMeshes2 } from './mesh2';

/** The wool of shape variant `variant` as a puff: a large middle clump, many small ones, and a few bigger ones that break the outline. */
export function woolSpec(tune: Tune, variant: number): PuffSpec {
  return {
    seed: tune.get('sheepLook.seed') * 16 + variant + 1,
    count: tune.get('sheepLook.clumps'),
    size: [tune.get('sheepLook.width') / 2, tune.get('sheepLook.height') / 2, tune.get('sheepLook.length') / 2],
    core: tune.get('sheepLook.core'),
    bigCount: tune.get('sheepLook.bigClumps'),
    bigSize: tune.get('sheepLook.bigSize'),
    lobeMin: tune.get('sheepLook.lobeMin'),
    lobeMax: tune.get('sheepLook.lobeMax'),
    sink: tune.get('sheepLook.sink'),
    chain: 0,
    lobeScale: [1, 1, 1],
    bump: tune.get('sheepLook.bump'),
    detail: tune.get('sheepLook.detail'),
    fillet: tune.get('sheepLook.fillet'),
    creaseWidth: tune.get('sheepLook.creaseWidth'),
  };
}

/** The skin: the same kind of puff, few big lobes and soft bumps, so a shorn sheep reads smooth. */
export function skinSpec(tune: Tune): PuffSpec {
  return {
    ...woolSpec(tune, 0),
    seed: tune.get('sheepLook.seed') * 16 + 9,
    count: tune.get('fleece.skinClumps'),
    bigCount: 0,
    lobeMin: 0.3,
    lobeMax: 0.42,
    bump: tune.get('fleece.skinBump'),
  };
}

/**
 * The wool geometry, scaled (evenly, so it keeps its shape) so that its bounding box is
 * width x height x length on average: the bumps of a puff stick out past `size` by an amount
 * that depends on the settings, and the size in tune should be the size on screen.
 */
function woolGeometry(tune: Tune, variant: number, spec: PuffSpec = woolSpec(tune, variant)): BufferGeometry {
  const geometry = puffGeometry(spec);
  const size = geometry.boundingBox!.getSize(new Vector3());
  const fit = ((2 * spec.size[0]) / size.x + (2 * spec.size[1]) / size.y + (2 * spec.size[2]) / size.z) / 3;
  geometry.scale(fit, fit, fit);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The head: a ball of radius 1 along z, narrower towards the muzzle (+z). Scaled per instance. */
function headGeometry(taper: number): BufferGeometry {
  const geometry = new SphereGeometry(1, 16, 12);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const narrow = 1 - taper * Math.max(0, position.getZ(i) * 0.5 + 0.5) ** 1.5;
    position.setXY(i, position.getX(i) * narrow, position.getY(i) * narrow);
  }
  // The normals stay those of the ball: smooth, and near enough for something 7 pixels long.
  return geometry;
}

/** A leg: a stick from the hip at the origin down to the foot at y = -1. Scaled per instance. */
function legGeometry(): BufferGeometry {
  return new CylinderGeometry(1, 1, 1, 8).translate(0, -0.5, 0);
}

/** Changing one of these means new geometry; every other `sheepLook.*` value is a uniform or part of the pose. */
export const WOOL_SHAPE_KEYS: ReadonlySet<string> = new Set([
  ...['length', 'height', 'width', 'variants', 'seed', 'clumps', 'core', 'bigClumps', 'bigSize', 'lobeMin', 'lobeMax', 'sink', 'bump', 'detail', 'fillet', 'creaseWidth', 'headTaper'].map(
    (key) => `sheepLook.${key}`,
  ),
  'fleece.skinBump',
  'fleece.skinClumps',
  ...SHAPE2_KEYS,
]);

export interface SheepMeshes {
  /** Everything that is drawn, already in the scene. */
  readonly group: Group;
  /** The instanced meshes, for ray casting (the wool ones first). */
  readonly meshes: readonly InstancedMesh[];
  /** The flock changed: which sheep there are, in the order poses will be written, and their builds. */
  setFlock(ids: readonly number[], shapes: readonly SheepShape[]): void;
  /** Write the pose of the sheep at `index` of the flock. */
  write(index: number, pose: SheepPose, look: SheepLook): void;
  /** After all write() calls of a frame. */
  commit(): void;
  /** Read colours and shading from tune again. */
  applyLook(): void;
  /** Build the geometries from tune again (call setFlock afterwards). */
  rebuild(): void;
  /** Where the front end of each wool shape is, at the height of the neck (see WoolFronts in anim.ts). */
  woolFronts(): WoolFronts;
  /** Which sheep an instance of one of `meshes` belongs to (from a ray hit), or null. */
  idAt(object: Object3D, instanceId: number | undefined): number | null;
  /** The second sheep only: a place on top of the coat of the sheep at `index` (another one for each `turn`), in the world as last written. */
  coatAt?(index: number, turn: number, out: Vector3): Vector3 | null;
  /** The second sheep only: points on the outside of the wool that is out on the sheep at `index`, in the wool's own space; false if it is not drawn yet. */
  woolPoints?(index: number, put: (x: number, y: number, z: number) => void): boolean;
  /** The second sheep only: the colours of its body and its coat multiplied by this one from now on (null: as they are). */
  setTint?(id: number, colour: string | null): void;
  /** The second sheep only: draw this sheep or not (hidden: in no mesh, the others as they are; nothing is rebuilt). */
  setHidden?(id: number, hidden: boolean): void;
}

const DOWN = new Vector3(0, -1, 0);
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

/**
 * The sheep's meshes: the first sheep's (below), or with tune sheepLook2.on the second's
 * (mesh2.ts). Turning that on or off takes effect at the next rebuild().
 */
export function buildSheepMeshes(parent: Object3D, tune: Tune): SheepMeshes {
  let second = tune.get('sheepLook2.on');
  let second2 = second ? buildSheepMeshes2(parent, tune) : null;
  let now: SheepMeshes = second2 ?? buildFirstMeshes(parent, tune);
  return {
    get group() {
      return now.group;
    },
    get meshes() {
      return now.meshes;
    },
    setFlock: (ids, shapes) => now.setFlock(ids, shapes),
    write: (index, pose, look) => now.write(index, pose, look),
    commit: () => now.commit(),
    applyLook: () => now.applyLook(),
    rebuild(): void {
      if (tune.get('sheepLook2.on') === second) return now.rebuild();
      second = !second;
      if (second2) second2.dispose();
      else parent.remove(now.group);
      second2 = second ? buildSheepMeshes2(parent, tune) : null;
      now = second2 ?? buildFirstMeshes(parent, tune);
    },
    woolFronts: () => now.woolFronts(),
    idAt: (object, instanceId) => now.idAt(object, instanceId),
    coatAt: (index, turn, out) => now.coatAt?.(index, turn, out) ?? null,
    woolPoints: (index, put) => now.woolPoints?.(index, put) ?? false,
    setTint: (id, colour) => now.setTint?.(id, colour),
    setHidden: (id, hidden) => now.setHidden?.(id, hidden),
  };
}

function buildFirstMeshes(parent: Object3D, tune: Tune): SheepMeshes {
  const group = new Group();
  group.name = 'sheep';
  addToScene(parent, group, { cast: true });

  const wool = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const skin = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const flat = (): ReturnType<typeof createToon> => createToon(tune, { ...PLAIN_LOOK, light: '#000000', mid: '#000000', dark: '#000000' });
  // Head, ears and legs are a few pixels each: one flat colour, like the tree trunks.
  const head = flat();
  const ear = flat();
  const leg = flat();

  let capacity = 0;
  let bodies: InstancedMesh[] = [];
  let skins: InstancedMesh | null = null;
  let heads: InstancedMesh | null = null;
  let ears: InstancedMesh | null = null;
  let legs: InstancedMesh | null = null;
  let meshes: InstancedMesh[] = [];
  let geometries: BufferGeometry[] = [];

  /** Flock order -> sheep id, and where each sheep's wool instance is. */
  let ids: readonly number[] = [];
  let slots: { variant: number; index: number }[] = [];
  let bodyIds: number[][] = [];

  const instanced = (geometry: BufferGeometry, material: Material, count: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    // The flock is always in view, and the instances move every frame: skip the culling test
    // rather than keep a bounding sphere up to date. (A ray cast works it out when it needs it,
    // see commit().)
    mesh.frustumCulled = false;
    addToScene(group, mesh, { cast: true, receive: tune.get('sheepLook.receive') });
    return mesh;
  };

  const build = (count: number): void => {
    group.clear();
    for (const mesh of meshes) mesh.dispose();
    geometries.splice(0).forEach((geometry) => geometry.dispose());
    capacity = count;
    const variants = Math.max(1, Math.round(tune.get('sheepLook.variants')));
    bodies = [];
    for (let v = 0; v < variants; v++) {
      const geometry = woolGeometry(tune, v);
      geometries.push(geometry);
      bodies.push(instanced(geometry, wool.material, capacity));
    }
    const skinShape = woolGeometry(tune, 0, skinSpec(tune));
    const headShape = headGeometry(tune.get('sheepLook.headTaper'));
    const earShape = new SphereGeometry(1, 10, 8);
    const legShape = legGeometry();
    geometries.push(skinShape, headShape, earShape, legShape);
    skins = instanced(skinShape, skin.material, capacity);
    heads = instanced(headShape, head.material, capacity);
    ears = instanced(earShape, ear.material, capacity * 2);
    legs = instanced(legShape, leg.material, capacity * 4);
    meshes = [...bodies, skins, heads, ears, legs];
  };

  const applyLook = (): void => {
    wool.set({
      light: tune.get('sheepLook.woolLight'),
      mid: tune.get('sheepLook.woolMid'),
      dark: tune.get('sheepLook.woolDark'),
      blend: tune.get('sheepLook.normalBlend'),
      // The normal of an ellipsoid: its unit position over its half sizes.
      round: [2 / tune.get('sheepLook.width'), 2 / tune.get('sheepLook.height'), 2 / tune.get('sheepLook.length')],
      crease: tune.get('sheepLook.crease'),
      inside: tune.get('sheepLook.inside'),
      insideFrom: tune.get('sheepLook.insideFrom'),
      insideTo: tune.get('sheepLook.insideTo'),
      under: tune.get('sheepLook.under'),
      underFrom: tune.get('sheepLook.underFrom'),
      underTo: tune.get('sheepLook.underTo'),
      rampSoft: tune.get('sheepLook.rampSoft'),
      rampShift: tune.get('sheepLook.rampShift'),
    });
    // The skin is shaded like the wool, as one smoother mass, in its own colours.
    skin.set({
      light: tune.get('fleece.skinLight'),
      mid: tune.get('fleece.skinMid'),
      dark: tune.get('fleece.skinDark'),
      blend: Math.min(1, tune.get('sheepLook.normalBlend') + 0.3),
      round: [2 / tune.get('sheepLook.width'), 2 / tune.get('sheepLook.height'), 2 / tune.get('sheepLook.length')],
      crease: tune.get('sheepLook.crease') * 0.5,
      under: tune.get('sheepLook.under'),
      underFrom: tune.get('sheepLook.underFrom'),
      underTo: tune.get('sheepLook.underTo'),
      rampSoft: tune.get('sheepLook.rampSoft'),
      rampShift: tune.get('sheepLook.rampShift'),
    });
    const one = (hex: string): { light: string; mid: string; dark: string } => ({ light: hex, mid: hex, dark: hex });
    head.set(one(tune.get('sheepLook.head')));
    ear.set(one(tune.get('sheepLook.ear')));
    leg.set(one(tune.get('sheepLook.leg')));
    const receive = tune.get('sheepLook.receive');
    for (const mesh of meshes) mesh.receiveShadow = receive;
  };

  const setFlock = (nextIds: readonly number[], shapes: readonly SheepShape[]): void => {
    if (nextIds.length > capacity || meshes.length === 0) build(Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, nextIds.length)))));
    ids = nextIds.slice();
    bodyIds = bodies.map(() => []);
    slots = shapes.map((shape, i) => {
      const variant = Math.min(shape.variant, bodies.length - 1);
      bodyIds[variant].push(ids[i]);
      return { variant, index: bodyIds[variant].length - 1 };
    });
    bodies.forEach((mesh, v) => {
      mesh.count = bodyIds[v].length;
    });
    skins!.count = ids.length;
    heads!.count = ids.length;
    ears!.count = ids.length * 2;
    legs!.count = ids.length * 4;
  };

  // Scratch values for write().
  const root = new Matrix4();
  const local = new Matrix4();
  const world = new Matrix4();
  const headFrame = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const direction = new Vector3();
  const q = new Quaternion();
  const q2 = new Quaternion();

  const write = (index: number, pose: SheepPose, look: SheepLook): void => {
    root.compose(position.set(pose.x, pose.y, pose.z), q.setFromAxisAngle(Y_AXIS, pose.yaw), scale.setScalar(pose.scale));
    if (pose.swingX !== 0 || pose.swingZ !== 0) {
      // Tilted about the pivot: root * T(pivot) * Rx * Rz * T(-pivot).
      q.setFromAxisAngle(X_AXIS, pose.swingX).multiply(q2.setFromAxisAngle(Z_AXIS, pose.swingZ));
      local.compose(position.set(0, pose.pivotY, 0), q, scale.setScalar(1));
      root.multiply(local).multiply(local.makeTranslation(0, -pose.pivotY, 0));
    }

    // Wool: roll about its length, then pitch (the order anim.ts uses for the hips and the neck).
    q.setFromAxisAngle(X_AXIS, pose.bodyPitch).multiply(q2.setFromAxisAngle(Z_AXIS, pose.bodyRoll));
    if (pose.flip) q.multiply(q2.setFromAxisAngle(Y_AXIS, Math.PI));
    local.compose(position.set(0, pose.bodyY, 0), q, scale.set(pose.bodySx, pose.bodySy, pose.bodySz));
    const slot = slots[index];
    bodies[slot.variant].setMatrixAt(slot.index, world.multiplyMatrices(root, local));
    // Skin: the same place and turn, its own size (the wool's turn front to back does not matter for it).
    local.compose(position.set(0, pose.bodyY, 0), q, scale.set(pose.skinSx, pose.skinSy, pose.skinSz));
    skins!.setMatrixAt(index, world.multiplyMatrices(root, local));

    // Head: turned, then pitched muzzle down.
    q.setFromAxisAngle(Y_AXIS, pose.headYaw).multiply(q2.setFromAxisAngle(X_AXIS, pose.headPitch));
    position.set(pose.headX, pose.headY, pose.headZ);
    headFrame.compose(position, q, scale.setScalar(1)).premultiply(root);
    local.makeScale(look.headWidth / 2, look.headHeight / 2, look.headLength / 2);
    heads!.setMatrixAt(index, world.multiplyMatrices(headFrame, local));

    // Ears: flat ovals at the back of the head, one each side, drooping outwards.
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      q.setFromAxisAngle(Z_AXIS, -sign * 0.6);
      position.set(sign * (look.headWidth / 2 + look.earSize * 0.35), look.headHeight * 0.22, -look.headLength * 0.28);
      local.compose(position, q, scale.set(look.earSize, look.earSize * 0.4, look.earSize * 0.7));
      ears!.setMatrixAt(index * 2 + side, world.multiplyMatrices(headFrame, local));
    }

    // Legs: from the hip to the foot.
    for (let i = 0; i < 4; i++) {
      const { hip, foot } = pose.legs[i];
      direction.set(foot[0] - hip[0], foot[1] - hip[1], foot[2] - hip[2]);
      const length = direction.length();
      if (length > 1e-6) q.setFromUnitVectors(DOWN, direction.divideScalar(length));
      else q.identity();
      local.compose(position.set(hip[0], hip[1], hip[2]), q, scale.set(look.legRadius, length, look.legRadius));
      legs!.setMatrixAt(index * 4 + i, world.multiplyMatrices(root, local));
    }
  };

  const commit = (): void => {
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      // Stale after the instances moved; InstancedMesh.raycast works it out again when it is null.
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  };

  const idAt = (object: Object3D, instanceId: number | undefined): number | null => {
    if (instanceId === undefined || instanceId < 0) return null;
    const body = bodies.indexOf(object as InstancedMesh);
    if (body >= 0) return bodyIds[body][instanceId] ?? null;
    if (object === heads || object === skins) return ids[instanceId] ?? null;
    if (object === ears) return ids[Math.floor(instanceId / 2)] ?? null;
    if (object === legs) return ids[Math.floor(instanceId / 4)] ?? null;
    return null;
  };

  const woolFronts = (): WoolFronts => {
    const halfWidth = tune.get('sheepLook.width') / 2;
    const halfHeight = tune.get('sheepLook.height') / 2;
    const neck = tune.get('sheepLook.neckHeight') * halfHeight;
    return bodies.map((mesh) => {
      // The furthest the wool reaches forward (and backward) in a tube around the line of the neck.
      const at = mesh.geometry.getAttribute('position');
      let front = 0;
      let back = 0;
      for (let i = 0; i < at.count; i++) {
        if (Math.abs(at.getX(i)) > 0.3 * halfWidth || Math.abs(at.getY(i) - neck) > 0.3 * halfHeight) continue;
        front = Math.max(front, at.getZ(i));
        back = Math.max(back, -at.getZ(i));
      }
      return [front, back] as const;
    });
  };

  applyLook();

  return {
    group,
    get meshes() {
      return meshes;
    },
    setFlock,
    write,
    commit,
    applyLook,
    rebuild(): void {
      build(Math.max(capacity, 16));
      applyLook();
    },
    woolFronts,
    idAt,
  };
}

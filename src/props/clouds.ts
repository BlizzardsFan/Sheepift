// The clouds: white lumps over the far side of the map that drift slowly to the right and,
// once off screen, come back in from the left. Made of the same puffs as the trees
// (src/props/puff.ts) and shaded by the same toon material (src/props/toon.ts).
//
// A cloud is a wide, low base puff (its body), a row of small puffs along its front underside,
// and one or more heaps on top, off to one side. Each puff in the row is a lump of its own with
// its bottom at about the same height as the others, so the underside is a run of round bulges
// with a notch between each two; the body's own underside sits behind and above them.
//
// buildCloud() and cloudPosition() are plain numbers (no three.js), so they can be unit tested.
import { BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, Mesh } from 'three';
import type { Tune } from '../config/tune';
import type { Ctx } from '../main';
import { mulberry32 } from '../world/layout';
import { sunDirection } from '../world/lights';
import { addToScene } from './add';
import { buildPuff } from './puff';
import type { PuffData, PuffSpec } from './puff';
import { createToon, PLAIN_LOOK } from './toon';

export interface CloudSpot {
  /** Middle of the base puff at time 0, metres. */
  x: number;
  y: number;
  z: number;
  /** Half width of the base puff, metres. */
  size: number;
  /** Same seed, same cloud. */
  seed: number;
}

/**
 * Where the clouds start. There is one, over the far side of the map. Its height (4.25 m) is
 * picked by screenshot at 1188 x 716 so that its soft shadow falls across the far edge of the
 * map, most of it on the washed paper; there a metre is about 23.9 pixels.
 */
export const CLOUDS: readonly CloudSpot[] = [{ x: 6.04, y: 4.25, z: -10.69, size: 2.15, seed: 21 }];

/** Everything about a cloud's shape, in numbers. */
export interface CloudShape {
  seed: number;
  /** Half size of the base puff along x, y, z, metres. */
  size: readonly [number, number, number];
  /** The base puff; `seed` and `size` of it are overwritten. */
  puff: Omit<PuffSpec, 'seed' | 'size'>;
  /** How many heaps sit on top of the base, and the first one's radius (metres; each further one is a quarter smaller). */
  heaps: number;
  heapSize: number;
  /** Clumps in each heap. */
  heapClumps: number;
  /** Middle of the first heap: this far out from the middle along x, as a share of the base's half width (+ = to the right), and this far up, as a share of the base's half height. */
  heapShift: number;
  heapLift: number;
  /**
   * The row under the front of the base: how many puffs, the clumps in each, the radius of the
   * middle ones (share of the base's half width; they get smaller towards the ends), their half
   * height and half depth over that radius, how far out the row reaches (the end balls' centres are
   * (baseSpread - baseSize) * (1 - 1 / base) half widths from the middle), how far
   * each one moves forward / back (share of the half width; a third of it up / down), where their
   * bottoms are (share of the base's half height, -1 = the base's bottom) and how far forward the
   * row is (share of the base's half depth, + = towards the camera).
   */
  base: number;
  baseClumps: number;
  baseSize: number;
  baseHigh: number;
  baseDeep: number;
  baseSpread: number;
  baseJitter: number;
  baseDrop: number;
  baseForward: number;
  /** The underside: below `floor` (share of the base's half height, -1 = its bottom) the cloud is squashed to `flat` of its height. 1 = no change. */
  floor: number;
  flat: number;
}

/** A cloud as plain arrays, the same layout as a puff. `units` is relative to the whole cloud's bounding box. */
export type CloudData = PuffData;

/** The squash of the underside, as a function of the height above the floor `u`: the new height and the slope there. */
function squash(u: number, flat: number, band: number): [number, number] {
  // The slope runs from `flat` (below -band) to 1 (above +band) in a straight line, so the surface has no kink.
  // f(u) = u + (1 - flat) * Q(u), Q = the integral of the missing slope from u up to +band:
  // (band - u)^2 / (4 band) inside the bend, -u below it (where f = flat * u).
  if (u >= band) return [u, 1];
  if (u <= -band) return [flat * u, flat];
  const q = ((band - u) * (band - u)) / (4 * band);
  return [u + (1 - flat) * q, 1 - (1 - flat) * ((band - u) / (2 * band))];
}

/** Same shape, same cloud, bit for bit. */
export function buildCloud(shape: CloudShape): CloudData {
  const rand = mulberry32(shape.seed * 7919 + 1);
  const [sx, sy, sz] = shape.size;
  const parts: { data: PuffData; at: [number, number, number] }[] = [];
  parts.push({ data: buildPuff({ ...shape.puff, seed: shape.seed, size: shape.size }), at: [0, 0, 0] });

  // The row (u = (k + 0.5) / n - 0.5, radius times
  // sqrt(1 - 1.4 |u|) so the ends are smaller). The bottoms are level up to the jitter, so a
  // smaller ball sits higher, like stones on a floor; the balls are not squashed into one surface.
  const n = Math.max(0, Math.round(shape.base));
  const ballR = shape.baseSize * sx;
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : (k + 0.5) / n - 0.5;
    const r = ballR * (0.85 + 0.3 * rand()) * Math.sqrt(Math.max(0.2, 1 - 1.4 * Math.abs(u)));
    const ry = r * shape.baseHigh;
    const x = u * 2 * Math.max(0, sx * shape.baseSpread - ballR);
    const y = sy * shape.baseDrop + ry + ((rand() - 0.5) * 2 * shape.baseJitter * sx) / 3;
    const z = sz * shape.baseForward + (rand() - 0.5) * 2 * shape.baseJitter * sx;
    const data = buildPuff({ ...shape.puff, seed: shape.seed * 13 + k + 101, count: shape.baseClumps, size: [r, ry, r * shape.baseDeep] });
    parts.push({ data, at: [x, y, z] });
  }

  const heaps = Math.max(0, Math.round(shape.heaps));
  for (let i = 0; i < heaps; i++) {
    const r = shape.heapSize * Math.pow(0.75, i);
    // Each further heap sits nearer the middle and a little lower, so they step down to the far side.
    const x = sx * shape.heapShift * (1 - 0.55 * i);
    const y = sy * shape.heapLift * (1 - 0.25 * i);
    const z = sz * (rand() - 0.5) * 0.5;
    const data = buildPuff({
      ...shape.puff,
      seed: shape.seed * 31 + i + 1,
      count: shape.heapClumps,
      size: [r, r, r],
    });
    parts.push({ data, at: [x, y, z] });
  }

  let vertexCount = 0;
  let indexCount = 0;
  for (const p of parts) {
    vertexCount += p.data.vertexCount;
    indexCount += p.data.indices.length;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const centers = new Float32Array(vertexCount * 3);
  const creases = new Float32Array(vertexCount);
  const units = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(indexCount);
  const radii: number[] = [];

  const floorY = shape.floor * sy;
  const flat = Math.min(1, Math.max(0.05, shape.flat));
  // The bend from squashed to not squashed is spread over this height.
  const band = Math.max(1e-3, 0.25 * sy);

  let v0 = 0;
  let i0 = 0;
  for (const { data, at } of parts) {
    for (let v = 0; v < data.vertexCount; v++) {
      const o = v * 3;
      const t = (v0 + v) * 3;
      const [y, slope] = squash(data.positions[o + 1] + at[1] - floorY, flat, band);
      positions[t] = data.positions[o] + at[0];
      positions[t + 1] = floorY + y;
      positions[t + 2] = data.positions[o + 2] + at[2];
      // Squashing y by `slope` turns a normal's y by 1 / slope (inverse transpose).
      let nx = data.normals[o];
      let ny = data.normals[o + 1] / slope;
      let nz = data.normals[o + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      normals[t] = nx;
      normals[t + 1] = ny;
      normals[t + 2] = nz;
      centers[t] = data.centers[o] + at[0];
      centers[t + 1] = data.centers[o + 1] + at[1];
      centers[t + 2] = data.centers[o + 2] + at[2];
      creases[v0 + v] = data.creases[v];
    }
    for (let k = 0; k < data.indices.length; k++) indices[i0 + k] = data.indices[k] + v0;
    radii.push(...data.clumpRadii);
    v0 += data.vertexCount;
    i0 += data.indices.length;
  }

  // units: position in the cloud's bounding box, -1 .. 1 on each axis.
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < vertexCount; v++) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], positions[v * 3 + a]);
      hi[a] = Math.max(hi[a], positions[v * 3 + a]);
    }
  }
  const mid = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
  const half = [0, 1, 2].map((a) => Math.max(1e-6, (hi[a] - lo[a]) / 2));
  for (let v = 0; v < vertexCount; v++) {
    for (let a = 0; a < 3; a++) units[v * 3 + a] = (positions[v * 3 + a] - mid[a]) / half[a];
  }

  return { positions, normals, centers, creases, units, indices, vertexCount, clumpRadii: Float32Array.from(radii) };
}

/** Half size of the cloud's bounding box, from its `units` (for the whole-cloud normal of the toon material). */
export function cloudHalfSize(data: CloudData): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < data.vertexCount; v++) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], data.positions[v * 3 + a]);
      hi[a] = Math.max(hi[a], data.positions[v * 3 + a]);
    }
  }
  return [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
}

export function cloudGeometry(data: CloudData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('puffCenter', new BufferAttribute(data.centers, 3));
  geometry.setAttribute('puffCrease', new BufferAttribute(data.creases, 1));
  geometry.setAttribute('puffUnit', new BufferAttribute(data.units, 3));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

export interface Drift {
  /** Metres a second. */
  speed: number;
  /** Degrees: 0 = to the right on screen (+x), 90 = towards the camera (+z); as tune `light.azimuth`. */
  heading: number;
  /** The cloud goes from `from` to `to` metres along the heading (measured from the middle of the map), then starts again at `from`. */
  from: number;
  to: number;
}

type Vec3 = [number, number, number];

/** A plane of the camera's view: a point p is on the visible side when n . p + c >= 0. */
export interface ViewPlane {
  n: Vec3;
  c: number;
}

/**
 * Where a cloud has to wrap so that it is never seen doing it: `from` / `to` along the heading
 * (as Drift) at which both the cloud and its shadow on the ground are wholly outside the view,
 * plus `margin` metres. `planes` are the camera's side planes (left, right, top, bottom; near and
 * far do not matter up here). The cloud is taken as a ball of radius `reach` around its spot,
 * and so is its shadow, `spot.y` along `sun` (unit, towards the sun) down on the ground (left out
 * with `shadow` false: a cloud that throws none). Plain numbers: the same view gives the same range.
 */
export function wrapRange(spot: CloudSpot, heading: number, planes: readonly ViewPlane[], sun: Vec3, reach: number, margin: number, shadow = true): { from: number; to: number } {
  const h = (heading * Math.PI) / 180;
  const d: Vec3 = [Math.cos(h), 0, Math.sin(h)];
  const start = spot.x * d[0] + spot.z * d[2];
  const k = spot.y / Math.max(1e-3, sun[1]);
  const balls: Vec3[] = [[spot.x, spot.y, spot.z]];
  if (shadow) balls.push([spot.x - sun[0] * k, 0, spot.z - sun[2] * k]);
  // Along the heading a ball is in view between lo and hi: past lo it is inside every plane that
  // it moves into, before hi inside every plane it moves out of (by more than its radius).
  let from = start;
  let to = start;
  for (const p of balls) {
    let lo = -Infinity;
    let hi = Infinity;
    for (const { n, c } of planes) {
      const along = n[0] * d[0] + n[2] * d[2];
      const at = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] + c;
      if (Math.abs(along) < 1e-9) continue;
      const edge = start + (-reach - at) / along;
      if (along > 0) lo = Math.max(lo, edge);
      else hi = Math.min(hi, edge);
    }
    if (Number.isFinite(lo)) from = Math.min(from, lo);
    if (Number.isFinite(hi)) to = Math.max(to, hi);
  }
  return { from: from - margin, to: to + margin };
}

/** Where a cloud is at time `now` (seconds): its spot moved along the heading, wrapped. Same time, same place. */
export function cloudPosition(spot: CloudSpot, now: number, drift: Drift): [number, number, number] {
  const h = (drift.heading * Math.PI) / 180;
  const dx = Math.cos(h);
  const dz = Math.sin(h);
  const length = Math.max(1e-3, drift.to - drift.from);
  const start = spot.x * dx + spot.z * dz;
  const along = start + drift.speed * now;
  const wrapped = ((((along - drift.from) % length) + length) % length) + drift.from;
  const move = wrapped - start;
  return [spot.x + dx * move, spot.y, spot.z + dz * move];
}

/** A cloud's shape from the shared settings in tune `cloud.*`. */
export function cloudShape(tune: Tune, spot: CloudSpot): CloudShape {
  const s = spot.size;
  return {
    seed: spot.seed,
    size: [s, s * tune.get('cloud.high'), s * tune.get('cloud.deep')],
    puff: {
      count: tune.get('cloud.clumps'),
      core: tune.get('cloud.core'),
      bigCount: tune.get('cloud.bigClumps'),
      bigSize: tune.get('cloud.bigSize'),
      lobeMin: tune.get('cloud.lobeMin'),
      lobeMax: tune.get('cloud.lobeMax'),
      sink: tune.get('cloud.sink'),
      chain: tune.get('cloud.chain'),
      lobeScale: [1, 1, 1],
      bump: tune.get('cloud.bump'),
      detail: tune.get('cloud.detail'),
      fillet: tune.get('cloud.fillet'),
      creaseWidth: tune.get('cloud.creaseWidth'),
    },
    heaps: tune.get('cloud.heaps'),
    heapSize: s * tune.get('cloud.heapSize'),
    heapClumps: tune.get('cloud.heapClumps'),
    heapShift: tune.get('cloud.heapShift'),
    heapLift: tune.get('cloud.heapLift'),
    base: tune.get('cloud.base'),
    baseClumps: tune.get('cloud.baseClumps'),
    baseSize: tune.get('cloud.baseSize'),
    baseHigh: tune.get('cloud.baseHigh'),
    baseDeep: tune.get('cloud.baseDeep'),
    baseSpread: tune.get('cloud.baseSpread'),
    baseJitter: tune.get('cloud.baseJitter'),
    baseDrop: tune.get('cloud.baseDrop'),
    baseForward: tune.get('cloud.baseForward'),
    floor: tune.get('cloud.floor'),
    flat: tune.get('cloud.flat'),
  };
}

/** Changing one of these means the clouds are built again; every other `cloud.*` value is a uniform or read each frame. */
const SHAPE_KEYS: ReadonlySet<string> = new Set(
  [
    'cast', 'high', 'deep', 'clumps', 'core', 'bigClumps', 'bigSize', 'lobeMin', 'lobeMax', 'sink', 'chain', 'bump', 'detail', 'fillet',
    'creaseWidth', 'heaps', 'heapSize', 'heapClumps', 'heapShift', 'heapLift', 'base', 'baseClumps', 'baseSize', 'baseHigh',
    'baseDeep', 'baseSpread', 'baseJitter', 'baseDrop', 'baseForward', 'floor', 'flat',
  ].map((key) => `cloud.${key}`),
);

/** What a set of clouds may have of its own (the rest of cloud.* is shared by all of them). */
type OwnKey = 'light' | 'mid' | 'dark' | 'speed' | 'scale' | 'wide' | 'tall';

/**
 * Clouds that are not the meadow's: the same lumps, drift and shading, over another ground. They
 * throw no shadow and wrap as soon as they are out of the view themselves.
 */
export interface CloudSet {
  /** The group's name in the scene. */
  name: string;
  /** Where they start; asked again when one of `follow` changes. */
  spots(): readonly CloudSpot[];
  /** The tune path read in place of cloud.<key>, for each key given. */
  own: Partial<Record<OwnKey, string>>;
  /** The tune paths `spots` reads. */
  follow: readonly string[];
}

/**
 * The clouds of CLOUDS, moved every tick by ctx.time. Whether they throw a shadow is tune
 * `cloud.cast`. With `set`: that set's clouds instead (another group beside the meadow's).
 */
export function buildClouds({ scene, camera, tune, time }: Ctx, set?: CloudSet): Group {
  const root = new Group();
  root.name = set ? set.name : 'clouds';
  const read = tune.get as (path: string) => unknown;
  const at = <T>(key: OwnKey): T => read(set?.own[key] ?? `cloud.${key}`) as T;
  const casts = (): boolean => !set && tune.get('cloud.cast');
  let spots = set ? set.spots() : CLOUDS;
  const toon = createToon(tune, { ...PLAIN_LOOK, light: at<string>('light'), mid: at<string>('mid'), dark: at<string>('dark') });
  let halves: [number, number, number][] = [];
  const frustum = new Frustum();
  const viewProjection = new Matrix4();

  const applyLook = (): void => {
    // The whole-cloud normal is that of its bounding ellipsoid (only the ratio matters; one material
    // for all, so the first cloud's), tipped up by `upright`: seen from above, the top and the far
    // side of a cloud stay in the sun and only the underside is shaded.
    const h = halves[0] ?? [1, 1, 1];
    const upright = tune.get('cloud.upright');
    toon.set({
      light: at<string>('light'),
      mid: at<string>('mid'),
      dark: at<string>('dark'),
      blend: tune.get('cloud.normalBlend'),
      round: [1 / h[0], upright / h[1], 1 / h[2]],
      crease: tune.get('cloud.crease'),
      rampSoft: tune.get('cloud.rampSoft'),
      rampShift: tune.get('cloud.rampShift'),
      under: tune.get('cloud.under'),
      underFrom: tune.get('cloud.underFrom'),
      underTo: tune.get('cloud.underTo'),
    });
  };

  const place = (now: number): void => {
    const heading = tune.get('cloud.heading');
    const scale = at<number>('scale');
    // (spread out and pressed down, a cloud turns into a bank of smoke; both 1 = as it was made)
    const wide = at<number>('wide');
    const tall = at<number>('tall');
    // (over a bigger ground seen from further off it is bigger and higher: root.userData.over, 0 .. 1,
    // is how far that has gone; whoever makes the ground bigger sets it. 0 = as it was made)
    const over = Number(root.userData.over) || 0;
    const grown = 1 + (tune.get('cloud.overScale') - 1) * over;
    const lift = tune.get('cloud.overLift') * over;
    // The view as it is now (installCamera has followed a new window shape before this tick).
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const planes: ViewPlane[] = frustum.planes.slice(0, 4).map((p) => ({ n: [p.normal.x, p.normal.y, p.normal.z], c: p.constant }));
    const sun = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    root.children.forEach((child, i) => {
      const mesh = child as Mesh;
      // The cloud's farthest point from its spot: around the geometry's bounding sphere.
      const ball = mesh.geometry.boundingSphere!;
      const reach = (ball.center.length() + ball.radius) * scale * grown * Math.max(1, wide, tall);
      const spot = lift === 0 ? spots[i] : { ...spots[i], y: spots[i].y + lift };
      const range = wrapRange(spot, heading, planes, sun, reach, tune.get('cloud.wrapMargin'), !set);
      const drift: Drift = { speed: at<number>('speed'), heading, ...range };
      const [x, y, z] = cloudPosition(spot, now, drift);
      mesh.position.set(x, y, z);
      mesh.scale.set(scale * grown * wide, scale * grown * tall, scale * grown * wide);
      // (up there its shadow would fall far off and be cut short where the painted shadows end:
      // it throws none once it has begun to rise)
      mesh.castShadow = casts() && over === 0;
    });
  };

  const applyShape = (): void => {
    root.children.forEach((child) => (child as Mesh).geometry.dispose());
    root.clear();
    halves = [];
    if (set) spots = set.spots();
    for (const spot of spots) {
      const data = buildCloud(cloudShape(tune, spot));
      halves.push(cloudHalfSize(data));
      const mesh = new Mesh(cloudGeometry(data), toon.material);
      mesh.name = `cloud-${spot.seed}`;
      addToScene(root, mesh, { cast: casts() });
    }
  };

  addToScene(scene, root, { cast: casts() });
  applyShape();
  applyLook();
  place(time.now);
  time.onTick((_dt, now) => place(now));
  tune.onChange((path) => {
    const laid = set !== undefined && set.follow.includes(path);
    if (!path.startsWith('cloud.') && !laid && !(set && Object.values(set.own).includes(path))) return;
    if (SHAPE_KEYS.has(path) || laid) applyShape();
    applyLook();
    place(time.now);
  });

  return root;
}

import { counterScale } from '../hud/layout';
import { TAG } from '../hud/parts';
import type { Ctx } from '../main';
import { stripScale } from '../shop/fit';
import { MAP_HEIGHT } from './layout';
import { groundPad, readMapShape } from './params';

/**
 * The far plane is this many metres past the far corner of the map: the farm stands behind the
 * map's far edge, and the soil and shadows on the paper round it must not be cut off in a
 * straight line where the far plane meets the ground.
 */
export const FAR_BEYOND = 15;

export interface CameraFitInput {
  /** Half size of the map, metres. */
  halfW: number;
  halfD: number;
  /** Extra ground around the map (the ragged edge) that near / far must also cover, metres. */
  pad: number;
  /** Height above the ground that near / far must cover, metres. */
  height: number;
  /** How far the camera looks down from the horizon, degrees. */
  pitchDeg: number;
  /** Vertical field of view, degrees. */
  fovDeg: number;
  /** Window width / height. */
  aspect: number;
  /** Free border left and right, as a fraction of half the picture width (0 = the map touches the sides). */
  marginX: number;
  /** Free border top and bottom, as a fraction of half the picture height. */
  marginY: number;
  /** The camera aims at (0, 0, lookZ): positive moves the map up in the picture. */
  lookZ: number;
}

export interface CameraFit {
  /** Camera to aim point, metres. */
  distance: number;
  position: [number, number, number];
  target: [number, number, number];
  near: number;
  far: number;
}

/**
 * Where a fixed tilted camera must stand so that the whole map is in the picture for this
 * window shape. For each map corner and each picture side, the camera has to be at least
 * |offset| / ((1 - margin) * tan(half fov)) away, minus how far the corner lies beyond the aim
 * point; the distance is the largest of those. (The usual "frame an object" formula, applied
 * per corner because the map is seen at an angle.)
 */
export function fitCamera(i: CameraFitInput): CameraFit {
  const pitch = (i.pitchDeg * Math.PI) / 180;
  const ty = Math.tan((i.fovDeg * Math.PI) / 360);
  const tx = ty * i.aspect;
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  // Camera axes: right = (1, 0, 0), up = (0, cos, -sin), forward = (0, -sin, -cos).
  const along = (y: number, z: number): number => -sin * y - cos * (z - i.lookZ);
  const upward = (y: number, z: number): number => cos * y - sin * (z - i.lookZ);

  let distance = 0;
  for (const z of [-i.halfD, i.halfD]) {
    const depth = along(0, z);
    const byX = i.halfW / ((1 - i.marginX) * tx) - depth;
    const byY = Math.abs(upward(0, z)) / ((1 - i.marginY) * ty) - depth;
    distance = Math.max(distance, byX, byY);
  }

  let near = Infinity;
  let far = -Infinity;
  for (const y of [0, i.height]) {
    for (const z of [-i.halfD - i.pad, i.halfD + i.pad]) {
      const depth = distance + along(y, z);
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
  }

  return {
    distance,
    position: [0, distance * sin, i.lookZ + distance * cos],
    target: [0, 0, i.lookZ],
    near: Math.max(0.5, near - 0.5),
    far: far + FAR_BEYOND,
  };
}

/** The free band the map is framed in, top and bottom, as y in the picture (-1 = bottom, 1 = top). */
export interface CameraBand {
  top: number;
  bottom: number;
}

/** Where a point is in the picture of a camera at `distance` aimed at (0, 0, lookZ): x, y in -1..1, and its depth. */
function picture(i: CameraFitInput, distance: number, lookZ: number, p: [number, number, number]): [number, number, number] {
  const pitch = (i.pitchDeg * Math.PI) / 180;
  const ty = Math.tan((i.fovDeg * Math.PI) / 360);
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  const ry = p[1] - distance * sin;
  const rz = p[2] - lookZ - distance * cos;
  const depth = -sin * ry - cos * rz;
  return [p[0] / (depth * ty * i.aspect), (cos * ry - sin * rz) / (depth * ty), depth];
}

/**
 * For a narrow window: the map as big as fits across (marginX at the sides, as fitCamera) and
 * between `band.bottom` and `band.top` (the shop strip and the counter), with its middle in the
 * middle of the band, so the free paper above and below it is even. Same pitch and field of
 * view as fitCamera; only how far away the camera is and where it aims change.
 */
export function fitCameraInBand(i: CameraFitInput, band: CameraBand): CameraFit {
  const mid = (band.top + band.bottom) / 2;
  const near: [number, number, number] = [0, 0, i.halfD];
  const far: [number, number, number] = [0, 0, -i.halfD];
  /** The aim that puts the map's middle (half way between its near and far edge) in the middle of the band. */
  const cosPitch = Math.cos((i.pitchDeg * Math.PI) / 180);
  const search = (distance: number, from: number, to: number): number => {
    let lo = from;
    let hi = to;
    for (let k = 0; k < 60; k++) {
      const z = (lo + hi) / 2;
      const y = (picture(i, distance, z, near)[1] + picture(i, distance, z, far)[1]) / 2;
      // Aiming further forward moves the map up in the picture.
      if (y < mid) lo = z;
      else hi = z;
    }
    return (lo + hi) / 2;
  };
  const aimFor = (distance: number): number => {
    const reach = 10 * (i.halfD + i.halfW);
    const aim = search(distance, -reach, reach);
    // Aimed at or behind halfD - distance / cos(pitch), the near edge is behind the camera and
    // its place in the picture flips over, which leads the search astray (a big map then ended
    // up far too small). Then search again, only where the near edge is in front of the camera.
    const back = i.halfD - distance / cosPitch;
    return aim > back ? aim : search(distance, Math.max(-reach, back), reach);
  };
  const fits = (distance: number): boolean => {
    const lookZ = aimFor(distance);
    for (const z of [-i.halfD, i.halfD]) {
      for (const x of [-i.halfW, i.halfW]) {
        const [px, , depth] = picture(i, distance, lookZ, [x, 0, z]);
        if (depth <= 0 || Math.abs(px) > 1 - i.marginX) return false;
      }
    }
    return picture(i, distance, lookZ, far)[1] <= band.top && picture(i, distance, lookZ, near)[1] >= band.bottom;
  };
  let lo = 0.5;
  let hi = 4000;
  for (let k = 0; k < 60; k++) {
    const d = (lo + hi) / 2;
    if (fits(d)) hi = d;
    else lo = d;
  }
  const distance = hi;
  const lookZ = aimFor(distance);
  const sin = Math.sin((i.pitchDeg * Math.PI) / 180);
  const cos = Math.cos((i.pitchDeg * Math.PI) / 180);
  let nearest = Infinity;
  let farthest = -Infinity;
  for (const y of [0, i.height]) {
    for (const z of [-i.halfD - i.pad, i.halfD + i.pad]) {
      const depth = picture(i, distance, lookZ, [0, y, z])[2];
      nearest = Math.min(nearest, depth);
      farthest = Math.max(farthest, depth);
    }
  }
  return {
    distance,
    position: [0, distance * sin, lookZ + distance * cos],
    target: [0, 0, lookZ],
    near: Math.max(0.5, nearest - 0.5),
    far: farthest + FAR_BEYOND,
  };
}

/**
 * How much of the narrow-window framing to use: 0 for windows `wideFrom` wide for their height
 * or wider (the picture is fitCamera's, exactly), 1 at `narrowTo` and narrower, smooth between.
 */
export function narrowShare(aspect: number, wideFrom: number, narrowTo: number): number {
  if (aspect >= wideFrom) return 0;
  if (aspect <= narrowTo || wideFrom <= narrowTo) return 1;
  const t = (wideFrom - aspect) / (wideFrom - narrowTo);
  return t * t * (3 - 2 * t);
}

/** Two fits mixed: share 0 = `a`, 1 = `b` (both look the same way, so the mix does too). */
export function mixFits(a: CameraFit, b: CameraFit, share: number): CameraFit {
  if (share <= 0) return a;
  const m = (x: number, y: number): number => x + (y - x) * share;
  return {
    distance: m(a.distance, b.distance),
    position: [m(a.position[0], b.position[0]), m(a.position[1], b.position[1]), m(a.position[2], b.position[2])],
    target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
    near: Math.min(a.near, b.near),
    far: Math.max(a.far, b.far),
  };
}

/**
 * The same camera stood `f` times as far from its aim, along its line of sight (the aim, the pitch
 * and the field of view stay). At 1 it is `fit` itself, untouched.
 */
export function standBack(fit: CameraFit, f: number): CameraFit {
  if (f === 1) return fit;
  const t = fit.target;
  const p = fit.position;
  const more = (f - 1) * fit.distance;
  return {
    distance: fit.distance * f,
    position: [t[0] + (p[0] - t[0]) * f, t[1] + (p[1] - t[1]) * f, t[2] + (p[2] - t[2]) * f],
    target: [t[0], t[1], t[2]],
    near: Math.max(0.5, fit.near + more),
    far: fit.far + Math.max(0, more),
  };
}

/** Which level's levelCam value stands this page's fixed camera back (null: none, it is the fit's own). */
export type CamLevel = 'level1' | 'level2';

/**
 * How the fixed camera frames a map `width` x `depth` m in a window of this shape and size (CSS px):
 * what installCamera puts it at, before any levelCam. Also how far off the first level's camera
 * is, for comparing (the level switch, src/dev/level-switch.ts).
 */
export function fitMap(tune: Ctx['tune'], aspect: number, viewW: number, viewH: number, width: number, depth: number): { fit: CameraFit; fov: number } {
  // The lens look (?variant=lens=on) frames the map closer with its own numbers.
  const lens = tune.get('lens.on');
  const input: CameraFitInput = {
    halfW: width / 2,
    halfD: depth / 2,
    pad: groundPad(tune),
    height: MAP_HEIGHT,
    pitchDeg: lens ? tune.get('lens.pitch') : tune.get('camera.pitch'),
    fovDeg: lens ? tune.get('lens.fov') : tune.get('camera.fov'),
    aspect,
    marginX: lens ? tune.get('lens.marginX') : tune.get('camera.marginX'),
    marginY: tune.get('camera.marginY'),
    lookZ: tune.get('camera.lookZ'),
  };
  /** The top edge of the shop strip, CSS pixels from the top of the window. */
  const stripTop = (): number => viewH - (tune.get('shop.y') + tune.get('shop.slot') / 2) * stripScale(viewW, viewH, tune);
  let fit = fitCamera(input);
  // The lens look: as big as fits across (lens.marginX) and between lens.farTop (the map's far
  // edge; the things behind it may be cut off by the top of the window) and the shop strip.
  if (lens) {
    const bottom = stripTop() - tune.get('lens.stripGap');
    const band = { top: 1 - 2 * tune.get('lens.farTop'), bottom: 1 - (2 * bottom) / viewH };
    if (band.top > band.bottom) fit = fitCameraInBand(input, band);
  }
  // A narrow (upright) window: the map fills the width and sits in the middle of the free band
  // between the counter (top) and the shop strip (bottom), rather than small in the middle.
  const share = narrowShare(aspect, tune.get('camera.wideFrom'), tune.get('camera.narrowTo'));
  if (share > 0) {
    const counter = counterScale(viewW, viewH, tune.get('counter.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const top = (tune.get('counter.y') + tune.get('counter.height') / TAG.bodyHeight / 2) * counter + tune.get('camera.narrowGap');
    const bottom = stripTop() - tune.get('camera.narrowGap');
    const band = { top: 1 - (2 * top) / viewH, bottom: 1 - (2 * bottom) / viewH };
    const narrowMarginX = lens ? tune.get('lens.narrowMarginX') : tune.get('camera.narrowMarginX');
    if (band.top > band.bottom) fit = mixFits(fit, fitCameraInBand({ ...input, marginX: narrowMarginX }, band), share);
  }
  return { fit, fov: input.fovDeg };
}

/** The first value a tune number had, before the saved ones and a level's own (its current value if it has none). */
function firstValue(tune: Ctx['tune'], path: 'world.width' | 'world.depth'): number {
  // (the first values never change: looked up in the whole list once, not on every change)
  let firsts = FIRSTS.get(tune.all);
  if (!firsts) FIRSTS.set(tune.all, (firsts = new Map()));
  if (!firsts.has(path)) {
    const item = tune.all().find((i) => i.path === path);
    firsts.set(path, typeof item?.default === 'number' ? item.default : null);
  }
  return firsts.get(path) ?? tune.get(path);
}
/** Each tune's first values, by its list (the same function however the tune is wrapped). */
const FIRSTS = new WeakMap<object, Map<string, number | null>>();

/** How far off the fixed camera stands for the first level's map (world.width / depth as first given) in this window, m. */
export function firstDistance(tune: Ctx['tune'], aspect: number, viewW: number, viewH: number): number {
  return fitMap(tune, aspect, viewW, viewH, firstValue(tune, 'world.width'), firstValue(tune, 'world.depth')).fit.distance;
}

/**
 * Where the fixed camera stands for this page's map and level (null: the older game, the map's
 * own framing). The second level stands levelCam.level2Own times as far off as the first level's
 * camera in the same window (0: its own framing of the whole map), along its own line of sight;
 * then levelCam.<level> stands it further back still (1 = not).
 */
export function levelFit(tune: Ctx['tune'], level: CamLevel | null, aspect: number, viewW: number, viewH: number): { fit: CameraFit; fov: number } {
  const shape = readMapShape(tune);
  const framed = fitMap(tune, aspect, viewW, viewH, shape.width, shape.depth);
  if (!level) return framed;
  let fit = framed.fit;
  const times = level === 'level2' ? tune.get('levelCam.level2Own') : 0;
  if (times > 0) fit = standBack(fit, (times * firstDistance(tune, aspect, viewW, viewH)) / fit.distance);
  return { fit: standBack(fit, tune.get(`levelCam.${level}`)), fov: framed.fov };
}

/**
 * The fixed tilted camera. No controls: the picture only changes with the window shape and tune.
 * `level`: on the first and second level's pages, where levelFit puts it.
 */
export function installCamera({ camera, renderer, time, tune }: Ctx, level: CamLevel | null = null): void {
  let aspect = 0;
  // (worked out again only when something it read has changed, or the window. A tune change that
  // changes nothing it reads leaves the camera alone: the sun turning, as on the way into the second
  // level, changes several numbers every frame, and the camera there is being moved by the way in)
  let last: { key: string; read: [string, unknown][]; framed: ReturnType<typeof levelFit> } | null = null;
  const fitNow = (viewW: number, viewH: number): ReturnType<typeof levelFit> => {
    const key = `${camera.aspect};${viewW};${viewH}`;
    if (last && last.key === key && last.read.every(([path, v]) => (tune.get as (p: string) => unknown)(path) === v)) return last.framed;
    const read = new Map<string, unknown>();
    const watched = new Proxy(tune, {
      get(t, name) {
        if (name === 'get') return (path: string) => {
          const v = (t.get as (p: string) => unknown)(path);
          read.set(path, v);
          return v;
        };
        return Reflect.get(t, name) as unknown;
      },
    });
    const framed = levelFit(watched, level, camera.aspect, viewW, viewH);
    last = { key, read: [...read], framed };
    return framed;
  };
  const apply = (always: boolean): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const before = last;
    const framed = fitNow(viewW, viewH);
    if (!always && last === before) return;
    const fit = framed.fit;
    aspect = camera.aspect;
    camera.fov = framed.fov;
    camera.near = fit.near;
    camera.far = fit.far;
    camera.position.set(...fit.position);
    camera.lookAt(...fit.target);
    camera.updateProjectionMatrix();
  };
  apply(true);
  tune.onChange(() => apply(false));
  // main.ts changes camera.aspect on a window resize; follow it before the next draw.
  let size = '';
  time.onTick(() => {
    // In a narrow window (and with the lens look) the framing also follows the size (the counter and strip scale with it).
    const canvas = renderer.domElement;
    const now = `${canvas.clientWidth}x${canvas.clientHeight}`;
    const narrow = camera.aspect < tune.get('camera.wideFrom') || tune.get('lens.on');
    if (camera.aspect !== aspect || (narrow && now !== size)) apply(true);
    size = now;
  });
}

// A clear sun (tune `sun`, ?variant=sun=on). While it is on:
//   - its direction and the strength of the seen cloud's shadow are laid over light.azimuth /
//     light.elevation / shadow.highStrength, so everything that already follows the sun (three's
//     light, the toon shading, the shadow layer, the farm's soft shadows, the cloud's wrap) turns
//     with it; off puts those keys back to their defaults (as palette.ts does for look=soft);
//   - the shadow layer (shade.ts) gets big soft cloud shadows that drift over the map, laid out
//     here as plain numbers (cloudLobes), and grass and soil take one colour in the sun and
//     another in the shade (glsl/shade.ts sunLookGlsl).
// Off, nothing here is read and the picture is the sun-off one, pixel for pixel.
import { Vector4 } from 'three';
import type { Texture } from 'three';
import type { Tune } from '../config/tune';
import { mulberry32 } from './layout';

/** Which key each sun value is laid over. */
export const LAID_OVER = [
  ['sun.azimuth', 'light.azimuth'],
  ['sun.elevation', 'light.elevation'],
  ['sun.highStrength', 'shadow.highStrength'],
  ['sun.shadowSoft', 'shadow.soft'],
  ['sun.shadowStretch', 'shadow.stretch'],
] as const;

/** True when the sun look is on. */
export function sunOn(tune: Tune): boolean {
  return tune.get('sun.on') === true;
}

/** Follow sun.on (and the laid-over values while it is on) from now on, and apply it once now. */
export function installSun(tune: Tune): void {
  let busy = false;
  const apply = (): void => {
    busy = true;
    const on = sunOn(tune);
    for (const [from, to] of LAID_OVER) {
      if (on) (tune.set as (p: string, v: unknown) => void)(to, tune.get(from));
      else tune.reset(to);
    }
    busy = false;
  };
  let was = sunOn(tune);
  if (was) apply();
  tune.onChange((path) => {
    if (busy || !path.startsWith('sun.')) return;
    const on = sunOn(tune);
    if (path === 'sun.on' ? on !== was : on && LAID_OVER.some(([from]) => from === path)) apply();
    was = on;
  });
}

/** Most clouds, lobes per cloud, and so the length of the lobe array the shader takes. */
export const CLOUD_MAX = 4;
export const CLOUD_PARTS = 5;
export const CLOUD_LOBES = CLOUD_MAX * CLOUD_PARTS;

export interface CloudShadeSpec {
  /** How many clouds (0 .. CLOUD_MAX). */
  count: number;
  /** Radius of the biggest, metres; each next one is `shrink` times the one before. */
  size: number;
  shrink: number;
  /** How much longer a cloud is along its drift than across it. */
  stretch: number;
  /** How far the lobes lie from a cloud's middle, in its radii. */
  spread: number;
  /** Radius of a lobe, as a share of its cloud's radius (it varies a little from lobe to lobe). */
  lobe: number;
  /** Metres a second, along `heading` (degrees: 0 = +x, 90 = +z, as light.azimuth). */
  speed: number;
  heading: number;
  seed: number;
  /** Half size of the ground the clouds cross (map + its ragged edge), metres. */
  halfW: number;
  halfD: number;
  /** Extra room past a cloud's last lobe before it may wrap round (its soft edge and its warp), metres. */
  margin: number;
}

/** The way the clouds move and the way across it. */
function axes(heading: number): { along: [number, number]; across: [number, number] } {
  const h = (heading * Math.PI) / 180;
  return { along: [Math.cos(h), Math.sin(h)], across: [-Math.sin(h), Math.cos(h)] };
}

/** How far from its middle, along its drift, a cloud of radius r can reach (its farthest lobe's edge). */
export function cloudReach(spec: CloudShadeSpec, r: number): number {
  return r * (spec.spread + spec.lobe * 1.2) * Math.max(1, spec.stretch);
}

/** The stretch along the heading a cloud of radius r wraps over: wholly off the ground at both ends. */
export function cloudSpan(spec: CloudShadeSpec, r: number): number {
  const { along } = axes(spec.heading);
  const extent = spec.halfW * Math.abs(along[0]) + spec.halfD * Math.abs(along[1]);
  return extent + cloudReach(spec, r) + spec.margin;
}

/**
 * Every lobe of every cloud at time `now` (seconds), four numbers each: x, z of its middle on the
 * ground (metres), its radius across the drift (metres; along it the shader stretches it by
 * `stretch`) and 1 (0 for a lobe that is not there). A cloud keeps its
 * shape and moves `speed` metres a second along the heading; once it is wholly past the ground it
 * comes back in at the other side (never seen doing it). Same spec and time, same numbers.
 */
export function cloudLobes(spec: CloudShadeSpec, now: number, out: Float32Array = new Float32Array(CLOUD_LOBES * 4)): Float32Array {
  out.fill(0);
  const n = Math.max(0, Math.min(CLOUD_MAX, Math.round(spec.count)));
  const { along, across } = axes(spec.heading);
  const acrossExtent = spec.halfW * Math.abs(across[0]) + spec.halfD * Math.abs(across[1]);
  // Where along the way the whole group is at the start: another seed, another time of day.
  const phase = mulberry32(Math.round(spec.seed) * 31 + 5)();
  for (let i = 0; i < n; i++) {
    const rand = mulberry32(Math.round(spec.seed) * 7919 + i * 131 + 17);
    const r = Math.max(0.05, spec.size * Math.pow(spec.shrink, i));
    const span = cloudSpan(spec, r);
    // Spread out along the way at the start, so they do not come in a bunch, and across it.
    const start = ((((i + 0.35 * rand()) / Math.max(1, n) + phase) % 1) * 2 - 1) * span;
    const side = (rand() * 2 - 1) * acrossExtent * 0.75;
    const moved = start + spec.speed * now + span;
    const at = (((moved % (2 * span)) + 2 * span) % (2 * span)) - span;
    const cx = along[0] * at + across[0] * side;
    const cz = along[1] * at + across[1] * side;
    for (let k = 0; k < CLOUD_PARTS; k++) {
      // The first lobe sits in the middle and is the biggest; the others round it.
      const angle = rand() * Math.PI * 2;
      const dist = k === 0 ? 0 : spec.spread * r * (0.55 + 0.45 * rand());
      const size = spec.lobe * r * (k === 0 ? 1.1 : 0.65 + 0.4 * rand());
      const o = (i * CLOUD_PARTS + k) * 4;
      // lobes lie further apart along the drift (and are stretched there in the shader)
      const da = Math.cos(angle) * dist * spec.stretch;
      const dc = Math.sin(angle) * dist;
      out[o] = cx + along[0] * da + across[0] * dc;
      out[o + 1] = cz + along[1] * da + across[1] * dc;
      out[o + 2] = size;
      out[o + 3] = 1;
    }
  }
  return out;
}

/** How far the clouds have drifted at `now`: the noise that wears their edges moves with them. */
export function cloudDrift(speed: number, heading: number, now: number): [number, number] {
  const { along } = axes(heading);
  // Kept within a few hundred metres: the noise hash loses precision far from the origin.
  const d = (speed * now) % 997;
  return [along[0] * d, along[1] * d];
}

/**
 * What the toon shading of sheep, trees and things reads to be shaded by a cloud shadow: the
 * ground shadow layer (its alpha is the cloud shadow), the ground rectangle it covers and how
 * strong (0 = not at all; then nothing is read). One for the whole page: shade.ts fills it in.
 */
export const cloudOnThings = {
  uCloudShade: { value: null as Texture | null },
  /** xy = the ground rectangle the layer covers (metres), z = strength, w = height (m) above which nothing is shaded. */
  uCloudShadeAt: { value: new Vector4(1, 1, 0, 3.5) },
};

/** A Vector4 per lobe, for the shader's uniform array. */
export function lobeVectors(): Vector4[] {
  return Array.from({ length: CLOUD_LOBES }, () => new Vector4());
}

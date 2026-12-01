// Trodden earth: where things stand on the meadow (the first level's) the grass is worn off round
// their feet, down to the soil. It is drawn with the edge of grass that is eaten bare (the ground's
// and the blades' shaders, cgBare in ./cards/glsl.ts); no blade and no flower stands on it; sheep
// find nothing to eat there and it never grows back while the thing stands (../world/grass.ts).
//
// Shapes are lines with a reach round them, on the map in metres. Until there is one the materials
// are compiled without it.
import { Vector2, Vector4 } from 'three';
import type { Material, ShaderMaterial } from 'three';

export interface EarthShape {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** How far the earth reaches round the line (in the middle of its ragged edge). */
  r: number;
}

/** As many as the shaders can hold. */
export const MOST_EARTH = 10;

const line = { value: Array.from({ length: MOST_EARTH }, () => new Vector4()) };
const reach = { value: new Float32Array(MOST_EARTH) };
const edge = { value: new Vector2(1, 0) };
/** The ground's and the grass's uniforms (they are in there whether there is any earth or not). */
export const earthUniforms = { uEarthLine: line, uEarthReach: reach, uEarthEdge: edge };

const materials: Material[] = [];
let on = false;
/** What stands now, full grown (for the rules; what is drawn may still be spreading). */
let worn: readonly EarthShape[] = [];

const define = (material: Material): void => {
  const m = material as Material & { defines?: Record<string, unknown> };
  m.defines = { ...m.defines, GRASS_EARTH: '' };
  m.needsUpdate = true;
};

/** This material's shader has the GRASS_EARTH lines (and earthUniforms among its uniforms). */
export function wearsThrough(material: Material): void {
  const uniforms = (material as ShaderMaterial).uniforms;
  if (uniforms) Object.assign(uniforms, earthUniforms);
  materials.push(material);
  if (on) define(material);
}

/** Draw these (as far as they have spread). `soft`: over how far the grass runs out (m). */
export function drawEarth(shapes: readonly EarthShape[], soft: number): void {
  if (!on && shapes.length === 0) return;
  if (!on) {
    on = true;
    materials.forEach(define);
  }
  edge.value.set(Math.max(0.05, soft), 0);
  for (let i = 0; i < MOST_EARTH; i++) {
    const s = shapes[i];
    if (s) line.value[i].set(s.ax, s.az, s.bx, s.bz);
    reach.value[i] = s?.r ?? 0;
  }
}

/** For the rules: where it is worn. */
export function setWorn(shapes: readonly EarthShape[]): void {
  worn = shapes.slice(0, MOST_EARTH);
}

/** Metres from (x, z) to a shape's line. */
export function earthDistance(s: EarthShape, x: number, z: number): number {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const l = dx * dx + dz * dz;
  const u = l > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / l)) : 0;
  return Math.hypot(x - s.ax - dx * u, z - s.az - dz * u);
}

/** Is it worn to the earth at (x, z)? */
export function wornAt(x: number, z: number): boolean {
  for (const s of worn) if (s.r > 0 && earthDistance(s, x, z) < s.r) return true;
  return false;
}

/** Is there any worn earth within `r` of (x, z)? */
export function wornNear(x: number, z: number, r: number): boolean {
  for (const s of worn) if (s.r > 0 && earthDistance(s, x, z) < s.r + r) return true;
  return false;
}

// ASCII only (tests/glsl-ascii.test.ts).
export const earthPars = /* glsl */ `
#ifdef GRASS_EARTH
uniform vec4 uEarthLine[${MOST_EARTH}];    // trodden earth: lines from xy to zw on the map (m)
uniform float uEarthReach[${MOST_EARTH}];  // how far it reaches round each (m; 0 = none)
uniform vec2 uEarthEdge;       // x = over how far the grass runs out into it (m)
// How far from the earth a spot is, over the width of its edge: 0 in the middle of the edge, - on the earth.
float grEarth(vec2 p) {
  float near = 1e3;
  for (int i = 0; i < ${MOST_EARTH}; i++) {
    float r = uEarthReach[i];
    if (r <= 0.0) continue;
    vec2 d = uEarthLine[i].zw - uEarthLine[i].xy;
    vec2 w = p - uEarthLine[i].xy;
    float u = clamp(dot(w, d) / max(dot(d, d), 1e-6), 0.0, 1.0);
    // (a small one's edge is no wider than itself)
    near = min(near, (length(w - d * u) - r) / min(uEarthEdge.x, 2.0 * r));
  }
  return near;
}
#endif
`;

/** After cardsCommon: the earth's own edge value (under 0.5 = earth, over it the grass as it is), ragged as the edge of grass eaten bare is. */
export const earthEdge = /* glsl */ `
#ifdef GRASS_EARTH
float cgEarth(vec2 p, vec2 q) {
  float d = grEarth(p);
  if (d >= 1.5) return 9.0;
  // (numbers of its own: how grass is eaten bare may change without it)
  const vec4 b = vec4(0.35, 0.35, 0.6, 1.6);
  // (each size of lumps turned its own way and pushed about: the noise's own squares must not show)
  vec2 w = q + 0.22 * (vec2(grNoise(q * 3.1 + 471.0), grNoise(q * 3.1 + 487.0)) - 0.5);
  float n = 0.4 * grNoise(mat2(0.87, 0.5, -0.5, 0.87) * w * b.w * 1.5 + 401.0) + 0.6 * grNoise(mat2(0.34, 0.94, -0.94, 0.34) * w * b.w * 3.6 + 433.0) - 0.5;
  // (and a finer fray, tufts of grass against the earth)
  n += 0.35 * (grNoise(mat2(0.64, -0.77, 0.77, 0.64) * w * 10.5 + 457.0) - 0.5);
  // (it frays out into the grass; hardly any grass comes in onto it)
  float fray = b.x * 3.0 * b.z * n * mix(0.3, 1.0, smoothstep(-0.05, 0.15, d));
  return 0.5 + (d - fray) / b.y;
}
#endif
`;

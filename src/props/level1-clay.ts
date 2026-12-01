// The first level's things drawn as the farm's buildings are (./farm.ts): the model's colour picture
// with some grey taken in and pulled towards the farm's tint, its normals smoothed over its edges
// and rounded towards the whole shape's, the toon ramp's three colours multiplied on, paper grain.
// The numbers are its own (tune stations.clay*), so the farm itself never moves with them.
//
// Files: public/props/clay/<name>.glb. One that is not there yet (CLAY_FILES) is stood in for by the
// older model of the same name, drawn the same way.
import { BufferAttribute, BufferGeometry, Color, Vector2, Vector3, Vector4 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import { withCasters, withLit } from './casters';
import type { Caster } from './casters';
import { loadModelFile } from './factory-models';
import type { PlainModel } from './factory-models';
import { gradedColourLine, gradeFragmentPars, TOON_COLOUR_LINE } from './glsl/farm';
import { LEVEL1_MODELS, level1Model } from './level1-models';
import type { Level1Model, Level1Shape } from './level1-models';
import { PLUMP } from '../stations/clay-spots';
import { SPOTS } from '../stations/spots';
import { createToon, PLAIN_LOOK } from './toon';
import type { Toon } from './toon';

/** The files that are there. */
const CLAY_FILES: ReadonlySet<string> = new Set<string>(LEVEL1_MODELS);

/** What shines on a house that is lit from inside (model units): its door (the middle on the ground, width, height, the z of its front) and its heart (the middle, width, how far it leans back). */
export interface GlowDoor {
  x: number;
  z: number;
  w: number;
  h: number;
  heart: { x: number; y: number; z: number; w: number; lean: number };
}

export interface ClayToon extends Toon {
  /** 0 .. 1: how lit up. */
  lit: { value: number };
  /** 0 .. 1: how bright its heart and its door shine (only if made with a door). */
  glow: { value: number };
  /** What stands between it and the sun now (only if made `shaded`). */
  shade(casters: readonly Caster[]): void;
}

/** Normals smoothed across every edge: area-weighted face normals summed per position (as ./farm.ts). */
export function smoothedNormals(positions: ArrayLike<number>, index: ArrayLike<number>): Float32Array {
  const count = positions.length / 3;
  const slot = new Int32Array(count);
  const slots = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(positions[i * 3] * 1e4)},${Math.round(positions[i * 3 + 1] * 1e4)},${Math.round(positions[i * 3 + 2] * 1e4)}`;
    let s = slots.get(k);
    if (s === undefined) {
      s = slots.size;
      slots.set(k, s);
    }
    slot[i] = s;
  }
  const sum = new Float32Array(slots.size * 3);
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const ux = positions[j] - positions[i];
    const uy = positions[j + 1] - positions[i + 1];
    const uz = positions[j + 2] - positions[i + 2];
    const vx = positions[k] - positions[i];
    const vy = positions[k + 1] - positions[i + 1];
    const vz = positions[k + 2] - positions[i + 2];
    // (the cross product: as long as twice the face's area)
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [index[t], index[t + 1], index[t + 2]]) for (let a = 0; a < 3; a++) sum[slot[v] * 3 + a] += n[a];
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = slot[i] * 3;
    const l = Math.hypot(sum[s], sum[s + 1], sum[s + 2]) || 1;
    for (let a = 0; a < 3; a++) out[i * 3 + a] = sum[s + a] / l;
  }
  return out;
}

/** The model's geometry for this: normals smoothed by `smooth` (0 .. 1), and puffUnit, the position in a box of half size 1 round its middle. */
export function clayGeometry(model: PlainModel, smooth: number): BufferGeometry {
  const from = model.geometry;
  const g = new BufferGeometry();
  const p = from.getAttribute('position') as BufferAttribute;
  const n = from.getAttribute('normal') as BufferAttribute;
  const positions = new Float32Array(p.array);
  const index = from.index ? from.index.array : Uint32Array.from({ length: p.count }, (_, i) => i);
  const round = smoothedNormals(positions, index);
  const normals = new Float32Array(p.count * 3);
  const unit = new Float32Array(p.count * 3);
  from.computeBoundingBox();
  const mid = from.boundingBox!.getCenter(new Vector3());
  const half = from.boundingBox!.getSize(new Vector3()).multiplyScalar(0.5).max(new Vector3(1e-3, 1e-3, 1e-3));
  for (let i = 0; i < p.count; i++) {
    const v = [0, 1, 2].map((a) => n.getComponent(i, a) + (round[i * 3 + a] - n.getComponent(i, a)) * smooth);
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let a = 0; a < 3; a++) {
      normals[i * 3 + a] = v[a] / l;
      unit[i * 3 + a] = (positions[i * 3 + a] - mid.getComponent(a)) / half.getComponent(a);
    }
  }
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  g.setAttribute('uv', from.getAttribute('uv'));
  g.setAttribute('puffUnit', new BufferAttribute(unit, 3));
  g.setIndex(new BufferAttribute(index instanceof Uint16Array ? index : Uint32Array.from(index), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ASCII only (tests/glsl-ascii.test.ts).
const GLOW_VERTEX_PARS = /* glsl */ `
varying vec3 vGlowAt;
`;
const GLOW_VERTEX = /* glsl */ `
#include <begin_vertex>
vGlowAt = position;
`;
const GLOW_PARS = /* glsl */ `
varying vec3 vGlowAt;
uniform float uGlow;       // how bright it shines (0 .. 1)
uniform vec3 uGlowHeart;   // what colour the heart shines, and the door
uniform vec3 uGlowWood;
uniform vec4 uGlowSign;    // the heart: its middle, how wide it is
uniform vec2 uGlowLean;    // cos and sin of how far it leans back
uniform vec4 uGlowDoor;    // the door: x of its middle, z of its front, half its width, its height
// What shines, by where it is (model units): x = the heart, y = the door.
vec2 clayGlow() {
  vec3 p = vGlowAt - uGlowSign.xyz;
  vec3 h = vec3(p.x, p.y * uGlowLean.x - p.z * uGlowLean.y, p.y * uGlowLean.y + p.z * uGlowLean.x) / (1.1 * uGlowSign.w);
  // two round lobes, and the point below them
  vec2 q = vec2(abs(h.x), h.y);
  float lobe = length(q - vec2(0.25, 0.17)) - 0.28;
  float tip = max(dot(q - vec2(0.0, -0.5), vec2(0.777, -0.63)), q.y - 0.22);
  float heart = (1.0 - smoothstep(0.0, 0.05, min(lobe, tip))) * step(-0.45, h.z);
  // an arch
  vec2 d = vec2(abs(vGlowAt.x - uGlowDoor.x), vGlowAt.y);
  float top = uGlowDoor.w - uGlowDoor.z;
  float arch = d.y > top ? length(vec2(d.x, d.y - top)) : d.x;
  float wood = (1.0 - smoothstep(0.76, 0.84, arch / uGlowDoor.z)) * step(uGlowDoor.y - 0.3, vGlowAt.z);
  return vec2(heart, 0.85 * wood * (1.0 - heart));
}
`;

/** The heart and the door of a house shine: how bright is the value that comes back. */
function withGlow(tune: Tune, material: Material, door: GlowDoor): { value: number } {
  const glow = { value: 0 };
  const heart = { value: new Color(tune.get('stations.clayHeartLit')) };
  const wood = { value: new Color(tune.get('stations.clayDoorLit')) };
  tune.onChange((path) => {
    if (path === 'stations.clayHeartLit') heart.value.set(tune.get('stations.clayHeartLit'));
    if (path === 'stations.clayDoorLit') wood.value.set(tune.get('stations.clayDoorLit'));
  });
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uGlow = glow;
    shader.uniforms.uGlowHeart = heart;
    shader.uniforms.uGlowWood = wood;
    shader.uniforms.uGlowDoor = { value: new Vector4(door.x, door.z, door.w / 2, door.h) };
    shader.uniforms.uGlowSign = { value: new Vector4(door.heart.x, door.heart.y, door.heart.z, door.heart.w) };
    shader.uniforms.uGlowLean = { value: new Vector2(Math.cos(door.heart.lean), Math.sin(door.heart.lean)) };
    for (const [from, where] of [
      ['#include <begin_vertex>', shader.vertexShader],
      ['#include <tonemapping_fragment>', shader.fragmentShader],
    ]) {
      if (!where.includes(from)) throw new Error(`clay glow: ${from} not found in the shader`);
    }
    shader.vertexShader = GLOW_VERTEX_PARS + shader.vertexShader.replace('#include <begin_vertex>', GLOW_VERTEX);
    shader.fragmentShader =
      GLOW_PARS +
      shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `if (uGlow > 0.0) {
  vec2 shine = clayGlow() * min(1.0, uGlow);
  float form = 0.82 + 0.3 * dot(gl_FragColor.rgb, vec3(0.333));
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, uGlowHeart * form, shine.x), uGlowWood * form, shine.y);
}
#include <tonemapping_fragment>`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}-glow`;
  return glow;
}

/** The farm's material over the model's own picture. `shaded`: things throw shadows on it. `door`: it is a house whose heart and door shine. `shift`: its ramp is moved this far towards the sunny colour. */
export function clayMaterial(tune: Tune, model: PlainModel, { shaded = false, door, shift = 0 }: { shaded?: boolean; door?: GlowDoor; shift?: number } = {}): ClayToon {
  const toon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const grade = { value: new Vector4() };
  const tint = { value: new Color() };
  const grain = { value: new Vector3() };
  const { material } = toon;
  if (model.map) model.map.anisotropy = 4;
  material.map = model.map;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPropGrade = grade;
    shader.uniforms.uPropTint = tint;
    shader.uniforms.uPropGrain = grain;
    if (!shader.fragmentShader.includes(TOON_COLOUR_LINE)) throw new Error('clay: toon colour line not found');
    shader.fragmentShader = gradeFragmentPars + shader.fragmentShader.replace(TOON_COLOUR_LINE, gradedColourLine);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}-clay`;
  const glow = door ? withGlow(tune, material, door) : { value: 0 };
  const lit = withLit(material, 'vec3(0.15, 0.12, 0.06)');
  const shade = shaded ? withCasters(material, () => tune.get('stations.shadeSoft')) : () => {};
  const apply = (): void => {
    toon.set({
      light: tune.get('stations.clayLight'),
      mid: tune.get('stations.clayMid'),
      dark: tune.get('stations.clayDark'),
      blend: tune.get('stations.clayRound'),
      under: tune.get('stations.clayUnder'),
      underFrom: tune.get('stations.clayUnderFrom'),
      underTo: tune.get('stations.clayUnderTo'),
      rampSoft: tune.get('stations.clayRampSoft'),
      rampShift: tune.get('stations.clayRampShift') + shift,
    });
    grade.value.set(tune.get('stations.clayDesat'), tune.get('stations.clayTintMix'), tune.get('stations.clayBright'), 0);
    tint.value.set(tune.get('stations.clayTint'));
    grain.value.set(tune.get('stations.clayGrain'), tune.get('stations.clayGrainSpeck'), tune.get('stations.clayGrainSize'));
  };
  apply();
  const stop = tune.onChange((path) => {
    if (path.startsWith('stations.clay')) apply();
  });
  return {
    material,
    set: toon.set,
    dispose() {
      stop();
      toon.dispose();
    },
    lit,
    glow,
    shade,
  };
}

/** How high the plate reaches that a cake was modelled on: whatever is out near its rim (`plate`: its radius). */
export function plateTop(model: PlainModel, plate: number): number {
  const p = model.geometry.getAttribute('position') as BufferAttribute;
  let top = 0;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > plate * 0.93) top = Math.max(top, p.getY(i));
  return top + 0.004;
}

/**
 * A cake without the plate it was modelled on (everything that is wholly below `from`), drawn down a
 * little where it was cut off, so that it stands in the plate that is there.
 */
export function withoutPlate(model: PlainModel, from: number, into = 0.06): PlainModel {
  const g = model.geometry;
  const p = g.getAttribute('position') as BufferAttribute;
  const index = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i);
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    if (p.getY(index[t]) < from && p.getY(index[t + 1]) < from && p.getY(index[t + 2]) < from) continue;
    keep.push(index[t], index[t + 1], index[t + 2]);
  }
  const out = g.clone();
  const q = out.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < q.count; i++) if (q.getY(i) < from) q.setY(i, Math.max(0, q.getY(i) - into));
  out.setIndex(keep);
  out.computeBoundingBox();
  return { geometry: out, map: model.map, size: out.boundingBox!.getSize(new Vector3()) };
}

/** What is left of a bitten cake, turned so that the bite looks straight to the front (+z): away from where most of it is. */
export function biteToFront(model: PlainModel, from: number): PlainModel {
  const p = model.geometry.getAttribute('position') as BufferAttribute;
  const index = model.geometry.index!.array;
  let x = 0;
  let z = 0;
  let n = 0;
  for (const i of index) {
    if (p.getY(i) < from) continue;
    x += p.getX(i);
    z += p.getZ(i);
    n++;
  }
  if (n > 0 && Math.hypot(x, z) / n > 0.005) model.geometry.rotateY(-Math.atan2(-x, -z));
  model.geometry.computeBoundingBox();
  return model;
}

/** A cake as it is drawn: on no plate of its own; the bite of a bitten one to the front. */
function cakeOf(name: string, model: PlainModel): PlainModel {
  const from = plateTop(model, SPOTS.clay.cake.plate);
  const bare = withoutPlate(model, from);
  return name.endsWith('half') ? biteToFront(bare, from) : bare;
}

/** Seats plumped up: whatever stands over the floor of a stand within a seat is domed (by `up` in its middle), and its grooves are made softer (by `soft`, 0 .. 1). */
export function plumpSeats(model: PlainModel, stand: { floor: number; pad: number; seats: readonly { x: number; z: number }[] }, up: number, soft: number): PlainModel {
  const out = model.geometry.clone();
  const p = out.getAttribute('position') as BufferAttribute;
  const n = out.getAttribute('normal') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < stand.floor + 0.02) continue;
    for (const s of stand.seats) {
      const dx = (p.getX(i) - s.x) / (stand.pad * 1.15);
      const dz = (p.getZ(i) - s.z) / (stand.pad * 1.15);
      const d = Math.hypot(dx, dz);
      if (d >= 1) continue;
      const high = Math.min(1, (p.getY(i) - stand.floor) / 0.12);
      p.setY(i, p.getY(i) + up * (1 - d * d) * high);
      // (the dome's own normal)
      v.set(n.getX(i), n.getY(i), n.getZ(i));
      const dome = new Vector3(dx * (0.35 + d), 1, dz * (0.35 + d)).normalize();
      v.lerp(dome, soft * Math.max(0, n.getY(i))).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      break;
    }
  }
  out.computeBoundingBox();
  return { geometry: out, map: model.map, size: out.boundingBox!.getSize(new Vector3()) };
}

/** The colour of a model's picture at each vertex, 0 .. 255 (r, g, b). */
function vertexColours(model: PlainModel): Float32Array {
  const uv = model.geometry.getAttribute('uv') as BufferAttribute;
  const out = new Float32Array(uv.count * 3);
  const image = model.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!image) return out;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 0; i < uv.count; i++) {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(uv.getX(i) * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(uv.getY(i) * canvas.height)));
    for (let k = 0; k < 3; k++) out[i * 3 + k] = data[(y * canvas.width + x) * 4 + k];
  }
  return out;
}

/**
 * The empty plate in two: the bare plate (what lies on it pressed flat and painted over), for under a
 * cake, and only what lies on it. What lies on it is whatever is not of the plate's own colour
 * (that of its rim; `plate`: its radius). `colours`: of each vertex.
 */
export function plateInTwo(model: PlainModel, plate: number, colours: ArrayLike<number>): { bare: PlainModel; left: PlainModel } {
  const g = model.geometry;
  const p = g.getAttribute('position') as BufferAttribute;
  const uv = g.getAttribute('uv') as BufferAttribute;
  const index = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i);
  // the plate's own colour, how high it is, and a vertex on top of it to paint over with
  const own = [0, 0, 0];
  let n = 0;
  let top = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.hypot(p.getX(i), p.getZ(i)) < plate * 0.86) continue;
    for (let k = 0; k < 3; k++) own[k] += colours[i * 3 + k];
    n++;
    top = Math.max(top, p.getY(i));
  }
  for (let k = 0; k < 3; k++) own[k] /= Math.max(1, n);
  const foreign = (i: number): boolean => Math.hypot(colours[i * 3] - own[0], colours[i * 3 + 1] - own[1], colours[i * 3 + 2] - own[2]) > 45 && Math.hypot(p.getX(i), p.getZ(i)) < plate * 0.86;
  let paint = 0;
  let best = Infinity;
  for (let i = 0; i < p.count; i++) {
    const far = Math.abs(Math.hypot(p.getX(i), p.getZ(i)) - plate * 0.8) + 4 * Math.abs(p.getY(i) - top);
    if (!foreign(i) && far < best) {
      best = far;
      paint = i;
    }
  }
  const bare = g.clone();
  const q = bare.getAttribute('position') as BufferAttribute;
  const v = bare.getAttribute('uv') as BufferAttribute;
  const left: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const of = [index[t], index[t + 1], index[t + 2]];
    if (!of.some(foreign)) continue;
    left.push(...of);
    for (const i of of) {
      v.setXY(i, uv.getX(paint), uv.getY(paint));
      q.setY(i, Math.min(p.getY(i), top * 0.8));
    }
  }
  const only = g.clone();
  only.setIndex(left);
  for (const made of [bare, only]) made.computeBoundingBox();
  const size = (made: BufferGeometry): Vector3 => made.boundingBox!.getSize(new Vector3());
  return { bare: { geometry: bare, map: model.map, size: size(bare) }, left: { geometry: only, map: model.map, size: size(only) } };
}

const got = new Map<string, Promise<PlainModel>>();
/** The clay model of this name (or the older one, until its file is there); of the plate: bare, or only what lies on it. */
export function clayModel(name: Level1Model | Level1Shape, piece?: 'bare' | 'left'): Promise<PlainModel> {
  const id = piece ? `${name} ${piece}` : name;
  let p = got.get(id);
  if (!p) {
    p = CLAY_FILES.has(name)
      ? loadModelFile(`clay/${name}.glb`)
          .then((m) => {
            if (name.startsWith('l1-cake')) return cakeOf(name, m);
            const stand = name.startsWith('l1-barber') ? SPOTS.clay.stand[Number(name.slice(-1)) - 1] : undefined;
            return stand ? plumpSeats(m, stand, PLUMP, 0.55) : m;
          })
          .catch(() => level1Model(name))
      : level1Model(name);
    if (piece) p = p.then((m) => plateInTwo(m, SPOTS.clay.cake.plate, vertexColours(m))[piece]);
    got.set(id, p);
  }
  return p;
}

// Straw lying on the second level's floor in tufts (tune `strawTufts`). With ?variant=straw=off
// nothing here is built: the painted floor alone, to compare.
//
// A tuft is a handful of long straw put down and trodden flat: a dozen pointed stalks all one way,
// crowded so that no floor shows between them, thick in the middle of the tuft and low at its
// sides, their ends ragged, a few running out past the others. The floor is patches of straw
// lying one of three ways (as the painted floor's armfuls do); the tufts of a patch lie that way,
// each a little off it, so neighbours cross. They lie close, one over the next, and cover the floor.
//
// Drawn as cut paper: a stalk is a flat top between two slopes, and each face takes one of the
// floor's three colours by how it leans to the sun. Under every stalk goes a flat dark copy of
// it, moved a little away from the sun: its shadow on whatever lies lower. The shadows of sheep,
// fences and clouds are read from the ground's painted shadow layer, so they fall on the straw as
// softly as they fell on the floor. The tufts cast nothing themselves.
import { BufferGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { Scene } from 'three';
import type { Tune } from '../config/tune';
import { mulberry32 } from '../world/layout';
import { cloudOnThings, sunOn } from '../world/sun';
import { parseVariants } from '../world/variant';
import { yardOf } from '../world/yard';

/** Whether the address bar asks for the painted floor alone (?variant=straw=off). */
export function tuftsOff(search: string): boolean {
  return parseVariants(search).straw === 'off';
}

/** How many different tufts are made; every tuft on the floor is one of them, turned and sized. */
export const TUFT_SHAPES = 6;

/** The three ways the straw of a patch lies, degrees on the floor (as the painted floor's three lays). */
export const LAYS = [12, 62, -38] as const;

const RAD = Math.PI / 180;

/** What a tuft is made from (tune `strawTufts`). */
export interface TuftShape {
  long: number;
  wide: number;
  stalks: number;
  stalkWide: number;
  short: number;
  stray: number;
  strayLong: number;
  splay: number;
  askew: number;
  bow: number;
  high: number;
  bevel: number;
  dome: number;
  stalkTone: number;
  pale: number;
  /** A stalk's shadow lies at this share of the stalk's height. */
  shadowAt: number;
}

/** A stalk in its tuft's own frame: x along the tuft, z across it, y up. */
export interface Stalk {
  /** Its middle. */
  x: number;
  z: number;
  /** Radians from the tuft's length. */
  turn: number;
  /** Half its length, and its width at the middle. */
  half: number;
  wide: number;
  /** How high its middle lies. */
  top: number;
  /** How far its middle is bent sideways (m). */
  bow: number;
  /** Lighter (> 1) or darker than the next. */
  tone: number;
  /** A pale stalk among the gold ones. */
  pale: boolean;
  /** Where across the tuft it lies, -1 .. 1. */
  across: number;
}

/** The stalks of one tuft. */
export function tuftStalks(s: TuftShape, rand: () => number): Stalk[] {
  const n = Math.max(1, Math.round(s.stalks));
  const fan = rand() < 0.5 ? -1 : 1;
  const out: Stalk[] = [];
  for (let i = 0; i < n; i++) {
    const across = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    const strays = rand() < s.stray;
    // (the middle ones are the longest and lie highest)
    let half = (s.long / 2) * (s.short + (1 - s.short) * rand()) * (1 - 0.3 * across * across);
    if (strays) half = Math.max(half, (s.long / 2) * 0.8) * s.strayLong;
    // a short one lies anywhere along the tuft; a stray runs out of one end
    const room = Math.max(0, s.long / 2 - half);
    const x = strays ? (rand() < 0.5 ? -1 : 1) * (half - s.long / 2 + rand() * 0.2 * s.long) : (rand() * 2 - 1) * room;
    out.push({
      x,
      z: across * Math.max(0, s.wide / 2 - s.stalkWide / 2) + (rand() - 0.5) * 0.4 * s.stalkWide,
      turn: (s.splay * across * fan + (rand() * 2 - 1) * s.askew * (strays ? 2.5 : 1)) * RAD,
      half,
      wide: s.stalkWide * (0.8 + 0.4 * rand()),
      top: strays ? s.high * (0.9 + 0.1 * rand()) : s.high * (1 - 0.55 * across * across) * (0.55 + 0.4 * rand()),
      bow: (rand() * 2 - 1) * s.bow * 2 * half,
      tone: 1 + (rand() * 2 - 1) * s.stalkTone,
      pale: rand() < s.pale,
      across,
    });
  }
  return out;
}

/** Where along a stalk its section is taken (-1 and 1: its two points), how wide and how high it is there. */
const STATIONS = [
  { u: -1, wide: 0, high: 0.5, bow: 0 },
  { u: -0.4, wide: 1, high: 1, bow: 1 },
  { u: 0.4, wide: 1, high: 1, bow: 1 },
  { u: 1, wide: 0, high: 0.5, bow: 0 },
] as const;

/** A stalk's shadow lies this far under the height it is taken at (m), and nothing lies lower than FLOOR. */
const UNDER = 0.003;
const FLOOR = 0.002;

type P3 = [number, number, number];

/**
 * A tuft as triangles, every one facing up. Besides `position`:
 *   aSlope   the way the face leans, on the floor in the tuft's frame (x, z), 0 .. 1 long
 *   aTone    its stalk's tone, and 1 if the stalk is a pale one (0: gold)
 *   aShadow  on the flat dark copy under each stalk: how high the stalk lies, as a share of the
 *            tuft's height (its shadow falls that much further); 0 on the stalk itself
 */
export function tuftGeometry(stalks: readonly Stalk[], s: TuftShape): BufferGeometry {
  const position: number[] = [];
  const slope: number[] = [];
  const tone: number[] = [];
  const shadow: number[] = [];
  let pale = 0;
  const tri = (a: P3, b: P3, c: P3, sx: number, sz: number, t: number, sh: number): void => {
    // up: the normal's y is (b - a) x (c - a) in y = (bz - az)(cx - ax) - (bx - ax)(cz - az)
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (Math.abs(ny) < 1e-9) return;
    for (const p of ny > 0 ? [a, b, c] : [a, c, b]) {
      position.push(p[0], p[1], p[2]);
      slope.push(sx, sz);
      tone.push(t, pale);
      shadow.push(sh);
    }
  };
  const quad = (a: P3, b: P3, c: P3, d: P3, sx: number, sz: number, t: number, sh: number): void => {
    tri(a, b, c, sx, sz, t, sh);
    tri(a, c, d, sx, sz, t, sh);
  };
  const bevel = Math.min(0.5, Math.max(0, s.bevel));
  for (const k of stalks) {
    pale = k.pale ? 1 : 0;
    const cast = Math.max(0.3, Math.min(1.5, k.top / Math.max(1e-4, s.high)));
    const ax = Math.cos(k.turn);
    const az = Math.sin(k.turn);
    // (across the stalk: its left, seen from above looking along it)
    const cx = -az;
    const cz = ax;
    const at = STATIONS.map((st) => {
      const mx = k.x + ax * st.u * k.half + cx * st.bow * k.bow;
      const mz = k.z + az * st.u * k.half + cz * st.bow * k.bow;
      const y = Math.max(FLOOR + UNDER, k.top * st.high);
      const w = (k.wide / 2) * st.wide;
      const flat = w * (1 - 2 * bevel);
      const foot = Math.max(FLOOR + UNDER, y - Math.min(0.012, 0.5 * y));
      const low = Math.max(FLOOR, y * s.shadowAt - UNDER);
      return {
        left: [mx + cx * w, foot, mz + cz * w] as P3,
        topLeft: [mx + cx * flat, y, mz + cz * flat] as P3,
        topRight: [mx - cx * flat, y, mz - cz * flat] as P3,
        right: [mx - cx * w, foot, mz - cz * w] as P3,
        shadeLeft: [mx + cx * w, low, mz + cz * w] as P3,
        shadeRight: [mx - cx * w, low, mz - cz * w] as P3,
      };
    });
    for (let j = 0; j + 1 < at.length; j++) {
      const a = at[j];
      const b = at[j + 1];
      // the top leans as the tuft's back does (down towards its sides), and down to a point at the ends
      const end = STATIONS[j].wide === 0 ? -0.5 : STATIONS[j + 1].wide === 0 ? 0.5 : 0;
      const tx = ax * end;
      const tz = az * end + k.across * s.dome;
      const tl = Math.max(1, Math.hypot(tx, tz));
      quad(a.left, a.topLeft, b.topLeft, b.left, cx, cz, k.tone, 0);
      quad(a.topLeft, a.topRight, b.topRight, b.topLeft, tx / tl, tz / tl, k.tone, 0);
      quad(a.topRight, a.right, b.right, b.topRight, -cx, -cz, k.tone, 0);
      quad(a.shadeLeft, a.shadeRight, b.shadeRight, b.shadeLeft, 0, 0, k.tone, cast);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('aSlope', new Float32BufferAttribute(slope, 2));
  g.setAttribute('aTone', new Float32BufferAttribute(tone, 2));
  g.setAttribute('aShadow', new Float32BufferAttribute(shadow, 1));
  return g;
}

// Smooth noise 0 .. 1 on the floor, for the patches.
function hash(i: number, j: number, salt: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(salt, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, z: number, salt: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = (x - i) * (x - i) * (3 - 2 * (x - i));
  const fz = (z - j) * (z - j) * (3 - 2 * (z - j));
  const a = hash(i, j, salt) + (hash(i + 1, j, salt) - hash(i, j, salt)) * fx;
  const b = hash(i, j + 1, salt) + (hash(i + 1, j + 1, salt) - hash(i, j + 1, salt)) * fx;
  return a + (b - a) * fz;
}

/** The way the straw lies at a spot, degrees on the floor: one of LAYS, in patches about `patch` metres across. */
export function layAt(x: number, z: number, patch: number): number {
  const p = Math.max(0.1, patch);
  if (noise(x / (p * 1.37), z / (p * 1.37), 59) > 0.58) return LAYS[2];
  return noise(x / p, z / p, 3) > 0.5 ? LAYS[1] : LAYS[0];
}

/** Where the tufts go (tune `strawTufts`): the floor they cover is halfX by halfZ either side of the map's middle. */
export interface TuftField {
  halfX: number;
  halfZ: number;
  apart: number;
  jitter: number;
  long: number;
  sizeVary: number;
  turn: number;
  patch: number;
  over: number;
  tone: number;
}

export interface TuftSpot {
  x: number;
  z: number;
  /** The way it lies: radians on the floor from +x towards +z. */
  turn: number;
  size: number;
  tone: number;
  /** Which of the TUFT_SHAPES. */
  shape: number;
  /** A little more height, each its own, so that two are never level. */
  lift: number;
}

/**
 * A tuft every `apart` metres in the rows of a honeycomb, each moved a little, lying its patch's
 * way. One whose ends would reach more than `over` past the floor's edge lies along that edge
 * instead, as straw swept against a fence does, and is moved in until it fits.
 */
export function tuftSpots(f: TuftField, seed: number): TuftSpot[] {
  const rand = mulberry32(seed >>> 0);
  const out: TuftSpot[] = [];
  const apart = Math.max(0.2, f.apart);
  let row = 0;
  for (let z0 = -f.halfZ; z0 <= f.halfZ; z0 += apart * 0.866, row++) {
    for (let x0 = -f.halfX + (row % 2 ? apart / 2 : 0); x0 <= f.halfX; x0 += apart) {
      let x = x0 + (rand() * 2 - 1) * f.jitter * apart;
      let z = z0 + (rand() * 2 - 1) * f.jitter * apart;
      const size = 1 + (rand() * 2 - 1) * f.sizeVary;
      const reach = (f.long / 2) * size * 0.9;
      let turn = (layAt(x, z, f.patch) + (rand() * 2 - 1) * f.turn) * RAD;
      const fits = (t: number): boolean => Math.abs(x) + Math.abs(Math.cos(t)) * reach <= f.halfX + f.over && Math.abs(z) + Math.abs(Math.sin(t)) * reach <= f.halfZ + f.over;
      if (!fits(turn)) {
        const alongZ = f.halfX - Math.abs(x) < f.halfZ - Math.abs(z);
        turn = ((alongZ ? 90 : 0) + (rand() * 2 - 1) * 8) * RAD;
        const roomX = Math.max(0, f.halfX + f.over - Math.abs(Math.cos(turn)) * reach);
        const roomZ = Math.max(0, f.halfZ + f.over - Math.abs(Math.sin(turn)) * reach);
        x = Math.max(-roomX, Math.min(roomX, x));
        z = Math.max(-roomZ, Math.min(roomZ, z));
      }
      // (either end first: a tuft has no head)
      if (rand() < 0.5) turn += Math.PI;
      out.push({
        x,
        z,
        turn,
        size,
        tone: 1 + (rand() * 2 - 1) * f.tone,
        shape: Math.floor(rand() * TUFT_SHAPES) % TUFT_SHAPES,
        lift: rand() * 0.006,
      });
    }
  }
  return out;
}

const tuftVertex = /* glsl */ `
attribute vec2 aSlope;
attribute vec2 aTone;
attribute float aShadow;
attribute float aTuft;      // per tuft: its tone
uniform vec2 uTuftSun;       // on the floor, towards the sun (unit)
uniform vec2 uTuftFall;      // a stalk's shadow lies this far from it (m, on the floor)
varying float vLean;         // how much the face leans to the sun (-1 .. 1)
varying float vTone;
varying float vPale;
varying float vShadow;
varying vec2 vFloor;
void main() {
  vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
  at.xz += uTuftFall * aShadow;
  vec2 lean = (instanceMatrix * vec4(aSlope.x, 0.0, aSlope.y, 0.0)).xz / max(length(instanceMatrix[0].xyz), 1e-4);
  vLean = dot(lean, uTuftSun);
  vTone = aTone.x * aTuft;
  vPale = aTone.y;
  vShadow = aShadow;
  vFloor = at.xz;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;

const tuftFragment = /* glsl */ `
uniform vec4 uStrawColor;      // the floor's three colours (rgb), as the ground paints them
uniform vec4 uStrawLight;
uniform vec4 uStrawDark;
uniform vec3 uStrawShade;      // in a shadow the straw is multiplied by this ...
uniform vec3 uStrawShadeAdd;   // ... and this is added (linear)
uniform sampler2D uCloudShade; // the ground's painted shadow layer: r = by anything, g = by low things, b = by high things, a = by a cloud
uniform vec4 uCloudShadeAt;    // xy = the ground rectangle it covers (m)
uniform vec4 uTuftMix;         // x = the gold times this, y = pale slopes this far to the pale colour, z = dark ones this far to the dark, w = how pale the top of a pale stalk is (0..1 of a pale slope)
uniform vec3 uTuftCut;         // leaning to the sun by more than x: pale; away by more than y: dark; z = the width of that change
uniform vec3 uTuftGap;         // a stalk's shadow
uniform vec4 uTuftShade;       // the ground's shadow layer: x = strength of the low part, y = of the high part, z = how much of the sun look (0: off)
uniform vec3 uTuftLit;         // sun look: in the sun the straw is multiplied by this
uniform vec4 uTuftPlain;       // without the sun look: in a shadow multiplied by rgb, a strong
varying float vLean;
varying float vTone;
varying float vPale;
varying float vShadow;
varying vec2 vFloor;
void main() {
  vec3 gold = uStrawColor.rgb * uTuftMix.x;
  float pale = max(smoothstep(uTuftCut.x - uTuftCut.z, uTuftCut.x + uTuftCut.z, vLean), step(0.5, vPale) * uTuftMix.w);
  float dark = smoothstep(uTuftCut.y - uTuftCut.z, uTuftCut.y + uTuftCut.z, -vLean);
  vec3 col = mix(gold, mix(gold, uStrawLight.rgb, uTuftMix.y), pale);
  col = mix(col, mix(gold, uStrawDark.rgb, uTuftMix.z), dark) * vTone;
  col = mix(col, uTuftGap, step(0.01, vShadow));
  vec4 shade = texture2D(uCloudShade, vFloor / uCloudShadeAt.xy + 0.5);
  float sun = (1.0 - shade.r) * (1.0 - uTuftShade.x * shade.g) * (1.0 - uTuftShade.y * shade.b) * (1.0 - shade.a);
  vec3 plain = mix(col * mix(vec3(1.0), uTuftPlain.rgb, uTuftPlain.a), col, sun);
  vec3 look = mix(col * uStrawShade + uStrawShadeAdd, col * uTuftLit, sun);
  gl_FragColor = vec4(mix(plain, look, uTuftShade.z), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The name of the group of meshes in the scene. */
export const TUFTS_NAME = 'level2-straw-tufts';

/**
 * Lay the tufts over the second level's floor, unless the address bar asks for the painted floor
 * alone. Follows tune: a change of `strawTufts` or of the floor's size lays them anew.
 */
export function installStrawTufts(ctx: { scene: Scene; tune: Tune }, search: string = typeof location === 'undefined' ? '' : location.search): void {
  if (tuftsOff(search)) return;
  const { scene, tune } = ctx;
  const g = (k: string): number => tune.get(`strawTufts.${k}` as 'strawTufts.apart');
  const straw = yardOf(tune).look;
  const uniforms = {
    uStrawColor: straw.uStrawColor,
    uStrawLight: straw.uStrawLight,
    uStrawDark: straw.uStrawDark,
    uStrawShade: straw.uStrawShade,
    uStrawShadeAdd: straw.uStrawShadeAdd,
    uCloudShade: cloudOnThings.uCloudShade,
    uCloudShadeAt: cloudOnThings.uCloudShadeAt,
    uTuftSun: { value: new Vector2(1, 0) },
    uTuftFall: { value: new Vector2() },
    uTuftMix: { value: new Vector4() },
    uTuftCut: { value: new Vector3() },
    uTuftGap: { value: new Color() },
    uTuftShade: { value: new Vector4() },
    uTuftLit: { value: new Color() },
    uTuftPlain: { value: new Vector4() },
  };
  const material = new ShaderMaterial({ vertexShader: tuftVertex, fragmentShader: tuftFragment, uniforms });
  const colour = new Color();
  const look = (): void => {
    // shadows fall towards light.azimuth on the floor (0 = +x, 90 = +z); the sun is the other way
    const az = tune.get('light.azimuth') * RAD;
    uniforms.uTuftSun.value.set(-Math.cos(az), -Math.sin(az));
    uniforms.uTuftFall.value.set(Math.cos(az), Math.sin(az)).multiplyScalar(g('fall'));
    uniforms.uTuftMix.value.set(g('bright'), g('lightMix'), g('darkMix'), g('paleTop'));
    uniforms.uTuftCut.value.set(g('cutLight'), g('cutDark'), g('soft'));
    uniforms.uTuftGap.value.set(tune.get('strawTufts.gap'));
    uniforms.uTuftShade.value.set(tune.get('shadow.contact'), tune.get('shadow.highStrength'), sunOn(tune) ? tune.get('sun.grade') : 0, 0);
    uniforms.uTuftLit.value.set(tune.get('sun.soilLit')).multiplyScalar(tune.get('sun.soilLitGain'));
    colour.set(tune.get('shadow.color'));
    uniforms.uTuftPlain.value.set(colour.r, colour.g, colour.b, tune.get('shadow.strength'));
  };

  let meshes: InstancedMesh[] = [];
  const lay = (): void => {
    for (const m of meshes) {
      scene.remove(m);
      m.geometry.dispose();
    }
    const shape: TuftShape = {
      long: g('long'),
      wide: g('wide'),
      stalks: g('stalks'),
      stalkWide: g('stalkWide'),
      short: g('short'),
      stray: g('stray'),
      strayLong: g('strayLong'),
      splay: g('splay'),
      askew: g('askew'),
      bow: g('bow'),
      high: g('high'),
      bevel: g('bevel'),
      dome: g('dome'),
      stalkTone: g('stalkTone'),
      pale: g('pale'),
      shadowAt: g('shadowAt'),
    };
    // the floor inside the boards' frame
    const inset = tune.get('straw.frameInset') + tune.get('straw.frameWidth');
    const field: TuftField = {
      halfX: Math.max(1, tune.get('world.width') / 2 - inset),
      halfZ: Math.max(1, tune.get('world.depth') / 2 - inset),
      apart: g('apart'),
      jitter: g('jitter'),
      long: shape.long,
      sizeVary: g('sizeVary'),
      turn: g('turn'),
      patch: g('patch'),
      over: g('over'),
      tone: g('tone'),
    };
    const spots = tuftSpots(field, 20261);
    const m4 = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const p = new Vector3();
    const s = new Vector3();
    meshes = Array.from({ length: TUFT_SHAPES }, (_, i) => {
      const mine = spots.filter((t) => t.shape === i);
      const geometry = tuftGeometry(tuftStalks(shape, mulberry32(977 + i * 131)), shape);
      geometry.setAttribute('aTuft', new InstancedBufferAttribute(new Float32Array(mine.map((t) => t.tone)), 1));
      const mesh = new InstancedMesh(geometry, material, mine.length);
      mine.forEach((t, n) => {
        // (a turn on the floor from +x towards +z is a turn about y the other way)
        m4.compose(p.set(t.x, t.lift, t.z), q.setFromAxisAngle(up, -t.turn), s.set(t.size, 1, t.size));
        mesh.setMatrixAt(n, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = TUFTS_NAME;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      scene.add(mesh);
      return mesh;
    });
  };

  look();
  lay();
  // (several values set in one go lay the tufts once)
  let stale = false;
  tune.onChange((path) => {
    look();
    if (!(path.startsWith('strawTufts.') || path.startsWith('world.') || path === 'straw.frameInset' || path === 'straw.frameWidth') || stale) return;
    stale = true;
    queueMicrotask(() => {
      stale = false;
      lay();
    });
  });
}

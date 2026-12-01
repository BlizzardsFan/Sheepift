// The toon material of things made of lumps (./lumps.ts): the same ramp as the trees, the sheep and
// the clouds (./toon.ts), with the three colours picked by the vertex's paint. One material draws a
// whole thing in all its paints; the paints themselves are tune values, shared by every thing.
import { Color, Vector2 } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import { withCasters, withLit } from './casters';
import type { Caster } from './casters';
import { createToon, PLAIN_LOOK } from './toon';
import type { Toon } from './toon';

/** The paints, in the order of their numbers. */
export const PAINTS = ['wall', 'roof', 'cocoa', 'rose', 'cream', 'mist', 'straw', 'plate', 'berry', 'leaf', 'sponge', 'mat', 'seat', 'candy', 'flame', 'glow'] as const;
export type Paint = (typeof PAINTS)[number];

export const paintOf = (name: Paint): number => PAINTS.indexOf(name);

export interface LumpToon extends Toon {
  /** 0 .. 1: how lit up. */
  lit: { value: number };
  /** What stands between it and the sun now (only of a material made with `shaded`). */
  shade(casters: readonly Caster[]): void;
}

// ASCII only (tests/glsl-ascii.test.ts).
const N = PAINTS.length;
const VERTEX_PARS = /* glsl */ `
attribute float lumpPaint;          // which paint
uniform vec3 uPaint[${N * 3}];      // sunny, middle, shade of each
uniform vec2 uPaintOwn[${N}];       // softness of its ramp (times the shared one), shift of it
varying vec3 vPaintLight;
varying vec3 vPaintMid;
varying vec3 vPaintDark;
varying vec2 vPaintOwn;
`;
const VERTEX_MAIN = /* glsl */ `
#include <begin_vertex>
int lpAt = int(lumpPaint + 0.5);
vPaintLight = uPaint[lpAt * 3];
vPaintMid = uPaint[lpAt * 3 + 1];
vPaintDark = uPaint[lpAt * 3 + 2];
vPaintOwn = uPaintOwn[lpAt];
`;
const FRAGMENT_PARS = /* glsl */ `
varying vec3 vPaintLight;
varying vec3 vPaintMid;
varying vec3 vPaintDark;
varying vec2 vPaintOwn;
`;
/** Lines of the toon's fragment shader (./glsl/toon.ts) and what they become. */
const SWAPS: readonly (readonly [string, string])[] = [
  ['tnT += uToonOwn.y;', 'tnT += vPaintOwn.y;'],
  ['float tnSoft = uToonRamp.z * uToonOwn.x;', 'float tnSoft = uToonRamp.z * vPaintOwn.x;'],
  ['mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB)', 'mix(mix(vPaintDark, vPaintMid, tnA), vPaintLight, tnB)'],
];

interface Palette {
  colours: { value: Color[] };
  own: { value: Vector2[] };
}
const palettes = new WeakMap<object, Palette>();

/** The paints as uniforms: one set for each tune store, following it. */
function paletteOf(tune: Tune): Palette {
  let p = palettes.get(tune);
  if (p) return p;
  const made: Palette = {
    colours: { value: Array.from({ length: N * 3 }, () => new Color()) },
    own: { value: Array.from({ length: N }, () => new Vector2(1, 0)) },
  };
  p = made;
  const read = (): void => {
    PAINTS.forEach((name, i) => {
      made.colours.value[i * 3].set(tune.get(`paint.${name}Light` as 'paint.wallLight'));
      made.colours.value[i * 3 + 1].set(tune.get(`paint.${name}Mid` as 'paint.wallMid'));
      made.colours.value[i * 3 + 2].set(tune.get(`paint.${name}Dark` as 'paint.wallDark'));
      // (the pale ones have a softer, sunnier ramp, as the sheep's wool has)
      const pale = name === 'wall' || name === 'cream' || name === 'flame' || name === 'glow';
      made.own.value[i].set(tune.get(pale ? 'paint.paleSoft' : 'paint.soft'), tune.get(pale ? 'paint.paleShift' : 'paint.shift'));
    });
  };
  read();
  tune.onChange((path) => {
    if (path.startsWith('paint.')) read();
  });
  palettes.set(tune, made);
  return made;
}

/** `shaded`: things can throw shadows on it (shade()). */
export function lumpMaterial(tune: Tune, shaded = false): LumpToon {
  const toon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff', crease: 1 });
  const palette = paletteOf(tune);
  const before = toon.material.onBeforeCompile.bind(toon.material);
  toon.material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPaint = palette.colours;
    shader.uniforms.uPaintOwn = palette.own;
    const swap = (source: string, from: string, to: string): string => {
      if (!source.includes(from)) throw new Error(`lump material: ${from} not found in the toon shader`);
      return source.replace(from, to);
    };
    shader.vertexShader = VERTEX_PARS + swap(shader.vertexShader, '#include <begin_vertex>', VERTEX_MAIN);
    let f = shader.fragmentShader;
    for (const [from, to] of SWAPS) f = swap(f, from, to);
    shader.fragmentShader = FRAGMENT_PARS + f;
  };
  const key = toon.material.customProgramCacheKey.bind(toon.material);
  toon.material.customProgramCacheKey = () => `${key()}-lumps`;
  const lit = withLit(toon.material, 'vec3(0.13, 0.10, 0.05)');
  const shade = shaded ? withCasters(toon.material, () => tune.get('stations.shadeSoft')) : () => {};
  return { material: toon.material, set: toon.set, dispose: toon.dispose, lit, shade };
}

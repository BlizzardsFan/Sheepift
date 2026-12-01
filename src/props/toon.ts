import { Color, MeshLambertMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { Tune } from '../config/tune';
import { cloudOnThings, sunOn } from '../world/sun';
import { toonFragmentMain, toonFragmentPars, toonVertexNormal, toonVertexPars, toonVertexWorld } from './glsl/toon';

/** What differs from one toon material to the next. The ramp itself (tune `toon.*`) is shared. */
export interface ToonLook {
  /** '#rrggbb', from the sunny side to the shade. */
  light: string;
  mid: string;
  dark: string;
  /**
   * How much of the whole lump's normal is mixed into each clump's own: 0 = every ball shaded
   * by itself, 1 = shaded as one smooth mass. Only for puffs (src/props/puff.ts).
   */
  blend: number;
  /** Stretch of the whole lump's normal along x, y, z: [1, 1, 1] for a ball, 1 / size for an ellipsoid. */
  round: readonly [number, number, number];
  /**
   * Shade that does not come from the sun, each in ramp units (the ramp runs 0 .. 1; a point
   * is moved that far towards the dark colour). Only for puffs.
   * `crease`: in the valleys between clumps.
   */
  crease: number;
  /** `inside`: in pockets near the middle of the lump, fading out between insideFrom and insideTo lump radii. */
  inside: number;
  insideFrom: number;
  insideTo: number;
  /** `under`: low on the lump, fading out between underFrom and underTo (-1 = its bottom, 1 = its top). */
  under: number;
  underFrom: number;
  underTo: number;
  /**
   * This material's own ramp: `rampSoft` times the shared softness (tune `toon.soft`) of both
   * borders, and `rampShift` added to the ramp position (+ = towards the sunny colour). 1 and 0
   * = the shared ramp, exactly.
   */
  rampSoft: number;
  rampShift: number;
}

/** A look with no puff shading: for a plain mesh, or as a base to spread into another look. */
export const PLAIN_LOOK = {
  blend: 0,
  round: [1, 1, 1],
  crease: 0,
  inside: 0,
  insideFrom: 0,
  insideTo: 1,
  under: 0,
  underFrom: -1,
  underTo: 1,
  rampSoft: 1,
  rampShift: 0,
} as const satisfies Partial<ToonLook>;

export interface Toon {
  material: MeshLambertMaterial;
  /** Change colours or blend; only the given keys change. */
  set(look: Partial<ToonLook>): void;
  /** Stop following tune and free the material. */
  dispose(): void;
}

/**
 * The shared shading of trees, sheep and clouds: three flat colours picked by the angle to the
 * sun (half-lambert), a cast shadow that moves a surface down the ramp instead of blackening
 * it, and darker valleys, pockets and undersides on a puff. Lights, shadow maps and instancing are
 * three's own (MeshLambertMaterial); only the final colour is ours.
 *
 * Every colour and number is a uniform, so all toon materials share one program.
 */
export function createToon(tune: Tune, look: ToonLook): Toon {
  const uniforms = {
    uToonLight: { value: new Color() },
    uToonMid: { value: new Color() },
    uToonDark: { value: new Color() },
    uToonRamp: { value: new Vector4() },
    uToonWrap: { value: new Vector3() },
    uToonRound: { value: new Vector4(1, 1, 1, 0) },
    uToonDeep: { value: new Vector4(0, 0, 0, 1) },
    uToonUnder: { value: new Vector3(0, -1, 1) },
    uToonOwn: { value: new Vector2(1, 0) },
  };

  const material = new MeshLambertMaterial({ color: '#ffffff' });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const at = (source: string, token: string, replacement: string): string => {
      // three renames or reorders its chunks without an error; fail loudly instead.
      if (!source.includes(token)) throw new Error(`toon material: ${token} not found in the three.js shader`);
      return source.replace(token, replacement);
    };
    Object.assign(shader.uniforms, cloudOnThings);
    shader.vertexShader =
      toonVertexPars +
      at(
        at(shader.vertexShader, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${toonVertexNormal}`),
        '#include <project_vertex>',
        `#include <project_vertex>\n${toonVertexWorld}`,
      );
    shader.fragmentShader = toonFragmentPars + at(shader.fragmentShader, '#include <opaque_fragment>', toonFragmentMain);
  };
  material.customProgramCacheKey = () => 'paper-pasture-toon-3';

  const applyRamp = (): void => {
    uniforms.uToonRamp.value.set(
      tune.get('toon.cut1'),
      tune.get('toon.cut2'),
      tune.get('toon.soft'),
      tune.get('toon.shadowLight'),
    );
    uniforms.uToonWrap.value.set(tune.get('toon.wrapScale'), tune.get('toon.wrapBias'), tune.get('toon.shadowFade'));
  };
  const set = (next: Partial<ToonLook>): void => {
    if (next.light !== undefined) uniforms.uToonLight.value.set(next.light);
    if (next.mid !== undefined) uniforms.uToonMid.value.set(next.mid);
    if (next.dark !== undefined) uniforms.uToonDark.value.set(next.dark);
    const round = uniforms.uToonRound.value;
    if (next.round !== undefined) round.set(next.round[0], next.round[1], next.round[2], round.w);
    if (next.blend !== undefined) round.w = next.blend;
    const deep = uniforms.uToonDeep.value;
    if (next.crease !== undefined) deep.x = next.crease;
    if (next.inside !== undefined) deep.y = next.inside;
    if (next.insideFrom !== undefined) deep.z = next.insideFrom;
    if (next.insideTo !== undefined) deep.w = next.insideTo;
    const under = uniforms.uToonUnder.value;
    if (next.under !== undefined) under.x = next.under;
    if (next.underFrom !== undefined) under.y = next.underFrom;
    if (next.underTo !== undefined) under.z = next.underTo;
    if (next.rampSoft !== undefined) uniforms.uToonOwn.value.x = next.rampSoft;
    if (next.rampShift !== undefined) uniforms.uToonOwn.value.y = next.rampShift;
    // smoothstep needs its two edges apart and in order.
    deep.w = Math.max(deep.w, deep.z + 1e-3);
    under.z = Math.max(under.z, under.y + 1e-3);
  };

  // The cloud shadows are only compiled in while the sun look is on (TN_SUN), so with it off the
  // program is exactly the one without them. Turning it on or off recompiles the toon materials.
  const applySun = (): void => {
    const on = sunOn(tune);
    if (on === (material.defines !== undefined && 'TN_SUN' in material.defines)) return;
    const defines = (material.defines ??= {});
    if (on) defines.TN_SUN = '';
    else delete defines.TN_SUN;
    material.needsUpdate = true;
  };
  applyRamp();
  applySun();
  set(look);
  const stop = tune.onChange((path) => {
    if (path.startsWith('toon.')) applyRamp();
    if (path === 'sun.on') applySun();
  });

  return {
    material,
    set,
    dispose(): void {
      stop();
      material.dispose();
    },
  };
}

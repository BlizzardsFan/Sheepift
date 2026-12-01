// The carpet look of the grass (tune `flowers`, ?variant=flowers=on): big soft warm and cool
// patches in the ground's colour and more kinds of tuft. The shader code for it is only compiled
// in with the define CG_CARPET, so with the look off the programs are exactly the ones without it.
import type { Material, Vector2, Vector4 } from 'three';
import type { Tune } from '../../config/tune';

interface CarpetUniforms {
  uCardTint: { value: Vector4 };
  uCardTintHue: { value: Vector4 };
  uCardTintLight: { value: Vector2 };
}

interface TuftUniforms {
  uTuftVary: { value: Vector4 };
  uTuftTall: { value: Vector4 };
}

export function applyCarpet(tune: Tune, common: CarpetUniforms, tufts: TuftUniforms): void {
  const on = tune.get('flowers.on');
  const f = (key: string): number => tune.get(`flowers.${key}` as never) as number;
  common.uCardTint.value.set(f('tintSize'), on ? f('tintWarm') : 0, on ? f('tintCool') : 0, f('tintSoft'));
  const rad = Math.PI / 180;
  common.uCardTintHue.value.set(f('warmHue') * rad, f('coolHue') * rad, f('warmSat'), f('coolSat'));
  common.uCardTintLight.value.set(f('warmLight'), f('coolLight'));
  tufts.uTuftVary.value.set(on ? f('tuftSize') : 0, on ? f('tuftTurn') : 0, on ? f('tuftHue') : 0, on ? f('tuftLight') : 0);
  tufts.uTuftTall.value.set(on ? f('tallShare') : 0, f('tallSize'), f('tuftPatch'), 0);
}

/** Compile the carpet code into these materials, or take it out again (on a change of flowers.on). */
export function carpetDefine(materials: readonly Material[], on: boolean): void {
  setDefine(materials, 'CG_CARPET', on);
}

/** Set or clear one define on these materials; a material is only recompiled when it changes. */
export function setDefine(materials: readonly Material[], name: string, on: boolean): void {
  for (const m of materials) {
    const holder = m as Material & { defines?: Record<string, unknown> };
    if (on === (holder.defines !== undefined && name in holder.defines)) continue;
    const d = (holder.defines ??= {});
    if (on) d[name] = '';
    else delete d[name];
    m.needsUpdate = true;
  }
}

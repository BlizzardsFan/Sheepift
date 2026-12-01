// The soil stepping back so the green stands out (tune `green`, ?variant=green=on): cooler, darker,
// darker still next to the grass, and the warm soil again along the paper's ragged edge. Drawn in
// the ground's shader (./glsl.ts cardsGroundMain) only with the define CG_GREEN, so with the look
// off the program is exactly the one without it.
import { Color, Vector4 } from 'three';
import type { Material } from 'three';
import type { Tune } from '../../config/tune';
import { setDefine } from './carpet';

export function greenSoilUniforms() {
  return {
    uGreenSoil: { value: new Vector4(0, 1, 1, 0.3) },
    uGreenCool: { value: new Color() },
    uGreenEdge: { value: 1 },
  };
}

export function applyGreenSoil(tune: Tune, u: ReturnType<typeof greenSoilUniforms>, ground: Material): void {
  setDefine([ground], 'CG_GREEN', tune.get('green.on'));
  u.uGreenSoil.value.set(tune.get('green.soilCoolShare'), tune.get('green.soilDark'), tune.get('green.nearDark'), tune.get('green.nearWidth'));
  u.uGreenCool.value.set(tune.get('green.soilCool'));
  u.uGreenEdge.value = tune.get('green.edgeWidth');
}

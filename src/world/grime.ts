// The paving grown old (tune `mood`, the yard* values): soot, burnt and pale bricks, oil, warning
// stripes round the machines, drains, ruts, and the kerb the paving ends at. Only the uniforms
// are here; what they draw is glsl/grime.ts, pasted into the ground's paving (glsl/ground.ts).
// With every strength at 0 and no kerb the shader skips all of it.
import { Color, Vector4 } from 'three';
import type { Tune } from '../config/tune';

export interface Yard {
  /** For the ground (names as in glsl/grime.ts). */
  readonly uniforms: {
    uYardOn: { value: number };
    uYardSoot: { value: Vector4 };
    uYardBrick: { value: Vector4 };
    uYardOil: { value: Vector4 };
    uYardSootColor: { value: Color };
    uYardOilColor: { value: Color };
    uYardKerb: { value: Vector4 };
    uYardKerbColor: { value: Color };
    uYardHazard: { value: Vector4 };
    uYardHazardColor: { value: Color };
    uYardDrain: { value: Vector4[] };
    uYardIron: { value: Vector4 };
    uYardIronColor: { value: Color };
    uYardRut: { value: Vector4 };
    uYardRutLook: { value: Vector4 };
    uYardCloud: { value: number };
  };
  /** Read the tune values again. */
  apply(): void;
}

const made = new WeakMap<object, Yard>();

/** The dirt on the paving of this tune store. */
export function yardOf(tune: Tune): Yard {
  const have = made.get(tune);
  if (have) return have;
  const uniforms: Yard['uniforms'] = {
    uYardOn: { value: 0 },
    uYardSoot: { value: new Vector4() },
    uYardBrick: { value: new Vector4() },
    uYardOil: { value: new Vector4() },
    uYardSootColor: { value: new Color() },
    uYardOilColor: { value: new Color() },
    uYardKerb: { value: new Vector4() },
    uYardKerbColor: { value: new Color() },
    uYardHazard: { value: new Vector4() },
    uYardHazardColor: { value: new Color() },
    uYardDrain: { value: [new Vector4(), new Vector4()] },
    uYardIron: { value: new Vector4() },
    uYardIronColor: { value: new Color() },
    uYardRut: { value: new Vector4() },
    uYardRutLook: { value: new Vector4() },
    uYardCloud: { value: 1 },
  };
  const yard: Yard = {
    uniforms,
    apply() {
      const soot = tune.get('mood.yardSoot');
      const near = tune.get('mood.yardSootNear');
      const odd = tune.get('mood.yardOdd');
      const oil = tune.get('mood.yardOil');
      const kerb = tune.get('mood.yardKerbInset');
      const hazard = tune.get('mood.yardHazard');
      const drain = tune.get('mood.yardDrain');
      const rut = tune.get('mood.yardRut');
      const cloud = tune.get('mood.yardCloudShade');
      uniforms.uYardOn.value = soot > 0 || near > 0 || odd > 0 || oil > 0 || kerb > 0 || hazard > 0 || drain > 0 || rut > 0 || cloud < 1 ? 1 : 0;
      uniforms.uYardSoot.value.set(soot, tune.get('mood.yardSootSize'), near, tune.get('mood.yardSootReach'));
      uniforms.uYardBrick.value.set(odd, tune.get('mood.yardBurnt'), tune.get('mood.yardPale'), 0);
      uniforms.uYardOil.value.set(oil, tune.get('mood.yardOilShare'), tune.get('mood.yardOilSize'), 0);
      uniforms.uYardSootColor.value.set(tune.get('mood.yardSootColor'));
      uniforms.uYardOilColor.value.set(tune.get('mood.yardOilColor'));
      uniforms.uYardKerb.value.set(kerb, tune.get('mood.yardKerbWidth'), tune.get('mood.yardKerbStone'), tune.get('mood.yardKerbDirt'));
      uniforms.uYardKerbColor.value.set(tune.get('mood.yardKerbColor'));
      uniforms.uYardHazard.value.set(hazard, tune.get('mood.yardHazardWidth'), tune.get('mood.yardHazardStripe'), tune.get('mood.yardHazardWorn'));
      uniforms.uYardHazardColor.value.set(tune.get('mood.yardHazardColor'));
      const half = tune.get('mood.yardDrainWidth') / 2;
      uniforms.uYardDrain.value[0].set(tune.get('mood.yardDrain1From'), tune.get('mood.yardDrain1To'), tune.get('mood.yardDrain1Z'), tune.get('mood.yardDrain1To') > tune.get('mood.yardDrain1From') ? half : 0);
      uniforms.uYardDrain.value[1].set(tune.get('mood.yardDrain2From'), tune.get('mood.yardDrain2To'), tune.get('mood.yardDrain2Z'), tune.get('mood.yardDrain2To') > tune.get('mood.yardDrain2From') ? half : 0);
      uniforms.uYardIron.value.set(drain, tune.get('mood.yardDrainSlot'), tune.get('mood.yardDrainPiece'), tune.get('mood.yardDrainWet'));
      uniforms.uYardIronColor.value.set(tune.get('mood.yardIronColor'));
      uniforms.uYardRut.value.set(tune.get('mood.yardRutFromX'), tune.get('mood.yardRutFromZ'), tune.get('mood.yardRutToX'), tune.get('mood.yardRutToZ'));
      uniforms.uYardCloud.value = cloud;
      uniforms.uYardRutLook.value.set(rut, tune.get('mood.yardRutGauge'), tune.get('mood.yardRutWidth'), tune.get('mood.yardRutWander'));
    },
  };
  yard.apply();
  tune.onChange((path) => {
    if (path.startsWith('mood.yard')) yard.apply();
  });
  made.set(tune, yard);
  return yard;
}

import { Color, Vector2, Vector3, Vector4 } from 'three';
import type { Tune } from '../config/tune';
import { TURF_LOOKS } from './glsl/turf';
import { sunDirection } from './lights';

export interface TurfUniforms {
  /** For a material that pastes in glsl/turf.ts and glsl/look.ts (names as there). Shared: hand the same objects to every such material. */
  uniforms: Record<string, { value: unknown }>;
  /** Read everything from tune again. */
  apply(): void;
}

const LEVEL_KEYS = ['grass.level1', 'grass.level2', 'grass.level3', 'grass.level4'] as const;
const ANGLE_KEYS = ['grass.angle1', 'grass.angle2', 'grass.angle3', 'grass.angle4'] as const;
const TICK_KEYS = ['grass.ticks1', 'grass.ticks2', 'grass.ticks3', 'grass.ticks4'] as const;

/**
 * The numbers and colours of the soil and the grass levels (the uniforms of glsl/look.ts: uTurf*,
 * uSoil*, uFlower*, uClover*) and of the edges of the sheets (glsl/turf.ts: uEdge*), from tune.
 */
export function turfUniforms(tune: Tune): TurfUniforms {
  const u = {
    uTurfBase: { value: Array.from({ length: TURF_LOOKS }, () => new Color()) },
    uTurfLay: { value: Array.from({ length: TURF_LOOKS }, () => new Vector4(1, 0, 1, 1)) },
    uTurfStreak: { value: new Vector4() },
    uTurfStreakMix: { value: new Vector4() },
    uSoilStreak: { value: new Vector4() },
    uSoilStreakMix: { value: new Vector4() },
    uTurfTick: { value: new Vector4() },
    uTurfTickMix: { value: new Vector4() },
    uTurfTickShare: { value: new Vector4() },
    uTurfTint: { value: Array.from({ length: 4 }, () => new Vector3(1, 1, 1)) },
    uSoilTint: { value: Array.from({ length: 2 }, () => new Vector3(1, 1, 1)) },
    uSoilMottle: { value: new Vector4() },
    uSoilTone: { value: [new Color(), new Color(), new Color()] },
    uSoilCross: { value: new Vector2() },
    uFlower: { value: new Vector4() },
    uFlowerMix: { value: new Vector4() },
    uFlowerColor: { value: [new Color(), new Color(), new Color()] },
    uClover: { value: new Vector4() },
    uCloverColor: { value: [new Color(), new Color()] },
    uTurfSqueeze: { value: 1 },
    uEdgeWobble: { value: new Vector4() },
    uEdgeSoft: { value: 0 },
    uEdgeFray: { value: new Vector4() },
    uEdgeRim: { value: new Vector4() },
    uEdgeRimColor: { value: new Color() },
    uEdgeWall: { value: new Vector4() },
    uEdgeWallColor: { value: new Color() },
    uEdgeShadow: { value: new Vector4() },
    uEdgeShadowColor: { value: new Color() },
  };
  const a = new Color();
  const b = new Color();
  const rad = Math.PI / 180;
  /** What a stroke multiplies the ground by: its colour over the colour of the ground it was picked on (linear light). */
  const tint = (out: Vector3, stroke: string, base: string): void => {
    a.set(stroke);
    b.set(base);
    out.set(a.r / b.r, a.g / b.g, a.b / b.b);
  };

  const apply = (): void => {
    u.uTurfBase.value[0].set(tune.get('soil.color'));
    LEVEL_KEYS.forEach((key, i) => u.uTurfBase.value[i + 1].set(tune.get(key)));
    const soilAngle = tune.get('soil.strokeAngle') * rad;
    u.uTurfLay.value[0].set(Math.cos(soilAngle), Math.sin(soilAngle), tune.get('soil.strokeStrength'), tune.get('soil.pebbleStrength'));
    ANGLE_KEYS.forEach((key, i) => {
      const angle = tune.get(key) * rad;
      u.uTurfLay.value[i + 1].set(Math.cos(angle), Math.sin(angle), tune.get('grass.strokeStrength'), tune.get('grass.tickStrength'));
    });
    // Angles in tune are degrees either side; the shader wants the sideways drift per metre of
    // stroke, from one extreme to the other.
    u.uTurfStreak.value.set(
      tune.get('grass.strokeLength'),
      tune.get('grass.strokeGap'),
      tune.get('grass.strokeWidth') / 2,
      2 * Math.tan(tune.get('grass.strokeTurn') * rad),
    );
    u.uTurfStreakMix.value.set(
      tune.get('grass.strokeShortest'),
      tune.get('grass.strokeDensity'),
      tune.get('grass.strokeLightShare'),
      tune.get('grass.strokeSoft'),
    );
    u.uSoilStreak.value.set(
      tune.get('soil.strokeLength'),
      tune.get('soil.strokeGap'),
      tune.get('soil.strokeWidth') / 2,
      2 * Math.tan(tune.get('soil.strokeTurn') * rad),
    );
    u.uSoilStreakMix.value.set(
      tune.get('soil.strokeShortest'),
      tune.get('soil.strokeDensity'),
      tune.get('soil.strokeLightShare'),
      tune.get('soil.strokeSoft'),
    );
    u.uTurfTick.value.set(
      tune.get('grass.tickCell'),
      tune.get('grass.tickLength'),
      tune.get('grass.dabLength'),
      2 * Math.tan(tune.get('grass.tickTurn') * rad),
    );
    u.uTurfTickMix.value.set(
      tune.get('grass.tickWidth') / 2,
      tune.get('grass.dabWidth') / 2,
      tune.get('grass.dabShare'),
      tune.get('grass.tickShortest'),
    );
    u.uTurfTickShare.value.set(...(TICK_KEYS.map((key) => tune.get(key)) as [number, number, number, number]));
    tint(u.uTurfTint.value[0], tune.get('grass.strokeLight'), tune.get('grass.strokeBase'));
    tint(u.uTurfTint.value[1], tune.get('grass.strokeDark'), tune.get('grass.strokeBase'));
    tint(u.uTurfTint.value[2], tune.get('grass.tickColor'), tune.get('grass.strokeBase'));
    tint(u.uTurfTint.value[3], tune.get('grass.dabColor'), tune.get('grass.strokeBase'));
    tint(u.uSoilTint.value[0], tune.get('soil.strokeLight'), tune.get('soil.color'));
    tint(u.uSoilTint.value[1], tune.get('soil.strokeDark'), tune.get('soil.color'));
    u.uSoilMottle.value.set(
      tune.get('soil.patchSize'),
      tune.get('soil.patchStrength'),
      tune.get('soil.pebbleCell'),
      tune.get('soil.pebbleShare'),
    );
    u.uSoilCross.value.set(tune.get('soil.strokeCross') * rad, tune.get('soil.strokeArea'));
    u.uSoilTone.value[0].set(tune.get('soil.dark'));
    u.uSoilTone.value[1].set(tune.get('soil.light'));
    u.uSoilTone.value[2].set(tune.get('soil.pebble'));
    u.uFlower.value.set(
      tune.get('grass.flowerCell'),
      tune.get('grass.flowerSize') / 2,
      tune.get('grass.flowerSizeJitter'),
      tune.get('grass.flowerOpacity'),
    );
    u.uFlowerMix.value.set(
      tune.get('grass.flowers3'),
      tune.get('grass.flowers4'),
      tune.get('grass.flowerWhiteShare'),
      tune.get('grass.flowerPinkShare'),
    );
    u.uFlowerColor.value[0].set(tune.get('grass.flowerYellow'));
    u.uFlowerColor.value[1].set(tune.get('grass.flowerPink'));
    u.uFlowerColor.value[2].set(tune.get('grass.flowerWhite'));
    u.uClover.value.set(
      tune.get('grass.cloverCell'),
      tune.get('grass.cloverLeaf'),
      tune.get('grass.cloverShare'),
      tune.get('grass.cloverOpacity'),
    );
    u.uCloverColor.value[0].set(tune.get('grass.cloverColor'));
    u.uCloverColor.value[1].set(tune.get('grass.cloverMark'));
    // Seen from the tilted camera, depth is squeezed by sin(pitch); dots are stretched by the same.
    u.uTurfSqueeze.value = Math.sin(tune.get('camera.pitch') * rad);

    // sheet.thickness: 1 = sheets of paper lying on each other (a pale cut edge, a side, a
    // shadow), 0 = all painted on one flat surface with soft borders. In between, less of each.
    const thick = tune.get('sheet.thickness');
    u.uEdgeWobble.value.set(
      tune.get('sheet.wobble'),
      tune.get('sheet.wobbleFreq'),
      tune.get('sheet.wobbleFine'),
      tune.get('sheet.wobbleFineFreq'),
    );
    u.uEdgeSoft.value = tune.get('sheet.flatSoft') * (1 - thick);
    u.uEdgeFray.value.set(
      tune.get('sheet.fray'),
      tune.get('sheet.frayFreq'),
      tune.get('sheet.frayFine'),
      tune.get('sheet.frayFineFreq'),
    );
    u.uEdgeRim.value.set(
      tune.get('sheet.rimWidth'),
      tune.get('sheet.rim') * thick,
      tune.get('sheet.footWidth'),
      tune.get('sheet.foot') * thick,
    );
    u.uEdgeRimColor.value.set(tune.get('sheet.rimColor'));
    u.uEdgeWall.value.set(tune.get('sheet.wall') * thick, tune.get('sheet.wallStrength') * Math.min(1, thick * 4), 0, 0);
    u.uEdgeWallColor.value.set(tune.get('sheet.wallColor'));
    // A step towards the sun on the ground, one layer's reach long.
    const sun = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    const flat = Math.hypot(sun[0], sun[2]) || 1;
    const reach = tune.get('sheet.shadowReach') * thick;
    u.uEdgeShadow.value.set(
      (sun[0] / flat) * reach,
      (sun[2] / flat) * reach,
      tune.get('sheet.shadowSoft'),
      tune.get('sheet.shadowStrength') * Math.min(1, thick * 4),
    );
    u.uEdgeShadowColor.value.set(tune.get('sheet.shadowColor'));
  };
  apply();
  return { uniforms: u, apply };
}

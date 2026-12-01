// The floor's paints: flat matte colours shaded as the first level's clay things are (its ramp of
// three tones multiplied onto each), one material a colour, shared by everything of that colour.
// `frame` is the pale sand of the dashes that mark a line not bought yet, `slat` the dark mauve
// grey the slats on the goods belts and the trough's floor were (so the cream goods stand out on
// them), `chevron` the sand of the chevrons that slide along them now.
import { Color } from 'three';
import type { Material } from 'three';
import type { Tune } from '../../config/tune';
import { createToon, PLAIN_LOOK } from '../../props/toon';

export const PAINTS = ['brick', 'brickDeep', 'grey', 'cream', 'yellow', 'blue', 'red', 'road', 'blank', 'frame', 'slat', 'chevron'] as const;
export type Paint = (typeof PAINTS)[number];

export interface Paints {
  of(name: Paint): Material;
}

export interface FloorPaints extends Paints {
  /** The same paint see-through, `opacity` of it showing (one material a paint; the last opacity asked for wins). */
  faded(name: Paint, opacity: number): Material;
  /** Draw a paint in another of the floor's colours (a tune level3scene key, as `chevron2`), or its own again (null). */
  colourOf(name: Paint, key: string | null): void;
}

export function buildPaints(tune: Tune): FloorPaints {
  const base = new Color();
  const ramp = new Color();
  const tone = (name: Paint, step: 'clayLight' | 'clayMid' | 'clayDark'): string =>
    `#${base.set(tune.get(`level3scene.${name}`)).multiply(ramp.set(tune.get(`stations.${step}`))).getHexString()}`;
  /** A paint drawn in another tune colour than its own (colourOf). */
  const instead = new Map<Paint, string>();
  const look = (name: Paint): { light: string; mid: string; dark: string } => {
    const key = (instead.get(name) ?? name) as Paint;
    return { light: tone(key, 'clayLight'), mid: tone(key, 'clayMid'), dark: tone(key, 'clayDark') };
  };
  const toons = new Map(PAINTS.map((name) => [name, createToon(tune, { ...PLAIN_LOOK, ...look(name) })]));
  const thin = new Map<Paint, ReturnType<typeof createToon>>();
  tune.onChange((path) => {
    if (!path.startsWith('level3scene.') && !path.startsWith('stations.clay')) return;
    for (const name of PAINTS) toons.get(name)!.set(look(name));
    for (const [name, toon] of thin) toon.set(look(name));
  });
  return {
    of: (name) => toons.get(name)!.material,
    colourOf(name, key) {
      if ((instead.get(name) ?? null) === key) return;
      if (key === null) instead.delete(name);
      else instead.set(name, key);
      toons.get(name)!.set(look(name));
    },
    faded(name, opacity) {
      let toon = thin.get(name);
      if (!toon) {
        toon = createToon(tune, { ...PLAIN_LOOK, ...look(name) });
        toon.material.transparent = true;
        toon.material.depthWrite = false;
        thin.set(name, toon);
      }
      toon.material.opacity = opacity;
      return toon.material;
    },
  };
}

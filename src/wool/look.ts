import { Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { Tune } from '../config/tune';
import { puffGeometry } from '../props/puff';
import type { ToonLook } from '../props/toon';
import { woolPuffSpec } from './params';

/**
 * The shading of a loose puff: the colours and shade of the wool on the sheep (sheepLook.*), so
 * a puff that comes off a sheep is plainly a piece of it. A puff is a ball, so the lump's own
 * normal is not stretched.
 */
export function woolLook(tune: Tune): ToonLook {
  // The second sheep (tune sheepLook2.on) has its own wool: its colours and its softer shading.
  if (tune.get('sheepLook2.on')) {
    return {
      light: tune.get('sheepLook2.woolLight'),
      mid: tune.get('sheepLook2.woolMid'),
      dark: tune.get('sheepLook2.woolDark'),
      blend: tune.get('sheepLook2.normalBlend'),
      round: [1, 1, 1],
      crease: tune.get('sheepLook2.crease') * tune.get('wool.crease'),
      inside: 0,
      insideFrom: 0,
      insideTo: 1,
      under: tune.get('sheepLook2.under'),
      underFrom: tune.get('sheepLook2.underFrom'),
      underTo: tune.get('sheepLook2.underTo'),
      rampSoft: tune.get('sheepLook2.rampSoft'),
      rampShift: tune.get('sheepLook2.rampShift') + tune.get('wool.light'),
    };
  }
  return {
    light: tune.get('sheepLook.woolLight'),
    mid: tune.get('sheepLook.woolMid'),
    dark: tune.get('sheepLook.woolDark'),
    blend: tune.get('sheepLook.normalBlend'),
    round: [1, 1, 1],
    // A loose puff is a few big bumps, so its valleys cover much more of it than a sheep's do.
    crease: tune.get('sheepLook.crease') * tune.get('wool.crease'),
    inside: tune.get('sheepLook.inside'),
    insideFrom: tune.get('sheepLook.insideFrom'),
    insideTo: tune.get('sheepLook.insideTo'),
    under: tune.get('sheepLook.under'),
    underFrom: tune.get('sheepLook.underFrom'),
    underTo: tune.get('sheepLook.underTo'),
    rampSoft: tune.get('sheepLook.rampSoft'),
    rampShift: tune.get('sheepLook.rampShift') + tune.get('wool.light'),
  };
}

/** A loose puff as geometry of radius 1: scaled evenly so that its box is 2 across on average (the bumps stick out past the plain ball). */
export function woolPuffGeometry(tune: Tune, variant: number, fine = false): BufferGeometry {
  const geometry = puffGeometry(woolPuffSpec(tune, variant, fine));
  const size = geometry.boundingBox!.getSize(new Vector3());
  const fit = 6 / (size.x + size.y + size.z);
  geometry.scale(fit, fit, fit);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

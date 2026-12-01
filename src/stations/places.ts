// Where the first level's things stand on the map, out of tune stations.* (no three.js).
import type { Tune } from '../config/tune';
import { spotsOf } from './common';
import type { Place } from './common';
import { PLATE_TURNS } from './spots';

const DEG = Math.PI / 180;

/** How many plates there are at most. */
export const PLATES = PLATE_TURNS.length;

/** The two values plate i (0 ..) stands at. */
export const plateKeys = (i: number): readonly ['stations.cake1X', 'stations.cake1Z'] =>
  [`stations.cake${i + 1}X`, `stations.cake${i + 1}Z`] as unknown as readonly ['stations.cake1X', 'stations.cake1Z'];

export function standPlace(tune: Tune, level = tune.get('stations.standLevel')): Place {
  const spots = spotsOf(tune).stand[Math.max(0, Math.round(level) - 1)];
  return {
    x: tune.get('stations.standX'),
    z: tune.get('stations.standZ'),
    turn: (spots.turn ?? 0) + tune.get('stations.standTurn') * DEG,
    scale: tune.get('stage.unit') * tune.get('stations.standSize'),
  };
}

export function cakePlace(tune: Tune, i: number): Place {
  const [x, z] = plateKeys(i);
  const look = tune.get('stations.look');
  return {
    x: tune.get(x),
    z: tune.get(z),
    turn: look === 'clay' ? PLATE_TURNS[i] : 0,
    scale: tune.get('stage.unit') * tune.get(look === 'model' ? 'stations.cakeSize' : 'stations.cakePuffSize'),
  };
}

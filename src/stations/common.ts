// What the first level's things share: what they are given, and where they stand.
import type { Tune } from '../config/tune';
import type { Life } from '../level1/api';
import type { Stations } from '../host/api';
import { SPOTS } from './spots';
import type { Look, Spots } from './spots';

/** One of three, by the set of things that is drawn (tune stations.look). */
export const byLook = <T>(tune: Tune, values: Record<Look, T>): T => values[tune.get('stations.look')];

/** Where things are on the set that is drawn. */
export const spotsOf = (tune: Tune): Spots => SPOTS[tune.get('stations.look')];

/** A thing that happened on one of them, for the picture and the sound. */
export type Beat =
  /** A sheep jumped on or in. */
  | 'in'
  /** It starts. */
  | 'go'
  /** A layer of wool went up (stand), a bite was taken (cake), the house was knocked from inside. */
  | 'tick'
  /** The candle is out; a heart came out of a chimney (`n`: which of this run). */
  | 'blow'
  /** The one moment it is all about: the wool is off, the sheep has grown, the house throws them out. */
  | 'pop'
  /** It is ready again. */
  | 'fresh';

export interface StationDeps {
  tune: Tune;
  life: Life;
  stations: Stations;
  /** A sheep's own size (1 = a grown one), 1 for an unknown one. */
  scaleOf(id: number): number;
  /** Where a sheep is on the map, or null. */
  spotOf(id: number): { x: number; z: number } | null;
  beat(what: Beat, at: { x: number; y: number; z: number; id?: number; n?: number; worth?: number; size?: number }): void;
}

/** Where a thing stands on the map (turned: radians), and metres per unit of its model. */
export interface Place {
  x: number;
  z: number;
  turn: number;
  scale: number;
}

/** A spot of the thing's own frame (model units) on the map. */
export function onMap(p: Place, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(p.turn);
  const s = Math.sin(p.turn);
  return { x: p.x + (x * c + z * s) * p.scale, z: p.z + (-x * s + z * c) * p.scale };
}

/** A map spot in the thing's own frame (model units). */
export function inFrame(p: Place, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(p.turn);
  const s = Math.sin(p.turn);
  const dx = (x - p.x) / p.scale;
  const dz = (z - p.z) / p.scale;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

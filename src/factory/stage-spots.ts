// Where the parts of each model are, in the model's own units (one sheep length; foot in the middle
// at the origin, front towards +z), read off the models on screen with tune stage.marks on. The
// rules (./slice.ts) put the way into the machine, the cans' way out, the pen's inside and the
// slots of the rack here, so they follow whichever model stands.
import type { FactoryAge } from '../props/factory-models';

export type Spot3 = readonly [number, number, number];

export interface CannerSpots {
  /** The way in: middle (x, y = height of its rim, z) and radius. */
  mouth: readonly [number, number, number, number];
  /** Where a can comes out (x, y, z) and the way it is thrown on the ground (dx, dz; any length). */
  chute: readonly [number, number, number, number, number];
  /** Chimney tops: smoke leaves here (the late one smokes all the time, every one puffs on a chew). */
  chimneys: readonly Spot3[];
  /** Red lamps (only the late one's are lit). */
  lamps: readonly Spot3[];
  /** What the sheep walk round: half its size across and front to back, from its middle (x, z) . */
  solid: readonly [number, number, number, number];
}

export const CANNER_SPOTS: Readonly<Record<FactoryAge, CannerSpots>> = {
  early: { mouth: [0.03, 1.6, -0.22, 0.34], chute: [0.82, 0.32, 0.35, 1, 0.35], chimneys: [[0.45, 1.5, -0.55]], lamps: [], solid: [0, -0.1, 0.85, 0.85] },
  mid: { mouth: [-0.62, 0.78, 0.12, 0.3], chute: [1.02, 0.32, 0.3, 1, 0.3], chimneys: [[0.3, 1.52, -0.42]], lamps: [], solid: [0, 0, 1.05, 0.95] },
  late: {
    mouth: [-0.6, 0.86, 0.05, 0.3],
    chute: [1.02, 0.3, 0.3, 1, 0.3],
    chimneys: [
      [0.08, 1.52, -0.32],
      [0.42, 1.52, -0.32],
    ],
    lamps: [
      [-0.28, 1.3, 0.38],
      [0.75, 1.15, 0.4],
    ],
    solid: [0, 0, 1.05, 0.55],
  },
};

export interface PenSpots {
  /** An open pen: its inside, middle (x, z) and half size across and front to back; the fence is round it. */
  inside?: readonly [number, number, number, number];
  /** A cabinet of cages: where a sheep stands in each (x, y = floor height, z), facing the camera. */
  cages?: readonly Spot3[];
  /** What the sheep walk round (a cabinet): middle (x, z) and half size. */
  solid?: readonly [number, number, number, number];
  lamps: readonly Spot3[];
}

export const PEN_SPOTS: Readonly<Record<FactoryAge, PenSpots>> = {
  early: { inside: [0, 0, 1.12, 1.12], lamps: [] },
  mid: { inside: [0, 0.02, 1.1, 1.08], lamps: [] },
  late: {
    cages: [
      [-0.85, 0.06, 0.05],
      [0, 0.06, 0.05],
      [0.85, 0.06, 0.05],
    ],
    solid: [0, -0.05, 1.28, 0.42],
    lamps: [[1.12, 2.08, 0.25]],
  },
};

export interface FeederSpots {
  /** Where a sheep stands to eat in each slot (x, z), facing the camera. */
  slots: readonly (readonly [number, number])[];
  /** What the sheep walk round: middle (x, z) and half size (the part behind the slots). */
  solid: readonly [number, number, number, number];
  lamps: readonly Spot3[];
}

export const FEEDER_SPOTS: Readonly<Record<FactoryAge, FeederSpots>> = {
  early: {
    slots: [
      [-0.68, 0.18],
      [0, 0.18],
      [0.68, 0.18],
    ],
    solid: [0, -0.25, 1.05, 0.1],
    lamps: [],
  },
  mid: {
    slots: [
      [-0.68, 0.2],
      [0, 0.2],
      [0.68, 0.2],
    ],
    solid: [0, -0.5, 1.05, 0.15],
    lamps: [],
  },
  late: {
    slots: [
      [-0.68, 0.25],
      [0, 0.25],
      [0.68, 0.25],
    ],
    solid: [0, -0.35, 1.05, 0.15],
    lamps: [[0.88, 1.6, -0.1]],
  },
};

export interface BeltSpots {
  /** The belt's top: its height, half its length (along x), half its width and its middle front to back (z). */
  top: number;
  halfLength: number;
  halfWidth: number;
  z: number;
}

export const BELT_SPOTS: Readonly<Record<FactoryAge, BeltSpots>> = {
  early: { top: 0.5, halfLength: 0.9, halfWidth: 0.28, z: 0.05 },
  mid: { top: 0.55, halfLength: 0.92, halfWidth: 0.3, z: 0.05 },
  late: { top: 0.42, halfLength: 0.92, halfWidth: 0.16, z: 0.02 },
};

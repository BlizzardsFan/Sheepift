// Where things are on the first level's things: in sheep lengths, the middle of the foot at the
// origin, the front towards +z (the camera). There are sets of things (tune stations.look):
// 'puff', lumps like the trees and the sheep (../props/level1-puffs.ts), and 'model', from files
// (public/props/l1-*.glb: ../props/level1-models.ts). A third, 'clay', has its own file
// (./clay-spots.ts).
import { CLAY_SPOTS } from './clay-spots';

export type Look = 'puff' | 'model' | 'clay';

/** A seat of the stand: where a sheep stands, and the way it faces (radians, 0 = the camera). */
export interface SeatSpot {
  x: number;
  z: number;
  heading: number;
}

export interface StandSpots {
  /** The disc's radius, its floor and the top of its cushions. */
  radius: number;
  floor: number;
  cushion: number;
  /** A cushion's radius. */
  pad: number;
  pole: { x: number; z: number };
  /** The pole is this much fatter than the first level's. */
  poleWide?: number;
  /** The whole thing is turned this far about the vertical (radians), so that the pole shows beside the sheep. */
  turn?: number;
  seats: readonly SeatSpot[];
}

const DEG = Math.PI / 180;

/** Levels 1, 2, 3 (of the models). */
export const STAND_SPOTS: readonly StandSpots[] = [
  { radius: 0.8, floor: 0.2, cushion: 0.36, pad: 0.36, pole: { x: 0, z: -0.24 }, seats: [{ x: 0, z: 0.38, heading: -16 * DEG }] },
  {
    radius: 1.1,
    floor: 0.2,
    cushion: 0.36,
    pad: 0.36,
    pole: { x: 0, z: 0 },
    seats: [
      { x: -0.61, z: 0, heading: -50 * DEG },
      { x: 0.61, z: 0, heading: 50 * DEG },
    ],
  },
  {
    radius: 1.4,
    floor: 0.2,
    cushion: 0.36,
    pad: 0.36,
    pole: { x: 0, z: 0 },
    seats: [
      { x: -0.54, z: 0.53, heading: -40 * DEG },
      { x: 0.54, z: 0.53, heading: 40 * DEG },
      { x: 0.54, z: -0.53, heading: 104 * DEG },
      { x: -0.54, z: -0.53, heading: -104 * DEG },
    ],
  },
];

/** The turning pole's height. */
export const POLE_HEIGHT = 1.5;

export interface HouseSpots {
  halfWidth: number;
  halfDepth: number;
  /** The foot of the door, how high the middle of it is, and how wide and high it is (if it is lit from inside). */
  door: { x: number; y: number; z: number; w?: number; h?: number };
  /** The heart-shaped window: its middle (just in front of the wall), its width, and how far it leans back (radians). */
  window: { x: number; y: number; z: number; w: number; lean?: number };
  /** The mouths of the chimneys. */
  chimneys: readonly { x: number; y: number; z: number }[];
}

export const HOUSE_SPOTS: readonly HouseSpots[] = [
  {
    halfWidth: 0.85,
    halfDepth: 0.6,
    door: { x: 0, y: 0.33, z: 0.5 },
    window: { x: 0, y: 1.01, z: 0.575, w: 0.3 },
    chimneys: [{ x: 0.08, y: 1.8, z: -0.24 }],
  },
  {
    halfWidth: 1.15,
    halfDepth: 0.74,
    door: { x: 0, y: 0.38, z: 0.61 },
    window: { x: 0, y: 1.355, z: 0.66, w: 0.39 },
    chimneys: [
      { x: -0.11, y: 2.22, z: -0.09 },
      { x: 0.29, y: 2.17, z: -0.23 },
    ],
  },
  {
    halfWidth: 1.5,
    halfDepth: 0.97,
    door: { x: 0, y: 0.45, z: 0.78 },
    window: { x: 0.03, y: 1.6, z: 0.87, w: 0.48 },
    chimneys: [
      { x: -0.71, y: 2.51, z: -0.2 },
      { x: -0.18, y: 2.51, z: -0.23 },
      { x: 0.31, y: 2.44, z: -0.35 },
      { x: 0.8, y: 2.39, z: -0.42 },
    ],
  },
];

/** The cake: its plate's radius, the cake's, its top, and where the candle stands and how tall it is. */
export const CAKE_SPOTS = { plate: 0.375, cake: 0.28, top: 0.255, candle: { x: -0.09, z: -0.05, h: 0.22 } };

/** Each plate and its cake is turned its own way (radians): four alike in a row look made by a machine. */
export const PLATE_TURNS: readonly number[] = [-0.45, 0.7, 2.3, -1.8];

/** How many places a thing has at a level. */
export const PLACES = [0, 1, 2, 4] as const;

// ----- the same of the things made of lumps (look 'puff')

const PUFF_STAND: readonly StandSpots[] = [
  { radius: 0.7, floor: 0.12, cushion: 0.18, pad: 0.3, pole: { x: -0.36, z: -0.18 }, seats: [{ x: 0.22, z: 0.12, heading: 52 * DEG }] },
  {
    radius: 1.05,
    floor: 0.12,
    cushion: 0.18,
    pad: 0.3,
    pole: { x: 0, z: 0 },
    poleWide: 1.12,
    seats: [
      { x: -0.58, z: 0.04, heading: -50 * DEG },
      { x: 0.58, z: 0.04, heading: 50 * DEG },
    ],
  },
  {
    radius: 1.1,
    floor: 0.12,
    cushion: 0.18,
    pad: 0.31,
    pole: { x: 0, z: 0 },
    poleWide: 1.3,
    seats: [
      { x: -0.54, z: 0.51, heading: -40 * DEG },
      { x: 0.54, z: 0.51, heading: 40 * DEG },
      { x: 0.54, z: -0.51, heading: 104 * DEG },
      { x: -0.54, z: -0.51, heading: -104 * DEG },
    ],
  },
];

const PUFF_HOUSE: readonly HouseSpots[] = [
  {
    halfWidth: 0.75,
    halfDepth: 0.54,
    door: { x: 0, y: 0.22, z: 0.5 },
    window: { x: 0, y: 0.77, z: 0.53, w: 0.26, lean: 0.5 },
    chimneys: [{ x: 0.27, y: 1.085, z: -0.1 }],
  },
  {
    halfWidth: 1,
    halfDepth: 0.58,
    door: { x: 0.21, y: 0.25, z: 0.54 },
    window: { x: 0.21, y: 0.87, z: 0.57, w: 0.3, lean: 0.5 },
    chimneys: [
      { x: 0.55, y: 1.235, z: -0.14 },
      { x: -0.62, y: 0.92, z: -0.08 },
    ],
  },
  {
    halfWidth: 1.25,
    halfDepth: 0.63,
    door: { x: 0, y: 0.28, z: 0.54 },
    window: { x: 0, y: 0.96, z: 0.58, w: 0.33, lean: 0.5 },
    chimneys: [
      { x: -0.36, y: 1.36, z: -0.16 },
      { x: 0.36, y: 1.385, z: -0.2 },
      { x: -0.9, y: 0.94, z: -0.08 },
      { x: 0.9, y: 0.9, z: -0.08 },
    ],
  },
];

export interface CakeSpots {
  plate: number;
  cake: number;
  top: number;
  candle: { x: number; z: number; h: number };
}

const PUFF_CAKE: CakeSpots = { plate: 0.39, cake: 0.27, top: 0.36, candle: { x: -0.08, z: -0.02, h: 0.2 } };

export interface Spots {
  /** Levels 1, 2, 3. */
  stand: readonly StandSpots[];
  house: readonly HouseSpots[];
  cake: CakeSpots;
  /** The turning pole's height and radius, and how far up its ball of wool rides for each metre of its radius. */
  pole: number;
  poleRadius: number;
  ballRise: number;
}

export const SPOTS: Record<Look, Spots> = {
  model: { stand: STAND_SPOTS, house: HOUSE_SPOTS, cake: CAKE_SPOTS, pole: POLE_HEIGHT, poleRadius: 0.115, ballRise: 0.35 },
  clay: CLAY_SPOTS,
  puff: { stand: PUFF_STAND, house: PUFF_HOUSE, cake: PUFF_CAKE, pole: 0.82, poleRadius: 0.15, ballRise: 0.8 },
};

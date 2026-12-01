// The map, as plain numbers and functions. No three.js and no tune in here, so that the same
// definition can be used by the ground, by unit tests and by the sheep.
//
// Axes: x runs to the right on screen, z runs towards the camera, y is up. The map is centred
// on the origin, on the plane y = 0.

/** Head room above the ground (trees, clouds) that the camera near/far and the shadow box keep in view, metres. */
export const MAP_HEIGHT = 10;

export interface MapShape {
  /** Size along x, metres. */
  width: number;
  /** Size along z, metres. */
  depth: number;
  /** Corner radius, metres. */
  corner: number;
}

/** Signed distance to the rounded rectangle outline of the map: negative inside, metres. */
export function roundRectSdf(x: number, z: number, shape: MapShape): number {
  const r = Math.min(shape.corner, shape.width / 2, shape.depth / 2);
  const qx = Math.abs(x) - shape.width / 2 + r;
  const qz = Math.abs(z) - shape.depth / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/** Small seeded random number generator (mulberry32): 0 <= value < 1. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * What the sheep need to know about the ground, as plain functions of a map position (metres).
 * Build one with makeTerrain; src/world/params.ts has readTerrain(tune) for the current settings.
 */
export interface Terrain {
  /** Signed distance to the river bank (the water's edge): negative in the water. */
  riverDist(x: number, z: number): number;
  /** Signed distance to the edge of the road: negative on the road. */
  roadDist(x: number, z: number): number;
  /** Signed distance to the outline of the map: negative on the paper. */
  fieldSdf(x: number, z: number): number;
  /** Where things stand on the map (fieldSdf has both): the outline alone, and the things alone (positive inside one). */
  edgeSdf?(x: number, z: number): number;
  thingSdf?(x: number, z: number): number;
}

/** What riverDist and roadDist answer on a map that has neither: far away, the same everywhere. */
export const NOWHERE_NEAR = 1e6;

/** The paper as it is now: soil and grass all over, no river and no road. */
export function makeTerrain(shape: MapShape): Terrain {
  return {
    riverDist: () => NOWHERE_NEAR,
    roadDist: () => NOWHERE_NEAR,
    fieldSdf: (x, z) => roundRectSdf(x, z, shape),
  };
}

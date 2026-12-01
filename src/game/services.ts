// What one system asks another, as plain interfaces on ctx. A system that owns the answer
// replaces the default on ctx (ctx.grass = ...); everyone else only reads through ctx.

export interface GrassService {
  /** Kind of grass at a point on the ground, in world metres: 0 = bare soil, 1..4 = grass of that grade. */
  gradeAt(x: number, z: number): number;
  /** How grown the grass at that point is: 0 = grazed down to stubble, 1 = full. 0 on bare soil. */
  fullnessAt(x: number, z: number): number;
  /**
   * Graze around a point: take up to `amount` of fullness from a disc of `radius` metres.
   * Returns the food eaten: the fullness really taken, weighted by grade (better grass feeds more).
   * The grass keeps its grade and its ground; only its height goes down.
   */
  graze(x: number, z: number, radius: number, amount: number): number;
  /** Take all there is off a disc (the rim of it less), down to the soil. */
  clear(x: number, z: number, radius: number): void;
  /** Older name for gradeAt, kept for callers that only need "is there grass and which". */
  levelAt(x: number, z: number): number;
  /**
   * Sow seed of `grade` in a patch about `radius` metres round a point: on soil and lower grass
   * that grade starts to grow (short at first); on the same grade or better it only tops the
   * grass up. False (and nothing changes) when the point is off the paper.
   */
  sow(x: number, z: number, grade: number, radius: number): boolean;
  /**
   * The whole meadow becomes `grade`, swept over from the right to the left. Where it is grazed it
   * stays grazed (and grows back as it did); better grass and soil stay as they are.
   */
  sweep(grade: number): void;
  /** Where the sweep's front is now (map x, metres) and how far along it is (0 .. 1); null when none is going. */
  swept(): { x: number; share: number; grade: number } | null;
}

/** Until the ground keeps real grass: full grade-1 grass everywhere, and it never runs out. */
export function createFlatGrass(): GrassService {
  return { gradeAt: () => 1, fullnessAt: () => 1, graze: (_x, _z, _radius, amount) => amount, clear: () => {}, levelAt: () => 1, sow: () => false, sweep: () => {}, swept: () => null };
}

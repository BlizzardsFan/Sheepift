// Things that stand just outside the map and want ground under them: under each the ground goes
// on in a round, joined to the map, its front ragged as the map's own. It is the ground itself
// that goes on, so it is painted, shaded and frayed as the rest of it (ground.ts hands them to
// its shader in the places the trees' feet leave free: uFeet). Whoever puts such things up tells
// them here; the ground listens. No three.js.
import type { Tune } from '../config/tune';

export interface GroundFoot {
  /** The round's middle, map metres. */
  x: number;
  z: number;
  /** Its radius to the ragged front (the ground is whole from about deckle.inner m inside that), metres. */
  radius: number;
}

const told = new WeakMap<object, { feet: readonly GroundFoot[]; heard: (() => void)[] }>();
const of = (tune: Tune): { feet: readonly GroundFoot[]; heard: (() => void)[] } => {
  let t = told.get(tune);
  if (!t) {
    t = { feet: [], heard: [] };
    told.set(tune, t);
  }
  return t;
};

/** The feet told so far (none: the ground is as it was). The ground has room for a few only, after the trees' (glsl/ground.ts FEET). */
export function groundFeet(tune: Tune): readonly GroundFoot[] {
  return of(tune).feet;
}

/** These feet and no others (the same as before: nobody is called). */
export function setGroundFeet(tune: Tune, feet: readonly GroundFoot[]): void {
  const t = of(tune);
  if (feet.length === t.feet.length && feet.every((f, i) => f.x === t.feet[i].x && f.z === t.feet[i].z && f.radius === t.feet[i].radius)) return;
  t.feet = feet.map((f) => ({ x: f.x, z: f.z, radius: f.radius }));
  for (const heard of t.heard) heard();
}

/** Call `heard` whenever they change. */
export function onGroundFeet(tune: Tune, heard: () => void): void {
  of(tune).heard.push(heard);
}

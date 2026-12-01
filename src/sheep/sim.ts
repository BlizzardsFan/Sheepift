// The sheep, as plain numbers: where they are, where they are heading, what they are doing.
// No three.js and no tune in here. The look of the sheep (src/sheep/mesh.ts, anim.ts) reads
// `sim.sheep` every frame; the hand (src/sheep/grab.ts) calls hold / carry / release / merge / shear.
//
// Steering in the usual flocking way: wander from two slow sines rather than a random walk, a
// separation that fades as (1 - d^2/r^2)^2, a home with a soft spring, a look-ahead probe that
// turns away from the edge, capped turn acceleration and turn speed, speed eased by
// 1 - exp(-dt * k), and the leg phase integrated on the CPU.
//
// A sheep is a body, not a point. Walking it turns no tighter than turnRadius body lengths and
// slows down to turn; standing it turns on the spot at pivotRate at most; so no 5 s ever holds
// more than about 170 deg of turning. Where it wants to go depends on where it is and the time,
// never on where it faces (the look-ahead goes along the wanted way), so turning cannot move its
// own target round. Standing sheep do not turn at all, and grazing ones only bend their way a
// little between steps: crowded, they are pushed aside.
// Distances between sheep are between their bodies, ellipses bodyLength x bodyWidth.
//
// Axes as in src/world/layout.ts: x right, z towards the camera. A sheep facing `heading` walks
// along (sin heading, cos heading), so heading is the rotation about +y of a model that faces +z.
//
// Rules: sheep stay on the map, off its edge; an ordered state is done once, then the sheep goes
// back to doing things on its own.
// A sheep in the hand (held) is out of the simulation: it does not think or move, and the others
// neither avoid it nor are pushed by it. Put down, it lands on the nearest spot it may stand on.
//
// Wool: every sheep has `mass` (1 for a newborn; two merged sheep add up) and `fleece`, in wool
// puffs, between 0 and fleecePerMass * mass. Fleece grows only from food: a grazing sheep takes a
// bite every grazeBite seconds from the grass at its mouth (grass.graze), and every unit of food
// eaten is fleecePerFood puffs. Stubble and bare soil give no food, so nothing grows there. It
// grazes on the move: two or three bites, a small step, two or three bites, its mouth always on
// grass it has not eaten yet, so it leaves a band of short grass behind it. With nothing to eat in
// front, or a few poor bites in a row, it walks on a short way and grazes again. A sheep whose
// wool is full does not graze at all (it idles and wanders) until it has lost some of it. Size
// follows mass (sizeFor) and never goes down when two sheep merge.
//
// Better grass, more wool (params.reward, tune `reward`; all of it is skipped in mode 'off'):
// 'stay' keeps a sheep that is not full grazing on better grass it stands on, 'seek' walks it to
// better grass near by, 'rich' lets more wool fit on a sheep the better the grass it grew from.

import type { Terrain } from '../world/layout';
import type { SheepParams } from './params';
import { outlineContact, outlineGap, placeDrawn, placeOutline } from './outline';
import type { Drawn, Outline, Placed } from './outline';
import { createWays } from './ways';
import type { Bend, Ways } from './ways';
import { rewardRich, rewardSeeks, rewardStays } from './params';

export type SheepState = 'Idle' | 'Graze' | 'Walk' | 'Jump';
export const SHEEP_STATES: readonly SheepState[] = ['Idle', 'Graze', 'Walk', 'Jump'];

/**
 * Fixed simulation step, seconds. step(dt) adds dt to an accumulator and runs whole steps of
 * this size. 1/60 = one step per frame at 60 fps (the main loop caps a frame at 0.05 s, so at
 * most 3 steps a frame).
 */
export const SIM_STEP = 1 / 60;
/** dt is counted in whole ticks of 1/60000 s so the same total time always gives the same steps. */
const TICKS_PER_SECOND = 60000;
const TICKS_PER_STEP = 1000;
/** The leg phase wraps here (mod 2000 pi, a whole number of turns) so it never grows large. */
const PHASE_WRAP = 2000 * Math.PI;
/** Step for the numerical gradients of the terrain distances, metres. */
const GRAD_H = 0.05;
/** A wanted heading more than this far off (radians) counts as "behind". */
const BEHIND = Math.PI - 0.35;

export interface SavedState {
  state: SheepState;
  stateT: number;
  stateDur: number;
}

/** One sheep. Every field is plain data, so a copy of it is enough to put the sheep back. */
export interface Sheep {
  /** Stable id. Never reused within one sim (remove + add puts the same id back). */
  id: number;
  /** Position on the map, metres. */
  x: number;
  z: number;
  /** Facing, radians: walks along (sin heading, cos heading). */
  heading: number;
  /** Current turn speed, rad/s (positive turns from +z towards +x). */
  turn: number;
  /** Ground speed, m/s. */
  speed: number;
  /** What the sheep is doing now. */
  state: SheepState;
  /** Seconds spent in `state` so far, and how long it is meant to last (not used by Jump). */
  stateT: number;
  stateDur: number;
  /** Leg phase, radians, grows with distance walked (wraps at 2000 pi). */
  phase: number;
  /** Height of the feet above the ground while jumping, metres (0 on the ground), and its speed. */
  y: number;
  vy: number;
  /** Where the sheep likes to be; a soft spring pulls it back when it strays. */
  home: { x: number; z: number };
  /** Size factor and a seed for the body shape, for the look. Copied on duplicate. */
  scale: number;
  bodySeed: number;
  /** The sheep's own size before it grew by merging: scale = baseScale * sizeFor(mass). */
  baseScale: number;
  /** How much sheep this is: 1, or the sum of the sheep merged into it. */
  mass: number;
  /** Wool on it, in puffs: 0 (shorn) .. fleeceCap(mass). */
  fleece: number;
  /** In the hand: out of the simulation until released. */
  held: boolean;
  /** The one-off order from the toolbar, or null when the sheep acts on its own. Highlight this. */
  command: SheepState | null;
  /** False while an order waits (for the sheep to land). */
  commandStarted: boolean;
  /** Where the head should look, radians relative to the body (for Idle; positive = towards +x side of heading). */
  look: number;
  /** Seconds until a new look target is picked. */
  lookT: number;
  /** Wander: personal phase w, and the general direction of the current walk (radians). */
  wander: number;
  wanderBase: number;
  /** The sheep's own random stream (uint32 state). */
  rng: number;
  /** Grazing: seconds until the next bite, food per second the last bite brought, seconds of poor bites in a row. */
  biteT: number;
  food: number;
  poorT: number;
  /** All the food it has eaten, for tests and tools. */
  eaten: number;
  /** Walking on to find more grass: graze again when the walk ends. */
  seekGrass: boolean;
  /** Making do with short grass: 'now' while it nibbles it, 'done' until it has set off for better (params.makeDo*). */
  makeDo: 'now' | 'done' | null;
  /** Grazing on the move: the way it means to face, bites left before the next step, seconds left in the step (0 = standing). */
  grazeAim: number;
  nibbles: number;
  stepT: number;
  /** Its own random stream for those steps (uint32 state), apart from `rng` so steps never change what it does next. */
  stepRng: number;
  /** Its wool is full: it does not graze until the wool is fullResume puffs (times its mass) under the cap again. */
  sated: boolean;
  /** Seconds since its last bite (for the look: the head dips on the bite). Large when it has not bitten for a while. */
  sinceBite: number;
  /** Mean grade of the grass the wool on it grew from (each puff counts once; 1 at the start). Sets the cap in mode rich. */
  woolGrade: number;
  /** Grade of the grass its last bite with food came from (0: none yet, or reward off). */
  biteGrade: number;
  /** Mode seek: walking to better grass at (goalX, goalZ). */
  goalOn: boolean;
  goalX: number;
  goalZ: number;
  /** Seconds it has stood (Idle and Jump, one after another) since it last walked or grazed. */
  stood: number;
  /** Sideways speed while it hops aside (startle), m/s on the map; 0 0 otherwise. */
  slideX: number;
  slideZ: number;
  /**
   * A dash (dash() below; nothing else starts one): seconds of it left (0: none), how long it is
   * in all, how far it goes (metres) and how early it slows down (the power of its ease-out).
   */
  dashT: number;
  dashTime: number;
  dashFar: number;
  dashPow: number;
  /** Lying asleep (sleep() below): it does nothing until it is picked up or told to do something. */
  asleep: boolean;
  /** The automatic state a toolbar Jump interrupted, to go back to after landing. */
  resume: SavedState | null;
}

export interface SheepSnapshot {
  /** Ticks (1/60000 s) waiting in the accumulator for the next whole step. */
  acc: number;
  time: number;
  nextId: number;
  seed: number;
  sheep: Sheep[];
  stats: SimStats;
}

export interface SimStats {
  /** Fixed steps run so far. */
  steps: number;
  /** Moves the hard limits had to cut short (the steering should keep this near 0). */
  clamps: number;
}

/** The part of the grass a sheep eats from (GrassService in src/game/services.ts has it). */
export interface GrassFood {
  /** Take up to `amount` from a disc of `radius` metres at (x, z); returns the food eaten (0 on stubble and soil). */
  graze(x: number, z: number, radius: number, amount: number): number;
  /** How full the grass at a point is, 0 (stubble, soil) .. 1. Without it a sheep takes all grass in front as uneaten. */
  fullnessAt?(x: number, z: number): number;
  /** Grade of the grass at a point (0 soil, 1 .. 4). Only read when params.reward is not off; without it all grass is grade 1. */
  gradeAt?(x: number, z: number): number;
}

/** Grass that is full everywhere and never runs out. */
export const ENDLESS_GRASS: GrassFood = { graze: (_x, _z, _r, amount) => amount };

export interface SheepSimOptions {
  terrain: Terrain;
  seed: number;
  params: SheepParams;
  /** What the sheep graze on. Default: endless grass everywhere. */
  grass?: GrassFood;
}

/** A circle on the map the sheep may not walk into (a rock, a bush): middle and radius, metres. */
export interface SheepObstacle {
  x: number;
  z: number;
  r: number;
}

/**
 * The terrain with some circles taken out of where sheep may stand: inside one the field's
 * distance reads as outside the map (each circle is a little wall of its own). With no circles
 * it is the terrain itself, untouched.
 */
export function withObstacles(terrain: Terrain, obstacles: readonly SheepObstacle[]): Terrain {
  if (obstacles.length === 0) return terrain;
  const things = (x: number, z: number): number => {
    let d = terrain.thingSdf?.(x, z) ?? -Infinity;
    for (const o of obstacles) d = Math.max(d, o.r - Math.hypot(x - o.x, z - o.z));
    return d;
  };
  return {
    riverDist: (x, z) => terrain.riverDist(x, z),
    roadDist: (x, z) => terrain.roadDist(x, z),
    fieldSdf: (x, z) => {
      let d = terrain.fieldSdf(x, z);
      for (const o of obstacles) d = Math.max(d, o.r - Math.hypot(x - o.x, z - o.z));
      return d;
    },
    edgeSdf: (x, z) => (terrain.edgeSdf ?? terrain.fieldSdf)(x, z),
    thingSdf: things,
  };
}

/** What sets one sheep apart from the others (setTraits); every number 1 or as said is a sheep without any. */
export interface SheepTraits {
  /** Most wool it carries, puffs (in place of fleecePerMass x mass). */
  cap: number;
  /** A bite of it asks the grass for this many times as much. */
  eat: number;
  /** It grazes on with its wool full. */
  hungry: boolean;
  /** It walks this many times as fast. */
  walk: number;
  /** On its way somewhere (trip) it walks this many times as fast as it strolls. */
  trip: number;
  /** It turns on the spot this many times as fast, and as much sharper walking. */
  turn: number;
  /** How often it picks to stand, to graze and to walk next, times the plain weights. */
  idles: number;
  grazes: number;
  walks: number;
  /** Beyond this many metres from its home it is pulled back. */
  homeRadius: number;
  /** What it fills seen from above, for keeping off the others (left out: the plain body ellipse). */
  outline?: Outline;
}

/** Somewhere a sheep is on its way to of its own accord (trip()). */
export interface SheepTrip {
  x: number;
  z: number;
  /** This near is there, metres. */
  r: number;
  /** It walks this many times as fast as it strolls. */
  pace: number;
  there: boolean;
  /** Seconds on the way. */
  t: number;
}

/** What merge() did. */
export interface MergeResult {
  /** The sheep that remains (the one that was below) and its new mass. */
  id: number;
  mass: number;
  fleece: number;
  /** The sheep that went into it. */
  gone: number;
}

export interface SheepSim {
  /** The flock, ordered by id. Read it, do not write it. */
  readonly sheep: readonly Readonly<Sheep>[];
  /** Simulated seconds so far (whole steps only). */
  readonly time: number;
  /** Goes up by one every time sheep are added, removed or restored (a cue to rebuild instances). */
  readonly revision: number;
  readonly stats: Readonly<SimStats>;
  /** Advance by dt seconds (dt may be 0) in whole fixed steps of SIM_STEP. */
  step(dt: number): void;
  /** One-off order: do this once, then go back to automatic. Returns false for an unknown id. */
  command(id: number, state: SheepState): boolean;
  /** Put a sheep back (from remove or a snapshot). Its id must be free. Returns the stored sheep. */
  add(spec: Sheep): Readonly<Sheep>;
  /** Take a sheep out; returns all of its fields (pass them to add to undo), or null. */
  remove(id: number): Sheep | null;
  /** A new sheep next to this one (same look, own id and random stream), or null if no room. */
  duplicate(id: number): Readonly<Sheep> | null;
  snapshot(): SheepSnapshot;
  restore(s: SheepSnapshot): void;
  get(id: number): Readonly<Sheep> | undefined;
  /** A new map (tune changed). Sheep that end up somewhere they may not be are moved. */
  setTerrain(t: Terrain): void;
  /** New behaviour numbers (tune changed). `count` is not re-read. Sizes follow sizePower / sizeMax. */
  setParams(p: SheepParams): void;
  /** What the sheep graze on from now on. */
  setGrass(g: GrassFood): void;
  /**
   * There is no grass to eat anywhere (the ground is paved over): true = no sheep grazes (one
   * that is grazing stands up, no order to graze is taken, none walks off to find grass), except
   * a pinned one, which eats its feed. Off by default; nothing changes while it is off.
   */
  setBare(on: boolean): void;

  /** Take a sheep into the hand: it stops (no walking, no jump) and leaves the simulation. False for an unknown id. */
  hold(id: number): boolean;
  /** Move a held sheep (its spot on the map under it, metres). No rules apply: it is in the air. */
  carry(id: number, x: number, z: number): void;
  /**
   * Where a sheep put down at (x, z) ends up: there if it may stand there, else the nearest spot
   * that it may. With the id of a sheep that has an outline, and the way it will face: near by a
   * spot clear of the others, if there is one (`more` m of air more than nudgeGap, if it can).
   */
  landingSpot(x: number, z: number, id?: number, heading?: number, more?: number): [number, number];
  /** Air between this sheep, were it at (x, z) facing `heading`, and the nearest of the others on the ground (below 0: it would be in one; Infinity without an outline). */
  roomFor(id: number, x: number, z: number, heading: number): number;
  /**
   * A held sheep that takes up room on the ground (a thing on the meadow has it, or it is about to
   * land there): the others go round it as if it stood there, and are pushed off it. Null: no more.
   */
  solid(id: number, at: { x: number; z: number; heading: number } | null): void;
  /** Put a held sheep down at landingSpot(x, z); it stands a moment, then goes on by itself. Returns where it landed, or null. */
  release(id: number, x: number, z: number): [number, number] | null;
  /**
   * `gone` goes into `keep`: masses and fleeces add up, `keep` grows and stays where it is, `gone`
   * is removed. Null if either id is unknown or they are the same sheep.
   */
  merge(keep: number, gone: number): MergeResult | null;
  /**
   * One shake: takes whole layers off the sheep (layersPerShake; a layer is `mass` puffs, see
   * layersOf). Returns the puffs taken; 0 when not one whole layer is left.
   */
  shear(id: number): number;
  /**
   * Startled: one small hop (startleHeight high) that carries it startleStep (times its size)
   * along (dx, dz), then it goes back to what it was doing. False for an unknown, held or jumping sheep.
   * With `far` (metres) it hops that far instead, at least startleArc high per metre, and only if
   * the way there stays on the map and through no other sheep and it lands clear of them (false
   * otherwise, and nothing happens).
   */
  startle(id: number, dx: number, dz: number, far?: number): boolean;
  /**
   * A standing sheep dashes `far` metres the way it faces, in `time` seconds: fast at once and
   * slowing to rest (it has covered 1 - (1 - u)^power of the way at u of the time; power 1 is a
   * steady speed), its feet on the ground. It stands for `stay` seconds more from now at least.
   * Only if the way is clear (dashClear); `check` false skips that (to bring a dash that is on
   * to a quick stop with a short one). False when it does not dash.
   */
  dash(id: number, far: number, time: number, power?: number, stay?: number, check?: boolean): boolean;
  /**
   * May it dash `far` metres the way it faces? Every point on the way is on the map and out of its
   * soft margin (a brakeAhead in front of it), the body passes through no other sheep and stops clear of them (as a
   * startled hop: clearHop), the edge brakes it nowhere on the way, and a sheep in front
   * (blockedAhead) leaves it at least dashReach of `far`.
   */
  dashClear(id: number, far: number): boolean;
  /** It stands from now on, `time` s at least (it leaves off strolling or grazing). False for one that is on its way somewhere, told to do something, asleep, or in the middle of a step or a dash. */
  stand(id: number, time: number): boolean;
  /** A standing sheep lies down and sleeps: it stays where it is until it is picked up, told to do something, or merged into. False when it cannot. */
  sleep(id: number): boolean;
  /** Set a sheep's fleece (clamped to its cap). False for an unknown id. */
  setFleece(id: number, fleece: number): boolean;
  /** A new sheep somewhere free on the map (as at the start), or null if there is no room. */
  spawn(): Readonly<Sheep> | null;
  /**
   * Send a sheep somewhere, unhurried: it ends what it is doing, walks there at its own pace and
   * stands (trip.there). Going close by what stands on the map it keeps less of a distance than it
   * does strolling. Picking it up, or null, ends it. False for an unknown, held or sleeping sheep.
   */
  trip(id: number, to: { x: number; z: number; r: number; pace?: number } | null): boolean;
  tripOf(id: number): Readonly<SheepTrip> | null;
  /** The point it heads for to go round something in its way (params.ways); null: it goes straight, or nowhere. */
  wayOf(id: number): { x: number; z: number } | null;
  /** Set one sheep apart (null: a sheep as any other). False for an unknown id. */
  setTraits(id: number, t: SheepTraits | null): boolean;
  /**
   * What a sheep with an outline fills as it is drawn now (src/sheep/drawn.ts, from its pose): the
   * others are kept off that from now on, its head where it is turned to, in place of the outline
   * of its traits. Null: by that outline again.
   */
  drawn(id: number, d: Readonly<Drawn> | null): void;
  /** Its own size (what scale is at mass 1). False for an unknown id. */
  setSize(id: number, size: number): boolean;
  /** Where it likes to be. */
  setHome(id: number, x: number, z: number): boolean;
  /** A new sheep at (x, z), in nobody's way yet: held, until it is released. */
  birth(x: number, z: number): Readonly<Sheep>;
  /** Turn a sheep to `heading` (radians) where it stands or is held. False for an unknown id. */
  face(id: number, heading: number): boolean;
  /**
   * Fix a sheep at (x, z), facing `heading` (radians): it does not walk, hop or dash, and while
   * its wool is not full it grazes on the spot from a feed that never runs out, each bite `food`
   * times what a bite of full grass brings. Picking it up (hold), unpin() or remove() lets it go.
   * False for an unknown id or one in the hand.
   */
  pin(id: number, x: number, z: number, heading: number, food: number): boolean;
  unpin(id: number): boolean;
  pinned(id: number): boolean;
}

/** Most wool a sheep of this mass carries, in puffs. */
export function fleeceCap(p: SheepParams, mass: number): number {
  return p.fleecePerMass * Math.max(mass, 0);
}

/**
 * Most wool this sheep carries: fleeceCap for its mass, and in reward mode rich richPuffs more
 * (times its mass) for every grade the wool on it grew above grade 1, so wool grown on better
 * grass fills a bigger fleece.
 */
export function fleeceCapOf(p: SheepParams, s: Readonly<Pick<Sheep, 'mass' | 'woolGrade'>>): number {
  const cap = fleeceCap(p, s.mass);
  if (!rewardRich(p.reward)) return cap;
  return cap + richPer(p) * Math.max(s.mass, 0) * Math.max(0, s.woolGrade - 1);
}

/** Mode rich: extra puffs a sheep of mass 1 carries per grade (never below 0). */
function richPer(p: SheepParams): number {
  return Math.max(0, p.reward.richPuffs);
}

/**
 * Wool a sheep with `fleece` puffs of mean grade `woolGrade` can grow from `add` puffs' worth of
 * food of grade `g`, in mode rich: as much of `add` as keeps it within its cap once the new
 * puffs count in its mean grade. With B = fleeceCap and k = richPuffs x mass / B, the cap after
 * growing u puffs in all is B (1 + k (m' - 1)),
 * m' = (f m + (u - f) g) / u, so u^2 - B (1 + k (g - 1)) u - B k f (m - g) = 0.
 */
export function richGrowth(p: SheepParams, mass: number, fleece: number, woolGrade: number, g: number, add: number): number {
  const B = fleeceCap(p, mass);
  const k = B > 0 ? (richPer(p) * Math.max(mass, 0)) / B : 0;
  const cap = (m: number): number => B * (1 + k * Math.max(0, m - 1));
  const f = Math.max(0, fleece);
  const after = f + add;
  if (!(add > 0)) return 0;
  if (after <= cap((f * woolGrade + add * g) / after) + 1e-12) return add;
  const C = B * (1 + k * Math.max(0, g - 1));
  const u = 0.5 * (C + Math.sqrt(Math.max(0, C * C + 4 * B * k * f * (woolGrade - g))));
  return clamp(u - f, 0, add);
}

/** Size factor from mass: mass^sizePower, at most sizeMax (1 for a newborn sheep). */
export function sizeFor(p: SheepParams, mass: number): number {
  return Math.min(Math.max(mass, 1e-6) ** p.sizePower, Math.max(p.sizeMax, 1));
}

/** Looking for grass: so many spots, each looked at in its middle and round it (shares of grazeRadius). */
const FORAGE_TRIES = 24;
/** It may be this much (m) further in than the edge lets it stand at the least; the others count round a spot this near (m); so many of the best are tried for a way there. */
const FORAGE_LOOK = 4;
const FORAGE_EDGE = 0.1;
const FORAGE_NEAR = 4;
const FORAGE_ROUND: readonly (readonly [number, number])[] = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]];

/** How much one bite of a sheep of this mass asks of the grass: grazeEat * mass^grazeEatPower * grazeBite. */
export function biteAmount(p: SheepParams, mass: number): number {
  return p.grazeEat * Math.max(mass, 1e-6) ** p.grazeEatPower * p.grazeBite;
}

/** Where a sheep's mouth is on the map while it grazes: grazeMouth body-scaled metres in front of its middle. */
export function mouthOf(p: SheepParams, s: Readonly<Sheep>): [number, number] {
  const d = p.grazeMouth * s.scale;
  return [s.x + Math.sin(s.heading) * d, s.z + Math.cos(s.heading) * d];
}

/**
 * Seconds until this sheep's next bite, or Infinity when no bite is coming (not grazing, in a
 * step, or full and not ordered to graze). With Sheep.sinceBite it lets the look time a nod to the bite.
 */
export function nextBiteIn(s: Readonly<Sheep>): number {
  if (s.state !== 'Graze' || s.held || s.stepT > 0 || (s.sated && s.command !== 'Graze')) return Infinity;
  return Math.max(0, s.biteT);
}

/**
 * The size of two sheep made one comes from the mass alone: sizeFor(mass), whatever size either
 * was born with; and never smaller than either of the two was (sizeFor stops at sizeMax).
 */
export function mergedScale(p: SheepParams, a: Readonly<Sheep>, b: Readonly<Sheep>): number {
  return Math.max(sizeFor(p, a.mass + b.mass), a.scale, b.scale);
}

/**
 * Whole layers of wool on a sheep: a layer is `mass` puffs (one puff on a sheep of mass 1, four on
 * a sheep of four), so every sheep shows the same fleece.perMass layers when full. A shake takes
 * whole layers only: a sheep of mass 4 with 3.9 puffs has none.
 */
export function layersOf(s: Readonly<Pick<Sheep, 'fleece' | 'mass'>>): number {
  return Math.max(0, Math.floor(s.fleece / Math.max(s.mass, 1) + 1e-9));
}

/** Layers one shake takes off this sheep: 1, and in reward mode rich as many more as its fleece is bigger than a plain one. */
export function layersPerShake(p: SheepParams, s: Readonly<Pick<Sheep, 'mass' | 'woolGrade'>>): number {
  if (!rewardRich(p.reward)) return 1;
  return Math.max(1, Math.round(fleeceCapOf(p, s) / Math.max(fleeceCap(p, s.mass), 1e-9)));
}

/** Shakes that still take wool off this sheep. */
export function shakesLeft(p: SheepParams, s: Readonly<Pick<Sheep, 'fleece' | 'mass' | 'woolGrade'>>): number {
  return Math.ceil(layersOf(s) / layersPerShake(p, s));
}

// ---------------------------------------------------------------------------------------------
// Random numbers: mulberry32 steps on a state kept in the sheep itself.

function hashSeed(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A sheep on its way somewhere: how strongly it is pulled there (its wander is 1), how near it goes by things (m over edgeHard), and how soon it leaves off grazing or standing (s). */
const TRIP_PULL = 3;
const TRIP_MARGIN = 0.35;
const TRIP_LEAVE = 0.5;
/** It turns on the spot at this rate at least (rad/s). */
const TRIP_TURN = 1.1;
/** ... and how much it minds the others on its way (it noses them aside rather than waiting for them); one with an outline: params.tripMind. */
const TRIP_MIND = 0.3;
/** Going round something (src/sheep/ways.ts): how much it still wanders, how often it looks where to head for (s), how near a wall it only goes along it (m over edgeHard). */
const WAY_WANDER = 0.25;
const WAY_LOOK = 0.25;
const WAY_WALL = 0.2;
/** On its way it goes by another in front of it, beginning this far off (m of air between them) and this strongly; by on the right of one that comes straight at it. */
const PASS_FROM = 1.4;
const PASS_PULL = 3;
const PASS_STRAIGHT = 0.35;
const PASS_KEEP = 1;
/** On its way and not this far (m) in this long (s): it stops, stands a moment, and goes on, or somewhere else. */
/** No one looks at another further off than this (m of air). */
const GAP_FAR = 2;
/** With its head against another it turns on at this share of its rate only. */
const TURN_AGAINST = 0.2;
/** A sheep too near something that has come up beside it moves off it at this speed, m/s. */
const ESCAPE = 0.7;
/** Its head keeps this much of its size off things, pushed back at so many m/s a metre, so many at the most. */
const THING_ROOM = 0.8;
const THING_RATE = 6;
const THING_MOST = 0.8;
/** A spot to land on clear of the others is looked for this far round, metres. */
const CLEAR_FAR = 3;
/** On its way, with another right before it for this long (s): no further off than this (m outside the spot) it is there; and one that stands there steps aside after a moment (s), walking a little way (s). */
const BLOCK_THERE = 1;
const BLOCK_NEAR = 0.9;
const ASIDE_AFTER = 0.5;
/** ... with this much air all round (m). */
const ASIDE_ROOM = 0.35;
const ASIDE_MIN = 1.2;
const ASIDE_MAX = 2.2;
/** Kept from going on, or from turning its head through another, for this long (s) it backs off: so fast (m/s), so long (s). */
const BACK_AFTER = 0.75;
const BACK_SPEED = 0.35;
const BACK_TIME = 0.8;
/** ... and goes by on one side (rad off its way) for a while after (s). Right against another it presses on at this share of its speed only. */
const ROUND_TURN = 1;
const ROUND_TIME = 2.4;
const PRESS = 0.6;
/** Kept where it is on its way for so long (s), it squeezes by the others for a while (s): this much nearer than they keep to each other (m). */
const SQUEEZE_AFTER = 4;
const SQUEEZE_TIME = 2;
const SQUEEZE = 0.3;
/** Two this near (m of air) touch: one that walks at the other minds it. One on its way is pushed this share of what one that stands about is the other way; walking at another it slips by sideways at so many m/s, to its right if that one is this straight ahead (m). */
const TOUCH = 0.2;
const YIELD = 1.7;
const SLIP = 0.9;
const SLIP_STRAIGHT = 0.1;
/** This deep (m) in another for this long (s), it gets up and walks off. */
const DEEP = 0.25;
const DEEP_AFTER = 2;
/** Settling (params.settle): each round takes this share of what two are too far in each other off, between them. */
const SETTLE_SHARE = 0.7;
/** Walking, another is right before it when it has to go back this much to get off it (share). */
const BEFORE = 0.45;
const HELD_UP = 0.6;
const HELD_UP_TIME = 5;

interface RngHolder {
  rng: number;
}

function rand(o: RngHolder): number {
  const a = (o.rng = (o.rng + 0x6d2b79f5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A draw from a sheep's step stream (see Sheep.stepRng). */
function stepRand(s: { stepRng: number }): number {
  const o = { rng: s.stepRng };
  const v = rand(o);
  s.stepRng = o.rng;
  return v;
}

function randRange(o: RngHolder, lo: number, hi: number): number {
  return lo + (Math.max(lo, hi) - lo) * rand(o);
}

// ---------------------------------------------------------------------------------------------

function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function cloneSheep(s: Readonly<Sheep>): Sheep {
  return { ...s, home: { ...s.home }, resume: s.resume ? { ...s.resume } : null };
}

/**
 * The sheep's body seen from above is an ellipse, half axes bodyLength / 2 along the heading and
 * bodyWidth / 2 across, times scale. Its radius towards (dx, dz).
 */
export function bodyRadius(p: SheepParams, scale: number, heading: number, dx: number, dz: number): number {
  const a = 0.5 * p.bodyLength * scale;
  const b = 0.5 * p.bodyWidth * scale;
  const d = Math.hypot(dx, dz);
  if (d < 1e-12) return a;
  const c = (dx * Math.sin(heading) + dz * Math.cos(heading)) / d;
  const sn = Math.sqrt(Math.max(0, 1 - c * c));
  return (a * b) / Math.max(Math.hypot(b * c, a * sn), 1e-12);
}

/** Air between the bodies of two sheep (negative when they overlap). */
export function bodyGapBetween(p: SheepParams, a: Readonly<Sheep>, b: Readonly<Sheep>): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return Math.hypot(dx, dz) - bodyRadius(p, a.scale, a.heading, dx, dz) - bodyRadius(p, b.scale, b.heading, -dx, -dz);
}

type DistFn = (x: number, z: number) => number;

function gradient(f: DistFn, x: number, z: number): [number, number] {
  const gx = (f(x + GRAD_H, z) - f(x - GRAD_H, z)) / (2 * GRAD_H);
  const gz = (f(x, z + GRAD_H) - f(x, z - GRAD_H)) / (2 * GRAD_H);
  const len = Math.hypot(gx, gz);
  return len > 1e-9 ? [gx / len, gz / len] : [0, 0];
}

function stateRange(p: SheepParams, s: SheepState): [number, number] {
  switch (s) {
    case 'Idle':
      return [p.idleMin, p.idleMax];
    case 'Graze':
      return [p.grazeMin, p.grazeMax];
    default:
      return [p.walkMin, p.walkMax];
  }
}

export function createSheepSim(opts: SheepSimOptions): SheepSim {
  let terrain = opts.terrain;
  let p = opts.params;
  const seed = opts.seed | 0;
  let flock: Sheep[] = [];
  /** The sheep on the ground this step (not held), in flock order. */
  let live: Sheep[] = [];
  let grass: GrassFood = opts.grass ?? ENDLESS_GRASS;
  let acc = 0;
  let time = 0;
  let nextId = 0;
  let revision = 0;
  let stats: SimStats = { steps: 0, clamps: 0 };
  /** Sheep fixed at a spot (pin()): where, facing which way, and how much a bite of the feed brings. Empty unless something pins one. */
  const pins = new Map<number, { x: number; z: number; heading: number; food: number }>();
  /** Sheep set apart (setTraits). Empty unless something sets one. */
  const traits = new Map<number, SheepTraits>();
  /** Sheep on their way somewhere (trip()). Empty unless something sends one. */
  const trips = new Map<number, SheepTrip>();
  const tripOn = (s: { id: number }): SheepTrip | undefined => {
    const t = trips.size > 0 ? trips.get(s.id) : undefined;
    return t && !t.there ? t : undefined;
  };
  // Its way round what is in its way to where it is going (params.ways).
  let ways: Ways | null = null;
  const bends = new Map<number, { gx: number; gz: number; t: number; to: Bend | null }>();
  function waysNow(): Ways {
    return (ways ??= createWays((x, z) => -terrain.fieldSdf(x, z), p.edgeHard, extent()));
  }
  /** Half the width and depth of the map: from the outline, walking out from the middle. */
  function extent(): [number, number] {
    const edge = terrain.edgeSdf ?? terrain.fieldSdf;
    const reach = (dx: number, dz: number): number => {
      let r = 0;
      while (r < 500 && edge(dx * r, dz * r) < 0) r += 0.5;
      return r;
    };
    return [Math.max(reach(1, 0), reach(-1, 0)), Math.max(reach(0, 1), reach(0, -1))];
  }
  /** Where it is going of its own accord (a trip, better grass), or null. */
  const goalOf = (s: Sheep): { x: number; z: number } | null => {
    const t = tripOn(s);
    if (t) return t;
    return s.goalOn && p.forage > 0 ? { x: s.goalX, z: s.goalZ } : null;
  };
  /** On its way somewhere: it keeps to that, and minds the edge and the others less than one that strolls. */
  const onWay = (s: Sheep): { x: number; z: number } | undefined => tripOn(s) ?? (p.ways > 0 && s.state === 'Walk' && s.goalOn && p.forage > 0 ? { x: s.goalX, z: s.goalZ } : undefined);
  /** The point of its way it heads for now (`straight`: where it is going); null: it is going nowhere, or there is no way. */
  function bendOf(s: Sheep): Bend | null {
    if (!(p.ways > 0) || s.state !== 'Walk') return null;
    const g = goalOf(s);
    if (!g) return null;
    const b = bends.get(s.id);
    if (b && b.gx === g.x && b.gz === g.z && time - b.t < WAY_LOOK && time >= b.t) return b.to;
    const to = waysNow().next(s.x, s.z, g.x, g.z);
    bends.set(s.id, { gx: g.x, gz: g.z, t: time, to });
    return to;
  }
  /** How near the map's edge (or what stands on it) a sheep begins to mind it. */
  const softEdge = (s: Sheep): number => (onWay(s) ? Math.min(p.edgeSoft, p.edgeHard + TRIP_MARGIN) : p.edgeSoft);
  /**
   * How far off the map it is, for a sheep that minds that from edgeSoft on: things on the map are
   * minded from thingSoft on only (what is between the two limits is spread over that).
   */
  function softSdf(x: number, z: number): number {
    if (!(p.thingSoft < p.edgeSoft) || !terrain.thingSdf || !terrain.edgeSdf) return terrain.fieldSdf(x, z);
    const d = -terrain.thingSdf(x, z) - p.edgeHard;
    const thing = d > 0 ? (d * (p.edgeSoft - p.edgeHard)) / Math.max(p.thingSoft - p.edgeHard, 1e-3) : d;
    return Math.max(terrain.edgeSdf(x, z), -p.edgeHard - thing);
  }
  /** ... and for this sheep (one on its way somewhere keeps the same small distance of everything). */
  const sdfOf = (s: Sheep): DistFn => (onWay(s) ? terrain.fieldSdf : softSdf);
  /** It looks no further ahead than where it is going. */
  const aheadOf = (s: Sheep, far: number): number => {
    const t = bendOf(s) ?? onWay(s);
    return t ? Math.min(far, Math.hypot(t.x - s.x, t.z - s.z)) : far;
  };
  const traitsOf = (s: { id: number }): SheepTraits | undefined => (traits.size > 0 ? traits.get(s.id) : undefined);
  /** The sheep to keep off: those on the ground (`live`), and the held ones that take up room there (solid()). */
  let others: Sheep[] = [];
  /** Some have an outline (this step). */
  let outlined = false;
  const solids = new Map<number, { x: number; z: number; heading: number }>();
  const ground = (): Sheep[] => {
    const on = flock.filter((s) => !s.held);
    if (solids.size === 0) return on;
    for (const s of flock) {
      const at = s.held ? solids.get(s.id) : undefined;
      if (at) on.push({ ...s, ...at });
    }
    return on;
  };
  /** What sheep are drawn as now (drawn()). Empty unless something tells it. */
  const drawns = new Map<number, Drawn>();
  /** Its outline were it at (x, z) facing `heading`, or null: it has none. As drawn, if it is told how it is (drawn()). */
  function shapeAt(s: Sheep, x: number, z: number, heading: number): Placed | null {
    const o = traitsOf(s)?.outline;
    if (!o) return null;
    const d = drawns.size > 0 ? drawns.get(s.id) : undefined;
    return d ? placeDrawn(d, x, z, heading) : placeOutline(o, x, z, heading, s.scale, layersOf(s));
  }
  /** Its outline where it is, or null: it has none. (Kept for the step: the sheep that are looked at are the same again and again.) */
  let placedAt = new Map<Sheep, Placed>();
  function placed(s: Sheep, keep = false): Placed | null {
    const had = placedAt.get(s);
    if (had && had.x === s.x && had.z === s.z) return had;
    const p = shapeAt(s, s.x, s.z, s.heading);
    if (p && keep) placedAt.set(s, p);
    return p;
  }
  /** Air between two sheep (below 0: they are in each other); beyond the furthest anything looks, only that it is further than that. */
  function gapOf(a: Sheep, b: Sheep): number {
    if (traits.size === 0) return bodyGapBetween(p, a, b);
    const pa = placed(a);
    const pb = pa && placed(b);
    return pa && pb ? outlineGap(pa, pb, GAP_FAR) : bodyGapBetween(p, a, b);
  }
  /** No grass to eat anywhere (setBare). */
  let bare = false;

  /** May a sheep stand here? */
  function allowed(x: number, z: number): boolean {
    return terrain.fieldSdf(x, z) <= -p.edgeHard;
  }

  /**
   * A good place to put a new sheep: away from the edge, and from the others (centre
   * to centre at least `gap`; with `body`, also bodyGap of air between it and every other body).
   */
  function goodSpot(x: number, z: number, gap: number, body?: { heading: number; scale: number }): boolean {
    if (softSdf(x, z) > -p.edgeSoft) return false;
    if (p.ways > 0 && !waysNow().open(x, z)) return false;
    for (const o of flock) {
      if (Math.hypot(o.x - x, o.z - z) < gap) return false;
      if (body && bodyGapBetween(p, { ...o }, { ...o, x, z, heading: body.heading, scale: body.scale }) < p.bodyGap) return false;
    }
    return true;
  }

  function makeSheep(id: number, x: number, z: number): Sheep {
    const s: Sheep = {
      id,
      x,
      z,
      heading: 0,
      turn: 0,
      speed: 0,
      state: 'Idle',
      stateT: 0,
      stateDur: 0,
      phase: 0,
      y: 0,
      vy: 0,
      home: { x, z },
      scale: 1,
      bodySeed: 0,
      baseScale: 1,
      mass: 1,
      fleece: 0,
      held: false,
      command: null,
      commandStarted: false,
      look: 0,
      lookT: 0,
      wander: 0,
      wanderBase: 0,
      rng: hashSeed(seed, id),
      resume: null,
      biteT: 0,
      food: 0,
      poorT: 0,
      eaten: 0,
      seekGrass: false,
      makeDo: null,
      grazeAim: 0,
      nibbles: 0,
      stepT: 0,
      stepRng: hashSeed(seed ^ 0x2c1b3c6d, id),
      sated: false,
      woolGrade: 1,
      biteGrade: 0,
      goalOn: false,
      goalX: 0,
      goalZ: 0,
      sinceBite: 1e3,
      stood: 0,
      slideX: 0,
      slideZ: 0,
      dashT: 0,
      dashTime: 0,
      dashFar: 0,
      dashPow: 1,
      asleep: false,
    };
    s.heading = wrapAngle(rand(s) * 2 * Math.PI);
    s.wander = rand(s) * 2 * Math.PI;
    s.wanderBase = rand(s) * 2 * Math.PI;
    s.scale = randRange(s, p.scaleMin, p.scaleMax);
    s.baseScale = s.scale;
    s.fleece = capOf(s);
    updateSated(s);
    s.bodySeed = Math.floor(rand(s) * 4294967296) >>> 0;
    s.phase = rand(s) * 2 * Math.PI;
    s.lookT = rand(s) * p.lookEvery;
    // A full sheep that starts out grazing lifts its head at once (think): the first pick stays the same either way.
    begin(s, rand(s) < 0.5 ? 'Idle' : 'Graze');
    s.stateT = rand(s) * s.stateDur;
    return s;
  }

  function insert(s: Sheep): void {
    let i = flock.length;
    while (i > 0 && flock[i - 1].id > s.id) i--;
    flock.splice(i, 0, s);
    revision++;
  }

  // ----- states

  function begin(s: Sheep, st: SheepState): void {
    s.state = st;
    s.stateT = 0;
    if (st === 'Jump') {
      s.stateDur = 0;
      s.vy = Math.sqrt(2 * p.gravity * p.jumpHeight);
      s.y = 0;
    } else {
      const [lo, hi] = stateRange(p, st);
      s.stateDur = randRange(s, lo, hi);
      // Each walk heads off in its own general direction; the sines swing around it. A fixed
      // direction for life would keep every sheep leaning on its home spring on one side. It is
      // picked near where the sheep already faces, so a walk never starts by turning round.
      if (st === 'Walk') s.wanderBase = s.heading + (rand(s) * 2 - 1) * p.wanderPick;
    }
    s.seekGrass = false;
    s.goalOn = false;
    s.stepT = 0;
    // Told to do something in the middle of a dash: the dash is over, and it is no faster than a walk. Asleep: awake.
    if (s.dashT > 0) {
      s.dashT = 0;
      s.speed = Math.min(s.speed, p.walkSpeed);
    }
    s.asleep = false;
    if (st === 'Walk' || st === 'Graze') s.stood = 0;
    if (s.makeDo === 'now') s.makeDo = 'done';
    if (st === 'Graze') {
      // The first bite comes half a bite in: the head is down by then.
      s.biteT = 0.5 * p.grazeBite;
      s.poorT = 0;
      s.grazeAim = s.heading;
      s.nibbles = stepBites(s);
      // Mode stay: its mouth off the better grass it stands on, it turns to it first.
      if (staysHere(s) && gradeAtMouth(s) < goodGrade(s)) stayStep(s, s.heading);
    }
  }

  /** Full wool: stop grazing at the cap, graze again once it is fullResume x mass puffs under it. */
  function updateSated(s: Sheep): void {
    const cap = capOf(s);
    if (!(p.fullStop > 0) || traitsOf(s)?.hungry) s.sated = false;
    else if (s.fleece >= cap - 1e-9) s.sated = true;
    else if (s.fleece <= cap - p.fullResume * s.mass) s.sated = false;
  }

  /** Most wool this sheep carries (fleeceCapOf). */
  function capOf(s: Pick<Sheep, 'id' | 'mass' | 'woolGrade'>): number {
    const t = traitsOf(s);
    return t ? t.cap : fleeceCapOf(p, s);
  }

  // ----- better grass (params.reward; never reached in mode off)

  /** Grade of the grass at a point (all grass is grade 1 without gradeAt). */
  function gradeAt(x: number, z: number): number {
    return grass.gradeAt ? grass.gradeAt(x, z) : 1;
  }

  /** Grade of the grass at the mouth. */
  function gradeAtMouth(s: Sheep): number {
    const [mx, mz] = mouthOf(p, s);
    return gradeAt(mx, mz);
  }

  /** The better of the grass at its mouth and under its middle. */
  function goodGrade(s: Sheep): number {
    return Math.max(gradeAtMouth(s), gradeAt(s.x, s.z));
  }

  /** Mode stay: a sheep that is not full, at or on better grass. */
  function staysHere(s: Sheep): boolean {
    return rewardStays(p.reward) && !s.sated && goodGrade(s) > p.reward.stayAbove;
  }

  /** Grade and fullness at a point `d` metres (times its size) in front of the sheep if it faced `aim`: the mean fullness of three points across the mouth. */
  function grassAt(s: Sheep, aim: number, d: number): { grade: number; full: number } {
    const fx = Math.sin(aim);
    const fz = Math.cos(aim);
    const x = s.x + fx * d * s.scale;
    const z = s.z + fz * d * s.scale;
    if (!grass.fullnessAt) return { grade: gradeAt(x, z), full: 1 };
    const w = 0.5 * p.grazeRadius * s.scale;
    let sum = 0;
    for (const k of [-1, 0, 1]) sum += grass.fullnessAt(x + fz * w * k, z - fx * w * k);
    return { grade: gradeAt(x, z), full: sum / 3 };
  }

  /**
   * Mode stay, on better grass: where to go on eating it. A step towards `ahead`, or turning by
   * grazeLookTurn, twice that ... up to stayTurns times (the side with more grass first), or
   * round, whose mouth comes down on grass as good as the best at or under it, not eaten short,
   * with room; else turning on the spot to such grass. A small turn goes in the step; a big one
   * is made on the spot at stayPivot (it bites on while it turns). False when none is near.
   */
  function stayStep(s: Sheep, ahead: number): boolean {
    const here = goodGrade(s);
    const aims = [ahead];
    for (let k = 1; k <= Math.max(1, Math.round(p.reward.stayTurns)); k++) {
      const l = s.heading - k * p.grazeLookTurn;
      const r = s.heading + k * p.grazeLookTurn;
      aims.push(...(grassAhead(s, l) >= grassAhead(s, r) ? [l, r] : [r, l]));
    }
    aims.push(s.heading + Math.PI);
    const good = (g: { grade: number; full: number }): boolean => g.grade >= here && g.full >= p.grazeLookFull;
    for (const aim of aims) {
      if (!good(grassAt(s, aim, p.grazeMouth + p.grazeStep)) || !stepRoom(s, aim)) continue;
      s.grazeAim = wrapAngle(aim);
      if (Math.abs(wrapAngle(aim - s.heading)) <= p.grazeTurn + 1e-9) s.stepT = stepTime(s);
      return true;
    }
    for (const aim of aims.slice(1)) {
      if (!good(grassAt(s, aim, p.grazeMouth))) continue;
      s.grazeAim = wrapAngle(aim);
      return true;
    }
    return false;
  }

  /**
   * Mode seek: a sheep that is not full and is setting off on a walk may head for better grass
   * near by (see tune reward.seek*). True when it picked a spot: the walk is then long enough to
   * get there, and it grazes when it arrives.
   */
  function seekGoal(s: Sheep): boolean {
    const r = p.reward;
    if (!rewardSeeks(r) || s.sated || s.command || !grass.gradeAt) return false;
    if (rand(s) >= r.seekChance) return false;
    const here = gradeAt(s.x, s.z);
    const spots: [number, number, number][] = [];
    let total = 0;
    const lo = Math.max(0, r.seekMin);
    const hi = Math.max(lo, r.seekRadius);
    for (let i = 0; i < Math.max(1, Math.round(r.seekTries)); i++) {
      const a = rand(s) * 2 * Math.PI;
      const d = lo + (hi - lo) * rand(s);
      const x = s.x + Math.sin(a) * d;
      const z = s.z + Math.cos(a) * d;
      if (terrain.fieldSdf(x, z) > -p.edgeSoft) continue;
      const g = gradeAt(x, z);
      if (!(g > here)) continue;
      const f = grass.fullnessAt ? grass.fullnessAt(x, z) : 1;
      if (f < r.seekFull) continue;
      const w = (g - here) * f;
      spots.push([x, z, w]);
      total += w;
    }
    if (!(total > 0)) return false;
    let pick = rand(s) * total;
    let spot = spots[spots.length - 1];
    for (const sp of spots) {
      pick -= sp[2];
      if (pick < 0) {
        spot = sp;
        break;
      }
    }
    s.goalOn = true;
    s.goalX = spot[0];
    s.goalZ = spot[1];
    s.seekGrass = true;
    const d = Math.hypot(spot[0] - s.x, spot[1] - s.z);
    s.stateDur = Math.max(s.stateDur, (1.5 * d) / Math.max(p.walkSpeed, 1e-3) + 2);
    return true;
  }

  /** Is this sheep to stop grazing now? Its wool is full and nobody ordered it to graze. */
  const fullUp = (s: Sheep): boolean => s.sated && s.command !== 'Graze';

  /** Bites to take standing before the next step. */
  function stepBites(s: Sheep): number {
    const lo = Math.max(1, Math.round(p.grazeStepBitesMin));
    const hi = Math.max(lo, Math.round(p.grazeStepBitesMax));
    return lo + Math.min(hi - lo, Math.floor(stepRand(s) * (hi - lo + 1)));
  }

  /** Little to eat here: walk on a short way, then graze again. */
  function moveOn(s: Sheep): void {
    begin(s, 'Walk');
    s.stateDur = randRange(s, p.grazeMoveMin, p.grazeMoveMax);
    s.seekGrass = true;
    if (rewardSeeks(p.reward)) seekGoal(s);
    if (!s.goalOn && p.forage > 0) forage(s);
    if (p.makeDoMax > 0 && !makesDo(s)) s.makeDo = null;
  }

  /** Hungry, with nothing better in sight: it nibbles what there is here for a while before it goes on. Once for each way it goes. */
  function makesDo(s: Sheep): boolean {
    if (s.makeDo !== null || s.sated || s.command || !grass.fullnessAt) return false;
    if (s.fleece >= p.makeDoBelow * capOf(s)) return false;
    if (s.goalOn && Math.hypot(s.goalX - s.x, s.goalZ - s.z) < p.makeDoSight) return false;
    if (grassAt(s, s.heading, p.grazeMouth).full < p.makeDoFull) return false;
    s.seekGrass = false;
    begin(s, 'Graze');
    s.stateDur = randRange(s, p.makeDoMin, p.makeDoMax);
    s.makeDo = 'now';
    return true;
  }

  /** How full the grass is at a spot and round about, each bit counted by its grade, and how much of that it is full (0 .. 1). */
  function grassRound(x: number, z: number): { full: number; worth: number } {
    const round = p.grazeRadius + p.grazeScatter;
    let full = 0;
    let worth = 0;
    for (const [dx, dz] of FORAGE_ROUND) {
      const f = grass.fullnessAt!(x + dx * round, z + dz * round);
      full += f;
      worth += f * (1 + p.forageGrade * (Math.max(1, gradeAt(x + dx * round, z + dz * round)) - 1));
    }
    return { full: full / FORAGE_ROUND.length, worth: worth / FORAGE_ROUND.length };
  }

  /** What a spot is worth to it: the grass there, less for the way there (forageFar for all of forage m) and for each of the others that is there or on its way there (forageCrowd, less the further off). */
  function forageScore(s: Sheep, x: number, z: number, worth: number, d: number): number {
    let score = worth - (p.forageFar * d) / Math.max(p.forage, 1e-3);
    for (const o of live) {
      if (o === s) continue;
      const t = goalOf(o);
      const near = Math.min(Math.hypot(o.x - x, o.z - z), t ? Math.hypot(t.x - x, t.z - z) : Infinity);
      if (near < FORAGE_NEAR) score -= p.forageCrowd * (1 - near / FORAGE_NEAR);
    }
    return score;
  }

  /**
   * Off to grass worth eating: of a few spots up to p.forage metres off with grass p.forageFull full
   * there and round about, the one with the best score (forageScore). It grazes when it gets there
   * and likes it there from then on. `over`: only to one whose grass is worth that much more than
   * what it has here. Soil and the bare earth round the meadow are never worth it.
   */
  /** (x, z) is in a disc `r` round that a sheep may stand all over: not in a strip narrower than 2r (between two things, say). */
  function wideAt(x: number, z: number, r: number): boolean {
    for (let k = -1; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const cx = k < 0 ? x : x + Math.sin(a) * r;
      const cz = k < 0 ? z : z + Math.cos(a) * r;
      if (terrain.fieldSdf(cx, cz) <= -p.edgeHard - r) return true;
    }
    return false;
  }

  function forage(s: Sheep, over = -Infinity): void {
    if (!grass.fullnessAt) return;
    const seen: { x: number; z: number; d: number; score: number }[] = [];
    // (a lamb stays near the sheep it keeps to)
    const near = traitsOf(s)?.homeRadius ?? p.homeRadius;
    const far = near < p.homeRadius ? Math.min(p.forage, 2 * near) : p.forage;
    const here = over > -Infinity ? grassRound(s.x, s.z).worth + over : -Infinity;
    for (let i = 0; i < FORAGE_TRIES; i++) {
      const a = rand(s) * 2 * Math.PI;
      const d = p.grazeMouth * s.scale + far * rand(s);
      const x = s.x + Math.sin(a) * d;
      const z = s.z + Math.cos(a) * d;
      // (near the edge too, wherever it may stand; with params.forageWide not in a strip narrower than twice that)
      if (terrain.fieldSdf(x, z) > -p.edgeHard - FORAGE_EDGE || (p.forageWide > 0 && !wideAt(x, z, p.forageWide))) continue;
      const g = grassRound(x, z);
      if (g.full < p.forageFull || g.worth < here) continue;
      seen.push({ x, z, d, score: forageScore(s, x, z, g.worth, d) });
    }
    // (the best it can get to: finding that out is the dear part)
    seen.sort((a, b) => b.score - a.score);
    const to = seen.slice(0, FORAGE_LOOK).find((c) => !(p.ways > 0) || waysNow().reaches(s.x, s.z, c.x, c.z));
    if (!to) return;
    s.goalOn = true;
    s.goalX = to.x;
    s.goalZ = to.z;
    s.stateDur = Math.max(s.stateDur, (1.5 * to.d) / Math.max(p.walkSpeed, 1e-3) + 2);
  }

  /**
   * Grazing, one fixed step: a bite every grazeBite seconds while it stands; after a few, a small
   * step forward (no bite in it), then bites again.
   */
  function grazeTick(s: Sheep, h: number): void {
    // Full: it finishes the step it is in and bites no more (think() lifts its head).
    if (fullUp(s) && !(s.stepT > 0)) {
      s.food = 0;
      return;
    }
    if (s.stepT > 0) {
      s.food = 0;
      s.stepT -= h;
      if (s.stepT > 0) return;
      s.stepT = 0;
      // Head down again in the new spot: the first bite half a bite on.
      s.biteT = 0.5 * p.grazeBite;
      s.nibbles = stepBites(s);
      return;
    }
    if (!bite(s, h)) return;
    // That was a bite: after the last of this lot, step on (unless it walked off to find more).
    s.nibbles--;
    if (s.state === 'Graze' && s.nibbles <= 0) {
      // (a pinned sheep bites on where it is)
      if (pins.size > 0 && pins.has(s.id)) s.nibbles = stepBites(s);
      else startStep(s);
    }
  }

  /**
   * Pick where the next small step goes and start it. The way bends a little at random, or back
   * towards home when the sheep has strayed. It has to have room (the map's edge, other sheep) and grass worth eating one step past the mouth; if not, it tries grazeLookTurn to
   * the side with more grass, then the other side. Room but no grass anywhere in front: it walks on
   * to find some (when it grazes of its own accord). No room at all: it stays and bites on here.
   */
  function startStep(s: Sheep): void {
    s.nibbles = stepBites(s);
    if (!(p.grazeStep > 0)) return;
    let bend = (stepRand(s) * 2 - 1) * p.grazeTurn;
    const hx = s.home.x - s.x;
    const hz = s.home.z - s.z;
    if (Math.hypot(hx, hz) > p.homeRadius) {
      const back = wrapAngle(Math.atan2(hx, hz) - s.heading);
      bend = clamp(back, -p.grazeTurn, p.grazeTurn);
    }
    const ahead = s.heading + bend;
    if (staysHere(s) && stayStep(s, ahead)) return;
    const way = stepWay(s, ahead, s.makeDo === 'now' ? p.makeDoFull : p.grazeLookFull);
    if (way.aim !== null) {
      s.grazeAim = way.aim;
      s.stepT = stepTime(s);
    } else if (way.roomy && !s.command) moveOn(s);
  }

  /** Where a step to grass at least `full` full goes: towards `ahead`, else grazeLookTurn to the side with more grass, else to the other (null: nowhere); and whether there is room for any of them. */
  function stepWay(s: Sheep, ahead: number, full: number): { aim: number | null; roomy: boolean } {
    const left = s.heading - p.grazeLookTurn;
    const right = s.heading + p.grazeLookTurn;
    const sides = grassAhead(s, left) >= grassAhead(s, right) ? [left, right] : [right, left];
    let roomy = false;
    for (const aim of [ahead, ...sides]) {
      if (!stepRoom(s, aim)) continue;
      roomy = true;
      if (grassAhead(s, aim) >= full) return { aim: wrapAngle(aim), roomy };
    }
    return { aim: null, roomy };
  }

  /** How full the grass is one step past the mouth, if the sheep faced `aim`: the mean of three points across the mouth. */
  function grassAhead(s: Sheep, aim: number): number {
    if (!grass.fullnessAt) return 1;
    const fx = Math.sin(aim);
    const fz = Math.cos(aim);
    const d = (p.grazeMouth + p.grazeStep) * s.scale;
    const w = 0.5 * p.grazeRadius * s.scale;
    let sum = 0;
    for (const k of [-1, 0, 1]) sum += grass.fullnessAt(s.x + fx * d + fz * w * k, s.z + fz * d - fx * w * k);
    return sum / 3;
  }

  /**
   * Room for a step towards `aim`: grazeRoom past it is still grazeRoom inside the map's hard
   * limit; inside the soft margin it never takes the sheep closer to the edge; and no sheep in
   * front is nearer than bodyGap + grazeRoom.
   */
  function stepRoom(s: Sheep, aim: number): boolean {
    const fx = Math.sin(aim);
    const fz = Math.cos(aim);
    const step = p.grazeStep * s.scale;
    const ex = s.x + fx * step;
    const ez = s.z + fz * step;
    const ax = ex + fx * p.grazeRoom;
    const az = ez + fz * p.grazeRoom;
    if (-terrain.fieldSdf(ax, az) < p.edgeHard + p.grazeRoom) return false;
    const ed = -softSdf(s.x, s.z);
    if (ed < p.edgeSoft && -softSdf(ex, ez) < ed) return false;
    const turned = { ...s, heading: aim };
    for (const o of others) {
      if (o === s) continue;
      if ((o.x - s.x) * fx + (o.z - s.z) * fz <= 0) continue; // behind it
      if (gapOf(turned, o) < p.bodyGap + p.grazeRoom) return false;
    }
    return true;
  }

  /** One bite every grazeBite seconds while grazing: food from the grass, wool from the food. True when it bit. */
  function bite(s: Sheep, h: number): boolean {
    s.biteT -= h;
    if (s.biteT > 0) return false;
    s.biteT += p.grazeBite;
    s.sinceBite = 0;
    const own = traitsOf(s);
    const amount = own ? biteAmount(p, s.mass) * own.eat : biteAmount(p, s.mass);
    let [mx, mz] = mouthOf(p, s);
    if (p.grazeScatter > 0) {
      const a = stepRand(s) * 2 * Math.PI;
      const far = p.grazeScatter * s.scale * Math.sqrt(stepRand(s));
      mx += Math.sin(a) * far;
      mz += Math.cos(a) * far;
    }
    const reward = p.reward.mode !== 'off';
    // The grade is read before the bite (a bite never changes it).
    const grade = reward ? gradeAt(mx, mz) : 0;
    // A pinned sheep eats from its feed, which never runs out; the grass under it is not touched.
    const pin = pins.size > 0 ? pins.get(s.id) : undefined;
    const food = pin ? amount * Math.max(0, pin.food) : Math.max(0, grass.graze(mx, mz, p.grazeRadius * s.scale, amount) || 0);
    s.food = food / Math.max(p.grazeBite, 1e-6);
    s.eaten += food;
    if (reward && food > 0) s.biteGrade = grade;
    if (rewardRich(p.reward)) {
      const g = Math.max(1, grade);
      const add = richGrowth(p, s.mass, s.fleece, s.woolGrade, g, food * p.fleecePerFood);
      if (add > 0) {
        s.woolGrade = (s.fleece * s.woolGrade + add * g) / (s.fleece + add);
        s.fleece += add;
      }
    } else {
      s.fleece = Math.min(capOf(s), s.fleece + food * p.fleecePerFood);
    }
    updateSated(s);
    if (food < p.grazeLeave * amount && s.makeDo !== 'now') s.poorT += p.grazeBite;
    else s.poorT = 0;
    // Nothing much left here (and the sheep is grazing of its own accord): go and find more.
    // Mode stay, on better grass: turn to some of it that is not eaten yet, if there is any.
    if (s.poorT >= p.grazeGiveUp && !s.command) {
      if (staysHere(s) && s.stepT <= 0 && stayStep(s, s.heading)) s.poorT = 0;
      else moveOn(s);
    }
    return true;
  }

  function chooseNext(s: Sheep): void {
    if (tripOn(s)) {
      begin(s, 'Walk');
      s.stateDur = 1e3;
      return;
    }
    // Hungry, with nothing left at its mouth: off to where there is some (when it sees any), unless
    // there is some a step away.
    const eaten = p.forage > 0 && !s.sated && !s.command && !bare && !pins.has(s.id) && grassAt(s, s.heading, p.grazeMouth).full < p.grazeLookFull;
    const way = eaten ? stepWay(s, s.heading, p.grazeLookFull) : null;
    if (eaten && way?.aim == null) {
      moveOn(s);
      if (s.goalOn || s.makeDo === 'now') return;
    }
    // Stood long enough (a full sheep cannot graze, and Idle picked a few times running kept one
    // on the spot for half a minute): it moves next.
    const rested = p.standMax > 0 && s.stood >= p.standMax;
    const w: Record<SheepState, number> = {
      Idle: rested ? 0 : p.weightIdle,
      Graze: s.sated || (bare && !pins.has(s.id)) ? 0 : p.weightGraze,
      Walk: p.weightWalk,
      Jump: s.state === 'Jump' || rested ? 0 : p.weightJump,
    };
    const own = traitsOf(s);
    if (own) {
      w.Idle *= own.idles;
      w.Graze *= own.grazes;
      w.Walk *= own.walks;
    }
    // Mode stay, on better grass and not full: much rather graze on.
    if (staysHere(s)) {
      const k = Math.max(0, p.reward.stayWalk);
      w.Idle *= k;
      w.Walk *= k;
      w.Jump *= k;
      w.Graze *= Math.max(1, p.reward.stayGraze);
    }
    const total = w.Idle + w.Graze + w.Walk + w.Jump;
    let pick: SheepState = 'Walk';
    if (total > 0) {
      let r = rand(s) * total;
      for (const st of SHEEP_STATES) {
        if (w[st] <= 0) continue;
        pick = st;
        r -= w[st];
        if (r < 0) break;
      }
    }
    begin(s, pick);
    if (pick === 'Walk' && rewardSeeks(p.reward)) seekGoal(s);
    // A stroll of a hungry one leads, as often as not, to where the grass is better than here.
    if (pick === 'Walk' && p.forage > 0 && p.forageStroll > 0 && !s.sated && !bare && !s.goalOn && rand(s) < p.forageStroll) {
      forage(s, p.forageOver);
      if (s.goalOn) s.seekGrass = true;
    }
    // (it goes on grazing with the step to it)
    if (pick === 'Graze' && way?.aim != null) {
      s.grazeAim = way.aim;
      s.stepT = stepTime(s);
    }
  }

  /** Start the waiting order now. */
  function startCommand(s: Sheep): void {
    s.commandStarted = true;
    begin(s, s.command as SheepState);
  }

  function finishCommandOrState(s: Sheep): void {
    if (s.seekGrass && !s.command && !s.sated && !tripOn(s)) {
      begin(s, 'Graze');
      return;
    }
    if (s.command) {
      s.command = null;
      s.commandStarted = false;
      s.resume = null;
    }
    chooseNext(s);
  }

  function land(s: Sheep): void {
    s.y = 0;
    s.vy = 0;
    s.slideX = 0;
    s.slideZ = 0;
    if (s.command && !s.commandStarted) {
      // An order given in the air waits for the landing.
      s.state = 'Walk';
      startCommand(s);
      return;
    }
    if (s.command === 'Jump') {
      s.command = null;
      s.commandStarted = false;
      const r = s.resume;
      s.resume = null;
      if (r) {
        s.state = r.state;
        s.stateT = r.stateT;
        s.stateDur = r.stateDur;
        return;
      }
    }
    chooseNext(s);
  }

  /** State machine for one sheep, one fixed step. Jump physics is in move(). */
  function think(s: Sheep, h: number): void {
    if (s.asleep) return;
    s.lookT -= h;
    if (s.lookT <= 0) {
      s.look = (rand(s) * 2 - 1) * p.lookMax;
      s.lookT = p.lookEvery * (0.5 + rand(s));
    }
    if (s.state === 'Idle' || s.state === 'Jump') s.stood += h;
    if (s.state === 'Jump') return;
    if (s.command && !s.commandStarted) {
      startCommand(s);
      return;
    }
    s.stateT += h;
    const trip = tripOn(s);
    if (trip) {
      trip.t += h;
      const left = Math.hypot(trip.x - s.x, trip.z - s.z);
      if (left < trip.r || (left < trip.r + BLOCK_NEAR && (blocked.get(s.id) ?? 0) > BLOCK_THERE)) {
        trip.there = true;
        begin(s, 'Idle');
      } else if (s.state !== 'Walk' && !s.command && !(s.dashT > 0) && !(s.stepT > 0)) s.stateDur = Math.min(s.stateDur, s.stateT + TRIP_LEAVE);
    }
    if (nudged.size > 0) stepAside(s);
    if (outlined) backOff(s, h);
    if (p.ways > 0) heldUp(s, h);
    // Mode seek: there. It grazes here (finishCommandOrState) and likes it here from now on.
    if (s.goalOn && s.state === 'Walk' && Math.hypot(s.goalX - s.x, s.goalZ - s.z) < p.reward.seekArrive) {
      s.home = { x: s.goalX, z: s.goalZ };
      s.goalOn = false;
      s.stateDur = s.stateT;
    }
    // Wool full while grazing: it lifts its head over fullLeave seconds and does something else.
    if (s.state === 'Graze' && fullUp(s)) s.stateDur = Math.min(s.stateDur, s.stateT + p.fullLeave);
    if (s.stateT >= s.stateDur) finishCommandOrState(s);
  }

  /** Sheep with an outline: how long each has had another right before it as it walks, and how long one that stands has had one on its way at it (and which way that one was going). */
  const blocked = new Map<number, number>();
  const nudged = new Map<number, { t: number; heading: number; side: number }>();
  const heldTurn = new Map<number, number>();
  /** How long it has been well inside another (it was carried, thrown or pushed there and cannot be pushed off). */
  const deep = new Map<number, number>();
  const backing = new Map<number, number>();
  const rounds = new Map<number, { t: number; side: number }>();
  /** Head to head with another (or its head held by one it cannot turn through) it goes back a step or two, where there is room. */
  function backOff(s: Sheep, h: number): void {
    const round = rounds.get(s.id);
    if (round && (round.t -= h) <= 0) rounds.delete(s.id);
    const left = backing.get(s.id);
    if (left !== undefined) {
      if (left <= h || s.state !== 'Walk') backing.delete(s.id);
      else backing.set(s.id, left - h);
      return;
    }
    // (nowhere to be pushed: one that lies there gets up, and it walks off)
    if ((deep.get(s.id) ?? 0) > DEEP_AFTER && s.state !== 'Walk' && s.state !== 'Jump' && !s.command && !(s.dashT > 0)) {
      deep.delete(s.id);
      begin(s, 'Walk');
      return;
    }
    if (s.state !== 'Walk' || Math.max(blocked.get(s.id) ?? 0, heldTurn.get(s.id) ?? 0, deep.get(s.id) ?? 0) < BACK_AFTER) return;
    const far = 0.4;
    const x = s.x - Math.sin(s.heading) * far;
    const z = s.z - Math.cos(s.heading) * far;
    const was = shapeAt(s, s.x, s.z, s.heading);
    const at = shapeAt(s, x, z, s.heading);
    if (!was || !at || !allowed(x, z)) return;
    for (const b of others) {
      if (b.id === s.id) continue;
      const pb = placed(b);
      if (!pb) continue;
      const gap = outlineGap(at, pb, 1);
      if (gap < 0 && gap < outlineGap(was, pb, 1)) return;
    }
    heldTurn.delete(s.id);
    deep.delete(s.id);
    const time = BACK_TIME * (0.6 + 0.8 * rand(s));
    backing.set(s.id, time);
    // By on the side away from the one nearest before it (its right, if that one is straight before it).
    let side = -1;
    let near = Infinity;
    for (const b of others) {
      const dx = b.x - s.x;
      const dz = b.z - s.z;
      const d = Math.hypot(dx, dz);
      if (b.id === s.id || d >= near || dx * Math.sin(s.heading) + dz * Math.cos(s.heading) <= 0) continue;
      near = d;
      // (its left is +)
      side = dx * Math.cos(s.heading) - dz * Math.sin(s.heading) < -PASS_STRAIGHT ? 1 : -1;
    }
    rounds.set(s.id, { t: time + ROUND_TIME, side });
  }
  /** Nothing is known any more of what a sheep (or any) is up against. */
  function forgetTouch(id?: number): void {
    for (const m of [blocked, nudged, heldTurn, deep, backing, rounds, squeeze]) {
      if (id === undefined) m.clear();
      else m.delete(id);
    }
  }
  /** Nudged by one on its way, it makes room: a few steps to the side. */
  function stepAside(s: Sheep): void {
    const n = nudged.get(s.id);
    if (!n || n.t < ASIDE_AFTER || s.command || s.dashT > 0 || s.stepT > 0 || pins.has(s.id) || (s.state !== 'Idle' && s.state !== 'Graze')) return;
    nudged.delete(s.id);
    begin(s, 'Walk');
    // (where something is being done to another: to the nearest spot clear of all that)
    if (n.side === 0 && p.ways > 0 && p.forage > 0) {
      const to = landingClear(s.x, s.z, s, n.heading, ASIDE_ROOM);
      if (Math.hypot(to.x - s.x, to.z - s.z) > 0.3) {
        s.goalOn = true;
        s.goalX = to.x;
        s.goalZ = to.z;
        s.stateDur = 6;
        return;
      }
    }
    s.wanderBase = n.heading + n.side * (0.5 * Math.PI - 0.3);
    // (it likes it there from now on)
    s.home = { x: s.x + Math.sin(s.wanderBase), z: s.z + Math.cos(s.wanderBase) };
    s.stateDur = randRange(s, ASIDE_MIN, ASIDE_MAX);
  }

  /** On its way somewhere, and something (another, as often as not) keeps it where it is: it stands a moment, or grazes where it is. */
  const passing = new Map<number, { id: number; side: number; t: number }>();
  /** Until when it squeezes by the others (its wool and theirs give more): it was kept where it was for a while on its way. */
  const squeeze = new Map<number, number>();
  const squeezes = (s: Sheep): boolean => (squeeze.get(s.id) ?? -1) > time;
  const holdups = new Map<number, { x: number; z: number; t: number }>();
  function heldUp(s: Sheep, h: number): void {
    // (a stroll too, with params.strollHeld: it goes another way instead of walking on the spot)
    const going = onWay(s) !== undefined;
    if (s.state !== 'Walk' || s.command || s.dashT > 0 || (!going && !(p.strollHeld > 0))) {
      holdups.delete(s.id);
      return;
    }
    const at = holdups.get(s.id);
    if (!at || Math.hypot(s.x - at.x, s.z - at.z) > HELD_UP) {
      holdups.set(s.id, { x: s.x, z: s.z, t: 0 });
      return;
    }
    at.t += h;
    if (!going) {
      if (at.t < p.strollHeld) return;
      holdups.delete(s.id);
      // (it turns and strolls off the other way a little, and likes it there)
      s.wanderBase = s.heading + Math.PI + (rand(s) - 0.5);
      s.home = { x: s.x + Math.sin(s.wanderBase) * ASIDE_MIN, z: s.z + Math.cos(s.wanderBase) * ASIDE_MIN };
      s.stateT = 0;
      s.stateDur = randRange(s, ASIDE_MIN, ASIDE_MAX);
      return;
    }
    if (outlined && at.t > Math.min(SQUEEZE_AFTER, (p.tripHeld > 0 ? p.tripHeld : HELD_UP_TIME) - 1)) squeeze.set(s.id, time + SQUEEZE_TIME);
    if (at.t < (p.tripHeld > 0 ? p.tripHeld : HELD_UP_TIME)) return;
    holdups.delete(s.id);
    if (tripOn(s)) begin(s, 'Idle');
    else {
      s.goalOn = false;
      s.stateDur = s.stateT;
    }
  }

  // ----- steering and movement

  /**
   * The heading a walking sheep steers for. It depends on where the sheep is and on the time, never
   * on where it faces now: the look-ahead probe goes along the way the sheep wants to go (wander +
   * home), so turning cannot shift the target and the sheep cannot chase it round (probes
   * along the heading made 61 of 90 spins). Grazing, standing and jumping sheep keep their heading:
   * crowded, they are pushed aside instead.
   */
  /**
   * How much one on its way (with an outline) minds `o`, minding the others on their way `mind`: one
   * that sits on a thing or is about to come down there at least params.solidMind, one that is not on
   * its way at least params.stillMind.
   */
  function mindOf(o: Sheep, mind: number): number {
    if (!outlined) return mind;
    if (o.held) return Math.max(mind, p.solidMind);
    return onWay(o) ? mind : Math.max(mind, p.stillMind);
  }

  function desiredHeading(s: Sheep): number {
    if (s.state === 'Graze') return s.grazeAim;
    if (s.state !== 'Walk') return s.heading;
    let [gx, gz] = drive(s);
    const round = rounds.size > 0 ? rounds.get(s.id) : undefined;
    if (round) {
      const c = Math.cos(round.side * ROUND_TURN);
      const n = Math.sin(round.side * ROUND_TURN);
      [gx, gz] = [gx * c + gz * n, gz * c - gx * n];
    }
    let dx = gx;
    let dz = gz;
    const going = p.ways > 0 && onWay(s) !== undefined;
    const mind = onWay(s) ? (outlined ? p.tripMind : TRIP_MIND) : 1;
    /** Another at (tx, tz) from it, `g` m of air between them: a pull to the side it goes by on. */
    const passBy = (o: Sheep, g: number, tx: number, tz: number): void => {
      if (g >= PASS_FROM) return;
      const l = Math.hypot(gx, gz);
      if (!(l > 1e-6)) return;
      const fx = gx / l;
      const fz = gz / l;
      const t = Math.hypot(tx, tz);
      const ahead = (tx * fx + tz * fz) / t;
      if (ahead < 0.3) return;
      // (its right is (-fz, fx); how far the other is to that side)
      const right = -tx * fz + tz * fx;
      const coming = o.state === 'Walk' && Math.sin(o.heading) * fx + Math.cos(o.heading) * fz < 0;
      // (the side it began to go by this one on, as long as it is at it)
      const at = passing.get(s.id);
      const kept = at && at.id === o.id && time - at.t < PASS_KEEP && time >= at.t ? at.side : 0;
      let side = kept || (coming && Math.abs(right) < PASS_STRAIGHT ? 1 : right > 0 ? -1 : 1);
      // (no room on that side: on the other)
      if (!allowed(s.x - fz * side, s.z + fx * side) && allowed(s.x + fz * side, s.z - fx * side)) side = -side;
      if (!at || at.id === o.id || time - at.t >= PASS_KEEP || time < at.t) passing.set(s.id, { id: o.id, side, t: time });
      const k = side * PASS_PULL * ahead * (1 - g / PASS_FROM);
      dx += -fz * k;
      dz += fx * k;
    };
    // Separation, fading as (1 - g^2/r^2)^2 with g the air between the two bodies.
    for (const o of others) {
      if (o === s) continue;
      const ox = s.x - o.x;
      const oz = s.z - o.z;
      const d = Math.hypot(ox, oz);
      if (d < 1e-6) continue;
      const g = Math.max(0, gapOf(s, o));
      if (g >= p.sepRadius) continue;
      const f = (1 - (g * g) / (p.sepRadius * p.sepRadius)) ** 2 * p.sepWeight * (mind < 1 ? mindOf(o, mind) : mind);
      dx += (ox / d) * f;
      dz += (oz / d) * f;
      if (going) passBy(o, g, -ox, -oz);
    }
    // (going round something it keeps to its way, which keeps off everything)
    if (bendOf(s)) {
      // (the others never push it into a wall: along it)
      if (-terrain.fieldSdf(s.x, s.z) < p.edgeHard + WAY_WALL) {
        const [ex, ez] = gradient(terrain.fieldSdf, s.x, s.z);
        const into = dx * ex + dz * ez;
        if (into > 0) {
          dx -= ex * into;
          dz -= ez * into;
        }
      }
      return Math.hypot(dx, dz) < 1e-3 ? s.heading : Math.atan2(dx, dz);
    }
    // Avoidance: here and at the look-ahead probe, along the wanted way.
    const soft = softEdge(s);
    const sdf = sdfOf(s);
    const gl = Math.hypot(gx, gz);
    const fx = gl > 1e-6 ? gx / gl : Math.sin(s.heading);
    const fz = gl > 1e-6 ? gz / gl : Math.cos(s.heading);
    const probes: [number, number][] = [
      [s.x, s.z],
      [s.x + fx * aheadOf(s, p.lookAhead), s.z + fz * aheadOf(s, p.lookAhead)],
    ];
    for (const [px, pz] of probes) {
      const ed = -sdf(px, pz);
      if (ed < soft) {
        const k = clamp((soft - ed) / Math.max(soft - p.edgeHard, 1e-3), 0, 1);
        const [ex, ez] = gradient(sdf, px, pz);
        dx -= ex * p.avoidWeight * k;
        dz -= ez * p.avoidWeight * k;
      }
    }
    // The pulls cancel out (a point the sheep would otherwise circle): walk on as it faces.
    if (Math.hypot(dx, dz) < Math.max(p.steerDeadband, 1e-6)) return s.heading;
    return clearWay(s, Math.atan2(dx, dz));
  }

  /**
   * A wanted heading straight into ground the sheep would brake to a stop at (the map's edge
   * brakeAhead in front) gives way to the heading nearest to where the sheep faces that
   * nothing brakes (ground or another sheep), turning first the way it wanted to. In a strip
   * narrower than both soft margins the push off one side used to aim the sheep at the other,
   * where it stood turning to and fro until the walk ended; and a way picked next to the wanted
   * one flipped from one end of the strip to the other as the wander swung.
   */
  function clearWay(s: Sheep, want: number): number {
    if (!(p.wallBend > 0) || groundAhead(s, want) < p.wallStop) return want;
    const first = wrapAngle(want - s.heading) >= 0 ? 1 : -1;
    // (the air to each other sheep is the same whichever way it looks: worked out once)
    const gaps = new Map<Sheep, number>();
    for (let a = 0; a <= Math.PI + 1e-9; a += p.wallBend) {
      for (const side of a > 0 ? [first, -first] : [first]) {
        const h = wrapAngle(s.heading + side * a);
        if (blockedAhead(s, h, s, gaps) < p.wallStop) return h;
      }
    }
    return want;
  }

  /** Wander (two slow sines) plus the pull of home: where a walking sheep wants to go. */
  function drive(s: Sheep): [number, number] {
    let dx = 0;
    let dz = 0;
    const wa =
      s.wanderBase +
      p.wanderTurn * (Math.sin(p.wanderFreq1 * time + s.wander) + p.wanderMix * Math.sin(p.wanderFreq2 * time + p.wanderPhase2 * s.wander));
    dx += p.wanderWeight * Math.sin(wa);
    dz += p.wanderWeight * Math.cos(wa);
    // Something in the way to where it is going: it goes round it.
    const bend = bendOf(s);
    if (bend && !bend.straight) {
      const gx = bend.x - s.x;
      const gz = bend.z - s.z;
      const gd = Math.max(Math.hypot(gx, gz), 1e-6);
      return [dx * WAY_WANDER + (gx / gd) * TRIP_PULL, dz * WAY_WANDER + (gz / gd) * TRIP_PULL];
    }
    // Mode seek: pulled to the better grass it saw, its wander still swaying it; home waits.
    if (s.goalOn && !onWay(s)) {
      const gx = s.goalX - s.x;
      const gz = s.goalZ - s.z;
      const gd = Math.hypot(gx, gz);
      if (gd > 1e-9) {
        dx += (gx / gd) * p.reward.seekWeight;
        dz += (gz / gd) * p.reward.seekWeight;
      }
      return [dx, dz];
    }
    const trip = onWay(s);
    if (trip) {
      const gx = trip.x - s.x;
      const gz = trip.z - s.z;
      const gd = Math.hypot(gx, gz);
      // (close by it heads straight there)
      const near = Math.min(1, gd / 2);
      return gd > 1e-9 ? [dx * near + (gx / gd) * TRIP_PULL, dz * near + (gz / gd) * TRIP_PULL] : [dx, dz];
    }
    // Home: soft spring beyond homeRadius, full strength at twice the radius.
    const hx = s.home.x - s.x;
    const hz = s.home.z - s.z;
    const hd = Math.hypot(hx, hz);
    const roam = traitsOf(s)?.homeRadius ?? p.homeRadius;
    if (hd > roam && hd > 1e-9) {
      const f = p.homeWeight * Math.min(1, (hd - roam) / Math.max(roam, 1e-3));
      dx += (hx / hd) * f;
      dz += (hz / hd) * f;
    }
    return [dx, dz];
  }

  function targetSpeed(s: Sheep, want: number): number {
    switch (s.state) {
      case 'Walk': {
        if (backing.size > 0 && backing.has(s.id)) return -BACK_SPEED;
        // Slow down to turn: full speed within slowFrom of the wanted heading, 0 straight behind.
        const off = Math.cos(wrapAngle(want - s.heading));
        // (on its way somewhere it turns to it first, so it never circles round it)
        const turnFactor = onWay(s) ? clamp((off - 0.15) / 0.6, 0, 1) : clamp((1 + off) / Math.max(1 + Math.cos(p.slowFrom), 1e-6), 0, 1);
        return p.walkSpeed * (traitsOf(s)?.walk ?? 1) * (tripOn(s)?.pace ?? (s.goalOn && p.forage > 0 ? p.foragePace : 1)) * turnFactor * (1 - blockedAhead(s)) * (blocked.size > 0 && blocked.has(s.id) ? PRESS : 1);
      }
      case 'Graze':
        return grazeStepSpeed(s);
      case 'Idle':
        return 0;
      default:
        return s.speed;
    }
  }

  /** How much the map's edge brakes a sheep facing `heading`: 0 clear .. 1 at the hard limit. */
  function groundAhead(s: Sheep, heading: number): number {
    if (bendOf(s)) return 0;
    const far = aheadOf(s, p.brakeAhead);
    const px = s.x + Math.sin(heading) * far;
    const pz = s.z + Math.cos(heading) * far;
    const soft = softEdge(s);
    return clamp((soft + sdfOf(s)(px, pz)) / Math.max(soft - p.edgeHard, 1e-3), 0, 1);
  }

  /**
   * How much the way in front is blocked: the ground brakeAhead metres along the heading (0 =
   * outside the soft margin of the map's edge, 1 = at the hard limit), or
   * another sheep's body just in front. Only brakes, never steers.
   */
  function blockedAhead(s: Sheep, heading = s.heading, self: Sheep = s, gaps?: Map<Sheep, number>): number {
    // Another sheep in front: brake as the air between the bodies closes from bodyGap + sepRadius
    // to bodyGap, more the more squarely it is in front.
    let kb = 0;
    let kbMind = 0;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    for (const o of others) {
      if (o === self) continue;
      const ox = o.x - s.x;
      const oz = o.z - s.z;
      const d = Math.hypot(ox, oz);
      const c = d > 1e-9 ? (ox * fx + oz * fz) / d : 0;
      if (c <= 0) continue;
      let g = gaps?.get(o);
      if (g === undefined) {
        g = gapOf(s, o);
        gaps?.set(o, g);
      }
      // (by its outline it is nose to wool with it: it brakes later than a plain body)
      const from = outlined ? p.nudgeBrake : p.sepRadius;
      const k = c * clamp((p.bodyGap + from - g) / Math.max(from, 1e-3), 0, 1);
      kb = Math.max(kb, k);
      if (outlined) kbMind = Math.max(kbMind, k * mindOf(o, p.tripMind));
    }
    return Math.max(groundAhead(s, heading), onWay(s) ? (outlined ? kbMind : kb * TRIP_MIND) : kb);
  }

  /**
   * Speed of a grazing sheep: 0 while it bites; in a step, a half sine that covers grazeStep
   * metres (times its size) in grazeStepTime seconds, starting and ending at rest.
   */
  function grazeStepSpeed(s: Sheep, left = s.stepT): number {
    if (!(left > 0)) return 0;
    const T = stepTime(s);
    const u = clamp(1 - left / T, 0, 1);
    return ((Math.PI * p.grazeStep * s.scale) / (2 * T)) * Math.sin(Math.PI * u);
  }

  /** How long a step takes: grazeStepTime, longer for a big sheep whose step would otherwise be faster than walking. */
  function stepTime(s: Sheep): number {
    return Math.max(p.grazeStepTime, (Math.PI * p.grazeStep * s.scale) / (2 * Math.max(p.walkSpeed, 1e-3)), 1e-3);
  }

  /** The fastest a sheep may turn at this speed: no tighter than turnRadius body lengths, pivotRate standing or grazing. */
  function turnCap(s: Sheep): number {
    // Grazing it only ever bends its way gently, step or no step.
    if (s.state === 'Graze') {
      // Mode stay: turning round to better grass, it turns quicker.
      if (rewardStays(p.reward) && Math.abs(wrapAngle(s.grazeAim - s.heading)) > p.grazeTurn + 1e-9) {
        return Math.min(p.turnRate, Math.max(p.pivotRate, p.reward.stayPivot));
      }
      return Math.min(p.turnRate, p.pivotRate);
    }
    const radius = Math.max(p.turnRadius * p.bodyLength * s.scale, 1e-6);
    const nimble = traitsOf(s)?.turn ?? 1;
    const pivot = (onWay(s) ? Math.max(p.pivotRate, TRIP_TURN) : p.pivotRate) * nimble;
    return Math.min(p.turnRate, Math.max(pivot, (Math.abs(s.speed) / radius) * nimble));
  }

  /**
   * A dashing sheep's speed over this step: by the end of it it has covered dashFar times
   * 1 - (1 - u)^dashPow, u the share of dashTime gone, less whatever is in front brakes it by.
   */
  function dashSpeed(s: Sheep, h: number): number {
    const done = (left: number): number => 1 - clamp(left / Math.max(s.dashTime, 1e-6), 0, 1) ** s.dashPow;
    const from = done(s.dashT);
    s.dashT = Math.max(0, s.dashT - h);
    return ((s.dashFar * (done(s.dashT) - from)) / h) * (1 - blockedAhead(s));
  }

  function move(s: Sheep, want: number, push: [number, number], h: number): void {
    const dashing = s.dashT > 0;
    // Turn: time-optimal approach to the wanted heading under the caps (no overshoot).
    const canTurn = s.state === 'Walk' || s.state === 'Graze';
    let wantRate = 0;
    if (canTurn) {
      let diff = wrapAngle(want - s.heading);
      // Wanted heading nearly straight behind: keep turning the way the sheep already turns,
      // or it flips between left and right every step and never turns round.
      if (Math.abs(diff) > BEHIND && s.turn !== 0) diff = Math.sign(s.turn) * Math.abs(diff);
      wantRate = Math.sign(diff) * Math.min(turnCap(s), Math.sqrt(2 * p.turnAccel * (traitsOf(s)?.turn ?? 1) * Math.abs(diff)));
    }
    const quick = p.turnAccel * (traitsOf(s)?.turn ?? 1);
    s.turn += clamp(wantRate - s.turn, -quick * h, quick * h);
    s.turn = clamp(s.turn, -p.turnRate, p.turnRate);
    // (its head against another: it does not swing it through that one)
    const own = Math.abs(s.turn) > 1e-3 && !squeezes(s) ? traitsOf(s)?.outline : undefined;
    if (own) {
      const to = wrapAngle(s.heading + s.turn * h);
      const deep = depthAt(s, to);
      if (deep > 0 && deep > depthAt(s, s.heading) + 1e-6) {
        s.turn *= TURN_AGAINST;
        heldTurn.set(s.id, (heldTurn.get(s.id) ?? 0) + h);
      } else heldTurn.delete(s.id);
    }
    s.heading = wrapAngle(s.heading + s.turn * h);

    // Speed eases with 1 - exp(-dt * k). A grazing sheep's step follows its own curve exactly,
    // from rest to rest; only what is left of a walk's speed eases out on top of it.
    if (s.state === 'Graze') {
      const was = s.stepT > 0 ? grazeStepSpeed(s, s.stepT + h) : 0;
      s.speed = grazeStepSpeed(s) + (s.speed - was) * Math.exp(-h * p.speedEase);
    } else if (dashing) {
      s.speed = dashSpeed(s, h);
    } else {
      s.speed += (targetSpeed(s, want) - s.speed) * (1 - Math.exp(-h * p.speedEase));
    }

    // Jump.
    if (s.state === 'Jump') {
      // Exact for constant gravity within a step, so the top is jumpHeight whatever the step.
      const g = s.vy > 0 ? p.gravity : p.fallGravity;
      s.y += s.vy * h - 0.5 * g * h * h;
      s.vy -= g * h;
      if (s.y <= 0) land(s);
    }

    // A hop aside (startle) slides it sideways while it is in the air.
    const stepX = Math.sin(s.heading) * s.speed * h + s.slideX * h;
    const stepZ = Math.cos(s.heading) * s.speed * h + s.slideZ * h;
    const walked =
      tryMove(s, s.x + stepX + push[0], s.z + stepZ + push[1]) ||
      // (pushed into a wall: along it)
      (traits.size > 0 && (push[0] !== 0 || push[1] !== 0) && ((p.wallSlide > 0 && slideMove(s, stepX + push[0], stepZ + push[1])) || tryMove(s, s.x + stepX + push[0], s.z + stepZ) || tryMove(s, s.x + stepX, s.z + stepZ + push[1]))) ||
      tryMove(s, s.x + stepX, s.z + stepZ);
    if (!walked) {
      if (!allowed(s.x + stepX, s.z + stepZ)) stats.clamps++;
      // Slide along whatever is in the way, one axis at a time; else stay put.
      if (!tryMove(s, s.x + stepX, s.z)) tryMove(s, s.x, s.z + stepZ);
    }
    const dist = Math.abs(s.speed) * h;
    s.phase = (s.phase + p.strideRate * dist) % PHASE_WRAP;
    // A dash ends at rest.
    if (dashing && !(s.dashT > 0)) s.speed = 0;
  }

  /** The way `far` metres ahead of s is clear for a dash (SheepSim.dashClear). */
  function clearDash(s: Sheep, far: number): boolean {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const x = s.x + fx * far;
    const z = s.z + fz * far;
    if (!clearHop(s, x, z)) return false;
    // Out of the soft margin a brakeAhead in front of every point on the way, not only where it
    // stops: the edge never brakes it (by a rock or a tree, the end can be clear and the middle not),
    // and the bounds of a run, each checked as a dash of its own, all go.
    const n = Math.max(2, Math.ceil(far / 0.1));
    for (let i = 1; i <= n; i++) {
      const d = (far * i) / n + p.brakeAhead;
      if (softSdf(s.x + fx * d, s.z + fz * d) > -p.edgeSoft) return false;
    }
    // ... and a sheep in front leaves it at least dashReach of the way.
    return dashReach(s, far) >= p.dashReach * far;
  }

  /**
   * How far a dash of `far` metres the way s faces really gets: on the way its speed is cut by
   * whatever is blocked ahead of where it is (dashSpeed), so for each bit of the plain dash it
   * covers that bit times 1 - blockedAhead there (the edge, or a sheep in front).
   */
  function dashReach(s: Sheep, far: number): number {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const n = Math.max(4, Math.ceil(far / 0.05));
    const at = { ...s };
    let got = 0;
    for (let i = 0; i < n; i++) {
      at.x = s.x + fx * got;
      at.z = s.z + fz * got;
      got += (far / n) * (1 - blockedAhead(at, s.heading, s));
    }
    return got;
  }

  /**
   * A hop from where s stands to (x, z): every point on the way is on the map, the body passes
   * through no other sheep (it never overlaps one more than where it starts: it may start pressed
   * against one) and lands clear of them.
   */
  function clearHop(s: Sheep, x: number, z: number): boolean {
    const len = Math.hypot(x - s.x, z - s.z);
    const n = Math.max(2, Math.ceil(len / 0.1));
    const near = ground().filter((o) => o.id !== s.id);
    const start = near.map((o) => Math.min(0, gapOf(s, o)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const at = { ...s, x: s.x + (x - s.x) * t, z: s.z + (z - s.z) * t };
      if (!allowed(at.x, at.z)) return false;
      for (let k = 0; k < near.length; k++) {
        const gap = gapOf(at, near[k]);
        if (gap < start[k] - 1e-6 || (i === n && gap < 0)) return false;
      }
    }
    return true;
  }

  /** By (dx, dz), less what of it goes into the edge or a thing there (along it); false: not even that. */
  function slideMove(s: Sheep, dx: number, dz: number): boolean {
    const [ex, ez] = gradient(terrain.fieldSdf, s.x + dx, s.z + dz);
    const into = dx * ex + dz * ez;
    if (!(into > 0)) return false;
    return tryMove(s, s.x + dx - ex * into, s.z + dz - ez * into);
  }

  function tryMove(s: Sheep, x: number, z: number): boolean {
    if (!allowed(x, z) && !(p.ways > 0 && !allowed(s.x, s.z) && terrain.fieldSdf(x, z) < terrain.fieldSdf(s.x, s.z))) return false;
    s.x = x;
    s.z = z;
    return true;
  }

  function fixedStep(h: number): void {
    time = (stats.steps + 1) * SIM_STEP;
    live = flock.filter((s) => !s.held);
    others = solids.size > 0 ? ground() : live;
    placedAt = new Map();
    outlined = live.some((s) => traitsOf(s)?.outline !== undefined);
    if (outlined) for (const s of others) placed(s, true);
    for (const s of live) think(s, h);
    if (pins.size > 0) for (const s of live) keepPinned(s);
    if (bare) for (const s of live) keepOffGrass(s);
    // Everything that looks at the other sheep reads positions from before this step.
    const wants = live.map((s) => desiredHeading(s));
    const pushes: [number, number][] = live.map(() => [0, 0]);
    // Bodies closer than bodyGap are pushed apart (sideways steps, not turns), standing ones too.
    if (outlined) pushOff(pushes, h);
    else if (p.pushRate > 0) {
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i];
          const b = live[j];
          let ox = a.x - b.x;
          let oz = a.z - b.z;
          let d = Math.hypot(ox, oz);
          // Centre distance at which the two bodies are bodyGap apart.
          const reach = bodyRadius(p, a.scale, a.heading, -ox, -oz) + bodyRadius(p, b.scale, b.heading, ox, oz) + p.bodyGap;
          if (d >= reach) continue;
          if (d < 1e-6) {
            // Exactly on top of each other: split along a fixed direction picked by id.
            ox = Math.sin(a.id * 2.399963);
            oz = Math.cos(a.id * 2.399963);
            d = 1e-6;
          }
          const m = (p.pushRate * (reach - d) * h) / d;
          pushes[i][0] += ox * m;
          pushes[i][1] += oz * m;
          pushes[j][0] -= ox * m;
          pushes[j][1] -= oz * m;
        }
      }
    }
    if (p.ways > 0) escape(pushes, h);
    if (outlined && terrain.thingSdf) offThings(pushes, h);
    // (sheep set apart are pushed aside no faster than they could step aside)
    if (traits.size > 0) {
      const most = p.pushMost * h;
      for (const push of pushes) {
        const l = Math.hypot(push[0], push[1]);
        if (l <= most) continue;
        push[0] *= most / l;
        push[1] *= most / l;
      }
    }
    for (let i = 0; i < live.length; i++) move(live[i], wants[i], pushes[i], h);
    if (pins.size > 0) for (const s of live) putPinned(s);
    if (outlined && p.settle > 0) settle(h);
    // Grazing sheep eat; the wool grows from what they eat.
    for (const s of live) {
      s.sinceBite = Math.min(s.sinceBite + h, 1e3);
      if (s.state === 'Graze') grazeTick(s, h);
      else s.food = 0;
    }
    stats.steps++;
  }

  /** Sheep set apart, pushed off each other: by what they fill as they are drawn, head and all, and no faster than they could step aside. */
  function pushOff(pushes: [number, number][], h: number): void {
    const rate = p.nudgeRate * h;
    const seen = new Set<number>();
    const deepNow = new Set<number>();
    const at = new Set<number>();
    /** Is `a` walking into `b` (a has to go (x, z) to get off it)? */
    const into = (a: Sheep, b: Sheep, x: number, z: number): void => {
      if (a.state !== 'Walk' || -(x * Math.sin(a.heading) + z * Math.cos(a.heading)) < BEFORE) return;
      if (!seen.has(a.id)) blocked.set(a.id, (blocked.get(a.id) ?? 0) + h);
      seen.add(a.id);
      if (b.state === 'Walk' || b.held || b.asleep || !onWay(a) || at.has(b.id)) return;
      at.add(b.id);
      const across = (b.x - a.x) * Math.cos(a.heading) - (b.z - a.z) * Math.sin(a.heading);
      nudged.set(b.id, { t: (nudged.get(b.id)?.t ?? 0) + h, heading: a.heading, side: across >= 0 ? 1 : -1 });
    };
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      const pa = placed(a);
      if (!pa) continue;
      for (let j = i + 1; j < others.length; j++) {
        const b = others[j];
        const pb = placed(b);
        if (!pb) continue;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        // (the one on a thing stays where it is, and is kept solidRoom more off: it moves there as it eats)
        const fixed = j >= live.length;
        const gap = p.nudgeGap + (fixed ? p.solidRoom : 0);
        const far = pa.reach + pb.reach + Math.max(gap, TOUCH);
        if (dx * dx + dz * dz > far * far) continue;
        const c = outlineContact(pa, pb);
        if (c.gap >= Math.max(gap, TOUCH)) continue;
        const short = gap - c.gap - (squeeze.size > 0 && (squeezes(a) || squeezes(b)) ? SQUEEZE : 0);
        if (-c.gap > DEEP) {
          if (!deepNow.has(a.id)) deep.set(a.id, (deep.get(a.id) ?? 0) + h);
          deepNow.add(a.id);
          if (!fixed && !deepNow.has(b.id)) deep.set(b.id, (deep.get(b.id) ?? 0) + h);
          deepNow.add(b.id);
        }
        into(a, b, c.x, c.z);
        if (!fixed) into(b, a, -c.x, -c.z);
        // (where something is being done to another, one that stands walks off)
        else if (a.state !== 'Walk' && !a.asleep && short > p.nudgeGap && !at.has(a.id)) {
          at.add(a.id);
          nudged.set(a.id, { t: (nudged.get(a.id)?.t ?? 0) + h, heading: Math.atan2(c.x, c.z), side: 0 });
        }
        // One on its way goes on, one that is not makes room for it; two who walk at each other slip by.
        const goes = onWay(a) !== undefined;
        const share = fixed ? 2 : goes === (onWay(b) !== undefined) || b.asleep || a.asleep ? 1 : goes ? 2 - YIELD : YIELD;
        const m = rate * Math.max(short, 0);
        const slip = (s: Sheep, o: Sheep, nx: number, nz: number, push: [number, number]): void => {
          if (s.state !== 'Walk') return;
          const fx = Math.sin(s.heading);
          const fz = Math.cos(s.heading);
          const front = -(nx * fx + nz * fz);
          if (front < BEFORE) return;
          // (its left is (fz, -fx): away from where the other is, to its right when that is straight ahead)
          const left = (o.x - s.x) * fz - (o.z - s.z) * fx;
          const side = left < -SLIP_STRAIGHT ? 1 : -1;
          const by = SLIP * front * h;
          push[0] += fz * side * by;
          push[1] -= fx * side * by;
        };
        slip(a, b, c.x, c.z, pushes[i]);
        pushes[i][0] += c.x * m * share;
        pushes[i][1] += c.z * m * share;
        if (fixed) continue;
        slip(b, a, -c.x, -c.z, pushes[j]);
        pushes[j][0] -= c.x * m * (2 - share);
        pushes[j][1] -= c.z * m * (2 - share);
      }
    }
    for (const id of [...deep.keys()]) if (!deepNow.has(id)) deep.delete(id);
    for (const id of [...blocked.keys()]) if (!seen.has(id)) blocked.delete(id);
    for (const id of [...nudged.keys()]) if (!at.has(id)) nudged.delete(id);
  }

  /**
   * After they have moved: params.settle rounds of taking those with an outline out of each other
   * where they are more than settleSlop m in. Each round works out every pair first and moves them
   * all after (the order they are in does not matter): each by its share of what is too much (as
   * pushOff shares it: one on its way goes on, a pinned one or one on a thing stays), times
   * SETTLE_SHARE, the mean of its pairs; never into the edge or a thing (along it, else not at all),
   * and all rounds together no further than settleMost m/s. Only where they are: not their speed or
   * the way they face.
   */
  function settle(h: number): void {
    const most = p.settleMost * h;
    const moved = live.map(() => [0, 0]);
    const fixed = (s: Sheep, j: number): boolean => j >= live.length || pins.has(s.id);
    for (let round = 0; round < p.settle; round++) {
      const shapes = others.map((s) => shapeAt(s, s.x, s.z, s.heading));
      const by = others.map(() => [0, 0, 0]);
      let any = false;
      for (let i = 0; i < live.length; i++) {
        const pa = shapes[i];
        if (!pa) continue;
        for (let j = i + 1; j < others.length; j++) {
          const pb = shapes[j];
          if (!pb) continue;
          const a = live[i];
          const b = others[j];
          const dx = a.x - b.x;
          const dz = a.z - b.z;
          const far = pa.reach + pb.reach;
          if (dx * dx + dz * dz > far * far) continue;
          const c = outlineContact(pa, pb);
          const over = -c.gap - p.settleSlop;
          if (!(over > 0)) continue;
          const fa = fixed(a, i);
          const fb = fixed(b, j);
          if (fa && fb) continue;
          const goes = onWay(a) !== undefined;
          let share = goes === (onWay(b) !== undefined) || b.asleep || a.asleep ? 1 : goes ? 2 - YIELD : YIELD;
          if (fb) share = 2;
          if (fa) share = 0;
          const m = 0.5 * over * SETTLE_SHARE;
          by[i][0] += c.x * m * share;
          by[i][1] += c.z * m * share;
          by[i][2]++;
          by[j][0] -= c.x * m * (2 - share);
          by[j][1] -= c.z * m * (2 - share);
          by[j][2]++;
          any = true;
        }
      }
      if (!any) break;
      for (let i = 0; i < live.length; i++) {
        const [bx, bz, n] = by[i];
        if (n === 0) continue;
        const s = live[i];
        if (fixed(s, i)) continue;
        let dx = bx / n;
        let dz = bz / n;
        // (all rounds together no further than settleMost m/s)
        const tx = moved[i][0] + dx;
        const tz = moved[i][1] + dz;
        const l = Math.hypot(tx, tz);
        if (l > most) {
          dx = (tx * most) / l - moved[i][0];
          dz = (tz * most) / l - moved[i][1];
        }
        const x0 = s.x;
        const z0 = s.z;
        if (!tryMove(s, s.x + dx, s.z + dz)) slideMove(s, dx, dz);
        moved[i][0] += s.x - x0;
        moved[i][1] += s.z - z0;
      }
    }
  }

  /** Where it may not stand any more (something came up there): off it by the nearest way, at ESCAPE m/s. */
  function escape(pushes: [number, number][], h: number): void {
    live.forEach((s, i) => {
      if (allowed(s.x, s.z)) return;
      const [ex, ez] = gradient(terrain.fieldSdf, s.x, s.z);
      pushes[i][0] -= ex * ESCAPE * h;
      pushes[i][1] -= ez * ESCAPE * h;
    });
  }

  /** Its nose in something that stands on the map: back off it, gently. */
  function offThings(pushes: [number, number][], h: number): void {
    const sdf = terrain.thingSdf!;
    live.forEach((s, i) => {
      const at = placed(s);
      if (!at) return;
      const into = sdf(at.headX, at.headZ) + THING_ROOM * at.headR;
      if (into <= 0) return;
      const [ex, ez] = gradient(sdf, at.headX, at.headZ);
      const by = Math.min(THING_RATE * into, THING_MOST) * h;
      pushes[i][0] -= ex * by;
      pushes[i][1] -= ez * by;
    });
  }

  /** How deep it is in the others, all told, facing `heading`. */
  function depthAt(s: Sheep, heading: number): number {
    const at = shapeAt(s, s.x, s.z, heading);
    if (!at) return 0;
    let sum = 0;
    for (const b of others) {
      if (b === s) continue;
      const dx = b.x - s.x;
      const dz = b.z - s.z;
      if (dx * dx + dz * dz > 25) continue;
      const pb = placed(b);
      if (pb) sum += Math.max(0, -outlineGap(at, pb, 0));
    }
    return sum;
  }

  // ----- pinned sheep (pin(); none unless something pins one)

  /** After think(): a pinned sheep grazes while it is hungry and else stands; it never walks, hops or dashes. */
  function keepPinned(s: Sheep): void {
    if (!pins.has(s.id)) return;
    s.command = null;
    s.commandStarted = false;
    s.resume = null;
    s.dashT = 0;
    s.slideX = 0;
    s.slideZ = 0;
    s.stepT = 0;
    s.seekGrass = false;
    s.goalOn = false;
    s.asleep = false;
    if (s.state === 'Walk' || s.state === 'Jump') {
      s.y = 0;
      s.vy = 0;
      begin(s, s.sated ? 'Idle' : 'Graze');
    } else if (s.state === 'Idle' && !s.sated) begin(s, 'Graze');
  }

  /** After think(), with nothing to eat (setBare): an unpinned sheep does not graze or go looking for grass. */
  function keepOffGrass(s: Sheep): void {
    if (pins.has(s.id)) return;
    s.seekGrass = false;
    if (s.command === 'Graze') {
      s.command = null;
      s.commandStarted = false;
    }
    if (s.state === 'Graze') begin(s, 'Idle');
  }

  /** After move(): a pinned sheep is back on its spot, facing its way, standing still. */
  function putPinned(s: Sheep): void {
    const pin = pins.get(s.id);
    if (!pin) return;
    s.x = pin.x;
    s.z = pin.z;
    s.heading = pin.heading;
    s.home = { x: pin.x, z: pin.z };
    s.speed = 0;
    s.turn = 0;
    s.y = 0;
    s.vy = 0;
  }

  // ----- placing sheep

  /** Random spots for new sheep, from the sim's own stream (seeded once; spawn() goes on with it). */
  const world = { rng: hashSeed(seed, -1) };
  let gap = p.spawnGap;

  /** One new sheep at a random good spot (the gap shrinks a little after every 1000 misses). */
  function place(): Sheep | null {
    // Find the field's extent from the outline: walk out from the middle.
    const reach = (dx: number, dz: number): number => {
      let r = 0;
      while (r < 500 && terrain.fieldSdf(dx * r, dz * r) < 0) r += 0.5;
      return r;
    };
    const halfW = Math.max(reach(1, 0), reach(-1, 0));
    const halfD = Math.max(reach(0, 1), reach(0, -1));
    for (let attempt = 0; attempt < 4000; attempt++) {
      if (attempt > 0 && attempt % 1000 === 0) gap *= 0.85;
      const x = (rand(world) * 2 - 1) * halfW;
      const z = (rand(world) * 2 - 1) * halfD;
      if (!goodSpot(x, z, gap)) continue;
      const s = makeSheep(nextId++, x, z);
      insert(s);
      return s;
    }
    return null;
  }

  /**
   * The flock at the start: the first startFull sheep have full wool (one can be shaken at once),
   * the others startFleeceMin .. startFleeceMax of it (they graze from the start). From the
   * seed, on its own stream, so nothing else about the start changes.
   */
  function scatter(): void {
    const wool = { rng: hashSeed(seed, -2) };
    for (let n = 0; n < p.count; n++) {
      const s = place();
      if (!s) break;
      if (n < Math.round(p.startFull)) continue;
      s.fleece = capOf(s) * clamp(randRange(wool, p.startFleeceMin, p.startFleeceMax), 0, 1);
      updateSated(s);
    }
  }

  /** The nearest spot to (x, z) a sheep may stand on (there itself if it may). */
  function landing(x: number, z: number): { x: number; z: number } {
    const spot = nearestAllowed(x, z, true);
    return spot ? { x: spot[0], z: spot[1] } : { x, z };
  }

  /** ... and for this sheep, facing `heading`: clear of the others (or as clear as it gets) near by. */
  function landingClear(x: number, z: number, s: Sheep, heading: number, air = p.nudgeGap): { x: number; z: number } {
    const first = landing(x, z);
    if (!traitsOf(s)?.outline) return first;
    const rest = ground().filter((b) => b.id !== s.id).map((b) => placed(b)).filter((b) => b !== null);
    const roomAt = (px: number, pz: number): number => {
      const at = shapeAt(s, px, pz, heading)!;
      let room = air;
      for (const b of rest) room = Math.min(room, outlineGap(at, b, 1));
      return room;
    };
    let best = first;
    let most = roomAt(first.x, first.z);
    for (let r = 0.3; r <= CLEAR_FAR && most < air; r += 0.3) {
      const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.4));
      for (let k = 0; k < n && most < air; k++) {
        const a = (k / n) * 2 * Math.PI;
        const px = first.x + Math.sin(a) * r;
        const pz = first.z + Math.cos(a) * r;
        if (!allowed(px, pz) || (p.ways > 0 && !waysNow().open(px, pz))) continue;
        const room = roomAt(px, pz);
        // (further off only for a good deal more room)
        if (room > most + 0.1 || room >= air) {
          most = room;
          best = { x: px, z: pz };
        }
      }
    }
    return best;
  }

  /** Nearest allowed point to (x, z), searching outwards; null if none in 30 m. (`open`: one it can get about from, with params.ways.) */
  /** The nearest spot round (x, z) that is `good`, rings a quarter metre apart out to 12 m; null: none. */
  function spotAround(x: number, z: number, good: (x: number, z: number) => boolean): [number, number] | null {
    for (let r = 0.25; r <= 12; r += 0.25) {
      const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.25));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI;
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        if (good(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  function nearestAllowed(x: number, z: number, open = false): [number, number] | null {
    const good = (px: number, pz: number): boolean => allowed(px, pz) && (!open || !(p.ways > 0) || waysNow().open(px, pz));
    if (good(x, z)) return [x, z];
    for (let r = 0.25; r <= 30; r += 0.25) {
      const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.25));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI;
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        if (good(px, pz)) return [px, pz];
      }
    }
    return null;
  }

  // ----- API

  const sim: SheepSim = {
    get sheep() {
      return flock;
    },
    get time() {
      return time;
    },
    get revision() {
      return revision;
    },
    get stats() {
      return stats;
    },

    step(dt: number): void {
      if (!(dt > 0)) return;
      const t = Math.round(dt * TICKS_PER_SECOND);
      acc += t;
      while (acc >= TICKS_PER_STEP) {
        acc -= TICKS_PER_STEP;
        fixedStep(SIM_STEP);
      }
    },

    command(id: number, state: SheepState): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s) return false;
      // Told to jump while it is jumping: it already is (a second jump on the landing frame snapped its head).
      if (state === 'Jump' && s.state === 'Jump' && !s.held) return true;
      if (!s.command && s.state !== 'Jump') {
        s.resume = { state: s.state, stateT: s.stateT, stateDur: s.stateDur };
      } else if (!s.command) {
        s.resume = null;
      }
      s.command = state;
      s.commandStarted = false;
      if (s.state !== 'Jump') startCommand(s);
      return true;
    },

    add(spec: Sheep): Readonly<Sheep> {
      if (flock.some((o) => o.id === spec.id)) throw new Error(`sheep ${spec.id} already exists`);
      const s = cloneSheep(spec);
      insert(s);
      nextId = Math.max(nextId, s.id + 1);
      return s;
    },

    remove(id: number): Sheep | null {
      const i = flock.findIndex((o) => o.id === id);
      if (i < 0) return null;
      const [s] = flock.splice(i, 1);
      pins.delete(id);
      traits.delete(id);
      drawns.delete(id);
      solids.delete(id);
      trips.delete(id);
      bends.delete(id);
      holdups.delete(id);
      passing.delete(id);
      forgetTouch(id);
      revision++;
      return cloneSheep(s);
    },

    duplicate(id: number): Readonly<Sheep> | null {
      const src = flock.find((o) => o.id === id);
      if (!src) return null;
      const newId = nextId;
      const pick = { rng: hashSeed(seed ^ 0x5bd1e995, newId) };
      const start = rand(pick) * 2 * Math.PI;
      for (let r = p.spawnGap; r <= p.spawnGap * 4; r += 0.5) {
        const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.75));
        for (let k = 0; k < n; k++) {
          const a = start + (k / n) * 2 * Math.PI;
          const x = src.x + Math.sin(a) * r;
          const z = src.z + Math.cos(a) * r;
          if (!goodSpot(x, z, 0, src)) continue;
          nextId++;
          const s = makeSheep(newId, x, z);
          s.scale = src.scale;
          s.baseScale = src.baseScale;
          s.mass = src.mass;
          s.fleece = src.fleece;
          s.woolGrade = src.woolGrade;
          updateSated(s);
          s.bodySeed = src.bodySeed;
          s.heading = src.heading;
          insert(s);
          return s;
        }
      }
      return null;
    },

    hold(id: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s) return false;
      pins.delete(id);
      trips.delete(id);
      s.held = true;
      s.speed = 0;
      s.turn = 0;
      s.y = 0;
      s.vy = 0;
      s.command = null;
      s.commandStarted = false;
      s.resume = null;
      s.stepT = 0;
      s.slideX = 0;
      s.slideZ = 0;
      s.dashT = 0;
      s.asleep = false;
      if (s.state === 'Jump') s.state = 'Idle';
      return true;
    },

    carry(id: number, x: number, z: number): void {
      const s = flock.find((o) => o.id === id);
      if (!s || !s.held || !Number.isFinite(x) || !Number.isFinite(z)) return;
      s.x = x;
      s.z = z;
    },

    landingSpot(x: number, z: number, id?: number, heading?: number, more = 0): [number, number] {
      const s = id === undefined ? undefined : flock.find((o) => o.id === id);
      const l = s ? landingClear(x, z, s, heading ?? s.heading, p.nudgeGap + more) : landing(x, z);
      return [l.x, l.z];
    },

    roomFor(id: number, x: number, z: number, heading: number): number {
      const s = flock.find((o) => o.id === id);
      const at = s && shapeAt(s, x, z, heading);
      if (!s || !at) return Infinity;
      let room = Infinity;
      for (const b of ground()) {
        const pb = b.id === id ? null : placed(b);
        if (pb) room = Math.min(room, outlineGap(at, pb, 1));
      }
      return room;
    },

    solid(id: number, at: { x: number; z: number; heading: number } | null): void {
      if (at) solids.set(id, { x: at.x, z: at.z, heading: at.heading });
      else solids.delete(id);
    },

    release(id: number, x: number, z: number): [number, number] | null {
      const s = flock.find((o) => o.id === id);
      if (!s) return null;
      const l = landing(Number.isFinite(x) ? x : s.x, Number.isFinite(z) ? z : s.z);
      s.held = false;
      solids.delete(id);
      s.x = l.x;
      s.z = l.z;
      // It likes it where it was put: no walking back to where it was picked up.
      s.home = { x: l.x, z: l.z };
      s.speed = 0;
      s.turn = 0;
      s.y = 0;
      s.vy = 0;
      begin(s, 'Idle');
      // Mode stay: put down on better grass, it grazes after a moment instead of standing about.
      if (staysHere(s)) {
        s.stateDur = Math.max(0, p.reward.stayPause);
        s.seekGrass = true;
      }
      return [l.x, l.z];
    },

    merge(keep: number, gone: number): MergeResult | null {
      if (keep === gone) return null;
      const a = flock.find((o) => o.id === keep);
      const b = flock.find((o) => o.id === gone);
      if (!a || !b) return null;
      const scale = mergedScale(p, a, b);
      // It faces the way the bigger of the two faced: that is the one the eye follows into it.
      if (b.scale > a.scale) {
        a.heading = b.heading;
        a.turn = 0;
      }
      a.mass += b.mass;
      a.asleep = false;
      if (a.fleece + b.fleece > 0) a.woolGrade = (a.fleece * a.woolGrade + b.fleece * b.woolGrade) / (a.fleece + b.fleece);
      a.fleece = Math.min(capOf(a), a.fleece + b.fleece);
      updateSated(a);
      a.scale = scale;
      // Its own size from now on is whatever gives this scale at this mass, so tune changes keep it.
      a.baseScale = scale / sizeFor(p, a.mass);
      flock.splice(flock.indexOf(b), 1);
      pins.delete(b.id);
      revision++;
      return { id: a.id, mass: a.mass, fleece: a.fleece, gone: b.id };
    },

    shear(id: number): number {
      const s = flock.find((o) => o.id === id);
      if (!s) return 0;
      // A whole layer (mass puffs) at a time; mode rich: a bigger fleece comes off as many times faster.
      const layers = Math.min(layersOf(s), layersPerShake(p, s));
      if (layers < 1) return 0;
      const take = layers * Math.max(s.mass, 1);
      s.fleece = Math.max(0, s.fleece - take);
      updateSated(s);
      return take;
    },

    startle(id: number, dx: number, dz: number, far?: number): boolean {
      const s = flock.find((o) => o.id === id);
      const d = Math.hypot(dx, dz);
      if (!s || s.held || s.state === 'Jump' || !(p.startleHeight > 0)) return false;
      // (a pinned sheep stays where it is)
      if (pins.size > 0 && pins.has(id)) return false;
      // (a sleeping sheep sleeps on)
      if (s.asleep) return false;
      const long = far !== undefined && Number.isFinite(far) && far > 0 && d > 1e-9;
      if (long && !clearHop(s, s.x + (dx / d) * far, s.z + (dz / d) * far)) return false;
      sim.command(id, 'Jump');
      if ((s.state as SheepState) !== 'Jump') return false;
      const reach = long ? far : p.startleStep * s.scale;
      const height = long ? Math.max(p.startleHeight, p.startleArc * far) : p.startleHeight;
      s.vy = Math.sqrt(2 * p.gravity * height);
      // Time in the air: up at gravity, down at fallGravity.
      const air = s.vy / Math.max(p.gravity, 1e-3) + Math.sqrt((2 * height) / Math.max(p.fallGravity, 1e-3));
      const v = d > 1e-9 ? reach / Math.max(air, 1e-3) / d : 0;
      s.slideX = dx * v;
      s.slideZ = dz * v;
      return true;
    },

    dash(id: number, far: number, time: number, power = 1, stay = 0, check = true): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || s.held || s.asleep || s.state !== 'Idle' || !(far > 0) || !(time > 0)) return false;
      if (pins.size > 0 && pins.has(id)) return false;
      if (check && !clearDash(s, far)) return false;
      s.dashT = time;
      s.dashTime = time;
      s.dashFar = far;
      s.dashPow = Math.max(1, Number.isFinite(power) ? power : 1);
      // It stands where the dash leaves it for a while: its standing does not end in the middle.
      s.stateDur = Math.max(s.stateDur, s.stateT + Math.max(time, stay));
      return true;
    },

    dashClear(id: number, far: number): boolean {
      const s = flock.find((o) => o.id === id);
      return !!s && !s.held && far > 0 && clearDash(s, far);
    },

    stand(id: number, time: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || s.held || s.asleep || s.command || s.state === 'Jump' || s.stepT > 0 || s.dashT > 0 || pins.has(id) || tripOn(s) || s.goalOn) return false;
      if (s.state !== 'Idle') begin(s, 'Idle');
      s.stateDur = Math.max(s.stateDur, s.stateT + time);
      return true;
    },

    sleep(id: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || s.held || s.state !== 'Idle' || s.dashT > 0) return false;
      if (pins.size > 0 && pins.has(id)) return false;
      s.asleep = true;
      s.speed = 0;
      s.turn = 0;
      return true;
    },

    setFleece(id: number, fleece: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s) return false;
      s.fleece = clamp(Number.isFinite(fleece) ? fleece : 0, 0, capOf(s));
      updateSated(s);
      return true;
    },

    spawn(): Readonly<Sheep> | null {
      return place();
    },

    trip(id: number, to: { x: number; z: number; r: number; pace?: number } | null): boolean {
      trips.delete(id);
      if (!to) return true;
      const s = flock.find((o) => o.id === id);
      if (!s || s.held || s.asleep || pins.has(id) || !Number.isFinite(to.x + to.z)) return false;
      trips.set(id, { x: to.x, z: to.z, r: to.r, pace: to.pace ?? traitsOf(s)?.trip ?? 1, there: false, t: 0 });
      return true;
    },

    wayOf(id: number): { x: number; z: number } | null {
      const s = flock.find((o) => o.id === id);
      const b = s ? bendOf(s) : null;
      return b && !b.straight ? { x: b.x, z: b.z } : null;
    },

    tripOf(id: number): Readonly<SheepTrip> | null {
      return trips.get(id) ?? null;
    },

    setTraits(id: number, t: SheepTraits | null): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s) return false;
      if (t) traits.set(id, t);
      else traits.delete(id);
      s.fleece = Math.min(s.fleece, capOf(s));
      updateSated(s);
      return true;
    },

    drawn(id: number, d: Readonly<Drawn> | null): void {
      if (!d) drawns.delete(id);
      else if (flock.some((o) => o.id === id)) {
        const had = drawns.get(id);
        if (had) Object.assign(had, d);
        else drawns.set(id, { ...d });
      }
    },

    setSize(id: number, size: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || !(size > 0)) return false;
      s.baseScale = size;
      s.scale = size * sizeFor(p, s.mass);
      return true;
    },

    setHome(id: number, x: number, z: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || !Number.isFinite(x + z)) return false;
      s.home = { x, z };
      return true;
    },

    birth(x: number, z: number): Readonly<Sheep> {
      const s = makeSheep(nextId++, x, z);
      s.held = true;
      insert(s);
      return s;
    },

    face(id: number, heading: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || !Number.isFinite(heading)) return false;
      s.heading = wrapAngle(heading);
      s.turn = 0;
      return true;
    },

    pin(id: number, x: number, z: number, heading: number, food: number): boolean {
      const s = flock.find((o) => o.id === id);
      if (!s || s.held || !Number.isFinite(x + z + heading)) return false;
      pins.set(id, { x, z, heading: wrapAngle(heading), food: Number.isFinite(food) ? food : 1 });
      keepPinned(s);
      putPinned(s);
      return true;
    },

    unpin(id: number): boolean {
      return pins.delete(id);
    },

    pinned(id: number): boolean {
      return pins.has(id);
    },

    setBare(on: boolean): void {
      bare = on;
    },

    setGrass(g: GrassFood): void {
      grass = g;
    },

    snapshot(): SheepSnapshot {
      return { acc, time, nextId, seed, sheep: flock.map(cloneSheep), stats: { ...stats } };
    },

    restore(snap: SheepSnapshot): void {
      bends.clear();
      holdups.clear();
      passing.clear();
      forgetTouch();
      flock = snap.sheep.map(cloneSheep).sort((a, b) => a.id - b.id);
      acc = snap.acc;
      time = snap.time;
      nextId = snap.nextId;
      stats = { ...snap.stats };
      revision++;
    },

    get(id: number): Readonly<Sheep> | undefined {
      return flock.find((o) => o.id === id);
    },

    setTerrain(t: Terrain): void {
      terrain = t;
      ways = null;
      bends.clear();
      holdups.clear();
      passing.clear();
      forgetTouch();
      // (On the first level things come up among the sheep: one left too near steps back off it by itself, see `escape`.)
      const soft = p.ways > 0 && time > 0;
      for (const s of flock) {
        const spot = soft ? null : nearestAllowed(s.x, s.z);
        if (spot) {
          s.x = spot[0];
          s.z = spot[1];
          // Before the start, one moved to where another sheep stands (two that stood on the same
          // thing go to the same side of it; one put inside a fence on a spot of its own): the
          // nearest spot as far from the others as the scatter keeps them (spawnGap), if there is
          // one. Those that stand as the scatter put them are never closer than that.
          const near = (x: number, z: number): boolean => flock.some((o) => o !== s && !o.held && Math.hypot(o.x - x, o.z - z) < p.spawnGap);
          if (time === 0 && !s.held && near(s.x, s.z)) {
            const free = spotAround(s.x, s.z, (x, z) => allowed(x, z) && !near(x, z));
            if (free) {
              s.x = free[0];
              s.z = free[1];
            }
          }
        }
        if (!allowed(s.home.x, s.home.z)) s.home = { x: s.x, z: s.z };
      }
    },

    setParams(np: SheepParams): void {
      p = np;
      ways = null;
      bends.clear();
      holdups.clear();
      passing.clear();
      forgetTouch();
      for (const s of flock) {
        s.scale = s.baseScale * sizeFor(p, s.mass);
        s.fleece = Math.min(s.fleece, capOf(s));
        updateSated(s);
      }
    },
  };

  scatter();
  return sim;
}

import type { Tune } from '../config/tune';

// The numbers the sheep simulation reads, as one plain object (no tune in src/sheep/sim.ts, so
// tests and tools can build a sim without the tune store). Where each start value comes from is
// written next to it in src/config/tune.ts, group `sheep`.

export interface SheepParams {
  /** How many sheep are scattered at the start. Read once, by createSheepSim. */
  count: number;
  /** Size of the scale range a sheep gets at random (1 = the model's own size). */
  scaleMin: number;
  scaleMax: number;
  /** Smallest distance between two sheep when they are scattered or duplicated, metres. */
  spawnGap: number;

  /** Ground speed while walking, m/s. */
  walkSpeed: number;
  /** Speed eases towards its target by 1 - exp(-dt * speedEase) each step. */
  speedEase: number;
  /** Turning: largest angular acceleration (rad/s^2) and largest angular speed (rad/s). */
  turnAccel: number;
  turnRate: number;
  /**
   * A walking sheep turns no tighter than turnRadius body lengths: its turn speed is at most
   * speed / (turnRadius * bodyLength * scale). Standing or nearly so it may turn on the spot, at
   * up to pivotRate rad/s.
   */
  turnRadius: number;
  pivotRate: number;
  /** Walking slows down to turn: full speed while the wanted heading is within slowFrom (radians), stopped when it is straight behind. */
  slowFrom: number;
  /** ... and slows to a stop as the ground brakeAhead metres in front nears the map's hard limit. */
  brakeAhead: number;
  /** Below this the pulls on a walking sheep cancel out: it keeps its heading instead of following a direction that is mostly noise. */
  steerDeadband: number;
  /**
   * A wanted heading into ground that brakes it at least wallStop (0 .. 1, see brakeAhead) bends
   * by steps of wallBend radians, up to straight back, to the nearest one that does not; 0 = off.
   */
  wallStop: number;
  wallBend: number;
  /** A startled sheep (the grass cut from under it) hops this high (m) and this far aside (m, times its size); height 0 = no hop. */
  startleHeight: number;
  startleStep: number;
  /** A longer hop (out of a wide hole, startle with a distance) is at least this many metres high per metre it goes. */
  startleArc: number;
  /** After standing (Idle, Jump) this many seconds running, a sheep walks or grazes next; 0 = no limit. */
  standMax: number;
  /** Leg phase advance per metre walked, radians. */
  strideRate: number;

  /** Wander heading: base + wanderTurn * (sin(freq1 t + w) + mix * sin(freq2 t + phase2 w)). */
  wanderTurn: number;
  wanderFreq1: number;
  wanderFreq2: number;
  wanderMix: number;
  wanderPhase2: number;
  wanderWeight: number;
  /** Each walk heads off within this many radians either side of where the sheep already faces. */
  wanderPick: number;

  /**
   * The body seen from above: an ellipse bodyLength x bodyWidth (times scale), long along the
   * heading. Read from sheepLook.length / width, the size the wool is drawn at.
   */
  bodyLength: number;
  bodyWidth: number;
  /** Separation of walking sheep: (1 - g^2/r^2)^2 times sepWeight, g = the gap between the two bodies, r = sepRadius. */
  sepRadius: number;
  sepWeight: number;
  /** Two sheep whose bodies are less than bodyGap apart are pushed apart by pushRate m/s per metre short, each. */
  bodyGap: number;
  pushRate: number;
  /** ... a sheep set apart (setTraits) no faster than this, m/s. */
  pushMost: number;
  /** ... and, those with an outline, until there is nudgeGap m of air between what they fill as drawn, by nudgeRate m/s per metre short, each. */
  nudgeGap: number;
  nudgeRate: number;
  /** ... and brake for one before them over this many metres of air. */
  nudgeBrake: number;
  /** One with an outline on its way somewhere minds the others (keeps off them, brakes for them) this share as much as one that strolls. */
  tripMind: number;
  /** ... but one that sits on a thing, or is about to come down on the ground there, at least this share. */
  solidMind: number;
  /** ... and one that is not on its way anywhere (stands, grazes, strolls) at least this share. */
  stillMind: number;
  /** One with an outline keeps this many metres more air from one on a thing than from any other (nudgeGap). */
  solidRoom: number;
  /** Strolling (not on its way anywhere) and not HELD_UP m further in this many seconds, it turns and strolls the other way (0: it walks on). Needs ways. */
  strollHeld: number;
  /** ... and on its way, it gives up after this many seconds (0: HELD_UP_TIME, 5 s). */
  tripHeld: number;
  /** Better grass it walks to (forage) is not in a strip narrower than twice this (m) where it may stand (0: anywhere it may stand). */
  forageWide: number;
  /**
   * Those with an outline, after they have moved: settle rounds of taking them out of each other
   * where they are more than settleSlop m in (all worked out, then all moved; walls last, along
   * them), no faster than settleMost m/s each. 0 rounds: none. wallSlide 1: pushed into a wall,
   * a sheep goes along it (0: the push is lost).
   */
  settle: number;
  settleSlop: number;
  settleMost: number;
  wallSlide: number;
  /** A grazing sheep only steps forward while this much room is left in front (the edge, another sheep). */
  grazeRoom: number;

  /** Home: beyond homeRadius a soft spring pulls back, full strength (homeWeight) at twice the radius. */
  homeRadius: number;
  homeWeight: number;

  /** Avoidance: probe this far ahead (metres) and steer away from the map edge. */
  lookAhead: number;
  avoidWeight: number;
  /** A dash (SheepSim.dash) is only begun if what would brake it on the way leaves it at least this share of its run. */
  dashReach: number;
  /** Start steering away when the map outline (fieldSdf) is nearer than edgeSoft; never closer than edgeHard. */
  edgeSoft: number;
  edgeHard: number;
  /** Things on the map (rocks, what is built on it) are minded from here on only (edgeSoft or more: as the edge). */
  thingSoft: number;
  /** On its way somewhere a sheep goes round what is in the way (src/sheep/ways.ts); 0: straight at it. */
  ways: number;

  /** How long each state lasts, seconds (drawn uniformly in [min, max]). */
  idleMin: number;
  idleMax: number;
  grazeMin: number;
  grazeMax: number;
  walkMin: number;
  walkMax: number;
  /** Weights for picking the next automatic state. */
  weightIdle: number;
  weightGraze: number;
  weightWalk: number;
  weightJump: number;

  /** Jump: vy = sqrt(2 * gravity * jumpHeight); falls with fallGravity. */
  jumpHeight: number;
  gravity: number;
  fallGravity: number;

  /** Head look target: up to lookMax radians either side, a new one about every lookEvery seconds. */
  lookMax: number;
  lookEvery: number;

  /**
   * Grazing: a bite every grazeBite seconds, asking the grass for grazeEat * mass^grazeEatPower a
   * second from a disc of grazeRadius metres (times scale) around the mouth, grazeMouth metres (times
   * scale) in front of the sheep's middle. A bite that brings back less than grazeLeave of what it
   * asked is poor; after grazeGiveUp seconds of poor bites the sheep walks on for grazeMoveMin ..
   * grazeMoveMax seconds and grazes again.
   */
  grazeBite: number;
  grazeEat: number;
  grazeEatPower: number;
  grazeRadius: number;
  grazeMouth: number;
  grazeLeave: number;
  grazeGiveUp: number;
  /** ... and then, with `forage` metres over 0, it heads for the nearest grass at least forageFull full within them it sees, foragePace times as fast as it walks. */
  forage: number;
  foragePace: number;
  forageFull: number;
  /** Which of those it picks: the fullest, by grade (forageGrade more for each grade over the first), less forageFar for a way of `forage` m and forageCrowd for each other sheep that is or goes there. */
  forageGrade: number;
  forageFar: number;
  forageCrowd: number;
  /** A stroll of one that is not full goes to better grass this often (0 .. 1), if it is worth forageOver more than here. */
  forageStroll: number;
  forageOver: number;
  /**
   * A bite comes down up to grazeScatter metres (times scale) from the mouth, each somewhere else
   * (0 = always right at it), so the bites of one stand run together into a patch of no shape.
   */
  grazeScatter: number;
  /**
   * Making do: a hungry sheep (less than makeDoBelow of its fleece) that sees no grass worth walking
   * to within makeDoSight metres nibbles the short grass where it is for makeDoMin .. makeDoMax
   * seconds (as long as it is at least makeDoFull full), and then goes and looks. makeDoMax 0 = never.
   */
  makeDoBelow: number;
  makeDoSight: number;
  makeDoFull: number;
  makeDoMin: number;
  makeDoMax: number;
  grazeMoveMin: number;
  grazeMoveMax: number;
  /**
   * Grazing on the move: grazeStepBitesMin .. grazeStepBitesMax bites standing, then one small step
   * of grazeStep metres (times scale) taking grazeStepTime seconds, with no bite in it. Each step
   * may bend the way by up to grazeTurn radians either side. Before it steps the sheep looks at the
   * grass one step past its mouth: less full than grazeLookFull there, it tries grazeLookTurn
   * radians to either side, and with grass nowhere in front it walks on.
   */
  grazeStep: number;
  grazeStepTime: number;
  grazeStepBitesMin: number;
  grazeStepBitesMax: number;
  grazeTurn: number;
  grazeLookFull: number;
  grazeLookTurn: number;
  /**
   * Full wool, no grazing (fullStop 1; 0 = grazes whatever its wool): at the cap it lifts its head
   * over fullLeave seconds and does something else, and grazes again once it is fullResume puffs
   * (times its mass) under the cap.
   */
  fullStop: number;
  fullLeave: number;
  fullResume: number;
  /** At the start: this many sheep have full wool; the others startFleeceMin .. startFleeceMax of the cap (from the seed). */
  startFull: number;
  startFleeceMin: number;
  startFleeceMax: number;

  /** Wool (tune group `fleece`): most puffs a sheep of mass 1 carries, and puffs grown per unit of food eaten. */
  fleecePerMass: number;
  fleecePerFood: number;
  /** Size factor = mass^sizePower, at most sizeMax. */
  sizePower: number;
  sizeMax: number;

  /** Better grass, more wool (tune group `reward`): which way, and its numbers. */
  reward: RewardParams;
}

/** How better grass shows in the wool (tune `reward`, where each number is explained). */
export type RewardMode = 'off' | 'stay' | 'seek' | 'rich' | 'both';
export const REWARD_MODES: readonly RewardMode[] = ['off', 'stay', 'seek', 'rich', 'both'];

export interface RewardParams {
  mode: RewardMode;
  stayAbove: number;
  stayPause: number;
  stayGraze: number;
  stayWalk: number;
  stayTurns: number;
  stayPivot: number;
  seekChance: number;
  seekMin: number;
  seekRadius: number;
  seekTries: number;
  seekFull: number;
  seekWeight: number;
  seekArrive: number;
  richPuffs: number;
}

/** The reward numbers the sim reads (all of tune `reward` but the looks). */
const REWARD_KEYS: readonly Exclude<keyof RewardParams, 'mode'>[] = [
  'stayAbove',
  'stayPause',
  'stayGraze',
  'stayWalk',
  'stayTurns',
  'stayPivot',
  'seekChance',
  'seekMin',
  'seekRadius',
  'seekTries',
  'seekFull',
  'seekWeight',
  'seekArrive',
  'richPuffs',
];

/** Off: the game as it was, none of the other numbers matter. */
export const REWARD_OFF: RewardParams = {
  mode: 'off',
  stayAbove: 1,
  stayPause: 0.5,
  stayGraze: 6,
  stayWalk: 0.2,
  stayTurns: 3,
  stayPivot: 1.2,
  seekChance: 0.7,
  seekMin: 1.5,
  seekRadius: 7,
  seekTries: 16,
  seekFull: 0.5,
  seekWeight: 2,
  seekArrive: 0.6,
  richPuffs: 2,
};

export function readRewardParams(tune: Tune): RewardParams {
  const out = { mode: tune.get('reward.mode') } as RewardParams;
  for (const k of REWARD_KEYS) out[k] = tune.get(`reward.${k}` as 'reward.stayAbove');
  return out;
}

/** Sheep that like to stay on better grass (modes stay and both). */
export const rewardStays = (r: RewardParams): boolean => r.mode === 'stay' || r.mode === 'both';
/** Sheep that walk to better grass (mode seek). */
export const rewardSeeks = (r: RewardParams): boolean => r.mode === 'seek';
/** Wool cap that grows with the grade it grew on (modes rich and both). */
export const rewardRich = (r: RewardParams): boolean => r.mode === 'rich' || r.mode === 'both';

/** Values that live in another tune group: the sim's body is the size the wool is drawn at; wool and size are in `fleece`. */
const ELSEWHERE: Partial<Record<NumberKey, string>> = {
  bodyLength: 'sheepLook.length',
  bodyWidth: 'sheepLook.width',
  fleecePerMass: 'fleece.perMass',
  fleecePerFood: 'fleece.perFood',
  sizePower: 'fleece.sizePower',
  sizeMax: 'fleece.sizeMax',
};

type NumberKey = Exclude<keyof SheepParams, 'reward'>;

export function readSheepParams(tune: Tune): SheepParams {
  const g = (k: NumberKey): number => tune.get((ELSEWHERE[k] ?? `sheep.${k}`) as 'sheep.count');
  const keys = Object.keys(DEFAULT_KEYS) as NumberKey[];
  const out = {} as SheepParams;
  for (const k of keys) out[k] = g(k);
  out.reward = readRewardParams(tune);
  return out;
}

/** Every number key of SheepParams once; readSheepParams walks it so a missing tune entry throws at once. */
const DEFAULT_KEYS: Record<NumberKey, true> = {
  count: true,
  scaleMin: true,
  scaleMax: true,
  spawnGap: true,
  walkSpeed: true,
  speedEase: true,
  turnAccel: true,
  turnRate: true,
  turnRadius: true,
  pivotRate: true,
  slowFrom: true,
  brakeAhead: true,
  steerDeadband: true,
  wallStop: true,
  wallBend: true,
  standMax: true,
  startleHeight: true,
  startleStep: true,
  startleArc: true,
  strideRate: true,
  wanderTurn: true,
  wanderFreq1: true,
  wanderFreq2: true,
  wanderMix: true,
  wanderPhase2: true,
  wanderWeight: true,
  wanderPick: true,
  bodyLength: true,
  bodyWidth: true,
  sepRadius: true,
  sepWeight: true,
  bodyGap: true,
  pushRate: true,
  pushMost: true,
  nudgeGap: true,
  nudgeRate: true,
  nudgeBrake: true,
  tripMind: true,
  solidMind: true,
  stillMind: true,
  solidRoom: true,
  strollHeld: true,
  tripHeld: true,
  forageWide: true,
  settle: true,
  settleSlop: true,
  settleMost: true,
  wallSlide: true,
  grazeRoom: true,
  homeRadius: true,
  homeWeight: true,
  lookAhead: true,
  avoidWeight: true,
  edgeSoft: true,
  edgeHard: true,
  thingSoft: true,
  ways: true,
  dashReach: true,
  idleMin: true,
  idleMax: true,
  grazeMin: true,
  grazeMax: true,
  walkMin: true,
  walkMax: true,
  weightIdle: true,
  weightGraze: true,
  weightWalk: true,
  weightJump: true,
  jumpHeight: true,
  gravity: true,
  fallGravity: true,
  lookMax: true,
  lookEvery: true,
  grazeBite: true,
  grazeEat: true,
  grazeEatPower: true,
  grazeRadius: true,
  grazeMouth: true,
  grazeLeave: true,
  grazeGiveUp: true,
  forage: true,
  foragePace: true,
  forageFull: true,
  forageGrade: true,
  forageFar: true,
  forageCrowd: true,
  forageStroll: true,
  forageOver: true,
  grazeScatter: true,
  makeDoBelow: true,
  makeDoSight: true,
  makeDoFull: true,
  makeDoMin: true,
  makeDoMax: true,
  grazeMoveMin: true,
  grazeMoveMax: true,
  grazeStep: true,
  grazeStepTime: true,
  grazeStepBitesMin: true,
  grazeStepBitesMax: true,
  grazeTurn: true,
  grazeLookFull: true,
  grazeLookTurn: true,
  fullStop: true,
  fullLeave: true,
  fullResume: true,
  startFull: true,
  startFleeceMin: true,
  startFleeceMax: true,
  fleecePerMass: true,
  fleecePerFood: true,
  sizePower: true,
  sizeMax: true,
};

// How a sheep stands and moves, as plain numbers: no three.js and no DOM in here, so it can be
// unit tested. src/sheep/mesh.ts turns a pose into instance matrices.
//
// There are no bones. A sheep is a wool body, a head and four legs; each part has its own
// transform, worked out here from the sheep's fields in the sim (src/sheep/sim.ts) plus a few
// springs that remember where the head and body were a moment ago (SheepAnim).
//
// The head and body follow on critically damped springs (a = w^2 (target - x) - 2 w v, head w
// about 5.5, body about 3.2), and the legs swing by a phase integrated from the distance walked.
//
// Model space: the sheep faces +z, y is up, the origin is on the ground under the middle of
// the wool. Lengths are for a sheep of scale 1; the root transform scales them.
import type { Tune } from '../config/tune';
import { mulberry32 } from '../world/layout';
import { DOWN, EAR_L, EAR_R, FRONT, HEAD, HIND, IDLE_KEYS, IDLE_KINDS, IDLE_PARTS, KICK, LIE, LIFT, LONG, NECK, OUT, PAW, PITCH, REACH, RUN, TALL, TUCK, WIDE, YAW, idleAim, idlePick, idlePlan, idleRate, makeAim, rateOf, rearKicks } from './idle';
import type { IdleKind, IdlePlan } from './idle';
import type { StationPose } from '../host/api';
import { layersOf, nextBiteIn } from './sim';
import { CARD_ROOM, TILT_ROOM, holdSizeOf, holdView, rollOf, screenTilt, softLimit, softLimitLean, tiltPaceByTrend, holdSizeSpring, holdStretch, speedTilt, tiltPace, tiltToward } from './hold-tilt';
import { holdTrailOf, patOf, skidOf, stepHoldTrail, stepPat } from './hold-head';
import type { Sheep, SheepSim } from './sim';

const LOOK_KEYS = [
  'length', 'height', 'width', 'clear', 'variants', 'vary', 'seed',
  'headLength', 'headWidth', 'headHeight', 'neckHeight', 'neckForward', 'neckLength', 'headPitch', 'headTilt',
  'earSize', 'legRadius', 'legSpread', 'legStance', 'hipHeight',
  'headSpring', 'bodySpring', 'stateBlend', 'lookGain', 'breath', 'breathRate',
  'grazePitch', 'grazeReach', 'grazeNeck', 'grazeLean', 'nibble', 'nibbleDown', 'nibbleUp', 'tugGap', 'tugDip', 'tugLift', 'tugLean', 'tugRock', 'tugTime', 'glanceUp', 'glanceTurn', 'glanceTime', 'glanceDuck',
  'stepLift', 'slowStride', 'settleSpeed', 'walkBob', 'walkSway', 'turnLean',
  'jumpCrouch', 'jumpStretch', 'jumpTuck', 'jumpSplay', 'jumpPitch', 'landSquash', 'landSpring', 'landDamping', 'squashDip',
] as const;

const HOLD_KEYS = [
  'lift', 'holdScale', 'swingGain', 'swingMax', 'swing', 'swingDamping', 'pickStretch', 'dangle', 'kick', 'kickRate', 'kicks', 'headDown',
  'dropSquash', 'hoverSwell', 'hoverHead', 'squeezeSquash', 'popTurn', 'popScale', 'popTime', 'grow', 'growDamping', 'shakePop', 'protest',
  'protestTime',
  'tiltFollow', 'tiltGain', 'tiltRate', 'tiltMax', 'tiltOut', 'tiltOutDamping', 'tiltBack', 'tiltBackDamping',
  'tiltFlip', 'holdBounce', 'holdSize', 'holdSpring', 'holdDamping', 'holdStretch', 'holdStretchMax',
  'headLag', 'headSpring', 'headDamping', 'headTurn', 'headNod', 'headBow', 'headTuck', 'headTuckMax', 'headMax', 'headCalm', 'headLand', 'headPick', 'headHug',
  'earLag', 'earSpring', 'earDamping', 'earMax', 'legLag', 'legSpring', 'legDamping', 'legMax', 'rollCurl', 'rollEars', 'rollSpin',
  'tapPat', 'patHead', 'patSquash', 'patEars', 'patSpring', 'patBack',
  'skidChin', 'skidHead', 'skidEars', 'skidTuck', 'skidRump',
] as const;
const WOOL_KEYS = ['perMass', 'bare', 'skinSize', 'skinLength', 'curve', 'fluff', 'follow', 'followDamping', 'shiver', 'shiverRate', 'shiverTime'] as const;

/** A full fleece of a sheep of this mass, in puffs (fleeceCap in sim.ts, without the extra room of reward mode rich). */
export function woolUnits(look: SheepLook, mass: number): number {
  return Math.max(1, Math.round(look.wool.perMass * Math.max(mass, 0)));
}

/** The whole puffs on a sheep: what its shakes can take off. */
export function wholePuffs(s: Readonly<Sheep>, look: SheepLook): number {
  return Math.min(woolUnits(look, s.mass), Math.floor(Math.max(0, s.fleece) + 1e-9));
}

/** The layers of a full fleece: the same for a sheep of any size (tune fleece.perMass). */
export function fullLayers(look: SheepLook): number {
  return Math.max(1, Math.round(look.wool.perMass));
}

/**
 * The layers of wool the second sheep is drawn with: the whole layers on it (layersOf in sim.ts:
 * a layer is as many puffs as its mass), no more than a full fleece has. The one place that turns
 * the wool on a sheep into what its coat shows.
 */
export function layersOn(s: Readonly<Sheep>, look: SheepLook): number {
  return Math.min(fullLayers(look), layersOf(s));
}

/** With sheepLook2.on these numbers of `sheepLook` are read from `sheepLook2` instead (same names, same meaning). */
const LOOK2_OVER = [
  'headLength', 'headWidth', 'headHeight', 'neckHeight', 'neckForward', 'neckLength', 'headPitch', 'headTilt',
  'legRadius', 'legSpread', 'legStance', 'hipHeight', 'grazePitch', 'grazeReach', 'grazeNeck', 'stepLift', 'walkBob', 'walkSway',
] as const;
const LOOK2_KEYS = [
  'bodyWidth', 'bodyHeight', 'bodyLength', 'bodyDrop', 'bodyForward', 'tailSize', 'capSize', 'headKeep', 'growSquash', 'growTime', 'dropTime', 'growPop', 'dropPop',
  'blinkGap', 'blinkTime', 'earGap', 'earTime', 'earFlick', 'freshHop', 'freshTime', 'freshPop',
  'headOut0', 'headOut1', 'headOut2', 'headOut3', 'headOut4', 'headOut5', 'headOut6',
] as const;
const MOTION_KEYS = [
  'growPeak', 'growWobble', 'growHop', 'growHopTime', 'growLead', 'growWait', 'growHold',
  'tugEvery', 'tugMin', 'tugPush', 'tugPushTime', 'snapRise', 'snapHold', 'snapTime', 'snapOver', 'snapKick', 'snapRear', 'snapHop', 'grazeLean', 'grazeDip', 'grazeSink',
  'chewUp', 'chewChin', 'chewTuck', 'chewUntil', 'chewBeat', 'chewNod', 'chewBob', 'lowerTime',
  'contentEvery', 'contentTime', 'contentEars', 'contentPop', 'contentHop',
  'freshWait', 'shyTime', 'shyDown', 'joyTime', 'joyUp', 'joyEars', 'joyPop', 'joyHop', 'gazeTurn', 'gazeSpring', 'gazeBehind', 'lookHold', 'lookSpring', 'wideEyes', 'winceTime',
  'walkHop', 'walkStride', 'walkNod', 'walkRock', 'walkFull', 'walkIn', 'walkOut', 'tugPushOut', 'chewQuit', 'tossPull', 'muzzleSoft', 'tapHop', 'tapHopTime', 'tapSquash',
  'hopFrom', 'hopTime', 'hopAir', 'hopHeight', 'hopSlow', 'hopLean', 'hopSquash', 'hopNod', 'hopEars',
] as const;
/** The numbers of tune `sheepLook2` and `sheepMotion` that move the second sheep (what each one does is written there). */
export type Look2 = Record<(typeof LOOK2_KEYS)[number] | (typeof MOTION_KEYS)[number] | (typeof IDLE_KEYS)[number], number>;

/** The numbers of tune `grab` that move a sheep in the hand, merging and shaking (what each one does is written there). */
export type HoldLook = Record<(typeof HOLD_KEYS)[number], number>;
/** The numbers of tune `fleece` that change how a sheep looks with more or less wool. */
export type WoolLook = Record<(typeof WOOL_KEYS)[number], number>;

/** The numbers of tune `sheepLook` that shape and move a sheep (what each one does is written there). */
export type SheepLook = Record<(typeof LOOK_KEYS)[number], number> & {
  /** From tune `sheep`: the sim's walking speed (m/s) and leg phase per metre (radians). */
  walkSpeed: number;
  strideRate: number;
  /** Take-off speed of a jump, m/s: sqrt(2 * gravity * jumpHeight), as in the sim. */
  jumpSpeed: number;
  hold: HoldLook;
  wool: WoolLook;
  /** Tune reward: in mode rich (or both) wool past a full fleece is drawn bigger by share^richSwell. */
  rich: boolean;
  richSwell: number;
  /** The second sheep (tune sheepLook2.on), or null: the first. */
  v2: Look2 | null;
  /** How this sheep is built against a grown one (1: as it): its head, its eyes, its length (styleLook). */
  head: number;
  eyes: number;
  long: number;
  /** Its walking hops are full height from this share of walkSpeed up (styleLook; 1 as it is). */
  hopFull: number;
};

export function readSheepLook(tune: Tune): SheepLook {
  const out = {} as SheepLook;
  for (const key of LOOK_KEYS) out[key] = tune.get(`sheepLook.${key}` as 'sheepLook.length');
  out.walkSpeed = tune.get('sheep.walkSpeed');
  out.strideRate = tune.get('sheep.strideRate');
  out.jumpSpeed = Math.sqrt(2 * tune.get('sheep.gravity') * tune.get('sheep.jumpHeight'));
  out.hold = {} as HoldLook;
  for (const key of HOLD_KEYS) out.hold[key] = tune.get(`grab.${key}` as 'grab.lift');
  out.wool = {} as WoolLook;
  for (const key of WOOL_KEYS) out.wool[key] = tune.get(`fleece.${key}` as 'fleece.perMass');
  const mode = tune.get('reward.mode');
  out.rich = mode === 'rich' || mode === 'both';
  out.richSwell = tune.get('reward.richSwell');
  out.v2 = null;
  out.head = out.eyes = out.long = out.hopFull = 1;
  if (tune.get('sheepLook2.on')) {
    for (const key of LOOK2_OVER) out[key] = tune.get(`sheepLook2.${key}` as 'sheepLook2.headLength');
    const v2 = {} as Look2;
    for (const key of LOOK2_KEYS) v2[key] = tune.get(`sheepLook2.${key}` as 'sheepLook2.bodyWidth');
    for (const key of MOTION_KEYS) v2[key] = tune.get(`sheepMotion.${key}` as 'sheepMotion.growPeak');
    for (const key of IDLE_KEYS) v2[key] = tune.get(`sheepMotion.${key}` as 'sheepMotion.growPeak');
    out.v2 = v2;
  }
  return out;
}

/** What sets the look of one sheep apart: how it is built against a grown one (1: as it), and what it does by itself. */
export interface SheepStyle {
  head: number;
  eyes: number;
  /** Its legs: the room under its belly, and how thick they are. */
  legs: number;
  legWidth: number;
  /** Its body's length. */
  long: number;
  /** It walks in hops, this many times as high as sheepMotion.hopHeight. */
  hops: boolean;
  hopUp: number;
  /**
   * Each of those hops takes this many times as long as sheepMotion.hopTime, this many times as long
   * of it in the air, and it is full height from this share of sheep.walkSpeed up (its own stroll).
   * Left out: 1, as sheepMotion has it.
   */
  hopLong?: number;
  hopAirLong?: number;
  hopFull?: number;
  /** How often it does each of its idle moments (sheepMotion.*Every), in place of the plain ones. */
  /** How high it hops on the spot when it is pleased, grows wool or is shorn, times as high as sheepMotion says (0: its feet stay down). */
  spring: number;
  /** Dashing and bounding (the `rates` below say how often, per second of standing) it also sets off from a stroll or from grazing, this many times as often. 0: never. */
  restless: number;
  rates: Partial<Pick<Look2, 'awayEvery' | 'stretchEvery' | 'rearEvery' | 'dashEvery' | 'boundEvery' | 'shakeEvery' | 'napEvery'>>;
}

/** The look of a sheep of this style. */
export function styleLook(look: SheepLook, style: SheepStyle): SheepLook {
  const up = style.spring;
  const long = style.hopLong ?? 1;
  const airLong = style.hopAirLong ?? 1;
  let v2 = look.v2 && up !== 1 ? { ...look.v2, freshHop: up * look.v2.freshHop, joyHop: up * look.v2.joyHop, growHop: up * look.v2.growHop, snapHop: up * look.v2.snapHop, contentHop: up * look.v2.contentHop } : look.v2;
  // (the time in the air never the whole hop: it comes down on its feet every time)
  if (v2 && (long !== 1 || airLong !== 1)) v2 = { ...v2, hopTime: v2.hopTime * long, hopAir: Math.min(0.95, (v2.hopAir * airLong) / Math.max(long, 1e-3)) };
  return { ...look, v2, head: style.head, eyes: style.eyes, long: style.long, clear: look.clear * style.legs, legRadius: look.legRadius * style.legWidth, hopFull: style.hopFull ?? 1 };
}

// ---------------------------------------------------------------------------------------------
// Small helpers.

const TAU = Math.PI * 2;
/** The sim wraps its leg phase here (PHASE_WRAP in sim.ts). */
const SIM_PHASE_WRAP = 2000 * Math.PI;
/** Seconds after take-off until the legs are fully pulled up, and before touch-down from when they reach for the ground. */
const TUCK_TIME = 0.14;
const REACH_TIME = 0.12;
/** A foot is never further than this from its place under the hip, metres (a guard, not a look). */
const MAX_REACH = 0.6;
/** A sheep that moved further than this in one step (metres) was put somewhere else, it did not walk. */
const TELEPORT = 1;
/** ... or turned further than this in one step (radians; it was turned round by a merge). */
const TELEPORT_TURN = 1;
/** The fastest a swinging foot travels over the ground, m/s for a sheep of scale 1 (about twice what a walk needs). */
const FOOT_SPEED = 2.5;
/**
 * ... and FOOT_MORE m/s more for each m/s the ground goes by under it faster than this share of
 * that: in the middle of its swing a foot goes pi times as fast as the sheep, and one held slower
 * than that is left further behind with every step.
 */
const FOOT_FAST = 0.4;
const FOOT_MORE = 10;
/**
 * A foot this far from its place (m, for a sheep of scale 1; more than any step of a walk) is
 * stepped back under its hip, the sheep standing or not, until all four are within FOOT_HOME (or
 * a step, if it walks):
 * a cycle of the legs every SETTLE_TIME s at least, lifted by this share of a step.
 */
const FOOT_ASTRAY = 0.24;
const FOOT_NUDGED = 0.1;
const FOOT_HOME = 0.06;
const SETTLE_TIME = 0.5;
const SETTLE_LIFT = 0.5;
/** Legs that hang more than this (SheepAnim.dangle) hang from the hips, no longer held or not. */
const HUNG = 0.2;
/** How fast a foot's height closes in on its curve, per second. */
const LIFT_RATE = 30;
/** Legs: front left, front right, back left, back right. +x is the sheep's left. */
export const LEGS = [
  { side: 1, end: 1, half: 0 },
  { side: -1, end: 1, half: 1 },
  { side: 1, end: -1, half: 1 },
  { side: -1, end: -1, half: 0 },
] as const;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const smooth01 = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface SpringState {
  x: number;
  v: number;
}

/**
 * One step of a damped spring towards `target`: a = w^2 (target - x) - 2 zeta w v. Solved in
 * closed form, so the result does not depend on how dt is cut up (for a target that stands
 * still) and never blows up. zeta = 1 is critically damped; below 1 it overshoots.
 */
export function spring(s: SpringState, target: number, omega: number, zeta: number, dt: number): void {
  if (!(dt > 0) || !(omega > 0)) return;
  const d = s.x - target;
  if (zeta >= 1) {
    const e = Math.exp(-omega * dt);
    const c = s.v + omega * d;
    s.x = target + (d + c * dt) * e;
    s.v = (s.v - c * omega * dt) * e;
    return;
  }
  const a = zeta * omega;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const e = Math.exp(-a * dt);
  const cos = Math.cos(wd * dt);
  const sin = Math.sin(wd * dt);
  const b = (s.v + a * d) / wd;
  s.x = target + e * (d * cos + b * sin);
  s.v = e * (s.v * cos - (d * wd + a * b) * sin);
}

/**
 * Starting speed that makes a spring at rest swing out to exactly `depth` before it comes back
 * (so a tune value like landSquash is the squash that is really reached).
 */
export function kickFor(depth: number, omega: number, zeta: number): number {
  if (zeta >= 1) return depth * omega * Math.E;
  const root = Math.sqrt(1 - zeta * zeta);
  return depth * omega * Math.exp((zeta / root) * Math.atan2(root, zeta));
}

// ---------------------------------------------------------------------------------------------
// The build of one sheep: which wool shape, and its own proportions. All from bodySeed.

export interface SheepShape {
  /** Which of the wool geometries (0 .. variants - 1). */
  variant: number;
  /** Wool turned front to back. */
  flip: boolean;
  /** What the wool geometry is scaled by along x, y, z. */
  mx: number;
  my: number;
  mz: number;
  /** Half size of this sheep's wool: sideways, up, lengthways (metres at scale 1). */
  halfWidth: number;
  halfHeight: number;
  halfLength: number;
  /** How far in front of the wool's middle its front end really is, along the line of the neck (metres at scale 1). */
  front: number;
}

/**
 * Where the front end of each wool shape really is, measured on the geometry by mesh.ts: one
 * entry per variant, [as built, turned front to back], metres before the sheep's own stretch.
 * A puff is a random lump, so its end is not exactly at half its nominal length, and the head
 * has to sit half inside the wool, not beside it.
 */
export type WoolFronts = readonly (readonly [number, number])[];

export function sheepShape(bodySeed: number, look: SheepLook, fronts?: WoolFronts): SheepShape {
  const rand = mulberry32(bodySeed);
  const variant = Math.min(Math.max(1, Math.round(look.variants)) - 1, Math.floor(rand() * Math.max(1, Math.round(look.variants))));
  const flip = rand() < 0.5;
  const mx = 1 + look.vary * (rand() * 2 - 1);
  const my = 1 + look.vary * (rand() * 2 - 1);
  const mz = (1 + look.vary * (rand() * 2 - 1)) * look.long;
  return {
    variant,
    flip,
    mx,
    my,
    mz,
    halfWidth: (look.width / 2) * mx,
    halfHeight: (look.height / 2) * my,
    halfLength: (look.length / 2) * mz,
    front: (fronts?.[variant]?.[flip ? 1 : 0] ?? look.length / 2) * mz,
  };
}

/**
 * The box a standing sheep fills in model space (scale 1): wool, legs down to the ground, and
 * the head out in front.
 */
export function restBox(shape: SheepShape, look: SheepLook): { min: [number, number, number]; max: [number, number, number] } {
  const neckZ = look.neckForward * shape.front;
  const reach = look.neckLength * Math.cos(look.headPitch) + (look.headLength / 2) * Math.cos(look.headPitch + look.headTilt);
  return {
    min: [-shape.halfWidth, 0, -shape.halfLength],
    max: [shape.halfWidth, look.clear + 2 * shape.halfHeight, Math.max(shape.halfLength, neckZ + reach)],
  };
}

// ---------------------------------------------------------------------------------------------
// What a sheep's state asks for (pure: from the sheep's fields alone).

export interface PoseTargets {
  /** Head turned sideways, radians (positive = towards +x). */
  headYaw: number;
  /** 0 = head up, 1 = head down in the grass. */
  graze: number;
  /** Body rolled about its length, radians (leaning into a turn). */
  roll: number;
  /** Wool stretched in height by this share (jumping). */
  stretch: number;
}

/** Eases a standing state in after it starts and out before it is due to end. */
function inOut(s: Readonly<Sheep>, look: SheepLook): number {
  return smooth01(s.stateT / look.stateBlend) * smooth01((s.stateDur - s.stateT) / look.stateBlend);
}

export function poseTargets(s: Readonly<Sheep>, look: SheepLook): PoseTargets {
  // In the hand: nothing it was doing goes on (no grazing in mid-air).
  if (s.held) return { headYaw: look.lookGain * s.look * 0.5, graze: 0, roll: 0, stretch: 0 };
  return {
    headYaw: s.state === 'Idle' ? look.lookGain * s.look * inOut(s, look) : 0,
    graze: s.state === 'Graze' ? inOut(s, look) : 0,
    // turn > 0 turns towards +x; leaning into it tips the top towards +x, which is a negative roll about +z.
    roll: -look.turnLean * s.turn,
    stretch: s.state === 'Jump' ? look.jumpStretch * Math.min(1.2, Math.abs(s.vy) / Math.max(look.jumpSpeed, 1e-6)) : 0,
  };
}

/**
 * How far into its nod a grazing head is, 0 .. 1: deepest on the very step the sim takes a bite,
 * going down over the nibbleDown seconds before it and back up over the nibbleUp seconds after.
 */
export function biteDip(s: Readonly<Sheep>, look: SheepLook): number {
  const ease = (t: number, span: number): number => (span > 0 && t < span ? 0.5 + 0.5 * Math.cos((Math.PI * t) / span) : 0);
  return Math.max(ease(nextBiteIn(s), look.nibbleDown), ease(s.sinceBite, look.nibbleUp));
}

// ---------------------------------------------------------------------------------------------
// What is remembered from frame to frame.

/** One leg's step, remembered from frame to frame. */
export interface LegState {
  /** Where the foot is on the map (world x and z, metres): a foot on the ground stays there. */
  x: number;
  z: number;
  /** Where its resting place under the hip was on the map at the last step. */
  restX: number;
  restZ: number;
  /** How far the foot is off the ground, metres (model space). */
  lift: number;
  /** In the forward swing (off the ground), and how much of that swing is done (0 .. 1, eased). */
  swinging: boolean;
  swung: number;
}

export interface SheepAnim {
  /** Leg cycle, radians, 0 .. 2 pi: grows with the ground covered, faster when the steps are short. */
  gait: number;
  legs: [LegState, LegState, LegState, LegState];
  /** Its feet are being stepped back under it (FOOT_ASTRAY). */
  settling: boolean;
  /** The sim's leg phase, place and facing when it was last looked at. */
  lastPhase: number;
  lastX: number;
  lastZ: number;
  lastHeading: number;
  /** Own clock, seconds, for breathing and nibbling (each sheep starts somewhere else). */
  clock: number;
  headYaw: SpringState;
  graze: SpringState;
  roll: SpringState;
  /** Wool height: below 0 squashed, above 0 stretched (share of its height). */
  squash: SpringState;
  /** Was the sheep jumping at the last step (to catch take-off and landing). */
  jumping: boolean;
  /** Seconds since take-off; 0 on the ground. (The sim's stateT stands still during a jump.) */
  jumpT: number;

  // --- In the hand, merging, wool. The hand (src/sheep/grab.ts) writes `lift`, `cue`, `squeeze`
  // and calls pickUp / putDown / pop / protest; stepAnim moves the rest.
  /** Size as drawn (the sim's scale, reached on a bouncy spring after a merge). */
  grow: SpringState;
  /** Wool as drawn, share of full (follows fleece / cap on a spring). */
  wool: SpringState;
  /** The body hanging from the hand: tilt about the sheep's sideways axis (x) and its length (z), radians. */
  swingX: SpringState;
  swingZ: SpringState;
  /** The hand's speed over the map, m/s (smoothed), to get its acceleration. */
  handVx: number;
  handVz: number;
  /** 0 standing .. 1 legs hanging. */
  dangle: SpringState;
  /** How high the hand holds it, metres (root height on top of the sim's y). Set by the hand. */
  lift: number;
  /** It walks in hops (SheepStyle.hops), and the idle moments' rates of its own (null: the plain ones). */
  hops: boolean;
  hopUp: number;
  habits: Look2 | null;
  /** SheepStyle.restless; until it sets off again, in mean gaps; and the clip that is on cut to the room there is (null: as it is). */
  restless: number;
  rompWait: number;
  rompLook: Look2 | null;
  /** 0 .. 1: about to grow up by itself: pressed down and shivering. */
  ripe: number;
  /** Seconds it is held still, just grown (growUp), and its way up to its biggest (null: there, or not growing). */
  stopT: number;
  growing: { t: number; from: number; to: number; squash: number; stretch: number; time?: number } | null;
  /** Something on the meadow has it (src/host/index.ts): it stands or hops as that says, held in the sim or not. */
  placed: StationPose | null;
  /** Seconds since the legs started kicking (Infinity: not kicking). */
  kickT: number;
  /** "Let go here and we merge": 0 .. 1 on a spring towards cueOn. */
  cue: SpringState;
  cueOn: boolean;
  /** Extra squash from the hand (a sheep being pressed into another), share of the height, <= 0. */
  squeeze: number;
  /** A pop (our bounce): seconds since it started, how long, its wobble and its scale. */
  popT: number;
  popTime: number;
  popTurn: number;
  popScale: number;
  /** Seconds since a protest (a shorn sheep shaken) started (Infinity: none). */
  protestT: number;
  /** Seconds since it last looked up at something passing over it (glance), and which way (rad, relative to its body). */
  glanceT: number;
  glanceYaw: number;
  /** Seconds since the last of its wool came off (Infinity: never): one short shudder, then still. */
  shiverT: number;
  /** 0 .. 1: how far the "lifted" size of a held sheep has gone back to its own (the hand eases it while merging). */
  holdFade: number;
  /** The bite you can see: seconds since the last tug started (Infinity: none yet), how many so far, and Sheep.sinceBite last frame. */
  tugT: number;
  tugs: number;
  lastSince: number;
  /** The tug's extra dip as drawn, 0 .. 1 (tugDipAt, but going back up no faster than over nibbleUp when a bite it waited for does not come). */
  tugDip: number;
  /** The second sheep: the layers of wool on it at the last step, and shiverT then (to catch the moment it is shorn). */
  shown: number;
  /**
   * The second sheep: its layers as drawn, going to `shown` (up with a spring over growTime s from
   * `coatFrom`, `coatT` s ago; down over dropTime s a layer), metres of swell on top of them for
   * the moment, and seconds since a layer was last shaken off.
   */
  coat: number;
  /** The second sheep: how far out its head is held off its coat, metres, as the thing that has it says (null: as its coat has it, headOut0 .. headOut6). */
  headOut: number | null;
  coatFrom: number;
  coatT: number;
  swell: number;
  shedT: number;
  /** The second sheep, grazing: seconds a layer has been whole on it without showing yet (it lifts its head first; Infinity: none waits). */
  dueT: number;
  lastShiver: number;
  /** The second sheep: seconds since it was last pleased with a mouthful (Infinity: never). */
  content: number;
  /** The second sheep: seconds since a layer last grew on it, on the ground (Infinity: never). */
  grewT: number;
  /** The second sheep walks in hops: seconds into the hop it is in (below 0: standing), and how big that hop is (0 .. 1). */
  hopT: number;
  hopBig: number;
  /**
   * ... and that hop as it began, kept to its end whatever its look is since (a lamb that grows up
   * in the air lands as a lamb hops): how long it takes, how long of it is in the air (s), how high.
   */
  hopLen: number;
  hopAirLen: number;
  hopRise: number;
  /** The second sheep: its mass at the last step (more after a merge: the wool of both is on it at once). */
  mass: number;
  /**
   * The second sheep, pleased (the pointer rests on it, or it was just put down): seconds since
   * that began (below 0: about to; Infinity: not). src/sheep/index.ts sets it, and `gazeOn` /
   * `gazeYaw`: it looks at the pointer, its head turned that far (rad, relative to its body).
   */
  joyT: number;
  /** How much it wobbles the next time it is pleased (share of the merge pop's; back to JOY_SHAKE after that). */
  joyShake: number;
  /** 0 .. 1: how pleased it is drawn (follows joyT; pleased anew while it still is, it does not start over from nothing in one frame). */
  joy: number;
  gazeOn: boolean;
  gazeYaw: number;
  /** 0 .. 1: how far the head has turned to the pointer. */
  gaze: SpringState;
  /** Seconds since a shake took wool off it in the hand (Infinity: none): eyes shut tight for a moment. */
  winceT: number;
  /** The second sheep: seconds since the hop of a sheep that was clicked began (Infinity: none). src/sheep/index.ts sets it. */
  tapT: number;
  /** The second sheep: it was clicked and is in the air from that (thrown up by the hand, not carried): legs pulled up as in a jump, not hanging. */
  tossed: boolean;
  // --- The second sheep: what the sim and the pointer switch on and off is eased here first; the
  // pose reads only these (nothing in it steps when a switch does).
  /** 0 standing .. 1 walking: how much of the walk's bob, sway, rock and nod is on (grows with its speed). */
  walk: number;
  /** 0 .. 1: the head pushed into the grass before a bite that will snap it. */
  push: number;
  /** 0 .. 1: the nod of a bite as drawn (biteDip, but let go over a few frames when the bite it was for is called off). */
  nib: number;
  /** 0 .. 1: legs pulled up, of a sheep thrown up by a click (they come down again as it nears the ground), and the hand's height last step. */
  pull: number;
  lastLift: number;
  /** The head's turn to the pointer as drawn (rad, relative to its body): follows `gazeYaw`, staying on its side while the pointer is behind the sheep. */
  gazeAim: SpringState;
  /** Standing, it looks one way for a while, then another: where to (rad), seconds until the next, and how many so far. */
  lookTo: number;
  lookT: number;
  looks: number;
  /** Grazing with a whole layer waiting to show: seconds since its head began to come up for it (Infinity: not yet). */
  leadT: number;
  // --- The second sheep, standing with nothing to do (src/sheep/idle.ts): one clip at a time.
  /** The clip that is on (an index into IDLE_KINDS plus 1; 0: none), seconds into it, and the side it looks to first (1 or -1). */
  idle: number;
  idleT: number;
  idleDir: number;
  /** 1 while the clip plays; below 1 it is being let go (cut short), down to 0 over idleQuit s. */
  idleOut: number;
  /** It was asked for (a sleeping sheep's nap counts as that). */
  idleAsked: boolean;
  /** A clip asked for from outside (askIdle; as `idle`), begun once the one that is on has been let go. */
  idleAsk: number;
  /** Until its next clip, in mean gaps of standing (it begins one at 0), how many it has begun, and seconds since the last ended. */
  idleWait: number;
  idles: number;
  idleEnd: number;
  /** The clip it means to do next of its own accord (as `idle`; 0: none picked), and seconds of standing it has waited for a moment that fits. */
  idleNext: number;
  idleNextT: number;
  /** What the clip that is on is made of. */
  idlePlan: IdlePlan | null;
  /** Clips begun so far, and how often the one that is on does its thing (a rearing sheep's kicks). */
  idleBegun: number;
  idleCount: number;
  /** Seconds it has been asleep (0: awake). */
  sleptT: number;
  /** How often a clip has pressed it or stretched it at one blow (a landing; for tests). */
  thumps: number;
  /** The gallop's leg cycle, radians, and whether the sim had it dashing at the last step. */
  runPhase: number;
  dashed: boolean;
  /** The parts of the pose a clip moves (IDLE_PARTS of them), each following what the clip asks for. */
  idleParts: SpringState[];
  /** ... and what it draws as it is: a hop's height, a rock, a roll, a turn of the head, more size, more height, eyes shut. */
  idleHop: number;
  idleSway: number;
  idleRoll: number;
  idleYaw: number;
  idleSize: number;
  idleTall: number;
  idleShut: boolean;
}

/**
 * Wool on the sheep as a share of a full fleece for its mass (fleeceCap in sim.ts, from tune
 * `fleece`): 0 .. 1, and past 1 in reward mode rich, where more fits.
 */
export function woolShare(s: Readonly<Sheep>, look: SheepLook): number {
  const cap = look.wool.perMass * Math.max(s.mass, 0);
  return cap > 0 ? clamp(s.fleece / cap, 0, look.rich ? RICH_SHARE_MAX : 1) : 0;
}

/** Most wool share drawn in mode rich (the cap is at most 1 + richGain x 3 of a full fleece). */
const RICH_SHARE_MAX = 4;

/** Picked up: a stretch, and the legs start kicking. */
export function pickUp(a: SheepAnim, look: SheepLook): void {
  a.squash.v += kickFor(look.hold.pickStretch, look.landSpring, look.landDamping);
  a.kickT = 0;
  a.holdFade = 0;
}

/** Touched down: squashed by `depth` (share of its height), springing back. */
export function putDown(a: SheepAnim, look: SheepLook, depth = look.hold.dropSquash): void {
  a.squash.v -= kickFor(depth, look.landSpring, look.landDamping);
  a.lift = 0;
}

/** Our bounce: a quick wobble that dies away, with a little scale. `amount` 1 = the merge pop in tune. */
export function pop(a: SheepAnim, look: SheepLook, amount = 1): void {
  a.popT = 0;
  a.popTime = look.hold.popTime;
  a.popTurn = look.hold.popTurn * amount;
  a.popScale = look.hold.popScale * amount;
}

/** The last of its wool just came off: one short shudder (tune fleece.shiver*), then it is still. */
export function shorn(a: SheepAnim): void {
  a.shiverT = 0;
}

/** The shudder's roll at t seconds after shorn(): dies away over `time`, nothing after it. */
export function shiverAt(t: number, time: number, amount: number, rate: number): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  const d = 1 - t / time;
  return amount * d * d * Math.sin(TAU * rate * t);
}

/** Something passed over it: it looks up once, its head turned `yaw` rad (clamped to glanceTurn) towards it. */
export function glance(a: SheepAnim, look: SheepLook, yaw: number): void {
  a.glanceT = 0;
  a.glanceYaw = Math.max(-look.glanceTurn, Math.min(look.glanceTurn, yaw));
  // ... and ducks once (squashed by glanceDuck, then springs back), which reads from above.
  if (look.glanceDuck > 0) a.squash.v -= kickFor(look.glanceDuck, look.landSpring, look.landDamping);
}

/** How far into a glance the head is, 0 .. 1: up fast, then back down slower, over glanceTime. */
export function glanceAt(t: number, time: number): number {
  if (!(time > 0) || !(t >= 0) || t >= time) return 0;
  const u = t / time;
  return u < 0.25 ? Math.sin((u / 0.25) * Math.PI * 0.5) : 0.5 + 0.5 * Math.cos(((u - 0.25) / 0.75) * Math.PI);
}

/** A shorn sheep shaken: shakes its head (tune grab.protestTime) and kicks once (the last of the pick-up kicks). */
export function protest(a: SheepAnim, look: SheepLook): void {
  // (The second sheep, shaken again while its head still shakes: the head goes on, it does not start over on every swing.)
  if (!(look.v2 && a.protestT < look.hold.protestTime)) a.protestT = 0;
  a.kickT = Math.max(0, look.hold.kicks - 1) / Math.max(look.hold.kickRate, 1e-6);
  // (grab.headLag: its head trails behind the hand as it is, src/sheep/hold-head.ts; it does not
  // shake it besides. It shuts its eyes tight, as when wool comes off.)
  if (look.hold.headLag > 0) a.winceT = 0;
}

/**
 * Grown a stage: in a few frames it is past its new size by `over` and stretched, is held so `stop`
 * s, and springs back with a wobble `wobble` times the merge pop's. With `inTime` it swells up to
 * that over so many seconds instead of the few frames (GROW_IN).
 */
export function growUp(a: SheepAnim, look: SheepLook, size: number, over: number, stretch: number, wobble: number, stop: number, inTime?: number): void {
  a.growing = { t: 0, from: a.grow.x, to: size * (1 + over), squash: a.squash.x - RIPE_SQUASH * a.ripe, stretch, ...(inTime !== undefined ? { time: inTime } : {}) };
  a.grow.v = 0;
  a.squash.v = 0;
  a.squash.x = a.growing.squash;
  a.ripe = 0;
  a.stopT = (inTime ?? GROW_IN) + stop;
  pop(a, look, wobble);
}

/** A sheep that grows a stage is at its biggest this soon, seconds. */
const GROW_IN = 0.12;

/** About to grow up (SheepAnim.ripe): pressed down by this share, shivering by this many radians, this fast. */
const RIPE_SQUASH = 0.24;
const RIPE_SHAKE = 0.05;
const RIPE_RATE = 70;

/** The pop's wobble angle and scale at time t (seconds), 0 / 1 outside it. */
export function popAt(t: number, time: number, turn: number, scale: number): { turn: number; scale: number } {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return { turn: 0, scale: 1 };
  const d = (time - t) / time;
  return { turn: turn * Math.sin(40.8 * t) * d * d, scale: 1 + scale * Math.sin(50.8 * t) * d * d * d };
}

/** How fast the head shakes in a protest (per second); how long it lasts is tune grab.protestTime. */
const PROTEST_RATE = 7;
/** How fast the legs go to hanging and back (rad/s, critically damped). */
const DANGLE_SPRING = 16;
/** How fast the merge cue comes and goes (rad/s). */
const CUE_SPRING = 18;
/** Smoothing of the hand's speed (per second). */
const HAND_SMOOTH = 30;

/** Model space (x sideways, z forward, metres at scale 1) to the map, for a point on the ground. */
function toWorld(s: Readonly<Sheep>, mx: number, mz: number, out: { x: number; z: number }): void {
  const cos = Math.cos(s.heading);
  const sin = Math.sin(s.heading);
  out.x = s.x + (mx * cos + mz * sin) * s.scale;
  out.z = s.z + (-mx * sin + mz * cos) * s.scale;
}

/** A foot's resting place under its hip, model space. */
const restX = (i: number, look: SheepLook, shape: SheepShape): number => LEGS[i].side * look.legSpread * shape.halfWidth;
const restZ = (i: number, look: SheepLook, shape: SheepShape): number => LEGS[i].end * look.legStance * shape.halfLength;

/** A sheep that has been doing what it does for a while: everything already at its target. */
export function createAnim(s: Readonly<Sheep>, look: SheepLook, shape: SheepShape): SheepAnim {
  const t = poseTargets(s, look);
  const gait = ((s.phase % TAU) + TAU) % TAU;
  const leg = (i: number): LegState => {
    const at = legStep(i, gait, s.speed, look);
    const out: LegState = { x: 0, z: 0, restX: 0, restZ: 0, lift: at.lift, swinging: at.swung > 0, swung: at.swung };
    toWorld(s, restX(i, look, shape), restZ(i, look, shape), spot);
    out.restX = spot.x;
    out.restZ = spot.z;
    toWorld(s, restX(i, look, shape), restZ(i, look, shape) + at.along, out);
    return out;
  };
  return {
    gait,
    legs: [leg(0), leg(1), leg(2), leg(3)],
    settling: false,
    lastPhase: s.phase,
    lastX: s.x,
    lastZ: s.z,
    lastHeading: s.heading,
    clock: mulberry32(s.bodySeed ^ 0x5bd1e995)() * 60,
    headYaw: { x: t.headYaw, v: 0 },
    graze: { x: t.graze, v: 0 },
    roll: { x: t.roll, v: 0 },
    squash: { x: t.stretch, v: 0 },
    jumping: s.state === 'Jump',
    // Made in mid-jump: as if it had been up for a while.
    jumpT: s.state === 'Jump' ? TUCK_TIME : 0,
    grow: { x: s.scale, v: 0 },
    wool: { x: woolShare(s, look), v: 0 },
    swingX: { x: 0, v: 0 },
    swingZ: { x: 0, v: 0 },
    handVx: 0,
    handVz: 0,
    dangle: { x: s.held ? look.hold.dangle : 0, v: 0 },
    lift: s.held ? look.hold.lift : 0,
    hops: false,
    hopUp: 1,
    habits: null,
    restless: 0,
    rompWait: 0.3 + 0.7 * chance(s.bodySeed, 17),
    rompLook: null,
    ripe: 0,
    stopT: 0,
    growing: null,
    placed: null,
    kickT: Infinity,
    cue: { x: 0, v: 0 },
    cueOn: false,
    squeeze: 0,
    popT: Infinity,
    popTime: 0,
    popTurn: 0,
    popScale: 0,
    protestT: Infinity,
    glanceT: Infinity,
    glanceYaw: 0,
    shiverT: Infinity,
    holdFade: 0,
    tugT: Infinity,
    tugs: 0,
    lastSince: s.sinceBite,
    tugDip: 0,
    shown: layersOn(s, look),
    coat: layersOn(s, look),
    headOut: null,
    coatFrom: 0,
    coatT: Infinity,
    swell: 0,
    shedT: Infinity,
    dueT: Infinity,
    lastShiver: Infinity,
    content: Infinity,
    grewT: Infinity,
    hopT: -1,
    hopBig: 1,
    hopLen: 0,
    hopAirLen: 0,
    hopRise: 1,
    mass: s.mass,
    joyT: Infinity,
    joyShake: JOY_SHAKE,
    joy: 0,
    gazeOn: false,
    gazeYaw: 0,
    gaze: { x: 0, v: 0 },
    winceT: Infinity,
    tapT: Infinity,
    tossed: false,
    walk: look.v2 && !s.held ? walkShare(s, look) : 0,
    push: 0,
    nib: 0,
    pull: 0,
    lastLift: s.held ? look.hold.lift : 0,
    gazeAim: { x: 0, v: 0 },
    lookTo: look.lookGain * s.look,
    lookT: look.v2 ? look.v2.lookHold * chance(s.bodySeed, 0) : 0,
    looks: 0,
    leadT: Infinity,
    idle: 0,
    idleT: 0,
    idleDir: 1,
    idleOut: 1,
    idleAsked: false,
    idleAsk: 0,
    idleWait: 0.3 + chance(s.bodySeed, 5),
    idles: 0,
    idleEnd: Infinity,
    idleNext: 0,
    idleNextT: 0,
    idlePlan: null,
    idleBegun: 0,
    idleCount: 0,
    sleptT: 0,
    thumps: 0,
    runPhase: 0,
    dashed: false,
    idleParts: Array.from({ length: IDLE_PARTS }, () => ({ x: 0, v: 0 })),
    idleHop: 0,
    idleSway: 0,
    idleRoll: 0,
    idleYaw: 0,
    idleSize: 0,
    idleTall: 0,
    idleShut: false,
  };
}

/** Have the second sheep do one of its idle clips now (whatever clip is on is let go first). */
export function askIdle(a: SheepAnim, kind: IdleKind): void {
  a.idleAsk = IDLE_KINDS.indexOf(kind) + 1;
}

/** The idle clip a sheep is in, or null. */
export function idleOf(a: Readonly<SheepAnim>): IdleKind | null {
  return a.idle > 0 ? IDLE_KINDS[a.idle - 1] : null;
}

/** How much of its walk a sheep going at this speed shows, 0 .. 1 (the second sheep: all of it from walkFull of the walking speed up). */
function walkShare(s: Readonly<Sheep>, look: SheepLook): number {
  return look.v2 ? smooth01(Math.abs(s.speed) / Math.max(look.v2.walkFull * look.walkSpeed, 1e-6)) : 0;
}

/** 0 .. 1, fixed for a sheep and a count. */
function chance(seed: number, n: number): number {
  return mulberry32((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0)();
}


/** Share of a full stride the sheep takes at this speed. */
function strideShare(speed: number, look: SheepLook): number {
  return clamp(speed / Math.max(look.walkSpeed, 1e-6), look.slowStride, 1);
}

const spot = { x: 0, z: 0 };

/** Advance the springs, the legs and the clock by dt seconds. dt = 0 changes nothing. */
export function stepAnim(a: SheepAnim, s: Readonly<Sheep>, look: SheepLook, dt: number, shape: SheepShape, world?: IdleWorld): void {
  if (!(dt > 0)) return;
  a.clock += dt;

  // How much ground went by under the feet since the last step, metres on the map:
  //  - what the sim walked: its leg phase grows by strideRate per metre;
  //  - what it was moved besides (pushed aside by another sheep), from where it is now;
  //  - turning: the hips swing round the middle of the sheep.
  // A sheep moved a long way in one step was put somewhere else: its feet go with it.
  const rate = Math.max(look.strideRate, 1e-6);
  const scale = Math.max(s.scale, 1e-6);
  let phase = s.phase - a.lastPhase;
  if (phase < 0) phase += SIM_PHASE_WRAP;
  const walked = phase / rate;
  const shifted = Math.hypot(s.x - a.lastX, s.z - a.lastZ);
  let turned = (s.heading - a.lastHeading) % TAU;
  if (turned > Math.PI) turned -= TAU;
  if (turned < -Math.PI) turned += TAU;
  const hipRadius = Math.hypot(look.legSpread * shape.halfWidth, look.legStance * shape.halfLength) * scale;
  const ground = walked + Math.max(0, shifted - walked) + Math.abs(turned) * hipRadius;
  const moved = shifted > TELEPORT || Math.abs(turned) > TELEPORT_TURN;
  // The hand's speed and acceleration, for the swing (only while held: on the ground it does not swing).
  const inHand = s.held && !a.placed;
  const hvx = inHand ? (s.x - a.lastX) / dt : 0;
  const hvz = inHand ? (s.z - a.lastZ) / dt : 0;
  const k = 1 - Math.exp(-dt * HAND_SMOOTH);
  const nvx = a.handVx + (hvx - a.handVx) * k;
  const nvz = a.handVz + (hvz - a.handVz) * k;
  const ax = (nvx - a.handVx) / dt;
  const az = (nvz - a.handVz) / dt;
  a.handVx = nvx;
  a.handVz = nvz;
  a.lastPhase = s.phase;
  a.lastX = s.x;
  a.lastZ = s.z;
  a.lastHeading = s.heading;

  // Shorter steps = a faster cycle: at low speed, and for a small sheep (its legs are shorter
  // by its scale, the ground is not).
  const pace = ground / dt;
  const share = strideShare(Math.max(Math.abs(s.speed), pace), look);
  // (The second sheep takes shorter, quicker steps: tune sheepMotion.walkStride.)
  const stride = (TAU / rate) * share * (look.v2 ? look.v2.walkStride : 1);
  // (A dash is no walk: the walk's cycle stands still through it, and for the one step in which the sheep is seen to have stopped.)
  const dashing = s.dashT > 0 || a.dashed;
  a.dashed = s.dashT > 0;
  // Feet that were left behind (it was thrown, pushed, grew) step back under it, whether it goes on or stands.
  let astray = 0;
  for (const leg of a.legs) astray = Math.max(astray, Math.hypot(leg.x - leg.restX, leg.z - leg.restZ) / scale);
  // (one that stands and is nudged a little takes the step sooner)
  const left = a.habits && Math.abs(s.speed) < 0.05 ? FOOT_NUDGED : FOOT_ASTRAY;
  a.settling = astray > (a.settling ? Math.max(FOOT_HOME, 0.3 * stride) : left) && !s.held && s.state !== 'Jump' && a.hopT < 0 && !dashing;
  if (!dashing && !a.placed) a.gait = (a.gait + Math.max((TAU * ground) / (stride * scale), a.settling ? (TAU * dt) / SETTLE_TIME : 0)) % TAU;

  // Each leg remembers where its foot is on the map. On the ground it stays there, whatever
  // the sheep above it does. In the swing it closes in on where the next step starts: a
  // quarter stride ahead of its place under the hip, "ahead" being the way that place is
  // moving over the ground (forward when the sheep walks, sideways round the middle when it
  // turns). It closes in by the share of the swing done since the last frame, so it does not
  // move while the sheep stands, and never jumps when a swing is picked up half way (after a
  // landing).
  const jumping = s.state === 'Jump' && !s.held;
  const moving = smooth01(Math.max(Math.abs(s.speed), pace) / look.settleSpeed);
  for (let i = 0; i < 4; i++) {
    const leg = a.legs[i];
    toWorld(s, restX(i, look, shape), restZ(i, look, shape), spot);
    const lead = ground > 1e-9 ? (stride * scale) / (4 * ground) : 0;
    const aheadX = spot.x + (spot.x - leg.restX) * lead;
    const aheadZ = spot.z + (spot.z - leg.restZ) * lead;
    const goneX = spot.x - leg.restX;
    const goneZ = spot.z - leg.restZ;
    leg.restX = spot.x;
    leg.restZ = spot.z;
    // (Just let go its legs still hang: wherever the hand let it down, its feet come down under it.)
    const hung = s.held || a.dangle.x > HUNG;
    if (jumping || moved || hung || a.hopT >= 0 || dashing) {
      // In the air the feet hang from the hips (sheepPose); they come back down under them.
      // (The second sheep's walk is all hops: its feet go with it. So they do in a dash.)
      const keep = moved || hung || dashing ? 0 : Math.exp(-dt / TUCK_TIME);
      leg.x = spot.x + (leg.x + goneX - spot.x) * keep;
      leg.z = spot.z + (leg.z + goneZ - spot.z) * keep;
      leg.lift *= keep;
      leg.swinging = false;
      continue;
    }
    const turn = (a.gait + LEGS[i].half * Math.PI) / TAU;
    const u = turn - Math.floor(turn);
    if (u < 0.5) {
      leg.swinging = false;
      // (The second sheep's foot comes the last of the way down over a frame or two, as it went up.)
      leg.lift = look.v2 ? leg.lift * Math.exp(-dt * LIFT_RATE) : 0;
    } else {
      const v = (u - 0.5) * 2;
      const swung = 0.5 - 0.5 * Math.cos(Math.PI * v);
      if (leg.swinging && swung > leg.swung) {
        // ... but no faster than a foot can go: when the sheep changes its mind late in a
        // step (stops turning, say), the foot comes down short of the new spot instead of darting to it.
        const done = (swung - leg.swung) / (1 - leg.swung);
        const far = Math.hypot(aheadX - leg.x, aheadZ - leg.z) * done;
        const most = (FOOT_SPEED * scale + FOOT_MORE * Math.max(0, pace - FOOT_FAST * FOOT_SPEED * scale)) * dt;
        const go = far > most ? (done * most) / far : done;
        leg.x += (aheadX - leg.x) * go;
        leg.z += (aheadZ - leg.z) * go;
      }
      leg.swinging = true;
      leg.swung = swung;
      // A sheep that comes to a stop in mid-step puts the foot down where it is. The lift
      // follows its curve quickly rather than at once, for the same half-way swings.
      const lift = Math.max(moving * share, a.settling ? SETTLE_LIFT : 0) * look.stepLift * Math.sin(Math.PI * v);
      leg.lift += (lift - leg.lift) * (1 - Math.exp(-dt * LIFT_RATE));
    }
  }

  const t = poseTargets(s, look);
  if (look.v2) {
    // Standing, the second sheep looks one way and keeps its head there, then turns it to
    // another at once (the sim's `look` changes every second or two: followed all the time, the
    // head never rests).
    if (s.state === 'Idle' && !s.held) {
      a.lookT -= dt;
      if (a.lookT <= 0) {
        a.lookTo = look.lookGain * s.look;
        a.lookT = look.v2.lookHold * (0.7 + 0.6 * chance(s.bodySeed, ++a.looks));
      }
      t.headYaw = a.lookTo * inOut(s, look);
    }
    spring(a.headYaw, t.headYaw, look.v2.lookSpring, 1, dt);
    // Called away in the middle of chewing, its head is up already: the rest of the graze goes quickly.
    const chewing = a.tugT < look.v2.chewUntil + look.v2.lowerTime && t.graze <= 0;
    spring(a.graze, t.graze, look.headSpring * (chewing ? look.v2.chewQuit : 1), 1, dt);
  } else {
    spring(a.headYaw, t.headYaw, look.headSpring, 1, dt);
    spring(a.graze, t.graze, look.headSpring, 1, dt);
  }
  spring(a.roll, t.roll, look.bodySpring, 1, dt);

  if (jumping && !a.jumping) a.squash.v -= kickFor(look.jumpCrouch, look.landSpring, look.landDamping);
  if (!jumping && a.jumping) a.squash.v -= kickFor(look.landSquash, look.landSpring, look.landDamping);
  a.jumping = jumping;
  a.jumpT = jumping ? a.jumpT + dt : 0;
  const stopped = a.stopT > 0;
  if (stopped) a.stopT -= dt;
  if (a.growing) {
    const g = a.growing;
    g.t += dt;
    const e = smooth01(g.t / (g.time ?? GROW_IN));
    a.grow.x = g.from + (g.to - g.from) * e;
    a.squash.x = g.squash + (g.stretch - g.squash) * e;
    if (e >= 1) a.growing = null;
  }
  else spring(a.squash, t.stretch, look.landSpring, look.landDamping, dt);

  // In the hand: the legs hang, the body swings against the hand's acceleration (turned into the
  // sheep's own axes: +x its left, +z its nose).
  const h = look.hold;
  spring(a.dangle, inHand ? h.dangle : 0, DANGLE_SPRING, 1, dt);
  const cos = Math.cos(s.heading);
  const sin = Math.sin(s.heading);
  const side = ax * cos - az * sin;
  const fwd = ax * sin + az * cos;
  // Hand speeding up towards +x: the hanging body trails towards -x, a negative roll about +z;
  // towards +z (forward): it trails backwards, a positive pitch about +x.
  // (grab.tiltFollow: held, it tilts with its speed instead, src/sheep/hold-tilt.ts; let go, the pendulum takes over.
  // There too: its size in the hand, and its stretch as it is yanked along.)
  const lean = (v: number): number => clamp(v * h.swingGain, -h.swingMax, h.swingMax);
  const w = 2 * shape.halfWidth * s.scale;
  spring(holdSizeSpring(a), h.holdBounce < 2 && inHand && !a.tossed ? 1 : 0, h.holdSpring, h.holdDamping, dt);
  // Rolling over the ground after a fling: grab.ts turns it (no lean, no stretch, no limit).
  const rolled = rollOf(a);
  if (inHand && !rolled) holdStretch(a.squash, nvx, nvz, ax, az, w, h, dt);
  if (rolled) {
    a.swingX.x = rolled.x;
    a.swingZ.x = rolled.z;
    a.swingX.v = a.swingZ.v = 0;
  } else if (inHand && h.tiltFollow >= 3) {
    const [tz, tx, most] = screenTilt(hvx, hvz, w, s.heading, h);
    spring(a.swingZ, tz, ...tiltPaceByTrend(a.swingZ, tz, h, dt), dt);
    spring(a.swingX, tx, ...tiltPaceByTrend(a.swingX, tx, h, dt), dt);
    softLimitLean(a.swingZ, a.swingX, most, CARD_ROOM);
  } else if (inHand && h.tiltFollow > 0) {
    const tz = speedTilt(-(nvx * cos - nvz * sin), w, h.tiltGain, h.tiltMax);
    const tx = speedTilt(nvx * sin + nvz * cos, w, h.tiltGain, h.tiltMax);
    if (h.tiltFollow >= 2) {
      spring(a.swingZ, tz, ...tiltPace(a.swingZ.x, tz, h), dt);
      spring(a.swingX, tx, ...tiltPace(a.swingX.x, tx, h), dt);
      softLimit(a.swingZ, h.tiltMax);
      softLimit(a.swingX, h.tiltMax);
    } else {
      tiltToward(a.swingZ, tz, h.tiltRate, dt);
      tiltToward(a.swingX, tx, h.tiltRate, dt);
    }
  } else {
    spring(a.swingZ, inHand ? lean(-side) : 0, h.swing, h.swingDamping, dt);
    spring(a.swingX, inHand ? lean(fwd) : 0, h.swing, h.swingDamping, dt);
  }
  const most = h.tiltFollow >= 2 ? Math.max(h.swingMax, h.tiltMax) * TILT_ROOM : h.tiltFollow > 0 ? Math.max(h.swingMax, h.tiltMax) : h.swingMax;
  if (!rolled) {
    a.swingX.x = clamp(a.swingX.x, -most, most);
    a.swingZ.x = clamp(a.swingZ.x, -most, most);
  }
  // Its head, its ears and its legs trail behind the body (src/sheep/hold-head.ts): only for a
  // sheep in the hand, and one just out of it until they have come to rest.
  if (h.headLag > 0) {
    const neck = look.neckForward * shape.front + look.neckLength;
    trailHead[1] = (-shape.halfHeight * (1 - look.neckHeight)) / (2 * shape.halfWidth);
    trailHead[2] = neck / (2 * shape.halfWidth);
    trailFoot[1] = -(look.clear + 2 * shape.halfHeight) / (2 * shape.halfWidth);
    // (The line of sight, pointing at the eye, in the sheep's own lines: from the camera's right on the map and how far it looks down.)
    const eye = holdView();
    const bx = -eye.rz * eye.up;
    const bz = eye.rx * eye.up;
    trailRay[0] = bx * cos - bz * sin;
    trailRay[1] = Math.sqrt(Math.max(0, 1 - eye.up * eye.up));
    trailRay[2] = bx * sin + bz * cos;
    stepHoldTrail(a, { on: inHand && !rolled, side: (hvx * cos - hvz * sin) / w, fwd: (hvx * sin + hvz * cos) / w, lift: a.lift / w, ray: trailRay, roll: rolled ? rolled.x + rolled.z : undefined, swingX: a.swingX.x, swingZ: a.swingZ.x, head: trailHead, foot: trailFoot }, h, dt, spring);
  }
  // A pat: the hand pressing on its head (src/sheep/hold-head.ts; nothing unless one is on).
  stepPat(a, h, dt, spring);
  spring(a.cue, a.cueOn ? 1 : 0, CUE_SPRING, 1, dt);
  if (!stopped) spring(a.grow, s.scale, h.grow, h.growDamping, dt);
  spring(a.wool, woolShare(s, look), look.wool.follow, look.wool.followDamping, dt);
  a.kickT += dt;
  if (!stopped) a.popT += dt;
  a.protestT += dt;
  a.glanceT += dt;
  a.shiverT += dt;
  a.tugT += dt;
  // A bite since the last frame (its clock went back): at most one every tugGap s is a tug.
  // (The second sheep: the last bite before it steps on, see tune sheepMotion.)
  const bit = s.sinceBite < a.lastSince - 1e-9 && s.state === 'Graze' && !s.held;
  const before = a.tugT;
  // (... and never while a new layer of wool is on its way out or just out: that is its own moment.)
  const growing = look.v2 !== null && (a.dueT < Infinity || a.grewT < look.v2.growHold + look.v2.lowerTime);
  if (bit && !growing && (look.v2 ? a.tugT >= look.v2.tugMin && (s.stepT > 0 || a.tugT >= look.v2.tugEvery) : a.tugT >= look.tugGap)) {
    a.tugT = s.sinceBite;
    a.tugs++;
  }
  a.lastSince = s.sinceBite;
  a.tugDip = clamp(Math.max(tugDipAt(s, a, look), a.tugDip - dt / Math.max(look.nibbleUp, 1e-3)), 0, 1);
  if (look.v2) {
    // A whole layer more than at the last step: the coat swells out to it, and the body is pressed
    // down once (not in the hand). A layer shaken off: the coat is the thinner one at once.
    const real = layersOn(s, look);
    // Something on the meadow has it and shows its wool as it likes.
    const bare = a.placed ? a.placed.layers : null;
    if (bare !== null) {
      a.coat = Math.max(0, bare);
      a.shown = Math.floor(a.coat + 1e-9);
      a.coatT = Infinity;
      a.dueT = Infinity;
    }
    // Two made one: the wool of both is on it at once (nothing grows, nothing pops).
    if (s.mass !== a.mass) {
      a.mass = s.mass;
      a.shown = real;
      a.coat = real;
      a.coatT = Infinity;
      a.dueT = Infinity;
    }
    // A layer that is whole on a grazing sheep is not shown in the middle of a mouthful: the head
    // comes up first (growLead s; a sheep that is chewing finishes that), then the coat swells
    // out, growWait s after the bite at the latest. In the hand the coat is the wool it has, at once.
    let shown = bare !== null ? a.shown : real;
    // (A sheep whose head is still on its way up from the grass counts as grazing here.)
    if (real > a.shown && !s.held && (s.state === 'Graze' || a.dueT < Infinity || a.graze.x > 0.05)) {
      a.dueT = a.dueT < Infinity ? a.dueT + dt : 0;
      // Its head starts up once it is neither chewing nor in the middle of a step (or when
      // waiting longer would pass growWait), and the coat swells growLead s after that.
      const busy = a.tugT < look.v2.chewUntil || s.stepT > 0;
      if (a.leadT < Infinity) a.leadT += dt;
      else if (!busy || a.dueT >= look.v2.growWait - look.v2.growLead) a.leadT = 0;
      const ready = a.leadT < Infinity && a.leadT >= look.v2.growLead;
      if (!ready && a.dueT < look.v2.growWait) shown = a.shown;
    }
    if (shown >= real) {
      a.dueT = Infinity;
      a.leadT = Infinity;
    }
    if (s.held && a.coat < shown) a.coat = shown;
    if (shown > a.shown) {
      a.coatFrom = a.coat;
      a.coatT = 0;
    }
    a.coatT += dt;
    if (shown > a.shown && !s.held) {
      a.squash.v -= kickFor(look.v2.growSquash, look.landSpring, look.landDamping);
      // ... and it wobbles, unless a bigger pop (a merge) is on.
      if (!(a.popT < a.popTime)) pop(a, look, look.v2.growWobble);
      a.grewT = 0;
    } else a.grewT += dt;
    if (shown < a.shown) a.shedT = 0;
    else a.shedT += dt;
    a.shown = shown;
    a.swell = a.shedT < 0.5 * look.v2.dropTime ? look.v2.dropPop : 0;
    const u = a.coatT / Math.max(look.v2.growTime, 1e-3);
    if (a.coat < shown && u < 1) {
      // Up to the new thickness in the first half of the way to the peak, then past it and back.
      const spring = springTo(u, GROW_OVER, look.v2.growPeak);
      a.coat = Math.min(shown, Math.max(a.coat, a.coatFrom + (shown - a.coatFrom) * spring));
    } else if (a.coat < shown) a.coat = shown;
    else if (a.coat > shown && bare === null) a.coat = towards(a.coat, shown, look.v2.growTime, look.v2.dropTime, dt);
    if (u < 1 && u >= 0.5 * look.v2.growPeak && a.coat >= shown) a.swell += (look.v2.growPop * (springTo(u, GROW_OVER, look.v2.growPeak) - 1)) / GROW_OVER;
    if (a.placed) a.swell += a.placed.swell;
    // Its last wool came off since the last step (shorn() set the clock back): one stretch.
    if (a.shiverT < a.lastShiver) a.squash.v += kickFor(look.v2.freshPop, look.landSpring, look.landDamping);
    a.lastShiver = a.shiverT;
    // The grass snapped: stretched up once. A mouthful chewed, every few: pleased, a stretch.
    const m = look.v2;
    // Pleased: a stretch and a wobble as it begins. Its head turns to the pointer while it looks at it.
    const joyWas = a.joyT;
    a.joyT += dt;
    a.winceT += dt;
    if (joyWas < 0 && a.joyT >= 0) {
      a.squash.v += kickFor(m.joyPop, look.landSpring, look.landDamping);
      // (the wobble: `joyShake` of the merge pop's, 0.5 unless whoever pleased it set another; put down out of the hand: none)
      if (a.joyShake > 0 && !(a.popT < a.popTime)) pop(a, look, a.joyShake);
      a.joyShake = JOY_SHAKE;
    }
    // How pleased it is drawn: up over JOY_IN s and down over JOY_OUT s, as holdAt has it, and no
    // faster than that when it is pleased anew in the middle (its clock set back).
    const joyTo = holdAt(a.joyT, m.joyTime, JOY_IN, JOY_OUT);
    a.joy = joyTo > a.joy ? Math.min(joyTo, a.joy + (1.6 * dt) / JOY_IN) : Math.max(joyTo, a.joy - (1.6 * dt) / JOY_OUT);
    // Its head goes to where the pointer is on a spring, never at once. A pointer behind the sheep
    // keeps the head on the side it is on (it does not flip over as the pointer crosses its tail).
    // A look that begins starts out aimed; one that ends stays aimed while it fades.
    const looking = (a.gazeOn || (a.joyT >= 0 && a.joyT < m.joyTime)) && !s.held;
    const side = Math.abs(a.gazeYaw) > Math.PI - m.gazeBehind && Math.abs(a.gazeAim.x) > 0.05 ? Math.sign(a.gazeAim.x) : Math.sign(a.gazeYaw);
    const aim = side * Math.min(Math.abs(a.gazeYaw), m.gazeTurn);
    if (looking && a.gaze.x < 0.02) {
      a.gazeAim.x = aim;
      a.gazeAim.v = 0;
    } else spring(a.gazeAim, looking ? aim : a.gazeAim.x, m.gazeSpring, 1, dt);
    spring(a.gaze, looking ? 1 : 0, 9, 1, dt);
    // Walking comes on with its speed and goes with it, over a few frames at the quickest.
    // (A dash is not a walk: its legs gallop, see stepIdle.)
    const walkTo = s.held || dashing ? 0 : walkShare(s, look);
    a.walk += (walkTo - a.walk) * (1 - Math.exp(-dt / Math.max(walkTo > a.walk ? m.walkIn : m.walkOut, 1e-3)));
    // The push into the grass: only before a bite that will be a tug (far enough from the last
    // one, no new layer of wool on its way), and let go over a few frames, not in one.
    const waiting = a.dueT < Infinity || a.grewT < m.growHold + m.lowerTime;
    const pushTo = !s.held && !waiting && a.tugT + nextBiteIn(s) >= m.tugMin ? tugPushAt(s, m) : 0;
    a.push = pushTo > a.push ? Math.min(pushTo, a.push + (Math.PI * dt) / Math.max(m.tugPushTime, 1e-3)) : Math.max(pushTo, a.push * Math.exp(-dt / Math.max(m.tugPushOut, 1e-3)));
    // The nod of a bite follows the sim's bites, and is never dropped at once (a sheep told to graze anew in the middle of one).
    a.nib = Math.max(s.state === 'Graze' && !s.held ? biteDip(s, look) : 0, a.nib - (2 * dt) / Math.max(look.nibbleUp, 1e-3));
    // Thrown up by a click its legs are pulled in; they come down again as it nears the ground.
    const fall = (a.lift - a.lastLift) / dt;
    const landing = fall < 0 && a.lift < -fall * REACH_TIME;
    a.pull += ((a.tossed && s.held && !landing ? 1 : 0) - a.pull) * (1 - Math.exp(-dt / Math.max(m.tossPull, 1e-3)));
    a.lastLift = a.lift;
    // It walks in hops, each one finished once begun: up and forward for hopAir of hopTime, then
    // down on its feet, pressed (the sim moves it on at its own steady speed all the while).
    // (Only with tune sheepMotion.walkHop on: as it is, it walks on its legs.)
    const going = (m.walkHop >= 0.5 && !s.held && !jumping && Math.max(Math.abs(s.speed), pace) > m.hopFrom) || (a.hops && s.state === 'Walk' && !s.held && s.speed > m.hopFrom);
    // Clicked: one hop on the spot, pressed as it lands.
    const tapWas = a.tapT;
    a.tapT += dt;
    if (m.tapHop > 0 && tapWas < m.tapHopTime && a.tapT >= m.tapHopTime) a.squash.v -= kickFor(m.tapSquash, look.landSpring, look.landDamping);
    const big = (): number => clamp(Math.max(Math.abs(s.speed), pace) / Math.max(look.walkSpeed * look.hopFull, 1e-6), m.hopSlow, 1);
    const begin = (): void => {
      a.hopBig = big();
      a.hopLen = m.hopTime;
      a.hopAirLen = m.hopTime * m.hopAir;
      a.hopRise = a.hopUp;
    };
    if (s.held || jumping || moved) a.hopT = -1;
    else if (a.hopT < 0) {
      if (going) {
        a.hopT = 0;
        begin();
      }
    } else {
      const air = a.hopAirLen;
      const was = a.hopT;
      a.hopT += dt;
      if (was < air && a.hopT >= air) a.squash.v -= kickFor(m.hopSquash * a.hopBig, look.landSpring, look.landDamping);
      if (a.hopT >= a.hopLen) {
        a.hopT = going ? a.hopT - a.hopLen : -1;
        if (going) begin();
      }
    }
    if (a.tugT < before) a.squash.v += kickFor(m.snapKick, look.landSpring, look.landDamping);
    a.content += dt;
    if (m.contentEvery >= 1 && before < m.chewUntil && a.tugT >= m.chewUntil && a.tugs % Math.round(m.contentEvery) === 0 && s.state === 'Graze' && !s.held) {
      a.content = 0;
      a.squash.v += kickFor(m.contentPop, look.landSpring, look.landDamping);
      if (!(a.popT < a.popTime)) pop(a, look, 0.4);
    }
    stepIdle(a, s, look, m, dt, ground, world);
  }
}

/** Where the head and the feet are on the body, from the top of the wool, in its widths (stepAnim fills them in). */
const trailHead: [number, number, number] = [0, 0, 0];
const trailFoot: [number, number, number] = [0, 0, 0];
const trailRay: [number, number, number] = [0, 0, 1];

/** What an idle clip needs of the sim (SheepSim has it): to dash, to know the way is clear, to sleep. */
export type IdleWorld = Pick<SheepSim, 'dash' | 'dashClear' | 'sleep'> & Partial<Pick<SheepSim, 'stand'>>;

/** Pleased: it wobbles this much of the merge pop's as it begins (SheepAnim.joyShake, unless set otherwise for the next time). */
export const JOY_SHAKE = 0.5;
/** Pleased: the smile, the chin and the ears come over this long and go over this long, seconds. */
const JOY_IN = 0.1;
const JOY_OUT = 0.3;
/** A dash or a run of bounds begun from a stroll: all of it, or the most of these shares of it that there is room for. */
const ROMP = [1, 0.75, 0.5, 0.35];
/** How long a sheep waits, in seconds of standing, for a moment at which the idle clip it picked fits. */
const IDLE_PATIENCE = 15;
/** A dash that is cut short comes to rest over this long, seconds. */
const DASH_STOP = 0.18;
/** The fastest the gallop's legs go round, radians a frame of 1/60 s (faster only flickers). */
const RUN_RATE = 0.65 * 60;
/** How fast the parts of a clip that was let go are followed back (rad/s); a sheep getting up from its sleep takes longer. */
const QUIT_SPRING = 22;
const WAKE_SPRING = 9;

const aim = makeAim();
const still = makeAim();

/**
 * The second sheep's idle clips, one step: ends the one that is on when something else has the
 * sheep, begins the one asked for or one of its own, has the sim move it at the clip's moments,
 * and moves every part of the pose a clip touches a little further towards what the clip asks.
 */
function stepIdle(a: SheepAnim, s: Readonly<Sheep>, look: SheepLook, m: Look2, dt: number, ground: number, world?: IdleWorld): void {
  // Something the player did has the sheep (the hand, the pointer that pleases it, a piece of
  // grass passing over it), or the sim has it doing something else: a clip that is on is let go
  // at once, and none begins. (A sleeping sheep sleeps through all of it but the hand.)
  const taken = s.held || s.state !== 'Idle' || (!s.asleep && (a.joyT < m.joyTime || a.glanceT < look.glanceTime || a.tapT < 0.6));
  let kind = idleOf(a);
  const quit = (): void => {
    if (!(a.idleOut >= 1)) return;
    a.idleOut = 1 - 1e-6;
    // (a dash that is on comes to a quick stop, from the speed it has)
    if (s.dashT > 0) world?.dash(s.id, (Math.abs(s.speed) * DASH_STOP) / 2, DASH_STOP, 2, 0, false);
  };
  if (kind && a.idleOut >= 1 && (taken || (a.idleAsk > 0 && !s.asleep) || (kind === 'nap' && a.idleT > 0 && !s.asleep))) quit();
  if (kind && a.idleOut < 1) {
    a.idleOut -= dt / Math.max(m.idleQuit, 1e-3);
    if (a.idleOut <= 0) kind = endIdle(a);
  }
  // (asleep, it is asked nothing)
  if (s.asleep) a.idleAsk = 0;
  // Not what it does any more (it was a lamb when it picked it): that clip is let go, or not begun.
  if (a.habits) {
    if (kind && a.idleOut >= 1 && !a.idleAsked && rateOf(kind, a.habits, true) <= 0) quit();
    if (a.idleNext > 0 && rateOf(IDLE_KINDS[a.idleNext - 1], a.habits, true) <= 0) a.idleNext = 0;
  }
  a.sleptT = s.asleep && kind === 'nap' ? a.sleptT + dt : 0;

  if (!kind) {
    a.idleEnd += dt;
    const wool = layersOn(s, look) >= 1;
    // (asleep in the sim with no clip on, put to sleep from outside: it lies down)
    if (s.asleep && !taken) beginIdle(a, s, m, 'nap', world, true);
    else if (a.idleAsk > 0) {
      // Asked for: it begins if the sheep is free, and is forgotten if not.
      if (!taken) beginIdle(a, s, m, IDLE_KINDS[a.idleAsk - 1], world, true);
      a.idleAsk = 0;
    } else if (!taken && s.stateT > look.stateBlend && a.gaze.x < 0.1 && a.grewT > 1 && a.shiverT > 2 && a.idleEnd >= m.idleRest) {
      // Of its own accord: after its wait, counted in standing time.
      a.idleWait -= dt * idleRate(a.habits ?? m, wool);
      if (a.idleWait <= 0) {
        // It picks one, and does it at the first moment it fits (it will stand long enough, the
        // way is clear): picking anew each time one did not fit would favour the short ones. One
        // that has not fitted for IDLE_PATIENCE s of standing is forgotten.
        if (a.idleNext === 0) {
          const pick = idlePick(a.habits ?? m, wool, chance(s.bodySeed, 31 + a.idles));
          a.idleNext = pick ? IDLE_KINDS.indexOf(pick) + 1 : 0;
          a.idleNextT = 0;
        }
        const next = a.idleNext > 0 ? IDLE_KINDS[a.idleNext - 1] : null;
        a.idleNextT += dt;
        const begun = next !== null && (next !== 'shake' || wool) && beginIdle(a, s, m, next, world, false);
        if (begun || next === null || a.idleNextT > IDLE_PATIENCE) {
          a.idleWait = 0.6 + 0.8 * chance(s.bodySeed, 67 + a.idles);
          a.idleNext = 0;
          a.idles++;
        }
      }
    }
    kind = idleOf(a);
    if (!kind && a.restless > 0 && romp(a, s, m, dt, world)) kind = idleOf(a);
  }

  if (kind && a.idlePlan) {
    const was = a.idleT;
    a.idleT += dt;
    const plan = a.idlePlan;
    if (a.idleOut >= 1) {
      for (const e of plan.events) {
        if (!(e.t >= was && e.t < a.idleT)) continue;
        const left = Number.isFinite(plan.total) ? plan.total - e.t : 0;
        if (e.what === 'dash') {
          if (!world?.dash(s.id, e.far * s.scale, e.time, e.power, left)) quit();
          else a.runPhase = 0;
        } else if (e.what === 'hop') {
          if (!world?.dash(s.id, e.far * s.scale, e.time, 1, left)) {
            // The way is not clear any more: no more bounds. Before the first: no clip at all.
            if (e.t <= plan.events[0].t) quit();
            else a.idleT = plan.puzzleAt;
            break;
          }
        } else if (e.what === 'land' || e.what === 'kick') {
          a.squash.v += (e.what === 'kick' ? 1 : -1) * kickFor(e.depth, look.landSpring, look.landDamping);
          a.thumps++;
        } else if (e.what === 'sleep' && !world?.sleep(s.id)) quit();
      }
    }
    if (a.idleT >= plan.total) kind = endIdle(a);
  }

  // Every part follows what the clip asks for; one that is let go, or over, is followed back to nothing.
  const playing = kind !== null && a.idleOut >= 1;
  const to = playing ? idleAim(kind!, a.idleT, a.rompLook ?? m, a.idleDir, aim, a.idleCount) : still;
  const fade = kind ? smooth01(a.idleOut) : 0;
  const waking = !playing && a.idleParts[LIE].x > 0.05 && !s.held;
  const w = playing ? to.w : waking ? WAKE_SPRING : QUIT_SPRING;
  const z = playing ? to.z : waking ? 0.6 : 1;
  const placed = a.placed;
  if (placed) {
    // A clip of the things on the meadow: the same parts, the same springs.
    to.to.fill(0);
    to.to[HEAD] = 1;
    to.to[PITCH] = placed.pitch;
    to.to[DOWN] = placed.headDown;
    to.to[YAW] = placed.headTurn;
    to.to[EAR_L] = to.to[EAR_R] = placed.ears;
    to.to[TUCK] = placed.tuck;
    to.to[WIDE] = placed.wide;
  }
  for (let i = 0; i < IDLE_PARTS; i++) spring(a.idleParts[i], to.to[i], i === HEAD ? 24 : w, i === HEAD ? 1 : z, dt);
  if (kind) idleAim(kind, a.idleT, a.rompLook ?? m, a.idleDir, aim, a.idleCount);
  a.idleHop = kind ? aim.hop * fade : 0;
  a.idleSway = kind ? aim.sway * fade : 0;
  a.idleRoll = kind ? aim.roll * fade : 0;
  a.idleYaw = kind ? aim.yaw * fade : 0;
  a.idleSize = kind ? aim.size * fade : 0;
  a.idleTall = kind ? aim.tall * fade : 0;
  a.idleShut = kind !== null && aim.shut && fade > 0.5;
  if (placed) {
    a.idleSway = placed.sway;
    a.idleRoll = placed.roll;
    a.idleShut = placed.shut;
    // (the parts are as they were left: `still` is shared)
    to.to.fill(0);
  }
  // The gallop's legs go round with the ground covered.
  if (a.idleParts[RUN].x > 1e-3) a.runPhase = (a.runPhase + Math.min(RUN_RATE * dt, (TAU * ground) / Math.max(m.dashStride * s.scale, 1e-3))) % TAU;
}

/** Off on a dash or a few bounds from whatever it does (strolling, grazing, standing), when its time has come and there is room for it. True when it began. */
function romp(a: SheepAnim, s: Readonly<Sheep>, m: Look2, dt: number, world?: IdleWorld): boolean {
  const h = a.habits;
  if (!h || !world?.stand || s.held || s.asleep || s.command || s.state === 'Jump' || a.gaze.x > 0.1 || a.joyT < m.joyTime || a.shiverT < 2) return false;
  const dash = rateOf('dash', h, true);
  const bound = rateOf('bound', h, true);
  if (!(dash + bound > 0)) return false;
  a.rompWait -= dt * (dash + bound) * a.restless;
  if (a.rompWait > 0) return false;
  const kind: IdleKind = chance(s.bodySeed, 211 + a.idleBegun) * (dash + bound) < dash ? 'dash' : 'bound';
  // All of it, or as much of it as there is room for.
  for (const k of ROMP) {
    const cut: Look2 = kind === 'dash' ? { ...m, dashFar: k * m.dashFar, dashTime: Math.sqrt(k) * m.dashTime } : { ...m, boundHops: Math.max(1, Math.round(k * m.boundHops)) };
    if (!world.dashClear(s.id, idlePlan(kind, cut).far * s.scale)) continue;
    if (!world.stand(s.id, idlePlan(kind, cut).need + 0.2)) break;
    a.rompLook = cut;
    if (!beginIdle(a, s, cut, kind, world, true)) break;
    a.idleAsked = false;
    a.rompWait = 0.6 + 0.8 * chance(s.bodySeed, 231 + a.idleBegun);
    return true;
  }
  // (no room now: it looks again in a moment)
  a.rompLook = null;
  a.rompWait = 0.25 * (dash + bound) * a.restless;
  return false;
}

function endIdle(a: SheepAnim): null {
  a.rompLook = null;
  a.idle = 0;
  a.idleOut = 1;
  a.idleEnd = 0;
  a.idlePlan = null;
  return null;
}

/** Begin a clip, if it fits: the sheep will stand long enough for it, and where it would go the way is clear. `asked`: from outside (it need not fit the standing). */
function beginIdle(a: SheepAnim, s: Readonly<Sheep>, m: Look2, kind: IdleKind, world: IdleWorld | undefined, asked: boolean): boolean {
  const count = rearKicks(m, chance(s.bodySeed, 131 + a.idleBegun));
  const plan = idlePlan(kind, m, count);
  if (!asked && s.stateDur - s.stateT < plan.need) return false;
  if ((plan.far > 0 || kind === 'nap') && !world) return false;
  if (plan.far > 0 && !world!.dashClear(s.id, plan.far * s.scale)) return false;
  a.idle = IDLE_KINDS.indexOf(kind) + 1;
  a.idleT = 0;
  a.idleOut = 1;
  a.idlePlan = plan;
  a.idleAsked = asked;
  a.idleCount = count;
  a.idleBegun++;
  // It looks to the side we see it from first, more often than not (the map is looked at from +z).
  const to = Math.cos(s.heading + 1) > Math.cos(s.heading - 1) ? 1 : -1;
  a.idleDir = chance(s.bodySeed, 101 + a.idles) < m.awayToUs ? to : -to;
  return true;
}

/**
 * From 0 to 1 with a spring's overshoot: biggest, 1 + about `over`, `peak` of the way through,
 * under 1 once after it, 1 at the end and after.
 */
export function springTo(u: number, over: number, peak = 0.4): number {
  if (!(u > 0)) return 0;
  if (u >= 1) return 1;
  const k = Math.max(peak, 1e-3);
  return 1 - Math.cos((Math.PI * u) / k) * Math.exp((Math.log(Math.max(over, 1e-3)) / k) * u) * (1 - u * u);
}

/** What the second sheep's head does t seconds after a tug (tune sheepMotion). */
export interface Chew {
  /** 0 = down in the grass .. 1 = up, chewing (past 1 while it rears). */
  up: number;
  /** 0 .. 1: thrown back by the snap (held a moment at 1). */
  rear: number;
  /** 0 .. 1: the nod of a chew. */
  nod: number;
  /** Eyes shut (chewing). */
  shut: boolean;
}

/**
 * The grass snaps and the head flies up: over snapRise s to past its place by snapOver, held
 * there snapHold s (the beat you see), settled by snapTime. It chews there, a nod every chewBeat
 * s, as many whole nods as fit before chewUntil; then it goes back down over lowerTime s, slowly
 * at first. Nothing before a tug or after all that.
 */
export function chewAt(t: number, m: Look2, out: Chew = { up: 0, rear: 0, nod: 0, shut: false }): Chew {
  out.up = 0;
  out.rear = 0;
  out.nod = 0;
  out.shut = false;
  if (!(t >= 0) || t >= m.chewUntil + m.lowerTime) return out;
  if (t < m.chewUntil) {
    const rise = Math.max(m.snapRise, 1e-3);
    const u = Math.min(1, t / rise);
    out.rear = t < rise ? 1 - (1 - u) * (1 - u) : 1 - smooth01((t - rise - m.snapHold) / Math.max(m.snapTime - rise - m.snapHold, 1e-3));
    out.up = (t < rise ? 1 - (1 - u) * (1 - u) : 1) + m.snapOver * out.rear;
    const beats = (t - m.snapTime) / Math.max(m.chewBeat, 1e-3);
    if (beats >= 0 && beats < Math.floor((m.chewUntil - m.snapTime) / Math.max(m.chewBeat, 1e-3) + 1e-6)) out.nod = Math.sin(Math.PI * (beats - Math.floor(beats))) ** 2;
    out.shut = t >= m.snapTime;
  } else {
    const u = (t - m.chewUntil) / Math.max(m.lowerTime, 1e-3);
    out.up = 1 - smooth01(u ** 1.6);
  }
  return out;
}

/** 0 .. 1 .. 0 over `time` s with a flat top: up over `rise` s, down over the last `fall` s. */
export function holdAt(t: number, time: number, rise: number, fall: number): number {
  if (!(t >= 0) || !(t < time)) return 0;
  return Math.min(smooth01(t / Math.max(rise, 1e-3)), smooth01((time - t) / Math.max(fall, 1e-3)));
}

/**
 * A blink by the sheep's own clock (as nowAndThen): shut fast, over the first third of `time`,
 * and open slowly.
 */
export function blinkAt(clock: number, gap: number, time: number, seed: number): number {
  const v = nowAndThen(clock, gap, time * 2, seed);
  if (!(v > 0)) return 0;
  // nowAndThen is sin(pi u) over twice the time: its first half is u = 0 .. 1 of the blink.
  const u = Math.asin(Math.min(1, v)) / (Math.PI / 2);
  return u >= 1 ? 0 : u < 1 / 3 ? u * 3 : 1 - ((u - 1 / 3) / (2 / 3)) ** 2;
}

/** 0 .. 1 .. 0 over `time` s (the ears of a pleased sheep, a wink of a star). */
export function bumpAt(t: number, time: number): number {
  return t >= 0 && t < time && time > 0 ? Math.sin((Math.PI * t) / time) : 0;
}

const chew: Chew = { up: 0, rear: 0, nod: 0, shut: false };

/** A hop of the second sheep's walk, t seconds in: 0 .. 1 .. 0 off the ground over the first hopAir of hopTime, then 0 .. 1 .. 0 down on its feet. */
export function hopAt(t: number, m: Pick<Look2, 'hopTime' | 'hopAir'>, out: { air: number; land: number } = { air: 0, land: 0 }): { air: number; land: number } {
  out.air = 0;
  out.land = 0;
  if (!(t >= 0) || !(t < m.hopTime)) return out;
  const air = m.hopTime * m.hopAir;
  if (t < air) {
    const u = t / air;
    out.air = 4 * u * (1 - u);
  } else out.land = Math.sin((Math.PI * (t - air)) / Math.max(m.hopTime - air, 1e-3));
  return out;
}

const hop = { air: 0, land: 0 };
/** The hop a sheep is in, as it began (SheepAnim.hopLen / hopAirLen). */
const hopNow = { hopTime: 0, hopAir: 0 };

/** A hop on the spot, t seconds in: 0 .. 1 .. 0 over `time` s, as a thrown thing rises and falls. */
export function hopArc(t: number, time: number): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  const u = t / time;
  return 4 * u * (1 - u);
}

/** The swell of a coat that has just grown a layer goes back under its size by this share of how far it went past it (the spring of springTo). */
const GROW_OVER = 0.3;

/**
 * A count of layers as drawn, moved to a whole number: up one per `up` s, down one per `down` s
 * (a few at once go together in that time).
 */
export function towards(x: number, to: number, up: number, down: number, dt: number): number {
  if (x < to) return Math.min(to, x + (Math.max(1, to - x) * dt) / Math.max(up, 1e-3));
  if (x > to) return Math.max(to, x - (Math.max(1, x - to) * dt) / Math.max(down, 1e-3));
  return x;
}

/**
 * Something a sheep does once in a while, by its own clock: 0, with one bump up to 1 and back
 * (`time` s long) somewhere in every `gap` s, at a moment picked from `seed`. gap or time 0 = never.
 */
export function nowAndThen(clock: number, gap: number, time: number, seed: number): number {
  if (!(gap > time) || !(time > 0) || !(clock >= 0)) return 0;
  const slot = Math.floor(clock / gap);
  let h = (Math.imul(slot + 1, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const t = clock - slot * gap - (h / 4294967296) * (gap - time);
  return t >= 0 && t < time ? Math.sin((Math.PI * t) / time) : 0;
}

/** The hop of a sheep just shorn (the second sheep), 0 .. 1: up and down once over `time` s. */
export function freshHopAt(t: number, time: number): number {
  return t >= 0 && t < time && time > 0 ? Math.sin((Math.PI * t) / time) : 0;
}

/** How much smaller than the body's growth a head is drawn, for a sheep of size `scale` (1 up to scale 1). */
export function headShare(scale: number, keep: number): number {
  return scale > 1 ? scale ** -keep : 1;
}

/**
 * The tug's shape at t seconds after the bite: one bump, up and back down over `time`, 0
 * outside it. It is done before the next bite (sheep.grazeBite later), so the head is still at
 * its lowest on every bite.
 */
export function tugAt(t: number, time: number): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  return Math.sin((Math.PI * t) / time);
}

/**
 * The body on a tug, -1 .. 1 (positive: leaning forward): it pitches into the bite, swings back
 * past rest once, smaller, and is still again after `time` s. Our pop, slowed to fit: sin(w t)
 * * decay^2 with one and a quarter swings in `time`.
 */
export function tugRockAt(t: number, time: number): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  const d = 1 - t / time;
  return Math.sin(((2.5 * Math.PI) / time) * t) * d * d;
}

/**
 * 0 .. 1: the tug's extra dip, as the nod's (biteDip): down over the nibbleDown s before a bite
 * that is to be a tug (tugGap since the last one), deepest on it, back up over nibbleUp s.
 */
export function tugDipAt(s: Readonly<Sheep>, a: Readonly<SheepAnim>, look: SheepLook): number {
  const ease = (t: number, span: number): number => (span > 0 && t >= 0 && t < span ? 0.5 + 0.5 * Math.cos((Math.PI * t) / span) : 0);
  const next = nextBiteIn(s);
  const before = a.tugT + next >= look.tugGap ? ease(next, look.nibbleDown) : 0;
  return Math.max(before, ease(a.tugT, look.nibbleUp));
}

/** 0 .. 1: the second sheep's head pushing into the grass over the tugPushTime s before the bite that will be a tug (its last before a step). */
export function tugPushAt(s: Readonly<Sheep>, m: Look2): number {
  const next = nextBiteIn(s);
  return s.nibbles <= 1 && next < m.tugPushTime && m.tugPushTime > 0 ? 0.5 + 0.5 * Math.cos((Math.PI * next) / m.tugPushTime) : 0;
}

/**
 * 0 on the ground .. 1 in mid-air: how far the legs are pulled up and the body pitched. Rises
 * over TUCK_TIME after take-off; comes back down over the last REACH_TIME before the ground (from
 * the height and the falling speed), so the feet are down again when the sheep lands.
 */
export function airborne(s: Readonly<Sheep>, a: Readonly<SheepAnim>): number {
  if (s.state !== 'Jump' || s.y <= 0) return 0;
  const up = smooth01(a.jumpT / TUCK_TIME);
  return s.vy < 0 ? Math.min(up, smooth01(s.y / -s.vy / REACH_TIME)) : up;
}

// ---------------------------------------------------------------------------------------------
// Legs.

export interface LegStep {
  /** Where the foot is, ahead of (+) or behind (-) its place under the hip, metres. */
  along: number;
  /** How far the foot is off the ground, metres. */
  lift: number;
  /** Length of a whole stride at this speed, metres (for a sheep of scale 1). */
  stride: number;
  /** 0 while the foot is down, else how much of its forward swing is done (0 .. 1, eased). */
  swung: number;
}

/**
 * One leg of a sheep that walks at a steady speed, from the leg cycle alone. Diagonal legs
 * share a phase; the other pair is half a cycle on. For half the cycle the foot is down and
 * travels backwards under the body at a steady rate, as fast as the body goes forward (a full
 * cycle covers one stride of ground), so it does not slide; for the other half it swings
 * forward again, lifted. A sheep that stands (speed below settleSpeed) has its feet under its
 * hips: along = lift = 0.
 * This is where a sheep's legs start (createAnim); from then on stepAnim moves each foot.
 */
export function legStep(leg: number, gait: number, speed: number, look: SheepLook, out: LegStep = { along: 0, lift: 0, stride: 0, swung: 0 }): LegStep {
  const weight = smooth01(Math.abs(speed) / look.settleSpeed);
  const share = strideShare(speed, look);
  const stride = (TAU / Math.max(look.strideRate, 1e-6)) * share;
  out.stride = stride;
  const turn = (gait + LEGS[leg].half * Math.PI) / TAU;
  const u = turn - Math.floor(turn);
  if (u < 0.5) {
    out.along = weight * stride * (0.25 - u) + 0; // + 0: never -0
    out.lift = 0;
    out.swung = 0;
  } else {
    const v = (u - 0.5) * 2;
    out.swung = 0.5 - 0.5 * Math.cos(Math.PI * v);
    out.along = weight * stride * (-0.25 + 0.5 * out.swung) + 0;
    out.lift = weight * look.stepLift * share * Math.sin(Math.PI * v);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The pose.

export interface LegPose {
  /** Top of the leg (inside the wool) and the foot, model space. */
  hip: [number, number, number];
  foot: [number, number, number];
}

export interface SheepPose {
  /** Root: where the sheep is in the world, its facing and size. `y` is the sim's jump height. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  /** Wool: height of its middle, pitch (positive = nose down) then roll, and the scale of its geometry. */
  bodyY: number;
  bodyPitch: number;
  bodyRoll: number;
  bodySx: number;
  bodySy: number;
  bodySz: number;
  flip: boolean;
  /** Head: its middle, turned by yaw (positive = towards +x) then pitched (positive = muzzle down). */
  headX: number;
  headY: number;
  headZ: number;
  headYaw: number;
  headPitch: number;
  legs: [LegPose, LegPose, LegPose, LegPose];
  /**
   * The whole sheep tilted about a point `pivotY` above its root (model space, before scale): first
   * about x (`swingX`, positive = the bottom goes back), then about z (`swingZ`, positive = the
   * bottom goes to +x). Hanging from the hand the point is the top of the wool; standing, the ground.
   */
  pivotY: number;
  swingX: number;
  swingZ: number;
  /** The skin under the wool: scale of its geometry (made at the wool's size) along x, y, z. */
  skinSx: number;
  skinSy: number;
  skinSz: number;
  /**
   * The second sheep only. `wool`: the fleece as drawn, share of full. `coat`: its layers of wool
   * as drawn (between two whole numbers one is growing or going), `swell`: metres more of coat
   * for the moment.
   * `headSize`: the head's size against the body's. `blink` 0 open .. 1 shut. `earL`, `earR`:
   * each ear flicked up by this many radians. `fresh`: seconds since it was shorn (-1: it was not).
   * `wide`: the eyes' size (1 = as built).
   */
  swell: number;
  wide: number;
  wool: number;
  coat: number;
  headSize: number;
  blink: number;
  earL: number;
  earR: number;
  fresh: number;
}

export function makePose(): SheepPose {
  const leg = (): LegPose => ({ hip: [0, 0, 0], foot: [0, 0, 0] });
  return {
    x: 0, y: 0, z: 0, yaw: 0, scale: 1,
    bodyY: 0, bodyPitch: 0, bodyRoll: 0, bodySx: 1, bodySy: 1, bodySz: 1, flip: false,
    headX: 0, headY: 0, headZ: 0, headYaw: 0, headPitch: 0,
    legs: [leg(), leg(), leg(), leg()],
    pivotY: 0, swingX: 0, swingZ: 0, skinSx: 1, skinSy: 1, skinSz: 1,
    wool: 1, coat: 0, headSize: 1, blink: 0, earL: 0, earR: 0, fresh: -1, swell: 0, wide: 1,
  };
}

/** How far out the second sheep's head is held for the coat it wears, metres: tune sheepLook2.headOut0 .. headOut6, evenly between two layers (one is growing or going). */
export function headOutAt(v2: Look2, coat: number): number {
  const by = [v2.headOut0, v2.headOut1, v2.headOut2, v2.headOut3, v2.headOut4, v2.headOut5, v2.headOut6];
  const at = clamp(coat, 0, by.length - 1);
  const k = Math.min(by.length - 2, Math.floor(at));
  return lerp(by[k], by[k + 1], at - k);
}

/** Size of the wool as drawn, share of its full size, for wool share w (0 .. 1). */
export function woolSize(w: number, look: SheepLook): number {
  const f = clamp(w, 0, 1) ** look.wool.curve;
  const size = lerp(look.wool.bare, 1 + look.wool.fluff, f);
  // Mode rich: more than a full fleece, a bigger sheep.
  return look.rich && w > 1 ? size * Math.min(w, RICH_SHARE_MAX) ** look.richSwell : size;
}

/**
 * Where every part of the sheep is right now. Same sheep, same anim, same look: same pose.
 * Rotation of the body: roll about z first, then pitch about x (mesh.ts does the same).
 */
export function sheepPose(s: Readonly<Sheep>, a: Readonly<SheepAnim>, look: SheepLook, shape: SheepShape, out: SheepPose = makePose()): SheepPose {
  const hh = shape.halfHeight;
  const h = look.hold;
  const dangle = clamp(a.dangle.x, 0, 1);
  const v2 = look.v2;
  // (The second sheep in a hop of its walk: legs pulled up as in a jump, for as long as it is off the ground.)
  const hopTuck = v2 && a.hopT >= 0 && a.hopT < a.hopAirLen ? Math.sin((Math.PI * a.hopT) / a.hopAirLen) ** 0.5 * a.hopBig : 0;
  // ... or in the hop a clicked sheep makes once it is down again (only with tune sheepMotion.tapHop:
  // as it is, being thrown up by the click is its one hop, and its feet stay down after it).
  const tap = v2 && v2.tapHop > 0 ? hopArc(a.tapT, v2.tapHopTime) : 0;
  // (The second sheep's idle clips: the parts of the pose they move, src/sheep/idle.ts.)
  const idle = v2 ? a.idleParts : null;
  const part = (i: number): number => (idle ? idle[i].x : 0);
  const tuck = Math.max(hopTuck, tap > 0 ? tap ** 0.5 : 0, clamp(part(TUCK), 0, 1));
  const air = Math.max(airborne(s, a), dangle, tuck);
  const walking = (v2 ? clamp(a.walk, 0, 1) : smooth01(Math.abs(s.speed) / look.settleSpeed)) * (1 - air) * (v2 && a.hopT >= 0 ? 0 : 1);
  const graze = clamp(a.graze.x, 0, 1);
  const cue = clamp(a.cue.x, 0, 1);
  const bounce = popAt(a.popT, a.popTime, a.popTurn, a.popScale);

  out.x = s.x;
  out.y = s.y + a.lift;
  out.z = s.z;
  out.yaw = s.heading;
  out.scale = Math.max(a.grow.x, 1e-3) * bounce.scale * (1 + (holdSizeOf(a, h, dangle) - 1) * (1 - clamp(a.holdFade, 0, 1))) * (v2 ? 1 + a.idleSize : 1) * (a.placed ? (a.placed.show ? Math.max(a.placed.size, 1e-3) : 1e-4) : 1);

  // Wool: squashed or stretched keeping its volume, a breath on top, sinking on its legs when squashed.
  const ripe = a.ripe;
  // (A pat presses it down under the hand, and it springs back up.)
  const pat = patOf(a);
  const squash = clamp(a.squash.x + Math.min(0, a.squeeze) - RIPE_SQUASH * ripe + (a.placed ? a.placed.squash : 0) - (pat !== 0 ? h.patSquash * pat : 0), -0.6, 0.6);
  // The second sheep between tugs: head up, chewing (nothing of it unless it grazes).
  if (v2 && graze > 0) chewAt(a.tugT, v2, chew);
  else chew.up = chew.rear = chew.nod = 0;
  // ... and its walk: a hop (nothing of it while it stands).
  if (v2) {
    hopNow.hopTime = a.hopLen;
    hopNow.hopAir = a.hopAirLen / Math.max(a.hopLen, 1e-6);
    hopAt(a.hopT, hopNow, hop);
  }
  else hop.air = hop.land = 0;
  const hopping = v2 ? hop.air * a.hopBig : 0;
  // A new layer of wool on a grazing sheep: its head comes up before the coat swells, stays up a moment, and goes back down.
  const grown = v2 ? Math.max(a.leadT < Infinity ? smooth01(a.leadT / Math.max(v2.growLead, 1e-3)) : 0, a.grewT < v2.growHold + v2.lowerTime ? 1 - smooth01(clamp((a.grewT - v2.growHold) / Math.max(v2.lowerTime, 1e-3), 0, 1) ** 1.6) : 0) : 0;
  // (Up for one, up for the other, or part way for both: the two never cross with a kink.)
  const chewUp = Math.min(1, chew.up);
  const headUp = chewUp + (1 - chewUp) * grown + (chew.up - chewUp);
  const chewing = v2 && graze > 0 && chew.shut;
  const lie = clamp(part(LIE), 0, 1);
  const sy = 1 + squash + look.breath * Math.sin(TAU * look.breathRate * a.clock) - (v2 ? v2.chewBob * graze * chew.nod - part(TALL) - a.idleTall + v2.napSquash * lie : 0);
  const sxz = 1 / Math.sqrt(sy);
  // (Lying down it is on the ground, all but.)
  const clear = look.clear * clamp(1 + look.squashDip * squash, 0.2, 1.5) * (v2 ? 1 - v2.napDrop * lie : 1);
  const bob = -look.walkBob * walking * Math.cos(2 * a.gait);
  const rise = Math.max(look.jumpSpeed, 1e-6);
  const tug = graze * tugAt(a.tugT, look.tugTime);
  // Hops of all kinds lift the second sheep: shorn, a new layer of wool, the snap of the grass,
  // pleased, its walk. Two at once are one hop, the higher (they do not add up); none in the hand.
  if (v2) {
    out.y +=
      Math.max(a.grow.x, 1e-3) *
      (Math.max(
        v2.freshHop * freshHopAt(a.shiverT - v2.freshWait, v2.freshTime) * (1 - dangle),
        a.tapT < v2.joyTime ? 0 : v2.joyHop * bumpAt(a.joyT, 0.24),
        v2.growHop * bumpAt(a.grewT, v2.growHopTime),
        v2.snapHop * graze * chew.rear,
        v2.contentHop * bumpAt(a.content, v2.contentTime * 0.5),
        v2.tapHop * tap,
        a.idleHop,
      ) +
        v2.hopHeight * a.hopRise * hopping);
  }
  const pitch = (v2 ? graze * (v2.grazeLean * (1 - Math.min(1, headUp)) - v2.snapRear * chew.rear) + v2.hopLean * hopping + v2.walkRock * walking * Math.sin(2 * a.gait) : look.grazeLean * graze) + look.tugLean * graze * tugRockAt(a.tugT, look.tugRock) - look.jumpPitch * (1 - dangle) * airborne(s, a) * clamp(s.vy / rise, -1, 1) + part(PITCH);
  const roll = a.roll.x + look.walkSway * walking * Math.sin(a.gait) + (v2 ? a.idleRoll : 0);
  // Wool share -> size; the skin inside is never bigger than it. The wool keeps its middle where
  // it is, so with less of it more of the legs shows. "Let go here and we merge" swells it.
  // (The second sheep's wool keeps its size: its coat is thicker or thinner. Only wool past a full fleece swells it.)
  const wool = (v2 ? (look.rich && a.wool.x > 1 ? Math.min(a.wool.x, RICH_SHARE_MAX) ** look.richSwell : 1) : woolSize(a.wool.x, look)) * (1 + h.hoverSwell * cue);
  const body = v2 ? 1 : Math.max(wool, look.wool.skinSize);
  out.bodyY = clear + hh * sy + bob - (v2 ? v2.grazeDip * graze * (1 - Math.min(1, headUp)) : 0) + part(LIFT);
  out.bodyPitch = pitch;
  out.bodyRoll = roll;
  // (A clip makes it longer, and thinner by as much.)
  const long = 1 + part(LONG) + (a.placed?.long ?? 0);
  const thin = 1 / Math.sqrt(Math.max(long, 0.2));
  out.bodySx = shape.mx * sxz * wool * thin;
  out.bodySy = shape.my * sy * wool * thin;
  out.bodySz = shape.mz * sxz * wool * long;
  out.skinSx = shape.mx * sxz * (v2 ? 1 : look.wool.skinSize);
  out.skinSy = shape.my * sy * (v2 ? 1 : look.wool.skinSize);
  out.skinSz = shape.mz * sxz * (v2 ? 1 : look.wool.skinLength);
  out.flip = shape.flip;
  out.wool = a.wool.x;
  out.coat = v2 ? a.coat : 0;
  out.headSize = v2 ? headShare(a.grow.x, v2.headKeep) * look.head : 1;
  // Pleased: eyes shut in a smile. Shy, just shorn: shut too. A shake in the hand: shut tight. In the hand: wide.
  const joy = v2 ? a.joy : 0;
  const shy = v2 ? holdAt(a.shiverT - v2.freshWait, v2.shyTime, 0.12, 0.3) : 0;
  const wince = v2 !== null && a.winceT < v2.winceTime;
  out.blink = v2 ? (chewing || wince || joy > 0.3 || shy > 0.3 || a.idleShut ? 1 : dangle > 0.5 ? 0 : blinkAt(a.clock, v2.blinkGap, v2.blinkTime, s.bodySeed)) : 0;
  out.wide = v2 ? (1 + (v2.wideEyes - 1) * dangle) * (1 + part(WIDE)) * look.eyes : 1;
  const pleased = v2 ? v2.contentEars * bumpAt(a.content, v2.contentTime) + v2.joyEars * joy - 0.5 * shy : 0;
  // (ears: a flick now and then, both up when pleased, flying up in a hop and flapping down on the landing)
  const flap = v2 ? pleased + v2.hopEars * (hopping - hop.land * a.hopBig) : 0;
  out.earL = v2 ? v2.earFlick * nowAndThen(a.clock, v2.earGap, v2.earTime, s.bodySeed ^ 0x51ed) + flap + part(EAR_L) : 0;
  out.earR = v2 ? v2.earFlick * nowAndThen(a.clock, v2.earGap * 1.37, v2.earTime, s.bodySeed ^ 0x2f6b) + flap + part(EAR_R) : 0;
  // In the hand its head, ears and legs trail behind it (src/sheep/hold-head.ts; nothing otherwise).
  const trail = h.headLag > 0 ? holdTrailOf(a) : undefined;
  if (trail && v2) {
    out.earL += trail.earL;
    out.earR += trail.earR;
  }
  // Braking on its face (src/sheep/skid.ts): tipped nose down about its middle, it is lifted so
  // that its chin, skidChin of its widths in front of the middle, stays on the ground and does not
  // go into it; eyes shut tight, ears thrown back up.
  const skid = skidOf(a);
  if (skid) {
    // (Sitting, braking on its rump: tipped nose up, lifted so that its rump, skidRump of its widths behind the middle, stays on the ground; eyes wide open.)
    const tip = Math.abs(a.swingX.x);
    out.y += Math.max(0, (skid.sit ? h.skidRump : h.skidChin) * 2 * shape.halfWidth * Math.sin(tip) - (look.clear + hh) * (1 - Math.cos(tip))) * out.scale;
    // (lying flat after the slide: its belly on the ground)
    if (skid.low) out.y -= look.clear * 0.9 * clamp(skid.low, 0, 1) * out.scale;
    if (v2) {
      if (skid.sit) {
        out.blink = 0;
        out.wide *= 1 + 0.25 * clamp(skid.face, 0, 1);
      } else if (skid.face > 0.5) out.blink = 1;
      out.earL += h.skidEars * skid.face;
      out.earR += h.skidEars * skid.face;
    }
  }
  // Under a pat: eyes shut, ears pressed down.
  if (pat !== 0 && v2) {
    if (pat > 0.5) out.blink = 1;
    out.earL -= h.patEars * pat;
    out.earR -= h.patEars * pat;
  }
  out.fresh = v2 && Number.isFinite(a.shiverT) ? a.shiverT : -1;
  out.swell = v2 ? a.swell : 0;

  // The whole sheep tilts: hanging from the hand about the top of its wool, on the ground about
  // its feet (a pop rocks it; the moment its last wool comes off it shudders once).
  const shiver = v2 ? 0 : shiverAt(a.shiverT, look.wool.shiverTime, look.wool.shiver, look.wool.shiverRate);
  // (Rolling after a fling: about the middle of its body.)
  out.pivotY = rollOf(a) ? look.clear + hh : lerp(0, look.clear + 2 * hh, dangle);
  out.swingX = a.swingX.x;
  out.swingZ = a.swingZ.x + bounce.turn + shiver + (v2 ? a.idleSway + (ripe > 0 ? RIPE_SHAKE * ripe * Math.sin(RIPE_RATE * a.clock) : 0) : 0);

  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  /** A point of the wool (given from its middle) after roll and pitch, into `to`. */
  const onBody = (x: number, y: number, z: number, to: [number, number, number]): void => {
    const y1 = x * sr + y * cr;
    to[0] = x * cr - y * sr;
    to[1] = out.bodyY + y1 * cp - z * sp;
    to[2] = y1 * sp + z * cp;
  };

  // Legs. Standing: the foot is on the ground under the hip's resting place, wherever the body
  // leans. In the air: it hangs from the hip, pulled up, front legs forward and back legs back.
  const restLeg = look.clear + hh * (1 + look.hipHeight);
  // Jumping the legs are pulled up; hanging from the hand they dangle at full length.
  // (A sheep that was only clicked is thrown up and comes down: that is a jump, legs pulled up.)
  const limp = v2 ? dangle * (1 - clamp(a.pull, 0, 1)) : dangle;
  const hang = restLeg * (1 - look.jumpTuck * (1 - limp));
  const cos = Math.cos(s.heading);
  const sin = Math.sin(s.heading);
  const scale = Math.max(s.scale, 1e-6);
  for (let i = 0; i < 4; i++) {
    const leg = out.legs[i];
    const hx = restX(i, look, shape);
    const hz = restZ(i, look, shape);
    onBody(hx, look.hipHeight * hh * sy, hz, leg.hip);
    // The remembered place of the foot on the map, back in model space.
    const step = a.legs[i];
    const dx = (step.x - s.x) / scale;
    const dz = (step.z - s.z) / scale;
    let fx = dx * cos - dz * sin - hx;
    let fz = dx * sin + dz * cos - hz;
    const far = Math.hypot(fx, fz);
    if (far > MAX_REACH) {
      fx *= MAX_REACH / far;
      fz *= MAX_REACH / far;
    }
    // Kicking in the hand: the legs paddle, diagonal pairs against each other, a few times.
    const kicking = a.kickT < h.kicks / Math.max(h.kickRate, 1e-6) ? 1 - a.kickT * h.kickRate / Math.max(h.kicks, 1) : 0;
    const paddle = kicking > 0 ? h.kick * kicking * limp * Math.sin(TAU * h.kickRate * a.kickT + LEGS[i].half * Math.PI) : 0;
    const splay = LEGS[i].end * look.jumpSplay + paddle;
    // On the ground: where the foot stands. (A clip of the second sheep slides it forward, gallops
    // it, hind pair against front pair, or folds it under a sheep that lies down.)
    let gx = hx + fx;
    let gy = step.lift;
    let gz = hz + fz;
    if (idle && v2) {
      gz += part(LEGS[i].end > 0 ? FRONT : HIND);
      const run = clamp(part(RUN), 0, 1);
      if (run > 0) {
        const at = a.runPhase + (LEGS[i].end > 0 ? 0 : 2.5) + LEGS[i].side * 0.3;
        gx = lerp(gx, hx, run);
        gy = lerp(gy, 0.5 * v2.dashLegs * (0.5 + 0.5 * Math.cos(at)) ** 2, run);
        gz = lerp(gz, hz + v2.dashLegs * Math.sin(at), run);
      }
      if (lie > 0) {
        gx = lerp(gx, 0.75 * leg.hip[0], lie);
        gy *= 1 - lie;
        gz = lerp(gz, leg.hip[2] + (LEGS[i].end > 0 ? 0.16 : 0.05), lie);
      }
    }
    leg.foot[0] = lerp(gx, leg.hip[0], air);
    leg.foot[1] = lerp(gy, leg.hip[1] - hang * Math.cos(splay), air);
    leg.foot[2] = lerp(gz, leg.hip[2] + hang * Math.sin(splay), air);
    if (skid && (skid.sit ? LEGS[i].end < 0 : LEGS[i].end > 0)) {
      // Braking on its face: the front legs lie out in front of it along the ground (the body is tipped nose down by swingX).
      // (Sitting, on its rump: its hind legs do, the body tipped nose up.)
      const tip = a.swingX.x;
      leg.foot[0] = lerp(leg.foot[0], leg.hip[0], skid.reach);
      leg.foot[1] = lerp(leg.foot[1], leg.hip[1] + hang * Math.sin(tip), skid.reach);
      leg.foot[2] = lerp(leg.foot[2], leg.hip[2] + hang * Math.cos(tip), skid.reach);
    }
    if (trail) {
      // (hanging legs only: a foot on the ground stays where it stands)
      // ... swung as a leg of the same length: out to the side, the foot comes up
      const ox = trail.legX * 2 * shape.halfWidth * air;
      const oz = trail.legZ * 2 * shape.halfWidth * air;
      const out2 = Math.min(ox * ox + oz * oz, 0.81 * hang * hang);
      leg.foot[0] += ox;
      leg.foot[1] += hang - Math.sqrt(hang * hang - out2);
      leg.foot[2] += oz;
    }
    // Rearing up, the second sheep's front feet are off the ground with the rest of it on it:
    // held out of its wool before it, at rearPaw from straight out of its belly, and kicked
    // further out and forward (rearKick, rearKickLong times as long).
    const paw = v2 && LEGS[i].end > 0 ? clamp(part(PAW), 0, 1) : 0;
    if (v2 && paw > 0) {
      const kick = clamp(part(KICK), 0, 1.3);
      const at = lerp(v2.rearPaw, v2.rearKick, kick) - pitch;
      const far = restLeg * lerp(1, v2.rearKickLong, kick);
      leg.foot[0] = lerp(leg.foot[0], leg.hip[0], paw);
      leg.foot[1] = lerp(leg.foot[1], leg.hip[1] - far * Math.cos(at), paw);
      leg.foot[2] = lerp(leg.foot[2], leg.hip[2] + far * Math.sin(at), paw);
    }
  }

  // Head: swings about the neck, a point inside the front of the wool.
  const neck: [number, number, number] = [0, 0, 0];
  // The neck sits in the body as it is now: further in on a shorn sheep.
  // (The second sheep's head comes up out of the grass to chew: `low` is how far down it is.)
  const lifted = v2 ? v2.chewUp * headUp : 0;
  const low = graze * (1 - lifted);
  onBody(0, lerp(look.neckHeight, look.grazeNeck, Math.max(low, clamp(part(NECK), 0, 1))) * hh * sy * Math.min(1, body), look.neckForward * shape.front * Math.min(1, body) * long, neck);
  // Held it lifts its head (headDown < 0); the sheep below a carried one looks up.
  // (A sheep that lies asleep does not look up.)
  const up = glanceAt(a.glanceT, look.glanceTime) * (v2 ? 1 - clamp(a.idleParts[LIE].x, 0, 1) : 1);
  // The second sheep's head does one thing at a time: pleased, shy or looking up, it does not nod
  // at the grass or with its steps; up to chew or for a new layer, it does not nod with its steps.
  const taken = Math.max(joy, shy, up);
  // ... and in an idle clip it is the clip's (one of those lets the clip go: its parts are followed back, they are not cut off).
  const own = clamp(part(HEAD), 0, 1);
  const raised = graze * Math.min(1, headUp);
  const nod = v2
    ? graze * ((look.nibble * a.nib + v2.tugPush * a.push) * (1 - Math.min(1, headUp)) * (1 - taken) + v2.chewNod * chew.nod * (1 - taken) - v2.chewChin * Math.min(1, headUp)) +
      v2.hopNod * hop.land * a.hopBig +
      v2.walkNod * walking * (0.5 - 0.5 * Math.cos(2 * a.gait)) * (1 - Math.max(taken, raised))
    : look.nibble * graze * biteDip(s, look) + look.tugDip * graze * a.tugDip - look.tugLift * tug;
  const down = lerp(look.headPitch, look.grazePitch, low) + nod + h.headDown * dangle - h.hoverHead * cue - look.glanceUp * up + (v2 ? v2.shyDown * shy - v2.joyUp * joy + part(DOWN) : 0) + (trail ? trail.pitch : 0) + (pat !== 0 ? h.patHead * pat : 0);
  // (Braking on its face the head lies level on the ground, whatever the body's tip: skidHead more nose down than level.)
  // (Sitting it looks straight ahead, chin a little up.)
  const faceDown = skid ? lerp(down, (skid.sit ? -h.skidHead : h.skidHead) - a.swingX.x - look.headTilt, clamp(skid.face, 0, 1)) : down;
  // (The thicker the second sheep's coat, the further out its head is held, so its face and ears
  // stay clear of it: always by headOut0 .. headOut6, one for each layer of wool it wears, and by
  // headClear more while a clip turns it or lays it down; or as far as the thing that has it says.)
  const thick = v2 ? clamp(a.coat / fullLayers(look), 0, 1) : 0;
  // Hanging tipped nose down, the head is drawn in against the wool (seen from above, a gap opens between them otherwise).
  const hug = h.headLag > 0 && dangle > 0 && !rollOf(a) ? h.headHug * Math.max(0, Math.sin(a.swingX.x)) * dangle * 2 * shape.halfWidth : 0;
  const clearOf = v2 ? (a.headOut ?? headOutAt(v2, a.coat)) * (1 - low) + thick * v2.headClear * clamp(part(OUT), 0, 1) : 0;
  // (The coat is as thick as the body is big, a merged sheep's head is smaller than that: what clears the coat is not shrunk with the head.)
  const reach = (lerp(look.neckLength, look.grazeReach, low) + part(REACH)) * out.headSize * (v2 ? 1 - v2.chewTuck * graze * Math.min(1, headUp) : 1) + clearOf + (trail ? trail.reach * 2 * shape.halfWidth : 0) - hug - (skid && !skid.sit ? h.skidTuck * clamp(skid.face, 0, 1) * 2 * shape.halfWidth : 0);
  const pt = h.protestTime;
  // (With grab.headLag on it does not shake its head in the hand: the head trails behind the hand instead.)
  const noShake = pt > 0 && a.protestT < pt && !(h.headLag > 0) ? h.protest * (1 - a.protestT / pt) * Math.sin(TAU * PROTEST_RATE * a.protestT) : 0;
  // (The second sheep's head turns to the pointer while it looks at it.)
  const gaze = v2 ? clamp(a.gaze.x, 0, 1) : 0;
  const yaw = (a.headYaw.x * (1 - gaze) + (v2 ? a.gazeAim.x * gaze : 0)) * (1 - own) + (v2 ? part(YAW) + a.idleYaw : 0) + noShake + a.glanceYaw * up + (trail ? trail.yaw : 0);
  out.headYaw = yaw;
  out.headPitch = faceDown + look.headTilt;
  out.headX = neck[0] + reach * Math.sin(yaw) * Math.cos(faceDown);
  out.headZ = neck[2] + reach * Math.cos(yaw) * Math.cos(faceDown);
  // The muzzle never goes into the ground (root y = 0 is the ground while the sheep stands).
  // (Grazing, the second sheep's muzzle goes down into the grass: the head's box is let that much lower. The muzzle is narrower than the box.)
  const tip = ((look.headLength / 2) * Math.max(0, Math.sin(out.headPitch)) + look.headHeight / 2 * Math.abs(Math.cos(out.headPitch))) * out.headSize - (v2 ? v2.grazeSink * low : 0);
  // (The second sheep's comes to rest on it softly and leaves it softly: a hard stop there shows as a kink each time the head comes up out of the grass.)
  const headY = neck[1] - reach * Math.sin(faceDown);
  out.headY = v2 ? 0.5 * (headY + tip + Math.hypot(headY - tip, v2.muzzleSoft)) : Math.max(headY, tip);
  return out;
}

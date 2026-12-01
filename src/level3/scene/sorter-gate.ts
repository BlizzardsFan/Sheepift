// Where the wool and the cans part: a fat square plate the belt runs on to, with one way off it to
// the back (the wool store's) and one to the front (the can store's), and one fat arm on it,
// hinged at the far side, that swings across to shut the way a thing must not take; the thing
// slides along the arm and round to the other. The shapes, where a thing goes on the plate, and
// how the arm moves in time (plain numbers; nothing here reads the line's rules).
import type { BufferGeometry } from 'three';
import { backOut } from '../../hud/juice';
import { band, block, post } from './shapes';

/** Which way a thing leaves the plate: wool to the back (-z), cans to the front (+z). */
export type GateKind = 'wool' | 'cans';

export interface GatePlan {
  /** The plate's middle (where the goods part), how long its sides are, how high its top (the belts' top). */
  x: number;
  z: number;
  plate: number;
  top: number;
  /** The arm's hinge (on the plate's far side, on its middle line). */
  hinge: { x: number; z: number };
  /** The arm: from the hinge's middle to its tip, across, high, and how far it stands off the plate. */
  arm: { long: number; wide: number; high: number; lift: number };
  /** How far it swings either way from pointing straight at the belt it is fed from (radians). */
  swing: number;
}

/** The gate where the goods part at (x, z), fed from -x, its plate `plate` m square with its top at `top`. */
export function gatePlanOf(x: number, z: number, plate: number, top: number): GatePlan {
  const hinge = { x: x + plate / 2 - 0.45, z };
  // (as long as takes its tip to 0.36 m from the plate's near edge when it points straight back along the belt)
  const long = hinge.x - (x - plate / 2) - 0.1;
  // (swung so far, its tip is 0.4 m in from the plate's side: across the way off the plate on that side)
  const swing = Math.asin(Math.min(0.99, (plate / 2 - 0.41) / long));
  return { x, z, plate, top, hinge, arm: { long, wide: 0.7, high: 0.55, lift: 0.04 }, swing };
}

/** The turn (three.js rotation.y of the arm, which lies along -x from its hinge) that shuts the way a thing of `kind` must not take: for wool the tip goes to the front, for cans to the back. */
export function gateSide(g: GatePlan, kind: GateKind): number {
  return kind === 'wool' ? g.swing : -g.swing;
}

/** Where the arm's tip is on the map, turned by `turn`. */
export function armTip(g: GatePlan, turn: number): { x: number; z: number } {
  // (a turn about the up axis takes -x to (-cos, +sin))
  return { x: g.hinge.x - Math.cos(turn) * g.arm.long, z: g.hinge.z + Math.sin(turn) * g.arm.long };
}

/** The plate: one fat block from the ground to the belts' top, its middle at the origin. */
export function plateShape(g: GatePlan): BufferGeometry {
  return block(g.plate, g.top, g.plate, 0.5);
}

/** The hinge's knob, its foot at the origin (it stands on the plate's top). */
export function knobShape(): BufferGeometry {
  return post(0.5, 0.78);
}

/** The arm: a fat sausage along -x from its hinge at the origin, its underside `lift` over the ground of its own frame (the plate's top). */
export function armShape(g: GatePlan): BufferGeometry {
  const a = g.arm;
  return band({
    points: [
      [0, 0],
      [-(a.long - a.wide / 2), 0],
    ],
    half: a.wide / 2,
    y0: a.lift,
    y1: a.lift + a.high,
    round: Math.min(a.wide, a.high) * 0.45,
    ends: 'round',
  });
}

/** The four short kerbs that flank the two ways off the plate (on the plate's top, at its back and front edges): each from one map point to another, and which store's colour it has. */
export function gateLips(g: GatePlan, mouth: number, long = 0.8): { from: [number, number]; to: [number, number]; kind: GateKind }[] {
  const out: { from: [number, number]; to: [number, number]; kind: GateKind }[] = [];
  for (const kind of ['wool', 'cans'] as const) {
    const way = kind === 'wool' ? -1 : 1;
    const edge = g.z + (way * g.plate) / 2;
    for (const side of [-1, 1]) {
      const x = g.x + (side * mouth) / 2;
      out.push({ from: [x, edge - way * long], to: [x, edge - way * 0.13], kind });
    }
  }
  return out;
}

/**
 * The way a thing of `kind` takes over the plate, as map points: on at the middle of the near
 * edge, straight on till it meets the arm, along the arm's slant, and off at the middle of its
 * own edge. `half` is half the thing's width (it meets the arm's side, not its middle line).
 */
export function plateWay(g: GatePlan, kind: GateKind, half = 0.6): { x: number; z: number }[] {
  const way = kind === 'wool' ? -1 : 1;
  const turn = gateSide(g, kind);
  // the arm's line from its hinge, on the side the thing is: off it by half the arm and half the thing
  const off = g.arm.wide / 2 + half;
  // (along the arm from the hinge: (-cos, +sin); to the thing's side of it: away from the tip's side)
  const ax = -Math.cos(turn);
  const az = Math.sin(turn);
  // the point on that line with z = the plate's middle line: where a thing going straight on meets it
  // (the line: hinge + t (ax, az) + off (nx, nz), the normal towards the open side)
  const nx = -Math.abs(az);
  const nz = way * Math.cos(turn);
  const t = (0 - off * nz) / az;
  const meet = { x: g.hinge.x + t * ax + off * nx, z: g.z };
  // then along the arm towards its hinge, till it is nearly level with the way off (a short slide:
  // the sooner it is off the arm, the more room the arm has to swing for the next thing)
  const slideTo = g.x - 0.2;
  const k = (slideTo - meet.x) / -ax;
  const slid = { x: slideTo, z: meet.z - k * az };
  return [{ x: g.x - g.plate / 2, z: g.z }, meet, slid, { x: g.x, z: g.z + (way * g.plate) / 2 }];
}

/** How long a way of map points is, metres. */
export function wayLength(way: readonly { x: number; z: number }[]): number {
  let n = 0;
  for (let i = 1; i < way.length; i++) n += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
  return n;
}

/** The spot a share `u` (0 .. 1) of the way along a way of map points. */
export function alongWay(way: readonly { x: number; z: number }[], u: number): { x: number; z: number } {
  let left = Math.max(0, Math.min(1, u)) * wayLength(way);
  for (let i = 1; i < way.length; i++) {
    const len = Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
    if (left <= len || i === way.length - 1) {
      const k = len > 0 ? Math.min(1, left / len) : 0;
      return { x: way[i - 1].x + (way[i].x - way[i - 1].x) * k, z: way[i - 1].z + (way[i].z - way[i - 1].z) * k };
    }
    left -= len;
  }
  return { ...way[way.length - 1] };
}

/** How the arm moves in time (seconds, radians): first values. */
export interface GateBeat {
  /** A swing from one side to the other takes so long, going past its end by `over` (the back-out curve's own measure) and coming back. */
  flip: number;
  over: number;
  /** Then it shakes so far either way, less and less, for so long (two swings). */
  shake: number;
  shakeFor: number;
  /** A thing meeting it pushes it so far on in `giveIn` s, and it comes back in `giveBack` s; it swells so much (a share of its thickness) over `swellFor` s. */
  give: number;
  giveIn: number;
  giveBack: number;
  swell: number;
  swellFor: number;
}

export const GATE_BEAT: GateBeat = { flip: 0.12, over: 1.4, shake: 0.05, shakeFor: 0.18, give: 0.05, giveIn: 0.06, giveBack: 0.1, swell: 0.06, swellFor: 0.12 };

/** How long a swing takes when only `room` seconds are left before the next thing meets the arm: never longer than the beat's own, never under 0.05 s. */
export function flipTime(room: number, beat: GateBeat = GATE_BEAT): number {
  return Math.max(0.05, Math.min(beat.flip, room));
}

/**
 * The arm now: its turn and how fat it is (1 = as built). It began to swing from `from` to `to`
 * `since` seconds ago, a swing of `flip` seconds; a thing met it `met` seconds ago (Infinity: none).
 */
export function gateTurn(from: number, to: number, since: number, met: number, flip: number, beat: GateBeat = GATE_BEAT): { turn: number; fat: number } {
  const u = flip > 0 ? Math.max(0, Math.min(1, since / flip)) : 1;
  let turn = from + (to - from) * backOut(u, beat.over);
  const way = Math.sign(to - from);
  const after = since - flip;
  if (way !== 0 && after > 0 && after < beat.shakeFor) {
    const k = after / beat.shakeFor;
    turn += way * beat.shake * Math.sin(k * Math.PI * 4) * (1 - k);
  }
  let fat = 1;
  if (met >= 0 && Number.isFinite(met)) {
    // (pushed further the way it is turned, then back)
    const push = met < beat.giveIn ? met / beat.giveIn : Math.max(0, 1 - (met - beat.giveIn) / beat.giveBack);
    turn += Math.sign(to || 1) * beat.give * push;
    if (met < beat.swellFor) fat = 1 + beat.swell * Math.sin((met / beat.swellFor) * Math.PI);
  }
  return { turn, fat };
}

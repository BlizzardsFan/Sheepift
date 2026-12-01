// Where each line's claw is (plain numbers, no three.js): a crane on a post at the line's start
// (layout.lines[i].claw). Its arm turns from over the lambs' trough to over the line's first tray;
// a runner goes along the arm and lets the hand down on a cord. Whoever draws the claw and whoever
// draws the lamb it holds both ask this, so the two stay together.
//
// The claw's round is one move of ./acts/timeline.ts (tune level3actClaw, channels in
// ./acts/claw-tracks.ts), `u` 0 .. 1: from lifted over the trough with a lamb in hand, the runner in
// close, it turns over to the first tray with the runner going out over it, lets the lamb down,
// lets go, winds up, turns back round to over its next lamb, lets the hand down into the heap,
// shuts on the lamb and lifts it. The pose is a plain function of `u` and of where its next lamb
// is (`aim`); how `u` goes along with the rules is ./acts/claw-cycle.ts, and the rest (following
// the lamb, the hand swinging from the runner) ./claw-rig.ts.
//
// Where the rules take a lamb (clawPick) keeps the arm's old reach: the trough is passed where the
// circle the runner makes over the first tray crosses it (the crossing in front of the line,
// towards the camera, where it is seen); if it does not reach, the nearest it gets.
import type { Tune } from '../config/tune';
import { CLAW_LIFTS } from './acts/claw-tracks';
import { LIFTS, lift, liftOf } from './acts/curves';
import type { LiftName } from './acts/curves';
import { actsOf, eased } from './acts/timeline';
import type { Acts } from './acts/timeline';
import { routeAt } from './layout';
import type { Level3Layout, Pt } from './layout';

/**
 * The claw model's own sizes (metres, measured on it as the file has it; ./machines/claw.ts
 * measures them again as it loads it): the underside of the arm, where the runner hangs the cord,
 * over the ground; and the fingertips under the top of the hand, where the cord meets it.
 */
export const CLAW_MODEL = { armY: 3.36, tipDrop: 1.49 };

/** The claw's heights and reaches (tune level3claw.*, level3actClaw.*) and its move. */
export interface ClawNumbers {
  /** The fingertips down in the heap where it shuts on a lamb, metres over the ground. */
  low: number;
  /** Its fingertips as it lets its lamb go over the first tray; as it waits with one over the trough. */
  lay: number;
  wait: number;
  /** The cord wound up as short as it goes, metres. */
  cordTop: number;
  /** How much higher the whole claw stands than its model has it. */
  postLift: number;
  /** How far the hand springs up as it lets go, metres. */
  bob: number;
  /** How far the cord gives as a lamb's weight comes onto it, metres. */
  sagBy: number;
  /** The runner, metres from the post along the arm: in close; never nearer, never further; over a lamb, never nearer than aimMin. */
  trolleyIn: number;
  trolleyMin: number;
  trolleyMax: number;
  aimMin: number;
  /** Over a lamb its arm no more than this round from where the rules take them, radians. */
  aimSpread: number;
  /** How long its round is, seconds (the beats that rise with a lift are timed in these). */
  roundTime: number;
  /** What is left of a lift's swing past its beat's end is gone this much of the round later. */
  liftFade: number;
  lifts: Readonly<Record<LiftName, { w: number; z: number }>>;
  acts: Acts;
}

export function clawNumbers(tune: Tune): ClawNumbers {
  const g = (k: string): number => tune.get(`level3actClaw.${k}` as 'level3actClaw.bobBy');
  return {
    low: tune.get('level3claw.low'),
    lay: g('layHigh'),
    wait: g('waitHigh'),
    cordTop: g('cordTop'),
    postLift: g('postLift'),
    bob: g('bobBy'),
    sagBy: g('sagBy'),
    trolleyIn: g('trolleyIn'),
    trolleyMin: g('trolleyMin'),
    trolleyMax: g('trolleyMax'),
    aimMin: g('aimMin'),
    aimSpread: g('aimSpread'),
    roundTime: g('roundTime'),
    liftFade: g('liftFade'),
    lifts: Object.fromEntries(LIFTS.map((k) => [k, liftOf(tune, k)])) as Record<LiftName, { w: number; z: number }>,
    acts: actsOf(tune),
  };
}

/** Where the runner hangs the cord, metres over the ground (the arm's underside). */
export function clawHangY(n: ClawNumbers): number {
  return CLAW_MODEL.armY + n.postLift;
}

/** The cord that has the fingertips `y` metres up (never shorter than it winds up to). */
export function clawCordFor(n: ClawNumbers, y: number): number {
  return Math.max(n.cordTop, clawHangY(n) - CLAW_MODEL.tipDrop - y);
}

/** The fingertips with the cord wound up as short as it goes: as high as they go, as it turns over. */
export function clawHigh(n: ClawNumbers): number {
  return clawHangY(n) - n.cordTop - CLAW_MODEL.tipDrop;
}

/**
 * A channel of the claw's round at `u`: as ./acts/timeline.ts sample, but a beat named in
 * CLAW_LIFTS rises with its lift, `roundTime` seconds to the round, from where it starts until the
 * channel's next beat (so it settles past its own end, with no jump); what is left of its swing
 * past its end dies away by `liftFade` of the round later, so it stands still there.
 */
export function clawAt(n: ClawNumbers, channel: string, u: number): number {
  const t = n.acts.get('claw').tracks[channel];
  if (!t) return 0;
  let v = t.rest;
  for (const b of t.beats) {
    if (u <= b.from) break;
    const name = CLAW_LIFTS[b.name];
    const fade = (w: number): number => {
      const x = Math.max(0, Math.min(1, w));
      return 1 - x * x * (3 - 2 * x);
    };
    const k = name
      ? 1 + (lift((u - b.from) * n.roundTime, n.lifts[name].w, n.lifts[name].z) - 1) * (u <= b.to ? 1 : fade((u - b.to) / Math.max(1e-6, n.liftFade)))
      : eased(b.ease, b.to > b.from ? (u - b.from) / (b.to - b.from) : 1);
    v = v + (b.value - v) * k;
  }
  return v;
}

/** Where the claw of a line takes its lambs out of the trough. */
export function clawPick(layout: Level3Layout, line: number): Pt {
  const l = layout.lines[line];
  const pivot = l.claw;
  const tray = routeAt(l.belt, 0);
  const r = Math.hypot(tray.x - pivot.x, tray.z - pivot.z);
  const { from, to } = layout.trough;
  // the trough's middle line: from + k (to - from); the tip's circle crosses it where |p - pivot| = r
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const fx = from.x - pivot.x;
  const fz = from.z - pivot.z;
  const a = dx * dx + dz * dz;
  if (!(a > 1e-9)) return { ...from };
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc >= 0) {
    const ks = [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)].filter((k) => k >= 0 && k <= 1);
    const pts = ks.map((k) => ({ x: from.x + dx * k, z: from.z + dz * k }));
    // (in front of the line, towards the camera: the larger z)
    pts.sort((p, q) => q.z - p.z);
    if (pts.length > 0) return pts[0];
  }
  // it does not reach: the point of its circle nearest the trough's middle line
  const k = Math.max(0, Math.min(1, -(fx * dx + fz * dz) / a));
  const nx = from.x + dx * k - pivot.x;
  const nz = from.z + dz * k - pivot.z;
  const d = Math.hypot(nx, nz) || 1;
  return { x: pivot.x + (nx / d) * r, z: pivot.z + (nz / d) * r };
}


/** The turn from a to b the short way round, as a number a + d (d in -pi .. pi). */
export function towards(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d;
}

/** Where the claw is over a lamb in the trough: its arm's turn and the runner, metres out along it. */
export interface ClawAim {
  turn: number;
  out: number;
}

/** The arm's turn over the first tray and how far out the tray is (the runner over it). */
function overTray(layout: Level3Layout, line: number): ClawAim {
  const l = layout.lines[line];
  const tray = routeAt(l.belt, 0);
  return { turn: Math.atan2(tray.x - l.claw.x, tray.z - l.claw.z), out: Math.hypot(tray.x - l.claw.x, tray.z - l.claw.z) };
}

/** Over where the rules take the lambs (clawPick): the turn there, the short way from over the tray. */
export function clawAimStill(layout: Level3Layout, line: number): ClawAim {
  const l = layout.lines[line];
  const tray = overTray(layout, line);
  const pick = clawPick(layout, line);
  return { turn: towards(tray.turn, Math.atan2(pick.x - l.claw.x, pick.z - l.claw.z)), out: Math.hypot(pick.x - l.claw.x, pick.z - l.claw.z) };
}

/** Over the point `p` (a lamb in the trough), as near as it gets: the runner aimMin .. trolleyMax out, the arm within aimSpread of over the pick. */
export function clawAimAt(layout: Level3Layout, line: number, p: Pt, n: ClawNumbers): ClawAim {
  const l = layout.lines[line];
  const still = clawAimStill(layout, line);
  const turn = towards(still.turn, Math.atan2(p.x - l.claw.x, p.z - l.claw.z));
  return {
    turn: Math.max(still.turn - n.aimSpread, Math.min(still.turn + n.aimSpread, turn)),
    out: Math.max(n.aimMin, Math.min(n.trolleyMax, Math.hypot(p.x - l.claw.x, p.z - l.claw.z))),
  };
}

export interface ClawPose {
  /** Where the arm turns (its post), on the map. */
  pivot: Pt;
  /** The arm's turn about the up axis (as three.js rotation.y: 0 points to +z, towards the camera). */
  turn: number;
  /** The runner, metres from the post along the arm. */
  reach: number;
  /** Where the runner hangs the cord: on the map, and y metres up. */
  hang: { x: number; y: number; z: number };
  /** The cord, metres from the runner to the top of the hand. */
  cord: number;
  /** The hand swung from the runner: along the arm (outwards: positive) and across it, radians (./claw-rig.ts; 0 here). */
  swing: { along: number; across: number };
  /** The arm nodding about the post's top, radians, up positive: tipped up as it gets ready to go down (the beat `perk`), and ./claw-rig.ts adds its nod as it lifts a lamb. */
  nod: number;
  /** The hand drawn long (over 0) or short and wide (below 0), keeping its volume (the channel `stretch`). */
  stretch: number;
  /** The hand turned on its cord, radians about the up axis (0: its lamb across the arm; clawHeldTurn, ./claw-rig.ts; 0 here). */
  handTurn: number;
  /** The fingertips, where a lamb hangs: on the map, and y metres up. */
  tip: { x: number; y: number; z: number };
  /** Its fingers: 0 shut .. 1 open (past 1: wider, as it lets go; under 0: a little past shut, squeezing the lamb it takes). */
  open: number;
  /** A lamb hangs from it now (it has shut on one in the trough and not let go of it yet). */
  holds: boolean;
  /** The lamb pressed as it is taken (0 .. 1 of pinchSquash); the heap pressed in round the hand (0 .. 1 of dentDeep). */
  pinch: number;
  dent: number;
  /** The lamb set down: its strap on (0 off .. 1 on). */
  strap: number;
  /** How much of the swing, and of its lamb's lag behind the fingertips, is left as it is let down (1 .. 0 as it lets go: clawSteady, held back by ./claw-rig.ts; 1 here). */
  steady: number;
}

/** Where in its round (`u`) the claw has a lamb: from when it shuts on one, through waiting with it, until it lets go. */
export function clawHolds(acts: Acts, u: number): boolean {
  const t = acts.get('claw').beats;
  return u >= t.pinch.from || u < t.release.from;
}

/** Where in its round it lets its lamb go over the tray: the moment the rules set the lamb in it. */
export function clawPut(acts: Acts): number {
  return acts.get('claw').beats.release.from;
}

/** a - b, the short way round (radians). */
export function turnApart(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** From heading `a` towards `b` the short way round, by `most` radians at the most. */
export function turnToward(a: number, b: number, most: number): number {
  const d = turnApart(b, a);
  return Math.abs(d) <= most ? a + d : a + Math.sign(d) * most;
}

/**
 * How far the hand is turned on its cord (radians, about the cord; 0: its lamb across the arm) at
 * `u` of the round. Carrying a lamb over, the lamb turns evenly, as seen from above, from the way it
 * faced over the trough (`from`: across the arm there) to the way its belt goes (`belt`), the hand
 * turning on its cord against the arm as it swings, so the lamb is let down already facing the belt
 * and never turns in a jump (`across`: across the arm now). Let go, the empty hand turns back as the
 * arm swings back.
 */
export function clawHeldTurn(acts: Acts, u: number, from: number, across: number, belt: number): number {
  const b = acts.get('claw').beats;
  if (u < b.over.from) return 0;
  if (u < b.lower.from) {
    const k = eased('inOut', (u - b.over.from) / Math.max(1e-6, b.lower.from - b.over.from));
    return turnApart(from + turnApart(belt, from) * k, across);
  }
  if (u < b.back.from) return turnApart(belt, across);
  if (u < b.back.to) return turnApart(belt, across) * (1 - eased('inOut', (u - b.back.from) / Math.max(1e-6, b.back.to - b.back.from)));
  return 0;
}

/**
 * How much of the hand's swing (and of its lamb's lag behind the fingertips) is let be at `u` of the
 * round: all of it but from when the arm is over the tray until it lets go (the lamb swinging, then
 * let down), where it dies away (eased) to none, so the lamb is let go over the middle of the tray.
 */
export function clawSteady(acts: Acts, u: number): number {
  const b = acts.get('claw').beats;
  // (and as it goes down into the trough for its next lamb, so its fingers come down round the
  // middle of that lamb, not a swing off it: none from the bottom until it has shut on it)
  if (u >= b.down.from && u < b.pinch.from) return 1 - eased('inOut', (u - b.down.from) / Math.max(1e-6, b.down.to - b.down.from));
  if (u < b.over.to || u > b.release.from) return 1;
  return 1 - eased('inOut', (u - b.over.to) / Math.max(1e-6, b.release.from - b.over.to));
}

/** Where in its round it waits open over the trough for its next lamb to be there. */
export function clawWaitsAt(acts: Acts): number {
  return acts.get('claw').beats.spread.from;
}

/** Where in its round it no longer follows its next lamb: from going down for it until it has let it go. */
export function clawAimLocked(acts: Acts, u: number): boolean {
  const t = acts.get('claw').beats;
  return u >= t.down.from || u < t.release.from;
}

/**
 * The claw of line `line` at `u` of its round (./acts/claw-cycle.ts says where that is), over its
 * next lamb at `aim` (none said: over where the rules take them).
 */
export function clawPose(layout: Level3Layout, line: number, u: number, n: ClawNumbers, aim?: ClawAim): ClawPose {
  const l = layout.lines[line];
  const pivot = { x: l.claw.x, z: l.claw.z };
  const tray = overTray(layout, line);
  const to = aim ?? clawAimStill(layout, line);
  const atPick = towards(tray.turn, to.turn);
  const at = (ch: string): number => clawAt(n, ch, u);
  // (wound a little further round than over the trough, away from the tray, before it turns over)
  const turn = tray.turn + (atPick - tray.turn) * at('turn') + Math.sign(atPick - tray.turn) * at('wind');
  // the runner: in close, out over the tray, and from there over the lamb
  const reach = Math.max(n.trolleyMin, Math.min(n.trolleyMax, n.trolleyIn + (tray.out - n.trolleyIn) * at('out') + (to.out - tray.out) * at('aim')));
  // the cord: as it waits with a lamb, wound up, let down over the tray or into the heap (let go,
  // the hand is lighter: it springs up a little and swings back, bobBy m at once; a lamb's weight
  // coming on, it gives sagBy m). Never shorter than it winds up to (winding up quickly it would go
  // past that: it stops there).
  const wait = clawCordFor(n, n.wait);
  const top = n.cordTop;
  const cord = Math.max(
    top,
    wait +
      (top - wait) * at('reel') +
      (clawCordFor(n, n.lay) - top) * at('lay') +
      (clawCordFor(n, n.low) - top) * at('dig') -
      n.bob * at('bob') +
      n.sagBy * at('sag'),
  );
  // (the arm tipped up about the post's top as it gets ready: the runner, and all under it, up with it)
  const nod = at('perk');
  const hx = pivot.x + Math.sin(turn) * reach;
  const hz = pivot.z + Math.cos(turn) * reach;
  const hy = clawHangY(n) + Math.sin(nod) * reach;
  return {
    pivot,
    turn,
    reach,
    hang: { x: hx, y: hy, z: hz },
    cord,
    swing: { along: 0, across: 0 },
    handTurn: 0,
    nod,
    stretch: at('stretch'),
    tip: { x: hx, y: hy - cord - CLAW_MODEL.tipDrop, z: hz },
    // (a little past shut as it squeezes the lamb, and back)
    open: Math.max(-0.3, Math.min(1.5, at('open'))),
    holds: clawHolds(n.acts, u),
    pinch: at('pinch'),
    dent: at('dent'),
    strap: at('strap'),
    steady: 1,
  };
}

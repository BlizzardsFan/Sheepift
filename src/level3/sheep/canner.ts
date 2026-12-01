// A bare sheep, and one going into the canning machine: how it looks (plain numbers, ./looks.ts
// calls it). Out from under the rollers it is seen again and shakes itself; on to the canning
// machine it goes in at its open end as big as it is, under the can's top, and is gone as it becomes cans.
import { doorAlong, revealAlong } from '../acts/along';
import { lift, liftOf } from '../acts/curves';
import { eased } from '../acts/timeline';
import type { Level3Sheep } from '../api';
import type { SheepLook, SheepNumbers } from './looks';

/** When each bare sheep was seen again out of the rollers (its id: the clock then). */
const seenAt = new Map<number, number>();

/**
 * A bare sheep (`dose`: its size from the dose); `working`: how far the machine it is in has got
 * with it (null: not working on it); `clock`: seconds, for its shake (0: none asked for).
 */
export function cannerLook(s: Readonly<Level3Sheep>, working: number | null, n: SheepNumbers, dose: number, clock = 0): SheepLook {
  const C = (k: string): number => n.acts.num('canner', k);
  const R = (k: string): number => n.acts.num('roller', k);
  const look: SheepLook = { grown: true, size: dose, layers: 0, swell: 0, squash: n.bareStretch, tint: null, plaster: false, scraps: false, nudge: 0, roll: 0, stuck: 1, lift: 0, shut: false, ripe: 0 };
  const door = doorAlong(s.line, C('doorAt'));
  // in the canning machine: drawn as on any stand (in under the can's top) till it becomes cans, at
  // the machine's pop beat; then not drawn
  const pop = n.acts.get('canner').beats.pop?.from ?? 1;
  if (s.in === 'canner' && (working === null || working >= pop)) {
    seenAt.delete(s.id);
    return { ...look, size: 0 };
  }
  const to = door - s.s;
  // how it takes the door coming, in place (and in there, as it went in)
  if (s.on === 'belt' && (s.in === null || s.in === 'canner')) {
    // (its ears droop as it shakes itself, out from under the rollers)
    const seen = seenAt.get(s.id);
    const shaken = seen === undefined ? 0 : smooth01((clock - seen) / Math.max(1e-3, R('shakeTime')));
    const r = doorReaction(s.id, to, shaken, n, clock);
    Object.assign(look, r.pose);
    look.squash += r.squash;
    look.shut = r.shut;
  }
  // seen again out from under the rollers: it shakes itself, once
  if (clock > 0 && s.on === 'belt' && s.in === null) {
    if (s.s < revealAlong(s.line, R('revealAt'))) seenAt.delete(s.id);
    else {
      if (!seenAt.has(s.id)) seenAt.set(s.id, clock);
      const t = clock - seenAt.get(s.id)!;
      const time = R('shakeTime');
      if (t >= 0 && t < time) look.roll = R('shakeBy') * (1 - t / time) ** 2 * Math.sin(2 * Math.PI * R('shakeRate') * t);
    }
  }
  return look;
}


/** 0 .. 1 eased in and out (smoothstep), clamped. */
const smooth01 = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};

/**
 * How much a bare sheep `to` m from the canning machine's door is taken up with it (0 .. 1): its idle
 * moves are that much less (./index.ts).
 */
export function doorHeld(to: number, n: SheepNumbers): number {
  const C = (k: string): number => n.acts.num('canner', k);
  return smooth01((C('seeFrom') - to) / Math.max(1e-3, C('seeIn')));
}

/** Each bare sheep near the door: when it was first seen near it, when it last stood still there, when it set off in (by its id). */
const atDoor = new Map<number, { seen: number; to: number; stood: number; off: number }>();

/**
 * How a bare sheep `to` m from the door takes it (tune level3actCanner.see* ...), `clock` s: its
 * ears droop as it shakes itself (`shaken`: 0 .. 1 of the way); it sees the open mouth, head up, ears
 * up, eyes wide, leaning back, and holds it while it waits on the stand before it; looks back the
 * camera's way every glanceEvery s; and as the belt takes it on from there it ducks, eyes shut, ears
 * flat, pressed, and goes in.
 */
function doorReaction(id: number, to: number, shaken: number, n: SheepNumbers, clock: number): { pose: { pitch: number; headDown: number; headTurn: number; ears: number; tuck: number; wide: number }; squash: number; shut: boolean } {
  const C = (k: string): number => n.acts.num('canner', k);
  const side = C('lookSide') < 0 ? -1 : 1;
  const pose = { pitch: 0, headDown: 0, headTurn: 0, ears: C('bareEars') * shaken, tuck: 0, wide: 0 };
  const see = doorHeld(to, n);
  // sees it: head up, ears up, eyes wide, leaning back, and holds it
  if (see > 0) {
    pose.headDown = C('seeDown') * see;
    pose.ears = pose.ears + (C('seeEars') - pose.ears) * see;
    pose.wide = C('seeWide') * see;
    pose.pitch = C('seeLean') * see;
  }
  let give = 0;
  if (clock > 0 && see > 0) {
    let o = atDoor.get(id);
    if (!o || to > o.to + 1e-6) o = { seen: clock, to, stood: Infinity, off: Infinity };
    // (standing still on the stand before the mouth; set off in once it has stood a while there)
    if (Math.abs(to - o.to) < 1e-6) o.stood = Math.min(o.stood, clock);
    else if (to < o.to && Number.isFinite(o.stood) && clock - o.stood > 0.3 && !Number.isFinite(o.off)) o.off = clock;
    else if (to < o.to && !Number.isFinite(o.off)) o.stood = Infinity;
    o.to = to;
    atDoor.set(id, o);
    // a look back the camera's way every glanceEvery s it is near the mouth
    const every = Math.max(0.1, C('glanceEvery'));
    const go = Math.max(1e-3, C('glanceGo'));
    const hold = C('glanceHold');
    const t = clock - o.seen - every * Math.floor((clock - o.seen) / every) - (every - 2 * go - hold);
    if (clock - o.seen >= every - 2 * go - hold && t >= 0) {
      const k = t < go ? smooth01(t / go) : t < go + hold ? 1 : 1 - smooth01((t - go - hold) / go);
      pose.headTurn = -side * C('glanceTurn') * k;
    }
    // the belt takes it on: it ducks and goes in
    if (Number.isFinite(o.off)) {
      const quick = liftOf(n.tune, 'quick');
      give = Math.min(1, lift(clock - o.off, quick.w, quick.z));
    }
  } else if (clock > 0) atDoor.delete(id);
  else {
    // (no clock asked for: by how far it has still to go)
    const over = Math.max(1e-3, C('giveOver'));
    give = to < over ? eased('out', Math.min(1, 1 - to / over)) : 0;
  }
  let squash = 0;
  if (give > 0) {
    pose.headTurn *= 1 - give;
    pose.headDown += (C('inDown') - pose.headDown) * give;
    pose.ears += (C('inEars') - pose.ears) * give;
    pose.wide *= 1 - give;
    pose.pitch *= 1 - give;
    squash = C('inSquash') * give;
  }
  return { pose, squash, shut: give > 0.3 };
}

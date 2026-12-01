// What happens in the ending between two of its seconds, as events (for the sound to come, and for
// the little puffs that go with them): the beats as they begin, and for each sheep its strap
// popping, its jump, its act begun, its coming out of a chimney; and each landing on the canning
// machine, each can that is sent off or lands. Plain numbers (tests/ending-events.test.ts): played at any speed, each comes
// once, in the step it falls in.
import type { EndingPlan } from './plan';
import { BEATS, beatTimes } from './timeline';
import type { TimelineNumbers } from './timeline';

export interface EndingEvent {
  /** stop, push, pop, jump, break, rise, tally, wind (the beats); for one sheep: pop, jump, act, chimney, foamPuff (`act` 1-3, which swell); thump (a landing on the canning machine); can (one sent off: `act` kick or pop) and land (one comes down). Said by the parts that keep their own time (index.ts `say`): strapLand, spark, rollerJerk, rollerCough, cannerCough, chimneyOff, chimneyLand, lights, chewSnap, spit, roll (`act` wool or cans), stamp (`sheep` = which ticket), button. */
  beat: string;
  /** The sheep it is (none: a beat of the whole). */
  sheep?: number;
  x?: number;
  y?: number;
  z?: number;
  act?: string;
}

/** How a part of the ending that keeps its own time (the machines, the straps, the numbers) says something happened. */
export type Say = (e: Omit<EndingEvent, 'y'>) => void;

/**
 * Everything that falls after `from` and up to `to` (seconds). The beat `stop` is at 0 and is not
 * in here (it comes with the start itself), nor `done` (it comes when the wind has shut).
 * `start(id)`: where a sheep stood when it began.
 */
export function eventsBetween(plan: EndingPlan, n: TimelineNumbers, start: (id: number) => { x: number; y: number; z: number } | undefined, from: number, to: number): EndingEvent[] {
  const out: EndingEvent[] = [];
  const within = (t: number): boolean => t > from && t <= to;
  const at = beatTimes(n);
  for (const b of BEATS) if (b !== 'stop' && b !== 'done' && within(at[b])) out.push({ beat: b });
  for (const s of plan.scripts) {
    const p = start(s.id);
    if (s.popAt !== null && within(s.popAt)) out.push({ beat: 'pop', sheep: s.id, x: p?.x, y: p?.y, z: p?.z });
    if (within(s.jumpAt)) out.push({ beat: 'jump', sheep: s.id, x: p?.x, z: p?.z, act: s.act });
    // (under the spray: it comes up in froth in three swells; act = which swell, the third makes it a great ball)
    if (s.foam) for (let k = 0; k < 3; k++) if (within(s.foam.from + (k * s.foam.time) / 3)) out.push({ beat: 'foamPuff', sheep: s.id, x: p?.x, z: p?.z, act: String(k + 1) });
    for (const leg of s.legs) {
      if (leg.kind === 'strike' || leg.kind === 'chew') for (const h of leg.hits ?? []) if (within(h)) out.push({ beat: 'act', sheep: s.id, x: leg.from.x, z: leg.from.z, act: s.act });
      if (leg.kind === 'popout' && within(leg.t0)) out.push({ beat: 'chimney', sheep: s.id, x: leg.from.x, y: leg.from.y, z: leg.from.z, act: 'out' });
    }
  }
  for (const t of plan.thumps) if (within(t)) out.push({ beat: 'thump' });
  for (const c of plan.cans) {
    c.segs.forEach((seg, k) => {
      // (sent off: the first piece of its way, and every piece after one that had stopped; down: where a thrown piece ends)
      const before = c.segs[k - 1];
      if (within(seg.t0) && (!before || before.roll)) out.push({ beat: 'can', x: seg.from.x, y: seg.from.y, z: seg.from.z, act: c.kind !== 'ball' && k === 0 ? 'pop' : 'kick' });
      if (!seg.roll && within(seg.t1)) out.push({ beat: 'land', x: seg.to.x, y: seg.to.y, z: seg.to.z });
    });
  }
  return out;
}

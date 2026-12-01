// Where each claw is in its round (`u` of the move level3actClaw), going along with the rules'.
//
// The rules (../rules.ts) give a claw a lamb as soon as it has none (`lines[i].claw.holding`) and,
// once the belts stand with its first tray empty, put that lamb in the tray at once. The picture
// keeps time of its own (level3actClaw.roundTime seconds a round, at every speed) and meets the
// rules at two points:
// - it waits lifted over the trough with its lamb (u 0) until the belts move, then turns over and
//   lets the lamb down so as to be over the first tray, ready to let go (`clawPut`), just as they
//   stop: when they move for less than that part of its round takes, it goes quicker;
// - it lets go the moment the rules have put the lamb in the tray (a lamb it never had in hand:
//   ../sheep draws it lying in the trough until the claw comes for it).
// The rest (up, back over the trough, down for the next) is at its own pace; it waits open over the
// trough (`clawWaitsAt`) until the rules have given it its next lamb, that lamb lies where it
// takes it (CLAW_READY) and the arm and runner are over it (CLAW_AIMED). Behind the rules (they
// have put its lamb, or the belts move again, before it got there) it goes catchUp times as fast.
//
// Plain numbers, no three.js. Both the claw (../machines) and the lamb on it (../sheep) read this,
// once a frame each; it moves on only when the line's clock has.
import type { Tune } from '../../config/tune';
import type { Level3State } from '../api';
import type { Acts } from './timeline';
import { clawPut, clawWaitsAt } from '../claw-path';

export interface ClawCycle {
  /** Where in its round, 0 .. 1. */
  u: number;
  /** The lamb it has in hand in the rules (null: none). */
  holding: number | null;
  /** The lamb drawn in its hand now (null: none): from shutting on it until letting it go. */
  hand: number | null;
  /** The lamb the rules have put in the tray that the claw is not done with in the picture (in its hand, or falling, until it is back over the trough) (null: none). */
  letting: number | null;
  /** What it waits for, if it waits: the belts to move (its lamb in hand), or its next lamb to be there. */
  waits: 'belts' | 'lamb' | null;
}

interface Run extends ClawCycle {
  /** The rules have put the lamb it is to let go (it lets go when it gets there). */
  put: boolean;
  /** The lamb it is going down for (null: not yet started down). */
  going: number | null;
  /** The lamb it let go last (for `letting` until it is back over the trough). */
  dropped: number | null;
}

/** How the claw's round is timed. */
export interface ClawTimes {
  /** Seconds a round (tune level3actClaw.roundTime). */
  roundTime: number;
  /** Seconds the belts take to move on one tray at the first speed (tune level3.shiftTime; times state.speed.pace). */
  shiftTime: number;
  /** How much quicker it goes behind the rules (tune level3actClaw.catchUp). */
  catchUp: number;
}

/** The claw's times as tune has them now. */
export function clawTimesOf(tune: Tune): ClawTimes {
  return { roundTime: tune.get('level3actClaw.roundTime'), shiftTime: tune.get('level3.shiftTime'), catchUp: tune.get('level3actClaw.catchUp') };
}

export interface ClawCycles {
  /** Every line's claw now (moving on by the line's clock since the last call). */
  of(state: Level3State, acts: Acts, times: ClawTimes): readonly ClawCycle[];
  /** Hold line `line`'s claw at `u` (the moves page), or let it go along with the rules again (null). */
  hold(line: number, u: number | null): void;
}

export function clawCycles(): ClawCycles {
  const runs: Run[] = [];
  let at = -1;
  const held = new Map<number, number>();

  return {
    hold(line, u) {
      if (u === null) held.delete(line);
      else held.set(line, u);
    },
    of(state, acts, times) {
      const dt = at < 0 ? 0 : Math.max(0, Math.min(0.25, state.time - at));
      const fresh = state.time !== at;
      at = state.time;
      const put = clawPut(acts);
      const gate = clawWaitsAt(acts);
      const pinch = acts.get('claw').beats.pinch.from;
      const own = 1 / Math.max(0.05, times.roundTime);
      const moving = state.beat.phase === 'move';
      // (seconds until the belts stop, while they move)
      const shift = Math.max(1e-3, times.shiftTime * state.speed.pace);
      const left = moving ? Math.max(0, (1 - state.beat.move) * shift) : 0;
      state.lines.forEach((l, li) => {
        const r = (runs[li] ??= { u: gate, holding: null, hand: null, letting: null, waits: 'lamb', put: false, going: null, dropped: null });
        const h = held.get(li);
        if (h !== undefined) {
          // (the moves page: where it is told; the lamb in hand up to letting it go)
          r.u = h;
          r.holding = l.claw.holding;
          r.letting = h >= put ? (state.sheep.find((s) => s.line === li && s.on === 'belt' && s.slot === 0)?.id ?? null) : null;
          r.hand = h < put ? r.holding : null;
          r.waits = null;
          return;
        }
        if (!fresh) return;
        const holding = l.built ? l.claw.holding : null;
        if (holding !== r.holding) {
          // the one it had is in the tray now (or the line is gone)
          if (r.holding !== null && l.built) {
            r.letting = r.holding;
            r.put = true;
          }
          r.holding = holding;
        }
        let du = dt * own;
        r.waits = null;
        if (r.u < put || (r.u === put && r.hand !== null)) {
          // carrying its lamb over to the tray
          if (r.u <= 0 && !r.put && (!moving || left > put / own)) {
            // lifted over the trough with it while the belts stand, or move with time yet: it sets
            // off so as to be over the tray as they stop
            r.u = 0;
            r.waits = 'belts';
            return;
          }
          if (r.u < put) {
            // (quicker if the belts move for less than this part takes; behind the rules, catchUp times)
            if (moving && left > 0) du = Math.max(du, ((put - r.u) * dt) / left);
            if (r.put) du *= times.catchUp;
            r.u = Math.min(put, r.u + du);
            if (r.u < put) return;
          }
          if (r.hand !== null && !r.put) {
            // over the tray, let down: it lets go when the rules set the lamb in it
            r.waits = 'belts';
            return;
          }
          // let go
          r.dropped = r.hand;
          r.hand = null;
          r.put = false;
          return;
        }
        const behind = r.put || moving;
        if (r.u < gate) {
          r.u = Math.min(gate, r.u + du * (behind ? times.catchUp : 1));
          if (r.u < gate) return;
        }
        if (r.letting !== null && r.letting === r.dropped) {
          // back over the trough: done with the one it let go
          r.letting = null;
          r.dropped = null;
        }
        if (r.going === null) {
          // waits open over the trough for its next lamb: one the rules have given it (or put in the
          // tray before it got it), lying where it takes it
          const next = r.put && r.letting !== null ? r.letting : r.holding;
          if (next === null || CLAW_READY.get(li) === false || CLAW_AIMED.get(li) === false) {
            r.u = gate;
            r.waits = 'lamb';
            return;
          }
          r.going = next;
        }
        r.u += du * (behind ? times.catchUp : 1);
        if (r.u >= pinch && r.hand === null) r.hand = r.going;
        if (r.u >= 1) {
          // lifted with it: the next round starts, waiting for the belts
          r.u = 0;
          r.going = null;
          r.waits = 'belts';
        }
      });
      return runs;
    },
  };
}

/**
 * Is the lamb each claw is to take at the spot where it takes it (line -> yes / no; none said: yes)?
 * The lambs (../sheep) say; a claw does not go down into the trough before its lamb is there.
 */
export const CLAW_READY = new Map<number, boolean>();

/**
 * Is each claw over the lamb it is to take (line -> yes / no; none said: yes)? ../claw-rig.ts says:
 * its arm and runner follow the lamb on a spring, and it does not go down before they are there.
 */
export const CLAW_AIMED = new Map<number, boolean>();

/** The one every part of the page reads (the claws and their lambs). */
export const CLAW_CYCLES = clawCycles();

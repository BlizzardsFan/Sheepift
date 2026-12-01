// How a sheep in the hand feels: the small bounce as it is picked up, and how far the hand's swing
// carries it on as it is let go. Kept out of anim.ts, which
// owns the springs; this only sets up what anim.ts already plays. No DOM and no three in here
// (tests/sheep-hold-feel.test.ts); src/sheep/grab.ts calls it.
import { pop } from './anim';
import type { SheepAnim, SheepLook } from './anim';

/**
 * Picked up: our bounce, scale only (no wobble of the body), `amount` times the merge pop's scale,
 * over `time` seconds. Nothing at amount 0.
 */
/** Our bounce's scale is at its biggest this share of its amount (early on: sin(50.8 t) (1 - t / time)^3 at its peak, for a quarter second). */
export const POP_PEAK = 0.7;

export function pickPop(a: SheepAnim, look: SheepLook, amount: number, time: number): void {
  if (!(amount > 0) || !(time > 0)) return;
  pop(a, look, amount);
  a.popTurn = 0;
  a.popTime = time;
}

export interface FlingParams {
  /** Below this speed (m/s) it comes down where it was let go. */
  from: number;
  /** Share of the speed above `from` that carries on. */
  carry: number;
  /** At most this many of its own widths. */
  most: number;
}

/**
 * Let go while moving: how far (x, z metres) it drifts on before it lands, falling for `fall`
 * seconds at speed (vx, vz) m/s, `width` metres wide. Easing out from its speed over the fall, it
 * goes half its speed times the fall; only the speed above `from` counts, so a sheep set down slowly
 * lands where it is, and never more than `most` widths. [0, 0] when it does not carry on.
 */
export function flingOffset(vx: number, vz: number, fall: number, width: number, p: FlingParams): [number, number] {
  const speed = Math.hypot(vx, vz);
  if (!(speed > p.from) || !(fall > 0) || !(p.carry > 0)) return [0, 0];
  const far = Math.min((speed - p.from) * p.carry * fall * 0.5, Math.max(0, p.most) * Math.max(width, 0));
  return Number.isFinite(far) && far > 0 ? [(vx / speed) * far, (vz / speed) * far] : [0, 0];
}

export interface RollParams {
  /** Below this speed at letting go (card widths a second on screen) it does not roll. */
  from: number;
  /** Own widths rolled for each card width a second above `from`. */
  per: number;
  /** At most this many of its own widths. */
  most: number;
  /** Turns for each own width rolled (at least one turn when it rolls at all). */
  turns: number;
  /** Seconds a turn takes. */
  turnTime: number;
  /** Height of the hops as it rolls, share of its width. */
  hop: number;
}

export interface RollPlan {
  /** How far it rolls, metres; 0 = it does not roll. */
  far: number;
  /** Whole turns (it ends upright). */
  turns: number;
  /** Seconds the roll takes. */
  time: number;
}

/** Flung fast (`speed` in card widths a second): how far it rolls once down, in how many turns, how long. */
export function rollPlan(speed: number, width: number, p: RollParams): RollPlan {
  if (!(speed > p.from) || !(width > 0) || !(p.per > 0) || !(p.most > 0)) return { far: 0, turns: 0, time: 0 };
  const far = Math.min((speed - p.from) * p.per, p.most) * width;
  return fitRoll(far, width, p);
}

/** The same roll cut short to `far` metres (something in the way): fewer turns, less time; at least one turn. */
export function fitRoll(far: number, width: number, p: RollParams): RollPlan {
  if (!(far > 1e-3) || !(width > 0)) return { far: 0, turns: 0, time: 0 };
  const turns = Math.max(1, Math.round((far / width) * p.turns));
  return { far, turns, time: turns * Math.max(p.turnTime, 0.05) };
}

/**
 * `u` (0 .. 1) of the way through a roll: how far along it is (metres, slowing down to a stop),
 * how far it has turned (radians, ending on whole turns, so upright) and how high it hops (metres:
 * two small hops a turn, lower and lower).
 */
export function rollAt(u: number, plan: RollPlan, width: number, p: RollParams): { along: number; turn: number; hop: number } {
  const k = Math.max(0, Math.min(1, u));
  const along = plan.far * (1 - (1 - k) * (1 - k));
  const turn = plan.far > 0 ? 2 * Math.PI * plan.turns * (along / plan.far) : 0;
  const hop = p.hop * width * Math.abs(Math.sin(2 * Math.PI * plan.turns * k)) * (1 - k);
  return { along, turn, hop };
}

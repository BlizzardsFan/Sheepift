// The first level's first steps: when each of its hints shows. Plain numbers, no three.js and no
// DOM (tests/guide-steps.test.ts).
//
// Three things to learn: press a sheep and keep the button down (a click only pats it), shake it
// while it is in the hand (wool comes off), and buy a card once there is wool enough. Each hint
// only comes when the player is stuck on its step, shows without stopping anything, and is gone
// for good the first time the player does the thing:
//
//   hold    a click that was only a pat: a ring at that sheep shows how far the press got, falls
//           back, and a hand presses there until the ring is full. From the second such click on a
//           word comes with it. Left alone for a while: a hand shows the whole of it on a sheep
//           (press, keep, lift, shake), over and over.
//   shake   a sheep in the hand that is not shaken: an arrow sways by it, later with a word.
//   buy     a card that can be paid for and is not: after a while a hand comes and presses it.

export type Step = 'hold' | 'shake' | 'buy';

/** Which words show: 'late' only once the hint without them has not been enough, 'never', 'first' with the very first hint. */
export type Words = 'late' | 'never' | 'first';

export interface StepsTiming {
  /** Seconds after the start before the hand may show the whole of it by itself. */
  first: number;
  /** ...and seconds the mouse button must have been left alone (again). */
  idle: number;
  /** Fading in, out, and out of the way of a press. */
  fadeIn: number;
  fadeOut: number;
  yield: number;
  /** A press must last this long to pick a sheep up (sheepMotion.tapPress). */
  press: number;
  /** A sheep kept in the hand this long: holding is learned. */
  holdSure: number;
  /** How long the answer to a click that was only a pat lasts. */
  tapShow: number;
  /** A sheep held this long without a shake: the arrow; held this long in all: the word too. */
  swayWait: number;
  swayWord: number;
  /** A card that could be paid for this long: the hand comes. */
  buyWait: number;
}

export interface StepsInput {
  now: number;
  /** The button is down on a sheep that is not picked up yet. */
  pressing: boolean;
  /** A sheep is in the hand. */
  held: boolean;
  /** Any press is going on. */
  busy: boolean;
  /** There is a sheep the whole of it could be shown on. */
  canShow: boolean;
  /** A card can be paid for now. */
  cardReady: boolean;
  /** The pointer is on the cards. */
  overCards: boolean;
  /** False: nothing shows (and what does fades out). */
  on: boolean;
}

export interface Steps {
  readonly learned: ReadonlySet<Step>;
  /**
   * The player's own press on a sheep, while holding is not learned: how far it has got (0 .. 1);
   * -1 when there is none. `won`: seconds since such a press picked the sheep up (it was enough), or -1.
   */
  readonly press: number;
  readonly won: number;
  /** The answer to a click that was only a pat: seconds into it (-1: none), how far that press got, how many such clicks so far, with the word. */
  readonly tap: { age: number; reached: number; count: number; word: boolean; alpha: number };
  /** The hand showing the whole of it: seconds into it, how much shows; `lift`: only from the lift on (holding is learned). */
  readonly demo: { age: number; alpha: number; lift: boolean };
  /** The arrow by a held sheep: seconds, how much shows, with the word. */
  readonly sway: { age: number; alpha: number; word: number };
  /** The hand at the card: seconds, how much shows. */
  readonly point: { age: number; alpha: number };
  learn(step: Step): void;
  /** A press began on a sheep / anywhere; a click was only a pat; a sheep was picked up. */
  pressed(now: number): void;
  patted(now: number): void;
  grabbed(now: number): void;
  touch(now: number): void;
  step(dt: number, input: StepsInput, t: StepsTiming): void;
}

const toward = (x: number, on: boolean, dt: number, up: number, down: number): number =>
  Math.min(1, Math.max(0, x + (on ? dt / Math.max(up, 1e-3) : -dt / Math.max(down, 1e-3))));

export function createSteps(words: Words = 'late'): Steps {
  const learned = new Set<Step>();
  let lastTouch = -Infinity;
  let pressAt = -1;
  let press = -1;
  let won = -1;
  const tap = { age: -1, reached: 0, count: 0, word: false, alpha: 0 };
  const demo = { age: 0, alpha: 0, lift: false };
  const sway = { age: 0, alpha: 0, word: 0 };
  const point = { age: 0, alpha: 0 };
  /** Seconds a sheep has been in the hand this time, and in all, without a shake; a card could be paid for. */
  let heldNow = 0;
  let heldAll = 0;
  let readyFor = 0;
  let heldFor = 0;
  let pressLast = 0.3;

  return {
    learned,
    get press() {
      return press;
    },
    get won() {
      return won;
    },
    tap,
    demo,
    sway,
    point,
    learn(step) {
      learned.add(step);
      // (wool off a sheep in the hand: it was picked up)
      if (step === 'shake') learned.add('hold');
    },
    pressed(now) {
      lastTouch = Math.max(lastTouch, now);
      if (learned.has('hold')) return;
      pressAt = now;
      press = 0;
      // (a new press: the answer to the last click is out of its way)
      tap.age = -1;
    },
    patted(now) {
      lastTouch = Math.max(lastTouch, now);
      if (learned.has('hold')) return;
      tap.reached = pressAt >= 0 ? Math.min(0.85, Math.max(0.12, (now - pressAt) / Math.max(pressLast, 1e-3))) : 0.3;
      tap.count += 1;
      tap.age = 0;
      tap.word = words === 'first' || (words === 'late' && tap.count >= 2);
      pressAt = -1;
      press = -1;
    },
    grabbed(now) {
      lastTouch = Math.max(lastTouch, now);
      if (!learned.has('hold')) won = 0;
      pressAt = -1;
      press = -1;
      tap.age = -1;
      heldNow = 0;
      heldFor = 0;
    },
    touch(now) {
      lastTouch = Math.max(lastTouch, now);
    },
    step(dt, input, t) {
      const { now } = input;
      pressLast = t.press;
      if (input.busy) lastTouch = now;
      // the player's own press, filling
      press = pressAt >= 0 && input.pressing && !learned.has('hold') ? Math.min(1, (now - pressAt) / Math.max(t.press, 1e-3)) : -1;
      // (kept in the hand for a moment: that was no slip of a click)
      heldFor = input.held ? heldFor + dt : 0;
      if (heldFor >= t.holdSure) learned.add('hold');
      if (won >= 0) {
        won += dt;
        if (won > 0.6) won = -1;
      }
      // the answer to a click
      if (tap.age >= 0) {
        tap.age += dt;
        if (tap.age >= t.tapShow || learned.has('hold') || !input.on) tap.age = -1;
      }
      tap.alpha = toward(tap.alpha, tap.age >= 0, dt, 0.08, t.yield);
      // the whole of it, by itself, when the player is stuck
      const stuck = input.on && !learned.has('shake') && input.canShow && !input.busy && tap.age < 0 && tap.alpha <= 0;
      const calm = now >= t.first && now - lastTouch >= t.idle;
      const showing = stuck && calm;
      if (showing && demo.alpha <= 0) {
        demo.age = 0;
        demo.lift = learned.has('hold');
      }
      demo.alpha = toward(demo.alpha, showing, dt, t.fadeIn, input.busy || tap.age >= 0 ? t.yield : t.fadeOut);
      demo.age += dt;
      // a sheep in the hand, not shaken
      if (input.held && !learned.has('shake')) {
        heldNow += dt;
        heldAll += dt;
      } else heldNow = 0;
      const swaying = input.on && input.held && !learned.has('shake') && heldNow >= t.swayWait;
      if (swaying && sway.alpha <= 0) sway.age = 0;
      sway.alpha = toward(sway.alpha, swaying, dt, t.fadeIn, t.yield);
      sway.age += dt;
      const wordOn = swaying && (words === 'first' || (words === 'late' && heldAll >= t.swayWord));
      sway.word = toward(sway.word, wordOn, dt, t.fadeIn, t.yield);
      // a card that can be paid for
      readyFor = input.cardReady && !learned.has('buy') ? readyFor + dt : 0;
      const pointing = input.on && readyFor >= t.buyWait && !input.overCards;
      if (pointing && point.alpha <= 0) point.age = 0;
      point.alpha = toward(point.alpha, pointing, dt, t.fadeIn, t.fadeOut);
      point.age += dt;
    },
  };
}

// ------------------------------------------------------------------------------------------
// The hand showing the whole of it, as times: it comes down on the sheep, presses and keeps
// pressing while the ring fills, lifts the sheep off, shakes it, lets go, rests.

export interface DemoTiming {
  reach: number;
  press: number;
  lift: number;
  swings: number;
  swing: number;
  letGo: number;
  rest: number;
}

export interface DemoPose {
  /** How much of the hand shows, and how far above the sheep it still is (1 .. 0). */
  hand: number;
  above: number;
  shut: boolean;
  /** Pressed down on it (0 .. 1), for a squash. */
  squash: number;
  /** The ring: how full (-1: none), seconds since it was full (-1: not yet). */
  ring: number;
  full: number;
  /** The sheep in the hand: how much of it shows, how far up it is (0 .. 1), sideways (-1 .. 1). */
  sheep: number;
  up: number;
  side: number;
  /** Seconds into the shaking (-1: not now), and how fast sideways (-1 .. 1). */
  shake: number;
  speed: number;
  /** Seconds since it was let go (-1: not yet). */
  let: number;
}

/** One round, seconds (`fromLift`: without the long press). */
export function demoRound(d: DemoTiming, fromLift = false): number {
  return d.reach + (fromLift ? Math.min(d.press, 0.3) : d.press) + d.lift + d.swings * d.swing + d.letGo + d.rest;
}

const smooth01 = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** The hand `t` seconds into a round. */
export function demoPose(t: number, d: DemoTiming, fromLift = false): DemoPose {
  const pressTime = fromLift ? Math.min(d.press, 0.3) : d.press;
  const tPress = t - d.reach;
  const tLift = tPress - pressTime;
  const tShake = tLift - d.lift;
  const tLet = tShake - d.swings * d.swing;
  const p: DemoPose = { hand: 1, above: 0, shut: false, squash: 0, ring: -1, full: -1, sheep: 0, up: 0, side: 0, shake: -1, speed: 0, let: -1 };
  if (tPress < 0) {
    p.hand = smooth01(t / (d.reach * 0.7));
    p.above = 1 - smooth01(t / d.reach);
    return p;
  }
  p.shut = true;
  if (tLift < 0) {
    p.squash = Math.min(1, tPress / 0.12);
    if (!fromLift) p.ring = tPress / pressTime;
    return p;
  }
  if (!fromLift) {
    p.ring = 1;
    p.full = tLift;
  }
  if (tShake < 0) {
    const u = tLift / d.lift;
    p.sheep = smooth01(u * 2.5);
    // up fast, a little past, and back
    p.up = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, u)) * (1 - u) - (1 - smooth01(u)) ** 2;
    p.squash = 1 - smooth01(u * 3);
    return p;
  }
  p.sheep = 1;
  p.up = 1;
  if (tLet < 0) {
    const u = tShake / d.swing;
    p.shake = tShake;
    p.side = Math.sin(u * Math.PI * 2);
    p.speed = Math.cos(u * Math.PI * 2);
    return p;
  }
  p.let = tLet;
  p.shut = tLet < d.letGo * 0.25;
  const fall = Math.min(1, tLet / (d.letGo * 0.6));
  p.up = 1 - fall * fall;
  p.sheep = 1 - smooth01((tLet - d.letGo * 0.45) / (d.letGo * 0.5));
  p.hand = 1 - smooth01((tLet - d.letGo * 0.3) / (d.letGo * 0.9));
  return p;
}

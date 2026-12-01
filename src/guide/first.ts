// The first level's first steps, drawn (when each shows: ./steps.ts). Everything here only shows:
// it takes no press, stops nothing and changes nothing in the game but a little pop of the wool
// of the sheep it is shown on (the sheep's own pop).
//
//   - the player's own press on a sheep: a paper ring round the pointer fills while the button is
//     down; full, the sheep is in the hand and the ring pops
//   - a click that was only a pat: the ring at that sheep shows how far the press got and falls
//     back, then a paper hand presses there and keeps pressing until the ring is full
//   - left alone: the hand shows the whole of it on a sheep: press, keep, lift, shake; the wool
//     it shakes off goes to the counter
//   - a sheep in the hand that is not shaken: a paper arrow sways over the hand
//   - a card that can be paid for and is not: a hand comes and presses it
// A word on a slip of paper ("hold", "shake") comes only when the hint without it was not enough
// (tut.kind 'a'), never ('b'), or from the first ('c').
import { Vector3 } from 'three';
import { backOut, powerOut, shake as popOf } from '../hud/juice';
import { T } from '../i18n/index';
import type { Ctx } from '../main';
import { pop } from '../sheep/anim';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { createPicker } from '../sheep/pick';
import type { FlyTarget } from '../wool/sim';
import { smooth, span } from './logic';
import type { Look, PaperLayer, RingColors } from './paper';
import type { GhostPuffs } from './puffs';
import { createSteps, demoPose, demoRound } from './steps';
import type { DemoTiming, Step, StepsTiming, Words } from './steps';

/** A card of the shop as the hints need it: where its middle is on the window (CSS px), can it be paid for. */
export interface CardSpot {
  id: string;
  x: number;
  y: number;
  /** The middle of its price. */
  tagX: number;
  tagY: number;
  ready: boolean;
}

export interface FirstDeps {
  sheep: SheepHandle;
  grab: GrabHandle;
  /** Where wool goes (the counter), or null: the wool the hand shakes off only drifts that way. */
  goal: { target(out: FlyTarget): FlyTarget; readonly total?: number } | null;
  cards: () => readonly CardSpot[];
}

/** What the older hints already have, shared. */
export interface FirstKit {
  layer: PaperLayer;
  look(x: number, y: number, size: number, turn: number, opacity: number): Look;
  handPx(): number;
  /** Hint pixels (set for the 1280 x 720 frame) to CSS pixels now. */
  unit(): number;
  puffs: GhostPuffs;
  /** The sheep to show it on (the woolliest in a place it can be shown), or null. */
  chooseSheep(): number | null;
  sheepOk(id: number): boolean;
}

export interface FirstSteps {
  /** Draw every piece once, unseen, so its shader is ready before the first hint shows. */
  warm(): void;
  tick(dt: number, now: number, on: boolean): void;
  /** Something of it shows now (the older hints wait). */
  readonly showing: boolean;
  /** What was learned, for the saved game. */
  marks(): string[];
  state(): Record<string, unknown>;
}

const WORDS: Record<string, Words> = { a: 'late', b: 'never', c: 'first' };

export function installFirstSteps(ctx: Ctx, { sheep, grab, goal, cards }: FirstDeps, kit: FirstKit, kind: () => string): FirstSteps {
  const { camera, renderer, tune, time, bus, press } = ctx;
  const { layer, look } = kit;
  /** Hint pixels to CSS pixels: 1 at 1280 x 720, more in a taller window (./index.ts GUIDE_HEIGHT). */
  const unit = kit.unit;
  /** A size in pixels from tune, for the window as it is now. */
  const tp = (path: 'tut.wordPx' | 'tut.pressPx' | 'tut.ringPx' | 'tut.liftPx' | 'tut.swingPx' | 'tut.sheepPx' | 'tut.arrowPx' | 'tut.swayUp' | 'tut.swayPx'): number => tune.get(path) * unit();
  /** The showing hand here: bigger than the older hints' (it has to be seen across the whole meadow). */
  const handPx = (): number => 32 * tune.get('tut.hand') * unit();
  const canvas = renderer.domElement;
  let steps = createSteps(WORDS[kind()] ?? 'late');
  let kindWas = kind();

  const ringColors = (): RingColors => ({
    paper: tune.get('tut.ringPaper'),
    ink: tune.get('guide.inkColor'),
    fill: tune.get('tut.ringFill'),
    shade: tune.get('guide.shadeColor'),
  });
  const pressRing = layer.ring(ringColors());
  const ring = layer.ring(ringColors());
  const hand = layer.picture('hand-open');
  const pointer = layer.picture('hand-open');
  const arrow = layer.arrow(tune.get('guide.arrowColor'), tune.get('guide.inkColor'));
  const marks = layer.marks(tune.get('guide.inkColor'));
  // (the shop's own picture of a sheep, inked as the hand is so it stands off the real one under it)
  const paperSheep = layer.sticker('ui/shop/sheep-full.webp', 256);
  const spark = layer.spark(tune.get('guide.inkColor'));
  const word = layer.word({ paper: tune.get('tut.wordPaper'), ink: tune.get('guide.inkColor') });

  // ----- what the player does: only listened to
  const picker = createPicker(canvas, camera, sheep, () => tune.get('grab.pickSlack'));
  /** The pointer over the canvas, CSS px; the sheep the button went down on (not picked up yet). */
  let at: [number, number] | null = null;
  let downOn: number | null = null;
  let down = false;
  const where = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  window.addEventListener('pointerdown', (e) => {
    at = where(e);
    steps.touch(time.now);
    if (e.target !== canvas || (e.buttons & 1) === 0) return;
    down = true;
    downOn = grab.held === null ? picker.pick(e.clientX, e.clientY, grab.busy) : null;
    if (downOn !== null) steps.pressed(time.now);
  }, { passive: true, capture: true });
  window.addEventListener('pointermove', (e) => {
    at = where(e);
  }, { passive: true, capture: true });
  const lift = (): void => {
    down = false;
    downOn = null;
    steps.touch(time.now);
  };
  // (after the game's own: a click's pat has been told by then)
  window.addEventListener('pointerup', lift, { passive: true });
  window.addEventListener('pointercancel', lift, { passive: true });

  /** The sheep the last click patted, and where its answer is shown from its top (CSS px). */
  let tapSheep = -1;
  let tapOff: [number, number] = [0, 0];
  /** Where the ring of that click was (round the pointer): it falls back there. */
  let tapAt: [number, number] | null = null;
  bus.on('sheep:pat', ({ id }) => {
    if (steps.learned.has('hold')) return;
    tapSheep = id;
    steps.patted(time.now);
    tapAt = at ? [at[0] + 3, at[1] + 14] : null;
    // beside the pointer, not under it: the hand that answers is not hidden by the player's own
    const body = bodyOf(id);
    tapOff = [0, 0];
    if (body && at) {
      const dx = body[0] - at[0];
      const dy = body[1] - at[1];
      const d = Math.hypot(dx, dy);
      const clear = handPx() * 0.8;
      if (d < clear) {
        // (straight from the pointer through the middle of the sheep; a press on its very middle: up and to the left)
        const ux = d > 4 ? dx / d : -0.6;
        const uy = d > 4 ? dy / d : -0.8;
        tapOff = [at[0] + ux * clear - body[0], at[1] + uy * clear - body[1]];
      }
    }
    tapPopped = false;
  });
  bus.on('sheep:grab', () => steps.grabbed(time.now));
  bus.on('sheep:shear', (e) => {
    // (only what comes off in the hand: a thing on the meadow takes wool off too)
    if (e.id >= 0 && grab.held === e.id) steps.learn('shake');
  });
  bus.on('market:buy', () => steps.learn('buy'));

  const topOf = (id: number): [number, number] | null => {
    const s = sheep.sim.get(id);
    return s ? layer.toScreen(s.x, s.y + sheep.topOf(id), s.z) : null;
  };
  /** The middle of its body as it stands (a hop of its own does not take the hint along). */
  const bodyOf = (id: number): [number, number] | null => {
    const s = sheep.sim.get(id);
    return s ? layer.toScreen(s.x, (sheep.sizeOf(id)?.height ?? 1) * 0.6, s.z) : null;
  };
  const woolPop = (id: number): void => {
    const a = sheep.animOf(id);
    if (a) pop(a, sheep.look, tune.get('guide.woolPop'));
  };

  const timing = (): StepsTiming => ({
    first: tune.get('tut.first'),
    idle: tune.get('tut.idle'),
    fadeIn: tune.get('guide.fadeIn'),
    fadeOut: tune.get('guide.fadeOut'),
    yield: tune.get('guide.yield'),
    press: tune.get('sheepMotion.tapPress'),
    holdSure: tune.get('tut.holdSure'),
    tapShow: TAP_DRAIN + TAP_REACH + tune.get('tut.press') + TAP_FULL + TAP_OUT,
    swayWait: tune.get('tut.swayWait'),
    swayWord: tune.get('tut.swayWord'),
    buyWait: tune.get('tut.buyWait'),
  });
  const demoTiming = (): DemoTiming => ({
    reach: tune.get('guide.reach'),
    press: tune.get('tut.press'),
    lift: tune.get('tut.lift'),
    swings: Math.round(tune.get('guide.swings')),
    swing: tune.get('guide.swing'),
    letGo: tune.get('tut.letGo'),
    rest: tune.get('tut.rest'),
  });

  /** The answer to a click, seconds: the ring falls back, the hand comes, (presses: tut.press), the ring is full, all fades. */
  const TAP_DRAIN = 0.4;
  const TAP_REACH = 0.25;
  const TAP_FULL = 0.35;
  const TAP_OUT = 0.3;

  const ringAt = (piece: typeof ring, x: number, y: number, radius: number, progress: number, opacity: number, turn = 0): void => {
    piece.set(progress, ringColors());
    piece.show(look(x, y, radius, turn, opacity));
  };
  /** The ring just full, `t` seconds on: it swells with a bounce and is gone. Returns [size, opacity], each of what it was. */
  const fullPop = (t: number): [number, number] => [1 + 0.32 * backOut(span(t, 0, 0.22), 2.4), 1 - smooth(span(t, 0.12, 0.34))];

  /** The slip with a word, its middle at (x, y). */
  let wordShown = '';
  const wordAt = (text: string, x: number, y: number, age: number, opacity: number, turn = -0.045): void => {
    if (opacity <= 0.003) return;
    word.set(text);
    wordShown = text;
    const p = popOf(age, tune.get('guide.popTime'), tune.get('guide.popTurn'), tune.get('guide.popSwell'));
    const size = tp('tut.wordPx') * p.scale;
    const half = (size * word.aspect) / 2 + 6 * unit();
    const cx = Math.min(layer.width - half, Math.max(half, x));
    word.show(look(cx, y, size, turn + p.turn, opacity));
  };

  // ----- the player's own press
  const drawPress = (): boolean => {
    if (!at) return false;
    const R = tp('tut.pressPx');
    // (round the pointer's own hand: its middle is a little down and right of where it points)
    const cx = at[0] + 3;
    const cy = at[1] + 14;
    if (steps.press >= 0) {
      ringAt(pressRing, cx, cy, R, steps.press, 1);
      return true;
    }
    if (steps.won >= 0) {
      const [size, opacity] = fullPop(steps.won);
      ringAt(pressRing, cx, cy, R * size, 1, opacity);
      return true;
    }
    return false;
  };

  // ----- the answer to a click that was only a pat
  let tapPopped = false;
  const drawTap = (): boolean => {
    const { age, alpha, reached } = steps.tap;
    const body = bodyOf(tapSheep);
    if (alpha <= 0 || !body) return false;
    const a = age < 0 ? 1e3 : age;
    const cx = body[0] + tapOff[0];
    const cy = body[1] + tapOff[1];
    const R = tp('tut.ringPx');
    const px = handPx();
    const pressTime = tune.get('tut.press');
    const tReach = a - TAP_DRAIN;
    const tPress = tReach - TAP_REACH;
    const tFull = tPress - pressTime;
    const tOut = tFull - TAP_FULL;
    const out = tOut > 0 ? 1 - smooth(tOut / TAP_OUT) : 1;
    const shown = alpha * out * tune.get('guide.handOpacity');
    // the ring
    if (tReach < 0) {
      // not enough: it shakes its head and what was filled runs back
      const u = a / TAP_DRAIN;
      const no = Math.sin(u * Math.PI * 5) * 5 * unit() * (1 - u);
      // (where the player's own ring was, round the pointer)
      const [px0, py0] = tapAt ?? [cx, cy];
      ringAt(ring, px0 + no, py0, tp('tut.pressPx'), reached * (1 - smooth(span(u, 0.25, 1))), alpha * (1 - smooth(span(u, 0.8, 1))));
    } else if (tFull < 0) ringAt(ring, cx, cy, R * (tPress < 0 ? 0.6 + 0.4 * backOut(span(tReach, 0, TAP_REACH), 2.2) : 1), tPress < 0 ? 0 : tPress / pressTime, alpha * smooth(span(tReach, 0, 0.1)));
    else {
      const [size, opacity] = fullPop(tFull);
      ringAt(ring, cx, cy - 16 * unit() * smooth(tFull / TAP_FULL), R * size, 1, alpha * opacity);
    }
    // the hand: down on it, shut and pressing, and up with it once the ring is full
    if (tReach < 0) hand.hide();
    else {
      let y = cy;
      let size = px;
      let env = 1;
      if (tPress < 0) {
        const u = smooth(tReach / TAP_REACH);
        y -= (1 - u) * 34 * unit();
        env = u;
        hand.setPicture('hand-open');
      } else {
        hand.setPicture('hand-shut');
        size *= 1 - 0.1 * Math.sin(Math.PI * span(tPress, 0, 0.16));
        if (tFull >= 0) {
          y -= 16 * unit() * backOut(span(tFull, 0, TAP_FULL * 0.8), 2);
          if (!tapPopped) {
            tapPopped = true;
            woolPop(tapSheep);
          }
        }
      }
      hand.show(look(cx, y, size, 0, shown * env));
    }
    // the word: on the side of the ring away from the player's own pointer
    const wordSide = at && at[1] > cy ? -1 : 1;
    if (steps.tap.word) wordAt(T().guide.hold, cx, cy + wordSide * (R + tp('tut.wordPx') * 0.78), Math.max(0, a - TAP_DRAIN * 0.5), a < TAP_DRAIN * 0.5 ? 0 : alpha * out);
    return true;
  };

  // ----- the hand showing the whole of it
  let demoSheep: number | null = null;
  let demoLifted = false;
  let demoRoundNo = -1;
  const camRight = new Vector3();
  const camUp = new Vector3();
  const camBack = new Vector3();
  const target: FlyTarget = { x: 0, y: 0, z: 0, upX: 0, upY: 1, upZ: 0, size: 0.1 };
  const drawDemo = (): boolean => {
    const { alpha, lift } = steps.demo;
    if (alpha <= 0) {
      demoSheep = null;
      return false;
    }
    if (demoSheep === null || !kit.sheepOk(demoSheep)) demoSheep = kit.chooseSheep();
    const id = demoSheep;
    const s = id === null ? null : sheep.sim.get(id);
    const top = id === null ? null : topOf(id);
    if (id === null || !s || !top) return false;
    const d = demoTiming();
    const round = demoRound(d, lift);
    const n = Math.floor(steps.demo.age / round);
    if (n !== demoRoundNo) {
      demoRoundNo = n;
      demoLifted = false;
    }
    const t = steps.demo.age - n * round;
    const p = demoPose(t, d, lift);
    const fade = smooth(alpha);
    const px = handPx();
    const liftPx = tp('tut.liftPx');
    // on its back, a little towards its tail: its face stays in sight
    let x0 = top[0];
    let y0 = top[1] - 6 * unit();
    const len = sheep.sizeOf(id)?.length ?? 1;
    const head = layer.toScreen(s.x + Math.sin(s.heading) * len * 0.5, s.y + sheep.topOf(id) * 0.6, s.z + Math.cos(s.heading) * len * 0.5);
    if (head) {
      const dx = top[0] - head[0];
      const dy = top[1] - head[1];
      const far = Math.hypot(dx, dy) || 1;
      const away = Math.min(px * 0.4, far * 0.8);
      x0 += (dx / far) * away;
      y0 += (dy / far) * away;
    }
    const x = x0 + p.side * tp('tut.swingPx') * 0.5;
    const y = y0 - p.above * 44 * unit() - p.up * liftPx;
    const turn = p.shake >= 0 ? -p.speed * tune.get('guide.swingTurn') : 0;
    hand.setPicture(p.shut ? 'hand-shut' : 'hand-open');
    hand.show(look(x, y, px * (1 - 0.1 * p.squash), turn, fade * p.hand * tune.get('guide.handOpacity')));
    // the ring round the pressing hand; full, it pops as the sheep comes up
    const R = tp('tut.ringPx');
    if (p.ring < 0) ring.hide();
    else if (p.full < 0) ringAt(ring, x0, y0, R, p.ring, fade);
    else {
      const [size, opacity] = fullPop(p.full);
      if (opacity <= 0.003) ring.hide();
      else ringAt(ring, x0, y0, R * size, 1, fade * opacity);
    }
    // the paper sheep in the hand (the real one stays where it is, and its wool pops as it is taken)
    if (p.sheep > 0) {
      const size = tp('tut.sheepPx');
      const stretch = p.shake < 0 && p.let < 0 ? 0.12 * Math.sin(Math.PI * Math.min(1, p.up)) : p.let >= 0 ? -0.2 * Math.exp(-9 * p.let) * Math.cos(22 * p.let) * (p.up <= 0 ? 1 : 0) : 0;
      const tall = 1 + stretch;
      paperSheep.shape(1 / Math.sqrt(tall), tall);
      paperSheep.show(look(x, y + size * 0.3, size, -turn * 1.2, fade * p.sheep * tune.get('guide.dragOpacity')));
      if (!demoLifted) {
        demoLifted = true;
        woolPop(id);
      }
    } else paperSheep.hide();
    // quick strokes behind the hand, strongest in the middle of a swing
    if (p.shake >= 0) marks.show(look(x - Math.sign(p.speed) * px * 0.8, y + px * 0.5, px * 0.42, 0, fade * Math.abs(p.speed) * 0.7 * tune.get('guide.handOpacity')));
    else marks.hide();
    // wool off it at each end of a swing: one puff, and it goes to the counter
    const tShake = t - d.reach - (lift ? Math.min(d.press, 0.3) : d.press) - d.lift;
    drawPuffs(s.x, s.y + sheep.topOf(id) * 0.6, s.z, tShake, d, fade, n);
    // (from the first: the words with it)
    if (steps.demo.lift ? false : wordsFirst() && p.ring >= 0 && p.full < 0) wordAt(T().guide.hold, x0, y0 + R + tp('tut.wordPx') * 0.78, t - d.reach, fade);
    else if (wordsFirst() && p.shake >= 0) wordAt(T().guide.shake, x0, y - px * 0.9 - tp('tut.wordPx') * 0.6, p.shake, fade);
    return true;
  };
  const wordsFirst = (): boolean => WORDS[kind()] === 'first';

  /** The puffs the shown shake throws off: from the sheep to the counter, `tShake` seconds into the shaking. */
  let landedRound = -1;
  let landed = 0;
  const drawPuffs = (sx: number, sy: number, sz: number, tShake: number, d: DemoTiming, fade: number, round: number): void => {
    if (round !== landedRound) {
      landedRound = round;
      landed = 0;
    }
    const puffs = kit.puffs;
    camera.matrixWorld.extractBasis(camRight, camUp, camBack);
    const fly = tune.get('tut.puffFly');
    const r0 = tune.get('wool.radius') * tune.get('guide.puffSize');
    const liftM = tune.get('tut.puffUp');
    if (goal) goal.target(target);
    let n = 0;
    for (let k = 1; k <= d.swings * 2 && n < puffs.count; k++) {
      const age = tShake - d.swing * (0.25 + 0.5 * (k - 1));
      // at the counter: it answers as it does to a real puff, its number as it was (nothing is counted)
      if (age >= fly && k > landed) {
        landed = k;
        if (goal && goal.total !== undefined && fade > 0.5) bus.emit('wool:bank', { amount: 0, total: goal.total });
      }
      if (!(age >= 0 && age < fly)) continue;
      const seed = Math.sin(k * 12.9898) * 43758.5453;
      const rnd = seed - Math.floor(seed);
      const u = age / fly;
      // off to the side it was swung to, up in an arc, then straight for the counter
      const side = k % 2 ? 1 : -1;
      const off = powerOut(Math.min(1, u * 3), 2) * (0.5 + 0.3 * rnd) * (1 - u);
      const go = goal ? u * u * (3 - 2 * u) : powerOut(u, 2.5) * 0.18;
      const hop = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.5 + 0.4 * rnd);
      const fx = sx + camRight.x * side * off;
      const fy = sy + liftM;
      const fz = sz + camRight.z * side * off;
      const tx = goal ? target.x : sx + camRight.x * 6 + camUp.x * 5;
      const ty = goal ? target.y : sy + camRight.y * 6 + camUp.y * 5;
      const tz = goal ? target.z : sz + camRight.z * 6 + camUp.z * 5;
      const px = fx + (tx - fx) * go + camUp.x * hop * (1 - go);
      const py = fy + (ty - fy) * go + camUp.y * hop * (1 - go);
      const pz = fz + (tz - fz) * go + camUp.z * hop * (1 - go);
      const grow = backOut(Math.min(1, age / 0.12), 2.5);
      const size = goal ? r0 * (0.4 + 0.6 * grow) * (1 - go) + target.size * go : r0 * (0.4 + 0.6 * grow);
      const gone = goal ? 1 - smooth(span(u, 0.9, 1)) : 1 - smooth(span(u, 0.45, 1));
      puffs.set(n++, px, py, pz, size, rnd * 6 + u * 3, fade * tune.get('guide.puffOpacity') * gone);
    }
    for (; n < puffs.count; n++) puffs.set(n, 0, 0, 0, 0, 0, 0);
  };

  // ----- a sheep in the hand, not shaken: an arrow over the hand
  let swayAt: [number, number] | null = null;
  const drawSway = (dt: number): boolean => {
    const { alpha, age } = steps.sway;
    if (alpha <= 0 || !at) {
      swayAt = null;
      return false;
    }
    // (it comes along with the hand, a little behind)
    const k = swayAt ? 1 - Math.exp(-10 * dt) : 1;
    swayAt = swayAt ? [swayAt[0] + (at[0] - swayAt[0]) * k, swayAt[1] + (at[1] - swayAt[1]) * k] : [at[0], at[1]];
    const size = tp('tut.arrowPx');
    const up = tp('tut.swayUp');
    const below = swayAt[1] - up - size < 8 * unit();
    const y = below ? swayAt[1] + up * 2.4 : swayAt[1] - up;
    const phase = age * tune.get('tut.swayRate') * Math.PI * 2;
    const appear = popOf(age, tune.get('guide.popTime'), tune.get('guide.popTurn'), tune.get('guide.popSwell'));
    arrow.setColors(tune.get('guide.arrowColor'), tune.get('guide.inkColor'));
    arrow.show(look(swayAt[0] + 6 * unit() + Math.sin(phase) * tp('tut.swayPx'), y, size * appear.scale, appear.turn - Math.cos(phase) * 0.14, smooth(alpha)));
    const wordY = below ? y + size * 0.5 + tp('tut.wordPx') * 0.6 : y - size * 0.5 - tp('tut.wordPx') * 0.6;
    if (steps.sway.word > 0) wordAt(T().guide.shake, swayAt[0] + 6 * unit(), wordY, age, smooth(alpha) * smooth(steps.sway.word));
    return true;
  };

  // ----- a card that can be paid for: a hand comes and presses it
  const drawPoint = (): boolean => {
    const { alpha, age } = steps.point;
    const card = cards().find((c) => c.ready);
    if (alpha <= 0 || !card) return false;
    const round = tune.get('tut.pointRound');
    const t = age % round;
    // (a size smaller at the card: it is not to hide what the card says)
    const px = handPx() * 0.8;
    const come = tune.get('tut.pointIn');
    const u = smooth(t / come);
    // (two presses, then it waits there and goes)
    const first = come + 0.12;
    const second = come + 0.55;
    const dip = (from: number): number => Math.sin(Math.PI * span(t, from, from + 0.22));
    const pressed = Math.max(dip(first), dip(second));
    const env = smooth(t / (come * 0.6)) * (1 - smooth(span(t, round - 0.8, round - 0.5)));
    const shown = smooth(alpha) * env * tune.get('guide.handOpacity');
    // on the right of its price, clear of its pictures
    const tx = card.tagX + px * 1.1;
    const ty = card.tagY - px * 0.3;
    const tipX = tx + (1 - u) * 50 * unit() + pressed * 2 * unit();
    const tipY = ty - (1 - u) * 60 * unit() + pressed * 6 * unit();
    const size = px * (1 - 0.1 * pressed);
    pointer.setPicture('hand-open');
    // (placed by the tip of its middle finger, as the pointer's own hand)
    pointer.show(look(tipX + (3 / 32) * size, tipY + (17 / 32) * size, size, 0.12 * (1 - u), shown));
    // a few strokes fly off the finger at each press
    const since = t >= second ? t - second : t - first;
    const flick = span(since, 0.08, 0.34);
    if (since >= 0.08 && flick < 1) spark.show(look(tx - 3 * unit(), ty - 4 * unit() - flick * 5 * unit(), px * (0.16 + 0.1 * flick), 0.5, shown * (1 - flick * flick)));
    else spark.hide();
    return true;
  };

  let anything = false;
  let cleared = false;
  let overCards = false;
  window.addEventListener('pointermove', (e) => {
    const [x, y] = where(e);
    overCards = e.target === canvas && cards().some((c) => Math.abs(x - c.x) < 140 && Math.abs(y - c.y) < 70);
  }, { passive: true });

  return {
    get showing() {
      return anything;
    },
    marks: () => [...steps.learned].map((s: Step) => `guide:${s}`),
    warm() {
      const unseen = look(-1000, -1000, 1, 0, 0);
      for (const piece of [pressRing, ring, hand, pointer, arrow, marks, paperSheep, spark]) piece.show(unseen);
    },
    tick(dt, now, on) {
      // all three learned and nothing left on the page, or off: nothing to work out
      if ((steps.learned.size >= 3 || !on) && !anything) {
        if (!cleared) {
          cleared = true;
          for (const piece of [pressRing, ring, hand, pointer, arrow, marks, paperSheep, spark, word]) piece.hide();
          kit.puffs.hideAll();
        }
        return;
      }
      cleared = false;
      if (kind() !== kindWas) {
        // (another kind picked in the panel: from the start, with its words)
        kindWas = kind();
        const learned = [...steps.learned];
        steps = createSteps(WORDS[kindWas] ?? 'late');
        for (const s of learned) steps.learn(s);
      }
      const pressing = down && downOn !== null && grab.held === null;
      steps.step(dt, {
        now,
        pressing,
        held: grab.held !== null,
        busy: press.busy || grab.held !== null,
        canShow: !steps.learned.has('shake') && ((demoSheep !== null && kit.sheepOk(demoSheep)) || kit.chooseSheep() !== null),
        cardReady: cards().some((c) => c.ready),
        overCards,
        on,
      }, timing());
      wordShown = '';
      const pressed = on && drawPress();
      if (!pressed) pressRing.hide();
      const tapped = on && drawTap();
      const shown = !tapped && drawDemo();
      if (!tapped && !shown) {
        hand.hide();
        ring.hide();
      }
      if (!shown) {
        marks.hide();
        kit.puffs.hideAll();
        paperSheep.hide();
      }
      const swayed = drawSway(dt);
      if (!swayed) arrow.hide();
      const pointed = drawPoint();
      if (!pointed) {
        pointer.hide();
        spark.hide();
      }
      if (wordShown === '') word.hide();
      anything = pressed || tapped || shown || swayed || pointed;
    },
    state: () => ({
      kind: kind(),
      learned: [...steps.learned],
      press: steps.press,
      tap: { ...steps.tap, sheep: tapSheep },
      demo: { ...steps.demo, sheep: demoSheep },
      sway: { ...steps.sway },
      point: { ...steps.point },
      word: wordShown,
    }),
  };
}

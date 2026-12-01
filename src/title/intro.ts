// The title's opening, beat by beat (times: tune titleIntro):
//   1. (the sky, the clouds, nothing written yet)
//   2. S H I F T is brushed on, a letter at a time, and stands there, plain to read
//   3. meanwhile a cloud drifts in from the left over the word, a whiter one than the others
//   4. over the gap between H and I it stops, and a head comes out of it: it is a sheep. It looks
//      out of the picture, looks down, sees how high up it is - and falls
//   5. it comes down between H and I and shoves the two halves apart: the letters next to it are
//      knocked over and rock back, the ones further out are pushed on after them, and all of them
//      jump when it lands
//   6. E E P, shaken out of its wool, jump up over its head one after the other: S H E E P I F T
//   7. the sheep looks up at them and shakes its head; the three buttons come in one by one
// It plays at its own pace whatever is clicked or pressed meanwhile. With ?variant=titleskip=on a
// click or a key plays the rest faster (it does not jump: the sheep still falls, the letters still
// part). Seen once already in this tab, it begins just before beat 4.
import type { Tune } from '../config/tune';
import type { Bus } from '../game/bus';
import { spring } from '../sheep/anim';
import type { SpringState } from '../sheep/anim';
import type { TitleButtons } from './buttons';
import { BIG } from './letters';
import type { Letter, TitleLetters } from './letters';
import type { TitleSheep } from './sheep';
import { parseVariants } from '../world/variant';

/** ?variant=titleskip=on: a click or a key during the opening plays the rest of it faster (off unless asked). */
export function titleSkipVariant(search: string): boolean {
  return parseVariants(search).titleskip === 'on';
}

export interface IntroDeps {
  tune: Tune;
  bus: Bus;
  letters: TitleLetters;
  sheep: TitleSheep;
  buttons: TitleButtons;
}

export type IntroBeat = 'write' | 'drift' | 'hang' | 'fall' | 'stand' | 'done';

export interface TitleIntro {
  /** Seconds since it began. */
  readonly t: number;
  readonly beat: IntroBeat;
  readonly done: boolean;
  step(dt: number, now: number): void;
  /** From now on it plays tune titleIntro.rush times as fast, to its end. */
  hurry(): void;
  /** How fast it plays now (1, or the rush): whoever steps it steps it, and the sheep, that many times a tick. */
  readonly rate: number;
  /** Straight to the end: the whole name, the sheep in it, all buttons there (no opening asked for). */
  skip(now: number): void;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const easeOut = (u: number): number => 1 - (1 - clamp01(u)) ** 3;
/** How far a brush stroke has got at share `u` of its time: quick off the mark, a little slower into its end. */
export const strokeAt = (u: number): number => 1 - (1 - clamp01(u)) ** 1.7;
/** 0 at 0 and from 1 on, 1 at `peak`: a quick swell and back. */
export const bumpAt = (u: number, peak = 0.3): number => (u <= 0 || u >= 1 ? 0 : u < peak ? Math.sin((Math.PI / 2) * (u / peak)) : Math.cos((Math.PI / 2) * ((u - peak) / (1 - peak))) ** 2);

/** How far each big letter is from the sheep, in letters (H and I: 0): the shove and the jump reach it that much later. */
const RANK = [1, 0, 0, 1, 2];

interface Moved {
  x: SpringState;
  y: SpringState;
  lean: SpringState;
  squash: SpringState;
  size: SpringState;
  /** Moving off sideways (the big letters). */
  going: boolean;
  /** When it was knocked (the small ones: set going), seconds (Infinity: not yet). */
  at: number;
  /** The jump at the landing: when (Infinity: not yet). */
  hopAt: number;
}

export function createIntro(deps: IntroDeps, short: boolean): TitleIntro {
  const { tune, bus, letters, sheep, buttons } = deps;
  const get = <K extends string>(key: K): number => tune.get(`titleIntro.${key}` as 'titleIntro.writeAt');

  const wakeAt = get('driftAt') + get('driftTime');
  const fallAt = wakeAt + get('hang');
  let t = short ? Math.max(0, wakeAt - get('shortLead')) : 0;
  let beat: IntroBeat = 'write';
  let partAt = Infinity;
  let landAt = Infinity;
  let shook = false;
  let woke = false;
  let rate = 1;
  const wrote = BIG.map(() => false);
  const popped = [false, false, false];

  const zero = (): SpringState => ({ x: 0, v: 0 });
  const moved = new Map<Letter, Moved>();
  for (const l of [...letters.big, ...letters.small]) moved.set(l, { x: zero(), y: zero(), lean: zero(), squash: zero(), size: { x: 1, v: 0 }, going: false, at: Infinity, hopAt: Infinity });

  // Begin: nothing written, no buttons; the sheep a cloud with its head in, in the opening's hands.
  letters.settle(0);
  for (const l of letters.big) l.written = short ? 1 : 0;
  for (const l of letters.small) l.card.visible = false;
  letters.commit();
  buttons.hide();
  sheep.busy = true;
  sheep.goIn(true);
  sheep.offset.x = -get('driftFar');
  sheep.offset.y = get('floatUp');
  sheep.gaze.x = sheep.gaze.y = sheep.gaze.startled = 0;

  const finish = (now: number): void => {
    beat = 'done';
    letters.settle(1);
    for (const l of letters.big) l.written = 1;
    letters.commit();
    sheep.offset.x = sheep.offset.y = 0;
    sheep.stretch = 0;
    sheep.gaze.x = sheep.gaze.y = sheep.gaze.startled = 0;
    if (!sheep.out) sheep.comeOut(true);
    sheep.busy = false;
    popped.forEach((was, i) => {
      if (!was) buttons.pop(i, now);
    });
    popped.fill(true);
  };

  const placeLetter = (l: Letter, m: Moved): void => {
    l.root.position.set(l.shut.x + m.x.x, l.shut.y + Math.max(0, m.y.x), 0);
    l.root.rotation.z = l.shut.lean + m.lean.x;
    l.card.scale.set(1 + m.squash.x, 1 - 0.6 * m.squash.x, 1);
  };

  const handle: TitleIntro = {
    get t() {
      return t;
    },
    get beat() {
      return beat;
    },
    get done() {
      return beat === 'done';
    },
    hurry() {
      if (beat !== 'done') rate = Math.max(1, get('rush'));
    },
    get rate() {
      return beat === 'done' ? 1 : rate;
    },
    skip(now) {
      if (beat !== 'done') finish(now);
    },
    step(dt, now) {
      if (beat === 'done') return;
      t += dt;

      // 2. The word, a letter at a time; as a stroke ends the letter swells a little, as under the brush's last push.
      const each = get('writeEach');
      letters.big.forEach((l, i) => {
        const u = short ? 2 : (t - get('writeAt') - i * each) / each;
        if (u > 0 && !wrote[i]) {
          wrote[i] = true;
          if (!short) bus.emit('title:write', { letter: i });
        }
        l.written = strokeAt(u);
        const m = moved.get(l)!;
        if (!m.going) {
          const press = 0.07 * bumpAt((u - 0.8) / 1.4, 0.25);
          l.card.scale.set(1 + press, 1 - press * 0.5, 1);
        }
      });

      // 3. The cloud drifts in to over the gap, slower and slower.
      const floatUp = get('floatUp');
      if (t < wakeAt) {
        beat = t < get('driftAt') ? 'write' : 'drift';
        sheep.offset.x = -get('driftFar') * (1 - easeOut((t - get('driftAt')) / get('driftTime')));
        sheep.offset.y = floatUp;
      } else if (t < fallAt) {
        // 4. Its head comes out. A look out of the picture, a look down, eyes wide; it rises a hand's breadth, as one does before falling.
        if (!woke) {
          woke = true;
          sheep.comeOut(true, true);
          bus.emit('title:wake', {});
        }
        beat = 'hang';
        const u = (t - wakeAt) / get('hang');
        sheep.offset.x = 0;
        sheep.gaze.y = -0.45 * clamp01((u - 0.4) / 0.2);
        sheep.gaze.startled = clamp01((u - 0.55) / 0.12);
        sheep.offset.y = floatUp + 0.16 * bumpAt((u - 0.62) / 0.38, 0.6);
      } else if (landAt === Infinity) {
        // 5. It falls (the hand's own gravity), drawn out long, onto the letters and through between them.
        if (!woke) {
          woke = true;
          sheep.comeOut(true, true);
        }
        beat = 'fall';
        const fell = t - fallAt;
        const h = floatUp - 0.5 * get('gravity') * fell * fell;
        sheep.offset.x = 0;
        sheep.offset.y = Math.max(0, h);
        sheep.stretch = 0.14 * clamp01(fell / 0.12);
        sheep.gaze.y = 0.35;
        sheep.gaze.startled = 1;
        if (partAt === Infinity && h <= tune.get('title.letter') * get('partAt')) {
          partAt = t;
          bus.emit('title:part', {});
        }
        if (h <= 0) {
          landAt = t;
          sheep.stretch = 0;
          sheep.squash(get('landSquash'));
          bus.emit('title:land', {});
        }
      } else {
        // 7. (its head) Up at the letters over it for a moment, then as it likes.
        beat = 'stand';
        const since = t - landAt;
        sheep.gaze.startled = 1 - clamp01((since - 0.25) / 0.3);
        sheep.gaze.y = 0.42 * bumpAt((since - 0.12) / 0.7, 0.4);
      }

      // The big letters: shoved apart from the moment the sheep is on them (the ones further out a
      // moment later), knocked over and rocking back; all of them jump as it lands.
      const ripple = get('ripple');
      letters.big.forEach((l, i) => {
        const m = moved.get(l)!;
        const away = BIG[i].side;
        // (each half moves off as one: a letter never runs into the next one out)
        if (!m.going && t >= partAt) {
          m.going = true;
          m.x.v = away * get('shove');
        }
        if (m.at === Infinity && t >= partAt + RANK[i] * ripple) {
          m.at = t;
          const near = RANK[i] === 0 ? 1 : 0.55;
          m.lean.v = -away * get('knock') * near;
          m.squash.v = -get('dent') * near;
        }
        if (m.hopAt === Infinity && t >= landAt + RANK[i] * ripple) {
          m.hopAt = t;
          m.y.v = get('hop') * (1 - 0.15 * RANK[i]);
        }
        if (!m.going) return;
        spring(m.x, l.open.x - l.shut.x, get('shoveSpring'), get('shoveDamping'), dt);
        if (m.at < Infinity) spring(m.lean, l.open.lean - l.shut.lean, get('knockSpring'), get('knockDamping'), dt);
        spring(m.squash, 0, 22, 0.35, dt);
        if (m.hopAt < Infinity) {
          spring(m.y, 0, get('hopSpring'), get('hopDamping'), dt);
          // (it comes down on the baseline and bounces off it)
          if (m.y.x < 0) {
            m.y.x = -m.y.x * 0.4;
            m.y.v = Math.abs(m.y.v) * 0.4;
          }
        }
        placeLetter(l, m);
      });

      // 6. E E P out of its wool, one after the other, up over its head.
      {
        letters.small.forEach((l, i) => {
          const m = moved.get(l)!;
          if (m.at === Infinity && t >= landAt + get('eepAt') + i * get('eepEach')) {
            m.at = t;
            l.card.visible = true;
            m.size.x = 0.2;
            m.y.v = get('eepJump');
            m.x.v = (i - 1) * 2.5;
            m.lean.v = (i - 1) * -3 + (i === 1 ? 2.2 : 0);
            bus.emit('title:letter', { letter: i });
          }
          if (m.at === Infinity) return;
          spring(m.x, l.open.x - l.shut.x, 13, 0.55, dt);
          spring(m.y, l.open.y - l.shut.y, get('eepSpring'), get('eepDamping'), dt);
          spring(m.lean, l.open.lean - l.shut.lean, 12, 0.3, dt);
          spring(m.size, 1, 17, 0.42, dt);
          l.root.position.set(l.shut.x + m.x.x, l.shut.y + m.y.x, 0);
          l.root.rotation.z = l.shut.lean + m.lean.x;
          l.card.scale.set(m.size.x, m.size.x, 1);
        });
      }

      // 7. It shakes its head; the buttons come in; then it is its own again.
      if (!shook && t >= landAt + get('shakeAt')) {
        shook = true;
        sheep.busy = false;
        sheep.act('shake');
      }
      popped.forEach((was, i) => {
        if (was || t < landAt + get('buttonsAt') + i * get('buttonsEach')) return;
        popped[i] = true;
        buttons.pop(i, now);
        bus.emit('title:button', { button: i });
      });
      letters.commit();
      if (t >= landAt + get('rest')) finish(now);
    },
  };
  return handle;
}

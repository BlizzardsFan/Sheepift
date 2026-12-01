// The player's numbers, up in the sky at the end: two big paper tickets (all the wool, all the
// cans) and under them the little ones (sheep thrown, heads patted, puffs shaken off, sheep picked
// up, upgrades bought), each stamped on at its own moment, one after another. They stay as long as
// the player likes. Under them (or, with the words of ./line.ts, in the picture's bottom right-hand
// corner), once asked for (a click when they are all in), a button as the
// title's red one: "back to title" (the menu's own words). Pressing it sends the wind; all of it is
// blown away to the right as the wind's clouds reach it. No names. Laid out on a 1600 x 900 page,
// scaled to the window (the smaller of width / 1600 and height / 900), top middle. The numbers
// come from whoever starts the ending (the game's own counts, src/game/stats.ts); without them,
// stand-in ones. The words are in the text table (src/i18n, `ending`); a language switch writes
// them again.
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { en } from '../i18n/en';
import { lang, onLangChange, T } from '../i18n';
import type { Dict, Lang } from '../i18n';
import { zh } from '../i18n/zh';
import type { Say } from './events';
import { ticketGone } from './out';
import type { TicketLeave } from './out';

/** What the player did, counted over the whole game (src/game/stats.ts has these names). Any may be missing. */
export interface EndingTally {
  wool?: number;
  cans?: number;
  /** Sheep thrown. */
  flings?: number;
  /** Pats on the head. */
  pats?: number;
  /** Puffs of wool shaken off. */
  shaken?: number;
  /** Sheep picked up. */
  grabs?: number;
  /** Upgrades bought. */
  upgrades?: number;
}

/** Stand-in numbers (the ending looked at by itself). */
export const STAND_IN: Required<EndingTally> = { wool: 12480, cans: 3206, flings: 57, pats: 213, shaken: 94, grabs: 321, upgrades: 46 };

/** The little tickets, in the order they come. */
export const SMALL = ['flings', 'pats', 'shaken', 'grabs', 'upgrades'] as const;
export type SmallKey = (typeof SMALL)[number];

/** The ending's words in a language (the text table's `ending`). */
const wordsIn = (language: Lang): Dict['ending'] => (language === 'zh' ? zh : en).ending;

const INK = '#3a2a33';
const BERRY = '#c9486a';
const CREAM = '#fbf1dc';
const FONT = WORDS_FONT;

/** A number with its thousands marked. */
export const withCommas = (v: number): string => Math.round(v).toLocaleString('en-US');

/** What the little tickets say, in order: the words before the number, the number (null: it is 0, and a line of its own says so), the words after. */
export function smallLines(t: EndingTally, language: Lang): { before: string; number: string | null; after: string }[] {
  const w = wordsIn(language);
  return SMALL.map((key) => {
    const n = Math.round(t[key] ?? 0);
    if (n === 0) return { before: w[`${key}None`], number: null, after: '' };
    const [before, after = ''] = w[key].split('{n}');
    return { before: before.trim(), number: withCommas(n), after: after.trim() };
  });
}

/** When each thing comes in, seconds after the first. */
export const COME = { wool: 0, cans: 0.5, small: [1.1, 1.45, 1.8, 2.15, 2.5] } as const;

export interface TallyTimes {
  tallyAt: number;
  windAt: number;
}

export interface Tally {
  /** Fill in the words and numbers (once, as they begin). */
  fill(tally: EndingTally): void;
  /**
   * Second t of the ending. `askAt`: when the button "back to title" came up (null: not yet).
   * `going`: the tickets lift off by themselves (./out.ts) instead of being blown away by the wind.
   */
  draw(t: number, n: TallyTimes, askAt?: number | null, going?: TicketLeave | null): void;
  /** The button, for tests: is it up and can it be pressed, and where its middle is on the page (px). */
  button(): { up: boolean; x: number; y: number };
  remove(): void;
}

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
/** Our bounce in: from `from` to over 1 and back to 1, in `time` s. */
const popIn = (s: number, from: number, time: number): number => {
  if (s <= 0) return from;
  const u = s / time;
  if (u < 0.6) return from + (1.08 - from) * ease(u / 0.6);
  if (u < 1) return 1.08 - 0.08 * ease((u - 0.6) / 0.4);
  return 1;
};

/** Where the button "back to title" stands when it is not under the tickets: in the picture's bottom right-hand corner, `size` of its own size, its edges `right` and `bottom` px (of the 1600 x 900 page) from the picture's. */
export interface CornerButton {
  size: number;
  right: number;
  bottom: number;
}

/** The button's middle on the 1600 x 900 page (which is laid top middle on a picture w x h px, `scale` to the px) for it to stand in the picture's corner (pure). */
export function cornerSpot(w: number, h: number, scale: number, c: CornerButton, wide = 340, high = 92): { x: number; y: number } {
  return { x: 800 + w / scale / 2 - c.right - (wide * c.size) / 2, y: h / scale - c.bottom - (high * c.size) / 2 };
}

/**
 * `say`: for the sound, each step of the two big numbers as they count up, each small ticket stamped on, the button as it comes.
 * `corner`: the button in the picture's bottom right-hand corner (read every frame) instead of under the tickets.
 */
export function buildTally(parent: HTMLElement, onLeave: () => void = () => undefined, say: Say = () => undefined, corner: (() => CornerButton) | null = null): Tally {
  addWordsFont();
  const holder = document.createElement('div');
  holder.id = 'ending-tally';
  Object.assign(holder.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '5' });
  const page = document.createElement('div');
  Object.assign(page.style, { position: 'absolute', left: '50%', top: '0', width: '1600px', height: '900px', transformOrigin: 'top center', fontFamily: FONT, color: INK });
  holder.appendChild(page);
  parent.appendChild(holder);

  /** One thing on the page: its middle at (x, y), turned `turn` degrees. */
  const thing = (x: number, y: number, turn = 0): HTMLDivElement => {
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, transform: 'translate(-50%, -50%)', opacity: '0', whiteSpace: 'nowrap' });
    d.dataset.turn = String(turn);
    d.dataset.x = String(x);
    page.appendChild(d);
    return d;
  };

  /** A paper ticket as the shop's: cream paper, a thin printed frame, a thick edge bottom right, cut corners. */
  const ticket = (x: number, y: number, w: number, h: number, turn: number): { outer: HTMLDivElement; inner: HTMLDivElement } => {
    const outer = thing(x, y, turn);
    Object.assign(outer.style, { width: `${w}px`, height: `${h}px`, filter: `drop-shadow(4px 5px 0 ${INK})` });
    const inner = document.createElement('div');
    const cut = 12;
    Object.assign(inner.style, {
      position: 'absolute',
      inset: '0',
      background: '#efddc4',
      clipPath: `polygon(${cut}px 0, calc(100% - ${cut}px) 0, 100% ${cut}px, 100% calc(100% - ${cut}px), calc(100% - ${cut}px) 100%, ${cut}px 100%, 0 calc(100% - ${cut}px), 0 ${cut}px)`,
      boxShadow: `inset 0 0 0 3px ${INK}, inset 0 0 0 8px #efddc4, inset 0 0 0 9.5px ${INK}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '22px',
    });
    outer.appendChild(inner);
    return { outer, inner };
  };
  const big = [ticket(545, 172, 470, 160, -2), ticket(1055, 180, 470, 160, 1.5)];
  // (the rubber stamps of the game's icons, white on clear, inked: a mask over the ink colour)
  const stamp = (file: string): HTMLDivElement => {
    const d = document.createElement('div');
    const url = `url(${import.meta.env.BASE_URL}ending/${file})`;
    Object.assign(d.style, { width: '112px', height: '112px', background: INK, maskImage: url, webkitMaskImage: url, maskSize: 'contain', webkitMaskSize: 'contain', maskRepeat: 'no-repeat', webkitMaskRepeat: 'no-repeat', maskPosition: 'center', webkitMaskPosition: 'center', flex: 'none' } as Partial<CSSStyleDeclaration>);
    return d;
  };
  const icons = [stamp('stamp-wool.png'), stamp('stamp-can.png')];
  const bigNumbers: HTMLSpanElement[] = [];
  big.forEach((b, i) => {
    const icon = icons[i];
    const col = document.createElement('div');
    Object.assign(col.style, { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: '1' });
    const num = document.createElement('span');
    num.style.fontSize = '98px';
    const label = document.createElement('span');
    label.style.fontSize = '32px';
    label.style.opacity = '0.8';
    col.append(num, label);
    b.inner.append(icon, col);
    bigNumbers.push(num);
    num.dataset.label = String(i);
    (b.inner as HTMLDivElement & { label?: HTMLSpanElement }).label = label;
  });
  // (the little ones in two rows, three and two, none quite straight)
  const small = [ticket(400, 356, 372, 96, 2), ticket(800, 348, 372, 96, -1.5), ticket(1200, 358, 372, 96, 2.5), ticket(598, 470, 372, 96, -2.5), ticket(1002, 475, 372, 96, 1.5)];

  // the button: a ticket as the others, in the title's berry, its words in cream; it gives under the pointer and under a press
  const leave = ticket(800, 618, 340, 92, -1);
  leave.outer.id = 'ending-leave';
  leave.outer.setAttribute('role', 'button');
  Object.assign(leave.outer.style, { cursor: 'pointer', pointerEvents: 'none' });
  Object.assign(leave.inner.style, { background: BERRY, boxShadow: `inset 0 0 0 3px ${INK}, inset 0 0 0 8px ${BERRY}, inset 0 0 0 9.5px ${CREAM}`, color: CREAM, fontSize: '44px', transition: 'transform 0.14s cubic-bezier(0.3, 1.7, 0.5, 1)' });
  // (its words in a span of their own: put in the middle of the ticket by their ink, src/hud/words-font.ts)
  const leaveWords = document.createElement('span');
  leave.inner.appendChild(leaveWords);
  let pressed = false;
  /** (what was last written in each big number, which small tickets are on, is the button: for the sound) */
  const shownNumber = ['', ''];
  const on = [false, false, false, false, false];
  let buttonOn = false;
  let over = false;
  let down = false;
  const give = (): void => {
    leave.inner.style.transform = pressed || down ? 'scale(0.93)' : over ? 'scale(1.07) rotate(-1.5deg)' : 'none';
  };
  leave.outer.addEventListener('pointerenter', () => ((over = true), give()));
  leave.outer.addEventListener('pointerleave', () => ((over = false), (down = false), give()));
  leave.outer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    down = true;
    give();
  });
  leave.outer.addEventListener('pointerup', () => ((down = false), give()));
  // (pressed and let go on it: a click; let go elsewhere: nothing)
  leave.outer.addEventListener('click', () => {
    if (pressed) return;
    pressed = true;
    give();
    onLeave();
  });

  let totals = { wool: 0, cans: 0 };
  /** The numbers filled in (null: not yet), so a language switch can write the words again. */
  let filled: EndingTally | null = null;
  /** (how big the button is drawn: smaller in the corner) */
  let leaveSize = 1;
  const fit = (): void => {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    const scale = Math.min(w / 1600, h / 900);
    page.style.transform = `translateX(-50%) scale(${scale})`;
    if (corner) {
      const c = corner();
      const at = cornerSpot(w, h, scale, c);
      leaveSize = c.size;
      leave.outer.style.left = `${at.x.toFixed(1)}px`;
      leave.outer.style.top = `${at.y.toFixed(1)}px`;
      leave.outer.dataset.x = String(at.x);
    }
  };

  /** Write every word and number in the language that is on now. */
  const write = (tally: EndingTally): void => {
    const language = lang();
    const w = wordsIn(language);
    setWords(leaveWords, T().menu.home);
    totals = { wool: tally.wool ?? 0, cans: tally.cans ?? 0 };
    big.forEach((b, i) => {
      const label = (b.inner as HTMLDivElement & { label?: HTMLSpanElement }).label;
      if (label) label.textContent = i === 0 ? w.wool : w.cans;
      // (a long number in a smaller hand, never under 52 px)
      const text = withCommas(i === 0 ? totals.wool : totals.cans);
      bigNumbers[i].style.fontSize = `${Math.max(56, text.length > 7 ? (98 * 7) / text.length : 98)}px`;
    });
    smallLines(tally, language).forEach((line, i) => {
      const inner = small[i].inner;
      inner.replaceChildren();
      const part = (text: string, berry: boolean): HTMLSpanElement => {
        const el = document.createElement('span');
        Object.assign(el.style, berry ? { fontSize: '50px', color: BERRY } : { fontSize: '38px' });
        setWords(el, text);
        return el;
      };
      inner.style.gap = '12px';
      // (a long line in a smaller hand, so it stays on its ticket)
      const long = line.before.length + (line.number ?? '').length + line.after.length;
      const words = part(line.before, false);
      const most = language === 'zh' ? 11 : 19;
      if (long > most) words.style.fontSize = `${Math.max(24, Math.round((38 * most) / long))}px`;
      inner.appendChild(words);
      if (line.number !== null) inner.appendChild(part(line.number, true));
      if (line.after) inner.appendChild(part(line.after, false));
    });
  };
  const stopListening = onLangChange(() => {
    if (filled) write(filled);
  });

  return {
    fill(tally) {
      filled = tally;
      write(tally);
    },
    button() {
      const box = leave.outer.getBoundingClientRect();
      return { up: leave.outer.style.pointerEvents === 'auto', x: box.left + box.width / 2, y: box.top + box.height / 2 };
    },
    draw(t, n, askAt = null, going = null) {
      fit();
      const s = t - n.tallyAt;
      /** Its transform: come in by `scale`, `lift` px down, and once the cloud's front is at it, blown away. */
      const place = (el: HTMLElement, shown: number, scale: number, lift = 0): void => {
        const x = Number(el.dataset.x ?? 0);
        const turn = Number(el.dataset.turn ?? 0);
        if (going) {
          // (no wind: it lifts off, stirring as it did while it waited)
          const g = ticketGone(t - going.at(x), going);
          el.style.opacity = String(Math.max(0, Math.min(1, shown) * g.show));
          el.style.transform = `translate(-50%, -50%) translate(${g.x}px, ${lift + g.y + 3 * Math.sin(t * 1.3 + x * 0.013)}px) rotate(${turn + g.turn + 0.7 * Math.sin(t * 0.9 + x * 0.02)}deg) scale(${scale})`;
          return;
        }
        const blowAt = n.windAt + (x / 1600 + 0.3) / 1.1;
        const b = Math.max(0, t - blowAt) / 0.4;
        const shake = b > 0 && b < 0.2 ? 6 * Math.sin(b * 80) : 0;
        const fly = Math.max(0, b - 0.2) / 0.8;
        el.style.opacity = String(Math.max(0, Math.min(1, shown) * (1 - Math.min(1, fly))));
        // (while it waits it stirs a little in the air, each ticket in its own time)
        const stir = Math.sin(t * 1.3 + x * 0.013);
        el.style.transform = `translate(-50%, -50%) translate(${fly * fly * 1100 + shake}px, ${lift - fly * 120 + 3 * stir}px) rotate(${turn + fly * 70 + 0.7 * Math.sin(t * 0.9 + x * 0.02)}deg) scale(${scale})`;
      };
      // a stamp: from 1.6 times its size down to its own in 0.12 s, a bounce
      const stamped = (v: number): number => (v <= 0 ? 1.6 : v < 0.12 ? 1.6 - 0.6 * (v / 0.12) : popIn(v - 0.12 + 0.17, 0.95, 0.28));
      [COME.wool, COME.cans].forEach((at, i) => {
        const v = s - at;
        place(big[i].outer, v > 0 ? 1 : 0, stamped(v));
        // (its number counts up in 0.7 s)
        const shown = withCommas((i === 0 ? totals.wool : totals.cans) * ease(v / 0.7));
        bigNumbers[i].textContent = shown;
        if (v > 0 && shownNumber[i] !== '' && shown !== shownNumber[i]) say({ beat: 'roll', act: i === 0 ? 'wool' : 'cans' });
        shownNumber[i] = shown;
      });
      COME.small.forEach((at, i) => {
        const v = s - at;
        place(small[i].outer, v > 0 ? 1 : 0, stamped(v) * 0.5 + 0.5, 0);
        if (v > 0 && !on[i]) say({ beat: 'stamp', sheep: i });
        on[i] = v > 0;
      });
      // the button: stamped on as the tickets were; while it waits it breathes a little, to be seen
      const v = askAt === null ? -1 : t - askAt;
      place(leave.outer, v > 0 ? 1 : 0, leaveSize * (stamped(v) * 0.5 + 0.5) * (1 + (pressed ? 0 : 0.025 * Math.sin(Math.max(0, v - 0.5) * 3.2))));
      leave.outer.style.pointerEvents = v > 0 && !pressed ? 'auto' : 'none';
      if (v > 0 && !buttonOn) say({ beat: 'button' });
      buttonOn = v > 0;
    },
    remove() {
      stopListening();
      holder.remove();
    },
  };
}

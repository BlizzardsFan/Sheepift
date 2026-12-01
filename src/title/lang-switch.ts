// The language switch at the bottom left of the title: a little stamped ticket reading
// "EN /" and the word for Chinese in Chinese, the language that is on in ink with a line of the accent under it, the other
// pale. One click turns to the other language, and every word on the page is written again.
import type { Tune } from '../config/tune';
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { shake } from '../hud/juice';
import { T } from '../i18n/index';
import { lang, onLangChange, setLang } from './lang';
import { uiSound } from '../audio/ui';

export interface LangSwitch {
  readonly root: HTMLDivElement;
  /** One frame (`now`: seconds, any clock that only goes forward). */
  step(now: number): void;
  /** It comes in with a pop (the opening) / is there / fades away and takes no more clicks. */
  hide(): void;
  pop(now: number): void;
  leave(time: number): void;
  /** Under the pointer or held (a click then is not for the sheep). */
  readonly busy: boolean;
}

const CSS = `
.title-lang { position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 5; transform-origin: 0 0; user-select: none; -webkit-user-select: none; transition: opacity 0.3s; }
.title-lang button { position: absolute; left: 26px; bottom: 22px; white-space: nowrap; padding: 7px 17px 8px; border: 0; border-radius: 3px; cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent;
  font: 25px/1.2 ${WORDS_FONT}; color: #3a2a33; background: #f6ead6;
  box-shadow: inset 0 0 0 3px #f6ead6, inset 0 0 0 4.5px rgba(58, 42, 51, 0.72), 3px 4px 0 #3a2a33; filter: drop-shadow(3px 5px 4px rgba(74, 61, 92, 0.3)); will-change: transform; transform-origin: 50% 50%; }
.title-lang button.up { filter: drop-shadow(6px 9px 7px rgba(74, 61, 92, 0.28)); }
.title-lang button.down { filter: drop-shadow(1px 2px 2px rgba(74, 61, 92, 0.4)); }
.title-lang button.out { visibility: hidden; }
.title-lang button > span { display: inline-block; padding: 0 1px 1px; border-bottom: 3px solid transparent; }
.title-lang span.off { color: rgba(58, 42, 51, 0.36); }
.title-lang span.on { border-bottom-color: #c9486a; }
.title-lang i { font-style: normal; color: rgba(58, 42, 51, 0.36); padding: 0 7px; }
`;

export function buildLangSwitch(tune: Tune): LangSwitch {
  addWordsFont();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'title-lang';
  const el = document.createElement('button');
  el.type = 'button';
  el.dataset.title = 'lang';
  // (each word in a span of its own inside the one that carries the line under it: the words are
  // moved to the middle of their line, src/hud/words-font.ts, the line under them stays)
  const word = (holder: HTMLElement, text: string): void => {
    const inner = document.createElement('span');
    holder.appendChild(inner);
    setWords(inner, text);
  };
  const en = document.createElement('span');
  word(en, 'EN');
  const slash = document.createElement('i');
  setWords(slash, '/');
  const zh = document.createElement('span');
  word(zh, '中文');
  el.append(en, slash, zh);
  root.appendChild(el);
  document.body.appendChild(root);

  const draw = (): void => {
    en.className = lang() === 'en' ? 'on' : 'off';
    zh.className = lang() === 'zh' ? 'on' : 'off';
    el.setAttribute('aria-label', T().title.langLabel);
  };
  draw();
  onLangChange(draw);

  let clock = 0;
  let hover = false;
  let focus = false;
  let down = false;
  let shown = true;
  let gone = false;
  let size = 1;
  let popAt = -Infinity;
  const cue = { at: -Infinity, time: 0, turn: 0, swell: 0 };
  const ask = (time: number, turn: number, swell: number): void => {
    cue.at = clock;
    cue.time = time;
    cue.turn = turn;
    cue.swell = swell;
  };
  const hoverCue = (): void => ask(tune.get('title.hoverTime'), tune.get('title.hoverTurn'), tune.get('title.hoverWobble'));
  el.addEventListener('pointerenter', () => {
    if (!hover) hoverCue();
    if (!hover) uiSound('hover');
    hover = true;
  });
  el.addEventListener('pointerleave', () => {
    hover = false;
    down = false;
  });
  el.addEventListener('focus', () => {
    if (el.matches(':focus-visible') && !focus) hoverCue();
    focus = el.matches(':focus-visible');
  });
  el.addEventListener('blur', () => (focus = false));
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    down = true;
    ask(tune.get('title.downTime'), tune.get('title.hoverTurn'), tune.get('title.downWobble'));
  });
  el.addEventListener('pointerup', () => (down = false));
  el.addEventListener('click', () => {
    if (gone) return;
    uiSound('lang');
    setLang(lang() === 'en' ? 'zh' : 'en');
    hoverCue();
  });

  const wob = { turn: 0, scale: 1 };
  return {
    root,
    step(now) {
      const dt = Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      // as big as the picture's height says (drawn for 900 px), in a small window too (it used to
      // stop at 0.7, a window 630 px high, and was 1.75 times its share at 640 x 360)
      const k = Math.min(window.innerHeight / 900, window.innerWidth / 900);
      root.style.transform = `translate(0, ${window.innerHeight}px) scale(${k.toFixed(4)})`;
      const lifted = hover || focus;
      const to = down ? tune.get('title.down') : lifted ? tune.get('title.hover') : 1;
      size += (to - size) * Math.min(1, dt * 22);
      shake(now - cue.at, cue.time, cue.turn, cue.swell, wob);
      const t = now - popAt;
      let pop = 1;
      if (t >= 0 && t < 0.5) {
        const rise = Math.min(1, t / 0.11);
        const rest = Math.max(0, (t - 0.11) / 0.39);
        pop = t < 0.11 ? 0.4 + 0.8 * (1 - (1 - rise) ** 3) : 1 + 0.2 * Math.cos(rest * Math.PI * 2.5) * (1 - rest) ** 2;
      }
      const lift = down ? 2 : lifted ? -2.5 : 0;
      el.style.transform = `translate(${(lift * 0.7).toFixed(2)}px, ${lift.toFixed(2)}px) rotate(${(-2 + (wob.turn * 180) / Math.PI).toFixed(3)}deg) scale(${(size * wob.scale * pop).toFixed(4)})`;
      el.classList.toggle('up', lifted && !down);
      el.classList.toggle('down', down);
      el.classList.toggle('out', !shown);
    },
    hide() {
      shown = false;
    },
    pop(now) {
      if (shown) return;
      shown = true;
      popAt = now;
    },
    leave(time) {
      gone = true;
      root.style.transition = `opacity ${time}s`;
      root.style.opacity = '0';
      el.style.pointerEvents = 'none';
    },
    get busy() {
      return hover || down;
    },
  };
}

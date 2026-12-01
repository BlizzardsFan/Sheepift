// The three buttons under the name: rubber-stamp tickets (public/title/btn-*.png), in a row, each
// a little askew. Five states: at rest, under the pointer (lifted, a wobble), pressed (pushed
// onto its thick edge, a wobble), with the keyboard on it (as under the pointer), and greyed.
// They are laid out for a picture 900 px high and scaled with the window.
import type { Tune } from '../config/tune';
import { shake } from '../hud/juice';
import type { Lang } from './lang';
import { uiSound } from '../audio/ui';
import { loadPicture } from '../render/loading';

export type TitleButton = 'new' | 'continue' | 'settings';

export interface TitleButtons {
  readonly root: HTMLDivElement;
  /** One frame (`now`: seconds, any clock that only goes forward). */
  step(now: number): void;
  /** Button `i` comes in now with a pop (the opening: one after the other); all are out of sight until then. */
  hide(): void;
  pop(i: number, now: number): void;
  /** All of them there at once, at rest. */
  showAll(): void;
  /** They fade away over `time` s and take no more clicks. */
  leave(time: number): void;
  /** The words on them in this language from now on. */
  setLang(lang: Lang): void;
  /** Is a button under the pointer or held (the sheep then is not what a click is for)? */
  readonly busy: boolean;
  onClick(fn: (which: TitleButton) => void): void;
  /** For tests and tools. */
  state(): { which: TitleButton; shown: boolean; hover: boolean; down: boolean; off: boolean }[];
}

interface Spec {
  which: TitleButton;
  file: string;
  w: number;
  h: number;
  turn: number;
  dy: number;
}

/** Sizes, turns (degrees) and offsets in the 900 px picture, as drawn. */
const SPECS: readonly Spec[] = [
  { which: 'new', file: 'btn-new', w: 310, h: 92, turn: -1.6, dy: 0 },
  { which: 'continue', file: 'btn-continue', w: 262, h: 82, turn: 1.1, dy: 4 },
  { which: 'settings', file: 'btn-settings', w: 206, h: 82, turn: -0.9, dy: 2 },
];
const GAP = 30;

const CSS = `
.title-buttons { position: fixed; left: 50%; top: 0; width: 0; height: 0; z-index: 5; pointer-events: none; user-select: none; -webkit-user-select: none; transition: opacity 0.3s; }
.title-buttons button { position: absolute; padding: 0; border: 0; background: none center / 100% 100% no-repeat; cursor: pointer; pointer-events: auto; outline: none; -webkit-tap-highlight-color: transparent; filter: drop-shadow(4px 6px 5px rgba(74, 61, 92, 0.34)); will-change: transform; }
.title-buttons button.up { filter: drop-shadow(7px 10px 8px rgba(74, 61, 92, 0.3)); }
.title-buttons button.down { filter: drop-shadow(1px 2px 2px rgba(74, 61, 92, 0.4)); }
.title-buttons button.off { cursor: default; filter: drop-shadow(2px 3px 2px rgba(74, 61, 92, 0.22)); }
.title-buttons button.out { visibility: hidden; }
`;

export function buildTitleButtons(tune: Tune, opts: { lang: Lang; saved: boolean }): TitleButtons {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'title-buttons';
  document.body.appendChild(root);

  const base = `${import.meta.env.BASE_URL}title/`;
  const total = SPECS.reduce((sum, s) => sum + s.w, 0) + GAP * (SPECS.length - 1);
  const listeners: ((which: TitleButton) => void)[] = [];
  let gone = false;

  const items = SPECS.map((spec, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    const off = spec.which === 'continue' && !opts.saved;
    const file = (lang: Lang): string => `${base}${spec.file}${off ? '-off' : ''}-${lang}.png`;
    const face = (lang: Lang): string => `url(${file(lang)})`;
    // (read with the page's models: the title's opening waits for it, src/render/loading.ts)
    void loadPicture(file(opts.lang));
    el.style.backgroundImage = face(opts.lang);
    el.style.width = `${spec.w}px`;
    el.style.height = `${spec.h}px`;
    const before = SPECS.slice(0, i).reduce((sum, s) => sum + s.w + GAP, 0);
    el.style.left = `${-total / 2 + before}px`;
    el.style.top = `${-spec.h / 2 + spec.dy}px`;
    el.dataset.title = spec.which;
    if (off) {
      el.classList.add('off');
      el.disabled = true;
    }
    root.appendChild(el);
    const item = { spec, el, off, face, hover: false, focus: false, down: false, shown: true, cueAt: -Infinity, cueTime: 0, cueTurn: 0, cueSwell: 0, popAt: -Infinity, size: 1 };
    const cue = (time: number, turn: number, swell: number): void => {
      item.cueAt = clock;
      item.cueTime = time;
      item.cueTurn = turn * (i % 2 ? -1 : 1);
      item.cueSwell = swell;
    };
    const hoverCue = (): void => cue(tune.get('title.hoverTime'), tune.get('title.hoverTurn'), tune.get('title.hoverWobble'));
    if (!off) {
      el.addEventListener('pointerenter', () => {
        if (!item.hover) hoverCue();
        if (!item.hover) uiSound('hover');
        item.hover = true;
      });
      el.addEventListener('pointerleave', () => {
        item.hover = false;
        item.down = false;
      });
      el.addEventListener('focus', () => {
        if (el.matches(':focus-visible') && !item.focus) hoverCue();
        item.focus = el.matches(':focus-visible');
      });
      el.addEventListener('blur', () => (item.focus = false));
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        item.down = true;
        uiSound('press');
        cue(tune.get('title.downTime'), tune.get('title.hoverTurn'), tune.get('title.downWobble'));
      });
      // (pressed and let go on the button: a click; let go elsewhere: nothing)
      el.addEventListener('pointerup', () => (item.down = false));
      el.addEventListener('click', () => {
        if (gone) return;
        cue(tune.get('title.hoverTime'), tune.get('title.hoverTurn'), tune.get('title.hoverWobble'));
        for (const fn of listeners) fn(spec.which);
      });
    }
    return item;
  });

  let clock = 0;
  const wob = { turn: 0, scale: 1 };
  const place = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // as big as the picture's height says, smaller where the row would not fit across
    const k = Math.min(h / 900, (w * 0.94) / total);
    root.style.transform = `translate(0, ${Math.round(h * tune.get('title.buttonsY'))}px) scale(${k.toFixed(4)})`;
  };

  return {
    root,
    step(now) {
      const dt = Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      place();
      for (const it of items) {
        const lifted = (it.hover || it.focus) && !it.off;
        const to = it.down ? tune.get('title.down') : lifted ? tune.get('title.hover') : 1;
        it.size += (to - it.size) * Math.min(1, dt * 22);
        shake(now - it.cueAt, it.cueTime, it.cueTurn, it.cueSwell, wob);
        // Coming in: from small, past its size and back (the pop the things on the meadow come in with).
        const t = now - it.popAt;
        let pop = 1;
        if (t >= 0 && t < 0.5) {
          const rise = Math.min(1, t / 0.11);
          const rest = Math.max(0, (t - 0.11) / 0.39);
          pop = t < 0.11 ? 0.4 + 0.8 * (1 - (1 - rise) ** 3) : 1 + 0.2 * Math.cos(rest * Math.PI * 2.5) * (1 - rest) ** 2;
        }
        const lift = it.down ? 2.5 : lifted ? -3 : 0;
        const turn = it.spec.turn + (wob.turn * 180) / Math.PI;
        it.el.style.transform = `translate(${(lift * 0.7).toFixed(2)}px, ${lift.toFixed(2)}px) rotate(${turn.toFixed(3)}deg) scale(${(it.size * wob.scale * pop).toFixed(4)})`;
        it.el.classList.toggle('up', lifted && !it.down);
        it.el.classList.toggle('down', it.down);
        it.el.classList.toggle('out', !it.shown);
      }
    },
    hide() {
      for (const it of items) it.shown = false;
    },
    pop(i, now) {
      const it = items[i];
      if (!it) return;
      it.shown = true;
      it.popAt = now;
    },
    showAll() {
      for (const it of items) {
        it.shown = true;
        it.popAt = -Infinity;
      }
    },
    leave(time) {
      gone = true;
      root.style.transition = `opacity ${time}s`;
      root.style.opacity = '0';
      for (const it of items) it.el.style.pointerEvents = 'none';
    },
    setLang(lang) {
      for (const it of items) it.el.style.backgroundImage = it.face(lang);
      // (both languages' pictures are fetched once, so the switch shows at once)
    },
    get busy() {
      return items.some((it) => it.hover || it.down);
    },
    onClick: (fn) => void listeners.push(fn),
    state: () => items.map((it) => ({ which: it.spec.which, shown: it.shown, hover: it.hover, down: it.down, off: it.off })),
  };
}

// "New game" over a saved game asks first: a little stamped note pops up over the button ("Start
// over? Click again"), with the same wobble the buttons have; a second click on the button within
// save.confirmFor s starts over. A click anywhere else, or the time running out, takes the
// question back (the pointer moving off the button does not).
import type { Tune } from '../config/tune';
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { shake } from '../hud/juice';
import { onLangChange, T } from '../i18n/index';
import { uiSound } from '../audio/ui';

export interface AgainNote {
  /** Is the question up (a click on the button now starts over)? */
  readonly asking: boolean;
  ask(now: number): void;
  drop(): void;
  step(now: number): void;
}

const CSS = `
.title-again { position: absolute; white-space: nowrap; padding: 7px 18px 8px; border-radius: 3px; pointer-events: none;
  font: 30px/1.2 ${WORDS_FONT}; color: #3a2a33; background: #f6ead6;
  box-shadow: inset 0 0 0 3px #f6ead6, inset 0 0 0 4.5px rgba(58, 42, 51, 0.72), 3px 4px 0 #3a2a33; filter: drop-shadow(3px 5px 4px rgba(74, 61, 92, 0.3));
  transform-origin: 50% 100%; will-change: transform, opacity; }
.title-again b { font-weight: normal; color: #c9486a; }
`;

/** `button`: the "new game" button; the note is put in its row (the same scale), over it. */
export function buildAgainNote(tune: Tune, button: HTMLElement): AgainNote {
  addWordsFont();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'title-again';
  el.dataset.title = 'again';
  button.parentElement!.appendChild(el);
  // (the words in a span of their own: they are put in the middle of the note, src/hud/words-font.ts)
  const words = document.createElement('span');
  el.appendChild(words);
  const write = (): void => {
    setWords(words, T().title.newAgain);
  };
  write();
  onLangChange(write);

  let asking = false;
  let askedAt = -Infinity;
  let shown = 0;
  let clock = 0;
  const wob = { turn: 0, scale: 1 };
  el.style.opacity = '0';

  const note: AgainNote = {
    get asking() {
      return asking;
    },
    ask(now) {
      if (!asking) uiSound('again');
      asking = true;
      askedAt = now;
    },
    drop() {
      asking = false;
    },
    step(now) {
      const dt = Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      if (asking && now - askedAt > tune.get('save.confirmFor')) asking = false;
      shown += ((asking ? 1 : 0) - shown) * Math.min(1, dt / Math.max(0.02, tune.get('save.noteIn')) * 2.2);
      if (!asking && shown < 0.01) shown = 0;
      // (over the button's middle, standing on its top edge)
      const left = button.offsetLeft + button.offsetWidth / 2 - el.offsetWidth / 2;
      const top = button.offsetTop - el.offsetHeight - 14;
      shake(now - askedAt, tune.get('title.hoverTime'), tune.get('title.hoverTurn') * 2, tune.get('title.hoverWobble') * 2, wob);
      const rise = (1 - shown) * 10;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.opacity = shown.toFixed(3);
      el.style.transform = `translateY(${rise.toFixed(2)}px) rotate(${(-2 + (wob.turn * 180) / Math.PI).toFixed(3)}deg) scale(${((0.85 + 0.15 * shown) * wob.scale).toFixed(4)})`;
    },
  };
  // (a click anywhere but on the button takes the question back)
  window.addEventListener('pointerdown', (e) => {
    if (asking && e.target !== button) asking = false;
  });
  return note;
}

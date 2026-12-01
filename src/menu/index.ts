// The menu: a rubber-stamped paper panel over the game, with the sound and music volumes, the
// language, full screen, back to the title, and "resume". Opened by the little stamped ticket at
// the top right of every level (a gear), by Esc when nothing is in the hand, and on the title by
// its "settings" button. While it is open the level stands still (src/menu/stop.ts) and the picture
// goes on being drawn; Esc, the cross, "resume" or a click beside the panel closes it.
//
// It looks as the title's buttons do (one ink, a paper ticket, a thin stamped frame, a thick edge
// at the bottom right) and moves as they do: lifted under the pointer (menu.hover), pushed when
// pressed (menu.down), a short wobble each time that changes (src/hud/juice.ts), and it comes in
// with the same pop. The words are from the text table (src/i18n/**) and change with the language.
//
// ?variant=menubtn=replace (default): on the first level the ticket takes the loudspeaker's place
// (the sound is set in the menu); =beside: the loudspeaker stays, the ticket is beside it.
import type { GameTime } from '../main';
import type { Ctx } from '../main';
import { musicVolume, onMusicVolume, onSfxVolume, setMusicVolume, setSfxVolume, sfxVolume } from '../audio/levels';
import { backToTitle } from '../game/saving';
import { counterScale } from '../hud/layout';
import { addWordsFont, setWords, WORDS_FONT } from '../hud/words-font';
import { cornerBoxes, cornerPlace, cornerWay, setCornerRoom, withRoom } from '../hud/corner';
import type { Box } from '../hud/corner';
import { shake } from '../hud/juice';
import { WOOL } from '../hud/parts';
import { lang, onLangChange, setLang, T } from '../i18n/index';
import type { Lang } from '../i18n/index';
import { rulesHere } from '../levels/rules';
import { titleWanted } from '../title/on';
import { loudness, toggled } from '../ui/volume';
import { canFullscreen, framedFullscreen, fullscreenOn, onFramedFullscreen, onFullscreen, toggleFullscreen } from './fullscreen';
import { paintOverHeld } from '../render/hold';
import { onQualityChange, QUALITIES, quality, setQuality } from '../render/quality';
import { setMenuOpener } from './open';
import { askTwice } from './ask-twice';
import { uiSound } from '../audio/ui';
import type { Stop } from './stop';

export type MenuButtonPlace = 'replace' | 'beside';

/** ?variant=menubtn=... (pure). */
export function menuButtonPlace(search: string): MenuButtonPlace {
  for (const v of new URLSearchParams(search).getAll('variant')) {
    for (const part of v.split(',')) {
      const [name, value] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'menubtn' && (value === 'replace' || value === 'beside')) return value;
    }
  }
  return 'replace';
}

/**
 * How big the panel is drawn at `t` s after it began to come in (pure): the title buttons' pop
 * (from `from`, past its size by `over` at `rise` s, a couple of dying swings back to it by 0.5 s).
 * The title's buttons: from 0.4, over 0.2, rise 0.11.
 */
export function popAt(t: number, from = 0.4, over = 0.2, rise = 0.11): number {
  if (!(t >= 0)) return from;
  if (t >= 0.5) return 1;
  if (t < rise) return from + (1 + over - from) * (1 - (1 - t / rise) ** 3);
  const rest = (t - rise) / (0.5 - rise);
  return 1 + over * Math.cos(rest * Math.PI * 2.5) * (1 - rest) ** 2;
}

export interface MenuTools {
  open(): void;
  close(): void;
  state(): { open: boolean; shown: number; stopped: boolean; ticket: boolean; place: MenuButtonPlace; confirming: boolean };
  /** The top right corner as it is now, in CSS pixels of the page: the ticket's box and the counters' (top to bottom). */
  corner(): { ticket: Box; counters: Box[] };
}

const INK = '#3a2a33';
const PAPER = '#f5e9d5';
const SHADE = 'rgba(74, 61, 92, ';
/** Each level's own colour (the price strips, the hovered edge). */
const ACCENT: Record<string, string> = { older: '#c9486a', level1: '#c9486a', level2: '#4d68b8', level3: '#d6a02e' };
const FONT = WORDS_FONT;

const css = (base: string, accent: string): string => `
.menu-ico { display: inline-block; flex: none; width: 1em; height: 1em; background: currentColor; -webkit-mask: var(--ico) center / contain no-repeat; mask: var(--ico) center / contain no-repeat; }
.menu-ticket { position: fixed; z-index: 6; padding: 0; border: 0; border-radius: 4px; cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; color: ${INK}; background: ${PAPER};
  box-shadow: inset 0 0 0 3px ${PAPER}, inset 0 0 0 4.5px rgba(58, 42, 51, 0.84), 3px 4px 0 ${INK}; filter: drop-shadow(3px 5px 4px ${SHADE}0.3)); will-change: transform; transform-origin: 50% 50%; display: flex; align-items: center; justify-content: center; }
.menu-ticket .menu-ico { width: 66%; height: 66%; }
body.title-up .menu-ticket { visibility: hidden; }
.menu-replace #speaker { display: none !important; }
.menu-veil { position: fixed; inset: 0; z-index: 30; background: ${SHADE}0.3); opacity: 0; pointer-events: none; }
.menu-veil.on { pointer-events: auto; }
.menu-box { position: fixed; left: 50%; top: 50%; width: 0; height: 0; z-index: 31; pointer-events: none; }
.menu-panel { position: absolute; left: 0; top: 0; width: 640px; box-sizing: border-box; padding: 30px 40px 34px; color: ${INK}; background: ${PAPER}; border-radius: 6px;
  font: 30px/1.2 ${FONT}; user-select: none; -webkit-user-select: none; transform-origin: 50% 50%; will-change: transform, opacity; opacity: 0; visibility: hidden;
  box-shadow: inset 0 0 0 9px ${PAPER}, inset 0 0 0 11px rgba(58, 42, 51, 0.84), 7px 9px 0 ${INK}; filter: drop-shadow(8px 12px 10px ${SHADE}0.3)); }
.menu-panel.on { pointer-events: auto; visibility: visible; }
.menu-head { display: flex; align-items: center; gap: 12px; margin: 0 0 18px; font-size: 40px; }
.menu-head .menu-ico { width: 40px; height: 40px; }
.menu-head h2 { flex: 1; margin: 0; font: inherit; }
.menu-row { display: flex; align-items: center; gap: 14px; min-height: 64px; }
.menu-row .label { width: 186px; flex: none; white-space: nowrap; }
.menu-panel button { font: inherit; color: inherit; border: 0; padding: 0; background: none; cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; will-change: transform; transform-origin: 50% 50%; }
.menu-x, .menu-tog { width: 48px; height: 48px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 4px; }
.menu-x .menu-ico, .menu-tog .menu-ico { width: 38px; height: 38px; }
.menu-tog.off { color: rgba(58, 42, 51, 0.45); }
.menu-slider { position: relative; flex: 1; height: 44px; cursor: pointer; touch-action: none; }
.menu-slider .groove { position: absolute; left: 0; right: 0; top: 50%; height: 12px; margin-top: -6px; border-radius: 6px; background: #e4d6bd; box-shadow: inset 0 0 0 1.5px rgba(58, 42, 51, 0.5); overflow: hidden; }
.menu-slider .fill { position: absolute; left: 0; top: 0; bottom: 0; background: ${accent}; }
.menu-slider .knob { position: absolute; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px; background: url(${base}${WOOL.file}) center / 100% 100% no-repeat; filter: drop-shadow(1px 3px 2px ${SHADE}0.4)); will-change: transform; }
.menu-pct { width: 74px; flex: none; text-align: right; font-size: 26px; }
.menu-chip { padding: 5px 16px 6px !important; border-radius: 4px; color: rgba(58, 42, 51, 0.5) !important; }
.menu-chip.on { color: ${INK} !important; box-shadow: inset 0 0 0 2px ${PAPER}, inset 0 0 0 3.5px rgba(58, 42, 51, 0.84), 3px 4px 0 ${INK}; background: ${PAPER} !important; }
.menu-btn { display: flex; align-items: center; gap: 12px; white-space: nowrap; padding: 8px 20px 9px !important; border-radius: 4px; background: ${PAPER} !important;
  box-shadow: inset 0 0 0 3px ${PAPER}, inset 0 0 0 4.5px rgba(58, 42, 51, 0.84), 4px 5px 0 ${INK}; }
.menu-btn .menu-ico { width: 32px; height: 32px; }
.menu-btn.ask { color: ${accent} !important; box-shadow: inset 0 0 0 3px ${PAPER}, inset 0 0 0 4.5px ${accent}, 4px 5px 0 ${INK}; }
.menu-btn.up, .menu-chip.up, .menu-ticket.up { filter: drop-shadow(5px 8px 6px ${SHADE}0.28)); }
.menu-btn.down, .menu-ticket.down { box-shadow: inset 0 0 0 3px ${PAPER}, inset 0 0 0 4.5px rgba(58, 42, 51, 0.84), 1px 1px 0 ${INK}; }
.menu-actions { justify-content: space-between; margin-top: 16px; }
.menu-actions .menu-btn { width: 238px; box-sizing: border-box; justify-content: center; font-size: 28px; }
.menu-btn span { white-space: nowrap; }
`;

interface Juicy {
  el: HTMLElement;
  turn: number;
  hover: boolean;
  down: boolean;
  size: number;
  cueAt: number;
  cueTime: number;
  cueTurn: number;
  cueSwell: number;
  cueSide: number;
}

/** buildScene calls this once, on every page. `own`: the page's own clock (it goes on while the level is stopped). */
export function installMenu(ctx: Ctx, stop: Stop, own: GameTime): MenuTools {
  const { tune, renderer, press } = ctx;
  const search = window.location.search;
  const level = rulesHere().id;
  // (the title's page stays the first level's once the game has begun there: the title is over
  // when its mark on the body, there while it was up, is gone; from then on it is a level's menu)
  let onTitle = titleWanted();
  let titleSeen = false;
  const place = menuButtonPlace(search);
  const way = cornerWay(search);
  // (on the first level the loudspeaker is there; =replace: the menu takes its place)
  if (rulesHere().speaker && place === 'replace') document.documentElement.classList.add('menu-replace');
  const beside = rulesHere().speaker && place === 'beside';
  const base = import.meta.env.BASE_URL;
  const icon = (name: string): string => `url(${base}ui/icons/menu-${name}.png)`;
  addWordsFont();
  const style = document.createElement('style');
  style.textContent = css(base, ACCENT[level] ?? ACCENT.level1);
  document.head.appendChild(style);

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement | null, ico?: string): HTMLElementTagNameMap[K] => {
    const el = document.createElement(tag);
    el.className = cls;
    if (ico) {
      const i = document.createElement('i');
      i.className = 'menu-ico';
      i.style.setProperty('--ico', icon(ico));
      el.appendChild(i);
    }
    parent?.appendChild(el);
    return el;
  };
  const setIcon = (el: HTMLElement, name: string): void => el.querySelector<HTMLElement>('.menu-ico')?.style.setProperty('--ico', icon(name));
  const text = (parent: HTMLElement, cls = ''): HTMLSpanElement => make('span', cls, parent);

  // ----- what moves as the title's buttons do
  const juicies: Juicy[] = [];
  const juicy = (el: HTMLElement, turn = 0): Juicy => {
    const j: Juicy = { el, turn, hover: false, down: false, size: 1, cueAt: -Infinity, cueTime: 0, cueTurn: 0, cueSwell: 0, cueSide: 1 };
    const cue = (time: number, swell: number, turnBy: number, strength = 1): void => {
      j.cueAt = own.now;
      j.cueTime = time;
      j.cueSwell = swell * strength;
      j.cueTurn = turnBy * strength;
      j.cueSide = Math.random() < 0.5 ? -1 : 1;
    };
    const hoverCue = (strength = 1): void => cue(tune.get('menu.hoverTime'), tune.get('menu.hoverWobble'), tune.get('menu.hoverTurn'), strength);
    el.addEventListener('pointerenter', () => {
      if (!j.hover) hoverCue();
      if (!j.hover) uiSound('hover');
      j.hover = true;
    });
    el.addEventListener('pointerleave', () => {
      if (j.hover) hoverCue(0.5);
      j.hover = false;
      j.down = false;
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      j.down = true;
      uiSound('press');
      cue(tune.get('menu.downTime'), tune.get('menu.downWobble'), 0);
    });
    el.addEventListener('pointerup', () => {
      if (j.down) hoverCue();
      j.down = false;
    });
    juicies.push(j);
    return j;
  };
  const wob = { turn: 0, scale: 1 };
  const stepJuice = (dt: number): void => {
    for (const j of juicies) {
      const to = j.down ? tune.get('menu.down') : j.hover ? tune.get('menu.hover') : 1;
      j.size += (to - j.size) * (1 - Math.exp(-tune.get('menu.follow') * dt));
      shake(own.now - j.cueAt, j.cueTime, j.cueTurn * j.cueSide, j.cueSwell, wob);
      j.el.style.transform = `rotate(${(j.turn + (wob.turn * 180) / Math.PI).toFixed(3)}deg) scale(${(j.size * wob.scale).toFixed(4)})`;
      j.el.classList.toggle('up', j.hover && !j.down);
      j.el.classList.toggle('down', j.down);
    }
  };

  // ----- the ticket that opens it (not on the title: it has its own "settings")
  const ticket = make('button', 'menu-ticket', document.body, 'gear');
  ticket.type = 'button';
  ticket.dataset.menu = 'ticket';
  if (onTitle) ticket.style.display = 'none';
  const ticketJuice = juicy(ticket, tune.get('menu.ticketTilt'));
  const placeTicket = (): void => {
    const canvas = renderer.domElement;
    const box = canvas.getBoundingClientRect();
    const k = counterScale(canvas.clientWidth, canvas.clientHeight, 1, tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const size = tune.get('menu.ticketSize') * k;
    ticket.style.width = ticket.style.height = `${size}px`;
    ticketJuice.turn = tune.get('menu.ticketTilt');
    // In the very corner; the counters make room for it (left of it, or under it: ../hud/corner.ts).
    // (=beside, on the first level: the loudspeaker in its row, on its left)
    const speaker = beside ? document.getElementById('speaker') : null;
    const by = speaker && speaker.offsetWidth > 0 ? speaker.offsetWidth : undefined;
    const at = cornerPlace(way, canvas.clientWidth, cornerBoxes(), size, tune.get('menu.cornerX') * k, tune.get('counter.y') * k, tune.get('menu.ticketGap') * k, by);
    setCornerRoom(at.room);
    ticket.style.left = `${box.left + at.left}px`;
    ticket.style.top = `${box.top + at.top}px`;
    if (speaker && at.beside) {
      speaker.style.left = `${box.left + at.beside.left}px`;
      speaker.style.top = `${box.top + at.beside.top}px`;
    }
  };

  // Over a page change it is drawn into the kept frame (src/render/hold.ts) as it stands, so it does
  // not go before the picture does: the paper, its stamped frame and thick edge, the gear in ink.
  // (the gear asked for now, once: asked for only as the page goes, it may still be coming when it has gone)
  const gear = new Image();
  gear.src = `${base}ui/icons/menu-gear.png`;
  paintOverHeld(async (g, k) => {
    // (as it stands: faded away over a change of level, not in the frame either)
    const seen = Number(getComputedStyle(ticket).opacity);
    if (ticket.offsetWidth === 0 || !(seen > 0.01)) return;
    const r = ticket.getBoundingClientRect();
    const img = gear;
    await img.decode();
    const s = r.width;
    // the gear in ink: its alpha, filled
    const ink = document.createElement('canvas');
    ink.width = ink.height = Math.max(1, Math.ceil(s * 0.66 * k));
    const ig = ink.getContext('2d')!;
    ig.drawImage(img, 0, 0, ink.width, ink.height);
    ig.globalCompositeOperation = 'source-in';
    ig.fillStyle = INK;
    ig.fillRect(0, 0, ink.width, ink.height);
    g.save();
    g.globalAlpha = Math.min(1, seen);
    g.translate(r.left + s / 2, r.top + s / 2);
    g.rotate((ticketJuice.turn * Math.PI) / 180);
    const box = (inset: number): void => {
      g.beginPath();
      g.roundRect(-s / 2 + inset, -s / 2 + inset, s - 2 * inset, s - 2 * inset, 4);
    };
    g.filter = `drop-shadow(${3 * k}px ${5 * k}px ${4 * k}px ${SHADE}0.3))`;
    g.fillStyle = INK;
    g.translate(3, 4);
    box(0);
    g.fill();
    g.translate(-3, -4);
    g.filter = 'none';
    g.fillStyle = PAPER;
    box(0);
    g.fill();
    g.strokeStyle = 'rgba(58, 42, 51, 0.84)';
    g.lineWidth = 1.5;
    box(3.75);
    g.stroke();
    g.drawImage(ink, -s * 0.33, -s * 0.33, s * 0.66, s * 0.66);
    g.restore();
  }, 6); // (6: the ticket's z-index, in the style above)

  // ----- the panel
  const veil = make('div', 'menu-veil', document.body);
  const box = make('div', 'menu-box', document.body);
  const panel = make('div', 'menu-panel', box);
  panel.setAttribute('role', 'dialog');
  panel.dataset.menu = 'panel';
  const head = make('div', 'menu-head', panel, 'gear');
  const heading = make('h2', '', head);
  const cross = make('button', 'menu-x', head, 'close');
  cross.dataset.menu = 'close';
  juicy(cross);

  const slider = (name: 'sound' | 'music'): { row: HTMLElement; label: HTMLSpanElement; tog: HTMLButtonElement; draw(): void } => {
    const row = make('div', 'menu-row', panel);
    row.dataset.menu = name;
    const tog = make('button', 'menu-tog', row, name);
    juicy(tog);
    const label = text(row, 'label');
    const bar = make('div', 'menu-slider', row);
    const groove = make('div', 'groove', bar);
    const fill = make('div', 'fill', groove);
    const knob = make('div', 'knob', bar);
    const pct = text(row, 'menu-pct');
    const get = (): number => (name === 'sound' ? loudness(sfxVolume()) : musicVolume());
    let knobCue = -Infinity;
    const set = (v: number, keep: boolean): void => {
      const n = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
      if (name === 'sound') setSfxVolume(n <= 0 ? { level: sfxVolume().level, muted: true } : { level: n, muted: false }, keep);
      else setMusicVolume(n, keep);
    };
    const draw = (): void => {
      const v = get();
      fill.style.width = `${(v * 100).toFixed(1)}%`;
      knob.style.left = `${(v * 100).toFixed(1)}%`;
      setWords(pct, `${Math.round(v * 100)}%`);
      const off = v <= 0.005;
      tog.classList.toggle('off', off);
      setIcon(tog, off ? `${name}-off` : name);
      tog.setAttribute('aria-label', off ? T().menu.unmute : T().menu.mute);
    };
    // (a press anywhere on it: the knob goes there; held, it follows; kept in the browser when let go)
    let held: number | null = null;
    const at = (e: PointerEvent): number => {
      const r = groove.getBoundingClientRect();
      return (e.clientX - r.left) / Math.max(1, r.width);
    };
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      held = e.pointerId;
      try {
        bar.setPointerCapture(e.pointerId);
      } catch {
        // (gone already)
      }
      knobCue = own.now;
      set(at(e), false);
    });
    bar.addEventListener('pointermove', (e) => {
      if (held === e.pointerId) set(at(e), false);
    });
    const end = (e: PointerEvent): void => {
      if (held !== e.pointerId) return;
      held = null;
      set(get(), true);
      if (name === 'sound') uiSound('sample');
      knobCue = own.now;
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    let musicBack = MUSIC_BACK;
    tog.addEventListener('click', () => {
      uiSound((name === 'sound' ? !sfxVolume().muted : musicVolume() > 0.005) ? 'tapeOn' : 'tapeOff');
      if (name === 'sound') setSfxVolume(toggled(sfxVolume()));
      else {
        const v = musicVolume();
        if (v > 0.005) musicBack = v;
        setMusicVolume(v > 0.005 ? 0 : musicBack);
      }
    });
    if (name === 'sound') onSfxVolume(draw);
    else onMusicVolume(draw);
    const knobWob = { turn: 0, scale: 1 };
    knobSteps.push(() => {
      shake(own.now - knobCue, tune.get('menu.hoverTime'), tune.get('menu.hoverTurn') * 4, tune.get('menu.downWobble') * 2, knobWob);
      const big = held !== null ? tune.get('menu.hover') : 1;
      knob.style.transform = `rotate(${((knobWob.turn * 180) / Math.PI).toFixed(2)}deg) scale(${(big * knobWob.scale).toFixed(4)})`;
    });
    return { row, label, tog, draw };
  };
  const knobSteps: (() => void)[] = [];
  const MUSIC_BACK = 0.6;
  const sound = slider('sound');
  const music = slider('music');

  const langRow = make('div', 'menu-row', panel, 'globe');
  langRow.dataset.menu = 'lang';
  const langLabel = text(langRow, 'label');
  const chips = (['en', 'zh'] as Lang[]).map((l) => {
    const b = make('button', 'menu-chip', langRow);
    // (each in its own language, whichever is on; the words in a span, so they are placed in the chip)
    setWords(text(b), l === 'en' ? 'English' : '中文');
    b.dataset.lang = l;
    b.addEventListener('click', () => {
      uiSound('lang');
      setLang(l);
    });
    juicy(b);
    return b;
  });

  // (the picture's quality: src/render/quality.ts)
  const qualityRow = make('div', 'menu-row', panel, 'quality');
  qualityRow.dataset.menu = 'quality';
  const qualityLabel = text(qualityRow, 'label');
  const qualityChips = QUALITIES.map((q) => {
    const b = make('button', 'menu-chip', qualityRow);
    const words = text(b);
    b.dataset.quality = q;
    b.addEventListener('click', () => {
      uiSound('lang');
      setQuality(q);
    });
    juicy(b);
    return { b, words, q };
  });

  const fullRow = make('div', 'menu-row', panel);
  const full = make('button', 'menu-btn', fullRow, 'fullscreen');
  full.dataset.menu = 'fullscreen';
  const fullText = text(full);
  juicy(full);
  // (full screen from the page around this one: only Esc takes it out, so the button only says so)
  full.addEventListener('click', () => {
    if (!framedFullscreen()) toggleFullscreen();
  });
  if (!canFullscreen()) fullRow.style.display = 'none';

  const actions = make('div', 'menu-row menu-actions', panel);
  const resume = make('button', 'menu-btn', actions, 'play');
  resume.dataset.menu = 'resume';
  const resumeText = text(resume);
  juicy(resume, -1);
  const home = make('button', 'menu-btn', actions, 'home');
  home.dataset.menu = 'home';
  const homeText = text(home);
  juicy(home, 1);
  if (onTitle) home.style.display = 'none';
  // (on the title there is nothing to resume, and no title to go back to: the row of both goes,
  // with no room kept for it; the cross shuts the menu there)
  if (onTitle) actions.style.display = 'none';

  // ----- back to the title: a second click within save.confirmFor s (src/menu/ask-twice.ts); a click
  // elsewhere on the menu, or the menu opened again, takes it back; the pointer moving off it does not
  const ask = askTwice(() => tune.get('save.confirmFor'));
  const confirming = (): boolean => ask.on(own.now);
  const drawHome = (): void => {
    home.classList.toggle('ask', confirming());
    setWords(homeText, confirming() ? T().menu.homeAgain : T().menu.home);
  };
  home.addEventListener('click', () => {
    const was = ask.press(own.now);
    drawHome();
    if (was === 'go') backToTitle();
  });
  panel.addEventListener('pointerdown', (e) => {
    if (!home.contains(e.target as Node)) {
      ask.drop();
      drawHome();
    }
  });

  const write = (): void => {
    setWords(heading, T().menu.heading);
    cross.setAttribute('aria-label', T().menu.close);
    ticket.setAttribute('aria-label', T().menu.open);
    setWords(sound.label, T().menu.sound);
    setWords(music.label, T().menu.music);
    setWords(langLabel, T().menu.language);
    for (const c of chips) c.classList.toggle('on', c.dataset.lang === lang());
    setWords(qualityLabel, T().menu.quality);
    for (const c of qualityChips) {
      setWords(c.words, T().menu[c.q]);
      c.b.classList.toggle('on', c.q === quality());
    }
    setWords(fullText, framedFullscreen() ? T().menu.escToExit : fullscreenOn() ? T().menu.windowed : T().menu.fullscreen);
    setIcon(full, 'fullscreen');
    setWords(resumeText, T().menu.resume);
    drawHome();
    sound.draw();
    music.draw();
    document.documentElement.lang = lang() === 'zh' ? 'zh-Hans' : 'en';
  };
  write();
  onLangChange(write);
  onFullscreen(write);
  onFramedFullscreen(write);
  onQualityChange(write);

  // ----- open and shut
  let open = false;
  let openedAt = -Infinity;
  let closedAt = -Infinity;
  let shown = 0;
  const show = (): void => {
    if (open) return;
    open = true;
    openedAt = own.now;
    uiSound('open');
    ask.drop();
    write();
    stop.set(true);
    panel.classList.add('on');
    veil.classList.add('on');
  };
  const hide = (): void => {
    if (!open) return;
    open = false;
    closedAt = own.now;
    uiSound('close');
    stop.set(false);
    panel.classList.remove('on');
    veil.classList.remove('on');
    for (const j of juicies) j.hover = j.down = false;
  };
  setMenuOpener(show);
  ticket.addEventListener('click', () => (open ? hide() : show()));
  cross.addEventListener('click', hide);
  resume.addEventListener('click', hide);
  veil.addEventListener('pointerdown', hide);
  // Esc: shuts it; opens it when nothing is in the hand (looked at before the hand's own Esc, which
  // lets go of what it holds) and nothing else took this Esc on its way (a placing tool it takes
  // out of, which says so with preventDefault): so that is known once the key has gone everywhere.
  let free = false;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      free = false;
      if (open) hide();
      else free = !onTitle && !press.busy && !document.body.classList.contains('title-up');
    },
    true,
  );
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || !free) return;
    free = false;
    if (!e.defaultPrevented) show();
  });

  const placePanel = (): void => {
    const k = Math.min(window.innerHeight / 900, window.innerWidth / 640);
    box.style.transform = `scale(${k.toFixed(4)})`;
  };

  let last = own.now;
  own.onTick(() => {
    const dt = Math.min(0.1, Math.max(0, own.now - last));
    last = own.now;
    if (onTitle) {
      const up = document.body.classList.contains('title-up');
      titleSeen ||= up;
      if (titleSeen && !up) {
        onTitle = false;
        ticket.style.display = '';
        home.style.display = '';
        actions.style.display = '';
      }
    }
    placeTicket();
    placePanel();
    stepJuice(dt);
    if (open) for (const f of knobSteps) f();
    if (open && confirming() === false && home.classList.contains('ask')) drawHome();
    // coming in: the pop; going: smaller and gone quickly
    const fade = Math.max(0.02, tune.get('menu.closeTime'));
    const out = (own.now - closedAt) / fade;
    const rise = tune.get('menu.popRise');
    shown = open ? Math.min(1, (own.now - openedAt) / rise) : Math.max(0, 1 - out);
    const size = open ? popAt(own.now - openedAt, tune.get('menu.popFrom'), tune.get('menu.popOver'), rise) : 1 - 0.12 * Math.min(1, out);
    panel.style.opacity = shown.toFixed(3);
    panel.style.visibility = shown > 0 ? 'visible' : 'hidden';
    panel.style.transform = `translate(-50%, -50%) rotate(${tune.get('menu.tilt')}deg) scale(${size.toFixed(4)})`;
    veil.style.opacity = (open ? Math.min(1, (own.now - openedAt) / Math.max(0.02, tune.get('menu.veilTime'))) : Math.max(0, 1 - (own.now - closedAt) / Math.max(0.02, tune.get('menu.veilTime')))).toFixed(3);
  });

  const tools: MenuTools = {
    open: show,
    close: hide,
    state: () => ({ open, shown, stopped: stop.stopped, ticket: !onTitle, place, confirming: confirming() }),
    corner: () => {
      const c = renderer.domElement.getBoundingClientRect();
      const t = ticket.getBoundingClientRect();
      const page = (b: Box): Box => ({ left: b.left + c.left, right: b.right + c.left, top: b.top + c.top, bottom: b.bottom + c.top });
      return { ticket: { left: t.left, right: t.right, top: t.top, bottom: t.bottom }, counters: cornerBoxes().map((b) => page(withRoom(b))) };
    },
  };
  // (window.__game.menu, tests and tools)
  const offTools = own.onTick(() => {
    const g = window.__game;
    if (!g) return;
    offTools();
    (g as unknown as { menu: MenuTools }).menu = tools;
    g._register({ state: () => ({ menu: tools.state() }) });
  });
  return tools;
}

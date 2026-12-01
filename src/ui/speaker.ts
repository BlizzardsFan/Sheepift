// A little paper loudspeaker under the wool counter: a click turns the sound off (a piece of tape
// goes over it) and on again; held, or dragged up and down, a strip comes out with a lump of wool
// on it that is the volume. Kept in the browser.
import type { Ctx } from '../main';
import { counterScale } from '../hud/layout';
import { paintOverHeld } from '../render/hold';
import { TAPE, WOOL } from '../hud/parts';
import { pointerCss, POINTER_CLASS } from '../hud/pointer';
import { SLOT } from '../shop/parts';
import { onSfxVolume, setSfxVolume, sfxVolume } from '../audio/levels';
import { arcs, dragged, loudness, silent, toggled } from './volume';
import type { Volume } from './volume';

export interface Speaker {
  /** 0..1, 0 when it is off. */
  loud(): number;
  state(): Volume & { open: boolean };
}

const ID = 'speaker';
const PAPER = '#fbf6ea';
const HORN = '#d9675c';
const SHADE = 'rgba(90, 70, 105, 0.35)';

// (the one setting for the whole game, src/audio/levels.ts: the menu's slider sets it too)
const kept = (): Volume => sfxVolume();
const keep = (v: Volume): void => setSfxVolume(v);

const css = (base: string): string => `
#${ID} { position: fixed; z-index: 5; touch-action: none; user-select: none; -webkit-user-select: none; transform-origin: 50% 50%; }
#${ID} > .scrap { position: absolute; inset: 0; background: url(${base}${SLOT.file}) center / 100% 100% no-repeat; filter: drop-shadow(2px 3px 2px ${SHADE}); transition: transform 0.16s cubic-bezier(0.3, 1.9, 0.5, 1); }
#${ID}:hover > .scrap { transform: scale(1.08); }
#${ID}.down > .scrap { transform: scale(0.92); }
#${ID} svg { position: absolute; inset: 10%; width: 80%; height: 80%; overflow: visible; }
#${ID} svg .arc { transition: opacity 0.12s; }
#${ID}.off svg .horn { fill: #b9ad9f; }
#${ID} .tape { position: absolute; left: -12%; top: 50%; width: 124%; aspect-ratio: ${TAPE.aspect * 2.4}; background: url(${base}${TAPE.file}) center / 100% 100% no-repeat; transform: translateY(-50%) rotate(-38deg) scale(0, 1); transition: transform 0.14s cubic-bezier(0.3, 1.6, 0.6, 1); filter: drop-shadow(1px 1px 1px ${SHADE}); pointer-events: none; }
#${ID}.off .tape { transform: translateY(-50%) rotate(-38deg) scale(1, 1); }
#${ID} .strip { position: absolute; left: 50%; top: 112%; width: 56%; margin-left: -28%; background: ${PAPER}; border-radius: 999px; filter: drop-shadow(2px 3px 2px ${SHADE}); transform: scaleY(0); transform-origin: 50% 0; opacity: 0; transition: transform 0.14s cubic-bezier(0.3, 1.4, 0.6, 1), opacity 0.08s; pointer-events: none; }
#${ID}.open .strip { transform: scaleY(1); opacity: 1; }
#${ID} .groove { position: absolute; left: 50%; top: 12%; bottom: 12%; width: 4px; margin-left: -2px; border-radius: 2px; background: #e2d3b4; overflow: hidden; }
#${ID} .fill { position: absolute; left: 0; right: 0; bottom: 0; background: #93c255; }
#${ID} .knob { position: absolute; left: 50%; width: 120%; aspect-ratio: 1; background: url(${base}${WOOL.file}) center / 100% 100% no-repeat; transform: translate(-50%, 50%); filter: drop-shadow(1px 2px 1px ${SHADE}); }
`;

/** A picture, loaded and decoded. */
const loaded = async (src: string): Promise<HTMLImageElement> => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};

const picture = (ink: string): string => `
<svg viewBox="0 0 40 40" aria-hidden="true">
  <path class="horn" fill="${HORN}" stroke="${PAPER}" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke" d="M5 15.5 L11.5 15 L20.5 7.5 Q22.5 20 21 32.5 L11.5 25.5 L5 25 Q3.8 20 5 15.5 Z"/>
  <g fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round">
    <path class="arc" d="M25.5 16.5 Q27.5 20 25.5 23.8"/>
    <path class="arc" d="M29.5 13 Q33.2 20 29.6 27.2"/>
    <path class="arc" d="M33.6 9.6 Q39 20 33.8 30.6"/>
  </g>
</svg>`;

/** `changed`: the volume is another now. */
export function installSpeaker({ renderer, tune }: Pick<Ctx, 'renderer' | 'tune'>, changed: () => void): Speaker {
  const canvas = renderer.domElement;
  let volume = kept();
  let open = false;

  const base = import.meta.env.BASE_URL;
  const style = document.createElement('style');
  style.textContent = css(base) + pointerCss(`#${ID}`, base);
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = ID;
  root.setAttribute('role', 'button');
  root.className = POINTER_CLASS.handOpen;
  root.innerHTML = `<div class="strip"><div class="groove"><div class="fill"></div></div><div class="knob"></div></div><div class="scrap">${picture(tune.get('speaker.ink'))}<div class="tape"></div></div>`;
  document.body.appendChild(root);
  const part = (name: string): HTMLElement => root.querySelector<HTMLElement>(`.${name}`)!;
  const strip = part('strip');
  const fill = part('fill');
  const knob = part('knob');
  const lines = [...root.querySelectorAll<SVGElement>('.arc')];

  const show = (): void => {
    const n = arcs(volume);
    lines.forEach((line, i) => (line.style.opacity = i < n ? '1' : '0'));
    root.classList.toggle('off', silent(volume));
    root.classList.toggle('open', open);
    root.setAttribute('aria-pressed', String(!silent(volume)));
    const share = loudness(volume);
    fill.style.height = `${share * 100}%`;
    knob.style.bottom = `${12 + 76 * share}%`;
  };
  // Over a page change it is drawn into the kept frame (src/render/hold.ts) as it stands, without
  // the strip, so it does not go before the picture does: the paper, the horn and its arcs, the tape.
  paintOverHeld(async (g, k) => {
    const size = parseFloat(root.style.width);
    // (not where it is not shown: the menu's ticket may stand in its place, src/menu/index.ts)
    if (!(size > 0) || root.offsetWidth === 0) return;
    const svg = root.querySelector('svg')!.cloneNode(true) as SVGSVGElement;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', String(Math.ceil(size * 0.8 * k)));
    svg.setAttribute('height', String(Math.ceil(size * 0.8 * k)));
    if (silent(volume)) svg.querySelector('.horn')!.setAttribute('fill', '#b9ad9f');
    const [scrap, horn, tape] = await Promise.all([
      loaded(`${base}${SLOT.file}`),
      loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`),
      silent(volume) ? loaded(`${base}${TAPE.file}`) : null,
    ]);
    g.translate(parseFloat(root.style.left) + size / 2, parseFloat(root.style.top) + size / 2);
    g.rotate((tune.get('speaker.tilt') * Math.PI) / 180);
    g.filter = `drop-shadow(${2 * k}px ${3 * k}px ${2 * k}px ${SHADE})`;
    g.drawImage(scrap, -size / 2, -size / 2, size, size);
    g.filter = 'none';
    g.drawImage(horn, -size * 0.4, -size * 0.4, size * 0.8, size * 0.8);
    if (tape) {
      const w = size * 1.24;
      const h = w / (TAPE.aspect * 2.4);
      g.rotate((-38 * Math.PI) / 180);
      g.filter = `drop-shadow(${k}px ${k}px ${k}px ${SHADE})`;
      g.drawImage(tape, -w / 2, -h / 2, w, h);
      g.filter = 'none';
    }
  }, 5); // (5: its z-index, in the style above)
  const scale = (): number => counterScale(canvas.clientWidth, canvas.clientHeight, 1, tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
  const place = (): void => {
    const box = canvas.getBoundingClientRect();
    const k = scale();
    const size = tune.get('speaker.size') * k;
    root.style.width = root.style.height = `${size}px`;
    root.style.left = `${box.right - tune.get('speaker.x') * k - size / 2}px`;
    root.style.top = `${box.top + tune.get('speaker.y') * k - size / 2}px`;
    root.style.rotate = `${tune.get('speaker.tilt')}deg`;
    strip.style.height = `${tune.get('speaker.strip') * k}px`;
  };
  const set = (next: Volume): void => {
    volume = next;
    // (said while dragged, kept in the browser when let go)
    setSfxVolume(next, false);
    show();
    changed();
  };
  // (set elsewhere: the menu's slider)
  onSfxVolume((v) => {
    if (v === volume) return;
    volume = v;
    show();
    changed();
  });

  // ----- the hand
  let press: { id: number; y: number; from: Volume; timer: number } | null = null;
  const openUp = (): void => {
    open = true;
    show();
  };
  const down = (on: boolean): void => {
    root.classList.toggle('down', on);
    root.classList.toggle(POINTER_CLASS.handShut, on);
    root.classList.toggle(POINTER_CLASS.handOpen, !on);
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || press) return;
    e.preventDefault();
    press = { id: e.pointerId, y: e.clientY, from: volume, timer: window.setTimeout(openUp, tune.get('speaker.hold') * 1000) };
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      // (a pointer that is already gone)
    }
    down(true);
  });
  root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const up = press.y - e.clientY;
    if (!open && Math.abs(up) < tune.get('speaker.slop')) return;
    if (!open) openUp();
    set(dragged(press.from, up, tune.get('speaker.strip') * 0.76 * scale()));
  });
  const end = (click: boolean): void => {
    if (!press) return;
    window.clearTimeout(press.timer);
    if (click && !open) set(toggled(volume));
    press = null;
    open = false;
    down(false);
    show();
    keep(volume);
  };
  root.addEventListener('pointerup', (e) => {
    if (press && e.pointerId === press.id) end(true);
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const) root.addEventListener(type, () => end(false));
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  new ResizeObserver(place).observe(canvas);
  window.addEventListener('resize', place);
  tune.onChange((path) => {
    if (path.startsWith('speaker.') || path.startsWith('counter.scale')) place();
  });
  place();
  show();
  return { loud: () => loudness(volume), state: () => ({ ...volume, open }) };
}

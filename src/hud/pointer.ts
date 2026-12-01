// The pointer over the game is cut out of paper like the rest: a pair of scissors over the
// ground (open, and shut while they cut; in the first level, where nothing is cut, the plain arrow),
// a hand over a sheep (open, and shut round one that is held, or round a piece of grass). The pictures are in public/ui/, 32 CSS pixels across, with a
// second file twice as fine for dense screens.
//
// Which one shows is a matter of classes on the canvas and one style sheet, so whoever knows
// what the pointer is doing (the cutting, the sheep) only says so, and the last word is here:
// a piece in hand wins over a sheep under the pointer.
import type { Tune } from '../config/tune';
import { rulesHere } from '../levels/rules';

export type ToolState = 'open' | 'shut' | 'hold';
export type HandState = 'open' | 'shut' | null;

export interface Pointer {
  /** The scissors: 'open', 'shut'; or 'hold': a piece of grass is in hand. */
  tool(state: ToolState): void;
  /** A sheep under the pointer ('open'), a sheep in hand ('shut'), or neither (null). */
  hand(state: HandState): void;
  /** A bag of seed in hand: the hand stays shut round it, over anything. */
  seed(on: boolean): void;
  /** Over a slot of the seed shop: an open hand (there is something to take). */
  shop(on: boolean): void;
}

/** The pictures, without '.png' / '-2x.png'. Bigger than 32 px Chrome swaps for the arrow near the window's edge. */
export const POINTER_FILES = ['scissors-open', 'scissors-shut', 'hand-open', 'hand-shut'] as const;
export type PointerFile = (typeof POINTER_FILES)[number];

/** Classes on the canvas, in the order their rules are written: a later one wins. */
export const POINTER_CLASS = {
  shut: 'cut-shut',
  handOpen: 'hand-open',
  handShut: 'hand-shut',
  shop: 'shop-over',
  hold: 'cut-hold',
  seed: 'seed-hold',
} as const;

export interface Hotspots {
  /** Where the pointer points on the scissors and on the hands, CSS pixels from the picture's top left. */
  scissors: [number, number];
  hand: [number, number];
}

/** The tip of the shut scissors (between the tips of the open ones), and the tip of the open hand's middle finger. */
export const HOTSPOTS: Hotspots = { scissors: [6, 5], hand: [13, 2] };

/**
 * One `cursor` value: the plain picture first for browsers that do not know image-set, then
 * both pictures by screen density. `fallback`: what shows if the picture cannot be had.
 */
function cursorOf(base: string, file: PointerFile, hot: [number, number], fallback: string): string {
  const one = `url("${base}ui/${file}.png")`;
  const two = `url("${base}ui/${file}-2x.png")`;
  const at = `${Math.round(hot[0])} ${Math.round(hot[1])}`;
  return `cursor: ${one} ${at}, ${fallback}; cursor: image-set(${one} 1x, ${two} 2x) ${at}, ${fallback};`;
}

/** The style sheet for a canvas found by `selector`. `base`: the page's base path, ends in '/'. `scissors`: is anything cut here? */
export function pointerCss(selector: string, base: string, hot: Hotspots = HOTSPOTS, scissors = true): string {
  const c = POINTER_CLASS;
  return (
    (scissors
      ? `${selector} { ${cursorOf(base, 'scissors-open', hot.scissors, 'crosshair')} }\n` + `${selector}.${c.shut} { ${cursorOf(base, 'scissors-shut', hot.scissors, 'crosshair')} }\n`
      : `${selector} { cursor: default; }\n`) +
    `${selector}.${c.handOpen} { ${cursorOf(base, 'hand-open', hot.hand, 'grab')} }\n` +
    `${selector}.${c.handShut} { ${cursorOf(base, 'hand-shut', hot.hand, 'grabbing')} }\n` +
    `${selector}.${c.shop} { ${cursorOf(base, 'hand-open', hot.hand, 'grab')} }\n` +
    // With a piece in hand the hand stays shut, also over a sheep.
    `${selector}.${c.hold} { ${cursorOf(base, 'hand-shut', hot.hand, 'grabbing')} }\n` +
    // With a bag of seed in hand, the same.
    `${selector}.${c.seed} { ${cursorOf(base, 'hand-shut', hot.hand, 'grabbing')} }\n`
  );
}

interface Installed {
  pointer: Pointer;
  follow(tune: Tune): void;
  /** Fetched at once and kept, so the first time the pointer changes there is nothing to wait for. */
  pictures: HTMLImageElement[];
}
const installed = new WeakMap<HTMLCanvasElement, Installed>();

/**
 * The pointer of this canvas; the same one whoever asks. With `tune`, the hotspots follow
 * `pointer.*` from then on.
 */
export function installPointer(canvas: HTMLCanvasElement, tune?: Tune): Pointer {
  let entry = installed.get(canvas);
  if (!entry) {
    const base = import.meta.env.BASE_URL;
    const selector = canvas.id ? `#${canvas.id}` : 'canvas';
    const style = document.createElement('style');
    const cuts = rulesHere().scissors;
    style.textContent = pointerCss(selector, base, HOTSPOTS, cuts);
    document.head.appendChild(style);
    const dense = window.devicePixelRatio > 1;
    const pictures = POINTER_FILES.filter((file) => cuts || !file.startsWith('scissors')).map((file) => {
      const image = new Image();
      image.src = `${base}ui/${file}${dense ? '-2x' : ''}.png`;
      return image;
    });
    let followed = false;
    entry = {
      pictures,
      pointer: {
        tool(state) {
          canvas.classList.toggle(POINTER_CLASS.shut, state === 'shut');
          canvas.classList.toggle(POINTER_CLASS.hold, state === 'hold');
        },
        hand(state) {
          canvas.classList.toggle(POINTER_CLASS.handOpen, state === 'open');
          canvas.classList.toggle(POINTER_CLASS.handShut, state === 'shut');
        },
        seed(on) {
          canvas.classList.toggle(POINTER_CLASS.seed, on);
        },
        shop(on) {
          canvas.classList.toggle(POINTER_CLASS.shop, on);
        },
      },
      follow(t) {
        if (followed) return;
        followed = true;
        const write = (): void => {
          style.textContent = pointerCss(selector, base, {
            scissors: [t.get('pointer.scissorsX'), t.get('pointer.scissorsY')],
            hand: [t.get('pointer.handX'), t.get('pointer.handY')],
          }, cuts);
        };
        write();
        t.onChange((path) => {
          if (path.startsWith('pointer.')) write();
        });
      },
    };
    installed.set(canvas, entry);
  }
  if (tune) entry.follow(tune);
  return entry.pointer;
}

// A bank of cloud over the whole picture, for the change from one level's page to the next: the
// title's and the ending's clouds (white tops, lilac undersides), drawn flat on a canvas of its own
// over the game's. It is one band of puffs, wider than the picture, that is moved across it from
// the right to the left: coming in, its left edge sweeps over the picture until all of it is cloud;
// going on (on the next page), its right edge sweeps off to the left and the new level shows from
// the right. Solid puffs, never a fade.
//
// `at` is where the band's left edge is, in widths of the picture from its left edge: 1 or more,
// none of it is in the picture yet; COVERED or less (down to the band's own width further), the
// picture is all cloud; less than -BAND - a little, it has gone by.
import { CLOUD_TONES } from '../ending/wind';
import { paintOverHeld } from '../render/hold';
import { uiSound } from '../audio/ui';

/** The band is this many widths of the picture wide. */
export const BAND = 1.35;
/** At this `at` (and less, down to 1 - BAND) the whole picture is cloud. */
export const COVERED = -0.08;
/** Gone by at this `at`. */
export const PASSED = -BAND - 0.12;

export interface CloudCover {
  /** Draw it with its left edge at `at` (see above); hidden when none of it is in the picture. */
  draw(at: number): void;
  /** Is any of the picture cloud now, and all of it? */
  readonly shown: boolean;
  readonly full: boolean;
  remove(): void;
}

/** Puffs in the band, by how high the picture is (h = 1): where (x from the band's left edge in widths of the picture, y down from the top), how big. Always the same. */
interface Puff {
  x: number;
  y: number;
  r: number;
}

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The puffs of a band for a picture `aspect` wide to 1 high (pure). */
export function bandPuffs(aspect: number): Puff[] {
  const puffs: Puff[] = [];
  const stepX = 0.16 / aspect;
  const cols = Math.ceil(BAND / stepX) + 1;
  for (let c = 0; c < cols; c++) {
    for (let row = 0; row < 6; row++) {
      const k = c * 7 + row;
      // (the band's two ends: the puffs there lie a little in and out, so that its edges are round heaps)
      const x = c * stepX + (hash(k) - 0.5) * stepX * 0.8;
      const y = -0.04 + row * 0.215 + (hash(k + 0.5) - 0.5) * 0.08;
      const r = 0.13 + 0.07 * hash(k + 0.25);
      if (x < 0 || x > BAND) continue;
      puffs.push({ x, y, r });
    }
  }
  return puffs;
}

export function buildCloudCover(parent: HTMLElement, opts: { name: string; top?: boolean }): CloudCover {
  // (on the next page it is over the frame kept from the last, which is over everything)
  const z = opts.top ? 2147483647 : 50;
  const canvas = document.createElement('canvas');
  canvas.className = opts.name;
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    pointerEvents: 'none',
    zIndex: String(z),
    display: 'none',
  });
  parent.appendChild(canvas);
  const g = canvas.getContext('2d');
  let puffs: Puff[] = [];
  let aspect = 0;
  let last = 2;
  let shown = false;
  let full = false;

  const paint = (to: CanvasRenderingContext2D, w: number, h: number, at: number): void => {
    if (Math.abs(w / h - aspect) > 1e-3) {
      aspect = w / h;
      puffs = bandPuffs(aspect);
    }
    const left = at * w;
    const right = (at + BAND) * w;
    // behind the puffs, between their middles, it is cloud all through (none of the picture shows between them)
    const inL = left + 0.09 * h;
    const inR = right - 0.09 * h;
    if (inR > inL) {
      to.fillStyle = CLOUD_TONES.mid;
      to.fillRect(Math.max(0, inL), 0, Math.min(w, inR) - Math.max(0, inL), h);
    }
    const ring = (x: number, y: number, r: number, fill: string): void => {
      to.fillStyle = fill;
      to.beginPath();
      to.arc(x, y, r, 0, Math.PI * 2);
      to.fill();
    };
    // their lilac undersides first, then their bodies, then their white tops
    for (const p of puffs) ring(left + p.x * w, (p.y + 0.035) * h, p.r * h, CLOUD_TONES.dark);
    for (const p of puffs) ring(left + p.x * w, p.y * h, p.r * h * 0.97, CLOUD_TONES.mid);
    for (const p of puffs) ring(left + p.x * w - 0.02 * h, (p.y - 0.03) * h, p.r * h * 0.72, CLOUD_TONES.light);
  };

  // (kept over the next page with the last frame: drawn onto that too)
  // (at its own z, so what it covers on the page, as the menu ticket, it covers in the kept frame too)
  const stop = paintOverHeld((to) => {
    if (!shown) return;
    paint(to, window.innerWidth, window.innerHeight, last);
  }, z);

  return {
    draw(at) {
      last = at;
      if (!shown && at < 1 && at > PASSED) uiSound('cloud');
      shown = at < 1 && at > PASSED;
      full = at <= COVERED && at >= 1 - BAND + 0.08;
      canvas.style.display = shown ? 'block' : 'none';
      if (!shown || !g) return;
      const k = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
        canvas.width = Math.round(w * k);
        canvas.height = Math.round(h * k);
      }
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, w, h);
      paint(g, w, h, at);
    },
    get shown() {
      return shown;
    },
    get full() {
      return full;
    },
    remove() {
      stop();
      canvas.remove();
    },
  };
}

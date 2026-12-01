// The stamped pictures (public/ui/stamp/*.png): white shapes in the alpha of a 256 x 256 square,
// tinted where they are drawn. A card's picture names (the first and second levels' tables, the
// third level's upgrades) are turned into the file to draw here.

/** A card picture's name -> its stamped picture (file name without .png). Names not here are their own file. */
export const STAMP_FILE: Readonly<Record<string, string>> = {
  // first level
  'sheep-full': 'sheep',
  'sheep-bare': 'sheep-bare',
  stand: 'l1-barber',
  house: 'l1-house',
  cake: 'l1-cake',
  'grass-1': 'l1-grass-1',
  'grass-2': 'l1-grass-2',
  'grass-3': 'l1-grass-3',
  cloth: 'question',
  // second level
  shear: 'l2-vacuum',
  clone: 'l2-clone',
  milk: 'l2-milk',
  'milk-long': 'l2-milk-4',
  'milk-six': 'l2-milk-6',
  trough: 'l2-trough',
  belt: 'question',
  // third level (src/level3/upgrades.ts)
  lines: 'l3-lines',
  speed: 'l3-speed',
  needleDose: 'l3-needle',
  sprayThick: 'l3-spray',
  woolStore: 'l3-wool-store',
  canStore: 'l3-can-store',
  truckEvery: 'l3-truck-every',
  truckSize: 'l3-truck-size',
};

/** The file under public/ for a card picture's name. */
export function stampFile(name: string): string {
  return `ui/stamp/${STAMP_FILE[name] ?? name}.png`;
}

/** The pictures drawn in the level's colour instead of the ink. */
export const IN_ACCENT: ReadonlySet<string> = new Set(['arrow', 'heart']);

/** Pictures loaded as images, for drawing on a canvas (a price's wool and can). */
export function createMaskImages(onLoad: () => void): (name: string) => HTMLImageElement | null {
  const images = new Map<string, HTMLImageElement>();
  const loaded = new Set<string>();
  return (name) => {
    let img = images.get(name);
    if (!img) {
      img = new Image();
      const it = img;
      img.onload = () => {
        loaded.add(name);
        onLoad();
      };
      img.src = `${import.meta.env.BASE_URL}${stampFile(name)}`;
      images.set(name, it);
    }
    return loaded.has(name) ? img : null;
  };
}

/**
 * A white picture drawn on `g` in one colour at (x, y) w x h, at opacity `alpha`; `bold`: its shape
 * spread by that much (in g's units) all round. `scratch`: a canvas to colour it on.
 */
export function drawTinted(g: CanvasRenderingContext2D, scratch: HTMLCanvasElement, img: CanvasImageSource, color: string, x: number, y: number, w: number, h: number, alpha = 1, bold = 0): void {
  // (coloured at the pixels it lands on: g may be drawn on at a scale)
  const t = g.getTransform();
  const f = Math.max(1, Math.hypot(t.a, t.b));
  const sw = Math.max(1, Math.ceil(w * f));
  const sh = Math.max(1, Math.ceil(h * f));
  if (scratch.width !== sw || scratch.height !== sh) {
    scratch.width = sw;
    scratch.height = sh;
  }
  const d = scratch.getContext('2d');
  if (!d) return;
  d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, sw, sh);
  d.drawImage(img, 0, 0, sw, sh);
  d.globalCompositeOperation = 'source-in';
  d.fillStyle = color;
  d.fillRect(0, 0, sw, sh);
  d.globalCompositeOperation = 'source-over';
  if (bold > 0) {
    // (spread: the coloured shape drawn round a small ring onto itself, then once in the middle)
    const k = sw / w;
    d.globalCompositeOperation = 'source-over';
    const copy = document.createElement('canvas');
    copy.width = sw;
    copy.height = sh;
    copy.getContext('2d')?.drawImage(scratch, 0, 0);
    for (let i = 0; i < 8; i++) d.drawImage(copy, Math.cos((i * Math.PI) / 4) * bold * k, Math.sin((i * Math.PI) / 4) * bold * k);
  }
  g.save();
  g.globalAlpha *= alpha;
  g.drawImage(scratch, x, y, w, h);
  g.restore();
}

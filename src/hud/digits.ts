// The hand-written digits, one set for every number on the sheet (the counter and the shop's price
// tags): drawn once into an atlas of ten cells, white on clear, and tinted where they are used.
// 1-9 come from the hand-writing font, but for the 5: the 0 is drawn as a pen loop of the same
// stroke, as tall as the other digits (the font's own 0 is a small round o), and the 5 as a flat
// bar, a straight stem and an open bowl (the font's own 5 is round on top and reads as an S).
export const HAND_FONT = 'Gochi Hand';
const FONT_FILE = 'fonts/GochiHand-Regular.ttf';

/** The atlas: ten cells side by side, each this many pixels. */
export const CELL_W = 128;
export const CELL_H = 192;
/** Width of a digit's quad as a share of its height (the atlas cell). */
export const CELL_ASPECT = CELL_W / CELL_H;

/** Each place in a number leans and sits a little differently, as written by hand: radians and share of the digit height. */
export const LEAN = [0.03, -0.045, 0.02, -0.025, 0.04, -0.03, 0.015];
export const DROP = [0, 0.02, -0.015, 0.025, -0.01, 0.015, -0.02];

let loading: Promise<void> | null = null;
let loaded = false;

/** Load the hand-writing font once (resolves when it is in, or when it failed: then the browser's own font is used). */
export function loadHandFont(): Promise<void> {
  if (loading) return loading;
  if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts) {
    loaded = true;
    loading = Promise.resolve();
    return loading;
  }
  const face = new FontFace(HAND_FONT, `url(${import.meta.env.BASE_URL}${FONT_FILE})`);
  loading = face.load().then(
    (f) => {
      document.fonts.add(f);
      loaded = true;
    },
    () => {
      loaded = true;
    },
  );
  return loading;
}

/** True once loadHandFont() has finished (either way). */
export function handFontSettled(): boolean {
  return loaded;
}

export interface ZeroShape {
  /** Width of the 0 as a share of its height. */
  wide: number;
  /** How far it leans, radians (positive: its top to the right). The 5 leans as much. */
  lean: number;
  /** Width of the 5 as a share of its height (default FIVE_WIDE). */
  fiveWide?: number;
}

export const FIVE_WIDE = 0.6;

/**
 * The 5's pen line, centred on (0, 0), `h` tall and `wide` * h across, in one stroke as written:
 * a flat bar from right to left along the top, a straight stem down from its left end to a
 * little above the middle, a sharp turn into a bowl that bulges out to the right and comes back
 * round underneath, ending low on the left, open (an S would curl back over its middle). Points in
 * canvas pixels (y down).
 */
export function fivePath(h: number, wide: number, lean: number, steps = 48): Array<[number, number]> {
  const w = h * wide;
  const stem = -0.42 * w;
  // The bowl: an ellipse round (cx, cy) from a0 (up and to the left, where the stem ends) on
  // round through the right to a1 (low on the left).
  const ry = 0.29 * h;
  const cy = 0.5 * h - ry;
  const a0 = -2.5;
  const a1 = 2.35;
  const rx = (0.46 * w - stem) / (1 - Math.cos(a0));
  const cx = stem - rx * Math.cos(a0);
  const out: Array<[number, number]> = [];
  // the bar, a touch higher at its right end, as a hand draws it
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    out.push([0.46 * w + (stem - 0.46 * w) * t, -0.5 * h - 0.02 * h * (1 - t)]);
  }
  // the stem, straight down to where the bowl starts
  const sy = cy + ry * Math.sin(a0);
  for (let i = 1; i <= 4; i++) out.push([stem, -0.5 * h + (sy + 0.5 * h) * (i / 4)]);
  for (let i = 1; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  return out.map(([x, y]) => [x * c - y * s, x * s + y * c]);
}

/**
 * The 0's outline, centred on (0, 0), `h` tall: a pen loop that starts near the top right, goes
 * round anticlockwise a little more than once and ends just outside its start, as a pen does.
 * Points in canvas pixels (y down).
 */
export function zeroPath(h: number, shape: ZeroShape, steps = 64): Array<[number, number]> {
  const ry = h / 2;
  const rx = (h * shape.wide) / 2;
  const turns = 1.07;
  const start = -1.25;
  const out: Array<[number, number]> = [];
  const c = Math.cos(shape.lean);
  const s = Math.sin(shape.lean);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start - t * turns * 2 * Math.PI;
    // The loop opens out a touch as it goes round, so its end passes outside its start.
    const k = 0.985 + 0.045 * t;
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    out.push([x * c - y * s, x * s + y * c]);
  }
  return out;
}

/** How thick the font's pen is at this size: the ink across the middle of a "1". */
function penWidth(size: number): number {
  const w = Math.ceil(size * 1.2);
  const h = Math.ceil(size * 1.4);
  const probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const g = probe.getContext('2d', { willReadFrequently: true });
  if (!g) return size * 0.1;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${size}px "${HAND_FONT}"`;
  g.fillText('1', w / 2, h / 2);
  const row = g.getImageData(0, Math.round(h / 2), w, 1).data;
  let best = 0;
  let run = 0;
  for (let x = 0; x < w; x++) {
    // a half covered pixel counts half
    const a = row[x * 4 + 3] / 255;
    if (a > 0.02) run += a;
    else run = 0;
    best = Math.max(best, run);
  }
  return best > 0 ? best : size * 0.1;
}

/**
 * Draw 0..9 into an atlas canvas (ten cells side by side): sized by measuring, so the tallest
 * digit fills `fill` of a cell whatever the font's own proportions are, and placed so that the
 * middle of a figure's height is the middle of its cell (a number drawn with its cells' middles on
 * the middle of a box then reads as in the middle of it). Returns how much of a cell's width the
 * widest digit takes.
 */
export function drawDigitAtlas(canvas: HTMLCanvasElement, zero: ZeroShape, fill = 0.78): number {
  const g = canvas.getContext('2d');
  if (!g) return 1;
  const cellW = canvas.width / 10;
  const cellH = canvas.height;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const probe = 100;
  g.font = `${probe}px "${HAND_FONT}"`;
  let up = 0;
  let down = 0;
  let wide = 0;
  for (let d = 1; d < 10; d++) {
    const m = g.measureText(String(d));
    up = Math.max(up, m.actualBoundingBoxAscent);
    down = Math.max(down, m.actualBoundingBoxDescent);
    wide = Math.max(wide, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  }
  const size = probe * Math.min((cellH * fill) / Math.max(1, up + down), (cellW * 0.92) / Math.max(1, wide));
  const k = size / probe;
  // The middle of a cell is the middle of the figures' height: from the line most of them stand on
  // to the top most of them reach (the middle one of the ten, each way; the 0 and the 5 are drawn
  // below as tall as a 4 or an 8). Not the middle of everything any figure reaches: the tails of the
  // 4 and the 9 hang under the line, and with them counted every number sat above the middle of
  // what it is written on.
  const p4 = g.measureText('4');
  const p8 = g.measureText('8');
  const ups = [Math.max(p4.actualBoundingBoxAscent, p8.actualBoundingBoxAscent)];
  const downs = [Math.min(p4.actualBoundingBoxDescent, p8.actualBoundingBoxDescent)];
  ups.push(ups[0]);
  downs.push(downs[0]);
  for (let d = 1; d < 10; d++) {
    if (d === 5) continue;
    const m = g.measureText(String(d));
    ups.push(m.actualBoundingBoxAscent);
    downs.push(m.actualBoundingBoxDescent);
  }
  const middle = (list: number[]): number => {
    const sorted = [...list].sort((x, y) => x - y);
    return (sorted[4] + sorted[5]) / 2;
  };
  g.font = `${size}px "${HAND_FONT}"`;
  // (kept inside the cell whatever the font: one that came instead of the hand's may reach further)
  const baseline = Math.min(cellH - down * k, Math.max(up * k, cellH / 2 + ((middle(ups) - middle(downs)) * k) / 2));
  for (let d = 1; d < 10; d++) if (d !== 5) g.fillText(String(d), (d + 0.5) * cellW, baseline);

  // The 0: as tall as a 4 or an 8 (baseline to their tops), in the font's pen.
  const m4 = g.measureText('4');
  const m8 = g.measureText('8');
  const top = Math.max(m4.actualBoundingBoxAscent, m8.actualBoundingBoxAscent);
  const bottom = Math.min(m4.actualBoundingBoxDescent, m8.actualBoundingBoxDescent);
  const pen = penWidth(size);
  const h = top + bottom - pen;
  const cy = baseline - (top - bottom) / 2;
  const pts = zeroPath(h, zero);
  g.lineWidth = pen;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(cellW / 2 + x, cy + y) : g.lineTo(cellW / 2 + x, cy + y)));
  g.stroke();

  // The 5: as tall as the 0, in the same pen.
  const five = fivePath(h, zero.fiveWide ?? FIVE_WIDE, zero.lean);
  g.beginPath();
  five.forEach(([x, y], i) => (i === 0 ? g.moveTo(5.5 * cellW + x, cy + y) : g.lineTo(5.5 * cellW + x, cy + y)));
  g.stroke();
  return Math.min(1, Math.max(wide * k, h * zero.wide + pen, h * (zero.fiveWide ?? FIVE_WIDE) + pen) / cellW);
}

/**
 * Write a whole number on a canvas from an atlas, each digit leaning and sitting as the counter's
 * wheels do. `cell`: a digit's cell height on this canvas; `advance`: from one digit to the next,
 * as a share of `cell`; `ink`: what drawDigitAtlas returned. The ink starts at x and is centred
 * on y. Returns how wide the ink runs, from x.
 */
export function writeNumber(g: CanvasRenderingContext2D, atlas: HTMLCanvasElement, text: string, x0: number, y: number, cell: number, advance: number, ink: number): number {
  const cw = atlas.width / 10;
  const ch = atlas.height;
  const w = cell * (cw / ch);
  const x = x0 - (w * (1 - ink)) / 2;
  for (let i = 0; i < text.length; i++) {
    const d = text.charCodeAt(i) - 48;
    if (d < 0 || d > 9) continue;
    // places count from the units, as the counter's wheels do
    const p = (text.length - 1 - i) % LEAN.length;
    g.save();
    // canvas y runs down: up and anticlockwise are negative here
    g.translate(x + w / 2 + i * advance * cell, y - cell * DROP[p]);
    g.rotate(-LEAN[p]);
    g.drawImage(atlas, d * cw, 0, cw, ch, -w / 2, -cell / 2, w, cell);
    g.restore();
  }
  return text.length > 0 ? (text.length - 1) * advance * cell + w * ink : 0;
}

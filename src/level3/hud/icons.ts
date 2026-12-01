// The little pictures on the third level's cards and tags, drawn with plain shapes on a canvas (stand
// ins until the whole interface is drawn again): one for each upgrade, a coin, a can,
// and the full store waiting for its truck. Each is drawn on a square canvas in a
// 100 x 100 space, a cut-out with a dark outline, the colours of the factory floor.
import type { UpgradeName } from '../api';

type G = CanvasRenderingContext2D;

const INK = '#3a2a33';
const CREAM = '#f6ead6';
const GREY = '#655b61';
const BLUE = '#7fa0c6';
const RED = '#cf4b3c';
const BRICK = '#a9483b';
const YELLOW = '#f3cc62';
const GREEN = '#7fcf8a';
const SPRAY = '#8cc8ec';
const WOOL = '#ffffff';
const CHEEK = '#f2a6a0';

/** What the pictures take from the game's settings: the bare sheep's colour (the first level's shorn sheep). */
export interface IconLook {
  bare: string;
}

const LOOK: IconLook = { bare: '#eddfcf' };

/** A square canvas, `size` pixels across, drawn on in a 100 x 100 space. */
export function iconCanvas(draw: (g: G) => void, size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(size / 100, size / 100);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  draw(g);
  return c;
}

const round = (g: G, x: number, y: number, w: number, h: number, r: number): void => {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
};

const box = (g: G, x: number, y: number, w: number, h: number, r: number, fill: string, line = true): void => {
  round(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (line) g.stroke();
};

const disc = (g: G, x: number, y: number, r: number, fill: string, line = true): void => {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (line) g.stroke();
};

/** A fat arrow pointing up, its middle at (x, y). */
const upArrow = (g: G, x: number, y: number, s: number, fill = YELLOW): void => {
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x + s * 0.85, y);
  g.lineTo(x + s * 0.35, y);
  g.lineTo(x + s * 0.35, y + s * 0.9);
  g.lineTo(x - s * 0.35, y + s * 0.9);
  g.lineTo(x - s * 0.35, y);
  g.lineTo(x - s * 0.85, y);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.stroke();
};

/** Chevrons pointing right: `n` of them, the first at x. */
const chevrons = (g: G, x: number, y: number, n: number, s: number): void => {
  g.save();
  // first the ink, wider, then the yellow over it
  for (const [width, colour] of [
    [s * 0.42, INK],
    [s * 0.42 - 3.6, YELLOW],
  ] as const) {
    g.lineWidth = width;
    g.strokeStyle = colour;
    for (let i = 0; i < n; i++) {
      const cx = x + i * s * 0.8;
      g.beginPath();
      g.moveTo(cx - s * 0.3, y - s * 0.55);
      g.lineTo(cx + s * 0.25, y);
      g.lineTo(cx - s * 0.3, y + s * 0.55);
      g.stroke();
    }
  }
  g.restore();
};

/** A sheep from the side, facing right, its body's middle at (x, y), `r` the body's half height. */
const sheep = (g: G, x: number, y: number, r: number, opts: { wool?: number; bare?: string; plaster?: boolean; rim?: number } = {}): void => {
  const wool = opts.wool ?? 0;
  // legs
  g.save();
  g.lineWidth = r * 0.28;
  for (const dx of [-0.55, 0.45]) {
    g.beginPath();
    g.moveTo(x + dx * r, y + r * 0.4);
    g.lineTo(x + dx * r, y + r * 1.15);
    g.strokeStyle = INK;
    g.stroke();
  }
  g.restore();
  if (opts.bare) {
    // a thinner, smooth body: as the first level's shorn sheep (its colour, not dyed)
    g.beginPath();
    g.ellipse(x, y, r * 1.05, r * 0.72, 0, 0, Math.PI * 2);
    g.fillStyle = opts.bare;
    g.fill();
    g.stroke();
  } else {
    const puff = r * (0.42 + 0.08 * wool);
    const spread = r * (0.95 + 0.25 * wool);
    const bits: [number, number][] = [
      [-0.75, 0.1],
      [-0.35, -0.45],
      [0.2, -0.5],
      [0.65, -0.1],
      [0.4, 0.35],
      [-0.2, 0.4],
      [0, -0.05],
    ];
    const coat = (grow: number, fill: string): void => {
      g.beginPath();
      for (const [bx, by] of bits) {
        const px = x + bx * spread * grow;
        const py = y + by * spread * 0.85 * grow;
        g.moveTo(px + puff * grow, py);
        g.arc(px, py, puff * grow, 0, Math.PI * 2);
      }
      g.fillStyle = fill;
      g.fill();
      g.stroke();
      // the outline drawn over the middle again: one body
      g.fill();
    };
    // a thicker coat round it: a bigger, paler puff of wool behind the sheep
    if (opts.rim) coat(1 + opts.rim, '#eef1f8');
    coat(1, WOOL);
  }
  // the head
  g.beginPath();
  g.ellipse(x + r * 1.05, y - r * 0.35, r * 0.36, r * 0.46, -0.3, 0, Math.PI * 2);
  g.fillStyle = INK;
  g.fill();
  disc(g, x + r * 1.15, y - r * 0.45, r * 0.07, WOOL, false);
  if (opts.plaster) {
    g.save();
    g.translate(x - r * 0.9, y - r * 0.05);
    g.rotate(-0.6);
    box(g, -r * 0.32, -r * 0.13, r * 0.64, r * 0.26, r * 0.1, '#f7d6a6');
    g.restore();
  }
};

/** A belt seen from a little above, as on the floor: a grey band `h` deep with `trays` round cream trays on it. */
const belt = (g: G, x: number, y: number, w: number, trays: number, h = 7): void => {
  box(g, x, y, w, h, h / 2, GREY);
  const step = w / trays;
  for (let i = 0; i < trays; i++) {
    g.beginPath();
    g.ellipse(x + step * (i + 0.5), y + h / 2, step * 0.4, h * 0.36, 0, 0, Math.PI * 2);
    g.fillStyle = CREAM;
    g.fill();
    g.stroke();
  }
};

/** A truck facing right: an open bed and a cab, `w` long, its wheels' foot at `y`. */
const truck = (g: G, x: number, y: number, w: number, fill: string, load = 0): void => {
  const h = w * 0.36;
  const cab = w * 0.32;
  // what is in the bed
  for (let i = 0; i < load; i++) box(g, x + 4 + i * (w - cab) * 0.26, y - h - 6, (w - cab) * 0.22, 8, 2.5, CREAM);
  box(g, x, y - h * 0.95, w - cab - 1, h * 0.55, 3, fill);
  box(g, x + w - cab, y - h * 1.3, cab, h * 0.9, 4, fill);
  box(g, x + w - cab * 0.55, y - h * 1.15, cab * 0.42, h * 0.34, 2, CREAM);
  for (const wx of [x + w * 0.2, x + w * 0.78]) disc(g, wx, y - h * 0.32, h * 0.3, GREY);
};

/**
 * A smiling can standing up, `w` wide and `h` high, its top's middle at (x, y), drawn simply after
 * the can's label on the floor: a red can with a wide cream band, dot eyes, a small curved mouth
 * and two pink cheeks; its lid a cream face in a red rim.
 */
export function drawSmileCan(g: G, x: number, y: number, w: number, h: number): void {
  const rx = w / 2;
  const ry = w * 0.16;
  const side = (top: number, bottom: number, fill: string, line = true): void => {
    g.beginPath();
    g.moveTo(x - rx, top);
    g.lineTo(x - rx, bottom);
    g.ellipse(x, bottom, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(x + rx, top);
    g.ellipse(x, top, rx, ry, 0, 0, Math.PI, false);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (line) g.stroke();
  };
  // the red body, the cream band round it
  side(y, y + h, RED);
  const band0 = y + h * 0.2;
  const band1 = y + h * 0.8;
  side(band0, band1, CREAM, false);
  // the lid: a red rim round a cream face
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = RED;
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(x, y, rx * 0.74, ry * 0.7, 0, 0, Math.PI * 2);
  g.fillStyle = CREAM;
  g.fill();
  // (the outline again over the band's edges)
  side(y, y + h, 'rgba(0,0,0,0)');
  // the face on the side, facing us
  const fy = (band0 + band1) / 2 + ry * 0.4;
  const u = w / 40;
  g.save();
  for (const dx of [-7, 7]) disc(g, x + dx * u, fy - 2.5 * u, 2.4 * u, INK, false);
  for (const dx of [-12, 12]) disc(g, x + dx * u, fy + 1.5 * u, 2.6 * u, CHEEK, false);
  g.lineWidth = 2 * u;
  g.beginPath();
  g.arc(x, fy - 0.5 * u, 4 * u, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  g.restore();
}

/** A smiling can on its own canvas, filling it about as the first level's can picture fills its own. */
export function drawSmileCanIcon(size = 256): HTMLCanvasElement {
  return iconCanvas((g) => drawSmileCan(g, 50, 26, 60, 58), size);
}

/** A clock face: (x, y) its middle. */
const clock = (g: G, x: number, y: number, r: number): void => {
  disc(g, x, y, r, CREAM);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - r * 0.62);
  g.moveTo(x, y);
  g.lineTo(x + r * 0.5, y + r * 0.1);
  g.stroke();
};

/** A store seen from the front a little above: an open tub, `kind` of goods heaped in it. */
const store = (g: G, x: number, y: number, w: number, h: number, kind: 'wool' | 'cans', full: number): void => {
  box(g, x, y, w, h, 5, kind === 'wool' ? BLUE : RED);
  box(g, x - 1.5, y - 2, w + 3, 5, 2.5, CREAM);
  const n = Math.round(full);
  for (let i = 0; i < n; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = x + w * (0.22 + 0.28 * col);
    const cy = y - 4 - row * 7;
    if (kind === 'wool') box(g, cx - 5, cy - 5, 10, 9, 3, CREAM);
    else drawSmileCan(g, cx, cy - 4, 10, 9);
  }
};

/**
 * The cloning machine as it stands now (its look is not settled; when it changes, only this
 * changes): a brick house with a glowing vat on its roof for each level (`vats`, as on the floor),
 * its pipe's mouth at the front, lambs dropping out of it.
 */
export function cloneMachine(g: G, vats: number): void {
  const n = Math.max(1, Math.min(5, vats));
  const x0 = 8;
  const w = 46;
  box(g, x0, 38, w, 42, 7, BRICK);
  // the vats on the roof, in a row (two rows of them past three)
  const row = Math.min(3, n);
  const step = w / (row + 0.4);
  for (let i = 0; i < n; i++) {
    const back = i >= 3 ? 1 : 0;
    const k = back ? i - 3 : i;
    const cx = x0 + step * (k + 0.7) + back * step * 0.5;
    const top = 27 - back * 8;
    box(g, cx - 6.5, top + 2, 13, 12, 5, CREAM);
    disc(g, cx, top + 2, 4.5, YELLOW);
  }
  // the pipe's mouth
  disc(g, x0 + w * 0.5, 62, 8, CREAM);
  disc(g, x0 + w * 0.5, 62, 4.2, GREY, false);
  sheep(g, 74, 70, 7.5);
  sheep(g, 80, 46, 6.5);
}

/** One upgrade's picture, for its next level (`next`: the level it would be at; `count`: e.g. lines). */
export function drawUpgradeIcon(name: UpgradeName, next: number, count = 0, look: IconLook = LOOK): HTMLCanvasElement {
  return iconCanvas((g) => {
    switch (name) {
      case 'lines': {
        // as many lines as there would be: each a grey belt with three round cream trays on it
        const n = Math.max(1, count);
        const h = Math.min(20, 64 / n - 2);
        const gap = Math.min(26, 76 / n);
        const top = 50 - ((n - 1) * gap) / 2 - h / 2;
        for (let i = 0; i < n; i++) belt(g, 10, top + i * gap, 80, 3, h);
        break;
      }
      case 'clone':
        cloneMachine(g, next);
        break;
      case 'speed': {
        belt(g, 8, 62, 84, 4);
        chevrons(g, 32, 38, next, 16);
        break;
      }
      case 'needleDose': {
        // a see-through syringe of green, and a bigger sheep with a plaster
        g.save();
        g.translate(30, 34);
        g.rotate(0.75);
        box(g, -8, -22, 16, 34, 4, 'rgba(255,255,255,0.55)');
        box(g, -6, -6, 12, 16, 3, GREEN, false);
        box(g, -11, -26, 22, 5, 2, CREAM);
        g.beginPath();
        g.moveTo(0, 12);
        g.lineTo(0, 24);
        g.stroke();
        g.restore();
        // the sheep it makes bigger: the bigger one it will be, a dashed outline behind it
        const r = 14 + 2 * next;
        g.save();
        g.setLineDash([4, 3.5]);
        g.lineWidth = 2.2;
        g.beginPath();
        g.ellipse(64, 54, r * 1.65, r * 1.15, 0, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fill();
        g.stroke();
        g.restore();
        sheep(g, 60, 60, r, { plaster: true });
        break;
      }
      case 'sprayThick': {
        box(g, 10, 30, 22, 44, 6, 'rgba(255,255,255,0.55)');
        box(g, 12, 46, 18, 26, 5, SPRAY, false);
        box(g, 14, 20, 14, 11, 3, CREAM);
        for (let i = 0; i < 4; i++) disc(g, 38 + i * 2, 24 + i * 5, 1.6, SPRAY, false);
        // another layer of wool: a bigger puff all round the sheep
        sheep(g, 66, 56, 14, { rim: 0.3 + 0.12 * (next - 1) });
        break;
      }
      case 'rollersDense': {
        // the roller with its red spiral stripes (as on the floor) over a bare sheep; a block of wool
        box(g, 10, 18, 80, 20, 10, CREAM);
        g.save();
        round(g, 10, 18, 80, 20, 10);
        g.clip();
        g.lineWidth = 5;
        g.strokeStyle = RED;
        for (let i = -2; i < 12; i++) {
          g.beginPath();
          g.moveTo(10 + i * 9, 40);
          g.lineTo(18 + i * 9, 16);
          g.stroke();
        }
        g.restore();
        round(g, 10, 18, 80, 20, 10);
        g.stroke();
        sheep(g, 36, 64, 13, { bare: look.bare });
        box(g, 66, 58, 20, 18, 5, CREAM);
        break;
      }
      case 'cannerCans': {
        const n = Math.max(2, next);
        const w = n > 2 ? 30 : 38;
        for (let i = 0; i < n; i++) drawSmileCan(g, 30 + (i * 40) / (n - 1), 24 + (i % 2) * 10, w, w * 0.95);
        break;
      }
      case 'woolStore':
      case 'canStore': {
        store(g, 12, 46, 56, 34, name === 'woolStore' ? 'wool' : 'cans', 3 + 3 * (next - 1));
        upArrow(g, 80, 38, 13);
        break;
      }
      case 'truckEvery': {
        // (both trucks: the wool's blue one and the cans' red one)
        truck(g, 22, 58, 44, BLUE, 2);
        truck(g, 4, 90, 44, RED, 2);
        clock(g, 78, 26, 15);
        chevrons(g, 66, 72, Math.min(3, next), 9);
        break;
      }
      case 'truckSize': {
        const w = 30 + next * 8;
        truck(g, 4, 52, w, BLUE, next + 1);
        truck(g, 14, 90, w, RED, next + 1);
        upArrow(g, 84, 26, 11);
        break;
      }
    }
  });
}

/** A coin of the factory's money: gold, its rim, and a puff of wool pressed into it. */
export function drawCoinIcon(size = 256): HTMLCanvasElement {
  return iconCanvas((g) => {
    disc(g, 50, 52, 38, '#f0bd45');
    disc(g, 50, 52, 29, '#f7d36e');
    g.fillStyle = '#e3a93a';
    g.beginPath();
    for (const [x, y, r] of [
      [41, 55, 8],
      [50, 47, 10],
      [59, 55, 8],
      [50, 59, 8],
    ] as const) {
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, Math.PI * 2);
    }
    g.fill();
  }, size);
}

/**
 * A shut store holding the line up, as its bubble shows it (no store drawn full: it may not be).
 * 'wait': its truck is not here yet: the truck, faded, a clock over it, three dots after it.
 * 'come': its truck has come in by the gate: the truck in full colour, speed lines behind it, a
 * fat yellow arrow on to where it is to stand.
 */
export function drawFullIcon(kind: 'wool' | 'cans', mood: 'wait' | 'come' = 'wait', size = 256): HTMLCanvasElement {
  const fill = kind === 'wool' ? BLUE : RED;
  return iconCanvas((g) => {
    if (mood === 'wait') {
      g.save();
      g.globalAlpha = 0.55;
      truck(g, 6, 84, 54, fill, 0);
      g.restore();
      clock(g, 72, 34, 20);
      for (let i = 0; i < 3; i++) disc(g, 68 + i * 11, 74, 3.6, INK, false);
    } else {
      g.save();
      g.lineWidth = 4.5;
      for (const [y, w] of [
        [52, 16],
        [62, 22],
        [72, 14],
      ] as const) {
        g.beginPath();
        g.moveTo(4, y);
        g.lineTo(4 + w, y);
        g.stroke();
      }
      g.restore();
      truck(g, 26, 86, 58, fill, 0);
      // (pointing down at the store and its bay)
      g.save();
      g.translate(64, 22);
      g.rotate(Math.PI);
      upArrow(g, 0, 0, 15);
      g.restore();
    }
  }, size);
}

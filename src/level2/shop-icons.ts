// The second level's card pictures: the first level's sheep, lambs, wool and arrow, and stand-ins drawn
// on a canvas for its own things (the machines, wool carts, troughs, milk bar and belt have no pictures yet). Each is
// cut out as the files are: flat colours, a cream paper edge round it and a hard shadow below right.
// A cloning machine is in the colours it has on the field (tune level2Models, read as the picture
// is drawn), a wool cart in those of its model's own picture.
import { Color } from 'three';
import { tune } from '../config/tune';
import type { IconTable } from '../market/icons';
import type { Icon2 } from './order';

const SIZE = 256;
const EDGE = '#f6f1ea';
const SHADE = 'rgba(150, 140, 185, 0.55)';
const GREY = '#a59d99';
const GREY_DARK = '#6c6470';
const GREY_LIGHT = '#d8d2cb';
/** A colour the level's things have on the field (tune level2Models.<key>), `by` times as light. */
const model = (key: string, by = 1): string => `#${new Color(tune.get(`level2Models.${key}` as 'level2Models.fence')).multiplyScalar(by).getHexString()}`;
const CREAM = '#f3ecdd';
const CREAM_DARK = '#d9d0bf';
const WOOL = '#fffaf0';

type Draw = (g: CanvasRenderingContext2D) => void;

const round = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void => {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};

/** A picture drawn in a 100 x 100 box, cut out with its paper edge and shadow. */
function cutOut(draw: Draw): () => HTMLCanvasElement {
  return () => {
    const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      return [c, c.getContext('2d')!];
    };
    const [art, a] = make();
    a.scale(SIZE / 100, SIZE / 100);
    draw(a);
    // The edge: the picture's outline grown by a few pixels, in cream.
    const [edge, e] = make();
    const grow = 7;
    for (let k = 0; k < 16; k++) e.drawImage(art, grow * Math.cos((k / 16) * Math.PI * 2), grow * Math.sin((k / 16) * Math.PI * 2));
    e.globalCompositeOperation = 'source-in';
    e.fillStyle = EDGE;
    e.fillRect(0, 0, SIZE, SIZE);
    const [out, o] = make();
    o.drawImage(edge, 6, 7);
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = SHADE;
    o.fillRect(0, 0, SIZE, SIZE);
    o.globalCompositeOperation = 'source-over';
    o.drawImage(edge, 0, 0);
    o.drawImage(art, 0, 0);
    return out;
  };
}

/** The cloning machine: a cream base on a grey foot, a glass capsule of its pale blue liquid lying on it with a lamb in it, a panel with three lamps behind, a sample tube with a tuft of wool. */
const clone: Draw = (g) => {
  // (the panel behind, its lamps; the tube)
  round(g, 16, 16, 40, 44, 9, GREY_LIGHT);
  for (const x of [26, 36, 46]) dot(g, x, 15, 4.5, '#ffd77a');
  round(g, 70, 20, 9, 20, 4, '#eef4f6');
  dot(g, 74.5, 17, 6.5, '#fffaf0');
  // (the base on its foot)
  round(g, 14, 58, 72, 24, 8, model('cloneBody'));
  round(g, 10, 76, 80, 12, 5, GREY);
  // (the capsule: liquid, a streak of light, a band at each end; the lamb)
  round(g, 14, 34, 72, 30, 15, model('liquid'));
  round(g, 26, 39, 30, 4, 2, model('liquidTop'));
  round(g, 14, 34, 7, 30, 3.5, GREY);
  round(g, 79, 34, 7, 30, 3.5, GREY);
  dot(g, 54, 51, 8.5, '#fffaf0');
  dot(g, 44, 50, 5, '#b9a8c9');
};

/** A lamp on the machine: one for every level. */
const lamp: Draw = (g) => {
  round(g, 34, 62, 32, 16, 6, GREY_DARK);
  dot(g, 50, 48, 22, '#ffd77a');
  dot(g, 44, 42, 7, '#fff4c4');
};

/** The colours a wool cart's model has in its own picture (public/props/level2/vacuum.glb), as it is drawn on the field: its cream, the grey of its band and the box's rim, its box, the darker grey of its bed and its wheels, and what is inside its funnel. */
const CART_OWN = { body: '#f3e7d3', trim: '#b3a496', box: '#dcc39f', bed: '#a8978a', wheel: '#8f7f72', inside: '#cdb898' };

/** A wool cart from its side, in the colours it has on the field: a cream body with a grey band on a darker bed and two wheels, a wide funnel at its front, an open box with a grey rim at its back with wool heaped in it. */
const shear: Draw = (g) => {
  const c = CART_OWN;
  // (the wool in the box, the box behind, its rim)
  for (const [x, y, r] of [[15, 27, 7], [26, 24, 8.5], [33, 29, 6]]) dot(g, x, y, r, WOOL);
  round(g, 9, 32, 28, 34, 4, c.box);
  round(g, 6, 29, 34, 7, 3.5, c.trim);
  // (the body, the band round it)
  round(g, 30, 34, 38, 34, 9, c.body);
  round(g, 46, 34, 7, 34, 2, c.trim);
  // (the funnel: narrow at the body, wide at its lip, darker inside)
  g.fillStyle = c.body;
  g.beginPath();
  g.moveTo(62, 40);
  g.lineTo(84, 22);
  g.lineTo(84, 74);
  g.lineTo(62, 60);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(84, 48, 7.5, 26, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = c.inside;
  g.beginPath();
  g.ellipse(84, 48, 4, 20, 0, 0, Math.PI * 2);
  g.fill();
  // (the bed and the wheels)
  round(g, 6, 64, 64, 12, 5, c.bed);
  for (const x of [22, 54]) {
    dot(g, x, 80, 10, c.wheel);
    dot(g, x, 80, 4, c.bed);
  }
};

/** A trough: a long grey box, straw heaped in it. */
const trough: Draw = (g) => {
  g.fillStyle = '#e6c766';
  g.beginPath();
  g.ellipse(50, 50, 36, 14, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = GREY;
  g.beginPath();
  g.moveTo(10, 48);
  g.lineTo(90, 48);
  g.lineTo(82, 78);
  g.lineTo(18, 78);
  g.closePath();
  g.fill();
  round(g, 8, 44, 84, 8, 4, GREY_LIGHT);
  round(g, 20, 76, 8, 12, 2, GREY_DARK);
  round(g, 72, 76, 8, 12, 2, GREY_DARK);
};

/**
 * The milk bar: two cream boards with round tops on grey feet, a rail between them, and bottles
 * of milk hung teat down across it (the milk in the cream it has on the field: ./milk-view.ts).
 * With two bottles, or the same bar longer with four (drawn smaller, to fit).
 */
const milkBar =
  (bottles: 2 | 4 | 6): Draw =>
  (g) => {
    const GOLD = '#e9b955';
    // (the long ones: 25 wider for four bottles, all of it drawn at four fifths; 58 wider for six, at five eighths)
    const more = bottles === 6 ? 58 : bottles === 4 ? 25 : 0;
    if (more) {
      // (down so its middle stays where the short one's is)
      g.translate(0, bottles === 6 ? 19 : 10);
      g.scale(100 / (100 + more), 100 / (100 + more));
    }
    const board = (x: number, fill: string): void => {
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(x, 22, 20, 62, [10, 10, 3, 3]);
      g.fill();
    };
    // (the far board, the rail, the bottles, then the near board over them)
    round(g, 64 + more, 80, 30, 9, 4, GREY);
    board(69 + more, CREAM_DARK);
    round(g, 18, 62, 62 + more, 9, 4, CREAM);
    for (const x of bottles === 6 ? [34, 50.5, 67, 83.5, 100, 116.5] : bottles === 4 ? [34, 50.5, 67, 83.5] : [34, 56]) {
      g.save();
      g.translate(x, 48);
      g.rotate(-0.6);
      if (more) g.scale(0.82, 1);
      round(g, -9, -32, 18, 34, 5, model('milk'));
      round(g, -9, -32, 18, 9, 5, '#e4eef0');
      round(g, -8, 1, 16, 7, 2, GOLD);
      g.fillStyle = '#eccfa0';
      g.beginPath();
      g.moveTo(-6, 8);
      g.lineTo(6, 8);
      g.lineTo(2.5, 17);
      g.lineTo(-2.5, 17);
      g.closePath();
      g.fill();
      g.restore();
    }
    round(g, 6, 80, 30, 9, 4, GREY);
    board(11, CREAM);
    g.strokeStyle = GOLD;
    g.lineWidth = 1.6;
    g.beginPath();
    g.roundRect(15, 27, 12, 50, [6, 6, 2, 2]);
    g.stroke();
  };

/** The belt: a long band on rollers, arrows along it. */
const belt: Draw = (g) => {
  round(g, 6, 40, 88, 26, 13, GREY_DARK);
  for (const x of [19, 50, 81]) dot(g, x, 53, 8, GREY_LIGHT);
  g.fillStyle = '#ffd77a';
  for (const x of [30, 62]) {
    g.beginPath();
    g.moveTo(x, 46);
    g.lineTo(x + 9, 53);
    g.lineTo(x, 60);
    g.closePath();
    g.fill();
  }
  round(g, 16, 66, 8, 18, 3, GREY);
  round(g, 76, 66, 8, 18, 3, GREY);
};

export const ICONS2: Readonly<Record<Icon2, string | (() => HTMLCanvasElement)>> & IconTable = {
  'sheep-full': 'ui/shop/sheep-full.webp',
  'sheep-bare': 'ui/shop/sheep-bare.webp',
  wool: 'ui/shop/wool.webp',
  arrow: 'ui/shop/arrow.webp',
  lamb: 'ui/shop/lamb.webp',
  teen: 'ui/shop/teen.webp',
  clone: cutOut(clone),
  lamp: cutOut(lamp),
  shear: cutOut(shear),
  trough: cutOut(trough),
  milk: cutOut(milkBar(2)),
  'milk-long': cutOut(milkBar(4)),
  'milk-six': cutOut(milkBar(6)),
  belt: cutOut(belt),
  // (the last card: a "?" in the cut-out look of the others)
  question: 'ui/shop/question.webp',
};

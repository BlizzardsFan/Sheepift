// The second counter: cans. The same paper tag as the wool counter (src/hud/counter.ts), hung
// just below it, with a little tin can drawn on a canvas as its icon (a stand-in picture).
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Ctx } from '../main';
import { buildCounter } from './counter';
import type { Counter } from './counter';

/** Share of the picture the can takes across. */
const CAN_FILL = 0.74;

/** A tin can seen a little from above, as a cut-out: grey tin, a red paper label with a cream band and a puff of wool on it. */
export function drawCanIcon(size = 256, label = '#e0574f', labelShade = '#9c3442'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  const s = size / 100;
  const w = CAN_FILL * 100;
  const left = (100 - w) / 2;
  const right = left + w;
  const top = 24;
  const bottom = 82;
  const rim = 9;
  g.scale(s, s);
  g.lineJoin = 'round';
  g.lineWidth = 3;
  const ink = '#3a2a33';
  // Body: tin, darker on the right.
  const tin = g.createLinearGradient(left, 0, right, 0);
  tin.addColorStop(0, '#f2f5f5');
  tin.addColorStop(0.55, '#c4cdd1');
  tin.addColorStop(1, '#8a939c');
  g.beginPath();
  g.moveTo(left, top);
  g.lineTo(left, bottom);
  g.ellipse(50, bottom, w / 2, rim, 0, Math.PI, 0, true);
  g.lineTo(right, top);
  g.closePath();
  g.fillStyle = tin;
  g.fill();
  // Label.
  const lt = top + 11;
  const lb = bottom - 6;
  const paper = g.createLinearGradient(left, 0, right, 0);
  paper.addColorStop(0, label);
  paper.addColorStop(1, labelShade);
  g.beginPath();
  g.moveTo(left, lt);
  g.ellipse(50, lt, w / 2, rim, 0, Math.PI, 0, true);
  g.lineTo(right, lb);
  g.ellipse(50, lb, w / 2, rim, 0, 0, Math.PI, false);
  g.closePath();
  g.fillStyle = paper;
  g.fill();
  // Cream band with a puff of wool.
  g.beginPath();
  g.ellipse(50, (lt + lb) / 2 + 4, 17, 13, 0, 0, Math.PI * 2);
  g.fillStyle = '#fbf1dc';
  g.fill();
  g.fillStyle = '#ffffff';
  for (const [x, y, r] of [
    [44, 58, 6],
    [51, 55, 7],
    [57, 59, 6],
    [50, 62, 6.5],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Outline.
  g.strokeStyle = ink;
  g.beginPath();
  g.moveTo(left, top);
  g.lineTo(left, bottom);
  g.ellipse(50, bottom, w / 2, rim, 0, Math.PI, 0, true);
  g.lineTo(right, top);
  g.stroke();
  // Lid: an ellipse with a ring.
  g.beginPath();
  g.ellipse(50, top, w / 2, rim, 0, 0, Math.PI * 2);
  g.fillStyle = '#dde3e5';
  g.fill();
  g.stroke();
  g.lineWidth = 1.6;
  g.beginPath();
  g.ellipse(50, top, w / 2 - 6, rim - 3, 0, 0, Math.PI * 2);
  g.strokeStyle = '#8a939c';
  g.stroke();
  return c;
}

/**
 * The can counter, hung below the wool counter. `listen` gets the function to call with each new
 * total (it counts whatever it is told). Started at once: build it after whatever sends the totals
 * has its own tick, so the number changes in the very frame a can lands.
 */
export function buildCanCounter(ctx: Ctx, listen: (hit: (total: number) => void) => void, down = 74): Counter {
  const texture = new CanvasTexture(drawCanIcon());
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  const counter = buildCounter(ctx, { name: 'can-counter', icon: { map: texture, fill: CAN_FILL }, down, listen: (hit) => listen(hit), stateKey: 'canCounter' });
  counter.start();
  return counter;
}

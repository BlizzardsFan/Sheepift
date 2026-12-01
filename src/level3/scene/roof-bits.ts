// The little things on the back row's flat roofs, so the roofs are not bare grey slabs: a vent
// (a dark stub under a fat cream mushroom cap with a yellow ball on top), a water tank (a fat cream
// tub on three short legs under a brick-red dome lid), a round skylight (a fat cream ring lying
// flat with a pane in it and a cream bar across) and a cowl (a fat cream pipe that rises and bends
// to face the camera, its mouth dark inside, a red band round its neck, a fat cream foot).
// Each is made of the floor's own shapes and paints, its foot at the origin, `wide` across.
import { Matrix4 } from 'three';
import type { BufferGeometry } from 'three';
import type { Paint } from './paint';
import { ball, band, hoop, placed, plate, post, turned } from './shapes';

/** One piece of a roof thing: its paint, its shape and where it goes (from the thing's foot). */
export interface Bit {
  paint: Paint;
  shape: BufferGeometry;
  at: Matrix4;
}

export const ROOF_BITS = ['vent', 'tank', 'skylight', 'cowl'] as const;
export type RoofBit = (typeof ROOF_BITS)[number];

/** The sizes the shapes below are drawn at (metres), each scaled to the `wide` asked for. */
const DRAWN: Record<RoofBit, number> = { vent: 2.6, tank: 3, skylight: 2.6, cowl: 1.5 };

/** The vent: a dark stub, a fat cream mushroom cap 2.6 across, a yellow ball on top; about 2.4 high. */
function vent(): Bit[] {
  // (the stub stands well clear under the cap: lower, it hid in the cap's shadow on the grey roof)
  const neck = 0.95;
  const cap = turned([
    [0.55, neck],
    [0.95, neck + 0.08],
    [1.22, neck + 0.2],
    [1.3, neck + 0.34],
    [1.24, neck + 0.52],
    [1.02, neck + 0.72],
    [0.66, neck + 0.86],
    [0, neck + 0.91],
  ], 28);
  return [
    { paint: 'grey', shape: post(0.65, neck + 0.3), at: new Matrix4() },
    { paint: 'cream', shape: cap, at: new Matrix4() },
    { paint: 'yellow', shape: ball(0.3, neck + 0.91 + 0.2), at: new Matrix4() },
  ];
}

/** The water tank: a fat cream tub 3 across (two soft bulges) on three short dark legs, a brick-red dome lid, a cream knob; about 2.3 high. */
function tank(): Bit[] {
  // (legs long enough to show under the tub from above; the lid a little narrower than the tub
  // and the tub tall, or from this high the red lid is all that shows)
  const legs = 0.5;
  const body = turned([
    [0, legs],
    [1.25, legs],
    [1.42, legs + 0.12],
    [1.5, legs + 0.33],
    [1.42, legs + 0.55],
    [1.5, legs + 0.77],
    [1.42, legs + 0.99],
    [1.3, legs + 1.1],
    [0, legs + 1.1],
  ], 32);
  const lidAt = legs + 1.06;
  const lid = turned([
    [0, lidAt],
    [1.22, lidAt],
    [1.28, lidAt + 0.1],
    [1.18, lidAt + 0.24],
    [0.9, lidAt + 0.38],
    [0.5, lidAt + 0.46],
    [0, lidAt + 0.48],
  ], 32);
  const bits: Bit[] = [
    { paint: 'cream', shape: body, at: new Matrix4() },
    { paint: 'brick', shape: lid, at: new Matrix4() },
    { paint: 'cream', shape: ball(0.25, lidAt + 0.48 + 0.16), at: new Matrix4() },
  ];
  // (three legs: two towards the camera, where they show under the tub, one behind)
  for (const a of [Math.PI / 3, -Math.PI / 3, Math.PI]) {
    bits.push({ paint: 'grey', shape: post(0.3, legs + 0.3), at: placed(Math.sin(a) * 1.0, 0, Math.cos(a) * 1.0) });
  }
  return bits;
}

/** The skylight: a fat cream ring 2.6 across lying flat, a pane in it, a fat cream bar across; about 0.55 high. */
function skylight(): Bit[] {
  const fat = 0.55;
  const r = 1.3 - fat / 2;
  const bar = band({ points: [[-r, 0], [r, 0]], half: 0.2, y0: 0.08, y1: 0.48, round: 0.2, ends: 'round' });
  return [
    { paint: 'cream', shape: hoop(r, fat, fat / 2), at: new Matrix4() },
    { paint: 'blue', shape: plate(r - 0.05, 0.22), at: placed(0, 0.02, 0) },
    // (the bar runs left to right, across the camera's view)
    { paint: 'cream', shape: bar, at: new Matrix4() },
  ];
}

/**
 * The cowl: a cream pipe 1 thick that rises and bends over towards the camera, its mouth 1.5
 * across tipped `tilt` radians up from facing straight ahead (so from above its round shows), dark
 * inside, a red band round its neck, a fat cream foot; about 2.4 high.
 */
function cowl(tilt: number): Bit[] {
  const pipe = 0.5;
  const bendAt = 1.3;
  const bend = 0.45;
  const turn = Math.PI / 2 - tilt;
  // (laid along x on the ground, then stood up: x becomes up, z stays forward)
  const points: [number, number][] = [[0, 0], [bendAt, 0]];
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * turn;
    points.push([bendAt + Math.sin(a) * bend, bend - Math.cos(a) * bend]);
  }
  const end = points[points.length - 1];
  const run = 0.15;
  points.push([end[0] + Math.cos(turn) * run, end[1] + Math.sin(turn) * run]);
  const tube = band({ points, half: pipe, y0: -pipe, y1: pipe, round: pipe, ends: 'flat' });
  tube.applyMatrix4(new Matrix4().makeRotationZ(Math.PI / 2));
  const [mouthY, mouthZ] = points[points.length - 1];
  // the mouth faces along the pipe's end: up by cos(turn), forward by sin(turn)
  const facing = new Matrix4().makeRotationX(turn);
  const back = 0.05;
  return [
    { paint: 'cream', shape: tube, at: new Matrix4() },
    // the mouth: a fat cream ring 1.5 across, dark inside
    { paint: 'cream', shape: hoop(0.57, 0.36, 0), at: placed(0, mouthY, mouthZ).multiply(facing) },
    { paint: 'grey', shape: plate(0.48, 0.2), at: placed(0, mouthY - Math.cos(turn) * back, mouthZ - Math.sin(turn) * back).multiply(facing) },
    // a red band round its neck, a fat cream foot
    { paint: 'brick', shape: hoop(pipe + 0.04, 0.34, 0.62), at: new Matrix4() },
    { paint: 'cream', shape: hoop(0.62, 0.44, 0.22), at: new Matrix4() },
  ];
}

/** The pieces of one roof thing `wide` across, its foot at the origin (`cowlTilt`: radians the cowl's mouth is tipped up). */
export function roofBit(kind: RoofBit, wide: number, cowlTilt = 0): Bit[] {
  const parts = kind === 'vent' ? vent() : kind === 'tank' ? tank() : kind === 'skylight' ? skylight() : cowl(cowlTilt);
  const k = wide / DRAWN[kind];
  const scale = new Matrix4().makeScale(k, k, k);
  for (const p of parts) p.at.premultiply(scale);
  return parts;
}

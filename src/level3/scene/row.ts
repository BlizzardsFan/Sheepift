// The back row's own kit: the buildings along the back are built of the same nine paints as the
// rest of the floor, but with materials of their own, so what is done to them (their fronts a tone
// lighter, their bricks as dark as level3scene.rowDark says, all of it faded towards the paper
// by level3scene.rowFade) does not reach the belts, trays and machines that share those colours.
//
// The fronts: under this level's sun a wall that faces the camera faces away from the sun, and the
// ramp gives it its darkest tone; the row read as one dark red band. Each shape put in with `front`
// carries how much each of its points faces the camera (puffCrease, 0 .. 1, from its normal), and
// the material moves those points `rowFrontLift` up the ramp (the toon's crease shade, turned
// round). The sides and the tops keep the tones they had.
//
// Their outlines (a kit made with `wobble`): every shape is cut into pieces about rowWobbleStep
// long and its points pushed by the slow field of ./wobble.ts, at most rowWobble metres. The push
// is kept per point, so changing rowWobble moves them again on the spot (0 = straight as before).
//
// Their faces (a kit made with `clay`): soft light and dark patches, as on clay smoothed by hand,
// from two layers of the smooth field by where each point is in the world: each point's colour is
// multiplied by 1 +- clayNoiseDark (the dark paints) or clayNoiseLight (cream, yellow, tin); the
// toon material multiplies it in (TN_TINT with vertex colours). No picture. clayNoise off = 1 all over.
import { BufferAttribute, Color, Mesh } from 'three';
import type { BufferGeometry, Material, Matrix4, Object3D } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { hexToLinear, mixHex } from '../../render/oklab';
import type { Toon } from '../../props/toon';
import type { Paint } from './paint';
import { softNoise, subdivide, wobbleAt } from './wobble';

/** How much a normal faces the camera's way (+z), 0 .. 1: none up to `from`, all from `to` on, smooth between. */
export function frontness(nz: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (nz - from) / Math.max(1e-6, to - from)));
  return t * t * (3 - 2 * t);
}

/** Write each point's frontness into the geometry (as puffCrease), or 0 all over. */
export function markFronts(g: BufferGeometry, on: boolean, from: number, to: number): void {
  const n = g.getAttribute('normal');
  const out = new Float32Array(g.getAttribute('position').count);
  if (on && n) for (let i = 0; i < out.length; i++) out[i] = frontness(n.getZ(i), from, to);
  g.setAttribute('puffCrease', new BufferAttribute(out, 1));
}

/** The back row's two brick paints at their darkest (the other paints have no dark end). */
const DARK_ENDS: Partial<Record<Paint, 'level3scene.brickDark' | 'level3scene.brickDeepDark'>> = { brick: 'level3scene.brickDark', brickDeep: 'level3scene.brickDeepDark' };

/**
 * A paint as the back row wears it: its bricks level3scene.rowDark of the way from the floor's
 * own brick paints to their dark ends, so that the row can stand back as a dark ground behind the
 * lines; every other paint as it is. Only here: the machines' brick parts keep the paint itself.
 */
export function rowPaint(tune: Tune, name: Paint): string {
  const dark = DARK_ENDS[name];
  const own = tune.get(`level3scene.${name}`);
  const painted = dark ? mixHex(own, tune.get(dark), Math.max(0, Math.min(1, tune.get('level3scene.rowDark')))) : own;
  // (its walls a little paler: only its two brick paints, towards a pale brick of their own hue.
  // Its roofs, windows, doors, plinths and trims keep their paints: they are what the row is
  // drawn with, and with them paler too it was all one grey.)
  const end = PALE_ENDS[name];
  return end ? mixHex(painted, tune.get(end), Math.max(0, Math.min(1, tune.get('level3scene.rowPale')))) : painted;
}

/** The back row's brick paints at their palest. */
const PALE_ENDS: Partial<Record<Paint, 'level3scene.brickPale' | 'level3scene.brickDeepPale'>> = { brick: 'level3scene.brickPale', brickDeep: 'level3scene.brickDeepPale' };

/**
 * How much of the air there is before a point of the row `y` metres up: none up to `from`, all of
 * `most` from `to` on. The row's foot stays as painted; its roofs, the billboard and the chimneys
 * go into the paper the higher they are.
 */
export function hazeAt(y: number, from: number, to: number, most: number): number {
  const t = Math.max(0, Math.min(1, (y - from) / Math.max(1e-6, to - from)));
  return Math.max(0, Math.min(1, most)) * t * t * (3 - 2 * t);
}

/** How far the row's fronts are lit up the ramp: less the darker the row is (a dark row with bright fronts is no darker to the camera). */
export function rowLift(tune: Tune): number {
  const t = Math.max(0, Math.min(1, tune.get('level3scene.rowDark')));
  return tune.get('level3scene.rowFrontLift') + (tune.get('level3scene.rowFrontLiftDark') - tune.get('level3scene.rowFrontLift')) * t;
}

/**
 * A tone of the back row as it is drawn: level3scene.rowFade of the way to rowFadeTo, the paper
 * behind the floor. Every paint of the row and every one of its three tones goes the same share
 * of the way, so the row gets paler, less coloured and flatter all at once (its roofs, windows
 * and doors with its walls: no row of dark holes left in a pale wall) and sinks into the
 * background it is. 0 = as painted.
 */
export function rowFaded(tune: Tune, tone: string): string {
  return mixHex(tone, tune.get('level3scene.rowFadeTo'), Math.max(0, Math.min(1, tune.get('level3scene.rowFade'))));
}

export interface RowKit {
  /** Put a shape in, moved by `at` (it is changed in place); `front`: its camera-facing side is lit a tone up. */
  add(paint: Paint, shape: BufferGeometry, at?: Matrix4, front?: { front?: boolean }): void;
  /** Build one mesh a paint under `parent`. */
  build(parent: Object3D, name: string): void;
}

export interface RowKitOptions {
  /** Cut the shapes up and push their points (see above). */
  wobble?: boolean;
  /** Soft light and dark patches on the faces (see above). */
  clay?: boolean;
  /** Gaps that must not get narrower: [x, z] middles; nothing within rowWobbleClear of one is pushed towards it. */
  clear?: readonly (readonly [number, number])[];
}

export function createRowKit(tune: Tune, opts: RowKitOptions = {}): RowKit {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.rowFrontLift');
  const base = new Color();
  const ramp = new Color();
  const tone = (name: Paint, step: 'clayLight' | 'clayMid' | 'clayDark'): string =>
    `#${base.set(rowPaint(tune, name)).multiply(ramp.set(tune.get(`stations.${step}`))).getHexString()}`;
  const look = (name: Paint) => ({ light: rowFaded(tune, tone(name, 'clayLight')), mid: rowFaded(tune, tone(name, 'clayMid')), dark: rowFaded(tune, tone(name, 'clayDark')), crease: -rowLift(tune) });
  const toons = new Map<Paint, Toon>();
  const toonOf = (name: Paint): Toon => {
    let t = toons.get(name);
    if (!t) {
      t = createToon(tune, { ...PLAIN_LOOK, ...look(name) });
      if (opts.clay) {
        t.material.vertexColors = true;
        t.material.defines = { ...t.material.defines, TN_TINT: '' };
      }
      toons.set(name, t);
    }
    return t;
  };
  tune.onChange((path) => {
    if (!path.startsWith('level3scene.') && !path.startsWith('stations.clay')) return;
    for (const [name, t] of toons) t.set(look(name));
  });
  const parts = new Map<Paint, BufferGeometry[]>();
  /** A built geometry as it was drawn and each point's push at the most 1. */
  interface Pushed {
    g: BufferGeometry;
    base: Float32Array;
    push: Float32Array;
  }
  const pushes: Pushed[] = [];
  /** A built geometry's field value at each point (-1 .. 1), and whether its paint is a light one. */
  interface Clayed {
    g: BufferGeometry;
    field: Float32Array;
    light: boolean;
    /** Its paint, and how high each point is (for the air before the row). */
    paint: Paint;
    high: Float32Array;
  }
  const clays: Clayed[] = [];
  const clayed = (g: BufferGeometry, paint: Paint): Clayed => {
    const pos = g.getAttribute('position').array as ArrayLike<number>;
    const field = new Float32Array(pos.length / 3);
    const s = 1 / num('clayNoiseSize');
    for (let i = 0; i < field.length; i++) field[i] = clayField(pos[i * 3] * s, pos[i * 3 + 1] * s, pos[i * 3 + 2] * s);
    const high = new Float32Array(field.length);
    for (let i = 0; i < high.length; i++) high[i] = pos[i * 3 + 1];
    const c = { g, field, light: LIGHT_PAINTS.includes(paint), paint, high };
    tint(c);
    return c;
  };
  const tint = (c: Clayed): void => {
    const on = tune.get('level3scene.clayNoise');
    const amount = on ? num(c.light ? 'clayNoiseLight' : 'clayNoiseDark') : 0;
    const out = new Float32Array(c.field.length * 3);
    // The air: a point's colour is multiplied towards the paper's by how high it is. What each
    // channel has to be multiplied by to turn this paint's middle tone into the paper (in linear
    // light, as the tint is multiplied in); its light and dark tones end a little either side of
    // the paper, so a thing high up is faint, not flat.
    const [from, to, most] = [num('rowHazeFrom'), num('rowHazeTo'), num('rowHaze')];
    const paper = hexToLinear(tune.get('level3scene.rowFadeTo'));
    const mid = hexToLinear(rowFaded(tune, tone(c.paint, 'clayMid')));
    const toPaper = paper.map((v, k) => v / Math.max(0.02, mid[k]));
    for (let i = 0; i < c.field.length; i++) {
      // (the patches are meant on the screen's colours: the factor goes in linear, the colour's own space)
      const clay = Math.pow(Math.max(0, 1 + amount * c.field[i]), 2.2);
      const air = most > 0 ? hazeAt(c.high[i], from, to, most) : 0;
      for (let k = 0; k < 3; k++) out[i * 3 + k] = clay * (1 + (toPaper[k] - 1) * air);
    }
    c.g.setAttribute('color', new BufferAttribute(out, 3));
  };
  const pushable = (g: BufferGeometry): Pushed => {
    const base = Float32Array.from(g.getAttribute('position').array as ArrayLike<number>);
    const push = new Float32Array(base.length);
    const size = num('rowWobbleSize');
    const clearR = num('rowWobbleClear');
    for (let i = 0; i < base.length; i += 3) {
      const [dx, dy, dz] = wobbleAt(base[i], base[i + 1], base[i + 2], size, opts.clear ?? [], clearR);
      push[i] = dx;
      push[i + 1] = dy;
      push[i + 2] = dz;
    }
    const p = { g, base, push };
    pushTo(p, num('rowWobble'));
    return p;
  };
  const pushTo = (p: Pushed, amount: number): void => {
    const pos = p.g.getAttribute('position') as BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i++) arr[i] = p.base[i] + p.push[i] * amount;
    pos.needsUpdate = true;
    p.g.computeVertexNormals();
    p.g.computeBoundingSphere();
    p.g.computeBoundingBox();
  };
  tune.onChange((path) => {
    if (path === 'level3scene.rowWobble') for (const p of pushes) pushTo(p, num('rowWobble'));
    if (RETINT.some((p) => path.startsWith(p))) for (const c of clays) tint(c);
  });
  return {
    add(paint, shape, at, front) {
      let g = shape.index ? shape : mergeVertices(shape);
      if (at) g.applyMatrix4(at);
      g.deleteAttribute('uv');
      // (which side faces the camera is read before the outline is pushed about)
      markFronts(g, front?.front ?? false, num('rowFrontFrom'), num('rowFrontTo'));
      if (opts.wobble) {
        // (a new point's mark: halfway between those of the two ends of the edge it cuts)
        const flat = subdivide(g, num('rowWobbleStep'), ['puffCrease']);
        flat.computeVertexNormals();
        g.dispose();
        g = flat;
      }
      const list = parts.get(paint) ?? [];
      list.push(g);
      parts.set(paint, list);
    },
    build(parent, name) {
      for (const [paint, list] of parts) {
        const merged = mergeGeometries(list, false);
        if (!merged) continue;
        if (opts.clay) clays.push(clayed(merged, paint));
        if (opts.wobble) pushes.push(pushable(merged));
        const mesh = new Mesh(merged, toonOf(paint).material as Material);
        mesh.name = `${name}-${paint}`;
        addToScene(parent, mesh, { cast: true, receive: true });
        for (const g of list) g.dispose();
      }
      parts.clear();
    },
  };
}


/**
 * How far into the paper the chimneys' smoke, which is not of the row's own paints, goes with it,
 * `y` metres up: by the row's fade (or half its walls' paleness, whichever is more) and by the air
 * at that height, each `share` times as far; 0 = as it is, 1 = paper. (The billboard's picture is
 * left out of all of it: it is drawn as it is.)
 */
export function rowBack(tune: Tune, y: number, share: number): number {
  const get = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.rowFade');
  const flat = Math.max(get('rowFade'), get('rowPale') * 0.5) * share;
  const air = hazeAt(y, get('rowHazeFrom'), get('rowHazeTo'), get('rowHaze')) * share;
  return Math.max(0, Math.min(1, 1 - (1 - Math.min(1, flat)) * (1 - Math.min(1, air))));
}

/** The numbers a change of which paints the row's points again (its patches and the air before it). */
const RETINT = ['level3scene.clayNoise', 'level3scene.rowHaze', 'level3scene.rowPale', 'level3scene.rowFade', 'level3scene.rowDark', 'level3scene.brick', 'level3scene.grey', 'level3scene.cream', 'level3scene.yellow'];

/** The paints that take the lighter patches. */
const LIGHT_PAINTS: readonly Paint[] = ['cream', 'yellow', 'blank'];

/** Two layers of the smooth field, a big bump and one half its size, in -1 .. 1. */
export function clayField(x: number, y: number, z: number): number {
  const big = softNoise(x, y, z, 7);
  const small = softNoise(x * 2.1 + 17.3, y * 2.1 + 5.1, z * 2.1 + 9.7, 8);
  return Math.max(-1, Math.min(1, (big + 0.45 * small) / 1.1));
}

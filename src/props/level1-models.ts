// The first level's things (public/props/l1-*.glb): the house (3 levels), the cake (full, half, the
// empty plate), the stand (3 levels) and its turning pole. Drawn like the other things with their
// own colour picture (./factory-models.ts factoryMaterial: the toon ramp, graded), and lit up a
// little when a sheep in the hand could go there.
//
// A model that is not there yet is stood in for by plain shapes in the same size and colours: to
// put a model in, add its file to public/props/ and its name to HAVE. Same frame for both: one
// grown sheep's length is 1, the middle of the foot at the origin, the front towards +z.
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, ExtrudeGeometry, NearestFilter, RepeatWrapping, RGBAFormat, Shape, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import type { Tune } from '../config/tune';
import { CAKE_SPOTS, HOUSE_SPOTS, POLE_HEIGHT, STAND_SPOTS } from '../stations/spots';
import { factoryMaterial, loadModelFile } from './factory-models';
import type { PlainModel } from './factory-models';
import type { Toon } from './toon';

export const LEVEL1_MODELS = ['l1-hut-1', 'l1-hut-2', 'l1-hut-3', 'l1-cake-full', 'l1-cake-half', 'l1-plate', 'l1-barber-1', 'l1-barber-2', 'l1-barber-3', 'l1-pole'] as const;
export type Level1Model = (typeof LEVEL1_MODELS)[number];

/** The models that are there as files. */
const HAVE: ReadonlySet<Level1Model> = new Set<Level1Model>(LEVEL1_MODELS);

/** Little things that are always these shapes: the candle, a party hat. */
export type Level1Shape = 'candle' | 'hat';

// ----- colours of the shapes: one small picture, a cell per colour, stripes in its upper half

const COLOURS = {
  wood: '#cf9350',
  woodDark: '#b0763c',
  red: '#b8303a',
  redDark: '#96242f',
  wall: '#c4443a',
  roof: '#8f5f46',
  cream: '#f1dcbc',
  door: '#c5874e',
  brick: '#b8523f',
  pink: '#f59cba',
  sponge: '#f1d18d',
  white: '#fbf5ee',
  berry: '#d9242f',
  leaf: '#58a043',
  blue: '#3f67c9',
  glass: '#f3b1ba',
  gold: '#f6c544',
  crumb: '#e0b45c',
} as const;
type ColourName = keyof typeof COLOURS;
const NAMES = Object.keys(COLOURS) as ColourName[];
const SIDE = 64;
const CELL = 8;

let picture: DataTexture | null = null;
function palette(): DataTexture {
  if (picture) return picture;
  const data = new Uint8Array(SIDE * SIDE * 4);
  const c = new Color();
  const put = (x: number, y: number, name: ColourName): void => {
    c.set(COLOURS[name]);
    const i = (y * SIDE + x) * 4;
    const hex = c.getHex();
    data[i] = (hex >> 16) & 255;
    data[i + 1] = (hex >> 8) & 255;
    data[i + 2] = hex & 255;
    data[i + 3] = 255;
  };
  for (let y = 0; y < SIDE / 2; y++) for (let x = 0; x < SIDE; x++) put(x, y, NAMES[Math.floor(y / CELL) * (SIDE / CELL) + Math.floor(x / CELL)] ?? 'white');
  // stripes that climb once round the pole: red, white, blue, white
  const bands: ColourName[] = ['red', 'white', 'blue', 'white'];
  for (let y = SIDE / 2; y < SIDE; y++) for (let x = 0; x < SIDE; x++) put(x, y, bands[Math.floor((x / SIDE + (y - SIDE / 2) / (SIDE / 2)) * 4) % 4]);
  picture = new DataTexture(data, SIDE, SIDE, RGBAFormat);
  picture.colorSpace = SRGBColorSpace;
  picture.magFilter = picture.minFilter = NearestFilter;
  picture.wrapS = RepeatWrapping;
  picture.needsUpdate = true;
  return picture;
}

class Shapes {
  private readonly parts: BufferGeometry[] = [];

  /** One piece in one colour (or the pole's stripes, climbing once round it). */
  add(geometry: BufferGeometry, colour: ColourName | 'stripes', place: (g: BufferGeometry) => void = () => {}): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const uv = g.getAttribute('uv') as BufferAttribute;
    const n = NAMES.indexOf(colour as ColourName);
    for (let i = 0; i < uv.count; i++) {
      if (colour === 'stripes') {
        uv.setXY(i, uv.getX(i), 0.5 + 0.499 * Math.min(1, Math.max(0, uv.getY(i))));
      } else uv.setXY(i, (((n % (SIDE / CELL)) + 0.5) * CELL) / SIDE, ((Math.floor(n / (SIDE / CELL)) + 0.5) * CELL) / SIDE);
    }
    place(g);
    this.parts.push(g);
    return this;
  }

  box(colour: ColourName, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0): this {
    return this.add(new BoxGeometry(w, h, d), colour, (g) => {
      g.rotateZ(turn);
      g.translate(x, y, z);
    });
  }

  disc(colour: ColourName, top: number, bottom: number, h: number, x: number, y: number, z: number, n = 36): this {
    return this.add(new CylinderGeometry(top, bottom, h, n), colour, (g) => g.translate(x, y + h / 2, z));
  }

  ball(colour: ColourName, r: number, x: number, y: number, z: number, sy = 1): this {
    return this.add(new SphereGeometry(r, 18, 12), colour, (g) => {
      g.scale(1, sy, 1);
      g.translate(x, y, z);
    });
  }

  build(scale = 1): PlainModel {
    const geometry = new BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
    ] as const) {
      const total = this.parts.reduce((n, p) => n + p.getAttribute(name).count, 0);
      const out = new Float32Array(total * size);
      let at = 0;
      for (const p of this.parts) {
        const a = p.getAttribute(name) as BufferAttribute;
        out.set(a.array as Float32Array, at);
        at += a.count * size;
      }
      geometry.setAttribute(name, new BufferAttribute(out, size));
    }
    for (const p of this.parts) p.dispose();
    geometry.scale(scale, scale, scale);
    geometry.computeBoundingBox();
    return { geometry, map: palette(), size: geometry.boundingBox!.getSize(new Vector3()) };
  }
}

/** A heart about 1 across, its point down. */
export function heartShape(): Shape {
  const s = new Shape();
  s.moveTo(0, -0.46);
  s.bezierCurveTo(-0.2, -0.3, -0.52, -0.08, -0.5, 0.18);
  s.bezierCurveTo(-0.48, 0.44, -0.14, 0.52, 0, 0.24);
  s.bezierCurveTo(0.14, 0.52, 0.48, 0.44, 0.5, 0.18);
  s.bezierCurveTo(0.52, -0.08, 0.2, -0.3, 0, -0.46);
  return s;
}

function archShape(w: number, h: number): Shape {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true);
  s.lineTo(w / 2, 0);
  return s;
}

function house(level: number): PlainModel {
  const p = HOUSE_SPOTS[level];
  const w = p.halfWidth * 2 * 0.86;
  const d = p.halfDepth * 2;
  const wallH = [0.78, 0.95, 1.1][level];
  const top = wallH + [0.72, 0.85, 0.95][level];
  const b = new Shapes();
  const flat = { depth: 0.05, bevelEnabled: false };
  // walls, with the gables front and back
  const gable = new Shape();
  gable.moveTo(-w / 2, 0);
  gable.lineTo(-w / 2, wallH);
  gable.lineTo(0, top);
  gable.lineTo(w / 2, wallH);
  gable.lineTo(w / 2, 0);
  b.add(new ExtrudeGeometry(gable, { depth: d, bevelEnabled: false }), 'wall', (g) => g.translate(0, 0.06, -d / 2));
  b.box('cream', w + 0.1, 0.12, d + 0.1, 0, 0.06, 0);
  // the roof: two slopes, cream along the front and back
  const slope = Math.atan2(top - wallH, w / 2);
  const long = Math.hypot(top - wallH, w / 2) + 0.26;
  for (const side of [-1, 1]) {
    const x = (side * (w / 2 + 0.1)) / 2;
    const y = (wallH + top) / 2 + 0.04;
    b.box('roof', long, 0.14, d + 0.24, x, y, 0, -side * slope);
    for (const z of [-1, 1]) b.box('cream', long + 0.04, 0.17, 0.12, x, y - 0.02, z * (d / 2 + 0.12), -side * slope);
  }
  // door and window on the front
  const doorH = 0.62 + 0.1 * level;
  const doorW = 0.46 + 0.05 * level;
  b.add(new ExtrudeGeometry(archShape(doorW + 0.14, doorH + 0.07), flat), 'cream', (g) => g.translate(0, 0, d / 2));
  b.add(new ExtrudeGeometry(archShape(doorW, doorH), flat), 'door', (g) => g.translate(0, 0, d / 2 + 0.02));
  b.ball('woodDark', 0.035, doorW * 0.32, doorH * 0.45, d / 2 + 0.09);
  b.add(new ExtrudeGeometry(heartShape(), flat), 'cream', (g) => {
    g.scale(p.window.w * 1.45, p.window.w * 1.45, 1);
    g.translate(0, p.window.y, d / 2 + 0.005);
  });
  b.add(new ExtrudeGeometry(heartShape(), flat), 'glass', (g) => {
    g.scale(p.window.w, p.window.w, 1);
    g.translate(0, p.window.y, d / 2 + 0.02);
  });
  for (const c of p.chimneys) {
    b.box('brick', 0.22, 0.5, 0.22, c.x, c.y - 0.3, c.z);
    b.box('cream', 0.28, 0.1, 0.28, c.x, c.y - 0.05, c.z);
  }
  return b.build();
}

function stand(level: number): PlainModel {
  const p = STAND_SPOTS[level];
  const b = new Shapes();
  b.disc('woodDark', p.radius, p.radius, p.floor - 0.03, 0, 0, 0, 48);
  b.disc('wood', p.radius * 0.985, p.radius, 0.03, 0, p.floor - 0.03, 0, 48);
  // the boards: thin dark lines out from the middle
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.add(new BoxGeometry(p.radius * 0.94, 0.006, 0.014), 'woodDark', (g) => {
      g.translate(p.radius * 0.5, p.floor + 0.003, 0);
      g.rotateY(a);
    });
  }
  for (const s of p.seats) {
    b.disc('redDark', p.pad, p.pad * 0.95, p.cushion - p.floor - 0.03, s.x, p.floor, s.z);
    b.add(new SphereGeometry(p.pad, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), 'red', (g) => {
      g.scale(1, 0.1, 1);
      g.translate(s.x, p.cushion - 0.035, s.z);
    });
  }
  return b.build();
}

function pole(): PlainModel {
  const b = new Shapes();
  const r = 0.115;
  b.disc('woodDark', 0.17, 0.19, 0.08, 0, 0, 0);
  b.disc('wood', 0.145, 0.16, 0.08, 0, 0.08, 0);
  const from = 0.16;
  const turns = 3;
  const each = (POLE_HEIGHT - 0.36 - from) / turns;
  for (let i = 0; i < turns; i++) b.add(new CylinderGeometry(r, r, each, 32, 12, true), 'stripes', (g) => g.translate(0, from + each * (i + 0.5), 0));
  b.disc('wood', 0.15, 0.15, 0.07, 0, POLE_HEIGHT - 0.36, 0);
  b.ball('wood', 0.15, 0, POLE_HEIGHT - 0.15, 0);
  return b.build();
}

/** (the shapes of the cake are made with the plate 1 across, then made as small as the model) */
const CAKE_TOP = 0.36;
const CAKE_FIT = 2 * CAKE_SPOTS.plate;

function plate(b: Shapes): Shapes {
  b.disc('white', 0.5, 0.34, 0.05, 0, 0, 0);
  return b.disc('white', 0.35, 0.35, 0.01, 0, 0.045, 0);
}

function cream(b: Shapes, x: number, z: number, y: number, s = 1): void {
  b.ball('white', 0.085 * s, x, y + 0.03, z, 0.7);
  b.ball('white', 0.06 * s, x, y + 0.085 * s, z, 0.8);
  b.ball('white', 0.032 * s, x, y + 0.13 * s, z);
}

function berry(b: Shapes, x: number, z: number, y: number): void {
  b.add(new SphereGeometry(0.12, 18, 14), 'berry', (g) => {
    g.scale(1, 1.25, 1);
    g.translate(x, y + 0.12, z);
  });
  b.add(new ConeGeometry(0.08, 0.05, 8), 'leaf', (g) => g.translate(x, y + 0.275, z));
}

/** The cake: all of it, or with a bite out of its front. */
function cake(half: boolean): PlainModel {
  const b = plate(new Shapes());
  const r = 0.37;
  const from = half ? Math.PI * 0.12 : 0;
  const arc = half ? Math.PI * 1.12 : Math.PI * 2;
  const ring = (colour: ColourName, radius: number, y: number, h: number): void => {
    b.add(new CylinderGeometry(radius, radius, h, 36, 1, true, from, arc), colour, (g) => g.translate(0, y + h / 2, 0));
  };
  ring('sponge', r, 0.05, 0.31);
  ring('pink', r + 0.008, 0.16, 0.04);
  ring('pink', r + 0.014, 0.27, 0.1);
  b.add(new CircleGeometry(r + 0.014, 36, 0, Math.PI * 2), 'pink', (g) => {
    g.rotateX(-Math.PI / 2);
    g.translate(0, CAKE_TOP + 0.008, 0);
    if (half) {
      // (what is bitten off: pulled in to the cut)
      const pos = g.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let a = Math.atan2(pos.getX(i), pos.getZ(i));
        if (a < 0) a += Math.PI * 2;
        if (a < from || a > from + arc) pos.setXYZ(i, 0, pos.getY(i), 0);
      }
    }
  });
  if (half) {
    for (const a of [from, from + arc]) {
      b.add(new BoxGeometry(0.012, 0.3, r * 0.98), 'sponge', (g) => {
        g.translate(0, 0.2, r * 0.49);
        g.rotateY(a);
      });
      b.add(new BoxGeometry(0.016, 0.05, r * 0.98), 'pink', (g) => {
        g.translate(0, 0.18, r * 0.49);
        g.rotateY(a);
      });
    }
    for (const [x, z] of [[-0.3, 0.32], [-0.18, 0.4], [-0.37, 0.2]]) b.ball('crumb', 0.03, x, 0.07, z);
    cream(b, 0.02, -0.2, CAKE_TOP);
    berry(b, 0.16, -0.06, CAKE_TOP);
  } else {
    cream(b, -0.17, 0.02, CAKE_TOP);
    cream(b, 0.08, 0.2, CAKE_TOP, 0.9);
    berry(b, 0.15, -0.1, CAKE_TOP);
  }
  return b.build(CAKE_FIT);
}

function emptyPlate(): PlainModel {
  const b = plate(new Shapes());
  for (const [x, z, s] of [[-0.12, -0.08, 0.05], [0.16, 0.02, 0.035], [-0.05, 0.16, 0.03], [0.07, -0.18, 0.022], [0.2, 0.18, 0.018]]) b.ball('crumb', s, x, 0.06, z, 0.7);
  b.ball('pink', 0.05, 0.03, 0.055, 0.04, 0.2);
  return b.build(CAKE_FIT);
}

function candle(): PlainModel {
  const b = new Shapes();
  const h = CAKE_SPOTS.candle.h;
  b.add(new CylinderGeometry(0.045, 0.045, h, 16, 1, true), 'blue', (g) => g.translate(0, h / 2, 0));
  for (let i = 0; i < 3; i++) b.disc('white', 0.05, 0.05, h * 0.14, 0, h * (0.12 + 0.3 * i), 0, 16);
  b.disc('white', 0.045, 0.045, 0.01, 0, h, 0, 16);
  return b.build();
}

/** A party hat about 1 wide, its brim at the origin. */
function hat(): PlainModel {
  const b = new Shapes();
  const bands: ColourName[] = ['pink', 'white', 'pink', 'white', 'pink'];
  const h = 1.5;
  bands.forEach((c, i) => {
    const y0 = (i / bands.length) * h;
    const y1 = ((i + 1) / bands.length) * h;
    b.add(new CylinderGeometry(0.5 * (1 - y1 / h), 0.5 * (1 - y0 / h), y1 - y0, 20, 1, true), c, (g) => g.translate(0, (y0 + y1) / 2, 0));
  });
  b.ball('gold', 0.2, 0, h + 0.05, 0);
  return b.build();
}

const SHAPES: Record<Level1Model | Level1Shape, () => PlainModel> = {
  'l1-hut-1': () => house(0),
  'l1-hut-2': () => house(1),
  'l1-hut-3': () => house(2),
  'l1-cake-full': () => cake(false),
  'l1-cake-half': () => cake(true),
  'l1-plate': emptyPlate,
  'l1-barber-1': () => stand(0),
  'l1-barber-2': () => stand(1),
  'l1-barber-3': () => stand(2),
  'l1-pole': pole,
  candle,
  hat,
};

const got = new Map<string, Promise<PlainModel>>();
/** The model, or the shapes that stand in for it (a file that cannot be read: the same). */
export function level1Model(name: Level1Model | Level1Shape): Promise<PlainModel> {
  let p = got.get(name);
  if (!p) {
    p = HAVE.has(name as Level1Model) ? loadModelFile(`${name}.glb`).catch(() => SHAPES[name]()) : Promise.resolve(SHAPES[name]());
    got.set(name, p);
  }
  return p;
}

/** The colour added when it lights up. */
const GLOW = /* glsl */ `
uniform float uLit;
`;
const GLOW_LINE = /* glsl */ `
gl_FragColor.rgb += uLit * vec3(0.15, 0.12, 0.06) * (0.35 + gl_FragColor.rgb);
#include <tonemapping_fragment>`;

export interface LitToon extends Toon {
  /** 0 .. 1: how lit up. */
  lit: { value: number };
}

/** The other things' material, with a light of its own. */
export function level1Material(tune: Tune, model: PlainModel): LitToon {
  const toon = factoryMaterial(tune, model.map);
  const lit = { value: 0 };
  const before = toon.material.onBeforeCompile.bind(toon.material);
  toon.material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    if (!shader.fragmentShader.includes('#include <tonemapping_fragment>')) throw new Error('level 1 things: #include <tonemapping_fragment> not found in the three.js shader');
    shader.uniforms.uLit = lit;
    shader.fragmentShader = GLOW + shader.fragmentShader.replace('#include <tonemapping_fragment>', GLOW_LINE);
  };
  const key = toon.material.customProgramCacheKey.bind(toon.material);
  toon.material.customProgramCacheKey = () => `${key()}-lit`;
  return { material: toon.material, set: toon.set, dispose: toon.dispose, lit };
}

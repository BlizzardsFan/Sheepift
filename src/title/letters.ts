// The name on the sky: S H . I F T written with a flat brush, and a
// smaller E E P in the accent colour over the gap where the sheep stands. Every letter is a
// card of its own (it can come stroke by stroke, be knocked over and spring back).
//
// The board's own space: x to the right, y up, metres; (0, 0) is the middle of the gap between
// H and I on the baseline, which is where the sheep's feet are.
import { Color, Group, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader } from 'three';
import type { Texture } from 'three';
import type { Tune } from '../config/tune';

/** The big letters, left to right, and on which side of the sheep each stands (-1 left, 1 right). */
export const BIG = [
  { key: 's', side: -1 },
  { key: 'h', side: -1 },
  { key: 'i', side: 1 },
  { key: 'f', side: 1 },
  { key: 't', side: 1 },
] as const;
/** The small ones over the sheep. */
export const SMALL = ['e1', 'e2', 'p'] as const;

export type LetterKey = (typeof BIG)[number]['key'] | (typeof SMALL)[number];

/** Each letter's picture in public/title: its size in pixels (a capital is CAP px tall on that sheet). */
const SIZE: Readonly<Record<LetterKey, readonly [number, number]>> = {
  s: [257, 380],
  h: [299, 374],
  i: [102, 395],
  f: [272, 390],
  t: [335, 394],
  e1: [281, 385],
  e2: [271, 389],
  p: [297, 406],
};
const CAP = 385;

export interface Letter {
  readonly key: LetterKey;
  /** Stands at `x`, `y` (its foot's middle); turn it about its foot with `root.rotation.z`. */
  readonly root: Group;
  /** The card itself, on its foot: scale it to squash or stretch the letter, its foot stays. */
  readonly card: Mesh;
  /** Width and height, metres. */
  readonly w: number;
  readonly h: number;
  /** Where it stands when the name is whole (SHEEPIFT), and how it leans there (rad). */
  open: { x: number; y: number; lean: number };
  /** Where it stands before the sheep is there (SHIFT; the small ones: on the sheep's back, out of sight). */
  shut: { x: number; y: number; lean: number };
  /** How much of it is written, 0 .. 1 (left to right, top to bottom a little ahead). */
  written: number;
}

export interface TitleLetters {
  /** Put this where the sheep's feet are, facing the camera. */
  readonly group: Group;
  readonly big: readonly Letter[];
  readonly small: readonly Letter[];
  /** From the left end of S to the right end of T when whole / before the sheep, metres, and how far the gap is left of the middle of that. */
  readonly width: number;
  readonly widthShut: number;
  readonly offset: number;
  /** Every letter where `at` says: 0 = SHIFT, 1 = SHEEPIFT (the opening moves them itself instead). */
  settle(at: number): void;
  /** After moving things by hand: push `written` to the materials. */
  commit(): void;
  /** How see-through the whole name is, 0 .. 1 (it fades as the camera leaves it). */
  setShow(show: number): void;
}

/** A letter shows up to `uShow` along a slanted front, with a soft dry edge. */
const WRITE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const WRITE_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uInk;
uniform float uShow;
uniform float uAlpha;
uniform float uDown;
varying vec2 vUv;
void main() {
  float cover = texture2D(uMap, vUv).a;
  // the front runs along the stroke: left to right (uDown 0) or top to bottom (uDown 1), a little slanted
  float along = mix(vUv.x + 0.12 * (1.0 - vUv.y), (1.0 - vUv.y) + 0.12 * vUv.x, uDown) / 1.12;
  float front = uShow * 1.08 - 0.04;
  float wet = 1.0 - smoothstep(front - 0.05, front, along);
  float a = cover * wet * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uInk, a);
  #include <colorspace_fragment>
}`;

export function buildTitleLetters(tune: Tune): TitleLetters {
  const group = new Group();
  group.name = 'title-letters';
  const loader = new TextureLoader();
  const ink = new Color();
  const accent = new Color();
  const mats = new Map<Letter, ShaderMaterial>();

  const make = (key: LetterKey, scale: number, small: boolean): Letter => {
    const m = (tune.get('title.letter') / CAP) * scale;
    const w = SIZE[key][0] * m;
    const h = SIZE[key][1] * m;
    const map: Texture = loader.load(`${import.meta.env.BASE_URL}title/letter-${key}.png`);
    map.colorSpace = SRGBColorSpace;
    const mat = new ShaderMaterial({
      vertexShader: WRITE_VERTEX,
      fragmentShader: WRITE_FRAGMENT,
      uniforms: { uMap: { value: map }, uInk: { value: small ? accent : ink }, uShow: { value: 1 }, uAlpha: { value: 1 }, uDown: { value: key === 'i' ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
    });
    const geo = new PlaneGeometry(w, h);
    geo.translate(0, h / 2, 0);
    const card = new Mesh(geo, mat);
    card.name = `title-letter-${key}`;
    const root = new Group();
    root.add(card);
    group.add(root);
    const letter: Letter = { key, root, card, w, h, open: { x: 0, y: 0, lean: 0 }, shut: { x: 0, y: 0, lean: 0 }, written: 1 };
    mats.set(letter, mat);
    return letter;
  };

  const big = BIG.map((b) => make(b.key, 1, false));
  const small = SMALL.map((k) => make(k, tune.get('title.small'), true));

  let width = 0;
  let widthShut = 0;
  let offset = 0;
  const layout = (): void => {
    const gap = tune.get('title.gap');
    const slot = tune.get('title.slot');
    const lean = (tune.get('title.lean') * Math.PI) / 180;
    // a little unevenness, as written by hand (degrees; H and I lean away from the sheep besides)
    const hand: Readonly<Record<string, number>> = { s: 1.5, h: 0, i: 0, f: -1.2, t: 1 };
    // Left of the gap, from the gap outwards: H, S. Right of it: I, F, T.
    let x = -slot / 2;
    for (const l of [big[1], big[0]]) {
      l.open = { x: x - l.w / 2, y: 0, lean: (hand[l.key] * Math.PI) / 180 + (l === big[1] ? lean : 0) };
      x -= l.w + gap;
    }
    const left = x + gap;
    x = slot / 2;
    for (const l of [big[2], big[3], big[4]]) {
      l.open = { x: x + l.w / 2, y: 0, lean: (hand[l.key] * Math.PI) / 180 - (l === big[2] ? lean : 0) };
      x += l.w + gap;
    }
    const right = x - gap;
    width = right - left;
    widthShut = width - slot + gap;
    offset = (left + right) / 2;
    // Before the sheep: the two halves stand together, one gap between H and I, nothing leaning.
    const shift = (slot - gap) / 2;
    big.forEach((l, i) => (l.shut = { x: l.open.x - BIG[i].side * shift, y: 0, lean: (hand[l.key] * Math.PI) / 180 }));
    // E E P: over the sheep's head in a low arch, the outer two leaning outwards.
    const up = tune.get('title.smallUp');
    const wide = tune.get('title.smallWide');
    const arc = tune.get('title.smallArc');
    const leans = [12, 2, -13];
    small.forEach((l, i) => {
      l.open = { x: (i - 1) * (wide / 2), y: up + (i === 1 ? arc : 0) - (i === 2 ? 0.02 : 0), lean: (leans[i] * Math.PI) / 180 };
      l.shut = { x: (i - 1) * 0.2, y: 0.9, lean: 0 };
    });
  };

  const handle: TitleLetters = {
    group,
    big,
    small,
    get width() {
      return width;
    },
    get widthShut() {
      return widthShut;
    },
    get offset() {
      return offset;
    },
    settle(at) {
      for (const l of [...big, ...small]) {
        l.root.position.set(l.shut.x + (l.open.x - l.shut.x) * at, l.shut.y + (l.open.y - l.shut.y) * at, 0);
        l.root.rotation.z = l.shut.lean + (l.open.lean - l.shut.lean) * at;
        l.card.scale.set(1, 1, 1);
      }
      for (const l of small) l.card.visible = at > 0;
    },
    commit() {
      for (const [l, mat] of mats) mat.uniforms.uShow.value = l.written;
    },
    setShow(show) {
      for (const mat of mats.values()) mat.uniforms.uAlpha.value = show;
    },
  };

  const applyLook = (): void => {
    ink.set(tune.get('title.ink'));
    accent.set(tune.get('title.accent'));
    layout();
    handle.settle(1);
    handle.setShow(1);
    handle.commit();
  };
  applyLook();
  tune.onChange((path) => {
    if (path.startsWith('title.')) applyLook();
  });
  return handle;
}

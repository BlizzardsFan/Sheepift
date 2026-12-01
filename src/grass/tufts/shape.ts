// The shapes the tufts are made of, built once. Plain three.js geometry, nothing drawn here.
//
// A tuft: a bunch of broad blades with round tips, standing close together, the outer ones
// leaning out. Drawn in a unit space: y = 0 at the root to about 1 at the tallest tip, x and z
// = 1 about as far as a tip leans out. The shader stretches it to a height and a reach.
// An accent: a short stem with a round head on top (a flower, a clover head, an ear of grass;
// the shader shapes and colours the head by kind).
import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry } from 'three';
import { rng } from './field';

/** Rows along a blade (share of its length) and how wide it is at each, as a share of its full width. The tip is one point. */
const ROWS = [0, 0.34, 0.64, 0.87] as const;
const PROFILE = [0.8, 1, 0.92, 0.62] as const;

export interface TuftShape {
  /** Blades in one tuft. */
  blades: number;
  /** Width of a blade as a share of the width the shader gives (1 = all blades that wide, give or take). */
  width: number;
  /** Same seed, same tuft. */
  seed: number;
}

/** Vertices in one tuft of `blades` blades. */
export const tuftVertexCount = (blades: number): number => blades * (2 * ROWS.length + 1);

/**
 * One tuft. Attributes: position = the middle line of a blade (reach and height units); aSide =
 * which way and how far its edge lies from that line, in blade widths (the shader multiplies it
 * by a width in metres, so blades stay broad whatever the size of the tuft); aT = 0 at the
 * root .. 1 at the tip; aBlade = a random number of the blade.
 */
export function tuftGeometry({ blades, width, seed }: TuftShape): BufferGeometry {
  const rnd = rng(seed);
  const pos: number[] = [];
  const side: number[] = [];
  const along: number[] = [];
  const own: number[] = [];
  const index: number[] = [];
  for (let j = 0; j < blades; j++) {
    // Round the tuft at the golden angle, so the blades never line up.
    const a = j * 2.39996 + (rnd() - 0.5) * 0.6;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // The first blades stand in the middle, upright and tall; the later ones further out, a
    // little lower, leaning out more: a bunch, rounded on top.
    const k = j / Math.max(1, blades - 1);
    const base = 0.1 + 0.45 * Math.sqrt(k) * (0.7 + 0.3 * rnd());
    const lean = 0.12 + 0.5 * k * (0.7 + 0.3 * rnd());
    const tall = (1 - 0.3 * k) * (0.88 + 0.12 * rnd());
    const w = width * (0.85 + 0.3 * rnd());
    const twist = (rnd() - 0.5) * 0.8;
    const mine = rnd();
    const start = pos.length / 3;
    const point = (t: number, u: number): void => {
      // Out along the lean, more towards the tip; dropping a little as it leans.
      const out = base + lean * Math.pow(t, 1.6);
      const y = tall * (t - 0.15 * lean * t * t);
      pos.push(dx * out, y, dz * out);
      // Across the blade: turned a little off square to the lean, and cupped (the edges a
      // little further in than the middle), so the blade has a front and a back.
      const sa = a + Math.PI / 2 + twist * t;
      const half = 0.5 * w * u;
      const cup = -0.15 * w * Math.abs(u);
      side.push(Math.cos(sa) * half + dx * cup, 0, Math.sin(sa) * half + dz * cup);
      along.push(t);
      own.push(mine);
    };
    ROWS.forEach((t, i) => {
      point(t, -PROFILE[i]);
      point(t, PROFILE[i]);
    });
    point(1, 0);
    for (let i = 0; i < ROWS.length - 1; i++) {
      const p = start + 2 * i;
      index.push(p, p + 1, p + 3, p, p + 3, p + 2);
    }
    const last = start + 2 * (ROWS.length - 1);
    index.push(last, last + 1, last + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSide', new Float32BufferAttribute(side, 3));
  g.setAttribute('aT', new Float32BufferAttribute(along, 1));
  g.setAttribute('aBlade', new Float32BufferAttribute(own, 1));
  g.setIndex(index);
  return g;
}

/**
 * One accent: a stem from the root to y = 1 and a ball of radius 1 on top. Attributes:
 * position (the stem; the ball's vertices all sit at its top), aT = 0 .. 1 up the stem (1 on the
 * ball), aBlade = 0 for the stem, 1 for the ball, aHead = where on the ball (unit sphere; 0 on
 * the stem).
 */
export function accentGeometry(): BufferGeometry {
  const ball = new IcosahedronGeometry(1, 0);
  const b = ball.getAttribute('position');
  const pos: number[] = [];
  const along: number[] = [];
  const part: number[] = [];
  const head: number[] = [];
  // The stem: a narrow strip that faces the camera's way (+z), tapering to the top.
  const stem = [
    [-0.5, 0],
    [0.5, 0],
    [-0.3, 1],
    [0.3, 1],
  ];
  for (const [x, t] of stem) {
    pos.push(x, t, 0);
    along.push(t);
    part.push(0);
    head.push(0, 0, 0);
  }
  for (let i = 0; i < b.count; i++) {
    pos.push(0, 1, 0);
    along.push(1);
    part.push(1);
    head.push(b.getX(i), b.getY(i), b.getZ(i));
  }
  const index = [0, 1, 3, 0, 3, 2];
  for (let i = 0; i < b.count; i++) index.push(4 + i);
  ball.dispose();
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new Float32BufferAttribute(along, 1));
  g.setAttribute('aBlade', new Float32BufferAttribute(part, 1));
  g.setAttribute('aHead', new Float32BufferAttribute(head, 3));
  g.setIndex(index);
  return g;
}

// One clump of blades: the shape every instance of the blade grass draws (./index.ts), turned
// and moved to its own spot. Pure numbers, no three.js, so the tests can read it.
import { rng } from '../cards/logic';

/** Corners of one blade: its left foot, its right foot, its tip (aBlade.x). */
export const FOOT_LEFT = -1;
export const FOOT_RIGHT = 1;
export const TIP = 0;

export interface Clump {
  /** Blades in it. */
  blades: number;
  /** Per corner: x, 0 (foot) or 1 (tip), z; x and z inside the unit disc (the blade's root). */
  position: Float32Array;
  /** Per corner: which corner (FOOT_LEFT, FOOT_RIGHT, TIP), then three random numbers 0..1 of its blade. */
  blade: Float32Array;
}

/**
 * `blades` blades spread evenly over the unit disc (a sunflower spiral, each root nudged by up
 * to `jitter` of the gap between them), three corners each, no index. Same seed, same clump.
 */
export function makeClump(blades: number, jitter: number, seed: number): Clump {
  const n = Math.max(1, Math.floor(blades));
  const rnd = rng(seed);
  const position = new Float32Array(9 * n);
  const blade = new Float32Array(12 * n);
  const gap = Math.sqrt(1 / n);
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n);
    const a = i * 2.399963 + (rnd() - 0.5) * jitter * 2;
    let x = r * Math.cos(a) + (rnd() - 0.5) * jitter * gap;
    let z = r * Math.sin(a) + (rnd() - 0.5) * jitter * gap;
    const d = Math.hypot(x, z);
    if (d > 1) {
      x /= d;
      z /= d;
    }
    const r1 = rnd();
    const r2 = rnd();
    const r3 = rnd();
    const corners = [FOOT_LEFT, FOOT_RIGHT, TIP];
    corners.forEach((c, k) => {
      position.set([x, c === TIP ? 1 : 0, z], 9 * i + 3 * k);
      blade.set([c, r1, r2, r3], 12 * i + 4 * k);
    });
  }
  return { blades: n, position, blade };
}

/** Blades per square metre where every blade shows: clumps `spacing` metres apart, `blades` in each. */
export function bladesPerSquareMetre(spacing: number, blades: number): number {
  return Math.max(1, Math.floor(blades)) / (spacing * spacing);
}

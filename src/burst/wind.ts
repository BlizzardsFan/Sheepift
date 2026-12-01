// The wind that comes out from under the cloth: the grass bends away in its front (src/grass/blast.ts),
// petals and bits of grass are torn off, white puffs roll along the ground with it.
import { Color } from 'three';
import { blastUniforms } from '../grass/blast';
import type { Ctx } from '../main';
import { buildBits } from '../market/bits';
import type { Bits } from '../market/bits';
import { roundRectSdf } from '../world/layout';
import { readMapShape } from '../world/params';
import type { BurstPuffs } from './puffs';
import { buildStrokes } from './strokes';

const BITS = ['#f2a3bd', '#8fa8e6', '#fbf6ea', '#f7c948', '#b7dd72', '#86ad4c', '#6f9a44', '#b48ad6'].map((c) => new Color(c));

export interface Wind {
  /** Make everything now (so nothing has to wait for it as the wind comes). */
  prepare(): void;
  /** `since`: seconds since it set off (below 0: not yet); `hard` 0 .. 1; `run` false: everything holds still. */
  step(dt: number, at: { x: number; z: number }, since: number, hard: number, now: number): void;
  /** The strokes of air move on. */
  draw(dt: number): void;
  stop(): void;
}

export function buildWind(ctx: Ctx, puffs: BurstPuffs): Wind {
  const { tune } = ctx;
  const get = (k: string): number => tune.get(`burst.${k}` as 'burst.cover');
  let bits: Bits | null = null;
  let owed = 0;
  let dustOwed = 0;
  let strokeOwed = 0;
  const strokes = buildStrokes(ctx, () => get('strokeWide'));
  let before = 0;
  return {
    prepare() {
      strokes.prepare();
      bits ??= buildBits(ctx);
      // (one speck under the paper, so it is drawn once)
      bits.throw({ x: 0, y: 0.01, z: 0, vx: 0, vy: 0, vz: 0, size: 1e-3, life: 0.1, color: BITS[0], sink: 0 });
    },
    step(dt, at, since, hard, now) {
      const front = since * get('windSpeed');
      blastUniforms.uBlast.value.set(at.x, at.z, since < 0 ? -1 : front, since < 0 ? 0 : hard * get('bend'));
      blastUniforms.uBlastTail.value.set(get('bendTail'), get('bendAfter'), now, get('bendLight'));
      if (since < 0 || dt <= 0 || hard <= 0) {
        before = Math.max(0, front);
        return;
      }
      bits ??= buildBits(ctx);
      const shape = readMapShape(tune);
      const rnd = bits.rnd;
      /** A spot on the front, on the map, towards the meadow. */
      const spot = (): { x: number; z: number; dx: number; dz: number } | null => {
        const a = Math.atan2(-at.z, -at.x) + (rnd() - 0.5) * 2.6;
        const r = before + rnd() * Math.max(0.2, front - before);
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const x = at.x + dx * r;
        const z = at.z + dz * r;
        return roundRectSdf(x, z, shape) < -0.3 ? { x, z, dx, dz } : null;
      };
      const speed = get('windSpeed');
      for (owed = Math.min(40, owed + get('petals') * dt); owed >= 1; owed--) {
        const p = spot();
        if (!p) continue;
        const grass = ctx.grass.gradeAt(p.x, p.z) > 0 && ctx.grass.fullnessAt(p.x, p.z) > 0.2;
        if (!grass && rnd() < 0.8) continue;
        // most of them close along the ground with the wind, some thrown up
        const low = rnd() < 0.7;
        const go = speed * (low ? 0.9 + 0.5 * rnd() : 0.4 + 0.4 * rnd());
        bits.throw({ x: p.x, y: 0.25, z: p.z, vx: p.dx * go, vy: low ? 1.2 + 1.8 * rnd() : 3.5 + 5 * rnd(), vz: p.dz * go, size: get('petalSize') * (0.6 + 0.8 * rnd()), life: low ? 0.55 + 0.5 * rnd() : 0.9 + 0.8 * rnd(), color: BITS[Math.floor(rnd() * BITS.length)], sink: low ? 0.5 : 1.2 });
      }
      for (dustOwed = Math.min(20, dustOwed + get('dust') * dt); dustOwed >= 1; dustOwed--) {
        const p = spot();
        if (!p) continue;
        const go = speed * (0.55 + 0.35 * rnd());
        puffs.dust({ x: p.x, y: 0.15 + 0.25 * rnd(), z: p.z, vx: p.dx * go, vy: 0.6 + 1.8 * rnd(), vz: p.dz * go, size: get('dustSize') * (0.5 + 0.8 * rnd()), life: 0.4 + 0.3 * rnd(), drag: 2.2 });
      }
      // Strokes of air along the ground, just behind the front.
      for (strokeOwed = Math.min(8, strokeOwed + get('strokes') * dt); strokeOwed >= 1; strokeOwed--) {
        const p = spot();
        if (p) strokes.add(p.x - p.dx * 1.5, 0.35 + 0.9 * rnd(), p.z - p.dz * 1.5, p.dx, p.dz, speed * (0.7 + 0.35 * rnd()), get('strokeLong') * (0.6 + 0.8 * rnd()), 0.4 + 0.25 * rnd(), rnd() - 0.5);
      }
      before = front;
    },
    draw: strokes.step,
    stop() {
      blastUniforms.uBlast.value.set(0, 0, -1, 0);
      owed = dustOwed = strokeOwed = before = 0;
    },
  };
}

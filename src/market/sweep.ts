// What is seen of better grass sweeping over the meadow (ctx.grass.sweep does the grass itself, the
// flowers grow up in its wave by themselves): petals thrown up along the front, and the sheep it
// passes pop their wool.
import { Color } from 'three';
import type { Ctx } from '../main';
import { pop } from '../sheep/anim';
import type { SheepHandle } from '../sheep/index';
import type { Bits } from './bits';

/** Petals by the grade that comes. */
const PETALS: Readonly<Record<number, readonly string[]>> = {
  2: ['#fbf6ea', '#f7c948', '#8fa8e6', '#b7dd72'],
  3: ['#f2a3bd', '#8fa8e6', '#fbf6ea', '#e2574d', '#b48ad6'],
};

export function installSweep(ctx: Ctx, sheep: SheepHandle, bits: Bits): void {
  const { tune, time } = ctx;
  const colors = Object.fromEntries(Object.entries(PETALS).map(([g, list]) => [g, list.map((c) => new Color(c))]));
  let before: number | null = null;
  let owed = 0;
  time.onTick((dt) => {
    const now = ctx.grass.swept();
    if (!now) {
      before = null;
      owed = 0;
      return;
    }
    const halfW = tune.get('world.width') / 2;
    const halfD = tune.get('world.depth') / 2;
    if (before !== null && dt > 0) {
      for (const s of sheep.sim.sheep) {
        if (s.x > before || s.x <= now.x) continue;
        const a = sheep.animOf(s.id);
        if (a) pop(a, sheep.look, tune.get('market.sweepSheep'));
      }
      owed += tune.get('market.petals') * dt;
      const list = colors[now.grade] ?? colors[3];
      const height = tune.get('market.petalHeight');
      for (; owed >= 1; owed--) {
        const x = now.x + bits.rnd() * Math.max(0.2, before - now.x);
        const z = (bits.rnd() * 2 - 1) * (halfD - 0.6);
        if (Math.abs(x) > halfW - 0.6 || ctx.grass.gradeAt(x, z) <= 0) continue;
        bits.throw({
          x,
          y: 0.15,
          z,
          vx: -1.2 + bits.rnd() * 2.2,
          vy: Math.sqrt(2 * 7 * height) * (0.5 + 0.5 * bits.rnd()),
          vz: (bits.rnd() * 2 - 1) * 0.8,
          size: tune.get('market.petalSize') * (0.65 + 0.6 * bits.rnd()),
          life: tune.get('market.petalLife') * (0.7 + 0.6 * bits.rnd()),
          color: list[Math.floor(bits.rnd() * list.length)],
          sink: 1.1,
        });
      }
    }
    before = now.x;
  });
}

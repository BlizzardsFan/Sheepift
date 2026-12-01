// How much of the meadow is still tall, how much is eaten short and how much down to the soil:
// looked at now and then, at a grid of points.
import type { Ctx } from '../main';
import { roundRectSdf } from '../world/layout';
import { readMapShape } from '../world/params';

export interface Shares {
  /** Shares of the grass, together 1 (no grass at all: 0 each). */
  tall: number;
  short: number;
  soil: number;
}

export interface Left extends Readonly<Shares> {
  /** Clearly short of grass: no more than market.tallLeft of it tall. */
  scarce(): boolean;
  step(dt: number): void;
}

/** Metres from one point to the next, and seconds from one look to the next. */
const GRID = 0.8;
/** The rim of the meadow (metres) does not count: the sheep do not get to eat there. */
const RIM = 1.2;
const EVERY = 0.5;

/** Of the points with grass on them, the shares at least `tall` full, below `bare`, and between. */
export function grassShares(points: readonly { grade: number; full: number }[], tall: number, bare: number): Shares {
  let grass = 0;
  let high = 0;
  let soil = 0;
  for (const p of points) {
    if (p.grade <= 0) continue;
    grass++;
    if (p.full >= tall) high++;
    else if (p.full < bare) soil++;
  }
  const n = Math.max(1, grass);
  return { tall: high / n, short: (grass - high - soil) / n, soil: soil / n };
}

export function createLeft(ctx: Ctx): Left {
  const { tune } = ctx;
  let at: Shares = { tall: 1, short: 0, soil: 0 };
  let wait = 0;
  const look = (): void => {
    const shape = readMapShape(tune);
    const points: { grade: number; full: number }[] = [];
    for (let z = -shape.depth / 2 + GRID / 2; z < shape.depth / 2; z += GRID)
      for (let x = -shape.width / 2 + GRID / 2; x < shape.width / 2; x += GRID)
        if (roundRectSdf(x, z, shape) < -RIM) points.push({ grade: ctx.grass.gradeAt(x, z), full: ctx.grass.fullnessAt(x, z) });
    at = grassShares(points, tune.get('market.tallFull'), tune.get('growth.bareBelow'));
  };
  return {
    get tall() {
      return at.tall;
    },
    get short() {
      return at.short;
    },
    get soil() {
      return at.soil;
    },
    scarce: () => at.tall <= tune.get('market.tallLeft'),
    step(dt) {
      wait -= dt;
      if (wait > 0) return;
      wait = EVERY;
      look();
    },
  };
}

// The balls of wool that fill the whole picture: where in the picture each one ends up, which sheep
// it comes off, when, and what it is worth on its way to the counter. Plain numbers
// (tests/burst-cover.test.ts).
import { mulberry32 } from '../world/layout';

export interface CoverBall {
  /** Where its middle is in the picture once it is full, -1 .. 1 both ways (beyond at the rim), and 0 (near) .. 1 (far) among the others. */
  u: number;
  v: number;
  deep: number;
  /** Its size against the others'. */
  big: number;
  /** Which sheep it comes off (an index), and which way out of it (radians). */
  from: number;
  way: number;
  /** Seconds after the burst it comes out, and how long it flies. */
  delay: number;
  time: number;
  /** When it leaves for the counter, 0 (first) .. 1 (last) of the draining. */
  leave: number;
  /** Wool it is worth. */
  worth: number;
  /** One of the few huge ones that drift past right in front: it fills no place. */
  giant: boolean;
  /** 0 .. 1, its own. */
  own: number;
}

/** A ball is bumpy: a disc of this share of its radius is wool all over. */
export const SOLID = 0.8;

/** Columns and rows of about `count` places in a picture `aspect` times as wide as it is high. */
export function coverGrid(count: number, aspect: number): { cols: number; rows: number } {
  const rows = Math.max(2, Math.round(Math.sqrt(count / Math.max(aspect, 0.05))));
  return { cols: Math.max(2, Math.ceil(count / rows)), rows };
}

/** The radius (in half heights of the picture) that leaves no gap between the places: the places are a brick pattern. */
export function coverRadius(cols: number, rows: number, aspect: number): number {
  const w = (2 * aspect) / (cols - 0.5);
  const h = 2 / (rows - 1);
  // The farthest point from all the places of a brick pattern: on the line through one row's
  // middle between two, or on the triangle's own middle.
  const mid = (w * w) / 4 + h * h > 0 ? (h * h + (w * w) / 4) / (2 * h) : 0;
  return Math.max(mid, w / 2) / SOLID;
}

export interface CoverSpec {
  count: number;
  giants: number;
  aspect: number;
  /** How many sheep they come off. */
  sheep: number;
  /** All the wool there is. */
  worth: number;
  /** The balls come out over this long, each flies this long (give or take a bit). */
  spread: number;
  time: number;
  /** Where the counter is in the picture (-1 .. 1): the nearest ones leave first. */
  goalU: number;
  goalV: number;
  seed: number;
}

export function coverPlan(spec: CoverSpec): CoverBall[] {
  const rand = mulberry32(spec.seed >>> 0);
  const { cols, rows } = coverGrid(Math.max(4, Math.round(spec.count)), spec.aspect);
  const balls: CoverBall[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      balls.push({
        u: -1 + ((c + (r % 2 === 0 ? 0 : 0.5)) * 2) / (cols - 0.5),
        v: -1 + (r * 2) / (rows - 1),
        deep: rand(),
        big: 1 + 0.16 * rand(),
        from: 0,
        way: rand() * Math.PI * 2,
        delay: 0,
        time: 0,
        leave: 0,
        worth: 0,
        giant: false,
        own: rand(),
      });
  // Every sheep gives as many, one after the other round all of them, in no order a place has.
  const order = balls.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const sheep = Math.max(1, spec.sheep);
  order.forEach((b, i) => {
    balls[b].from = i % sheep;
    // All round each sheep, the first ones evenly; most of them at once, with the pop.
    balls[b].way = Math.floor(i / sheep) * 2.399963 + balls[b].from * 1.3;
    balls[b].delay = i < sheep || balls[b].own < 0.6 ? 0 : spec.spread * (balls[b].own - 0.6);
    balls[b].time = spec.time + spec.spread * rand();
  });
  // They leave from the counter outwards.
  const far = (b: CoverBall): number => Math.hypot((b.u - spec.goalU) * spec.aspect, b.v - spec.goalV) * (0.85 + 0.3 * b.own);
  const leaving = balls.slice().sort((a, b) => far(a) - far(b));
  leaving.forEach((b, i) => {
    b.leave = leaving.length > 1 ? i / (leaving.length - 1) : 0;
  });
  // The wool, as evenly as it goes: with less of it than balls, some are worth nothing.
  const n = leaving.length;
  const worth = Math.max(0, Math.round(spec.worth));
  leaving.forEach((b, i) => {
    b.worth = Math.floor(((i + 1) * worth) / n) - Math.floor((i * worth) / n);
  });
  for (let g = 0; g < Math.round(spec.giants); g++) {
    const side = g % 2 === 0 ? -1 : 1;
    balls.push({
      u: side * (0.25 + 0.6 * rand()),
      v: -0.5 + rand(),
      deep: 0,
      big: 1,
      from: Math.floor(rand() * sheep),
      way: rand() * Math.PI * 2,
      delay: spec.spread * 0.4 + spec.spread * 0.7 * (g / Math.max(1, spec.giants)),
      time: spec.time * 1.3,
      leave: 0,
      worth: 0,
      giant: true,
      own: rand(),
    });
  }
  return balls;
}

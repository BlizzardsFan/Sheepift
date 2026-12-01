// How a lamb or a teen of the second level looks and moves (./lambs.ts says which it is): as the
// first level's (tune level1: its size share, head, legs, hops, pace; ../level1/stages.ts), but it
// carries no wool at all, keeps to the same home as a grown sheep (it has no parent here), and
// is its own size share of the grown sheep it becomes; every sip of milk short of its last brings
// it a step nearer the next stage's size, with a small bounce (swelled: pressed, then past its new
// size and back; the big one is kept for when it grows a stage). Grown, it is a plain sheep again, kept off
// the others by what it fills as it is drawn, as every sheep there is (grownTraits).
import type { Tune } from '../config/tune';
import type { Stage } from '../level1/api';
import { STAGES } from '../level1/api';
import { outlineOf, styleOf, traitsOf } from '../level1/stages';
import { growUp } from '../sheep/anim';
import type { SheepHandle } from '../sheep/index';
import type { Moments } from '../sheep/moments';
import type { SheepTraits } from '../sheep/sim';

export interface LambLook {
  /** For LambDeps.staged. */
  staged(id: number, stage: Stage, how: 'born' | 'grew' | 'start'): void;
  /** For LambDeps.ripe. */
  ripe(id: number, u: number): void;
  /** For LambDeps.swelled. */
  swelled(id: number, stage: Exclude<Stage, 'adult'>, next: Stage, share: number): void;
  /** Every step: each grown sheep not yet set apart (the flock the level starts with, any put in since) is (grownTraits). */
  keep(isAdult: (id: number) => boolean): void;
  /** A new flock: nothing is known of any sheep. */
  reset(): void;
}

/** A lamb or teen of this level: the first level's, with no wool and a grown sheep's home. */
export function lambTraits(tune: Tune, stage: Exclude<Stage, 'adult'>): SheepTraits {
  return { ...traitsOf(tune, stage), cap: 0, homeRadius: tune.get('sheep.homeRadius') };
}

/**
 * A grown sheep of this level: a plain sheep in all it does, but kept off the others by what it
 * fills as it is drawn, as every sheep of the first level is (sheep.outlines). Without this a flock
 * with lambs in it pushed only the lambs apart: the grown sheep walked into each other.
 */
export function grownTraits(tune: Tune, mass: number): SheepTraits {
  return {
    cap: tune.get('fleece.perMass') * Math.max(mass, 0),
    eat: 1,
    hungry: false,
    walk: 1,
    trip: 1,
    turn: 1,
    idles: 1,
    grazes: 1,
    walks: 1,
    homeRadius: tune.get('sheep.homeRadius'),
    outline: tune.get('sheep.outlines') ? outlineOf(tune, 'adult') : undefined,
  };
}

/** Its size at a stage (`share` of its way on to the size of `next`), against the size `own` it has grown. */
export function lambSize(tune: Tune, stage: Stage, own: number, next: Stage = stage, share = 0): number {
  const at = (s: Stage): number => tune.get(`level1.${s}Size` as 'level1.lambSize');
  return own * ((at(stage) + (at(next) - at(stage)) * Math.min(1, Math.max(0, share))) / Math.max(at('adult'), 1e-3));
}

export function createLambLook(
  tune: Tune,
  sheep: Pick<SheepHandle, 'sim' | 'animOf' | 'look' | 'setStyle' | 'topOf'>,
  moments?: Pick<Moments, 'grow'>,
): LambLook {
  /** The size each sheep had before it was made small: it is that size grown. */
  const own = new Map<number, number>();
  /** The sheep whose traits are set (at a stage, or grown). */
  const known = new Set<number>();
  return {
    staged(id, stage, how) {
      const sim = sheep.sim;
      const s = sim.get(id);
      if (!s) return;
      if (!own.has(id)) own.set(id, s.baseScale);
      const size = lambSize(tune, stage, own.get(id)!);
      known.add(id);
      if (stage === 'adult') {
        sim.setTraits(id, grownTraits(tune, s.mass));
        sheep.setStyle(id, null);
        own.delete(id);
      } else {
        sim.setTraits(id, lambTraits(tune, stage));
        sheep.setStyle(id, styleOf(tune, stage));
      }
      sim.setSize(id, size);
      const a = sheep.animOf(id);
      if (!a) return;
      if (how !== 'grew') {
        a.grow.x = s.scale;
        return;
      }
      // Pressed down, then past its new size and back with a wobble (as in the first level).
      // (over level2Feel.growIn s, not in a few frames, and a smaller wobble after it (its first
      // swing came in one frame, an eighth of its size): one way on, never a jump)
      growUp(a, sheep.look, s.scale, tune.get('level1.growOver'), tune.get('level1.growStretch'), tune.get('level2Feel.growWobble'), tune.get('level1.growStop'), tune.get('level2Feel.growIn'));
      moments?.grow(s.x, a.lift + 0.5 * sheep.topOf(id), s.z, s.scale, id * 7919 + STAGES.indexOf(stage) * 131, null);
    },
    ripe(id, u) {
      const a = sheep.animOf(id);
      if (a) a.ripe = u;
    },
    swelled(id, stage, next, share) {
      const sim = sheep.sim;
      const s = sim.get(id);
      if (!s) return;
      if (!own.has(id)) own.set(id, s.baseScale);
      sim.setSize(id, lambSize(tune, stage, own.get(id)!, next, share));
      const a = sheep.animOf(id);
      // Past its new size and back, stretched, with a small wobble: the pop, but less of it.
      // (swelling over level2Feel.sipIn s, not in a few frames: one way on, then back, never a jump)
      if (a) growUp(a, sheep.look, s.scale, tune.get('level2.sipOver'), tune.get('level2.sipStretch'), tune.get('level2.sipWobble'), tune.get('level2.sipStop'), tune.get('level2Feel.sipIn'));
    },
    keep(isAdult) {
      const sim = sheep.sim;
      for (const s of sim.sheep) {
        if (known.has(s.id) || !isAdult(s.id)) continue;
        known.add(s.id);
        sim.setTraits(s.id, grownTraits(tune, s.mass));
      }
    },
    reset() {
      own.clear();
      known.clear();
    },
  };
}

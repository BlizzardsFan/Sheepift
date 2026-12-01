import type { Tune } from '../config/tune';
import type { PuffSpec } from '../props/puff';
import type { WoolParams } from './sim';

/** The numbers the puff sim runs on, from tune. */
export function readWoolParams(tune: Tune): WoolParams {
  return {
    radius: tune.get('wool.radius'),
    sizeVary: tune.get('wool.sizeVary'),
    popSpeed: tune.get('wool.popSpeed'),
    popUp: tune.get('wool.popUp'),
    popSpread: tune.get('wool.popSpread'),
    popGrow: tune.get('wool.popGrow'),
    popFrom: tune.get('wool.popFrom'),
    shakeFling: tune.get('wool.shakeFling'),
    shakeInherit: tune.get('wool.shakeInherit'),
    shakeMax: tune.get('wool.shakeMax'),
    shakeSpread: tune.get('wool.shakeSpread'),
    shakeScatter: tune.get('wool.shakeScatter'),
    shakeUp: tune.get('wool.shakeUp'),
    shakeEdge: tune.get('wool.shakeEdge'),
    shakeFrom: tune.get('wool.shakeFrom'),
    shakeStretch: tune.get('wool.shakeStretch'),
    shakeStretchMax: tune.get('wool.shakeStretchMax'),
    shakeRest: tune.get('wool.shakeRest'),
    shakeGap: tune.get('wool.shakeGap'),
    gravity: tune.get('wool.gravity'),
    bounce: tune.get('wool.bounce'),
    grip: tune.get('wool.grip'),
    squash: tune.get('wool.squash'),
    squashMax: tune.get('wool.squashMax'),
    squashFreq: tune.get('wool.squashFreq'),
    squashDecay: tune.get('wool.squashDecay'),
    rest: tune.get('wool.rest'),
    gapFirst: tune.get('wool.gapFirst'),
    gapRatio: tune.get('wool.gapRatio'),
    gapMin: tune.get('wool.gapMin'),
    collectMax: tune.get('wool.collectMax'),
    streakReset: tune.get('wool.streakReset'),
    crouch: tune.get('wool.crouch'),
    crouchDepth: tune.get('wool.crouchDepth'),
    flyTime: tune.get('wool.flyTime'),
    flyArc: tune.get('wool.flyArc'),
    flyEase: tune.get('wool.flyEase'),
    flySpin: tune.get('wool.flySpin'),
    max: tune.get('wool.max'),
    lumpSize: tune.get('fleece.lumpSize'),
    lumpArrive: tune.get('fleece.lumpArrive'),
  };
}

/** Changing one of these means new puff geometry. */
export const PUFF_SHAPE_KEYS: ReadonlySet<string> = new Set(
  ['clumps', 'core', 'lobeMin', 'lobeMax', 'bump', 'detail'].map((key) => `wool.${key}`),
);

/**
 * One loose puff of wool as a lump of radius 1: the sheep's wool in small, a middle clump with
 * a few bumps on it. `variant` picks one of the shapes; `fine` adds a level of detail (for the
 * big one on the counter).
 */
export function woolPuffSpec(tune: Tune, variant: number, fine = false): PuffSpec {
  return {
    seed: 7001 + variant * 13,
    count: tune.get('wool.clumps'),
    size: [1, 1, 1],
    core: tune.get('wool.core'),
    bigCount: 0,
    bigSize: 0,
    lobeMin: tune.get('wool.lobeMin'),
    lobeMax: tune.get('wool.lobeMax'),
    sink: tune.get('sheepLook.sink'),
    chain: 0,
    lobeScale: [1, 1, 1],
    bump: tune.get('wool.bump'),
    detail: Math.min(3, tune.get('wool.detail') + (fine ? 1 : 0)),
    fillet: tune.get('sheepLook.fillet'),
    creaseWidth: tune.get('sheepLook.creaseWidth'),
  };
}

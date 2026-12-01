// What the three stages of a sheep's life are like, from tune level1: what they eat and carry, how
// they walk, how they are built and what they do by themselves. Plain numbers; no three.js.
import type { Tune } from '../config/tune';
import { headOutAt, headShare, readSheepLook, styleLook } from '../sheep/anim';
import type { SheepStyle } from '../sheep/anim';
import { coatThick, readCoatLaw } from '../sheep/fleece2';
import type { Outline } from '../sheep/outline';
import type { SheepTraits } from '../sheep/sim';
import type { Stage } from './api';

const PREFIX: Record<Stage, string> = { lamb: 'lamb', teen: 'teen', adult: 'adult' };

/** A number of one stage: level1.<stage><Key>. */
function num(tune: Tune, stage: Stage, key: string): number {
  return tune.get(`level1.${PREFIX[stage]}${key}` as 'level1.lambSize');
}

/** A sheep of this stage, against a grown one of size 1; every sheep a little its own (sizeVary, from its seed). */
export function sizeOf(tune: Tune, stage: Stage, seed: number): number {
  const own = (((seed >>> 5) % 1000) / 1000) * 2 - 1;
  return num(tune, stage, 'Size') * (1 + tune.get('level1.sizeVary') * own);
}

/** Whole layers of wool a stage carries at most. */
export function layersOfStage(tune: Tune, stage: Stage): number {
  return Math.min(tune.get('fleece.perMass'), Math.round(num(tune, stage, 'Layers')));
}

/** Food (as sheep.grazeEat counts it) a stage eats until it grows up by itself; 0: it does not. */
export function foodOf(tune: Tune, stage: Stage): number {
  return stage === 'adult' ? 0 : num(tune, stage, 'Food');
}

/** The outlines worked out so far, for each tune and stage; gone as soon as a value of that tune changes. */
const outlines = new WeakMap<Tune, Map<Stage, Outline | undefined>>();

/**
 * What a sheep of this stage fills seen from above (the second sheep's numbers; none of the first).
 * Kept till a tune value changes (the second level asks for it many times a step, and working it
 * out reads the sheep's whole look): the same one each time, not to be changed.
 */
export function outlineOf(tune: Tune, stage: Stage): Outline | undefined {
  let known = outlines.get(tune);
  if (!known) {
    const fresh = new Map<Stage, Outline | undefined>();
    tune.onChange(() => fresh.clear());
    outlines.set(tune, fresh);
    known = fresh;
  }
  if (!known.has(stage)) known.set(stage, workOutline(tune, stage));
  return known.get(stage);
}

function workOutline(tune: Tune, stage: Stage): Outline | undefined {
  const look = styleLook(readSheepLook(tune), styleOf(tune, stage));
  const v2 = look.v2;
  if (!v2) return undefined;
  const law = readCoatLaw(tune);
  const layers = Array.from({ length: law.layers + 1 }, (_, k) => k);
  const size = num(tune, stage, 'Size');
  const head = headShare(size, v2.headKeep) * look.head;
  const half = 0.5 * look.headLength * head * Math.cos(look.headPitch + look.headTilt);
  const round = 0.4 * look.headWidth * head;
  const neck = look.neckForward * 0.5 * look.length * look.long;
  return {
    wide: 0.5 * v2.bodyWidth,
    front: (0.5 * v2.bodyLength + v2.bodyForward) * look.long,
    back: (0.5 * v2.bodyLength - v2.bodyForward) * look.long,
    // (wool gives: by sheep.outlineCoat, the coat's last part may be in another's)
    coat: layers.map((k) => tune.get('sheep.outlineCoat') * coatThick(law, k)),
    coatFront: tune.get('sheepLook2.coatFront'),
    coatBack: tune.get('sheepLook2.coatBack'),
    // (the disc ends where the muzzle does)
    head: layers.map((k) => neck + (look.neckLength * head + headOutAt(v2, k)) * Math.cos(look.headPitch) + half - round),
    headRound: round,
  };
}

/**
 * How fast a stage walks, times sheep.walkSpeed: a grown sheep at level1.adultWalk, a lamb and a
 * half-grown one at their share of that (level1.lambPace, teenPace). The same share on its way
 * somewhere: each is that many times as fast as it strolls as a grown sheep is (adultTrip).
 */
export function walkOf(tune: Tune, stage: Stage): number {
  const grown = tune.get('level1.adultWalk');
  return stage === 'adult' ? grown : grown * num(tune, stage, 'Pace');
}

export function traitsOf(tune: Tune, stage: Stage): SheepTraits {
  return {
    cap: layersOfStage(tune, stage),
    eat: num(tune, stage, 'Eat'),
    hungry: stage !== 'adult',
    walk: walkOf(tune, stage),
    trip: tune.get('level1.adultTrip'),
    turn: num(tune, stage, 'Turn'),
    idles: num(tune, stage, 'Idles'),
    grazes: num(tune, stage, 'Grazes'),
    walks: num(tune, stage, 'Walks'),
    homeRadius: stage === 'lamb' ? tune.get('level1.lambNear') : tune.get('sheep.homeRadius'),
    outline: tune.get('sheep.outlines') ? outlineOf(tune, stage) : undefined,
  };
}

export function styleOf(tune: Tune, stage: Stage): SheepStyle {
  const every = (key: string): number => num(tune, stage, key);
  return {
    head: num(tune, stage, 'Head'),
    eyes: num(tune, stage, 'Eyes'),
    legs: num(tune, stage, 'Legs'),
    legWidth: num(tune, stage, 'LegWidth'),
    long: num(tune, stage, 'Long'),
    hops: stage === 'lamb',
    hopUp: tune.get('level1.lambHop'),
    ...(stage === 'lamb' ? { hopLong: tune.get('level1.lambHopLong'), hopAirLong: tune.get('level1.lambHopAir'), hopFull: walkOf(tune, stage) } : {}),
    spring: tune.get(`sheep.${stage}Spring`),
    restless: tune.get('sheep.restless'),
    rates: {
      awayEvery: every('Away'),
      stretchEvery: every('Stretch'),
      rearEvery: every('Rear'),
      dashEvery: every('Dash'),
      boundEvery: every('Bound'),
      shakeEvery: every('Shake'),
      napEvery: every('Nap'),
    },
  };
}

// What a sheep of the third level looks like, as plain numbers: by what the line has
// made of it so far (../api.ts: its form, the dose, the layers of wool, the bits left on it) and
// how far the machine it is in has got with it. And where the lambs lie in the trough.
//
// The sheep are the first level's own, as big as they are there. Four looks, to be told apart from
// far off: a lamb (small, a short coat), a big sheep (grown, a short coat; no plaster: one drawn
// on its rump looked bigger than the sheep and stuck on over it, not to it), a
// ball of wool (the first level's full fleece; more with the spray's upgrade), a bare sheep (no coat: as a sheep the first
// level has shorn, its colour and all, and as big as the needle grew it: only its wool is gone; clean:
// no tufts are drawn on it even when the rules say the rollers did not get it all).
// While a machine works it changes as that machine's move has it (../acts/timeline.ts, the same
// beats the machine moves by): the needle's jab pushes the lamb forward and it grows into a big
// sheep over a few frames; after the spray's water its wool is squeezed out and bursts out; the rollers take the wool off in a few
// goes and the bare sheep shakes itself; the canning machine takes it in. A change the picture
// did not see (the line run on at once) swells once past its new size and back: no wobble, and its
// coat only ever gets thicker or thinner the one way.
//
// How it looks in each machine is in that machine's own file (./needle.ts, ./spray.ts,
// ./rollers.ts, ./canner.ts); here it is handed to the one it is in.
import type { Tune } from '../../config/tune';
import { coatThick, readCoatLaw } from '../../sheep/fleece2';
import type { CoatLaw } from '../../sheep/fleece2';
import { actsOf } from '../acts/timeline';
import type { Acts } from '../acts/timeline';
import type { Level3Sheep } from '../api';
import { cannerLook } from './canner';
import { needleLook } from './needle';
import { rollerLook } from './rollers';
import { bigLook, sprayLook } from './spray';

export { popUp } from './needle';
export { sprayed } from './spray';

/** The numbers (tune level3sheep.*). */
export interface SheepNumbers {
  /** Layers of wool on a lamb and a big sheep; on a ball of wool (with one layer from the spray), and metres more of coat for each layer more. */
  lambLayers: number;
  bigLayers: number;
  fullLayers: number;
  layerSwell: number;
  /** For each layer more than one from the spray (its upgrade), a ball of wool's coat reaches out this share further besides (its outside this much bigger; the sheep in it keeps its size). */
  fluffyUp: number;
  /** How the first level's coat is as thick as it is (src/sheep/fleece2.ts), and how far a body's outside is from its middle, about (metres, half its width and height, as one). */
  coatLaw: CoatLaw;
  core: number;
  /** A size bigger from the dose: this share bigger. */
  doseUp: number;
  /** A bare sheep (as big as it was grown): stretched up (and so thinner) by this share. Not dyed: as the first level's shorn sheep. */
  bareStretch: number;
  /** The moves of the machines (tune level3act*), and tune itself (for the lifts, level3curve). */
  acts: Acts;
  tune: Tune;
  /** The needle's jab pushes the lamb forward so far (metres) and presses it by this share. */
  shoveBy: number;
  shoveSquash: number;
  /** The bare sheep shakes itself so far (radians), so many times a second. */
  shakeBy: number;
  shakeRate: number;
  /** The lamb that knows the needle is coming is pressed so far, and its hop so high (metres). */
  cringeSquash: number;
  /** The needle's three pushes: bigger by goSwell each, knocked by goKnock (times the cake's bites); the ripe shiver ripeShake radians more; the needle's seconds at the first speed. */
  goSwell: number;
  goKnock: number;
  preShrink: number;
  preShrinkFrames: number;
  ripeShake: number;
  needleSecs: number;
  hopHigh: number;
  /** Metres of coat a layer is, about (for a coat thinner than its whole layers). */
  layerStep: number;
  /** A bare sheep stretches as a bare sheep is over bareIn frames (its size stays); the rollers' seconds at the first speed. */
  bareIn: number;
  rollerSecs: number;
  /** Out of the needle: from a lamb's size (lambRatio of a grown sheep's) to its own in needlePopTime s, once past it by needleOver. */
  lambRatio: number;
  needlePopTime: number;
  needleOver: number;
  /** The rollers take the wool off in so many goes, each go in this share of its part of the work. */
  rollGoes: number;
  rollQuick: number;
  /** ... and the coat sinks into the body by this much (metres) on the way. */
  rollSink: number;
  /** In a tray: feet so far under its top. On a claw: its back so far over the fingertips; let go, it hops into its tray in dropTime s, so high. */
  trayDip: number;
  grip: number;
  dropTime: number;
  dropHigh: number;
  /** In the trough: on its floor so high, pressed by pileSquash; so many side by side, gap metres apart, each layer up rise higher; out of the pipe in spitTime s, carried to its place at slide m/s. */
  floorUp: number;
  pileSquash: number;
  pileAcross: number;
  pileGap: number;
  pileRise: number;
  spitTime: number;
  slide: number;
}

export function sheepNumbers(tune: Tune): SheepNumbers {
  const n = (k: Exclude<keyof SheepNumbers, 'lambRatio' | 'acts' | 'tune' | 'coatLaw' | 'core' | 'shoveBy' | 'shoveSquash' | 'shakeBy' | 'shakeRate' | 'cringeSquash' | 'goSwell' | 'goKnock' | 'preShrink' | 'preShrinkFrames' | 'ripeShake' | 'needleSecs' | 'hopHigh' | 'layerStep' | 'bareIn' | 'rollerSecs'>): number => tune.get(`level3sheep.${k}`);
  return {
    lambLayers: n('lambLayers'),
    bigLayers: n('bigLayers'),
    fullLayers: n('fullLayers'),
    layerSwell: n('layerSwell'),
    fluffyUp: n('fluffyUp'),
    coatLaw: readCoatLaw(tune),
    core: (tune.get('sheepLook2.bodyWidth') + tune.get('sheepLook2.bodyHeight')) / 4,
    doseUp: n('doseUp'),
    bareStretch: n('bareStretch'),
    acts: actsOf(tune),
    tune,
    shoveBy: tune.get('level3actNeedle.shoveBy'),
    shoveSquash: tune.get('level3actNeedle.shoveSquash'),
    shakeBy: tune.get('level3actRoller.shakeBy'),
    shakeRate: tune.get('level3actRoller.shakeRate'),
    cringeSquash: tune.get('level3actNeedle.cringeSquash'),
    goSwell: tune.get('level3actNeedle.goSwell'),
    goKnock: tune.get('level3actNeedle.goKnock'),
    preShrink: tune.get('level3actNeedle.preShrink'),
    preShrinkFrames: tune.get('level3actNeedle.preShrinkFrames'),
    ripeShake: tune.get('level3actNeedle.ripeShake'),
    needleSecs: tune.get('level3.needleTime'),
    hopHigh: tune.get('level3actRoller.hopHigh'),
    layerStep: tune.get('level3actRoller.layerStep'),
    bareIn: tune.get('level3actRoller.bareIn'),
    rollerSecs: tune.get('level3.rollersTime'),
    lambRatio: tune.get('level1.lambSize') / Math.max(1e-3, tune.get('level1.adultSize')),
    needlePopTime: n('needlePopTime'),
    needleOver: n('needleOver'),
    rollGoes: n('rollGoes'),
    rollQuick: n('rollQuick'),
    rollSink: n('rollSink'),
    trayDip: n('trayDip'),
    grip: n('grip'),
    dropTime: n('dropTime'),
    dropHigh: n('dropHigh'),
    floorUp: n('floorUp'),
    pileSquash: n('pileSquash'),
    pileAcross: n('pileAcross'),
    pileGap: n('pileGap'),
    pileRise: n('pileRise'),
    spitTime: n('spitTime'),
    slide: n('slide'),
  };
}

/** How one is drawn now. */
export interface SheepLook {
  /** Grown or not (the first level's lamb or adult). */
  grown: boolean;
  /** Its size against its own as a grown sheep (or a lamb), about its feet. */
  size: number;
  /** Layers of wool drawn (between two whole numbers one is going), and metres more of coat. */
  layers: number;
  swell: number;
  /** Pressed (below 0) or stretched (above 0), its volume kept. */
  squash: number;
  /** Its body's colour multiplied by this one, or null. */
  tint: string | null;
  /** The needle's plaster on its rump; bits of wool the rollers left on its back (neither is drawn now: both false). */
  plaster: boolean;
  scraps: boolean;
  /** Pushed forward (the way the belt goes) so far, metres; rolled about its length (a shake), radians; the plaster going on, 0 .. 1. */
  nudge: number;
  roll: number;
  stuck: number;
  /** Lifted so far over its tray, metres; its eyes shut; about to grow (the first level's SheepAnim.ripe, 0 .. 1). */
  lift: number;
  shut: boolean;
  ripe: number;
  /** Its body pitched, radians (above 0: nose down), turning about its middle with its feet where they are; none: 0. */
  pitch?: number;
  /** Its head down (above 0) or up, radians; none: 0. */
  headDown?: number;
  /** Its head turned, radians (above 0: towards +x of the sheep); none: 0. */
  headTurn?: number;
  /** Both ears up (above 0) or down, radians; none: 0. */
  ears?: number;
  /** Its legs pulled up, 0 standing .. 1 all the way; none: 0. */
  tuck?: number;
  /** Its eyes this much bigger (a share: 0.25 a quarter bigger); none: 0. */
  wide?: number;
  /** How far out its head is held off its coat, metres (src/sheep/anim.ts SheepAnim.headOut); none: as the coat it wears has it. */
  headOut?: number;
}

/**
 * Metres more of a full coat (one `swell` metres thicker than the plain one already) that make its
 * outside `by` of its size further out: the body under it as it is (a sheep's size is the needle's
 * from then on; only its coat gets bigger or smaller).
 */
export function swellBy(n: Pick<SheepNumbers, 'coatLaw' | 'core' | 'fullLayers'>, swell: number, by: number): number {
  return by * (n.core + coatThick(n.coatLaw, n.fullLayers, swell));
}

/**
 * How much further out a ball of wool's coat reaches with this many layers from the spray: fluffyUp
 * for each layer more than one (the spray's upgrade). One layer, nothing bought: 0, the first
 * level's full fleece.
 */
export function fluffyShare(n: Pick<SheepNumbers, 'fluffyUp'>, layers: number): number {
  return n.fluffyUp * Math.max(0, layers - 1);
}

/** The coat of a ball of wool with this many layers from the spray (further out besides for each layer more than one: fluffyShare). */
export function fullCoat(n: SheepNumbers, layers: number): { layers: number; swell: number } {
  const plain = n.layerSwell * Math.max(0, layers - 1);
  return { layers: n.fullLayers, swell: plain + swellBy(n, plain, fluffyShare(n, layers)) };
}

/**
 * How a sheep on the line is drawn now; `since`: seconds since it changed form (Infinity: long ago,
 * or the change was seen as the machine made it); `clock`: seconds, for a shake.
 */
export function lookOf(s: Readonly<Level3Sheep>, since: number, n: SheepNumbers, clock = 0): SheepLook {
  const working = s.in !== null && s.done < 1 ? s.done : null;
  const dose = 1 + n.doseUp * s.size;
  switch (s.form) {
    case 'lamb':
      if (s.in !== 'needle' || working === null) return { grown: false, size: 1, layers: n.lambLayers, swell: 0, squash: 0, tint: null, plaster: false, scraps: false, nudge: 0, roll: 0, stuck: 0, lift: 0, shut: false, ripe: 0 };
      return needleLook(s, working, n, clock);
    case 'big':
      // in the spray: sprayed, squeezed and its wool out, as the spray has it
      if (s.in === 'spray' && working !== null) return sprayLook(s, working, n, dose, clock);
      return bigLook(s, since, n, dose);
    case 'fluffy':
      return fluffyLook(s, n, dose, clock);
    case 'bare':
      return cannerLook(s, working, n, dose, clock);
  }
}

/**
 * A ball of wool, as the spray's burst left it (it grew there, once: no second puff as the rules make
 * it one); in the rollers, going (and bare at the end, shaking itself).
 */
function fluffyLook(s: Readonly<Level3Sheep>, n: SheepNumbers, dose: number, clock: number): SheepLook {
  return rollerLook(s, n, dose, clock, fullCoat(n, s.layers));
}

/** A place for a lamb in the trough: on the map, and its feet this high over the trough's floor. */
export interface PileSpot {
  x: number;
  z: number;
  up: number;
}

/**
 * The places for `count` lambs in the trough (its middle line at `x`, from z `from` to `to`), best
 * first: they heap up round the spots where the claws take them (`picks`, the z of each), the
 * lowest layer first, so many across, `gap` metres apart; each layer up `rise` higher, between the
 * ones under it.
 */
export function pileSpots(x: number, from: number, to: number, picks: readonly number[], count: number, o: { across: number; gap: number; rise: number }): PileSpot[] {
  const out: (PileSpot & { key: number })[] = [];
  const across = Math.max(1, Math.round(o.across));
  const gap = Math.max(0.3, o.gap);
  const near = (z: number): number => (picks.length ? Math.min(...picks.map((p) => Math.abs(p - z))) : Math.abs(z - from));
  for (let layer = 0; out.length < count && layer < 12; layer++) {
    const shift = (layer % 2) * gap * 0.5;
    const across1 = Math.max(1, across - (layer % 2));
    const rows: number[] = [];
    for (let z = from + gap * 0.5 + shift; z <= to - gap * 0.5 + 1e-9; z += gap) rows.push(z);
    // (a layer only over the rows under it: it narrows as it goes up)
    const keep = rows.filter((z) => near(z) <= gap * (1.6 + 1.4 * Math.max(0, 4 - layer)));
    const list = (layer === 0 || keep.length === 0 ? rows : keep).flatMap((z) =>
      Array.from({ length: across1 }, (_, c) => ({ x: x + (c - (across1 - 1) / 2) * gap * 0.85, z, up: layer * o.rise, key: layer * 1000 + near(z) + c * 1e-3 })),
    );
    out.push(...list);
  }
  out.sort((a, b) => a.key - b.key);
  return out.slice(0, count).map(({ x: sx, z, up }) => ({ x: sx, z, up }));
}

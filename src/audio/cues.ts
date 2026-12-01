// Which sounds a game event makes. A plain table and a little state (how far a run has climbed,
// which bite of which cake); no Web Audio and no DOM in here (tests/audio.test.ts,
// tests/audio-level1.test.ts). src/audio/index.ts plays the result.
import type { GameEvents } from '../game/bus';
import { LEVEL1_SOUNDS } from './files';
import { createMoreCues } from './more';
import type { MoreEvents } from './more';
import type { Level1Sound } from './files';

export type SoundId = 'snip' | 'lift' | 'paste' | 'cancel' | 'baa' | 'land' | 'merge' | 'shear' | 'tick' | Level1Sound;

export const SOUND_IDS: readonly SoundId[] = ['snip', 'lift', 'paste', 'cancel', 'baa', 'land', 'merge', 'shear', 'tick', ...LEVEL1_SOUNDS];

/**
 * The events there are sounds for: the game's, and those of parts that may not be in this build
 * (nobody sends them then).
 */
export type HeardEvents = GameEvents & MoreEvents & {
  /** The first level's shop: a card showed, it lit up, it was bought, it cannot be paid yet. */
  'market:show': { id: string };
  'market:ready': { id: string };
  'market:buy': { id: string; thing: string; level: number; price: number };
  'market:deny': { id: string };
  /** The last thing was bought. */
  'level1:done': Record<string, never>;
};

/** One thing that happened. */
export type Heard = { [K in keyof HeardEvents]: { type: K; e?: HeardEvents[K] } }[keyof HeardEvents];

/** One sound to start (or, with `stop`, to end). */
export interface Cue {
  /** The sound; a key of src/audio/catalog.ts, or one of the older sounds (SoundId). */
  id: SoundId | (string & {});
  /** The sound made for this moment (a key of src/audio/catalog.ts): played instead of `id` once it has a file. */
  key?: string;
  /** Seconds from now. */
  delay?: number;
  /** Playback speed: 1 = as recorded, 2 = an octave up. */
  pitch?: number;
  /** On top of the sound's own level. */
  level?: number;
  /** Goes round and round, until it is stopped or for this many seconds, its speed gliding to `glide` on the way. */
  loop?: number;
  glide?: number;
  /** Fade out whatever plays of this sound. */
  stop?: true;
  /** Fade out everything the page plays now, whatever it is (tune sfx.endQuiet seconds); the music is not a sound here. */
  quiet?: true;
  /** A loop that goes on until it is stopped: started, or eased to this level and pitch if it goes already. */
  hold?: true;
}

export interface CueParams {
  /** After the snip of a cut, the paper lifts this much later, seconds. */
  liftDelay: number;
  /** A bleat's pitch differs by up to this share either way. */
  baaPitch: number;
  /** Counting ticks: semitones up per tick of a run, the most they rise in all, and the quiet (seconds) that ends a run. */
  tickStep: number;
  tickRise: number;
  tickReset: number;
}

export interface Level1Params {
  /** The same sound again and again: its pitch differs by up to this share either way. */
  vary: number;
  /** Semitones from one sheep on the stand to the next, from one heart of the house (or over a sheep) to the next. */
  seatStep: number;
  heartStep: number;
  /** The pole: the loop's speed at first and at the end, and the longest it may go on, seconds. */
  spinFrom: number;
  spinTo: number;
  spinMost: number;
  /** A ball of wool worth this much goes off with the big puff; every doubling after it is this many semitones lower. */
  puffBig: number;
  puffLower: number;
  /** Seconds after the ball is gone that the bare sheep shake themselves. */
  shakeDelay: number;
  /** Seconds after the last bite that the plate is heard, after a new cake that its candle is. */
  plateDelay: number;
  candleDelay: number;
  /** Seconds after the sheep grew at a cake: the confetti, the horn. */
  confettiDelay: number;
  hornDelay: number;
  /** Seconds after the bang that the parents come down, after a lamb came down that it bleats. */
  parentsDelay: number;
  firstDelay: number;
  /** A sheep grown by itself: how loud and how high next to one grown at a cake. */
  alone: number;
  alonePitch: number;
  /** How much higher a half-grown sheep giggles. */
  teenPitch: number;
  /** Seconds after the stamp that the new grass starts to rustle. */
  sweepDelay: number;
  /** Of all the bites of grass the sheep take, this share is heard. */
  chew: number;
}

export interface Cues {
  /** The sounds for one event. `now`: seconds, any clock that keeps running. */
  for<K extends keyof HeardEvents>(type: K, now: number, params: CueParams, e?: HeardEvents[K], level1?: Level1Params): Cue[];
  /** The sounds for what happened at the same moment, as one: what is part of something bigger is not heard twice. */
  together(heard: readonly Heard[], now: number, params: CueParams, level1: Level1Params): Cue[];
}

const semitones = (n: number): number => 2 ** (n / 12);
/** The shops' last card, the one with the question mark (src/market/**, src/level2/shop.ts). */
const ASK = /^(cloth|belt|ask)$/;

const BAA: Record<string, SoundId> = { lamb: 'baa-lamb', teen: 'baa-mid', adult: 'baa-big' };
/** The bleat made for each stage of a sheep's life (a sheep of no stage is heard as a middling one). */
const sized = (what: 'grab' | 'pat', stage: string | null): string => `sheep-${what}-${stage !== null && stage in BAA ? stage : 'teen'}`;

/** A run of one sound: each a step above the one before; it starts low again after some quiet. */
function createRun(): (now: number, step: number, rise: number, reset: number) => number {
  let n = 0;
  let last = -Infinity;
  return (now, step, rise, reset) => {
    if (now - last > reset) n = 0;
    last = now;
    return semitones(Math.min(rise, step * n++));
  };
}

export const LEVEL1_DEFAULTS: Level1Params = {
  vary: 0.04,
  seatStep: 2,
  heartStep: 2,
  spinFrom: 0.85,
  spinTo: 1.2,
  spinMost: 3,
  puffBig: 5,
  puffLower: 1.5,
  shakeDelay: 0.45,
  plateDelay: 0.3,
  candleDelay: 0.16,
  confettiDelay: 0.06,
  hornDelay: 0.32,
  parentsDelay: 0.68,
  firstDelay: 0.14,
  alone: 0.5,
  alonePitch: 1.2,
  teenPitch: 1.15,
  sweepDelay: 0.12,
  chew: 0.12,
};

/**
 * `rand`: 0..1, for pitches that differ a little. `stageOf`: the stage of a sheep's life, or null
 * where sheep have none (anywhere but on the first level).
 */
export function createCues(rand: () => number = Math.random, stageOf: (id: number) => string | null = () => null): Cues {
  const more = createMoreCues(rand);
  const ticks = createRun();
  const hearts = createRun();
  /** Sheep that have jumped on the stand for its next run; its wool has begun to wind in this one. */
  let seated = 0;
  let winding = false;
  /** Hearts out of the chimney in this run; bites taken of each cake. */
  let puffed = 0;
  const bites = new Map<string, number>();

  const other = (share: number): number => 1 + share * (rand() * 2 - 1);

  const atStand = (what: string, p: Level1Params): Cue[] => {
    switch (what) {
      case 'in':
        return [{ id: 'barber-hop', pitch: semitones(p.seatStep * Math.min(3, seated++)) }];
      case 'go':
        seated = 0;
        winding = false;
        return [{ id: 'barber-spin', pitch: p.spinFrom, glide: p.spinTo, loop: p.spinMost }];
      // (the wool comes off layer by layer, a tick each: one run up the scale for all of them)
      case 'tick':
        if (winding) return [];
        winding = true;
        return [{ id: 'barber-wind' }];
      case 'pop':
        winding = false;
        return [{ id: 'barber-spin', stop: true }, { id: 'barber-wind', stop: true }, { id: 'sheep-shake', delay: p.shakeDelay, pitch: other(p.vary) }];
      default:
        return [];
    }
  };
  const atHouse = (what: string, p: Level1Params): Cue[] => {
    switch (what) {
      case 'in':
        return [{ id: 'house-in', pitch: other(p.vary) }];
      case 'go':
        puffed = 0;
        return [{ id: 'house-shut' }];
      case 'tick':
        return [{ id: 'house-rock', pitch: other(p.vary) }];
      // (hearts one by one, going up; so many of them are an octave and a half)
      case 'blow':
        return [{ id: 'house-heart', pitch: semitones(Math.min(18, p.heartStep * 0.75 * puffed++)) }];
      case 'pop':
        return [{ id: 'house-boing', pitch: other(p.vary) }, { id: 'land-bounce', delay: p.parentsDelay }];
      default:
        return [];
    }
  };
  const atCake = (station: string, what: string, p: Level1Params): Cue[] => {
    switch (what) {
      case 'in':
        bites.delete(station);
        return [{ id: 'cake-lamb', delay: 0.05 }];
      case 'blow':
        return [{ id: 'cake-blow', pitch: other(p.vary) }];
      case 'tick': {
        const n = Math.min(3, (bites.get(station) ?? 0) + 1);
        bites.set(station, n);
        const bite: Cue = { id: (['cake-bite1', 'cake-bite2', 'cake-bite3'] as const)[n - 1], pitch: other(p.vary) };
        return n < 3 ? [bite] : [bite, { id: 'cake-plate', delay: p.plateDelay }];
      }
      case 'pop':
        bites.delete(station);
        return [{ id: 'grow-pop' }, { id: 'party-confetti', delay: p.confettiDelay }, { id: 'party-horn', delay: p.hornDelay, pitch: other(p.vary) }];
      case 'fresh':
        bites.delete(station);
        return [{ id: 'cake-ding' }, { id: 'candle-lit', delay: p.candleDelay }];
      default:
        return [];
    }
  };
  const atStation = (station: string, what: string, p: Level1Params): Cue[] =>
    station === 'stand' ? atStand(what, p) : station === 'house' ? atHouse(what, p) : station.startsWith('cake') ? atCake(station, what, p) : [];

  const one = (h: Heard, now: number, params: CueParams, p: Level1Params): Cue[] => {
    switch (h.type) {
      case 'grass:cut':
        return [{ id: 'snip' }, { id: 'lift', delay: params.liftDelay }];
      case 'grass:paste':
        return [{ id: 'paste' }];
      case 'grass:cancel':
        return [{ id: 'cancel' }];
      case 'sheep:grab': {
        const stage = h.e ? stageOf(h.e.id) : null;
        // (the hand taking hold of it, with its bleat)
        return [{ id: (stage !== null && BAA[stage]) || 'baa', key: sized('grab', stage), pitch: other(params.baaPitch) }, { id: 'sheep-lift' }];
      }
      case 'sheep:drop':
        return [{ id: 'land', key: 'sheep-drop' }];
      // Patted, not picked up: a little bleat of its own, and no landing.
      case 'sheep:pat': {
        const stage = h.e ? stageOf(h.e.id) : null;
        return [{ id: (stage !== null && BAA[stage]) || 'baa', key: sized('pat', stage), pitch: other(params.baaPitch) }];
      }
      // Thrown: the whoosh, and it cries out.
      case 'sheep:fling':
        return [{ id: 'sheep-fling' }, { id: 'sheep-fling-baa', delay: 0.04, pitch: other(params.baaPitch) * (h.e && stageOf(h.e.id) === 'lamb' ? 1.15 : 1) }];
      // The pointer rests on it and it is pleased; thrown, it hits the ground (softer as it tumbles on); a bite of grass now and then.
      case 'sheep:pleased':
        return [{ id: 'sheep-pleased' }];
      case 'sheep:bounce': {
        const speed = h.e?.speed ?? 0;
        return [{ id: 'sheep-bounce', level: speed > 0 ? Math.min(1, 0.45 + speed / 8) : 0.35 }];
      }
      case 'sheep:chew':
        return rand() < p.chew ? [{ id: 'sheep-chew' }] : [];
      // A puff of wool more on a sheep that grazed (and its fleece full).
      case 'sheep:grow':
        return h.e?.full ? [{ id: 'sheep-grow-full' }] : [{ id: 'sheep-grow' }];
      case 'sheep:merge':
        return [{ id: 'merge' }];
      // (shaken off in the hand, it comes with how fast the body went: the swing is heard too, louder the faster)
      case 'sheep:shear': {
        const speed = h.e?.vx !== undefined ? Math.hypot(h.e.vx, h.e.vz ?? 0) : 0;
        const swing: Cue[] = speed > 0 ? [{ id: 'sheep-swing', level: Math.min(1, 0.35 + speed / 10) }] : [];
        return [{ id: 'shear', key: 'sheep-shear' }, ...swing];
      }
      // The shop: a bag picked up (paper lifting), the wool paid going down one tick, a no, seed
      // landing on the ground, a bag given back.
      case 'shop:buy':
        return [{ id: 'lift' }];
      case 'wool:spend':
        return [{ id: 'tick', pitch: semitones(-3) }];
      case 'shop:deny':
        return [{ id: 'cancel' }];
      case 'seed:sow':
        return [{ id: 'paste' }];
      case 'seed:refund':
        return [{ id: 'cancel' }];
      case 'wool:bank':
        return [{ id: 'tick', pitch: ticks(now, params.tickStep, params.tickRise, params.tickReset) }];
      // The first level: grown a stage by itself, a heart, a lamb out of two sheep, a lamb come down.
      case 'sheep:stage':
        return [{ id: 'grow-pop', level: p.alone, pitch: p.alonePitch }];
      case 'sheep:heart':
        return [{ id: 'heart-pop', key: 'sheep-heart', pitch: hearts(now, p.heartStep, 12, params.tickReset) }];
      case 'sheep:born':
        return [{ id: 'birth-pop', pitch: other(p.vary) }];
      case 'sheep:first':
        return [{ id: 'land-bounce', pitch: 1.2 }, { id: 'baa-newborn', key: 'sheep-first-baa', delay: p.firstDelay, pitch: other(params.baaPitch) }];
      // Its wool begins to come off and it giggles (a smaller one higher); it is turned away; a thing would take the one in the hand.
      case 'sheep:tickle':
        return [{ id: 'giggle', key: 'sheep-giggle', pitch: other(p.vary) * (h.e && stageOf(h.e.id) === 'teen' ? p.teenPitch : 1) }];
      case 'sheep:refuse':
        return [{ id: 'refuse', key: 'sheep-refuse', pitch: other(p.vary) }];
      case 'station:cue':
        return [{ id: 'drop-hint' }];
      case 'station:in':
      case 'station:go':
      case 'station:tick':
      case 'station:blow':
      case 'station:pop':
      case 'station:fresh':
        return h.e ? atStation(h.e.station, h.type.slice('station:'.length), p) : [];
      case 'wool:launch': {
        const worth = h.e?.worth ?? 0;
        if (worth < p.puffBig) return [{ id: 'candy-puff-small', key: 'wool-puff-small', pitch: other(p.vary) }];
        return [{ id: 'candy-puff-big', key: 'wool-puff-big', pitch: semitones(-p.puffLower * Math.min(4, Math.log2(worth / p.puffBig))) }];
      }
      // Its shop: a card pops up, lights up, is stamped; not enough wool; the last of them.
      // (the last card, the one that asks: a sound of its own)
      case 'market:show':
        return [{ id: 'card-pop', key: h.e && ASK.test(h.e.id) ? 'market-ask' : undefined, pitch: other(p.vary) }];
      case 'market:ready':
        return [{ id: 'card-pop', key: 'market-ready', pitch: semitones(5) }];
      case 'market:buy':
        return h.e?.thing === 'grass' ? [{ id: 'buy-stamp' }, { id: 'grass-sweep', delay: p.sweepDelay }] : [{ id: 'buy-stamp' }];
      case 'market:deny':
        return [{ id: 'cancel', key: 'market-deny' }];
      // Its end: the thing under the cloth comes up, pushes, is pulled; the cloth goes and the wind
      // comes; a layer of wool pops out on one sheep after the other; all of it at once.
      case 'cloth:show':
        return [{ id: 'house-boing', key: 'cloth-show', level: 0.7, pitch: 0.8 }];
      case 'cloth:push':
        return [{ id: 'house-rock', key: 'cloth-push', level: 0.7, pitch: other(p.vary) }];
      case 'cloth:pull':
        return [{ id: 'lift', key: 'cloth-pull' }];
      case 'cloth:fly':
        return [{ id: 'cake-blow', key: 'cloth-fly', pitch: 0.55 }, { id: 'grass-sweep', pitch: 0.8 }];
      case 'burst:layer':
        return [{ id: 'candy-puff-small', key: 'burst-layer', level: 0.6, pitch: 1.1 * other(p.vary) }];
      case 'burst:full':
        return [{ id: 'burst-full' }];
      case 'burst:stop':
        return [{ id: 'burst-stop' }];
      // The wool leaves the picture (a long rush), the last of it comes in.
      case 'level1:open':
        return [{ id: 'wool-leave', hold: true }];
      case 'level1:over':
        return [{ id: 'wool-leave', stop: true }, { id: 'wool-last' }];
      case 'burst:pop':
        return [{ id: 'candy-puff-big', pitch: semitones(-5) }, { id: 'birth-pop' }, { id: 'giggle', delay: 0.5 }];
      case 'level1:done':
        return [{ id: 'party-horn' }, { id: 'party-confetti', delay: p.confettiDelay }, { id: 'party-horn', delay: 0.45, pitch: semitones(4) }];
      default:
        return more.for(h.type, h.e, now);
    }
  };

  return {
    for(type, now, params, e, level1 = LEVEL1_DEFAULTS) {
      return one({ type, e } as Heard, now, params, level1);
    },
    together(heard, now, params, level1) {
      const at = (what: 'house' | 'cake'): number => heard.filter((h) => h.type === 'station:pop' && h.e?.station.startsWith(what)).length;
      // A lamb that comes out of the house is part of its bang; a sheep grown at a cake is the cake's own pop.
      const part: Record<string, number> = { 'sheep:born': at('house'), 'sheep:stage': at('cake') };
      const out: Cue[] = [];
      for (const h of heard) {
        if ((part[h.type] ?? 0) > 0) part[h.type]--;
        else out.push(...one(h, now, params, level1));
      }
      return out;
    },
  };
}

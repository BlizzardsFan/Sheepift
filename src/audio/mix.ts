// How loud the sounds sit next to each other and to the music. Two mixes, to hear side by side:
//   ?variant=mix=new   (the default) every key brought to the level of its kind of sound (the
//                      sheep's voices on top, what they do and the machines under them, the small
//                      sounds of the paper and the counters lower, the beds lowest), the music
//                      under them (tune mix.music, mix.all: the whole game), and a limiter on the music too so the two never clip;
//   ?variant=mix=old   every number as it was before: no key moved, the music at its old level, the
//                      sounds' limiter where it was, none on the music.
// The new levels come from measuring each file (its loudest 400 ms, EBU R128 momentary) times what
// the code gives it, then moving each key toward its kind's level (cuts as far as needed, lifts at
// most 6 dB), and a little further down for the keys heard over and over (recorded in play: more
// than 100 times a minute 5 dB, 50-100 3 dB, 30-50 1.5 dB; the third level's line, 16 sounds a
// second at its fullest, 6 dB more so it stays under a truck, a buy or a card). First values: measured, nobody has
// listened to them yet.

export type MixName = 'new' | 'old';

/** The mix asked for in the address (`?variant=mix=old`); new without one. */
export function mixFrom(search: string): MixName {
  let mix: MixName = 'new';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'mix' && (v === 'new' || v === 'old')) mix = v;
    }
  }
  return mix;
}

/**
 * Numbers for the new mix from the address, for the page that compares them: `mixall=<dB>` (the
 * whole game, sounds and music) and `mixmusic=<dB>` (the music under the sounds), e.g.
 * `?variant=mixall=-4,mixmusic=-8`. Each sets its tune value (mix.all, mix.music) as the game opens.
 */
export function mixNumbers(search: string): { all?: number; music?: number } {
  const out: { all?: number; music?: number } = {};
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      const n = Number(v);
      if (v === undefined || v === '' || !Number.isFinite(n)) continue;
      if (k === 'mixall') out.all = n;
      if (k === 'mixmusic') out.music = n;
    }
  }
  return out;
}

let current: MixName = typeof location === 'undefined' ? 'new' : mixFrom(location.search);

/** The mix in use. */
export const mixName = (): MixName => current;
/** Use another (tests and tools; the page takes it from the address). */
export function setMix(mix: MixName): void {
  current = mix;
}

/**
 * dB on top of everything else each key had, in the new mix (keys not here: 0). A key is the name
 * a sound is asked for by (src/audio/catalog.ts, or the first level's own sounds' names).
 */
export const KEY_MIX_DB: Readonly<Record<string, number>> = {
  'title-wake': -7.5,
  'title-part': -10.5,
  'title-button': 6.0,
  'title-sheep-yawn': 4.0,
  'title-sheep-sniff': 2.5,
  'title-sheep-huh': 6.0,
  'title-start': -1.0,
  'title-over': -5.5,
  'title-wind': -2.0,
  'ui-hover': 6.0,
  'ui-press': 6.0,
  'ui-open': 2.5,
  'ui-close': 4.5,
  'ui-sample': -2.0,
  'ui-tape-on': 1.5,
  'ui-tape-off': 2.0,
  'ui-lang': 6.0,
  'ui-cloud': -3.5,
  'ui-note': 6.0,
  'ui-again': 3.0,
  'sheep-pleased': 6.0,
  'sheep-grab-lamb': -5.5,
  'sheep-grab-teen': -3.5,
  'sheep-grab-adult': -3.5,
  'sheep-pat-lamb': -2.0,
  'sheep-pat-teen': -0.5,
  'sheep-pat-adult': -0.5,
  'sheep-lift': 1.5,
  'sheep-swing': 3.0,
  'sheep-shear': -0.5,
  'sheep-fling-baa': -2.5,
  'sheep-bounce': -1.5,
  'sheep-grow': 3.0,
  'sheep-grow-full': 1.5,
  'sheep-refuse': 5.5,
  'sheep-giggle': 1.0,
  'sheep-chew': 6.0,
  'wool-puff-small': 1.0,
  'wool-puff-big': -1.0,
  'cake-lamb': 1.0,
  'market-ready': -12.0,
  'market-ask': -1.0,
  'cloth-show': -3.0,
  'cloth-fly': -7.5,
  'burst-full': 2.5,
  'wool-last': -1.5,
  'trans1-walkoff': 4.0,
  'trans1-counter': 1.0,
  'trans1-cards': 1.0,
  'trans1-done': -1.5,
  'trans1-bump': 6.0,
  'l2-bubble': 6.0,
  'l2-lift': 3.0,
  'l2-dizzy': -1.0,
  'l2-hop': 6.0,
  'l2-sip': 3.5,
  'l2-grow': -6.5,
  'l2-bottle': 6.0,
  'l2-munch': 1.0,
  'l2-full': -2.0,
  'l2-suck': -1.5,
  'l2-scuff': 3.5,
  'l2-free': -3.0,
  'l2-bag': 1.0,
  'l2-land': -0.5,
  'l2-clear': 6.0,
  'l2-count': -0.5,
  'l2-farm': 2.0,
  'vac-shadow': -5.0,
  'vac-drive': -5.0,
  'vac-huh': -3.5,
  'vac-on': 5.5,
  'vac-hum': -1.5,
  'vac-lamb': -3.5,
  'vac-sheep': -7.0,
  'vac-stuck': -5.5,
  'vac-pop': -2.0,
  'vac-off': 5.0,
  'vac-leave': -4.5,
  'vac-out': 1.5,
  'vac-count': 1.0,
  'l3-enter': 1.5,
  'l3-hall': -5.5,
  'l3-belt-go': -6.0,
  'l3-belt-stop': -6.0,
  'l3-clone': -11.0,
  'l3-fidget': 6.0,
  'l3-claw-grab': -13.0,
  'l3-claw-put': -5.5,
  'l3-needle': -6.0,
  'l3-grow': -12.5,
  'l3-spray': -12.5,
  'l3-fluff': -8.0,
  'l3-rollers': -9.5,
  'l3-press': -6.0,
  'l3-wool-drop': -6.0,
  'l3-canner': -6.0,
  'l3-can-pop': -8.5,
  'l3-sorter': -8.0,
  'l3-store-wool': -10.5,
  'l3-store-can': -8.5,
  'l3-go': -9.0,
  'l3-wait': 5.0,
  'l3-wait-off': 6.0,
  'l3-truck-in': -5.5,
  'l3-load-can': -8.5,
  'l3-load-wool': -6.5,
  'l3-truck-out': -3.0,
  'l3-sell': -6.5,
  'l3-count': -6.0,
  'l3-max': -6.5,
  'end-stop': -5.5,
  'end-strain': -2.5,
  'end-band-fall': 6.0,
  'end-jump': -1.5,
  'end-jump-baa': -5.0,
  'end-spark': 2.0,
  'end-spark-big': -5.0,
  'end-foam': 0.5,
  'end-rollers': -8.0,
  'end-cough': -5.0,
  'end-thump': -2.5,
  'end-chimney': -2.0,
  'end-clang': -0.5,
  'end-relay': 3.0,
  'end-can-land': -1.0,
  'end-canhead': -3.5,
  'end-chew': 1.0,
  'end-strike': -4.5,
  'end-happy': -3.5,
  'end-flock': -8.5,
  'end-stamp': -1.0,
  'end-tail': -1.5,
  'baa-big': 3.0,
  'baa-lamb': 1.0,
  'baa-mid': 3.5,
  'baa-newborn': 4.5,
  'baa': 3.0,
  'barber-spin': -2.0,
  'barber-wind': -2.0,
  'cake-bite1': -1.5,
  'cake-bite2': -1.5,
  'cake-bite3': -1.5,
  'cake-blow': -4.5,
  'cake-ding': -1.0,
  'cancel': -0.5,
  'candle-lit': 2.5,
  'candy-puff-big': -4.5,
  'card-pop': 1.0,
  'drop-hint': 0.5,
  'giggle': 1.0,
  'grow-pop': -6.5,
  'house-boing': -5.0,
  'house-heart': 3.0,
  'house-in': -1.0,
  'lift': 2.5,
  'party-confetti': 1.5,
  'party-horn': 0.5,
  'paste': -2.5,
  'refuse': 5.5,
  'shear': 2.0,
  'sheep-shake': 0.5,
  'tick': -3.5,
};

const fromDb = (db: number): number => 10 ** (db / 20);

/** The level a key gets on top of the rest: 1 in the old mix. */
export const keyMix = (key: string): number => (current === 'old' ? 1 : fromDb(KEY_MIX_DB[key] ?? 0));

/** The whole game's level on top of the rest (`dB`: tune mix.all), sounds and music alike: 1 in the old mix. */
export const allMix = (db: number): number => (current === 'old' ? 1 : fromDb(db));

/**
 * What brings a limiter's output back to where it was: the browser's compressor lifts everything
 * by its own make-up gain, 0.6 x the dB it would take off a full-scale signal (with no knee, ratio
 * 20: about 1.7 dB at -3, 3.4 dB at -6, 5.1 dB at -9). In the new mix that lift is taken away again,
 * so a limiter only ever turns things down; the old mix kept it (1: nothing put after it).
 */
export const limiterTrim = (thresholdDb: number, ratio = 20): number =>
  current === 'old' ? 1 : fromDb(-0.6 * Math.max(0, -thresholdDb) * (1 - 1 / ratio));

/** The limiter in front of the sounds' output, dB: where it was in the old mix (-3). */
export const sfxLimit = (newDb: number): number => (current === 'old' ? -3 : newDb);

/** The music's level on top of its volume (`dB`: tune mix.music): 1 in the old mix. */
export const musicMix = (db: number): number => (current === 'old' ? 1 : fromDb(db));

/** The limiter in front of the music's output, dB, or none (the old mix had none). */
export const musicLimit = (newDb: number): number | null => (current === 'old' ? null : newDb);

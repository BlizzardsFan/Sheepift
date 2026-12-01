// The sounds of the parts that came after the first level's: the title, the menus, the way from
// the first level to the second, the second level's machines, the super wool cart, the third level
// and the ending. Like src/audio/cues.ts a plain table and a little state; the keys are those of
// src/audio/catalog.ts (tests/audio-more.test.ts).
import type { Cue } from './cues';
import type { UiSound } from './ui';

const semitones = (n: number): number => 2 ** (n / 12);

/** Something heard that is not one of the game's bus events. */
export interface MoreEvents {
  /** A button or paper of a page (src/audio/ui.ts). */
  'ui:sound': { what: UiSound };
  /** A moment of a scene, by the key of its sound (src/audio/ui.ts sceneSound). */
  'scene:sound': { key: string };
}

/** The loops the ending and the cart keep going, stopped when they are over. */
const VAC_LOOPS = ['vac-hum'] as const;
const END_LOOPS = ['end-spark', 'end-foam', 'end-flock'] as const;

export interface MoreCues {
  /** The sounds for one event, by its name and what came with it; [] for one this does not know. */
  for(type: string, e: unknown, now: number): Cue[];
}

export function createMoreCues(rand: () => number = Math.random): MoreCues {
  const other = (share: number): number => 1 + share * (rand() * 2 - 1);
  /** Things put down from the first level to the second, one after the other. */
  let placed = 0;
  let sweeping = false;
  /** The cart: its gear now (the sheep it takes in are lambs in the yellow, grown ones in the red). */
  let gear: 'green' | 'yellow' | 'red' = 'green';
  /** The ending: sheep out of the chimneys, one after the other, and whether the flock is heard. */
  let chimneyed = 0;
  let spat = 0;
  let flock = false;
  /** The ending's picture has played (the numbers are up): its machines and sheep are not heard any more. */
  let hushed = false;
  /** What is still heard of the ending once it is hushed: the tickets, the button, the wind and the end. */
  const AFTER_HUSH = new Set(['tally', 'roll', 'stamp', 'button', 'wind', 'done']);
  /** Sounds that come in a run (goods landing on a tag one after the other): each a step higher, low again after a pause. */
  const runs = new Map<string, { n: number; last: number }>();
  const RUN: Record<string, number> = { 'l3-count': 1 };
  const run = (key: string, now: number): number => {
    const r = runs.get(key) ?? { n: 0, last: -Infinity };
    if (now - r.last > 0.6) r.n = 0;
    r.last = now;
    runs.set(key, r);
    return semitones(Math.min(12, (RUN[key] ?? 0.5) * r.n++));
  };

  const ui = (what: UiSound): Cue[] => {
    switch (what) {
      case 'hover':
        return [{ id: 'ui-hover' }];
      case 'press':
        return [{ id: 'ui-press' }];
      case 'open':
        return [{ id: 'ui-open' }];
      case 'close':
        return [{ id: 'ui-close' }];
      case 'sample':
        return [{ id: 'ui-sample' }];
      case 'tapeOn':
        return [{ id: 'ui-tape-on' }];
      case 'tapeOff':
        return [{ id: 'ui-tape-off' }];
      case 'lang':
        return [{ id: 'ui-lang' }];
      case 'again':
        return [{ id: 'ui-again' }];
      case 'note':
        return [{ id: 'ui-note' }];
      case 'cloud':
        return [{ id: 'ui-cloud' }];
      default:
        return [];
    }
  };

  const title = (what: string, e: { letter?: number; button?: number }): Cue[] => {
    switch (what) {
      // (the letters go up the scale one by one; the wind over the title starts with the first)
      case 'write':
        return [{ id: 'title-write', pitch: semitones(1.5 * (e.letter ?? 0)) * other(0.02) }, ...((e.letter ?? 0) === 0 ? [{ id: 'title-wind', hold: true } as Cue] : [])];
      case 'wake':
        return [{ id: 'title-wake' }];
      case 'part':
        return [{ id: 'title-part' }];
      case 'land':
        return [{ id: 'title-land' }];
      case 'letter':
        return [{ id: 'title-letter', pitch: semitones(3 * (e.letter ?? 0)) }];
      case 'button':
        return [{ id: 'title-button', pitch: semitones(2 * (e.button ?? 0)) }];
      case 'start':
        return [{ id: 'title-start' }, { id: 'title-wind', stop: true }];
      case 'over':
        return [{ id: 'title-over' }];
      default:
        return [];
    }
  };

  const trans1 = (what: string): Cue[] => {
    const endSweep = (): Cue[] => {
      if (!sweeping) return [];
      sweeping = false;
      return [{ id: 'trans1-sweep', stop: true }];
    };
    switch (what) {
      case 'start':
        placed = 0;
        return [{ id: 'trans1-start' }];
      // (the line across: it rustles from when it sets off until it is across, or the first thing is put down)
      case 'line':
        sweeping = true;
        return [{ id: 'trans1-sweep', hold: true }];
      case 'swept':
        return endSweep();
      case 'pull':
        return [{ id: 'trans1-pull' }];
      case 'snip':
        return [{ id: 'snip' }];
      case 'lift':
        return [{ id: 'lift' }];
      case 'paste':
        return [{ id: 'paste' }];
      case 'barn':
      case 'trees':
        return [...endSweep(), { id: 'trans1-stick' }];
      case 'clone':
      case 'trough':
      case 'shear':
      case 'milk':
        return [...endSweep(), { id: 'trans1-place', pitch: semitones(2 * Math.min(4, placed++)) }];
      case 'walkoff':
        return [{ id: 'trans1-walkoff', pitch: other(0.06) }];
      case 'bump':
        return [{ id: 'trans1-bump', pitch: other(0.08) }];
      case 'fence':
        return [{ id: 'trans1-fence' }];
      case 'counter':
        return [{ id: 'trans1-counter' }];
      case 'cards':
        return [{ id: 'trans1-cards' }];
      case 'done':
        return [...endSweep(), { id: 'trans1-done' }];
      default:
        return [];
    }
  };

  const level2 = (thing: string, what: string, n: number | undefined): Cue[] => {
    switch (`${thing}:${what}`) {
      // The carts: a sheep caught scuffs its hooves; let go bare, a hop and its wool goes in the bag;
      // the suck goes on while any is sucked at, louder with more (four at most at a cart).
      case 'cart:catch':
        return [{ id: 'l2-scuff' }];
      case 'cart:free':
        return [{ id: 'l2-free' }, { id: 'l2-bag', delay: 0.12 }];
      case 'cart:suck':
        return (n ?? 0) > 0 ? [{ id: 'l2-suck', hold: true, level: Math.min(1, 0.55 + 0.15 * (n ?? 1)), pitch: semitones(Math.min(3, (n ?? 1) - 1)) }] : [{ id: 'l2-suck', stop: true }];
      // (the lift takes the lamb down, then the door slides up)
      case 'clone:out':
        return [{ id: 'l2-lift' }, { id: 'l2-door', delay: 0.2 }];
      case 'clone:brew':
        return (n ?? 0) > 0 ? [{ id: 'l2-bubble', hold: true, level: Math.min(1, 0.7 + 0.1 * (n ?? 1)) }] : [{ id: 'l2-bubble', stop: true }];
      case 'clone:hop':
        return [{ id: 'l2-spit' }];
      case 'clone:land':
        return [{ id: 'land', key: 'sheep-drop' }];
      case 'clone:shake':
        return [{ id: 'l2-dizzy', pitch: other(0.08) * 1.1 }];
      case 'milk:sip':
        return [{ id: 'l2-sip' }];
      case 'milk:pop':
        return [{ id: 'l2-grow' }];
      case 'milk:empty':
        return [{ id: 'l2-bottle', pitch: semitones(-2) }];
      case 'milk:fresh':
        return [{ id: 'l2-bottle', pitch: semitones(3) }];
      case 'trough:bite':
        return [{ id: 'l2-munch' }];
      // (its file is the bleat only: the puff of the wool that has grown comes with it)
      case 'trough:fed':
        return [{ id: 'l2-full' }, { id: 'candy-puff-small', key: 'wool-puff-small', delay: 0.15 }];
      case 'machine:land':
        return [{ id: 'l2-land' }];
      case 'flock:more':
        return [{ id: 'l2-count', pitch: semitones(2) }];
      case 'flock:less':
        return [{ id: 'vac-count', pitch: semitones(-3) }];
      default:
        return [];
    }
  };

  const cart = (beat: string): Cue[] => {
    switch (beat) {
      case 'card':
        gear = 'green';
        return [{ id: 'vac-thud' }, { id: 'l2-farm', stop: true }];
      case 'shadow':
        return [{ id: 'vac-shadow' }];
      case 'drive':
        return [{ id: 'vac-drive' }];
      case 'stop':
        return [{ id: 'vac-stop' }, { id: 'vac-huh', delay: 0.28 }];
      case 'on':
        gear = 'green';
        return [{ id: 'vac-on' }, { id: 'vac-hum', hold: true, level: 0.6, delay: 0.3 }];
      case 'wool':
        return [0, 0.14, 0.3].map((delay) => ({ id: 'vac-strip', delay }));
      case 'yellow':
        gear = 'yellow';
        return [{ id: 'vac-hum', hold: true, level: 0.8, pitch: semitones(2) }];
      case 'red':
        gear = 'red';
        return [{ id: 'vac-hum', hold: true, level: 1, pitch: semitones(4) }];
      case 'in':
        return [{ id: gear === 'red' ? 'vac-sheep' : 'vac-lamb', pitch: other(0.07) }];
      case 'stuck':
        return [{ id: 'vac-stuck' }];
      case 'pop':
        return [{ id: 'vac-pop' }];
      case 'quiet':
        return [{ id: 'vac-hum', hold: true, level: 0.35, pitch: semitones(-3) }];
      case 'off':
        return [{ id: 'vac-off' }, ...VAC_LOOPS.map((id): Cue => ({ id, stop: true }))];
      case 'leave':
        return [{ id: 'vac-leave' }];
      case 'out':
        return [{ id: 'vac-out' }];
      case 'sneeze':
        return [{ id: 'vac-sneeze' }, ...VAC_LOOPS.map((id): Cue => ({ id, stop: true }))];
      default:
        return [];
    }
  };

  const ending = (e: { beat: string; sheep?: number; act?: string }, now: number): Cue[] => {
    if (hushed && !AFTER_HUSH.has(e.beat) && e.beat !== 'stop') return [];
    const flockOn = (): Cue[] => {
      if (flock) return [];
      flock = true;
      return [{ id: 'end-flock', hold: true, level: 1 }];
    };
    switch (e.beat) {
      case 'stop':
        chimneyed = 0;
        spat = 0;
        flock = false;
        hushed = false;
        return [{ id: 'end-stop' }, { id: 'l3-hall', stop: true }, { id: 'l3-rollers', stop: true }];
      case 'push':
        return [{ id: 'end-strain' }];
      case 'pop':
        return e.sheep === undefined ? [] : [{ id: 'end-band-pop', pitch: other(0.1) }];
      case 'jump':
        return e.sheep === undefined ? [] : [{ id: 'end-jump' }, { id: 'end-jump-baa', delay: 0.06, pitch: other(0.08) }, ...flockOn()];
      case 'break':
        return [{ id: 'end-break' }, { id: 'end-spark', hold: true }, { id: 'end-spark-big', delay: 0.4 }, { id: 'end-foam', hold: true, delay: 0.3 }];
      case 'act':
        switch (e.act) {
          // (its file is the muffled bleat only: the bump into something comes with it)
          case 'canhead':
            return [{ id: 'end-canhead' }, { id: 'end-clang', delay: 0.1, level: 0.6 }];
          case 'chew':
            return [{ id: 'end-chew' }];
          case 'strike':
            return [{ id: 'end-strike' }];
          case 'nap':
            return [{ id: 'end-snore' }];
          case 'leave':
          case 'perch':
          case 'bounce':
          case 'lead':
          case 'lamb':
            return [{ id: 'end-happy', level: 0.6, pitch: other(0.08) }];
          default:
            return [];
        }
      case 'chimney':
        return [{ id: 'end-out', pitch: semitones(Math.min(12, 1.5 * chimneyed++)) }];
      case 'thump':
        return [{ id: 'end-thump' }];
      case 'can':
        return [{ id: e.act === 'kick' ? 'end-can-kick' : 'end-can-spit' }];
      case 'land':
        return [{ id: 'end-can-land' }];
      // (looking up: the flock goes far off and the machines quiet down)
      case 'rise':
        return [{ id: 'end-rise' }, { id: 'end-flock', hold: true, level: 0.35 }, { id: 'end-spark', hold: true, level: 0.3 }, { id: 'end-foam', hold: true, level: 0.3 }];
      // (the ticket's numbers are out: the broken machines' fizz and foam stop, the flock stays)
      case 'tally':
        // (the picture has played: everything still sounding fades out together, loops and what plays
        // once, whichever they are; the machines that go on jerking and coughing are not heard again)
        hushed = true;
        return [{ id: 'end-quiet', quiet: true }, { id: 'end-tally' }];
      // (the machines going wrong, the tickets, the button: each as the ending has it happen)
      case 'strapLand':
        return [{ id: 'end-band-fall' }];
      case 'spark':
        return [{ id: 'end-spark-big' }];
      // (each foamed sheep swells three times; the third is when it is a big ball)
      case 'foamPuff':
        return e.act === '3' ? [{ id: 'end-foam-puff' }] : [];
      case 'rollerJerk':
        return [{ id: 'end-rollers' }];
      case 'rollerCough':
        return [{ id: 'end-cough' }];
      case 'cannerCough':
        return [{ id: 'end-cough', pitch: semitones(-3) }];
      case 'chimneyOff':
        return [{ id: 'end-chimney' }];
      case 'chimneyLand':
        return [{ id: 'end-clang' }];
      case 'lights':
        return [{ id: 'end-relay' }];
      case 'chewSnap':
        return [{ id: 'end-snap' }];
      case 'spit':
        return [{ id: 'end-spit-lamb', pitch: semitones(Math.min(9, 1.5 * spat++)) }];
      case 'roll':
        return [{ id: 'end-tally', pitch: run(`roll-${e.act ?? ''}`, now) }];
      case 'stamp':
        return [{ id: 'end-stamp', pitch: semitones(2 * Math.min(4, e.sheep ?? 0)) }];
      case 'button':
        return [{ id: 'ui-press' }];
      case 'wind':
        flock = false;
        return [{ id: 'end-wind' }, ...END_LOOPS.map((id): Cue => ({ id, stop: true }))];
      case 'done':
        return [{ id: 'end-tail' }];
      default:
        return [];
    }
  };

  return {
    for(type, e, now) {
      const x = (e ?? {}) as Record<string, unknown>;
      if (type === 'ui:sound') return ui(x.what as UiSound);
      if (type === 'scene:sound') {
        const key = String(x.key);
        return [{ id: key, pitch: key in RUN ? run(key, now) : undefined }];
      }
      if (type.startsWith('title:')) return title(type.slice('title:'.length), x as { letter?: number; button?: number });
      if (type === 'trans1:beat') return trans1(String(x.what));
      if (type === 'level2:outBeat') return cart(String(x.beat));
      if (type === 'level2:beat') return level2(String(x.thing), String(x.what), typeof x.n === 'number' ? x.n : undefined);
      if (type === 'ending:beat') return ending(x as { beat: string; sheep?: number; act?: string }, now);
      return [];
    },
  };
}

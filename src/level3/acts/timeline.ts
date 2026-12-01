// The third level's moves as data: each one (the claw's round, and what each machine does to a sheep)
// is one go from 0 to 1, cut into beats. A beat moves one channel (a part of the machine, or of the
// sheep in it) from where it is to a new value, between two points of the go, with an ease. A
// channel stands at its rest value until its first beat and holds each beat's value until the
// next one. The numbers are in tune (one group a move: level3actClaw, level3actNeedle, ...), so they
// can be changed on the page; the machines and the sheep read the same ones, and the moments that
// are heard (the needle all the way in, the mist out, the can out, the press down) come from them.
//
// Plain numbers, no three.js.
import type { Tune } from '../../config/tune';
import type { BeltMachine } from '../layout';
import { CANNER_TRACKS } from './canner-tracks';
import { CLAW_TRACKS } from './claw-tracks';
import { NEEDLE_TRACKS } from './needle-tracks';
import { ROLLER_TRACKS } from './roller-tracks';
import { SPRAY_TRACKS } from './spray-tracks';

/**
 * How a beat goes from where its channel was to its value (u 0 .. 1 of the beat):
 * - linear, in (u², as a fall), out (1-(1-u)²), out3 (1-(1-u)³, quick then slow), inOut (smoothstep:
 *   only for moving a thing from A to B), pow16 (u^1.6: slow off, quick at the end, as a thing flung);
 * - outBack / inBack: a little past and back;
 * - step: all the way at once (the first frame of the beat);
 * - snap: all the way at once and past it by 30%, then two or three swings back, smaller each time
 *   (the first level's knock: a big moment is there on its first frame);
 * - settle: as snap, but only 8% past (a thing arriving where it was going);
 * - kick: all the way at once, then swinging back to where it was by the end (a knock).
 */
export const EASES = ['linear', 'in', 'out', 'out3', 'inOut', 'pow16', 'outBack', 'inBack', 'step', 'snap', 'settle', 'kick'] as const;
export type Ease = (typeof EASES)[number];

export const ACTS = ['claw', 'needle', 'spray', 'roller', 'canner'] as const;
export type ActName = (typeof ACTS)[number];

/** The tune group of each move. */
export const ACT_GROUP: Readonly<Record<ActName, string>> = {
  claw: 'level3actClaw',
  needle: 'level3actNeedle',
  spray: 'level3actSpray',
  roller: 'level3actRoller',
  canner: 'level3actCanner',
};

/** The move each belt machine makes. */
export const ACT_OF: Readonly<Record<BeltMachine, ActName>> = { needle: 'needle', spray: 'spray', rollers: 'roller', canner: 'canner' };

export interface Beat {
  /** Its name in tune: `<name>From`, `<name>To`, `<name>Value`, `<name>Ease`. */
  name: string;
  from: number;
  to: number;
  value: number;
  ease: Ease;
}

export interface Track {
  channel: string;
  rest: number;
  beats: Beat[];
}

/** A channel of a move, and the names of the beats on it, in order. A channel's rest: a number, or the name of one of its beats (it rests where that beat leaves it). */
export interface TrackSpec {
  channel: string;
  rest: number | string;
  beats: readonly string[];
}

/** The channels of each move and the beats on each, in order (the numbers are in tune); each move's in its own file. */
export const ACT_TRACKS: Readonly<Record<ActName, readonly TrackSpec[]>> = {
  claw: CLAW_TRACKS,
  needle: NEEDLE_TRACKS,
  spray: SPRAY_TRACKS,
  roller: ROLLER_TRACKS,
  canner: CANNER_TRACKS,
};

/** The moment of each machine's move that is heard: the end or the start of one beat. */
export const ACT_HIT: Readonly<Record<ActName, { beat: string; at: 'from' | 'to' }>> = {
  claw: { beat: 'release', at: 'from' },
  needle: { beat: 'jab', at: 'to' },
  spray: { beat: 'on', at: 'from' },
  roller: { beat: 'lidDown', at: 'to' },
  canner: { beat: 'pop', at: 'from' },
};

export interface Timeline {
  act: ActName;
  tracks: Record<string, Track>;
  /** Every beat by name. */
  beats: Record<string, Beat>;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** An ease over 0 .. 1 (outBack and inBack go a little past and back). */
export function eased(e: Ease, t: number): number {
  const u = clamp01(t);
  switch (e) {
    case 'linear':
      return u;
    case 'in':
      return u * u;
    case 'out':
      return 1 - (1 - u) * (1 - u);
    case 'inOut':
      return u * u * (3 - 2 * u);
    case 'outBack': {
      const s = 1.70158;
      const v = u - 1;
      return 1 + v * v * ((s + 1) * v + s);
    }
    case 'inBack': {
      const s = 1.70158;
      return u * u * ((s + 1) * u - s);
    }
    case 'out3':
      return 1 - (1 - u) ** 3;
    case 'pow16':
      return u ** 1.6;
    case 'step':
      return t > 0 ? 1 : 0;
    case 'snap':
      return t > 0 ? 1 + 0.3 * Math.cos(5 * Math.PI * u) * (1 - u) ** 2 : 0;
    case 'kick':
      return t > 0 ? Math.exp(-4 * u) * Math.cos(2.5 * Math.PI * u) * (1 - u) : 0;
    case 'settle': {
      // (there quickly, 8% past it at 0.6 of the beat, then two swings back)
      if (u < 0.6) return 1.08 * (1 - (1 - u / 0.6) ** 2);
      const w = (u - 0.6) / 0.4;
      return 1 + 0.08 * Math.cos(3 * Math.PI * w) * (1 - w) ** 2;
    }
  }
}

/** A channel at `u` (0 .. 1) of the move. */
export function sample(track: Track, u: number): number {
  let v = track.rest;
  for (const b of track.beats) {
    if (u <= b.from) break;
    const t = b.to > b.from ? (u - b.from) / (b.to - b.from) : 1;
    v = v + (b.value - v) * eased(b.ease, t);
  }
  return v;
}

/** How far through one beat `u` is, 0 .. 1 (not eased). */
export function through(b: Beat, u: number): number {
  return b.to > b.from ? clamp01((u - b.from) / (b.to - b.from)) : u >= b.to ? 1 : 0;
}

const read = (tune: Tune, path: string): unknown => tune.get(path as 'level3machines.popTime');

/**
 * The tune group a move's beats are read from now: its own, but for the spray drawn as the jet
 * (level3actSpray.mistStyle jet), whose beats have times of their own (level3actSprayJet).
 */
export function beatGroupOf(tune: Tune, act: ActName): string {
  if (act === 'spray' && tune.get('level3actSpray.mistStyle') === 'jet') return 'level3actSprayJet';
  return ACT_GROUP[act];
}

/** A move's beats as tune has them now. */
export function timelineOf(tune: Tune, act: ActName): Timeline {
  const g = beatGroupOf(tune, act);
  const tracks: Record<string, Track> = {};
  const beats: Record<string, Beat> = {};
  for (const t of ACT_TRACKS[act]) {
    const list = t.beats.map((name): Beat => {
      const b: Beat = {
        name,
        from: read(tune, `${g}.${name}From`) as number,
        to: read(tune, `${g}.${name}To`) as number,
        value: read(tune, `${g}.${name}Value`) as number,
        ease: read(tune, `${g}.${name}Ease`) as Ease,
      };
      beats[name] = b;
      return b;
    });
    // (in the order they start, whatever order they are set in)
    list.sort((a, b) => a.from - b.from);
    const rest = typeof t.rest === 'number' ? t.rest : (list.find((b) => b.name === t.rest)?.value ?? 0);
    tracks[t.channel] = { channel: t.channel, rest, beats: list };
  }
  return { act, tracks, beats };
}

/** All five moves, read again from tune whenever one of their numbers changes. */
export interface Acts {
  get(act: ActName): Timeline;
  /** A channel of a move at `u`. */
  at(act: ActName, channel: string, u: number): number;
  /** A number of a move's group that is not a beat (an amount, a size, a colour). */
  num(act: ActName, key: string): number;
  /** The moment of the move that is heard (0 .. 1). */
  hit(act: ActName): number;
}

const cache = new WeakMap<Tune, Acts>();

export function actsOf(tune: Tune): Acts {
  const had = cache.get(tune);
  if (had) return had;
  const lines = {} as Record<ActName, Timeline>;
  const load = (act: ActName): void => {
    lines[act] = timelineOf(tune, act);
  };
  for (const a of ACTS) load(a);
  tune.onChange((path) => {
    for (const a of ACTS) if (path.startsWith(`${ACT_GROUP[a]}.`)) load(a);
    if (path.startsWith('level3actSprayJet.') || path === 'level3actSpray.mistStyle') load('spray');
  });
  const acts: Acts = {
    get: (act) => lines[act],
    at: (act, channel, u) => {
      const t = lines[act].tracks[channel];
      return t ? sample(t, u) : 0;
    },
    num: (act, key) => read(tune, `${ACT_GROUP[act]}.${key}`) as number,
    hit: (act) => hitOf(lines[act]),
  };
  cache.set(tune, acts);
  return acts;
}

/** The moment of a move that is heard. */
export function hitOf(t: Timeline): number {
  const h = ACT_HIT[t.act];
  const b = t.beats[h.beat];
  return b ? b[h.at] : 0;
}

// The level music: which pieces each level plays, in order (round again after the last), and where
// each one ends. The files are not in the repository (src/assets/music/README.md); a piece with no
// file is left out of the round, and with none at all the game has no music.
import type { MusicLevel, MusicTrack } from './music-plan';

/**
 * Measured on the files as the game has them (each levelled to -21 LUFS): `end` is the file's
 * length (165.01 s; L1-b 165.05 s) less the quiet at its end (below -50 dB); `own` about where its own
 * closing begins (from listening to it; L1-w2 has a long one, counted as its last 15 s).
 */
export const MUSIC_TRACKS: Readonly<Record<string, MusicTrack>> = {
  'L1-x1': { id: 'L1-x1', end: 163.63, own: 157 },
  'L1-w2': { id: 'L1-w2', end: 163.09, own: 150 },
  'L1-b': { id: 'L1-b', end: 163.08, own: 159 },
  'L2-c': { id: 'L2-c', end: 163.97, own: 162 },
  'L2-n': { id: 'L2-n', end: 165.01, own: 163 },
  'L2-o': { id: 'L2-o', end: 163.45, own: 157 },
  'L3-t': { id: 'L3-t', end: 162.45, own: 159 },
  'L3-u': { id: 'L3-u', end: 165.01, own: 164 },
  // (the ending's: 60.01 s, quiet from 59.69 s)
  'END-e': { id: 'END-e', end: 59.69, own: 59 },
  // (the other one to try against it, made the same way: 60.01 s, its own end at 58.59 s, quiet after;
  // nearly quiet a moment at 6.5-8 s, its own rest)
  'END-d': { id: 'END-d', end: 58.59, own: 58 },
};

/** The ending's pieces to choose from (d first: the pick for now; e still there to switch to). */
export type EndingChoice = 'e' | 'd';
export const ENDING_PIECES: Readonly<Record<EndingChoice, string>> = { e: 'END-e', d: 'END-d' };
/** The ending's piece (src/ending/**) when nothing else is chosen: it begins a moment after the line stops, once. */
export const ENDING_MUSIC = ENDING_PIECES.d;
/** localStorage: the ending's piece chosen on the third level's dev panel ('e' | 'd'). */
export const ENDING_CHOICE_KEY = 'music.endmusic';

/** The chosen ending piece, if its file is there (none: the ending has no music of its own). */
export function endingTrack(pick: EndingChoice, have: (id: string) => boolean): MusicTrack | null {
  const id = ENDING_PIECES[pick];
  return have(id) ? MUSIC_TRACKS[id] : null;
}

/**
 * Which of the ending's pieces: ?variant=endmusic=e|d first, then what this browser kept from the
 * dev panel (`kept`), else d.
 */
export function endingChoice(search: string, kept: string | null): EndingChoice {
  let pick: EndingChoice | null = null;
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'endmusic' && (v === 'e' || v === 'd')) pick = v;
    }
  }
  if (pick) return pick;
  return kept === 'd' || kept === 'e' ? kept : 'd';
}

/** Each level's pieces in the order they come (first value). */
export const MUSIC_ORDER: Readonly<Record<MusicLevel, readonly string[]>> = {
  level1: ['L1-x1', 'L1-w2', 'L1-b'],
  level2: ['L2-c', 'L2-n', 'L2-o'],
  level3: ['L3-t', 'L3-u'],
};

/** A level's round, only the pieces whose files there are. */
export function levelTracks(level: MusicLevel, have: (id: string) => boolean): MusicTrack[] {
  return MUSIC_ORDER[level].filter(have).map((id) => MUSIC_TRACKS[id]);
}

/** ?variant=musicrot=gap|cross: how one piece goes on to the next within a level ('gap' first). */
export function musicMode(search: string): 'gap' | 'cross' {
  let mode: 'gap' | 'cross' = 'gap';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((s) => s.trim());
      if (k === 'musicrot' && (v === 'gap' || v === 'cross')) mode = v;
    }
  }
  return mode;
}

/**
 * ?variant=musicin=settle|early: when the next level's first piece comes in. 'settle' (first) once
 * the level has come all the way in and is there to play; 'early' as soon as it begins to show
 * (the second level: its ground all laid by the line; the third: it begins to come in at the right,
 * or its cloud begins to roll off).
 */
export function musicIn(search: string): 'settle' | 'early' {
  let when: 'settle' | 'early' = 'settle';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'musicin' && (v === 'settle' || v === 'early')) when = v;
    }
  }
  return when;
}

/**
 * ?variant=titlemusic=x1|w2|b: which of the first level's pieces the title (and the first level
 * after it, as the music goes straight on) begins with; x1 first. The round goes on from there.
 */
export function titlePiece(search: string): number {
  let at = 0;
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k !== 'titlemusic') continue;
      const i = MUSIC_ORDER.level1.indexOf(`L1-${v}`);
      if (i >= 0) at = i;
    }
  }
  return at;
}

/**
 * May this page start its sound at once, carried from the last (src/audio/music.ts)? Only when the
 * game itself opened it (a link the game followed: 'navigate', from a page of the same site) a moment
 * after a page that had sound: a reload or a back/forward, or an address typed in (no referrer), asks
 * for a click again, as the browser wants (it warns "The AudioContext was not allowed to start").
 */
export function soundCarried(o: { keptAt: number; now: number; freshMs: number; nav: string | undefined; referrer: string; origin: string }): boolean {
  if (!(o.keptAt > 0 && o.now - o.keptAt < o.freshMs)) return false;
  if (o.nav !== undefined && o.nav !== 'navigate') return false;
  try {
    return o.referrer !== '' && new URL(o.referrer).origin === o.origin;
  } catch {
    return false;
  }
}

/**
 * ?variant=music3=vac|land: when the third level's music begins. 'vac' (first): on the second
 * level's page already, a moment after its super wool cart has come in and switched on, and the
 * third level's page goes on with it. 'land': as before, once the third level has come in.
 */
export function music3(search: string): 'vac' | 'land' {
  let when: 'vac' | 'land' = 'vac';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'music3' && (v === 'vac' || v === 'land')) when = v;
    }
  }
  return when;
}

/** A piece the last page had on, kept for this one to go on with ({ id, at: s into it, t: ms; gain: how loud it was then, 0..1 }). */
export interface MusicResume {
  id: string;
  at: number;
  t: number;
  gain?: number;
}

/**
 * ?variant=musiclink=new|old: from one level's page to the next. 'new' (first): the piece that is on
 * plays on to the page change at its own volume, and the next page goes on with it from where it is
 * by then, not faded out and in again (the first level's piece on the second level's page, under its
 * flock coming in, until the second level's own comes in over it). 'old': as before, the first
 * level's piece faded out as its last card is bought and the second level's coming in once its
 * flock is there; the third level's piece faded out just before the page changes and in again after.
 */
export function musicLink(search: string): 'new' | 'old' {
  let how: 'new' | 'old' = 'new';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'musiclink' && (v === 'new' || v === 'old')) how = v;
    }
  }
  return how;
}

/** The kept piece, if it is fresh (`freshMs`) and one of this page's round; else null. */
export function resumeFor(kept: MusicResume | null, round: readonly string[], now: number, freshMs: number): MusicResume | null {
  if (!kept || typeof kept.id !== 'string' || !Number.isFinite(kept.at) || !Number.isFinite(kept.t)) return null;
  if (now - kept.t >= freshMs || now < kept.t) return null;
  return round.includes(kept.id) ? kept : null;
}

/** Where a kept piece goes on from, s: as far as it has gone since, never past 5 s short of its end. */
export function resumeFrom(kept: MusicResume, now: number, length: number): number {
  return Math.min(Math.max(0, length - 5), Math.max(0, kept.at + (now - kept.t) / 1000));
}

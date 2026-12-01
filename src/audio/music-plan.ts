// The music's plan, apart from any sound (tests/music-plan.test.ts): which of a level's pieces
// plays when, and how loud each is at a moment, on a clock the player keeps (seconds).
//
// - Each level has its own few pieces (MUSIC_ORDER), played one after another and round again.
//   'gap': a piece plays to its own end, then `gap` s of quiet, then the next from its start.
//   'cross': `cross` s before a piece's own fade begins, it fades out over `cross` s while the next
//   fades in over the same time.
// - Nothing plays until the level is ready to play (ready()) and sound is allowed (unlock(), the
//   first click). Whichever comes last brings the first piece in: with the level's fade in when
//   it was the level getting ready, with the unlock fade when it was the click.
// - leave(): the level is being left (the last card bought). Whatever plays fades out from
//   wherever it is, and nothing more starts on this page.

export type MusicLevel = 'level1' | 'level2' | 'level3';
export type MusicMode = 'gap' | 'cross';

export interface MusicTrack {
  id: string;
  /** Where it is quiet for good (its length less the silence at its end), seconds into it. */
  end: number;
  /** Where its own fade out (or closing) begins, seconds into it. */
  own: number;
}

export interface MusicParams {
  mode: MusicMode;
  /** Quiet between two pieces ('gap'), s. */
  gap: number;
  /** One piece over the next ('cross'), s. */
  cross: number;
  /** The level left: what plays fades out over this long, s. */
  leaveFade: number;
  /** The level ready: its first piece fades in over this long, s. */
  readyFade: number;
  /** The first click, the level already ready: the first piece fades in over this long, s. */
  unlockFade: number;
  /** ('gap') After this piece, another quiet (`gap` s) and the next fading in over `fade` s; none: `gap` and no fade. */
  after?(id: string): { gap: number; fade: number } | undefined;
}

export interface MusicVoice {
  /** A number of its own, for the player to tie it to what it plays. */
  key: number;
  id: string;
  /** On the plan's clock. */
  startAt: number;
  fadeIn: number;
  /** When it begins to fade out, and over how long (none: it plays on). */
  outAt: number | null;
  outLen: number;
  /** It has been handed on to the next ('gap' after its end, 'cross' as its fade begins). */
  handed: boolean;
}

export type MusicPhase = 'wait' | 'play' | 'left';

/** 1 -> 0 over p 0..1, equal power. */
export const fadeOutCurve = (p: number): number => Math.cos(Math.min(1, Math.max(0, p)) * (Math.PI / 2));
/** 0 -> 1 over p 0..1, equal power. */
export const fadeInCurve = (p: number): number => Math.sin(Math.min(1, Math.max(0, p)) * (Math.PI / 2));

/** How loud a voice is at `now`, 0..1 (before its level and the volume). */
export function voiceGain(v: MusicVoice, now: number): number {
  if (now < v.startAt) return 0;
  const inn = v.fadeIn > 0 ? fadeInCurve((now - v.startAt) / v.fadeIn) : 1;
  const out = v.outAt === null ? 1 : now < v.outAt ? 1 : v.outLen > 0 ? fadeOutCurve((now - v.outAt) / v.outLen) : 0;
  return inn * out;
}

export interface MusicPlan {
  readonly phase: MusicPhase;
  readonly unlocked: boolean;
  /** What sounds or is about to (a voice fading out included). */
  readonly voices: readonly MusicVoice[];
  /** The piece that is on now or comes next, by its place in the level's order. */
  readonly index: number;
  /** When the next piece starts after a gap (null: none waiting). */
  readonly nextAt: number | null;
  ready(now: number): void;
  unlock(now: number): void;
  /** (`fade`: over this long instead of leaveFade) */
  leave(now: number, fade?: number): void;
  /** On to the next piece now, as at the end of this one (tests and the dev panel). */
  next(now: number): void;
  /**
   * Once a frame. `at(key)`: where that voice is in its piece, s (null: it is not playing yet);
   * `over(key)`: its piece has played to the end.
   */
  step(now: number, at: (key: number) => number | null, over?: (key: number) => boolean): void;
}

export interface MusicPlanOptions {
  /** The place in the order the round begins at (0). */
  first?: number;
  /** Its voices' numbers count on from here (two plans on one page). */
  keyFrom?: number;
  /** After the last piece the round goes on from this place (0: the first again; 1: the first is played once only). */
  loopFrom?: number;
}

export function createMusicPlan(tracks: readonly MusicTrack[], params: () => MusicParams, options: MusicPlanOptions = {}): MusicPlan {
  const first = options.first ?? 0;
  const loopFrom = Math.min(Math.max(0, options.loopFrom ?? 0), Math.max(0, tracks.length - 1));
  let phase: MusicPhase = 'wait';
  let isReady = false;
  let unlocked = false;
  let index = tracks.length > 0 ? ((first % tracks.length) + tracks.length) % tracks.length : 0;
  let nextAt: number | null = null;
  /** How the piece waiting after a gap fades in, s. */
  let nextFade = 0;
  let keys = options.keyFrom ?? 0;
  const voices: MusicVoice[] = [];

  const start = (now: number, fadeIn: number): void => {
    if (tracks.length === 0) return;
    const t = tracks[index % tracks.length];
    voices.push({ key: ++keys, id: t.id, startAt: now, fadeIn: Math.max(0, fadeIn), outAt: null, outLen: 0, handed: false });
  };
  const current = (): MusicVoice | undefined => voices.find((v) => !v.handed);
  const trackOf = (v: MusicVoice): MusicTrack | undefined => tracks.find((t) => t.id === v.id);
  const advance = (): void => {
    index = tracks.length > 0 ? (index + 1 < tracks.length ? index + 1 : loopFrom) : 0;
  };
  const fadeOut = (v: MusicVoice, now: number, len: number): void => {
    // (already fading: whichever is sooner done)
    if (v.outAt !== null && v.outAt <= now) {
      const left = v.outLen > 0 ? 1 - (now - v.outAt) / v.outLen : 0;
      if (left * v.outLen <= len) return;
    }
    // (from how loud it is now, so a fade in cut short does not jump)
    const g = voiceGain(v, now);
    const p = g >= 1 ? 0 : Math.acos(Math.min(1, Math.max(0, g))) / (Math.PI / 2);
    v.fadeIn = 0;
    v.outLen = Math.max(0, len);
    v.outAt = now - p * v.outLen;
  };
  const begin = (now: number, fadeIn: number): void => {
    if (phase !== 'wait' || !isReady || !unlocked) return;
    phase = 'play';
    start(now, fadeIn);
  };
  /** Hand the current piece on: 'gap' once it has ended (or is cut), 'cross' as its fade begins. */
  const handOn = (v: MusicVoice, now: number, cut: boolean): void => {
    const p = params();
    v.handed = true;
    advance();
    if (p.mode === 'cross') {
      fadeOut(v, now, p.cross);
      start(now, p.cross);
    } else {
      // (cut short, by next(): it is faded off quickly first)
      const then = p.after?.(v.id);
      const gap = then?.gap ?? p.gap;
      if (cut) fadeOut(v, now, Math.min(0.5, gap));
      nextAt = now + (cut ? Math.min(0.5, gap) : 0) + gap;
      nextFade = then?.fade ?? 0;
    }
  };

  return {
    get phase() {
      return phase;
    },
    get unlocked() {
      return unlocked;
    },
    get voices() {
      return voices;
    },
    get index() {
      return index;
    },
    get nextAt() {
      return nextAt;
    },
    ready(now) {
      if (isReady) return;
      isReady = true;
      begin(now, params().readyFade);
    },
    unlock(now) {
      if (unlocked) return;
      unlocked = true;
      begin(now, params().unlockFade);
    },
    leave(now, fade) {
      if (phase === 'left') return;
      phase = 'left';
      nextAt = null;
      for (const v of voices) fadeOut(v, now, fade ?? params().leaveFade);
    },
    next(now) {
      if (phase !== 'play') return;
      const v = current();
      if (v) handOn(v, now, true);
      else if (nextAt !== null) nextAt = now;
    },
    step(now, at, over = () => false) {
      // (gone: faded all the way out, or played to its end)
      for (let i = voices.length - 1; i >= 0; i--) {
        const v = voices[i];
        const t = trackOf(v);
        const pos = at(v.key);
        const ended = over(v.key) || (t !== undefined && pos !== null && pos >= t.end);
        if (v.outAt !== null && now >= v.outAt + v.outLen) voices.splice(i, 1);
        else if (ended) {
          if (!v.handed && phase === 'play') handOn(v, now, false);
          voices.splice(i, 1);
        }
      }
      if (phase !== 'play') return;
      const p = params();
      if (p.mode === 'cross') {
        const v = current();
        const t = v && trackOf(v);
        const pos = v ? at(v.key) : null;
        if (v && t && pos !== null && pos >= t.own - p.cross) handOn(v, now, false);
      }
      if (nextAt !== null && now >= nextAt && !current()) {
        nextAt = null;
        start(now, nextFade);
      }
    },
  };
}

// The level music: each level's page plays its own pieces round and round (./music-tracks.ts),
// by the plan in ./music-plan.ts, on Web Audio. A piece's file is read whole and decoded while it
// plays (and the next one's read ahead), so nothing is streamed and a page that changes never
// leaves a file half fetched.
//
// When the level is ready to play: the first level at once (under the title too: the title plays
// the first level's music, and "new game" goes straight on with it; "continue" to a later level
// fades it out as the title's cloud comes over); the second level once the flock from the first has put
// everything down (trans1:beat 'done'), or at once; the third once its cloud is off or its camera
// has come in (src/flow/onward.ts arriving()), or at once. Always only once the last page's frame
// held over this one has gone.
// When the level is left: the first level's last card bought (market:buy 'cloth'), the second's
// belt bought (level2:done), the third's ending begun (ending:beat 'stop'; then music:ending).
// The ending: the third level's music fades out as the line stops and the ending's own piece
// begins music.endDelay s later, once; if the player is still on its numbers when it is over, the
// title's music comes in there (music.endThenGap, endThenFade). "Back to the title" fades out
// whatever plays (music.endLeave); on the title's page the first level's music begins again, or,
// if the title's piece had come in on the numbers, it goes on from where it is now.
//
// Nothing plays before the first click or key press on the page. A page the game opened itself
// from one that had sound (the next level, the title's "continue", back to the title after the
// ending) starts it straight away; a reload waits for a click, as the browser wants.
import type { Ctx } from '../main';
import { arrivalShowing, arriving } from '../flow/onward';
import { rulesHere } from '../levels/rules';
import { HELD_ID } from '../render/hold';
import { whenLoaded } from '../render/loading';
import { titleWanted } from '../title/on';
import { arrivalLaid } from '../trans1/arrive';
import { arrival, trans1Wait } from '../trans1/carry';
import { inFrame, MUSIC_ON_EVENT, onHandOff, onRelease } from '../onepage/api';
import { endLeaveFade } from './end-leave';
import { musicVolume, onMusicVolume } from './levels';
import { soundFiles } from './files';
import { allMix, limiterTrim, musicLimit, musicMix } from './mix';
import { createMusicPlan, fadeOutCurve, voiceGain } from './music-plan';
import type { MusicLevel, MusicParams, MusicPlan, MusicVoice } from './music-plan';
import { ENDING_CHOICE_KEY, ENDING_PIECES, endingChoice, endingTrack, levelTracks, MUSIC_ORDER, MUSIC_TRACKS, music3, musicIn, musicLink, musicMode, resumeFor, resumeFrom, soundCarried, titlePiece } from './music-tracks';
import type { EndingChoice, MusicResume } from './music-tracks';

// Whatever music files are in src/assets/music when the game is built; none is fine.
const FOUND = import.meta.glob<string>('../assets/music/*.{ogg,mp3}', { eager: true, query: '?url', import: 'default' });

/** sessionStorage: this tab's last page had sound allowed (the time it was left, ms). */
export const MUSIC_ALLOWED_KEY = 'music-allowed';
const ALLOWED_FRESH_MS = 120000;
/** sessionStorage: the title's piece as the ending's numbers left it ({ id, at: s into it, t: ms }). */
export const MUSIC_RESUME_KEY = 'music-resume';
const RESUME_FRESH_MS = 30000;
/** Frames of the browser with no model or picture coming in before a piece's file is asked for. */
const MUSIC_LOAD_QUIET = 3;
/** musicpress: the longest this level's piece waits for the next level's to be read before it goes out anyway, s. */
const LEAVE_WAIT_MOST = 3;
/** The next piece is decoded this long before it begins, s. */
const AHEAD = 8;

/**
 * ?variant=musicpress=off: the music changes level as before (the level's piece on to the page
 * change, the next level's once that level is in). On (first): the moment the level's last card is
 * pressed, its piece fades out and the next level's comes in, both over music.pressFade s; the next
 * page goes on with it. Only with ?variant=musiclink=new (the default): musiclink=old is the oldest way.
 */
export function musicPress(search: string): 'on' | 'off' {
  let how: 'on' | 'off' = 'on';
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'musicpress' && (v === 'on' || v === 'off')) how = v;
    }
  }
  return how;
}

export interface MusicState {
  level: MusicLevel | null;
  /** This page is the title (the first level under it). */
  title: boolean;
  mode: 'gap' | 'cross';
  comeIn: 'settle' | 'early';
  phase: MusicPlan['phase'];
  /** Sound allowed on this page (a click, or carried from the last page). */
  unlocked: boolean;
  /** The browser refused to start it: waiting for a click. */
  blocked: boolean;
  hidden: boolean;
  /** The plan's clock, s (it stands while the page is hidden). */
  clock: number;
  /** The volume after every piece (null: no sound yet). */
  master: number | null;
  /** The sound's own state (null: none yet). */
  context: AudioContextState | null;
  /** The pieces of this level's round that have files, in order; the one that is on or next. */
  round: string[];
  index: number;
  nextAt: number | null;
  /** The ending's piece: null on a page with none; 'wait' before the ending, 'soon' the line stopped, 'play' on, 'left' the wind. */
  ending: 'wait' | 'soon' | 'play' | 'left' | null;
  /** `at`: seconds into its piece (null: not heard yet); `gain`: the plan's 0..1; `level`: where its gain is now. */
  playing: { id: string; at: number | null; gain: number; level: number; fadingOut: boolean }[];
  /** Every time something began or was left: [clock, what]. */
  log: [number, string][];
}

export interface MusicTools {
  state(): MusicState;
  /** On to the next piece now, as at the end of this one. */
  next(): void;
  /** The piece that is on jumps to `seconds` (10) before its end. */
  nearEnd(seconds?: number): void;
  /** As the last card bought does it. */
  leave(): void;
  /** The ending's piece chosen (e | d). */
  endingPiece(): EndingChoice;
  /**
   * Choose the ending's piece (kept in this browser): the next ending plays it; if the ending's piece
   * is on now, the other one takes its place from its start.
   */
  setEndingPiece(pick: EndingChoice): void;
}

let tools: MusicTools | null = null;
/** window.__game.music (src/dev/index.ts): null on a page with no level music. */
export function musicTools(): MusicTools | null {
  return tools;
}

const levelOf = (id: string): MusicLevel | null => (id === 'level1' || id === 'level2' || id === 'level3' ? id : null);

export function installMusic(ctx: Ctx): void {
  const level = levelOf(rulesHere().id);
  if (!level) return;
  const { tune, bus } = ctx;
  const probe = typeof Audio === 'function' ? new Audio() : null;
  const opus = probe ? probe.canPlayType('audio/ogg; codecs="opus"') !== '' : false;
  const files = soundFiles(FOUND, opus);
  /** This (third level's) page goes on with the piece the second level's page had begun. */
  let onwardIn = false;
  /** From one level's page to the next, the piece goes on as it was (?variant=musiclink=new, first). */
  const link = musicLink(window.location.search) === 'new';
  /** The level's last card pressed: the next level's music at once (musicPress). */
  const press = link && musicPress(window.location.search) === 'on';
  const round = levelTracks(level, (id) => files.has(id));
  const mode = musicMode(window.location.search);
  const comeIn = musicIn(window.location.search);
  const params = (): MusicParams => ({
    mode,
    gap: tune.get('music.gap'),
    cross: tune.get('music.cross'),
    // (the first level's page goes a moment after its last card: its own, shorter fade)
    // (with the way's short wait, the default, the page can go half a second after the card: shorter still)
    leaveFade: tune.get(level === 'level1' ? (trans1Wait(window.location.search) === 'short' ? 'music.leaveFadeFirstShort' : 'music.leaveFadeFirst') : 'music.leaveFade'),
    // (the third level's page going on with the piece the second's had begun: back in quickly)
    readyFade: tune.get(onwardIn ? (link ? 'music.linkFade' : 'music.onwardResumeFade') : 'music.readyFade'),
    unlockFade: tune.get('music.unlockFade'),
  });
  // (the title is the first level's page: its music is the first level's, from the piece the title begins with)
  const onTitle = level === 'level1' && titleWanted();
  const titleId = MUSIC_ORDER.level1[titlePiece(window.location.search)];
  // (a piece the last page had on, the same piece on from where it is now: back on the title from the
  // ending, where the title's piece had come in already; the third level from the second, whose page
  // had begun the third's piece as its super wool cart switched on)
  let resume: MusicResume | null = null;
  try {
    const kept = sessionStorage.getItem(MUSIC_RESUME_KEY);
    sessionStorage.removeItem(MUSIC_RESUME_KEY);
    if (onTitle || level === 'level3') {
      resume = resumeFor(kept ? (JSON.parse(kept) as MusicResume) : null, round.map((x) => x.id), Date.now(), RESUME_FRESH_MS);
    } else if (level === 'level2' && link) {
      // (the first level's piece, on from where its page left it; with musicpress the second level's
      // own, begun on the first level's page (or frame, in one page) as its "?" was pressed)
      const from = [...MUSIC_ORDER.level1, ...(press ? round.map((t) => t.id) : [])].filter((id) => files.has(id));
      resume = resumeFor(kept ? (JSON.parse(kept) as MusicResume) : null, from, Date.now(), RESUME_FRESH_MS);
    }
  } catch {
    // (from its start)
  }
  // (declared above params(), read by it)
  onwardIn = (level === 'level3' && resume !== null) || (level === 'level2' && resume !== null && round.some((t) => t.id === resume!.id));
  const first = resume && (level !== 'level2' || onwardIn) ? round.findIndex((t) => t.id === resume!.id) : level === 'level1' ? round.findIndex((t) => t.id === titleId) : 0;
  const plan = createMusicPlan(round, params, { first: Math.max(0, first) });
  // (the third level's page: the ending's own piece, once; then the title's music comes in on the
  // ending's numbers, the first level's round from the title's piece on)
  const titleRound = MUSIC_ORDER.level1.map((_, i, all) => all[(i + MUSIC_ORDER.level1.indexOf(titleId)) % all.length]).filter((id) => files.has(id));
  // (which ending piece: ?variant=endmusic=e|d, else what the third level's dev panel kept, else d)
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(ENDING_CHOICE_KEY);
  } catch {
    // (e)
  }
  let endChoice: EndingChoice = endingChoice(window.location.search, kept);
  let endId = ENDING_PIECES[endChoice];
  /** Each new ending plan its own voice keys (a piece changed while on: the old one's sound goes). */
  let endPlans = 0;
  const makeEnding = (): MusicPlan | null => {
    const endTrack = level === 'level3' ? endingTrack(endChoice, (id) => files.has(id)) : null;
    if (!endTrack) return null;
    const endTracks = [endTrack, ...titleRound.map((id) => MUSIC_TRACKS[id])];
    return createMusicPlan(
      endTracks,
      () => ({
        mode: 'gap',
        gap: tune.get('music.gap'),
        // (the ending's piece over: the title's comes in after its own way)
        after: (id) => (id === endId ? { gap: tune.get('music.endThenGap'), fade: tune.get('music.endThenFade') } : undefined),
        cross: 1,
        leaveFade: tune.get('music.endLeave'),
        readyFade: 0,
        unlockFade: 0,
      }),
      { keyFrom: 1_000_000 * ++endPlans, loopFrom: 1 },
    );
  };
  let ending: MusicPlan | null = makeEnding();
  /** When the ending's piece begins (plan clock), once the line has stopped. */
  let endAt: number | null = null;
  // (the second level's page: the third level's music begins on it a moment after the super wool
  // cart has switched on, ?variant=music3=vac; the third level's page goes on with it)
  const l3Round = level === 'level2' && music3(window.location.search) === 'vac' ? levelTracks('level3', (id) => files.has(id)) : [];
  let onward: MusicPlan | null = null;
  /** musicpress: the next level's first piece, read ahead once the last card shows (kept decoded till it plays). */
  let pressAhead: string | null = null;
  /** musicpress, the next level's piece not decoded yet when the card was pressed: this level's goes out over this fade once that one is on (plan clock of the press too). */
  let leaveWhenOn: { fade: number; asked: number } | null = null;
  /** When the third level's piece begins here (plan clock), once the cart has switched on. */
  let onwardAt: number | null = null;
  /** When it fades out, just before the page changes (plan clock). */
  let onwardOutAt: number | null = null;
  /** Where the third level's piece was last heard (faded out by the time the page changes). */
  let onwardLast: MusicResume | null = null;
  const onwardOut = (fade: number): void => {
    if (!onward || onward.phase === 'left') return;
    onward.leave(clock(), fade);
    note('third level\'s piece out');
    sync();
  };
  // (the second level's page, from the first's: the first level's piece goes on here, under the flock
  // coming in, till the second level's own comes in over it, the one fading out as the other fades in)
  const inherit: MusicPlan | null =
    level === 'level2' && resume && !onwardIn
      ? createMusicPlan([MUSIC_TRACKS[resume.id]], () => ({ ...params(), readyFade: tune.get('music.linkFade'), unlockFade: tune.get('music.linkFade') }), { keyFrom: 3_000_000 })
      : null;
  inherit?.ready(0);
  /** The first level's page: its piece is to go on on the next page (its last card bought). */
  let handing = false;
  /** Where the piece that is on was last heard (the first level's page, handing on). */
  let handLast: MusicResume | null = null;
  const allVoices = (): MusicVoice[] => [...plan.voices, ...(ending?.voices ?? []), ...(onward?.voices ?? []), ...(inherit?.voices ?? [])];
  const log: [number, string][] = [];
  const note = (what: string): void => {
    log.push([Math.round(clock() * 100) / 100, what]);
    if (log.length > 40) log.shift();
  };

  // ----- one page (src/onepage/api.ts): the next level's frame is built while this one still plays,
  // so where a page ended its piece as it went, this frame's goes on till the next frame's copy of it
  // is heard (each fading over the other in the same moment it rises), then the frame is let go.
  // The next frame says so on the shell's window; nothing of this without ?variant=onepage=on.
  const framed = inFrame();
  let listening: ((e: Event) => void) | null = null;
  const stopListening = (): void => {
    if (!listening) return;
    try {
      window.parent.removeEventListener(MUSIC_ON_EVENT, listening);
    } catch {
      // (no shell)
    }
    listening = null;
  };
  /** This frame has written its piece for the next: out as soon as the next frame's copy is heard. */
  const handedOn = (): void => {
    if (!framed || listening) return;
    const heard = (e: Event): void => {
      stopListening();
      if (!actx || !master) return;
      const fade = Math.max(0.005, (e as CustomEvent<{ fade?: number }>).detail?.fade ?? 0.05);
      master.gain.cancelScheduledValues(actx.currentTime);
      master.gain.setValueAtTime(master.gain.value, actx.currentTime);
      master.gain.linearRampToValueAtTime(0, actx.currentTime + fade);
      tookAway = true;
      note('handed over');
    };
    listening = heard;
    try {
      window.parent.addEventListener(MUSIC_ON_EVENT, heard);
    } catch {
      listening = null;
    }
  };
  /** This frame's copy of the last frame's piece is heard now, rising over `fade` seconds. */
  const tookOver = (fade: number): void => {
    if (!framed) return;
    try {
      window.parent.dispatchEvent(new CustomEvent(MUSIC_ON_EVENT, { detail: { fade } }));
    } catch {
      // (no shell)
    }
  };
  /** Faded out for the next frame: the master is not turned back up. */
  let tookAway = false;

  // ----- the sound: one context, made on the first click (or at once, carried from the last page)
  let actx: AudioContext | null = null;
  let master: GainNode | null = null;
  /** The plan's clock before there is a context (the page's frames), and what is added to the context's after. */
  let early = 0;
  let base = 0;
  const clock = (): number => (actx ? actx.currentTime + base : early);
  let hidden = document.visibilityState === 'hidden';
  const running = (): boolean => actx !== null && actx.state === 'running';
  const volume = (): number => Math.max(0, tune.get('music.volume')) * musicVolume() * musicMix(tune.get('mix.music')) * allMix(tune.get('mix.all'));
  const open = (): void => {
    if (actx) {
      if (actx.state === 'suspended' && !hidden) void actx.resume().catch(() => undefined);
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      actx = new Ctor();
    } catch {
      return;
    }
    base = early - actx.currentTime;
    master = actx.createGain();
    master.gain.value = volume();
    // (in the new mix a limiter in front of the output, as the sounds have: the two together never clip)
    const limit = musicLimit(tune.get('mix.musicLimit'));
    if (limit === null) master.connect(actx.destination);
    else {
      const limiter = actx.createDynamicsCompressor();
      limiter.threshold.value = limit;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      // (the compressor's own lift taken off again: the limiter only ever turns down)
      const after = actx.createGain();
      after.gain.value = limiterTrim(limit);
      master.connect(limiter).connect(after).connect(actx.destination);
    }
    if (!hidden) void actx.resume().catch(() => undefined);
  };

  // ----- the files: read whole when wanted (one format: the next only if that one is missing or
  // will not decode; none before this page's models and pictures are in), kept decoded only while
  // it plays or is next
  const visualsIn = whenLoaded(MUSIC_LOAD_QUIET);
  const fetchBytes = (url: string, now = false): Promise<ArrayBuffer | null> =>
    (now ? Promise.resolve() : visualsIn).then(() =>
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    );
  /** The piece the last page had on (the browser has its file already): not held back for the models. */
  const urgent = link && resume ? resume.id : null;
  /** The first format's bytes there are, once asked for, and which of the addresses they are. */
  const bytes = new Map<string, Promise<{ data: ArrayBuffer; at: number } | null>>();
  const bytesOf = (id: string): Promise<{ data: ArrayBuffer; at: number } | null> => {
    let p = bytes.get(id);
    if (!p) {
      p = (async () => {
        const list = files.get(id) ?? [];
        for (let at = 0; at < list.length; at++) {
          const data = await fetchBytes(list[at], id === urgent);
          if (data) return { data, at };
        }
        return null;
      })();
      bytes.set(id, p);
    }
    return p;
  };
  const decoded = new Map<string, AudioBuffer | null>();
  const decoding = new Set<string>();
  const decode = (id: string): void => {
    if (!actx || decoded.has(id) || decoding.has(id)) return;
    const c = actx;
    decoding.add(id);
    void bytesOf(id).then(async (got) => {
      let buffer: AudioBuffer | null = null;
      const list = files.get(id) ?? [];
      for (let at = got?.at ?? list.length; at < list.length; at++) {
        const data = got && at === got.at ? got.data : await fetchBytes(list[at], id === urgent);
        if (!data) continue;
        try {
          buffer = await c.decodeAudioData(data.slice(0));
          break;
        } catch {
          // (the next format)
        }
      }
      decoding.delete(id);
      decoded.set(id, buffer);
      // (the last page's piece: on as soon as it can be, not on the next frame, which may come late
      // on a page that is still building)
      if (id === urgent) sync();
    });
  };
  const nextOf = (id: string): string | null => {
    const at = round.findIndex((t) => t.id === id);
    return at >= 0 && round.length > 1 ? round[(at + 1) % round.length].id : null;
  };

  // ----- one source for each voice of the plan
  /** `out`: the fade out laid down on it (its plan outAt). */
  // (`el`: the last page's piece going on, played from its file as it comes rather than decoded whole
  // first, which can take seconds on a page that is still building; `waiting`: not heard yet)
  const voices = new Map<number, { source: AudioBufferSourceNode | MediaElementAudioSourceNode; el?: HTMLAudioElement; waiting?: boolean; level: GainNode; began: number; length: number; out: number | null }>();
  /** The last page's piece as it was kept (for the decoded way, if playing it from its file will not start). */
  const resumeKept = resume;
  /** Pieces that would not play from their file. */
  const streamFailed = new Set<string>();
  const stopVoice = (has: { source: AudioBufferSourceNode | MediaElementAudioSourceNode; el?: HTMLAudioElement; level: GainNode }): void => {
    if (has.el) {
      has.el.pause();
      has.el.removeAttribute('src');
      has.el.load();
    } else {
      try {
        (has.source as AudioBufferSourceNode).stop();
      } catch {
        // (it had ended)
      }
    }
    has.source.disconnect();
    has.level.disconnect();
  };
  /** The last page's piece, on from its file where it is now (false: it cannot be). */
  const stream = (v: MusicVoice): boolean => {
    const url = (files.get(v.id) ?? [])[0];
    // (only from one level's page to the next: the title's page from the ending's is left as it was)
    if (!link || level === 'level1' || !resume || resume.id !== v.id || streamFailed.has(v.id) || !url || !actx || !master || typeof Audio !== 'function') return false;
    const c = actx;
    const el = new Audio();
    el.preload = 'auto';
    el.src = url;
    const length = MUSIC_TRACKS[v.id].end + 0.5;
    const from = resumeFrom(resume, Date.now(), length);
    el.currentTime = from;
    let source: MediaElementAudioSourceNode;
    try {
      source = c.createMediaElementSource(el);
    } catch {
      streamFailed.add(v.id);
      return false;
    }
    const gain = c.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(master);
    const has = { source, el, waiting: true, level: gain, began: 0, length, out: null as number | null };
    voices.set(v.key, has);
    const kept = resume;
    resume = null;
    note(`resume ${v.id} ${from.toFixed(1)}`);
    let caught = false;
    el.addEventListener('playing', function heard() {
      if (!has.waiting || actx !== c) return;
      // (starting took a moment: once, still unheard, on to where it is by now)
      const want = resumeFrom(kept, Date.now(), length);
      if (!caught && want - el.currentTime > 0.1) {
        caught = true;
        el.currentTime = want + 0.03;
        el.addEventListener('seeked', heard, { once: true });
        return;
      }
      el.removeEventListener('playing', heard);
      begin();
    });
    const begin = (): void => {
      if (!has.waiting || actx !== c) return;
      has.waiting = false;
      v.startAt = clock();
      // (back in on the sound's own clock, however late this page's frames come)
      const lead = Math.max(0.005, v.fadeIn);
      gain.gain.cancelScheduledValues(c.currentTime);
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(voiceGain(v, clock() + lead), c.currentTime + lead);
      note(`start ${v.id}`);
      tookOver(lead);
    };
    el.play().catch(() => {
      // (not allowed or not playable: the decoded way, from where it is by then)
      streamFailed.add(v.id);
      if (voices.get(v.key) === has) {
        stopVoice(has);
        voices.delete(v.key);
      }
      resume = resumeKept;
      note(`stream ${v.id} refused`);
      sync();
    });
    return true;
  };
  const sync = (): void => {
    const live = new Set<number>();
    const keep = new Set<string>();
    // (the ending's piece stays decoded while the ending is on: it comes round again)
    if (endAt !== null || (ending && ending.phase === 'play')) keep.add(endId);
    // (the third level's piece decoded while it is about to begin on the second level's page)
    if (onwardAt !== null) keep.add(l3Round[0].id);
    if (pressAhead) keep.add(pressAhead);
    if ((onwardIn || inherit) && resume) keep.add(resume.id);
    for (const v of allVoices()) {
      live.add(v.key);
      keep.add(v.id);
      let has = voices.get(v.key);
      if (!has) {
        // (not heard yet: its fade in waits for it)
        if (v.outAt === null) v.startAt = clock();
        if (!actx || !master || !running()) continue;
        if (stream(v)) continue;
        const buffer = decoded.get(v.id);
        if (buffer === undefined) {
          decode(v.id);
          continue;
        }
        if (buffer === null) continue;
        const source = actx.createBufferSource();
        source.buffer = buffer;
        const level = actx.createGain();
        level.gain.value = 0;
        source.connect(level).connect(master);
        // (the piece the ending's numbers had on: on from where it is now)
        let from = 0;
        if (resume && resume.id === v.id) {
          from = resumeFrom(resume, Date.now(), buffer.duration);
          resume = null;
          note(`resume ${v.id} ${from.toFixed(1)}`);
        }
        source.start(0, from);
        has = { source, level, began: actx.currentTime - from, length: buffer.duration, out: null };
        voices.set(v.key, has);
        v.startAt = clock();
        // (going on with the last page's piece: back in on the sound's own clock, however late this
        // page's frames come while it is still building)
        if (from > 0 && link && !onTitle) {
          const lead = Math.max(0.005, v.fadeIn);
          level.gain.setValueAtTime(0, actx.currentTime);
          level.gain.linearRampToValueAtTime(voiceGain(v, clock() + lead), actx.currentTime + lead);
          tookOver(lead);
        }
        note(`start ${v.id}`);
        // (the next of the round read ahead, decoded when it is wanted)
        const next = nextOf(v.id);
        if (next) void bytesOf(next);
      }
      if (actx) {
        if (v.outAt === null) {
          // (not heard yet: its fade in waits for it)
          if (has.waiting) v.startAt = clock();
          else has.level.gain.setTargetAtTime(voiceGain(v, clock()), actx.currentTime, 0.015);
        }
        else if (has.out !== v.outAt) {
          // (a fade out is laid down on the sound's own clock all at once: it goes on however
          // busy the page is, as when it keeps its last frame for the next)
          has.out = v.outAt;
          const now = actx.currentTime;
          const left = v.outAt + v.outLen - clock();
          const g = voiceGain(v, clock());
          has.level.gain.cancelScheduledValues(now);
          if (left > 0.02 && g > 0) {
            const curve = new Float32Array(32);
            const from = Math.max(0, clock() - v.outAt) / Math.max(1e-6, v.outLen);
            for (let i = 0; i < curve.length; i++) curve[i] = fadeOutCurve(from + ((1 - from) * i) / (curve.length - 1));
            has.level.gain.setValueCurveAtTime(curve, now, left);
          } else has.level.gain.setValueAtTime(0, now);
        }
      }
      // (the next piece decoded a little before it is wanted, so it comes in on time)
      const pos = at(v.key);
      const t = MUSIC_TRACKS[v.id];
      const next = nextOf(v.id);
      if (next && v.outAt === null && pos !== null && t && pos >= (mode === 'cross' ? t.own - params().cross : t.end) - AHEAD) {
        keep.add(next);
        decode(next);
      }
    }
    for (const [key, has] of voices) {
      if (live.has(key)) continue;
      stopVoice(has);
      voices.delete(key);
    }
    // (decoded pieces are big: only those that play are kept)
    for (const id of [...decoded.keys()]) if (!keep.has(id)) decoded.delete(id);
    if (master && actx && !tookAway) master.gain.setTargetAtTime(volume(), actx.currentTime, 0.015);
  };

  const at = (key: number): number | null => {
    const has = voices.get(key);
    if (has?.el) return has.waiting ? null : has.el.currentTime;
    return has && actx ? actx.currentTime - has.began : null;
  };
  const over = (key: number): boolean => {
    const has = voices.get(key);
    if (has?.el) return has.el.ended;
    return has !== undefined && actx !== null && actx.currentTime - has.began >= has.length;
  };

  // ----- sound allowed
  let blocked = false;
  const unlock = (): void => {
    const was = blocked;
    open();
    if (!plan.unlocked) {
      plan.unlock(clock());
      note('unlocked');
    }
    if (onward && !onward.unlocked) onward.unlock(clock());
    if (inherit && !inherit.unlocked) inherit.unlock(clock());
    if (was) {
      // (refused before: what was waiting fades in as a click brings it)
      blocked = false;
      for (const v of plan.voices) if (!voices.has(v.key)) v.fadeIn = tune.get('music.unlockFade');
      note('unlocked again');
    }
    if (plan.phase === 'play' && round.length > 0) void bytesOf(round[plan.index % round.length].id);
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(type, unlock, { capture: true, passive: true });
  let carried = false;
  try {
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    carried = soundCarried({
      keptAt: Number(sessionStorage.getItem(MUSIC_ALLOWED_KEY)),
      now: Date.now(),
      freshMs: ALLOWED_FRESH_MS,
      nav: nav?.type,
      referrer: document.referrer,
      origin: window.location.origin,
    });
    sessionStorage.removeItem(MUSIC_ALLOWED_KEY);
  } catch {
    // (no sessionStorage: a click here)
  }
  if (carried && round.length > 0) {
    // (the last page had sound: try now; a browser that does not allow it leaves the context
    // waiting, and the first click here starts it)
    open();
    plan.unlock(clock());
    void bytesOf(round[0].id);
    // (going on with the last page's piece: decoded while the page is still opening)
    if ((onwardIn || inherit) && resume && !link) decode(resume.id);
    inherit?.unlock(clock());
    note('carried');
  }
  /**
   * The game itself is about to open another page (the next level, the title's "continue", the
   * ending's way back to the title): sound may go on there without another click. Not on a reload
   * or an address typed in: there the browser asks for a click again.
   */
  const carry = (): void => {
    try {
      if (running()) sessionStorage.setItem(MUSIC_ALLOWED_KEY, String(Date.now()));
    } catch {
      // (nothing kept: a click on the next page)
    }
  };

  // ----- the level ready, and left
  let readyWhen: () => boolean = () => true;
  let decided = false;
  let wasReady = false;
  const decide = (): void => {
    decided = true;
    let gotThere = true;
    if (onTitle) {
      // (the title plays the first level's music from the start, and "new game" goes on with it:
      // only "continue" to a later level fades it out, as the title's cloud comes over)
      bus.on('title:start', () => {
        if (document.querySelector('canvas.title-out-cloud')) {
          leave(tune.get('music.continueFade'));
          note('continue');
        }
      });
    } else if (level === 'level2' && arrival()) {
      gotThere = false;
      bus.on('trans1:beat', ({ what }) => {
        if (what === 'done') gotThere = true;
      });
    }
    const early = comeIn === 'early';
    // (the piece the second level's page had on: on at once, under the cloud or the camera coming in)
    if (onwardIn) {
      readyWhen = () => true;
      return;
    }
    readyWhen = () =>
      (gotThere || (early && arrivalLaid())) && (!arriving() || (early && arrivalShowing())) && !document.getElementById(HELD_ID);
  };
  const leave = (fade?: number): void => {
    if (plan.phase === 'left') return;
    carry();
    plan.leave(clock(), fade);
    note('leave');
    sync();
  };
  // (the third level's page going on with the second's piece: ready at once, so it is on as soon as it
  // is decoded)
  if (link && onwardIn && plan.unlocked) {
    wasReady = true;
    plan.ready(clock());
    note('ready');
  }
  // (the first level's last card bought: the piece goes on on the second level's page)
  const handOn = (): void => {
    if (handing || plan.phase === 'left') return;
    handing = true;
    carry();
    note('hand on');
  };
  // (musicpress: the level's last card pressed, its piece fades out and the next level's first comes in
  // here at once, both over music.pressFade s; the next page (in one page: the next frame) goes on with
  // it from where it is. Read ahead once that card shows, so it can come in at once.)
  const nextRound = !press ? [] : level === 'level1' ? levelTracks('level2', (id) => files.has(id)) : l3Round;
  const lastCard = level === 'level1' ? 'cloth' : 'belt';
  const pressOn = (): void => {
    if (onward || nextRound.length === 0) return;
    const fade = tune.get('music.pressFade');
    onward = createMusicPlan(nextRound, () => ({ ...params(), readyFade: fade, unlockFade: fade }), { keyFrom: 2_000_000 });
    if (plan.unlocked) onward.unlock(clock());
    onward.ready(clock());
    decode(nextRound[0].id);
    note('next level\'s piece');
    sync();
  };
  /** This level's music out (and the piece it took over from the level before). */
  const goOut = (fade?: number): void => {
    leave(fade);
    if (inherit && inherit.phase !== 'left') inherit.leave(clock(), fade);
  };
  /** musicpress: out over pressFade as the next level's comes in: at once if it can, else once it is on (it was not read yet). */
  const outAsNextComes = (): void => {
    const fade = tune.get('music.pressFade');
    if (nextRound.length === 0 || decoded.get(nextRound[0].id)) return goOut(fade);
    // (meanwhile this level's piece is the one to go on with, should the page go first)
    handing = true;
    leaveWhenOn = { fade, asked: clock() };
    note('out once the next is on');
  };
  if (nextRound.length > 0) {
    const onCard = ({ id }: { id: string }): void => {
      if (id !== lastCard) return;
      pressAhead = nextRound[0].id;
      decode(pressAhead);
    };
    bus.on('market:show', onCard);
    bus.on('market:ready', onCard);
  }
  if (level === 'level1') {
    const pressed = (): void => {
      if (press) {
        pressOn();
        outAsNextComes();
      } else if (link) handOn();
      else leave();
    };
    bus.on('market:buy', ({ thing }) => {
      if (thing === 'cloth') pressed();
    });
    bus.on('level1:done', pressed);
    if (link) {
      // (once: in a frame the shell asks first, and taking the frame out is a pagehide too, after the
      // next frame has read and cleared what was written)
      let handed = false;
      const handNow = (): void => {
        // (musicpress: the second level's piece, begun here)
        // (or this level's own, if that had not begun by then)
        const last = onwardLast ?? (handing ? handLast : null);
        if (handed || !last) return;
        handed = true;
        try {
          sessionStorage.setItem(MUSIC_RESUME_KEY, JSON.stringify(last));
        } catch {
          // (the second level's page begins its own once its flock is there)
        }
        carry();
        handedOn();
      };
      window.addEventListener('pagehide', handNow);
      // (one page: the next level's frame takes it over before this one goes)
      if (framed) onHandOff(handNow);
    }
  }
  if (level === 'level2')
    bus.on('level2:done', () => {
      if (!press) return goOut();
      pressOn();
      outAsNextComes();
    });
  if (l3Round.length > 0) {
    bus.on('level2:outBeat', ({ beat }) => {
      note(`cart ${beat}`);
      // (the page changes a known time after these: the piece fades out to end there)
      const until = beat === 'gone' ? tune.get('trans2.goneWait') + tune.get('trans2.panOut') : beat === 'sneeze' ? tune.get('trans2.camEndTime') : null;
      // (or, going on as it is: on at its own volume to the page change)
      if (until !== null && !link) onwardOutAt = clock() + Math.max(0, until - tune.get('music.onwardOutFade'));
      if (beat !== 'on' || onward || onwardAt !== null) return;
      onwardAt = clock() + tune.get('music.onwardAfter');
      note('cart on');
      // (decoded now, so it comes in on time)
      decode(l3Round[0].id);
    });
    // (the page changes: the third level's goes on with the piece from where it is then)
    // (and if the page goes before that: out as quickly as it can)
    if (!link) bus.on('level2:out', () => onwardOut(0.1));
    let handed = false;
    const handNow = (): void => {
      if (handed || !onwardLast) return;
      handed = true;
      try {
        sessionStorage.setItem(MUSIC_RESUME_KEY, JSON.stringify(onwardLast));
      } catch {
        // (the third level's page begins it again)
      }
      carry();
      handedOn();
    };
    window.addEventListener('pagehide', handNow);
    if (framed) onHandOff(handNow);
  }
  if (level === 'level3') {
    bus.on('ending:beat', ({ beat }) => {
      if (beat === 'stop' && plan.phase !== 'left') {
        leave();
        note('ending');
        if (ending) {
          endAt = clock() + tune.get('music.endDelay');
          decode(endId);
        }
        bus.emit('music:ending', { fade: params().leaveFade, delay: tune.get('music.endDelay') });
      }
      // ("back to the title": the wind; the title's page has sound without another click)
      if (beat === 'wind') {
        endAt = null;
        // (the title's piece on already: the title's page goes on with it from where it is then)
        const on = ending?.voices.find((v) => v.id !== endId && v.outAt === null);
        const pos = on ? at(on.key) : null;
        if (on && pos !== null) {
          try {
            sessionStorage.setItem(MUSIC_RESUME_KEY, JSON.stringify({ id: on.id, at: pos, t: Date.now() }));
          } catch {
            // (from its start)
          }
        }
        ending?.leave(clock(), endLeaveFade(window.location.search, tune));
        carry();
        note('wind');
      }
    });
  }

  // ----- hidden: everything stands, the clock too
  document.addEventListener('visibilitychange', () => {
    hidden = document.visibilityState === 'hidden';
    if (!actx) return;
    if (hidden) void actx.suspend().catch(() => undefined);
    else if (!blocked) void actx.resume().catch(() => undefined);
    // (a piece played from its file stands with the rest)
    for (const has of voices.values()) {
      if (!has.el || has.waiting) continue;
      if (hidden) has.el.pause();
      else void has.el.play().catch(() => undefined);
    }
  });

  onMusicVolume(() => sync());

  // ----- the page is gone (after what is kept for the next page above): the decoded pieces (a
  // whole piece is some 60 MB) and the context let go at once, not when the old page is collected.
  // Not when the browser keeps the page to come back to (persisted): it may play again.
  const letGo = (): void => {
    stopListening();
    if (!actx) return;
    const c = actx;
    // (whatever still sounds goes down in a few ms rather than at once)
    master?.gain.setTargetAtTime(0, c.currentTime, 0.004);
    for (const has of voices.values()) has.el?.pause();
    voices.clear();
    decoded.clear();
    bytes.clear();
    actx = null;
    master = null;
    void c.close().catch(() => undefined);
  };
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) letGo();
  });
  // (one page: the same when the shell lets this frame go, a moment before it is taken out)
  if (framed) onRelease(letGo);

  // ----- once a frame (the music goes on under the menu: the page's own frames, not the game's clock)
  let last = performance.now();
  const frame = (): void => {
    const now = performance.now();
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (!hidden) {
      if (!actx) early += dt;
      // (a context that would not start: waiting for a click)
      blocked = actx !== null && actx.state === 'suspended' && allVoices().length > 0 && !voices.size;
      if (!decided) decide();
      else if (!wasReady && readyWhen()) {
        wasReady = true;
        plan.ready(clock());
        note('ready');
      }
      if (inherit) {
        // (the second level's own heard: the first level's piece goes as it comes in, over the same time)
        if (inherit.phase !== 'left' && plan.voices.some((v) => voices.has(v.key))) {
          inherit.leave(clock(), params().readyFade);
          note('first level\'s piece out');
        }
        inherit.step(clock(), at, over);
        // (played to its end before the second level's came in: not again)
        if (inherit.phase === 'play' && inherit.voices.length === 0 && inherit.nextAt !== null) inherit.leave(clock());
      }
      plan.step(clock(), at, over);
      if (ending && endAt !== null && clock() >= endAt) {
        endAt = null;
        ending.unlock(clock());
        ending.ready(clock());
        note('ending piece');
      }
      ending?.step(clock(), at, over);
      if (onwardAt !== null && clock() >= onwardAt) {
        onwardAt = null;
        onward = createMusicPlan(
          l3Round,
          () => ({ ...params(), readyFade: tune.get('music.onwardFade'), unlockFade: tune.get('music.onwardFade') }),
          { keyFrom: 2_000_000 },
        );
        if (plan.unlocked) onward.unlock(clock());
        onward.ready(clock());
        note('third level\'s piece');
      }
      if (onwardOutAt !== null && clock() >= onwardOutAt) {
        onwardOutAt = null;
        onwardOut(tune.get('music.onwardOutFade'));
      }
      onward?.step(clock(), at, over);
      // (musicpress: the next level's piece on now, or waited for long enough: this level's out)
      if (leaveWhenOn && (onward?.voices.some((v) => voices.has(v.key)) || clock() - leaveWhenOn.asked > LEAVE_WAIT_MOST)) {
        const { fade } = leaveWhenOn;
        leaveWhenOn = null;
        goOut(fade);
      }
      const heard = onward?.voices[onward.voices.length - 1];
      const pos = heard ? at(heard.key) : null;
      if (heard && pos !== null) onwardLast = { id: heard.id, at: pos, t: Date.now(), gain: voices.get(heard.key)?.level.gain.value };
      if (handing) {
        const v = plan.voices.find((x) => x.outAt === null);
        const p = v ? at(v.key) : null;
        if (v && p !== null) handLast = { id: v.id, at: p, t: Date.now(), gain: voices.get(v.key)?.level.gain.value };
      }
      sync();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  tools = {
    state: () => ({
      level,
      title: onTitle,
      mode,
      comeIn,
      phase: plan.phase,
      unlocked: plan.unlocked,
      blocked,
      hidden,
      clock: clock(),
      // (the volume after every piece, and the sound's own state: what a frame handing over does to it)
      master: master ? master.gain.value : null,
      context: actx ? actx.state : null,
      round: round.map((t) => t.id),
      index: plan.index,
      nextAt: plan.nextAt,
      ending: ending ? (endAt !== null ? 'soon' : ending.phase) : null,
      playing: allVoices().map((v) => ({
        id: v.id,
        at: at(v.key),
        gain: voiceGain(v, clock()),
        level: voices.get(v.key)?.level.gain.value ?? 0,
        fadingOut: v.outAt !== null,
      })),
      log: log.slice(),
    }),
    next: () => {
      plan.next(clock());
      note('next');
      sync();
    },
    nearEnd: (seconds = 10) => {
      // (the piece that is on, again from there: a new source at that point)
      const v = allVoices().find((x) => x.outAt === null);
      const has = v && voices.get(v.key);
      if (!v || !has || !actx || !master) return;
      const from = Math.max(0, MUSIC_TRACKS[v.id].end - seconds);
      // (playing from its file: it jumps there)
      if (has.el) {
        has.el.currentTime = from;
        note(`near end ${v.id}`);
        return;
      }
      const was = has.source as AudioBufferSourceNode;
      const source = actx.createBufferSource();
      source.buffer = was.buffer;
      source.connect(has.level);
      was.stop();
      was.disconnect();
      source.start(0, from);
      has.source = source;
      has.began = actx.currentTime - from;
      note(`near end ${v.id}`);
    },
    leave: () => leave(),
    endingPiece: () => endChoice,
    setEndingPiece: (pick) => {
      try {
        localStorage.setItem(ENDING_CHOICE_KEY, pick);
      } catch {
        // (this page only)
      }
      if (pick === endChoice) return;
      endChoice = pick;
      const was = endId;
      endId = ENDING_PIECES[pick];
      // (the ending's piece on now: the other from its start; its numbers' title piece on already: left be)
      const onNow = ending?.voices.some((v) => v.id === was && v.outAt === null) ?? false;
      const titleOn = ending?.voices.some((v) => v.id !== was && v.outAt === null) ?? false;
      if (titleOn || ending?.phase === 'left') {
        note(`ending piece ${endId} (next time)`);
        return;
      }
      ending = makeEnding();
      if (onNow && ending) {
        ending.unlock(clock());
        ending.ready(clock());
      } else if (endAt !== null && ending) decode(endId);
      note(`ending piece ${endId}`);
      sync();
    },
  };
}

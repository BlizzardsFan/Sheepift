// A very small sound player on Web Audio: play(id, { pitch, volume, delay, loop }), stop(id). Nothing sounds
// until the first click or key press (browsers do not allow it sooner). An id with no file is
// skipped without a word, so the game runs the same with or without its sound files.
import { keptOut, pickTake, takesOf } from './files';
import { inFrame, onHoldRelease, onRelease } from '../onepage/api';

export interface PlayOptions {
  /** Playback speed: 1 = as recorded. */
  pitch?: number;
  /** On top of the sound's own level. */
  volume?: number;
  /** Seconds from now. */
  delay?: number;
  /** Round and round, until stop(id) or for this many seconds; its speed glides to `glide` on the way. */
  loop?: number;
  glide?: number;
}

/** A loop that goes on until stopped: how loud and how fast it is now (changes glide there). */
export interface HoldOptions {
  pitch?: number;
  volume?: number;
  /** Seconds to get to a new level or speed. */
  ease?: number;
}

export interface PlayerDeps {
  /** name -> addresses to try in order (src/audio/files.ts). */
  files: ReadonlyMap<string, readonly string[]>;
  /** Level of one file, by its name. */
  gain(name: string): number;
  /** Everything, times this. Read on every play, and on refresh(). */
  volume(): number;
  /**
   * When and in what order the files are read (src/audio/load-plan.ts; `list` is called once `begin` has
   * come, so working it out is not part of building the page): `first` once `begin` has
   * come, then `then` once those are in and `more` has come, `atOnce` at a time; any other file only
   * when it is asked for. Each file in one format only: the first of its addresses, the next only if
   * that one is missing or will not decode. Without it every file is read at once.
   */
  load?: { list(): { first: readonly string[]; then: readonly string[] }; begin: Promise<unknown>; more: Promise<unknown>; atOnce: number };
  /** Where the limiter in front of the output starts, dB (read once, as the sound starts; -3 without it). */
  limit?(): number;
  /** A level after the limiter (1, or none: nothing there). */
  trim?(): number;
}

export interface Player {
  play(id: string, options?: PlayOptions): void;
  /**
   * Keep this sound going round and round: started if it is not going, else eased to the new level
   * and speed. It goes on until stop(id).
   */
  hold(id: string, options?: HoldOptions): void;
  /** Is this sound held now? */
  holding(id: string): boolean;
  /** Fade out whatever plays, or is about to play, of this sound (over `fade` seconds; a moment by default). */
  stop(id: string, fade?: number): void;
  /**
   * Fade out everything this page plays or is about to (the loops held round and what plays once
   * alike) over `fade` seconds, and stop it; what is asked for after this plays as ever.
   */
  quiet(fade: number): void;
  /** Are there files for this sound (read or not)? */
  has(id: string): boolean;
  /** Its takes: the files that can stand for it. */
  takes(id: string): string[];
  /** The volume is another: what plays follows at once. */
  refresh(): void;
  /** How long this sound is (the longest of its takes), seconds; undefined while its file is not read. */
  seconds(id: string): number | undefined;
  /** Call from a click or key press: from then on sounds play. */
  unlock(): void;
  readonly unlocked: boolean;
  /** Names of the files that are ready to play. */
  readonly loaded: readonly string[];
  /** Names of the files asked for from the server so far, in that order. */
  readonly asked: readonly string[];
}

/** A sound asked for while its file is still being read is played if the file is there within this long. */
const LATE = 0.3;
/** Fade in and out of a loop, and the fade out of a sound stopped half-way, seconds. */
const FADE_IN = 0.08;
const FADE_OUT = 0.12;

export function createPlayer(deps: PlayerDeps): Player {
  const names = [...deps.files.keys()];
  const urls = (name: string): readonly string[] => deps.files.get(name) ?? [];
  const fetchBytes = (url: string): Promise<ArrayBuffer | null> =>
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
  /** Each file's bytes once asked for (that needs no click): the first of its formats there is, and which one. */
  const bytes = new Map<string, Promise<{ data: ArrayBuffer; at: number } | null>>();
  const askedOrder: string[] = [];
  const read = (name: string): Promise<{ data: ArrayBuffer; at: number } | null> => {
    let p = bytes.get(name);
    if (!p) {
      askedOrder.push(name);
      p = (async () => {
        const list = urls(name);
        for (let at = 0; at < list.length; at++) {
          const data = await fetchBytes(list[at]);
          if (data) return { data, at };
        }
        return null;
      })();
      bytes.set(name, p);
      void p.then(() => {
        if (context) void decodeOf(context, name);
      });
    }
    return p;
  };
  // (the files read in turn, a few at a time)
  const queue: string[] = [];
  let active = 0;
  const pump = (): void => {
    const most = Math.max(1, deps.load?.atOnce ?? 4);
    while (active < most && queue.length > 0) {
      const name = queue.shift() as string;
      if (bytes.has(name)) continue;
      active++;
      void read(name).finally(() => {
        active--;
        pump();
      });
    }
  };
  const plan = deps.load;
  if (!plan) for (const name of names) void read(name);
  else {
    const has = (name: string): boolean => deps.files.has(name);
    void plan.begin.then(() => {
      const list = plan.list();
      const first = list.first.filter(has);
      queue.push(...first);
      pump();
      void Promise.all([Promise.all(first.map(read)), plan.more]).then(() => {
        queue.push(...list.then.filter(has));
        pump();
      });
    });
  }

  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  const buffers = new Map<string, AudioBuffer>();
  const decoding = new Map<string, Promise<void>>();
  /** What plays or is about to, by sound; when each sound was last stopped (context time). */
  const playing = new Map<string, Set<{ source: AudioBufferSourceNode; level: GainNode }>>();
  const stopped = new Map<string, number>();
  /** The takes each sound played last, the latest first. */
  const lastTakes = new Map<string, string[]>();
  /** Loops held on: their voice, and their level before the master. */
  const held = new Map<string, { source: AudioBufferSourceNode; level: GainNode; name: string }>();
  const pickFor = (id: string): string | undefined => {
    const takes = takesOf(id, names);
    const recent = lastTakes.get(id) ?? [];
    const name = pickTake(takes, recent, Math.random);
    if (name !== undefined) lastTakes.set(id, [name, ...recent].slice(0, Math.max(1, keptOut(takes.length))));
    return name;
  };

  /** Decoded once its bytes are in (asking for them if nobody has): the format read, else the others in turn. */
  const decodeOf = (ctx: AudioContext, name: string): Promise<void> => {
    let p = decoding.get(name);
    if (!p) {
      p = read(name).then(async (got) => {
        if (!got) return;
        const list = urls(name);
        for (let at = got.at; at < list.length; at++) {
          const data = at === got.at ? got.data : await fetchBytes(list[at]);
          if (!data) continue;
          try {
            buffers.set(name, await ctx.decodeAudioData(data.slice(0)));
            return;
          } catch {
            // Try the next format.
          }
        }
      });
      decoding.set(name, p);
    }
    return p;
  };

  // The page is gone: the decoded sounds (20-30 MB a page) and the context let go at once, not when
  // the old page is collected. Not when the browser keeps the page to come back to (persisted).
  // In one of the one page's frames (src/onepage/api.ts) the same when the shell lets the frame go:
  // the frame is taken out a moment later, and pagehide may not come before.
  /** When each sound played once (not held round) ends, on the context's clock. */
  const ends = new Map<AudioBufferSourceNode, number>();
  // One page: the frame is covered by the next level's and asks how much longer it should be kept
  // (src/onepage/api.ts onHoldRelease): the loops held round go (the next level has its own), and
  // what plays once plays out (the second level's cart going out, its whoosh, over the third level
  // coming in), ms. A page of its own lets everything go at once on pagehide, as before.
  const playOut = (): number => {
    if (!context) return 0;
    const now = context.currentTime;
    for (const [id, { source, level }] of held) {
      stopped.set(id, now);
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(level.gain.value, now);
      level.gain.linearRampToValueAtTime(0, now + FADE_OUT);
      source.stop(now + FADE_OUT);
    }
    held.clear();
    let last = 0;
    for (const end of ends.values()) last = Math.max(last, end);
    return Math.max(0, Math.ceil((last - context.currentTime) * 1000) + (last > 0 ? 50 : 0));
  };
  const letGo = (): void => {
    if (!context) return;
    const c = context;
    context = null;
    master = null;
    buffers.clear();
    decoding.clear();
    bytes.clear();
    playing.clear();
    held.clear();
    void c.close().catch(() => undefined);
  };
  // The page cannot be seen (another tab, the window minimised or covered): every sound stands
  // where it is, the loops and what plays once alike, as the music does (src/audio/music.ts), and
  // goes on from there when it can be seen again. In the one page each frame does this for itself.
  // (A window that is only not in front, but still seen, goes on sounding.)
  const pageHidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const seen = (): void => {
    if (!context || context.state === 'closed') return;
    if (pageHidden()) void context.suspend().catch(() => undefined);
    else void context.resume().catch(() => undefined);
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', seen);
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) letGo();
    });
    if (inFrame()) {
      onRelease(letGo);
      onHoldRelease(playOut);
    }
  }

  const start = (ctx: AudioContext, id: string, name: string, options: PlayOptions, asked: number): void => {
    const buffer = buffers.get(name);
    if (!buffer || !master) return;
    if ((stopped.get(id) ?? -Infinity) > asked) return;
    const at = Math.max(ctx.currentTime, asked + (options.delay ?? 0));
    const speed = (p: number): number => Math.min(4, Math.max(0.25, p));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed(options.pitch ?? 1);
    const level = ctx.createGain();
    const loud = Math.max(0, deps.gain(name) * (options.volume ?? 1));
    level.gain.value = loud;
    master.gain.value = Math.max(0, deps.volume());
    source.connect(level).connect(master);
    const voice = { source, level };
    const all = playing.get(id) ?? new Set();
    playing.set(id, all.add(voice));
    source.onended = () => {
      all.delete(voice);
      ends.delete(source);
      source.disconnect();
      level.disconnect();
    };
    ends.set(source, at + (options.loop ?? buffer.duration / source.playbackRate.value));
    if (options.loop !== undefined) {
      const end = at + options.loop;
      source.loop = true;
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(loud, at + FADE_IN);
      level.gain.setValueAtTime(loud, Math.max(at + FADE_IN, end - FADE_OUT));
      level.gain.linearRampToValueAtTime(0, Math.max(at + FADE_IN, end));
      if (options.glide !== undefined) {
        source.playbackRate.setValueAtTime(speed(options.pitch ?? 1), at);
        source.playbackRate.linearRampToValueAtTime(speed(options.glide), end);
      }
      source.start(at);
      source.stop(end);
    } else source.start(at);
  };

  return {
    play(id, options = {}) {
      const ctx = context;
      if (!ctx || ctx.state !== 'running') return;
      const name = pickFor(id);
      if (name === undefined) return;
      const asked = ctx.currentTime;
      if (buffers.has(name)) start(ctx, id, name, options, asked);
      else void decodeOf(ctx, name).then(() => {
        if (ctx.currentTime - asked < LATE) start(ctx, id, name, options, asked);
      });
    },
    hold(id, options = {}) {
      const ctx = context;
      if (!ctx || ctx.state !== 'running' || !master) return;
      const speed = Math.min(4, Math.max(0.25, options.pitch ?? 1));
      const ease = Math.max(0.01, options.ease ?? 0.25);
      const on = held.get(id);
      if (on) {
        const loud = Math.max(0, deps.gain(on.name) * (options.volume ?? 1));
        on.level.gain.setTargetAtTime(loud, ctx.currentTime, ease / 3);
        on.source.playbackRate.setTargetAtTime(speed, ctx.currentTime, ease / 3);
        return;
      }
      const name = pickFor(id);
      const buffer = name === undefined ? undefined : buffers.get(name);
      // (not in yet: asked for now, it is there for the next time)
      if (name !== undefined && !buffer) void decodeOf(ctx, name);
      if (name === undefined || !buffer) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = speed;
      const level = ctx.createGain();
      const loud = Math.max(0, deps.gain(name) * (options.volume ?? 1));
      level.gain.setValueAtTime(0, ctx.currentTime);
      level.gain.linearRampToValueAtTime(loud, ctx.currentTime + Math.max(FADE_IN, ease));
      master.gain.value = Math.max(0, deps.volume());
      source.connect(level).connect(master);
      const voice = { source, level, name };
      held.set(id, voice);
      const all = playing.get(id) ?? new Set();
      playing.set(id, all.add(voice));
      source.onended = () => {
        all.delete(voice);
        if (held.get(id) === voice) held.delete(id);
        source.disconnect();
        level.disconnect();
      };
      source.start(ctx.currentTime);
    },
    holding(id) {
      return held.has(id);
    },
    has(id) {
      return takesOf(id, names).length > 0;
    },
    takes(id) {
      return takesOf(id, names);
    },
    stop(id, fade = FADE_OUT) {
      if (!context) return;
      const now = context.currentTime;
      const out = Math.max(0.01, fade);
      stopped.set(id, now);
      held.delete(id);
      for (const { source, level } of playing.get(id) ?? []) {
        const loud = level.gain.value;
        level.gain.cancelScheduledValues(now);
        level.gain.setValueAtTime(loud, now);
        level.gain.linearRampToValueAtTime(0, now + out);
        source.stop(now + out);
      }
    },
    quiet(fade) {
      if (!context) return;
      const now = context.currentTime;
      const out = Math.max(0.01, fade);
      for (const id of playing.keys()) stopped.set(id, now);
      held.clear();
      for (const all of playing.values()) {
        for (const { source, level } of all) {
          const loud = level.gain.value;
          level.gain.cancelScheduledValues(now);
          level.gain.setValueAtTime(loud, now);
          level.gain.linearRampToValueAtTime(0, now + out);
          source.stop(now + out);
        }
      }
    },
    refresh() {
      if (master && context) master.gain.setTargetAtTime(Math.max(0, deps.volume()), context.currentTime, 0.015);
    },
    seconds(id) {
      const all = takesOf(id, names).flatMap((name) => buffers.get(name)?.duration ?? []);
      return all.length > 0 ? Math.max(...all) : undefined;
    },
    unlock() {
      if (context) {
        if (context.state === 'suspended' && !pageHidden()) void context.resume().catch(() => undefined);
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        context = new Ctor();
      } catch {
        return;
      }
      // A limiter in front of the output: a run of counting ticks on top of a bleat never clips.
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = deps.limit?.() ?? -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      master = context.createGain();
      master.gain.value = Math.max(0, deps.volume());
      const trim = deps.trim?.() ?? 1;
      if (trim === 1) master.connect(limiter).connect(context.destination);
      else {
        const after = context.createGain();
        after.gain.value = trim;
        master.connect(limiter).connect(after).connect(context.destination);
      }
      if (pageHidden()) void context.suspend().catch(() => undefined);
      else void context.resume().catch(() => undefined);
      for (const name of bytes.keys()) void decodeOf(context, name);
    },
    get unlocked() {
      return context !== null && context.state === 'running';
    },
    get loaded() {
      return [...buffers.keys()].sort();
    },
    get asked() {
      return askedOrder.slice();
    },
  };
}

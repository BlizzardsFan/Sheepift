// Sound effects: listens to the game's events and plays the sounds src/audio/cues.ts names, as far
// as src/audio/crowd.ts lets them through. On the first level there is a little loudspeaker for
// the volume (src/ui/speaker.ts).
import { onSfxVolume, sfxLoud } from './levels';
import { rulesHere } from '../levels/rules';
import type { Ctx } from '../main';
import { installSpeaker } from '../ui/speaker';
import { createCrowd } from './crowd';
import type { CrowdParams } from './crowd';
import { createCues } from './cues';
import type { Cue, CueParams, Heard, HeardEvents, Level1Params, SoundId } from './cues';
import { CATALOG, ENTRY, silenced } from './catalog';
import type { SfxEntry } from './catalog';
import { FILE_GAIN, isLevel1Sound, keyGain, PITCH_STEPS, pitchStep, soundFiles } from './files';
import { allMix, keyMix, limiterTrim, mixNumbers, sfxLimit } from './mix';
import { createPlayer } from './player';
import { FOUND_SFX } from './found-sfx';
import { pagePlan, soundPageOf } from './load-plan';
import { whenLoaded } from '../render/loading';
import { listenScene, listenUi } from './ui';
import { soundLineState, soundStageOf } from './stage';
import { createLevel3Sounds, truckSfx } from './level3';
import type { Level3Numbers } from './level3';
import { installSfxBoard } from './board';

// Whatever sound files are in src/assets/sfx when the game is built (one format in a build: ./found-sfx.ts); none is fine.
const FOUND = FOUND_SFX;

export const EVENTS: readonly (keyof HeardEvents)[] = [
  'grass:cut',
  'grass:paste',
  'grass:cancel',
  'sheep:grab',
  'sheep:drop',
  'sheep:pat',
  'sheep:merge',
  'sheep:shear',
  'sheep:stage',
  'sheep:heart',
  'sheep:born',
  'sheep:first',
  'sheep:tickle',
  'sheep:refuse',
  'wool:bank',
  'wool:spend',
  'shop:buy',
  'shop:deny',
  'seed:sow',
  'seed:refund',
  'wool:launch',
  'station:in',
  'station:go',
  'station:tick',
  'station:blow',
  'station:pop',
  'station:fresh',
  'station:cue',
  'market:show',
  'market:ready',
  'market:buy',
  'market:deny',
  'cloth:show',
  'cloth:push',
  'cloth:pull',
  'cloth:fly',
  'burst:layer',
  'burst:pop',
  'level1:done',
  'sheep:fling',
  'sheep:pleased',
  'sheep:bounce',
  'sheep:chew',
  'sheep:grow',
  'burst:full',
  'burst:stop',
  'level1:open',
  'level1:over',
  'title:write',
  'title:wake',
  'title:part',
  'title:land',
  'title:letter',
  'title:button',
  'title:start',
  'title:over',
  'trans1:beat',
  'level2:outBeat',
  'level2:beat',
  'ending:beat',
  'level3:made',
  'level3:pick',
  'level3:put',
  'level3:in',
  'level3:out',
  'level3:change',
  'level3:item',
  'level3:store',
  'level3:load',
  'level3:bankShown',
  'level3:buy',
  'level3:deny',
];

/** Sounds with a level of their own in tune, next to the first level's (`sound.*`). */
const LEVELS = { baa: 'audio.baa', merge: 'audio.merge', tick: 'audio.tick' } as const satisfies Partial<Record<SoundId, string>>;

/** Frames of the browser with no model or picture coming in before the first sound files are asked for, and the rest. */
const LOAD_QUIET_FIRST = 1;
const LOAD_QUIET = 3;
/** Sound files asked for at a time (more come in as these do). */
const LOAD_AT_ONCE = 4;

/** A sound whose file is not read yet counts this long. */
const SOME = 0.5;

export function installAudio(ctx: Ctx): void {
  const { bus, tune, time } = ctx;
  // (the page comparing mixes opens the game with its numbers: ?variant=mixall=..,mixmusic=..)
  const mixAsked = typeof location === 'undefined' ? {} : mixNumbers(location.search);
  if (mixAsked.all !== undefined) tune.set('mix.all', mixAsked.all);
  if (mixAsked.music !== undefined) tune.set('mix.music', mixAsked.music);
  const speaker = rulesHere().speaker ? installSpeaker(ctx, () => player.refresh()) : null;
  const probe = typeof Audio === 'function' ? new Audio() : null;
  const opus = probe ? probe.canPlayType('audio/ogg; codecs="opus"') !== '' : false;
  const files = soundFiles(FOUND, opus);
  // (worked out once the files are wanted, not while the page is built)
  let planned: ReturnType<typeof pagePlan> | null = null;
  const reading = (): ReturnType<typeof pagePlan> => (planned ??= pagePlan(soundPageOf(rulesHere().id), [...files.keys()]));
  const player = createPlayer({
    files,
    // (no sound file is asked for before this page's models and pictures are in; the rest of the
    // page's once its held frame is gone too)
    load: { list: reading, begin: whenLoaded(LOAD_QUIET_FIRST), more: whenLoaded(LOAD_QUIET, true), atOnce: LOAD_AT_ONCE },
    gain: (name) => FILE_GAIN[name] ?? keyGain(name),
    // (one setting for the whole game: the first level's loudspeaker and the menu set it, src/audio/levels.ts)
    volume: () => tune.get('audio.volume') * sfxLoud() * allMix(tune.get('mix.all')),
    limit: () => sfxLimit(tune.get('mix.sfxLimit')),
    trim: () => limiterTrim(sfxLimit(tune.get('mix.sfxLimit'))),
  });

  const unlock = (): void => player.unlock();
  for (const type of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(type, unlock, { capture: true, passive: true });

  if (!speaker) onSfxVolume(() => player.refresh());
  const cues = createCues(Math.random, (id) => (ctx.level1.on ? ctx.level1.life.stageOf(id) : soundStageOf(id)));
  const crowd = createCrowd();
  const level3 = createLevel3Sounds({ trucks: truckSfx(typeof location === 'undefined' ? '' : location.search) });
  const level3Params = (): Level3Numbers => ({
    speedPitch: tune.get('sfx.l3SpeedPitch'),
    bigLower: tune.get('sfx.l3BigLower'),
  });
  const params = (): CueParams => ({
    liftDelay: tune.get('audio.liftDelay'),
    baaPitch: tune.get('audio.baaPitch'),
    tickStep: tune.get('audio.tickStep'),
    tickRise: tune.get('audio.tickRise'),
    tickReset: tune.get('audio.tickReset'),
  });
  const level1Params = (): Level1Params => ({
    vary: tune.get('audio.vary'),
    seatStep: tune.get('audio.seatStep'),
    heartStep: tune.get('audio.heartStep'),
    spinFrom: tune.get('audio.spinFrom'),
    spinTo: tune.get('audio.spinTo'),
    // (it is stopped when the ball goes off; a run that is called off before that ends by itself)
    spinMost: tune.get('stations.standWind') + tune.get('stations.standSpin') + tune.get('stations.standHold') + 0.2,
    puffBig: tune.get('audio.puffBig'),
    puffLower: tune.get('audio.puffLower'),
    shakeDelay: tune.get('audio.shakeDelay'),
    plateDelay: tune.get('audio.plateDelay'),
    candleDelay: tune.get('audio.candleDelay'),
    confettiDelay: tune.get('audio.confettiDelay'),
    hornDelay: tune.get('audio.hornDelay'),
    parentsDelay: tune.get('audio.parentsDelay'),
    firstDelay: tune.get('audio.firstDelay'),
    alone: tune.get('audio.alone'),
    alonePitch: tune.get('audio.alonePitch'),
    teenPitch: tune.get('audio.teenPitch'),
    sweepDelay: tune.get('audio.sweepDelay'),
    chew: tune.get('audio.chew'),
  });
  const crowdParams = (): CrowdParams => ({
    gap: tune.get('audio.sameGap'),
    tickGap: tune.get('audio.minGap'),
    most: tune.get('audio.sameMost'),
    thin: tune.get('audio.thin'),
    all: tune.get('audio.most'),
  });
  const levelOf = (id: string): number => (isLevel1Sound(id) ? tune.get(`sound.${id}`) : id in LEVELS ? tune.get(LEVELS[id as keyof typeof LEVELS]) : 1);
  const areaLevel = (entry: SfxEntry | undefined): number => (entry ? (entry.level ?? 1) * tune.get(`sfx.${entry.area}` as 'sfx.title') : 1);
  const other = (share: number): number => 1 + share * (Math.random() * 2 - 1);
  /** A bleat with one file: one of five pitch steps, never the one it had last. */
  const lastStep = new Map<string, number>();
  const oneTake = (key: string): number => {
    const i = pitchStep(lastStep.get(key), Math.random);
    lastStep.set(key, i);
    return 1 + tune.get('sfx.oneTake') * PITCH_STEPS[i];
  };

  /** The sound a cue is for (its key), and what plays for it: the key's own files, else the sound it names, else what stands in for the key. */
  const keyOf = (cue: Cue): string => cue.key ?? cue.id;
  const sounding = (cue: Cue): string | null => {
    const key = keyOf(cue);
    for (const name of [cue.key, cue.id, ENTRY.get(key)?.instead]) if (name !== undefined && player.has(name)) return name;
    return null;
  };

  /** The last sounds asked for (by the sound each cue names), whether or not they could be heard, and those let through (by what played): for tests and for looking. */
  const asked: string[] = [];
  const played: string[] = [];
  /** (when each starts: asked for, and its delay after that; seconds on performance.now) */
  const heardLog: { at: number; key: string; played: string | null; game?: number }[] = [];
  const HEARD_MOST = 64;
  const keep = <T>(list: T[], id: T, most = 32): void => {
    list.push(id);
    if (list.length > most) list.shift();
  };
  /** The beds under whole pages, by key: their level in tune. Those wanted now are kept going (from the first click on). */
  const BED: Record<string, string> = { 'title-wind': 'sfx.bedTitleWind', 'l2-farm': 'sfx.bedFarm', 'l3-hall': 'sfx.bedHall', 'end-flock': 'sfx.bedFlock' };
  const beds = new Map<string, { name: string; volume: number; pitch?: number }>();
  /** Keys switched off on the board (?sfx=board), to hear the rest without them. */
  const off = new Set<string>();
  const play = (cue: Cue, now: number): void => {
    const key = keyOf(cue);
    const bed = key in BED;
    if (cue.quiet) {
      beds.clear();
      player.quiet(tune.get('sfx.endQuiet'));
      return;
    }
    if (cue.stop) {
      if (bed) beds.delete(key);
      for (const name of new Set([key, cue.id, ENTRY.get(key)?.instead])) {
        if (name === undefined) continue;
        crowd.ended(name, now);
        player.stop(name, bed ? tune.get('sfx.bedOut') : undefined);
      }
      return;
    }
    if (off.has(key) || silenced(key)) return;
    // (by the sound the cue names, as before there were keys: the key is in heardLog)
    keep(asked, cue.id);
    const name = sounding(cue);
    if (name === null) {
      keep(heardLog, { at: now + (cue.delay ?? 0), key, played: null, game: time.now + (cue.delay ?? 0) }, HEARD_MOST);
      return;
    }
    const entry = ENTRY.get(key);
    let pitch = cue.pitch ?? (entry?.vary ? other(entry.vary) : undefined);
    if (entry?.kind === 'voice' && player.takes(name).length === 1) pitch = (pitch ?? 1) * oneTake(key);
    const volume = levelOf(name) * areaLevel(entry) * (cue.level ?? 1) * (bed ? tune.get(BED[key] as 'sfx.bedFarm') : 1) * keyMix(key);
    if (cue.hold) {
      if (bed) beds.set(key, { name, volume, pitch });
      const go = (): void => player.hold(name, { pitch, volume, ease: tune.get(bed ? 'sfx.bedIn' : 'sfx.ease') });
      if (cue.delay) setTimeout(go, cue.delay * 1000);
      else go();
      keep(played, name);
      keep(heardLog, { at: now + (cue.delay ?? 0), key, played: name, game: time.now + (cue.delay ?? 0) }, HEARD_MOST);
      return;
    }
    const seconds = cue.loop ?? (player.seconds(name) ?? SOME) / (pitch ?? 1);
    const level = crowd.admit(name, now + (cue.delay ?? 0), seconds, crowdParams());
    if (level <= 0) return;
    keep(played, name);
    keep(heardLog, { at: now + (cue.delay ?? 0), key, played: name, game: time.now + (cue.delay ?? 0) }, HEARD_MOST);
    player.play(name, { pitch, delay: cue.delay, loop: cue.loop, glide: cue.glide, volume: volume * level });
  };

  // What happens in one frame is heard as one moment (right after the frame).
  let heard: Heard[] = [];
  let frame = -1;
  const flush = (): void => {
    if (heard.length === 0) return;
    const now = performance.now() / 1000;
    const list = heard;
    heard = [];
    for (const cue of cues.together(list, now, params(), level1Params())) play(cue, now);
    const line = list.some((h) => h.type.startsWith('level3:')) ? soundLineState() : null;
    for (const h of list) if (h.type.startsWith('level3:')) for (const cue of level3.for(h.type, h.e, line, level3Params())) play(cue, now);
  };
  const hear = (type: keyof HeardEvents, e: unknown): void => {
    if (time.frame !== frame) flush();
    frame = time.frame;
    if (heard.length === 0) queueMicrotask(flush);
    heard.push({ type, e } as Heard);
  };
  // (some of the events belong to parts that may not be in this build)
  const on = bus.on as (type: keyof HeardEvents, fn: (e: unknown) => void) => () => void;
  for (const type of EVENTS) on(type, (e) => hear(type, e));
  // The pages' own buttons and papers (src/audio/ui.ts).
  listenUi((what) => hear('ui:sound', { what }));
  listenScene((key) => hear('scene:sound', { key }));

  // For looking and listening (window.__game.sfx, and the board with ?sfx=board): every key, what
  // plays for it now, a press to hear one, and what was heard last.
  const tools = {
    keys: () =>
      CATALOG.map((x) => ({ key: x.key, area: x.area, files: player.takes(x.key), instead: x.instead ?? null, plays: sounding({ id: x.key }), loop: x.loop === true, silenced: x.off === true })),
    play: (key: string, options: { pitch?: number } = {}): string | null => {
      player.unlock();
      const name = sounding({ id: key });
      if (name === null) return null;
      const volume = levelOf(name) * areaLevel(ENTRY.get(key)) * keyMix(key);
      if (ENTRY.get(key)?.loop) player.hold(name, { volume, pitch: options.pitch, ease: 0.05 });
      else player.play(name, { volume, pitch: options.pitch });
      keep(heardLog, { at: performance.now() / 1000, key, played: name }, HEARD_MOST);
      return name;
    },
    stop: (key: string): void => {
      const name = sounding({ id: key });
      if (name !== null) player.stop(name);
    },
    recent: () => heardLog.slice(),
    /** The files this page reads before they are asked for (src/audio/load-plan.ts), in order. */
    plan: () => [...reading().first, ...reading().then],
    /** Switch a key off (and stop it) or on again. */
    setOff: (key: string, on: boolean): void => {
      if (on) {
        off.add(key);
        const name = sounding({ id: key });
        if (name !== null) player.stop(name, 0.3);
      } else off.delete(key);
    },
    isOff: (key: string): boolean => off.has(key),
    holding: () => CATALOG.filter((x) => x.loop && player.holding(sounding({ id: x.key }) ?? x.key)).map((x) => x.key),
  };
  installSfxBoard(tools);

  // The beds: kept going while wanted (one asked for before the first click starts with it); each
  // level's own comes up as the page is that level's, and goes when it is not.
  const PAGE_BED: Record<string, string> = { level2: 'l2-farm', level3: 'l3-hall' };
  let page = '';
  time.onTick(() => {
    const id = rulesHere().id;
    if (id !== page) {
      const now = performance.now() / 1000;
      const was = PAGE_BED[page];
      page = id;
      if (was && was !== PAGE_BED[id]) play({ id: was, stop: true }, now);
      if (PAGE_BED[id]) play({ id: PAGE_BED[id], hold: true }, now);
      // (into the factory: a breath of its air as the camera comes in)
      if (id === 'level3') play({ id: 'l3-enter' }, now);
    }
    if (!player.unlocked) return;
    for (const [key, b] of beds) if (!off.has(key) && !player.holding(b.name)) player.hold(b.name, { volume: b.volume, pitch: b.pitch, ease: tune.get('sfx.bedIn') });
  });
  // The third level's line, once a frame: what changed since the frame before.
  time.onTick(() => {
    const line = soundLineState();
    if (!line) return;
    const now = performance.now() / 1000;
    for (const cue of level3.frame(line, level3Params())) play(cue, now);
  });
  let registered = false;
  time.onTick(() => {
    if (registered) return;
    registered = true;
    if (window.__game) (window.__game as unknown as { sfx: typeof tools }).sfx = tools;
    window.__game?._register({
      state: () => {
        flush();
        return { audio: { unlocked: player.unlocked, loaded: player.loaded, read: player.asked, asked: asked.slice(), played: played.slice(), ...(speaker ? { speaker: speaker.state() } : {}) } };
      },
    });
  });
}

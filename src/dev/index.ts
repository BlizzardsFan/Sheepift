// early.ts must be the first import: it counts errors and applies ?seed / ?dpr / saved tune
// values while the modules load, before main.ts builds the renderer and the scene.
import { early } from './early';
import { levelHere } from '../levels/index';
import type { Ctx } from '../main';
import { createMood } from '../render/mood';
import { errorLog } from './errors';
import { createGameApi, markReadyAfterFirstFrame } from './game-api';
import { installFactoryPanel } from './factory-panel';
import { installIdlePanel } from './idle-panel';
import { onwardTools, panArrival } from '../flow/onward';
import { levelByDevName } from '../flow/page';
import type { OnwardTools } from '../flow/onward';
import { installLevelSwitch } from './level-switch';
import { installLevel3Tools } from './level3-tools';
import { installMoodPanel } from './mood-panel';
import { installOrbit } from './orbit';
import { installTunePanel } from './tune-panel';
import { installDevLayer } from './chord';
import type { DevLayer } from './chord';
import { musicTools } from '../audio/music';
import type { MusicTools } from '../audio/music';
import { installMusicPanel } from './music-panel';

/**
 * Entry point for developer tools. main.ts calls this once, after buildScene(ctx) and before
 * the first frame, so calling ctx.time.pause() in here means the page starts paused
 * (one frame is drawn, then nothing moves until ctx.time.step(dt) or resume()).
 *
 * Installs window.__game, the ?tune panel (` key) and the ?dev= tools; see src/dev/params.ts
 * for the URL parameters.
 */
export function installDev(ctx: Ctx): void {
  const { params } = early;
  const api = createGameApi({ ctx, errors: errorLog, params, seed: early.seed });
  window.__game = api;
  markReadyAfterFirstFrame(api, ctx);
  // The mood trial listens to its two tune values from the start, so the tune panel's sliders move it too.
  createMood(ctx.tune);

  if (params.step) ctx.time.pause();

  // (every panel below starts hidden; C + V + U together show / hide them all: src/dev/chord.ts)
  const layer = installDevLayer({ toggleTune: () => tunePanel.toggle() });
  const tunePanel = installTunePanel(ctx.tune, {
    open: params.tune,
    savedApplied: early.savedApplied,
    test: params.test,
    ignored: params.ignored,
  });
  (api as unknown as { devui: DevLayer }).devui = layer;

  if (params.dev.has('idle')) installIdlePanel();
  if (params.dev.has('mood')) installMoodPanel();
  if (params.dev.has('factory')) installFactoryPanel();
  // (the level's own panel: ?dev=level1, ?dev=level2; not as the game itself goes, ?level=)
  if (levelByDevName()) levelHere().panel?.(ctx);
  // (?dev=level1 / level2 / level3: the switch between them and each one's camera, top left)
  installLevelSwitch(ctx, params);
  // (the game going on to the next level, src/flow/onward.ts: its state and a start, for tests)
  const onward = onwardTools();
  if (onward) (api as unknown as { onward: OnwardTools }).onward = onward;
  // (the third level's page come in from the second's by the camera going to the right: how)
  (api as unknown as { panIn: typeof panArrival }).panIn = panArrival;
  // (the level music, src/audio/music.ts: its state and buttons; ?dev=music shows them in a box)
  const music = musicTools();
  if (music) {
    (api as unknown as { music: MusicTools }).music = music;
    if (params.dev.has('music')) installMusicPanel(music);
  }
  // (?dev=level3: its test buttons, under the switch)
  installLevel3Tools(ctx, params);

  if (params.dev.has('orbit')) {
    installOrbit(ctx).catch((e: unknown) => console.error('?dev=orbit failed', e));
  }
}

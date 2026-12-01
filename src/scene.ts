import { installAudio } from './audio/index';
import { installMusic } from './audio/music';
import { installSaving } from './game/saving';
import { installMenu } from './menu/index';
import { stoppable } from './menu/stop';
import { installHeldOnTop } from './hud/held';
import { buildWoolCounter } from './hud/index';
import type { Ctx } from './main';
import { installCut } from './cut/index';
import { installFactory } from './factory/index';
import { installGrass } from './grass/index';
import { installGuide } from './guide/index';
import { levelHere } from './levels/index';
import { installMarket } from './market/index';
import { buildClouds } from './props/clouds';
import { buildFarm } from './props/farm';
import { buildMeadowThings } from './props/meadow-props';
import { buildTrees } from './props/trees';
import { installGrab } from './sheep/grab';
import { buildSheep } from './sheep/index';
import { installCamera } from './world/camera';
import { buildGround } from './world/ground';
import { buildLights } from './world/lights';
import { installShop } from './shop/index';
import { buildPaper } from './world/paper';
import { releaseHeldFrame } from './render/hold';
import { installQuality, woolMeshAsked } from './render/quality';
import { installArrival, installOnward } from './flow/onward';
import { loadHandFont } from './hud/digits';
import { holdTime } from './title/hold';
import { installTitle } from './title/index';
import { titleWanted } from './title/on';
import { offerQuick } from './flow/quick';
import { level3Parts } from './level3/index';

/** One step of building the scene: a call (or a few that go together) of buildScene, in its order. */
export interface SceneStep {
  readonly name: string;
  run(): void;
  /**
   * The same as run(), cut where it may be let go between two parts (each `yield` gives the part
   * just done its name); a step built ahead in one of the one-page frames is run this way (src/main.ts).
   */
  readonly parts?: () => Iterator<string, void, void>;
}

/** The steps of building this page's scene, in order, and where they part (./onepage/api.ts). */
export interface ScenePlan {
  readonly steps: readonly SceneStep[];
  /**
   * The first step that reads what the level before handed over (its flock, its music's place, the
   * save as it left it): in one of the one-page frames, the steps before it are built ahead while
   * the level before is still played, this one and those after it once that level has handed over.
   */
  readonly cut: number;
}

/**
 * The step each level's arrival begins with. The second level's flock, shop and music are read from
 * the first's hand-over (src/trans1/carry.ts arrival(), first read by src/audio/music.ts), the third
 * level's music's place and cloud from the second's; the save is the one the level before wrote last.
 * Everything before installAudio reads none of it.
 */
const ARRIVE_FROM = 'audio';

/**
 * Entry point for everything that is drawn. main.ts calls this once, before installDev(ctx)
 * and before the first frame. Put each layer in its own file under src/world/** (or src/props/**)
 * and keep only the one-line call here (as a step of planScene).
 *
 * Per-frame work: ctx.time.onTick((dt, now) => ...). Tunable values: ctx.tune.get('group.key'),
 * read each tick or inside ctx.tune.onChange(...).
 *
 * Which level this page is decides the rest (src/levels/**): the shared systems read what is
 * different on it from its rules, and what only it has comes in with level.install(...) at the end.
 */
export function buildScene(ctx: Ctx): void {
  for (const step of planScene(ctx).steps) step.run();
}

/**
 * buildScene as a list of steps, each run once, in this order (buildScene runs them all at once;
 * src/main.ts in one of the one-page frames runs them a step at a time, in two parts, ScenePlan.cut).
 * `built` 'ahead' (only a one-page frame built ahead): the grass, the longest step after the cut and
 * one that reads nothing the level before hands over, comes just before the cut instead, so it is
 * built ahead too; on the third level its own install as well. Nothing between reads ctx.grass or
 * the third level's line; only the order those steps' per-frame calls are given in changes.
 */
export function planScene(ctx: Ctx, built: 'at-once' | 'ahead' = 'at-once'): ScenePlan {
  const level = levelHere();
  let hold: ReturnType<typeof holdTime> | null = null;
  let own: Ctx['time'] = ctx.time;
  let stop: ReturnType<typeof stoppable> | null = null;
  let ground: ReturnType<typeof buildGround> | null = null;
  let sheep: ReturnType<typeof buildSheep> | null = null;
  let grab: ReturnType<typeof installGrab> | null = null;
  let wool: ReturnType<typeof buildWoolCounter> | null = null;
  let market: ReturnType<typeof installMarket> | null = null;
  /** The scenery (it only looks: clouds drift, the farm grows in when its models have come) goes by the page's own clock all along. */
  const scenery = <T>(build: () => T): T => {
    ctx.time = own;
    try {
      return build();
    } finally {
      ctx.time = stop!.time;
    }
  };
  const deps = (): { sheep: NonNullable<typeof sheep>; grab: NonNullable<typeof grab>; wool: NonNullable<typeof wool> } => ({ sheep: sheep!, grab: grab!, wool: wool! });
  const steps: SceneStep[] = [];
  const step = (name: string, run: () => void, parts?: SceneStep['parts']): void => void steps.push({ name, run, parts });

  // (the picture's quality, high / medium / low, before anything is built from it: src/render/quality.ts)
  // (the first and second level's sheep with coats as coarse as the third level's; ?variant=woolmesh=full: as built)
  step('quality', () => installQuality(ctx.tune, (level.id === 'level1' || level.id === 'level2') && woolMeshAsked(window.location.search) === 'lite'));
  step('clocks', () => {
    // (under the title the level stands still until the game begins: src/title/hold.ts)
    hold = titleWanted() ? holdTime(ctx.time) : null;
    if (hold) ctx.time = hold.time;
    // (and while the menu is open: src/menu/stop.ts)
    own = hold ? hold.real : ctx.time;
    stop = stoppable(ctx.time);
    ctx.time = stop.time;
  });
  // (the page before's last frame, if it kept one, stays over this page until it has drawn its own)
  step('held-frame', () => releaseHeldFrame(ctx.time, ctx.tune.get('hold.frames'), () => [loadHandFont()]));
  step('paper', () => scenery(() => buildPaper(ctx)));
  // (the first and second level's own levelCam; the third level holds its camera itself)
  step('camera', () => scenery(() => installCamera(ctx, level.id === 'level1' || level.id === 'level2' ? level.id : null)));
  step('ground', () => void (ground = buildGround(ctx)));
  step('lights', () => scenery(() => buildLights(ctx)));
  step('sheep', () => void (sheep = buildSheep(ctx)));
  step('grab', () => void (grab = installGrab(ctx, sheep!)));
  step('scenery', () =>
    scenery(() => {
      buildClouds(ctx);
      buildTrees(ctx);
      buildFarm(ctx);
      buildMeadowThings(ctx);
    }),
  );
  step('wool', () => void (wool = buildWoolCounter(ctx)));
  step(ARRIVE_FROM, () => installAudio(ctx));
  // (each level's own music, src/audio/music.ts)
  step('music', () => installMusic(ctx));
  // (the saved game and the running counts: src/game/saving.ts)
  step('saving', () => void installSaving(ctx, () => !hold?.held));
  // (the menu: the ticket at the top right, Esc; src/menu/**)
  step('menu', () => installMenu(ctx, stop!, own));
  step('grass', () => installGrass(ctx, ground!, ctx.tune.get('grass.kind')));
  // (a level that is a place of its own, as the third level's line in the factory: none of the
  // meadow's things, only what it installs itself)
  // (a page opened under cloud, from the second level's sneeze or the title's "continue": src/flow/onward.ts)
  if (level.id === 'level2' || level.id === 'level3') step('arrival', () => installArrival(ctx));
  if (!level.meadow) {
    // (the third level's own install, in parts when built ahead: src/level3/index.ts level3Parts)
    step(
      'level',
      () => level.install?.(ctx, deps()),
      level.id === 'level3' ? () => level3Parts(ctx, deps()) : undefined,
    );
    // (the third level's own: it reads nothing the second hands over, and its camera, its line's
    // stop and its cards are taken up by the arrival's per-frame calls whichever comes first)
    return parted(steps, built, ['grass', 'level']);
  }
  // (only the older game has cutting and seed bags)
  if (level.older) {
    step('cut', () => installCut(ctx, ground!));
    step('shop', () => installShop(ctx, wool!));
  }
  step('market', () => void (market = installMarket(ctx, wool!, { sheep: sheep!, grab: grab! })));
  step('guide', () => installGuide(ctx, { sheep: sheep!, grab: grab!, goal: wool!, cards: market?.cards }));
  step('held-on-top', () => installHeldOnTop(ctx, { sheep: sheep!, grab: grab! }));
  step('factory', () => installFactory(ctx, { sheep: sheep!, grab: grab! }));
  step('level', () => level.install?.(ctx, deps()));
  // (once the level is through: on to the next one, src/flow/onward.ts)
  step('onward', () => installOnward(ctx, deps()));
  // (the title over the first level: the camera looks at the sky until the game begins, src/title/**)
  step('title', () => {
    if (!hold) return;
    const title = installTitle(ctx, hold);
    // (C + V + U's shortcuts, src/flow/quick.ts: none while the title is up, only the jumps)
    offerQuick({ held: () => title.up > 0 });
  });
  return parted(steps, built, ['grass']);
}

/** The steps and their cut; built ahead, the steps named in `early` (in their order) moved to just before it. */
function parted(steps: SceneStep[], built: 'at-once' | 'ahead', early: readonly string[]): ScenePlan {
  if (built === 'ahead') {
    for (const name of early) {
      const at = steps.findIndex((s) => s.name === name);
      const cut = steps.findIndex((s) => s.name === ARRIVE_FROM);
      if (at > cut && cut >= 0) steps.splice(cut, 0, ...steps.splice(at, 1));
    }
  }
  return { steps, cut: steps.findIndex((s) => s.name === ARRIVE_FROM) };
}

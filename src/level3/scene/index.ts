// The third level's factory floor on the page (only with ?dev=level3; ../index.ts calls this):
// everything that stands there for good, laid out from ./floor.ts. The yard (./yard.ts: the wall
// and its gates, the row of buildings at the back, the smoke), the lines (./lines.ts: the belts
// and their trays, the goods belts, a slab for every head of a machine, the lambs' trough, the
// cloning machine) and the depot (./depot.ts: the two stores and what is in them; the trucks and
// their roads are not drawn for now, see there).
//
// How many lines and heads there are, and how far the belts have gone, is the line's own state
// (../api.ts). To look at the floor at any level without playing up to it: tune level3scene.fake,
// with fakeLineLevel and fakeSpeed, the belts then stepping on by themselves, a tray a beat.
import { Group } from 'three';
import type { Tune } from '../../config/tune';
import type { Ctx } from '../../main';
import type { SheepHandle } from '../../sheep/index';
import { level3State } from '../api';
import { LAYOUT } from '../layout';
import { holdLevel3Camera } from './camera';
import { buildDepot } from './depot';
import { buildBeltGoods } from './goods';
import { FLOOR, linesAtLevel } from './floor';
import { buildLines } from './lines';
import type { FloorNow } from './lines';
import { buildPaints } from './paint';
import { createKit } from './shapes';
import { buildLevel3Sky } from './sky';
import { buildRiders } from './sizes';
import { yardParts } from './yard';

/** How far a belt has gone `now` seconds in, stepping on a tray (`pitch` metres) every `beat` seconds, `move` of them moving (eased) and the rest still. */
export function beatShift(now: number, pitch: number, beat: number, move: number): number {
  const b = Math.max(0.1, beat);
  const u = Math.min(1, (((now % b) + b) % b) / Math.max(0.05, Math.min(move, b)));
  return pitch * (Math.floor(now / b) + u * u * (3 - 2 * u));
}

/** The made-up beat (tune level3scene.fake) at a level (1 ..) of the line's speed: the rules' own speed-up (level3.speed2, speed3) on its seconds. */
export function fakeBeat(tune: Tune, level: number): { beat: number; move: number } {
  const l = Math.max(1, Math.min(3, Math.round(level)));
  const pace = l === 1 ? 1 : tune.get(l === 2 ? 'level3.speed2' : 'level3.speed3');
  return { beat: tune.get('level3scene.beat') * pace, move: tune.get('level3scene.beatMove') * pace };
}

export function installLevel3Scene(ctx: Ctx, sheep?: SheepHandle): void {
  const parts = level3SceneParts(ctx, sheep);
  while (!parts.next().done);
}

/** installLevel3Scene in parts, cut only between two builds (../index.ts level3Parts). */
export function* level3SceneParts(ctx: Ctx, sheep?: SheepHandle): Generator<string, void, void> {
  const { tune, scene, time, camera, renderer } = ctx;
  const keepCamera = holdLevel3Camera(tune, camera, renderer.domElement);
  const paints = buildPaints(tune);
  const kit = createKit(paints);
  // (no trucks for now: they are to be drawn again after layout.routes and layout.bays)
  const places = { ...FLOOR, trough: FLOOR.troughEnds };
  const yard = yield* yardParts(scene, tune, places, kit, paints);
  yield 'level3-yard';
  const lines = buildLines(scene, tune, FLOOR, paints);
  yield 'level3-lines';
  const depot = buildDepot(scene, tune, places, kit, paints);
  yield 'level3-depot';
  buildLevel3Sky(ctx);
  yield 'level3-sky';
  // (the goods are drawn up to the block where the wool and the cans part: ./lines.ts, 2.2 m across)
  const beltGoods = buildBeltGoods(scene, tune, LAYOUT, paints, FLOOR.across.part - 1.1);
  yield 'level3-goods';
  const fixed = new Group();
  fixed.name = 'level3-floor';
  scene.add(fixed);
  kit.build(fixed, 'level3-floor');
  yield 'level3-floor';
  const riders = sheep ? buildRiders(tune, sheep, FLOOR) : null;

  /**
   * What the floor shows at this moment: as the line's rules have it; or, with tune
   * level3scene.fake, as many lines and heads as asked for, the belts stepping on by themselves.
   */
  /** The line's speed level (1 ..): as the rules have it, or as made up. */
  const speedNow = (): number => (tune.get('level3scene.fake') || level3State().lines.length === 0 ? tune.get('level3scene.fakeSpeed') : level3State().speed.level);

  const viewAt = (now: number): FloorNow => {
    const state = level3State();
    const fake = tune.get('level3scene.fake') || state.lines.length === 0;
    const speed = speedNow();
    // (the goods belts run at the rules' own speeds, whatever the line's speed: ./lines.ts takes the seconds)
    const goods = now;
    const trough = now * tune.get('level3scene.troughSpeed');
    if (fake) {
      const b = fakeBeat(tune, speed);
      const shift = beatShift(now, FLOOR.pitch, b.beat, b.move);
      return { lines: linesAtLevel(FLOOR, tune.get('level3scene.fakeLineLevel')), shift: FLOOR.lines.map(() => shift), goods, trough };
    }
    // (all the lines go in one beat)
    return { lines: state.lines.filter((l) => l.built).length, shift: FLOOR.lines.map(() => state.beltShift), goods, trough };
  };

  let registered = false;
  time.onTick((dt, now) => {
    const view = viewAt(now);
    if (!registered) {
      registered = true;
      window.__game?._register({ state: () => ({ level3scene: { loaded: yard.loaded, trays: lines.trays, goods: beltGoods.shown, lines: viewAt(time.now).lines, sizes: riders ? riders.rows() : [] } }) });
    }
    keepCamera();
    // (with made-up lines and heads the line's stand-in blocks would stand in the wrong places: under the floor meanwhile)
    const blocks = scene.getObjectByName('level3-blocks');
    if (blocks) blocks.position.y = tune.get('level3scene.fake') ? -400 : 0;
    const state = level3State();
    yard.step(dt, now, speedNow());
    lines.step(now, view);
    depot.step({ cans: state.stores.cans.count, wool: state.stores.wool.count });
    beltGoods.step(tune.get('level3scene.fake') ? [] : state.goods, now);
  });
  // (the sheep set out to look at their sizes ride with the trays: placed before the flock is drawn)
  if (sheep && riders) sheep.beforeStep(() => riders.step(viewAt(time.now)));
}

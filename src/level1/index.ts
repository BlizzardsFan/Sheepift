// The first level's rules on the page (only with ?dev=level1: src/levels/index.ts installs it; without
// it ctx.level1 stays as main.ts made it): the life of the sheep (./life.ts) and the host the things
// that take them over for a while stand in (../host/index.ts; the things: ../stations/**). What
// others may call is in ./api.ts.
import type { Ctx } from '../main';
import { meadowObstacles } from '../props/meadow-things';
import { growUp } from '../sheep/anim';
import type { SheepStyle } from '../sheep/anim';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildMoments } from '../sheep/moments';
import { withObstacles } from '../sheep/sim';
import { readTerrain } from '../world/params';
import type { Life, Stage } from './api';
import type { Stations } from '../host/api';
import { STAGES } from './api';
import { createGoing, heartEvery } from './going';
import type { GoingDeps } from './going';
import { createHearts } from './hearts';
import { keepLevel1Sheep } from './keep';
import { createLife } from './life';
import { foodOf, layersOfStage, sizeOf, styleOf, traitsOf } from './stages';
import { createStations } from '../host/index';

/** On window.__game.level1. */
export interface Level1Tools {
  life: Life;
  stations: Stations;
  setStage(id: number, stage: Stage): boolean;
}

export function installLevel1(ctx: Ctx, { sheep, grab }: { sheep: SheepHandle; grab: GrabHandle }): void {
  const { tune, bus, time } = ctx;
  const moments = buildMoments(ctx.scene, tune);

  // ----- the sheep's map: the stations' blocks stand on it
  let mapDirty = true;
  let mapSim: unknown = null;
  const applyMap = (): void => {
    const blocks = stations.all.flatMap((s) => s.blocks?.() ?? []);
    sheep.sim.setTerrain(withObstacles(withObstacles(readTerrain(tune), meadowObstacles(tune)), blocks));
    mapSim = sheep.sim;
    mapDirty = false;
  };
  tune.onChange((path) => {
    if (path.startsWith('world.') || path.startsWith('rocks.')) mapDirty = true;
  });

  const stations = createStations({
    tune,
    sim: () => sheep.sim,
    animOf: sheep.animOf,
    look: () => sheep.look,
    handBusy: grab.busy,
    handHeld: () => grab.held,
    moved: () => {
      mapDirty = true;
    },
    cued: (station, id) => bus.emit('station:cue', { station: station.name, id }),
    refused: (station, id, x, z) => bus.emit('sheep:refuse', { id, station: station.name, x, z }),
  });
  // A sheep is at a stage now: the sim and the picture follow it.
  const styles: Record<Stage, SheepStyle> = { lamb: styleOf(tune, 'lamb'), teen: styleOf(tune, 'teen'), adult: styleOf(tune, 'adult') };
  const follow = (id: number, stage: Stage): void => {
    const s = sheep.sim.get(id);
    if (!s) return;
    sheep.sim.setTraits(id, traitsOf(tune, stage));
    sheep.sim.setSize(id, sizeOf(tune, stage, s.bodySeed));
    sheep.setStyle(id, styles[stage]);
  };
  const staged = (id: number, stage: Stage, how: 'start' | 'born' | 'grew'): void => {
    follow(id, stage);
    const s = sheep.sim.get(id);
    const a = sheep.animOf(id);
    if (!s || !a) return;
    if (how === 'start') a.grow.x = s.scale;
    if (how !== 'grew') return;
    growUp(a, sheep.look, s.scale, tune.get('level1.growOver'), tune.get('level1.growStretch'), tune.get('level1.growWobble'), tune.get('level1.growStop'));
    const y = a.lift + 0.5 * sheep.topOf(id);
    moments.grow(s.x, y, s.z, s.scale, id * 7919 + STAGES.indexOf(stage) * 131, null);
    bus.emit('sheep:stage', { id, stage, x: s.x, y, z: s.z });
  };
  let births = 0;
  /** Until when a sheep that has just grown up may have a hat on. */
  const hatted = new Map<number, number>();
  bus.on('sheep:stage', ({ id }) => hatted.set(id, time.now + tune.get('stations.hatTime') + 0.5));
  let over = false;
  bus.on('level1:done', () => {
    over = true;
  });
  // The numbers of the stages changed: every sheep anew.
  let stagesDirty = false;
  tune.onChange((path) => {
    if (path.startsWith('level1.') || path.startsWith('sheep.') || path.startsWith('fleece.')) stagesDirty = true;
  });

  const num: GoingDeps['num'] & ((key: `heart${'Least' | 'Most'}${1 | 2 | 3}`) => number) = (key: string): number => tune.get(`level1.${key}` as 'level1.most');
  const life = createLife({
    sim: () => sheep.sim,
    most: () => tune.get('level1.most'),
    layers: (stage) => layersOfStage(tune, stage),
    food: (stage) => foodOf(tune, stage),
    ripeTime: () => tune.get('level1.ripeTime'),
    strayed: () => tune.get('level1.lambFar'),
    napTime: () => tune.get('level1.napTime'),
    staged,
    ripe(id, u) {
      const a = sheep.animOf(id);
      if (a) a.ripe = u;
    },
    heart: (id) => bus.emit('sheep:heart', { id }),
    heartEvery: () => heartEvery(tune.get('stations.houseLevel'), num),
    // (nor over the party hat it has for a while, just grown up)
    hidden: (id) => stations.ownerOf(id) !== null || (hatted.get(id) ?? -1) > time.now,
    busy: (id) => grab.busy(id) || stations.has(id),
    going: (id) => going.wants.of(id) !== null,
    toss(id, plan) {
      births++;
      const a = id * 2.399963;
      const [x, z] = sheep.sim.landingSpot(plan.toX ?? plan.x + Math.sin(a) * tune.get('level1.birthFar'), plan.toZ ?? plan.z + Math.cos(a) * tune.get('level1.birthFar'));
      stations.toss(
        id,
        plan.x,
        plan.y ?? 0,
        plan.z,
        {
          x,
          z,
          height: plan.height ?? tune.get('level1.birthHeight'),
          time: plan.time ?? tune.get('level1.birthTime'),
          size: 1,
          bounces: tune.get('level1.birthBounces'),
          then: () => bus.emit('sheep:first', { id, x, z }),
        },
        tune.get('level1.birthSize'),
      );
      bus.emit('sheep:born', { id, x: plan.x, z: plan.z });
    },
  });
  ctx.level1 = { on: true, life, stations };
  // (its sheep in the saved game: src/level1/keep.ts)
  keepLevel1Sheep(sheep, life, () => tune.get('level1.most'));

  // ----- where they go by themselves
  const going = createGoing({
    sim: () => sheep.sim,
    life,
    stations,
    arrive: stations.arrive,
    busy: (id) => grab.busy(id) || stations.has(id),
    houseLevel: () => tune.get('stations.houseLevel'),
    num,
  });
  /** The house there was: a bigger one, and every grown sheep has a heart. */
  let housed = 0;
  const hearts = createHearts(tune, {
    camera: ctx.camera,
    sheep,
    moments,
    *shown() {
      for (const [id, r] of life.records) if (r.heart && stations.ownerOf(id) === null) yield id;
    },
  });

  // No sheep is made of two here: laid on another, it is put down beside it.
  grab.merging(false);
  grab.addSink(stations.sink);
  grab.origin({ taken: stations.grabbed, back: stations.back });

  let seenSim = sheep.sim;

  // ----- window.__game: the rows of state().sheep, and level1 (what a test or a tool may do to a life)
  let registered = false;
  const register = (): void => {
    registered = true;
    const g = window.__game;
    if (!g) return;
    (g as unknown as { level1: Level1Tools }).level1 = { life, stations, setStage: life.setStage };
    g._register({
      state: () => ({
        sheep: [...life.records.keys()].map((id) => {
          const r = life.row(id);
          return { id, stage: r?.stage ?? null, grown: r?.grown ?? 0, full: r?.full ?? false, heart: r?.heart ?? false, at: stations.ownerOf(id)?.name ?? null, want: going.wants.of(id), pair: going.pairs.has(id) };
        }),
        level1: { room: life.room(), born: births, hearts: hearts.count, heartsAt: hearts.places, stations: stations.all.map((s) => ({ name: s.name, free: s.free(), inside: stations.inside(s) })) },
      }),
    });
  };

  time.onTick((dt) => {
    if (!registered) register();
    hearts.step(dt);
    moments.step(dt);
  });
  sheep.beforeStep((dt) => {
    if (sheep.sim !== seenSim) {
      seenSim = sheep.sim;
      going.reset();
      stations.reset();
      life.reset();
      housed = 0;
      births = 0;
      hatted.clear();
    }
    if (stagesDirty) {
      stagesDirty = false;
      for (const stage of STAGES) styles[stage] = styleOf(tune, stage);
      for (const [id, r] of life.records) follow(id, r.stage);
    }
    if (mapDirty || mapSim !== sheep.sim) applyMap();
    life.step(dt);
    const house = Math.round(tune.get('stations.houseLevel'));
    if (house > housed) life.freshHearts();
    housed = house;
    // (the level done: nobody sets off for a thing any more; those in one come out, ../stations/index.ts)
    if (!over) going.step(dt);
    stations.step(dt);
  });
}

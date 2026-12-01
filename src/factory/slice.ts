// The cannery taking over the meadow, on one slider (?dev=factory, tune `stage`): as the stage
// goes from 0 to 100 the meadow turns (the mood, tin red), the paving spreads, and the machine,
// the pen and the feeding rack come in and are swapped from early to mid to late, each with a
// bounce, the ground under it paved. They work as the stand-in cannery does (./index.ts, ?dev=can):
// a sheep let go over the machine's way in goes in and comes out as cans that hop to the can
// counter; the pen keeps its sheep in (the late one is a cabinet of cages); the rack holds its
// sheep still to eat. The late machine smokes and its lamps breathe.
//
// window.__game.factory (tests and tools):
//   stage(n)          set the stage (0..100); returns what it is
//   feed(id)          the sheep goes into the machine at once; false if there is none or it cannot
//   seat(kind, id, i) the sheep goes straight into place i of the 'feeder' or the 'cages'; false if it cannot
//   where()           map spots: the machine's way in, its foot, the pen, the rack's and the cages' places
//   screen(x, y, z)   a map point on the screen (client px)
// and __game.state().factory: { stage, ages, cans, shown, lying, flying, machine, inPen, feeder, cages, hops, smoke }.
import { BoxGeometry, Group, HalfFloatType, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, WebGLRenderTarget } from 'three';
import type { Mesh } from 'three';
import type { Ctx } from '../main';
import { createMood } from '../render/mood';
import { buildCanCounter } from '../hud/can-counter';
import type { Counter } from '../hud/counter';
import { addToScene } from '../props/add';
import { factoryModels } from '../props/factory-models';
import type { FactoryAge } from '../props/factory-models';
import { obstaclesOf } from '../props/meadow-things';
import { putDown } from '../sheep/anim';
import { buildGrabFx } from '../sheep/fx';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildMoments } from '../sheep/moments';
import { layersOf, withObstacles } from '../sheep/sim';
import type { FlyTarget } from '../wool/sim';
import { readTerrain } from '../world/params';
import { tilesOf } from '../world/tiles';
import type { TilePad } from '../world/tiles';
import { yardOf } from '../world/yard';
import { buildCanMeshes, newCan, readCanParams, stepCan } from './cans';
import type { Can } from './cans';
import { buildBackdrop } from './backdrop';
import { buildLateFx } from './late-fx';
import { buildMachine } from './machine';
import type { MachineShape } from './machine';
import { boxDist, cansFor, inBox, withBoxes } from './rules';
import type { Box } from './rules';
import { buildSeats } from './seats';
import type { Seat } from './seats';
import { buildClear, outOfCircles } from './clear';
import { createGlide, pullStopAt, pullStops } from './pull-steps';
import { ageAt, lineXs, moodAt, paveBlocks, runEnd, stepShare } from './stage';
import { buildPull } from './pull';
import { buildTerritory } from './territory';
import { BELT_SPOTS, CANNER_SPOTS, FEEDER_SPOTS, PEN_SPOTS } from './stage-spots';
import { buildModelCans } from './model-cans';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { buildStaged } from './staged';
import type { Staged } from './staged';

export interface SliceApi {
  stage(n: number): number;
  feed(id: number): boolean;
  seat(kind: 'feeder' | 'cages', id: number, i: number): boolean;
  where(): {
    mouth: { x: number; z: number; rim: number } | null;
    machine: Box | null;
    pen: Box | null;
    feeder: [number, number][];
    cages: [number, number][];
  };
  screen(x: number, y: number, z: number): [number, number];
}

/** A sheep hopping out of the way of a thing that has come in where it stood. */
interface Hop {
  id: number;
  t: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

const HOP_TIME = 0.42;
const HOP_HIGH = 0.9;
/** How far beyond a thing's outline a sheep is put when it has to make room (m). */
const HOP_CLEAR = 0.7;
const DEG = Math.PI / 180;
/** What draws the grass and the flowers (left out once the paving covers everything). */
const GRASS_MESHES = ['grass cards', 'grass blades', 'grass shells', 'flowers'];

/** The things on the stage, by their name in tune stage (stage.<name>X, <name>At, ...). */
type Thing = 'canner' | 'pen' | 'feeder' | 'belt1' | 'belt2' | 'tank';
const THINGS: readonly Thing[] = ['canner', 'pen', 'feeder', 'belt1', 'belt2', 'tank'];
/** The line, left to right. */
const LINE: readonly Thing[] = ['pen', 'belt1', 'feeder', 'belt2', 'canner'];
/** The meadow's wool things (levels 1, 2, 3 as the ages early, mid, late). */
type Wool = 'vac' | 'shear' | 'wash';
const WOOL: readonly Wool[] = ['vac', 'shear', 'wash'];


/** A spot in a thing's own frame (metres) on the map, the thing standing at (x, z) turned `turn`. */
function onMap(at: { x: number; z: number; turn: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(at.turn);
  const s = Math.sin(at.turn);
  return [at.x + lx * c + lz * s, at.z - lx * s + lz * c];
}

export function installSlice(ctx: Ctx, deps: { sheep: SheepHandle; grab: GrabHandle }): void {
  const { tune, time, scene, camera, renderer } = ctx;
  const { sheep, grab } = deps;
  const get = tune.get.bind(tune);

  const models = factoryModels();
  const fx = buildGrabFx(scene, tune);
  const moments = buildMoments(scene, tune);
  const cast = (m: Mesh): void => {
    m.castShadow = true;
    m.receiveShadow = false;
  };
  const root = new Group();
  root.name = 'factory-stage';
  addToScene(scene, root, { cast: true });
  const staged: Record<Thing, Staged> = {
    canner: buildStaged(tune, models, 'canner', { moments, cast }),
    pen: buildStaged(tune, models, 'pen', { moments, cast }),
    feeder: buildStaged(tune, models, 'feeder', { moments, cast }),
    belt1: buildStaged(tune, models, 'belt', { moments, cast }, 'belt1'),
    belt2: buildStaged(tune, models, 'belt', { moments, cast }, 'belt2'),
    tank: buildStaged(tune, models, 'tank', { moments, cast }),
  };
  const { canner, pen, feeder } = staged;
  for (const t of THINGS) if (t !== 'canner') root.add(staged[t].group);
  const lateFx = buildLateFx(root, tune);
  const backdrop = buildBackdrop(scene, root, tune, { moments });
  const territory = buildTerritory(scene, tune);
  const pull = buildPull(scene, camera, tune);
  const clear = buildClear(scene, tune, { moments });
  const glide = createGlide(get('stage.pull1Back'), get('stage.pull1Aim'));

  // ----- where they stand: end to end in a line, pen -> belt -> rack -> belt -> machine, each as
  // wide as its model. Up to the factory age the line is laid out for the early and mid
  // models; as the ground grows it spreads out to make room for the bigger late ones (`spread`).
  let spread = 0;
  const widthOf = (t: Thing, ages: readonly FactoryAge[]): number =>
    Math.max(...ages.map((a) => staged[t].size(a)?.x ?? 2.2 * staged[t].scaleOf(a)));
  /** Where a thing stands in the line, laid out for the late models. */
  const lineSpot = (prop: Thing): { x: number; z: number } => {
    const gap = get('stage.lineGap');
    const lateXs = lineXs(LINE.map((t) => widthOf(t, ['late'])), gap, get('stage.lineX'));
    const z = get('stage.lineLateZ');
    // the cloning tanks stand at the head of the line, left of the pen
    if (prop === 'tank') return { x: lateXs[0] - widthOf('pen', ['late']) / 2 - gap - widthOf('tank', ['late']) / 2 - get('stage.tankBehind'), z };
    return { x: lateXs[LINE.indexOf(prop)], z };
  };
  /** Where the yard's pen, rack and tank stand before the line (tune stage.<name>YardX / Z). */
  const yardSpot = (prop: Thing): { x: number; z: number } | null =>
    prop === 'pen' || prop === 'feeder' || prop === 'tank' ? { x: get(`stage.${prop}YardX` as 'stage.penYardX'), z: get(`stage.${prop}YardZ` as 'stage.penYardZ') } : null;
  const placeOf = (prop: Thing): { x: number; z: number; turn: number } => {
    const turn = get(`stage.${prop}Turn` as 'stage.cannerTurn') * DEG;
    const to = lineSpot(prop);
    const from = yardSpot(prop) ?? to;
    return { x: from.x + (to.x - from.x) * spread, z: from.z + (to.z - from.z) * spread, turn };
  };
  const place = (): void => {
    for (const t of THINGS) {
      if (t === 'canner') continue;
      const s = staged[t];
      const at = placeOf(t);
      s.group.position.set(at.x, 0, at.z);
      s.group.rotation.y = at.turn;
    }
  };
  place();

  // ----- things on a spot of their own, out of the line: the meadow's wool things. Which age
  // stands is asked every tick (`want`; some go with the factory age's run).
  interface Loose {
    s: Staged;
    at(): { x: number; z: number; turn: number };
    want(stage: number): FactoryAge | null;
  }
  /** Are the old buildings gone (the factory age's run has got that far)? */
  const oldGone = (): boolean => ageT >= get('stage.houseAfter');
  /** Has the straw started to go down (the yard's run has got that far)? */
  const strawDown = (): boolean => yardT > get('stage.strawAfter');
  const loose: Loose[] = WOOL.map((w) => {
    const s = buildStaged(tune, models, w, { moments, cast }, w, w, false);
    root.add(s.group);
    return {
      s,
      at: () => ({ x: get(`stage.${w}X` as 'stage.vacX'), z: get(`stage.${w}Z` as 'stage.vacZ'), turn: get(`stage.${w}Turn` as 'stage.vacTurn') * DEG }),
      want(stage) {
        if (get('stage.woolStays') ? oldGone() : strawDown()) return null;
        return ageAt(stage, { at: get(`stage.${w}At` as 'stage.vacAt'), mid: get(`stage.${w}Mid` as 'stage.vacMid'), late: get(`stage.${w}Late` as 'stage.vacLate') });
      },
    };
  });
  // ... and the yard's: a second pen and two feed silos (gone with the old buildings), a second
  // cloning tank left of the first (swapped for its late one in the factory age)
  const yardThing = (key: string, prop: 'pen' | 'tank' | 'silo', at: Loose['at'], want: Loose['want']): void => {
    const s = buildStaged(tune, models, prop, { moments, cast }, key, prop, prop !== 'silo');
    root.add(s.group);
    loose.push({ s, at, want });
  };
  yardThing(
    'pen2',
    'pen',
    () => ({ x: get('stage.pen2X'), z: get('stage.pen2Z'), turn: get('stage.pen2Turn') * DEG }),
    (stage) => (stage >= get('stage.pen2At') && !oldGone() ? 'mid' : null),
  );
  yardThing(
    'tank2',
    'tank',
    () => {
      // (right of the first in the yard, behind it at the head of the line: left of it would be
      // off the new ground)
      const gap = get('stage.lineGap');
      const fromX = get('stage.tankYardX') + widthOf('tank', ['mid']) + gap;
      const fromZ = get('stage.tankYardZ');
      const line = lineSpot('tank');
      const toZ = line.z - (staged.tank.size('late')?.z ?? 3) - gap;
      return { x: fromX + (line.x - fromX) * spread, z: fromZ + (toZ - fromZ) * spread, turn: get('stage.tankTurn') * DEG };
    },
    (stage) => (stage >= get('stage.tank2Late') ? 'late' : stage >= get('stage.tank2At') ? 'mid' : null),
  );
  for (const k of [1, 2] as const) {
    yardThing(
      `silo${k}`,
      'silo',
      () => ({ x: get(`stage.silo${k}X`), z: get(`stage.silo${k}Z`), turn: 0 }),
      (stage) => (stage >= get(`stage.silo${k}At`) && !oldGone() ? 'mid' : null),
    );
  }
  const placeLoose = (): void => {
    for (const l of loose) {
      const at = l.at();
      l.s.group.position.set(at.x, 0, at.z);
      l.s.group.rotation.y = at.turn;
    }
  };
  placeLoose();
  const looseBox = (l: Loose): Box | null => {
    const size = l.s.age ? l.s.size(l.s.age) : null;
    if (!size) return null;
    const at = l.at();
    return { x: at.x, z: at.z, hx: size.x / 2, hz: size.z / 2, turn: at.turn };
  };

  // ----- a second line on the new ground, late, only to look at (no rules)
  const copies = LINE.map((of) => {
    const s = buildStaged(tune, models, staged[of].prop, { moments, cast }, `${of}Copy`, of);
    root.add(s.group);
    return { of, s };
  });
  const placeCopies = (): void => {
    const xs = lineXs(LINE.map((t) => widthOf(t, ['late'])), get('stage.lineGap'), get('stage.line2X'));
    copies.forEach(({ of, s }, i) => {
      s.group.position.set(xs[i], 0, get('stage.line2Z'));
      s.group.rotation.y = get(`stage.${of}Turn` as 'stage.cannerTurn') * DEG;
    });
  };

  // ----- the machine: the stand-in's motion, the model of the age that stands
  const cannerSpots = (): (typeof CANNER_SPOTS)['early'] => CANNER_SPOTS[canner.age ?? 'early'];
  const shape: MachineShape = {
    at: () => placeOf('canner'),
    attach(body) {
      body.add(canner.group);
    },
    mouth() {
      const [x, y, z, r] = cannerSpots().mouth;
      const k = canner.scale();
      return { x: x * k, y: y * k, z: z * k, r: r * k };
    },
    chute() {
      const [x, y, z, dx, dz] = cannerSpots().chute;
      const k = canner.scale();
      const l = Math.hypot(dx, dz) || 1;
      return { x: x * k, y: y * k, z: z * k, dx: dx / l, dz: dz / l };
    },
    chimney() {
      const c = cannerSpots().chimneys[0] ?? [0, 1.5, 0];
      const k = canner.scale();
      return { x: c[0] * k, y: c[1] * k, z: c[2] * k };
    },
    lid() {},
    slosh() {},
  };
  const cans: Can[] = [];
  let canId = 0;
  let banked = 0;
  const canMeshes = buildCanMeshes(ctx);
  // the cans are drawn with the can of the machine's age when they popped out
  const modelCans = buildModelCans(root, tune, models);
  const canAge = new Map<number, FactoryAge>();
  let hitCounter: ((total: number) => void) | null = null;
  const shown = (): number => (get('factory.countWorth') ? banked * get('factory.canWorth') : banked);
  const machine = buildMachine(
    ctx,
    {
      sheep,
      moments,
      fx,
      popCan(x, y, z, vx, vy, vz, spin) {
        canAge.set(canId, canner.age ?? 'early');
        cans.push(newCan(canId++, x, y, z, vx, vy, vz, spin));
      },
    },
    shape,
  );

  // ----- the rack's slots and the cages: places a sheep stays in
  const scaled = (s: Staged, lx: number, lz: number): [number, number] => {
    const k = s.scale();
    return onMap(placeOf(s.key as Thing), lx * k, lz * k);
  };
  const feederSeats = buildSeats(ctx, { sheep, moments }, {
    spots: (): Seat[] =>
      feeder.age === null ? [] : FEEDER_SPOTS[feeder.age].slots.map(([x, z]) => {
        const [mx, mz] = scaled(feeder, x, z);
        return { x: mx, z: mz, y: 0, feed: get('factory.feed') };
      }),
    reach: () => get('factory.slotReach'),
    fall: () => get('factory.slotFall'),
    notes: () => get('factory.noteEvery'),
    ring: 0.85,
  });
  const cageSeats = buildSeats(ctx, { sheep, moments }, {
    spots: (): Seat[] =>
      pen.age !== 'late' ? [] : (PEN_SPOTS.late.cages ?? []).map(([x, y, z]) => {
        const [mx, mz] = scaled(pen, x, z);
        return { x: mx, z: mz, y: y * pen.scale(), feed: 0 };
      }),
    reach: () => get('factory.slotReach'),
    fall: () => get('factory.slotFall'),
    notes: () => 0,
    ring: 0.8,
  });

  // ----- the sheep's map: the machine, the rack and a cabinet stand in the way, an open pen is a fence
  const solidOf = (s: Staged, box: readonly [number, number, number, number] | undefined, at: { x: number; z: number; turn: number }): Box | null => {
    if (!box) return null;
    const k = s.scale();
    const [x, z] = onMap(at, box[0] * k, box[1] * k);
    return { x, z, hx: box[2] * k, hz: box[3] * k, turn: at.turn };
  };
  const machineBox = (): Box | null => (canner.age ? solidOf(canner, CANNER_SPOTS[canner.age].solid, placeOf('canner')) : null);
  const feederBox = (): Box | null => (feeder.age ? solidOf(feeder, FEEDER_SPOTS[feeder.age].solid, placeOf('feeder')) : null);
  const cabinetBox = (): Box | null => (pen.age ? solidOf(pen, PEN_SPOTS[pen.age].solid, placeOf('pen')) : null);
  const penBox = (): Box | null => (pen.age ? solidOf(pen, PEN_SPOTS[pen.age].inside, placeOf('pen')) : null);
  /** A thing with no spots of its own in the way: its model's foot. */
  const footBox = (t: Thing): Box | null => {
    const st = staged[t];
    const size = st.age ? st.size(st.age) : null;
    if (!size) return null;
    const at = placeOf(t);
    return { x: at.x, z: at.z, hx: size.x / 2, hz: size.z / 2, turn: at.turn };
  };
  const solids = (): Box[] =>
    [machineBox(), feederBox(), cabinetBox(), footBox('belt1'), footBox('belt2'), footBox('tank'), ...loose.map(looseBox)].filter((b): b is Box => b !== null);
  let mapSim: unknown = null;
  let mapDirty = true;
  /** Has this put anything on the sheep's map yet? (Until then the map is left as it was made.) */
  let mapOwn = false;
  const applyMap = (): void => {
    const p = penBox();
    const blocks = solids();
    mapDirty = false;
    if (blocks.length === 0 && !p && (!mapOwn || mapSim !== sheep.sim)) {
      mapSim = sheep.sim;
      return;
    }
    // (the meadow's rocks, bushes and fence, those still standing: ./clear.ts)
    const base = withObstacles(readTerrain(tune), obstaclesOf(clear.standing(), tune));
    sheep.sim.setTerrain(withBoxes(base, blocks, p ? [{ ...p, wall: get('factory.penWall') }] : []));
    mapOwn = blocks.length > 0 || p !== null;
    mapSim = sheep.sim;
  };
  tune.onChange((path) => {
    if (path.startsWith('stage.') || path.startsWith('factory.') || path.startsWith('world.') || path.startsWith('rocks.')) mapDirty = true;
    if (path.startsWith('stage.')) {
      place();
      placeLoose();
    }
  });

  // ----- making room: a sheep standing where a thing comes in hops out of its way (or, at an open
  // pen's fence, to whichever side of it is nearer)
  const hops: Hop[] = [];
  const busy = (id: number): boolean => grab.busy(id) || hops.some((h) => h.id === id) || sheep.sim.pinned(id);
  const makeRoom = (): void => {
    const blocks = solids();
    const p = penBox();
    const wall = get('factory.penWall');
    for (const s of sheep.sim.sheep) {
      if (s.held || busy(s.id)) continue;
      let to: [number, number] | null = null;
      for (const b of blocks) {
        const d = boxDist(b, s.x, s.z);
        if (d >= 0.25) continue;
        // straight out from the middle, past the outline
        const dx = s.x - b.x;
        const dz = s.z - b.z;
        const l = Math.hypot(dx, dz) || 1;
        let k = 0.5;
        while (boxDist(b, b.x + (dx / l) * k, b.z + (dz / l) * k) < HOP_CLEAR && k < 30) k += 0.25;
        to = [b.x + (dx / l) * k, b.z + (dz / l) * k];
      }
      if (!to && p) {
        const d = boxDist(p, s.x, s.z);
        if (Math.abs(d) < wall / 2 + 0.35) {
          const dx = s.x - p.x;
          const dz = s.z - p.z;
          const l = Math.hypot(dx, dz) || 1;
          const inside = d < 0 || Math.abs(d) < 0.05;
          let k = Math.hypot(s.x - p.x, s.z - p.z);
          if (inside) while (boxDist(p, p.x + (dx / l) * k, p.z + (dz / l) * k) > -HOP_CLEAR && k > 0) k -= 0.2;
          else while (boxDist(p, p.x + (dx / l) * k, p.z + (dz / l) * k) < HOP_CLEAR && k < 30) k += 0.2;
          to = [p.x + (dx / l) * Math.max(0, k), p.z + (dz / l) * Math.max(0, k)];
        }
      }
      if (to) {
        sheep.sim.hold(s.id);
        hops.push({ id: s.id, t: 0, fromX: s.x, fromZ: s.z, toX: to[0], toZ: to[1] });
      }
    }
  };

  /** A rock, bush or fence standing back up where a sheep is: the sheep hops off it. */
  let standWas = clear.standing();
  const rockRoom = (circles: readonly { x: number; z: number; r: number }[]): void => {
    for (const s of sheep.sim.sheep) {
      if (s.held || busy(s.id)) continue;
      const to = outOfCircles(circles, s.x, s.z, HOP_CLEAR);
      if (!to) continue;
      sheep.sim.hold(s.id);
      hops.push({ id: s.id, t: 0, fromX: s.x, fromZ: s.z, toX: to[0], toZ: to[1] });
    }
  };

  // ----- the stage
  const ages: Record<Thing, FactoryAge | null> = { canner: null, pen: null, feeder: null, belt1: null, belt2: null, tank: null };
  let lastMood = -1;
  let roomDue = false;
  /** Is the stage at the factory age? And how far into its run of events (game seconds; it runs back, twice as fast, once the stage is back below it). */
  let ageOn = false;
  let ageT = 0;
  /** The same for the yard (from stage.yardAt): the straw going down and the meadow cleared. */
  let yardOn = false;
  let yardT = 0;
  /** Has the last block's paving waited its turn in the factory age's run? */
  const lastBlockDue = (): boolean => ageT >= get('stage.paveAfter');
  const applyStage = (): void => {
    const stage = get('stage.amount');
    const now = time.now;
    for (const prop of THINGS) {
      const next = ageAt(stage, { at: get(`stage.${prop}At` as 'stage.cannerAt'), mid: get(`stage.${prop}Mid` as 'stage.cannerMid'), late: get(`stage.${prop}Late` as 'stage.cannerLate') });
      if (next === ages[prop]) continue;
      const was = ages[prop];
      ages[prop] = next;
      staged[prop].set(next, now);
      if (prop === 'canner' && next !== null) makeCounter();
      mapDirty = true;
      roomDue = true;
      // what was in a thing that is gone, or changed, is let out or moved along (./seats.ts)
      if (prop === 'feeder' && next === null) feederSeats.empty();
      if (prop === 'pen' && was === 'late') cageSeats.empty();
    }
    // the second line comes in late, a thing at a time
    copies.forEach(({ s: c }, i) => c.set(stage >= get('stage.line2At') + i * get('stage.line2Step') ? 'late' : null, now));
    // the mood follows, in steps of half a point (a mood step writes a hundred values); the paving
    // goes down block by block (stepPads); the factory age (the last block's stage) runs in the tick
    const last = blocks();
    ageOn = stage >= last[last.length - 1].at;
    yardOn = stage >= get('stage.yardAt');
    const mood = Math.round(moodAt(stage, get('stage.moodFrom'), get('stage.moodEnd')) * 2) / 2;
    if (mood !== lastMood && !(lastMood < 0 && mood === 0)) createMood(tune).set(mood, 'red');
    lastMood = mood;
  };
  tune.onChange((path) => {
    if (path.startsWith('stage.') && path !== 'stage.marks') applyStage();
  });

  // ----- the paving: the map a block at a time (each swept over from its right edge), and the
  // ground under each thing, a pad laid from its middle once it is in
  const blockLaid: number[] = [0, 0, 0, 0];
  const blocks = (): ReturnType<typeof paveBlocks> => {
    // (one block, the whole map, with the factory age)
    const edge = get('world.width') / 2 + get('stage.paveMargin');
    return paveBlocks(1, [get('stage.factoryAt')], [], edge);
  };
  let grassOff = false;
  /** Is the straw all down? Is the paving? (as of the last tick) */
  let strawAll = false;
  let paveAllNow = false;
  let growWas: number | null = null;
  const grassWas = new Map<string, boolean>();
  const padLaid: Record<Thing, number> = { canner: 0, pen: 0, feeder: 0, belt1: 0, belt2: 0, tank: 0 };
  const padSize: Record<Thing, [number, number]> = { canner: [0, 0], pen: [0, 0], feeder: [0, 0], belt1: [0, 0], belt2: [0, 0], tank: [0, 0] };
  const copyLaid: number[] = LINE.map(() => 0);
  let padsUsed = 0;
  let padKey = '';
  const tiles = tilesOf(tune);
  const yard = yardOf(tune);
  let strawWas = 0;
  let strawAllWas = false;
  const stepPads = (dt: number): void => {
    const pads: TilePad[] = [];
    const stage = get('stage.amount');
    const halfZ = get('world.depth') / 2 + get('stage.paveMargin');
    const all3 = blocks();
    all3.forEach((b, k) => {
      // (the last block is the factory age's: it waits its turn in that run)
      const want = stage >= b.at && (k < all3.length - 1 || lastBlockDue()) ? 1 : 0;
      const t = Math.max(get('stage.paveTime'), 1e-3);
      if (want > blockLaid[k]) blockLaid[k] = Math.min(1, blockLaid[k] + dt / t);
      else if (want < blockLaid[k]) blockLaid[k] = Math.max(0, blockLaid[k] - (2 * dt) / t);
      // eased: a quick start, a soft stop at the far edge
      const u = blockLaid[k];
      const e = 1 - (1 - u) * (1 - u);
      // (each block reaches a little into the one before it, which is down already: no seam between them)
      const right = k === 0 ? b.right : b.right + 0.4;
      if (u > 0) pads.push({ x: (b.left + right) / 2, z: 0, halfX: (right - b.left) / 2, halfZ, laid: e, sweepX: -1, sweepZ: 0 });
    });
    for (let k = blocks().length; k < blockLaid.length; k++) blockLaid[k] = 0;
    // all of it down (the last block reaches the left edge), or all of the straw: the grass and
    // the flowers are not drawn at all
    const paveAll = blocks().every((_, k) => blockLaid[k] >= 1);
    paveAllNow = paveAll;
    const all = paveAll || strawAll;
    if (all !== grassOff) {
      grassOff = all;
      for (const name of GRASS_MESHES) {
        const o = scene.getObjectByName(name);
        if (!o) continue;
        if (all) {
          grassWas.set(name, o.visible);
          o.visible = false;
        } else o.visible = grassWas.get(name) ?? o.visible;
      }
      // and it stops growing meanwhile (nothing of it is drawn; the growing is most of a still frame)
      if (all) {
        growWas = get('growth.speed');
        tune.set('growth.speed', 0);
      } else if (growWas !== null) {
        tune.set('growth.speed', growWas);
        growWas = null;
      }
    }
    const margin = get('stage.padMargin');
    for (const prop of THINGS) {
      const s = staged[prop];
      const want = s.age !== null ? 1 : 0;
      if (want > padLaid[prop]) padLaid[prop] = Math.min(1, padLaid[prop] + dt / Math.max(get('stage.padTime'), 1e-3));
      else if (want < padLaid[prop]) padLaid[prop] = Math.max(0, padLaid[prop] - dt / Math.max(get('stage.padTime') * 0.5, 1e-3));
      if (s.age) {
        const size = s.size(s.age);
        if (size) {
          // the box of its turned foot
          const at = placeOf(prop);
          const c = Math.abs(Math.cos(at.turn));
          const n = Math.abs(Math.sin(at.turn));
          padSize[prop] = [(size.x * c + size.z * n) / 2 + margin, (size.x * n + size.z * c) / 2 + margin];
        }
      }
      if (padLaid[prop] > 0) {
        const at = placeOf(prop);
        // (it lays no tiles of its own: on grass a thing stands on the grass; once paved, the pad
        // marks the ground it stands on for the stripes and soot round it)
        pads.push({ x: at.x, z: at.z, halfX: padSize[prop][0], halfZ: padSize[prop][1], laid: padLaid[prop], paves: false });
      }
    }
    // the second line's ground, a pad under each of its things as for the first. There are only
    // TILE_PADS of them: once the map is paved all over the blocks' pads tell nothing (the
    // shaders take it as paved everywhere, and the soot and stripes read only pads that grow from
    // their middle), so they make room. Before that the second line is not there anyway.
    const whole = paveAll;
    copies.forEach(({ s }, i) => {
      const want = whole && s.age !== null ? 1 : 0;
      const t = Math.max(get('stage.padTime'), 1e-3);
      if (want > copyLaid[i]) copyLaid[i] = Math.min(1, copyLaid[i] + dt / t);
      else if (want < copyLaid[i]) copyLaid[i] = Math.max(0, copyLaid[i] - dt / (t * 0.5));
    });
    if (copyLaid.some((u) => u > 0)) {
      for (let k = pads.length - 1; k >= 0; k--) if (pads[k].sweepX !== undefined) pads.splice(k, 1);
      copies.forEach(({ s }, i) => {
        const size = s.size('late');
        if (!(copyLaid[i] > 0) || !size) return;
        const turn = s.group.rotation.y;
        const c = Math.abs(Math.cos(turn));
        const n = Math.abs(Math.sin(turn));
        pads.push({ x: s.group.position.x, z: s.group.position.z, halfX: (size.x * c + size.z * n) / 2 + margin, halfZ: (size.x * n + size.z * c) / 2 + margin, laid: copyLaid[i], paves: false });
      });
    }
    padsUsed = pads.length;
    const key = `${whole};` + pads.map((p) => `${p.x},${p.z},${p.halfX.toFixed(3)},${p.halfZ.toFixed(3)},${p.laid.toFixed(4)}`).join(';');
    if (key !== padKey) {
      padKey = key;
      tiles.pads(pads, whole);
    }
  };

  // ----- the hand: let go over the machine's way in, a free slot of the rack, or a free cage
  grab.addSink({
    over: (_id, x, z, seeX, seeZ) => (canner.age ? machine.over(x, z, seeX, seeZ) : null),
    top: () => machine.mouth().rim + get('factory.hangOver'),
    cue: (id) => machine.hover(id),
    take(id, x, z, lift) {
      const s = sheep.sim.get(id);
      machine.swallow(id, x, z, lift, s ? cansFor(s.mass, layersOf(s), get('factory.canPerMass'), get('factory.canPerLayer')) : 1);
    },
    has: (id) => machine.has(id),
  });
  for (const seats of [feederSeats, cageSeats]) {
    let hover: { id: number | null; x: number; z: number } = { id: null, x: 0, z: 0 };
    grab.addSink({
      over(id, x, z, seeX, seeZ) {
        const d = seats.over(x, z, seeX, seeZ);
        if (d !== null) hover = { id, x, z };
        return d;
      },
      cue(id) {
        seats.hover(id, hover.x, hover.z);
      },
      take: (id, x, z, lift) => seats.take(id, hover.id === id ? hover.x : x, hover.id === id ? hover.z : z, lift),
      has: (id) => seats.has(id),
    });
  }

  // ----- the belts run: slats slide along their tops (only once a belt has landed)
  const slatToon = createToon(tune, { ...PLAIN_LOOK, light: get('stage.beltSlat'), mid: get('stage.beltSlat'), dark: get('stage.beltSlat') });
  tune.onChange((path) => {
    if (path === 'stage.beltSlat') slatToon.set({ light: get('stage.beltSlat'), mid: get('stage.beltSlat'), dark: get('stage.beltSlat') });
  });
  const SLATS = 16;
  const belts = (['belt1', 'belt2'] as const).map((key) => {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), slatToon.material, SLATS);
    mesh.name = `factory-${key}-slats`;
    mesh.count = 0;
    mesh.frustumCulled = false;
    addToScene(staged[key].group, mesh, { cast: false });
    return { s: staged[key], mesh };
  });
  const slat = new Matrix4();
  const stepBelts = (now: number): void => {
    const speed = get('stage.beltSpeed');
    const gap = Math.max(0.1, get('stage.beltGap'));
    for (const { s, mesh } of belts) {
      if (!s.age || now - s.since < get('stage.swapOut') + get('stage.popRise') + 0.15) {
        mesh.count = 0;
        continue;
      }
      const b = BELT_SPOTS[s.age];
      const k = s.scale();
      const long = 2 * b.halfLength * k;
      const shift = (((now * speed) % gap) + gap) % gap;
      let n = 0;
      for (let x = shift; x < long && n < SLATS; x += gap) {
        slat.makeScale(0.07, 0.03, 2 * b.halfWidth * k).setPosition(-b.halfLength * k + x, b.top * k + 0.015, b.z * k);
        mesh.setMatrixAt(n++, slat);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  // ----- the spots the rules use, as little balls (tune stage.marks)
  const markMesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshBasicMaterial({ color: '#ffd400', depthTest: false }), 24);
  markMesh.renderOrder = 10;
  markMesh.frustumCulled = false;
  markMesh.count = 0;
  addToScene(root, markMesh, { cast: false });
  const m4 = new Matrix4();
  const stepMarks = (): void => {
    if (!get('stage.marks')) {
      markMesh.count = 0;
      return;
    }
    const spots: [number, number, number, number][] = [];
    if (canner.age) {
      const m = machine.mouth();
      spots.push([m.x, m.rim, m.z, 0.18]);
      const k = canner.scale();
      const at = placeOf('canner');
      const [cx, cy, cz] = CANNER_SPOTS[canner.age].chute;
      const [x, z] = onMap(at, cx * k, cz * k);
      spots.push([x, cy * k, z, 0.12]);
      for (const c of CANNER_SPOTS[canner.age].chimneys) {
        const w = canner.worldOf(c[0], c[1], c[2]);
        if (w) spots.push([w[0], w[1], w[2], 0.1]);
      }
    }
    for (const s of [...feederSeats.spots(), ...cageSeats.spots()]) spots.push([s.x, s.y + 0.05, s.z, 0.14]);
    markMesh.count = Math.min(24, spots.length);
    spots.slice(0, 24).forEach(([x, y, z, r], i) => {
      m4.makeScale(r, r, r).setPosition(x, y, z);
      markMesh.setMatrixAt(i, m4);
    });
    markMesh.instanceMatrix.needsUpdate = true;
  };

  // ----- every tick
  sheep.beforeStep((dt) => {
    if (mapDirty || mapSim !== sheep.sim) applyMap();
    // paved all over: nothing to graze (only the sheep held in the rack eat, from its feed)
    sheep.sim.setBare(grassOff);
    if (roomDue) {
      roomDue = false;
      makeRoom();
    }
    for (const h of [...hops]) {
      h.t += dt;
      const u = Math.min(1, h.t / HOP_TIME);
      const e = u * u * (3 - 2 * u);
      sheep.sim.carry(h.id, h.fromX + (h.toX - h.fromX) * e, h.fromZ + (h.toZ - h.fromZ) * e);
      const a = sheep.animOf(h.id);
      if (a) a.lift = 4 * HOP_HIGH * u * (1 - u);
      if (u >= 1) {
        hops.splice(hops.indexOf(h), 1);
        if (sheep.sim.get(h.id)) {
          sheep.sim.release(h.id, h.toX, h.toZ);
          if (a) putDown(a, sheep.look);
        }
      }
    }
    machine.beforeStep(dt);
    feederSeats.beforeStep(dt);
    cageSeats.beforeStep(dt);
  });
  const target: FlyTarget = { x: 0, y: 0, z: 0, upX: 0, upY: 1, upZ: 0, size: 1 };
  let registered = false;
  const lateSpots = (s: Staged, spots: readonly (readonly [number, number, number])[]): [number, number, number][] =>
    s.age === 'late' ? spots.map(([x, y, z]) => s.worldOf(x, y, z)).filter((w): w is [number, number, number] => w !== null) : [];
  // Once every model is in: have each drawn once, out of the way, so the first time a thing comes
  // in the frame does not wait for its colour picture to go up or its shaders to be made.
  let warmed = false;
  const warm = (): void => {
    warmed = true;
    const maps = [...THINGS.flatMap((t) => staged[t].showAll()), ...copies.flatMap(({ s }) => s.showAll()), ...loose.flatMap(({ s }) => s.showAll()), ...backdrop.showAll()];
    lateFx.showAll();
    territory.showAll();
    markMesh.count = 1;
    for (const map of maps) renderer.initTexture(map);
    // the wool, ring and star of a landing are made on first use: make them now, far off to the side
    moments.grow(400, 0, 0, 0.1, 1);
    moments.cloud(400, 0, 0, 0.1, 1);
    // one whole draw, shadows and all (compile() alone leaves out the shadow pass and sprites),
    // into a target as the frame's own draw is (a different output, so different shaders)
    const was = renderer.getRenderTarget();
    const into = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
    renderer.setRenderTarget(was);
    into.dispose();
  };
  time.onTick((dt, now) => {
    if (!registered) {
      registered = true;
      register();
    }
    if (!warmed && THINGS.every((t) => staged[t].loaded) && copies.every(({ s }) => s.loaded) && loose.every(({ s }) => s.loaded) && backdrop.loaded) warm();
    for (const t of THINGS) staged[t].step(now);
    placeCopies();
    for (const { s } of copies) s.step(now);
    // the factory age's run: the camera draws back, the ground grows (the old fences go, the
    // railing goes up), the old map is paved, the old buildings go and the factory row comes up
    // (its clock stops once the run is over, so going back starts back at once: ./stage.ts runEnd)
    const end = runEnd({
      pullAfter: get('stage.pullAfter'),
      pullTime: get('stage.pullTime'),
      growAfter: get('stage.growAfter'),
      growTime: get('stage.growTime'),
      railAfter: get('stage.railAfter'),
      railTime: get('stage.railTime'),
      paveAfter: get('stage.paveAfter'),
      paveTime: get('stage.paveTime'),
      clearFall: get('stage.clearFall'),
      clearLead: get('stage.clearLead'),
      houseAfter: get('stage.houseAfter'),
    });
    ageT = ageOn ? Math.min(end, ageT + dt) : Math.max(0, Math.min(end, ageT) - 2 * dt);
    // the yard's run: the straw is swept over the meadow (eased as the paving is), clearing it
    const strawAfter = get('stage.strawAfter');
    const strawTime = Math.max(get('stage.strawTime'), 1e-3);
    const yardEnd = strawAfter + strawTime + get('stage.clearFall') + get('stage.clearLead') + 1;
    yardT = yardOn ? Math.min(yardEnd, yardT + dt) : Math.max(0, Math.min(yardEnd, yardT) - 2 * dt);
    const strawU = Math.min(1, Math.max(0, (yardT - strawAfter) / strawTime));
    strawAll = strawU >= 1;
    const strawLaid = 1 - (1 - strawU) * (1 - strawU);
    if (strawLaid !== strawWas || strawAll !== strawAllWas) {
      strawWas = strawLaid;
      strawAllWas = strawAll;
      yard.lay(strawLaid, strawAll);
    }
    // (the things on spots of their own: which age stands now, some going with the run)
    for (const l of loose) {
      const next = l.want(get('stage.amount'));
      if (next === l.s.age) continue;
      l.s.set(next, now);
      mapDirty = true;
      roomDue = true;
    }
    for (const l of loose) l.s.step(now);
    if (ageOn && !backdrop.on) backdrop.set(true, now - ageT + get('stage.houseAfter'));
    if (!ageOn) backdrop.set(false, now);
    backdrop.fences(ageOn || ageT > 0 ? ageT - get('stage.growAfter') : -1);
    backdrop.step(now);
    // (and the rocks, bushes and fence of the meadow as the straw gets to each, its trees as the paving does)
    clear.step(yardOn || yardT > 0 ? yardT : 0, ageOn || ageT > 0 ? ageT : 0);
    if (clear.standing() !== standWas) {
      // one has gone down (out of the sheep's way) or started to stand back up (a sheep where it
      // stood hops off it first, as for a thing coming in)
      const back = clear.standing().filter((t) => !standWas.includes(t));
      standWas = clear.standing();
      mapDirty = true;
      if (back.length > 0) rockRoom(obstaclesOf(back, tune));
    }
    const live = ageOn || ageT > 0;
    // (the line spreads out as the ground grows)
    const spreadNow = live ? stepShare(ageT, get('stage.growAfter'), get('stage.growTime')) : 0;
    if (spreadNow !== spread) {
      spread = spreadNow;
      place();
      placeLoose();
      mapDirty = true;
      roomDue = true;
    }
    if (live) {
      const feet: [number, number, number, number][] = [];
      for (const s of [...THINGS.map((t) => staged[t]), ...copies.map((c) => c.s)]) {
        const size = s.age ? s.size(s.age) : null;
        if (!size) continue;
        const [x, z] = s.toMap(0, 0);
        feet.push([x, z, size.x * 0.45, size.z * 0.45]);
      }
      territory.feet(feet);
    }
    territory.set(live ? stepShare(ageT, get('stage.growAfter'), get('stage.growTime')) : 0, ageT - get('stage.railAfter'), paveAllNow);
    // (where the camera is to be in the next frame: it goes there once this one is drawn)
    const ahead = ageOn ? ageT + dt : Math.max(0, ageT - 2 * dt);
    const pulled = live ? stepShare(ahead, get('stage.pullAfter'), get('stage.pullTime')) : 0;
    // (a step at a time: the factory age's run takes it to the first stop, each new thing after
    // that a stop further, ./pull-steps.ts; going back it glides to the first stop and the run
    // takes it the rest of the way)
    const stops = pullStops(tune);
    const stopNow = ageOn ? pullStopAt(get('stage.amount'), stops) : stops[0];
    const stepTime = get('stage.pullStepTime');
    glide.step(stopNow.back, stopNow.aim, dt, stepTime);
    const g = glide.ahead(dt, stepTime);
    pull.set(pulled * g.back, pulled * g.aim);
    // (the cloud over the far side grows and rises with the first step only: src/props/clouds.ts)
    const sky = scene.getObjectByName('clouds');
    if (sky) sky.userData.over = pulled;
    machine.step(dt, now);
    const ringA = feederSeats.step(dt, now);
    const ringB = cageSeats.step(dt, now);
    const ring = ringA ?? ringB;
    fx.ring(ring?.x ?? 0, ring?.z ?? 0, ring?.r ?? 0, ring?.cue ?? 0, now);
    fx.step(dt);
    moments.step(dt);
    stepPads(dt);
    // the machine smokes from every chimney once it has landed: white steam early, black smoke
    // late (with the stage); the late lamps breathe
    const landed = canner.age !== null && now - canner.since > get('stage.swapOut') + get('stage.popRise');
    const big = (st: Staged): number => (st.age ? st.scaleOf(st.age) / get('stage.unit') : 1);
    const chimneys = landed && canner.age ? CANNER_SPOTS[canner.age].chimneys.map(([x, y, z]) => canner.worldOf(x, y, z)).filter((w): w is [number, number, number] => w !== null).map(([x, y, z]): [number, number, number, number] => [x, y, z, big(canner)]) : [];
    const copyCanner = copies[copies.length - 1].s;
    const copyChimneys = copyCanner.age && now - copyCanner.since > get('stage.swapOut') + get('stage.popRise') ? lateSpots(copyCanner, CANNER_SPOTS.late.chimneys).map(([x, y, z]): [number, number, number, number] => [x, y, z, big(copyCanner)]) : [];
    lateFx.smokeFrom([...chimneys, ...copyChimneys, ...backdrop.chimneys()]);
    const stage = get('stage.amount');
    lateFx.sooty((stage - get('stage.smokeFrom')) / Math.max(1e-3, get('stage.smokeTo') - get('stage.smokeFrom')));
    const copyOf = (t: Thing): Staged => copies[LINE.indexOf(t)].s;
    lateFx.lampsAt([
      ...lateSpots(canner, CANNER_SPOTS.late.lamps),
      ...lateSpots(pen, PEN_SPOTS.late.lamps),
      ...lateSpots(feeder, FEEDER_SPOTS.late.lamps),
      ...lateSpots(copyOf('canner'), CANNER_SPOTS.late.lamps),
      ...lateSpots(copyOf('pen'), PEN_SPOTS.late.lamps),
      ...lateSpots(copyOf('feeder'), FEEDER_SPOTS.late.lamps),
    ]);
    lateFx.step(dt, now);
    stepMarks();
    const params = readCanParams(tune);
    counter?.target(target);
    for (let i = cans.length - 1; i >= 0; i--) {
      const c = cans[i];
      if (stepCan(c, dt, params, target)) {
        banked++;
        hitCounter?.(shown());
      }
      if (c.phase === 'done') {
        cans.splice(i, 1);
        canAge.delete(c.id);
      }
    }
    canMeshes.draw(modelCans.draw(cans, (id) => canAge.get(id) ?? 'early'));
    stepBelts(now);
    // the can counter hangs there once there is a machine (or a can)
    tagHolder.visible = canner.age !== null || banked > 0 || cans.length > 0;
  });
  tune.onChange((path) => {
    if (path.startsWith('factory.tin') || path.startsWith('factory.label')) canMeshes.applyLook();
  });
  // The can counter is made when the machine first comes in (made at all, even hidden, it changes
  // the picture a little: at stage 0 the picture is the default one). Its tick is then registered
  // after this one, so the number changes in the very frame a can lands.
  let counter: Counter | null = null;
  // (the counter shows and hides itself every tick: hide it from above, in a group of its own)
  const tagHolder = new Group();
  tagHolder.name = 'can-counter-holder';
  tagHolder.visible = false;
  const makeCounter = (): void => {
    if (counter) return;
    counter = buildCanCounter(ctx, (hit) => {
      hitCounter = hit;
    });
    scene.add(tagHolder);
    const tag = scene.getObjectByName('can-counter');
    if (tag) tagHolder.add(tag);
  };

  // ----- window.__game
  const project = new Vector3();
  const screen = (x: number, y: number, z: number): [number, number] => {
    camera.updateMatrixWorld();
    project.set(x, y, z).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return [r.left + ((project.x + 1) / 2) * r.width, r.top + ((1 - project.y) / 2) * r.height];
  };
  const api: SliceApi = {
    stage(n) {
      tune.set('stage.amount', n);
      return get('stage.amount');
    },
    feed(id) {
      const s = sheep.sim.get(id);
      if (!canner.age || !s || s.held || busy(id)) return false;
      const n = cansFor(s.mass, layersOf(s), get('factory.canPerMass'), get('factory.canPerLayer'));
      sheep.sim.hold(id);
      const m = machine.mouth();
      machine.swallow(id, s.x, s.z, m.rim + get('factory.hangOver'), n);
      return true;
    },
    seat(kind, id, i) {
      const s = sheep.sim.get(id);
      if (!s || s.held || grab.busy(id)) return false;
      return (kind === 'feeder' ? feederSeats : cageSeats).put(id, i);
    },
    where: () => ({
      mouth: canner.age ? machine.mouth() : null,
      machine: machineBox(),
      pen: penBox() ?? cabinetBox(),
      feeder: feederSeats.spots().map((s) => [s.x, s.z]),
      cages: cageSeats.spots().map((s) => [s.x, s.z]),
    }),
    screen,
  };
  function register(): void {
    const g = window.__game;
    if (!g) return;
    (g as unknown as { factory: SliceApi }).factory = api;
    g._register({
      state: () => {
        const p = penBox();
        return {
          factory: {
            stage: get('stage.amount'),
            ages: { ...ages },
            settled: THINGS.every((t) => staged[t].settled),
            loaded: THINGS.every((t) => staged[t].loaded) && copies.every(({ s }) => s.loaded) && loose.every(({ s }) => s.loaded),
            copies: copies.map(({ s }) => s.age),
            /** The things on spots of their own (the wool things, the yard's), by name: the age standing. */
            loose: Object.fromEntries(loose.map(({ s }) => [s.key, s.age])),
            failed: models.failed.slice(),
            cans: banked,
            shown: shown(),
            lying: cans.filter((c) => c.phase !== 'fly').length,
            flying: cans.filter((c) => c.phase === 'fly').length,
            machine: machine.state,
            inPen: p ? sheep.sim.sheep.filter((s) => !s.held && inBox(p, s.x, s.z)).map((s) => s.id) : [],
            feeder: feederSeats.sheepIn.slice(),
            cages: cageSeats.sheepIn.slice(),
            hops: hops.length,
            /** The meadow's rocks, bushes and fence still in the sheep's way. */
            rocksUp: clear.standing().length,
            /** Pads under the paving and the things (at most TILE_PADS). */
            pads: padsUsed,
            paved: blockLaid.slice(0, blocks().length),
            grassOff,
            smoke: lateFx.smoke,
            ageT,
            /** The yard's run: seconds in, how much of the straw is down (0..1), all of it? */
            yard: { t: yardT, laid: strawWas, all: strawAll },
            pulled: pull.shown,
            land: territory.shown,
          },
        };
      },
    });
  }
  applyStage();
}

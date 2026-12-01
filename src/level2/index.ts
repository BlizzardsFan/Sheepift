// The second level on the page (only with ?dev=level2: src/levels/index.ts installs it): the one
// fence round the field the flock lives in, and in it the way a sheep goes round (where each
// thing stands: ./plans.ts): the cloning machines at its back make lambs (./clone.ts,
// ./lambs.ts), which grow up at the milk bars at its left (./milk.ts); grown, a sheep
// eats at the troughs (./trough.ts) and, in full wool, strolls about the wool carts behind them
// (./stroll.ts), which take the wool of those that walk by (./vacuum.ts); bare, it goes back to
// the troughs. Also the sheep counter, and what tests and the panel may
// do (window.__game.level2). No gates: everything is
// inside the fence. The things take sheep over through the same host as the first level's
// (../host/index.ts), so the hand lets a sheep go into them the same way.
import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector3 } from 'three';
import type { Object3D } from 'three';
import { boxDist } from '../factory/rules';
import type { Box } from '../factory/rules';
import { readPop } from '../factory/staged';
import { buildCounter } from '../hud/counter';
import { createStations } from '../host/index';
import type { Stage } from '../level1/api';
import type { Ctx } from '../main';
import { meadowObstacles } from '../props/meadow-things';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { glance } from '../sheep/anim';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildMoments } from '../sheep/moments';
import { layersOf, withObstacles } from '../sheep/sim';
import type { Sheep } from '../sheep/sim';
import { buildBits } from '../stations/bits';
import type { WoolBank } from '../wool/bank';
import type { Terrain } from '../world/layout';
import { readTerrain } from '../world/params';
import { parseVariants } from '../world/variant';
import { buildLevel2Backdrop } from './backdrop';
import { installBelt } from './belt-install';
import { arrivalHold } from '../trans1/carry';
import { createClear } from './clear';
import { cloneBoxes as boxesOfClones, createClone } from './clone';
import { createLambs } from './lambs';
import { createLambLook } from './lambs-look';
import { createGiveWay } from './give-way';
import { createLandings, drawnNear, footDust } from './landing';
import { drinkFrom, eatFrom, halfWide, keepPad, troughFit, withThings } from './keep-off';
import { createCrouch, crouchVariant } from './crouch';
import { overThings as overThingsOf } from './over-things';
import type { TallBox } from './over-things';
import { dropNumbers } from './drop-spots';
import type { DropSpot } from './drop-spots';
import { buildDropSpotsView, ringVariant } from './drop-spots-view';
import type { DropWhole } from './drop-spots-view';
import { applyHopVariant } from './hop-sets';
import { createMakeRoom } from './make-room';
import { createMilk, MILK_LEVELS, milkBottlesAt, milkNumbers } from './milk';
import type { Milk } from './milk';
import type { Clone, CloneNumbers } from './clone';
import { keepLevel2Sheep } from './keep';
import { behindThings, fieldOf, floorBefore, hiddenBehind, inPen, insideFence, spotInPen } from './layout';
import type { Rect } from './layout';
import type { Pen } from './layout';
import { laidPlan, layoutNamed, layoutVariant } from './layouts';
import { moreLevels } from './more';
import type { Laid } from './layouts';
import { groundOf } from './place-rules';
import type { Ground } from './place-rules';
import type { Plan, PlanNumbers } from './plans';
import { drawSheepIcon, SHEEP_FILL } from './sheep-icon';
import { installStrawTufts } from './straw-tufts';
import { createTrough, mayWaitAt, noWaiting } from './trough';
import type { Trough } from './trough';
import { createStroll, strollPatch } from './stroll';
import { createTurner } from './turn';
import { createVacuum, inFan, vacuumNumbers } from './vacuum';
import type { Vacuum, VacuumNumbers } from './vacuum';
import { buildVacuumView, CART } from './vacuum-view';
import type { VacuumView } from './vacuum-view';
import { vacuumWindVariant } from './vacuum-wind';
import { buildLevel2View } from './view';
import { createWalker } from './walk';
import { createWallLook } from './wall-look';
import { soundStages } from '../audio/stage';
import { STAGE_OF, offerQuick } from '../flow/quick';

/** On window.__game.level2 (tests, the panel). */
export interface Level2Tools {
  /** The number of cloning machines (0: none), of wool carts (0: none; up to 3), the milk bars (0: none; 1 or 2) or troughs (1, 2, 3, as the shop sets it); returns what it is. */
  level(thing: 'clone' | 'shear' | 'milk' | 'troughs', n?: number): number;
  /** Every bottle of milk full again. */
  fillMilk(): void;
  /** Every free sheep's wool full. */
  full(): void;
  /** One more sheep on a free spot (on the side with fewer), or null when there may be no more. */
  add(): number | null;
  /** As if the belt were bought now: it runs in and the lambs go on it. */
  finish(): void;
  /** Put a sheep at a stage (to try a flock of all sizes). False for an unknown sheep. */
  stage(id: number, stage: Stage): boolean;
  /** Send a sheep walking to a spot (m; `pace`: times its stroll), as a stroll would; false for an unknown, held or sleeping one. */
  walkTo(id: number, x: number, z: number, pace?: number): boolean;
  /** Where a spot on the map is on the screen (client px). */
  screen(x: number, y: number, z: number): [number, number];
  /** How high (m) sheep `id`'s feet have to be at (x, z) to be over the things there (./over-things.ts). */
  overAt(id: number, x: number, z: number): number;
  /** Putting the things down by hand (./place.ts). */
  places: {
    /** Every thing where these places have it (null: where the page has them, or ?variant=layout=). */
    lay(laid: Laid | null): void;
    /** What the things cover as they stand, all of them, bought or not. */
    ground(): Ground;
  };
  machine: Clone;
  milk: Milk;
  /** The wool carts. */
  vacuum: Vacuum;
  trough: Trough;
}

/** A sheep that waits for a meal stands this much further off the things and the fence than it has to (m). */
const WAIT_CLEAR = 0.5;
/** ... and so far clear of the floor a cart's funnel reaches over (m: half a sheep's length). */
const FUNNEL_CLEAR = 1;
/** A grown sheep in full wool is about this high (m): what stands behind a machine lower than the line over its top is not seen. */
const SHEEP_HIGH = 1.5;
/** The puff of dust in a cloning machine's doorway as a lamb is thrown out is this wide (m). */
const DOOR_DUST = 0.6;
/** As drawn, the milk bar's posts reach this much (m) over its height, and the feed heaped in a trough this much over the trough (measured in the page). */
const MILK_OVER = 0.2;
const FEED_OVER = 0.25;
/** The ring and the star round a lamb that grows up are this many times the lamb across. */
const GROWN_MARKS = 2.4;

/** Everything in it, so that a change to a kept plan fails where it is made (only while developing). */
function frozen<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) frozen(v);
  }
  return o;
}

export function installLevel2(ctx: Ctx, { sheep, grab, wool }: { sheep: SheepHandle; grab: GrabHandle; wool?: WoolBank }): void {
  const { tune, time, bus, camera, renderer } = ctx;
  const get = tune.get.bind(tune);
  const num = (k: string): number => get(`level2.${k}` as 'level2.top');
  /** A ball of so many puffs of wool is this big (m): the one that flies to the counter. */
  const ballSize = (puffs: number): number => num('ballSize') * Math.cbrt(Math.max(0, puffs) / 6);
  // what flies out round a ball of wool as it goes off (the first level's: ../stations/index.ts)
  const tufts = buildBits(ctx.scene, camera, () => createToon(tune, { ...PLAIN_LOOK, light: get('sheepLook2.woolLight'), mid: get('sheepLook2.woolMid'), dark: get('sheepLook2.woolDark') }).material);
  const marks = buildMoments(ctx.scene, tune);

  // the straw lying on the floor in tufts
  installStrawTufts(ctx);

  /** How much bigger the things on the map are drawn, and so their sizes in the rules. */
  const big = (): number => num('propScale');

  // ----- where everything stands (./plans.ts)
  /** A trough's width in the rules and where a sheep eats at it: as wide as it is drawn, the sheep's coats clear of it (./keep-off.ts). */
  const fit = (): { wide: number; eat: number } => troughFit(tune);
  /** Where they stand: as the page has them, or another way to try beside it (./layouts.ts, ?variant=layout=). */
  const named = layoutNamed(layoutVariant(window.location.search));
  /** (or as they are put down by hand: ./place.ts) */
  let layout = named;
  const planNumbers = (): PlanNumbers => ({ ...fit(), milkTurn: num('milkTurn') });
  // (asked for many times a frame, for every place a sheep might wait at: the same plan is kept
  // while what it is made from stays the same; nothing changes a plan it is given)
  let kept: { layout: typeof layout; wide: number; eat: number; milkTurn: number | undefined; more: boolean; plan: Plan } | null = null;
  const plan = (): Plan => {
    const n = planNumbers();
    const more = moreLevels();
    const k = kept;
    if (k && k.layout === layout && k.wide === n.wide && k.eat === n.eat && k.milkTurn === n.milkTurn && k.more === more) return k.plan;
    const made = layout(n);
    if (import.meta.env.DEV) frozen(made);
    kept = { layout, wide: n.wide, eat: n.eat, milkTurn: n.milkTurn, more, plan: made };
    return made;
  };
  /** The troughs there are (1 to 3: bought 1, 2, 4 as 1, 2, 3). */
  const troughsNow = (): number => Math.min(3, Math.max(1, Math.round(num('troughs'))));
  /**
   * Along the troughs there are, the strips their sheep eat in: things on the sheep's map (also
   * while the belt runs: only the lambs go on it, and they never eat at the troughs).
   */
  const strips = (): Box[] => {
    const p = plan();
    // (and the floor behind the cloning machines: one there would not be seen)
    // (as far behind a machine as a grown sheep is not seen at all from the camera)
    const hidden = behindThings(cloneBoxes(), field(), hiddenBehind(cloneNumbers().height, SHEEP_HIGH, get(get('lens.on') ? 'lens.pitch' : 'camera.pitch')));
    return [...p.aprons.slice(0, 2 * troughsNow()), ...hidden];
  };

  // ----- the field: everything inside the one fence; nothing on it moves
  const field = (): Pen => fieldOf({ width: num('width'), depth: num('depth'), fenceIn: num('fenceIn'), wall: num('penWall') });

  // ----- the sheep's map: the field inside the fence (nothing outside it to stand on), and the things on the field stand on it
  let mapDirty = true;
  let mapSim: unknown = null;
  /** The sheep's map as last put together. */
  let map: Terrain | null = null;
  const applyMap = (): void => {
    const blocks = stations.all.flatMap((s) => s.blocks?.() ?? []);
    const ground = withObstacles(withObstacles(readTerrain(tune), meadowObstacles(tune)), blocks);
    // (the sheep keep their coats out of the things and the fence, and their heads: ./keep-off.ts)
    map = withThings(insideFence(ground, field()), [...trough.boxes(), ...vacuum.boxes(), ...cloneBoxes(), ...milk.boxes(), ...belt.boxes()], strips(), field(), keepPad(tune));
    sheep.sim.setTerrain(map);
    mapSim = sheep.sim;
    mapDirty = false;
    // (a sheep something new came down on hops off it)
    clear.moved();
  };
  /** At the start (and with every new flock) all the sheep are inside the fence. */
  const fenceUp = (): void => {
    const sim = sheep.sim;
    const p = field();
    sim.sheep.forEach((s, i) => {
      if (s.held || inPen(p, s.x, s.z)) return;
      const at = spotInPen(p, i, 1.2);
      sim.hold(s.id);
      sim.release(s.id, at.x, at.z);
    });
  };
  /**
   * A sheep that stands outside the fence and nobody has (none should: one let go out there comes
   * down inside) hops back in over it, to the nearest spot inside.
   */
  const strays = (): void => {
    const p = field();
    for (const s of sheep.sim.sheep) {
      if (s.held || inPen(p, s.x, s.z) || grab.busy(s.id) || stations.has(s.id) || stations.flying(s.id) || walker.has(s.id) || trough.has(s.id) || milk.has(s.id)) continue;
      const [x, z] = sheep.sim.landingSpot(s.x, s.z, s.id);
      walker.go(s.id, [{ x, z, hop: true, height: num('strayHop'), time: num('strayHopTime') }], num('walkPace'));
    }
  };
  tune.onChange((path) => {
    if (path.startsWith('world.') || path.startsWith('rocks.') || /^level2\.(width|depth|fenceIn|penWall|trough|shear|vacuum|clone|milk|propScale|keepShare)/.test(path) || path === 'level2Models.troughWide') mapDirty = true;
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
    floor: (id, x, z, toX, toZ) => overThings(id, x, z, toX, toZ),
    // (for the sounds, as on the first level: a spot looks up for the sheep in the hand; one is turned away)
    cued: (station, id) => bus.emit('station:cue', { station: station.name, id }),
    refused: (station, id, x, z) => bus.emit('sheep:refuse', { id, station: station.name, x, z }),
  });
  // Sheep turned round where they stand, little by little (./turn.ts): in the lines, at the belt, after a hop.
  const turner = createTurner({
    sim: () => sheep.sim,
    num: () => ({ rate: num('turnRate'), accel: num('turnAccel'), hop: num('hopTurn') }),
    busy: (id) => stations.has(id),
  });
  // The hops to try from the address bar (./hop-sets.ts), and the duck before a hop in (./crouch.ts).
  applyHopVariant(tune, window.location.search);
  const spitSlow = parseVariants(window.location.search).spit === 'slow';
  const ducks = crouchVariant(window.location.search);
  if (ducks !== null) tune.set('level2.hopCrouch', ducks);
  const crouch = createCrouch({ sim: () => sheep.sim, stations, num: () => ({ time: num('hopCrouch'), deep: num('hopCrouchDeep') }) });
  // Sheep that go somewhere a leg at a time: walking, and a small hop (./walk.ts).
  const walker = createWalker({ sim: () => sheep.sim, stations });
  stations.add(walker.station);
  // No sheep is made of two here: laid on another, it is put down beside it.
  grab.merging(false);
  grab.addSink(stations.sink);
  grab.origin({ taken: stations.grabbed, back: stations.back });
  // Let go, flung or sent back, a sheep comes down round the things and is knocked back off them,
  // never through (./over-things.ts). In the hand it is held at its own height whatever it is over,
  // as on the first level (?variant=l2floor=held, the default: lifted over the tall ones on its way
  // it went up the screen as the pointer went down, and stood still there); with l2floor=on it is
  // lifted over them in the hand as well, as it was; with l2floor=off neither, through them.
  const floorMode = parseVariants(window.location.search).l2floor;
  if (floorMode !== 'off') grab.floor((id, x, z, toX, toZ) => (floorMode !== 'on' && grab.held === id ? 0 : overThings(id, x, z, toX, toZ)));

  // The free sheep standing where one hops in to eat or drink hop off first (./make-room.ts).
  const room = createMakeRoom({
    sim: () => sheep.sim,
    tune,
    stageOf: (id) => lambs.stageOf(id),
    free: (id) => {
      const sim = sheep.sim;
      return !grab.busy(id) && !stations.has(id) && !walker.has(id) && !trough.has(id) && !milk.has(id) && !sim.pinned(id) && sim.tripOf(id)?.there !== false;
    },
  });

  // One on its way slows down for another that walks right before it (./give-way.ts).
  const giveWay = createGiveWay({ sim: () => sheep.sim, tune, stageOf: (id) => lambs.stageOf(id), num: () => ({ most: num('giveWay'), from: num('giveWayFrom') }) });

  // ----- the troughs: nothing to eat on the floor; the hungry sheep queue and eat at them, then stroll in full wool
  const trough = createTrough({
    num: () => ({
      ...fit(),
      behind: plan().behind,
      gap: num('queueSpace'),
      deep: num('queueDeep'),
      pace: num('troughPace'),
      fullLayers: get('fleece.perMass'),
      hopIn: num('troughHopIn'),
      hopInTime: num('troughHopInTime'),
      hopOut: num('troughHopOut'),
      hopOutTime: num('troughHopOutTime'),
      mealTime: num('mealTime'),
      mealPuffs: num('mealPuffs'),
      mealEvery: num('mealEvery'),
      mealFirst: num('mealFirst'),
      // (each of the first flock up to a meal's while later still)
      mealSpread: num('mealEvery'),
      feed: num('troughMeals'),
      refill: num('troughRefill'),
      drop: dropNumbers(num),
    }),
    pen: field,
    // (two rows to a trough, as many as there are)
    rows: () => plan().troughs.slice(0, 2 * troughsNow()),
    spare: () => plan().spare,
    // (the hungry with no room in a line wait behind where the lines stand, also those of the
    // troughs not there yet: on open floor, a sheep's width clear of the things, not before a
    // machine's door)
    around: () => plan().troughs,
    // (nor on the floor a cart's funnel reaches over: one that waits there for a meal stands in the funnel's mouth)
    mayWait: (x, z) => {
      const reach = vacuumNow().reach;
      return mayWaitAt(map ? -map.fieldSdf(x, z) : Infinity, get('sheep.edgeHard') + WAIT_CLEAR, x, z, [...cloneDoors(), ...vacuum.mouths().map((m) => floorBefore(m.x, m.z, m.nx, m.nz, reach, FUNNEL_CLEAR))]);
    },
    sim: () => sheep.sim,
    stations,
    busy: (id) => grab.busy(id) || walker.has(id) || milk.has(id),
    // (only a grown sheep: the lambs and teens grow up at the milk bars)
    may: (id) => lambs.isAdult(id),
    turn: turner,
    room,
    crouch,
    // (each stands as far off as its own coat reaches now)
    stand: (id) => {
      const s = sheep.sim.get(id);
      return eatFrom(tune, fit().wide, s?.scale ?? 1, s ? s.fleece / Math.max(s.mass, 1e-6) : undefined);
    },
    // (fed: a ring round it, bits of wool off its coat and a star over its head, as when a layer of wool grows on the meadow)
    fed: (id, x, z) => {
      bus.emit('level2:beat', { thing: 'trough', what: 'fed', id, x, z });
      const size = sheep.sim.get(id)?.scale ?? 1;
      marks.grow(x, 0.8 * size, z, 0.8 * size, (time.now * 1000 + id) | 0, { x, y: 1.5 * size, z });
    },
  });
  stations.add(trough.station);
  // (one shaken by hand is hungry at once too, as one a cart has taken the wool of is: it goes to
  // eat as soon as it is put down)
  bus.on('sheep:shear', ({ id, puffs }) => {
    if (puffs > 0 && sheep.sim.get(id)) trough.hungryNow(id);
  });

  // ----- the lambs (every new sheep is one) and the milk bars where they grow up
  // (grown up: a ring round it, a star and bits of wool off it, as in the first level; as big as the
  // sheep it becomes, not the lamb it was, to be seen from this far off)
  const look = createLambLook(tune, sheep, { grow: (x, y, z, size, seed, top) => marks.grow(x, y, z, size * GROWN_MARKS, seed, top) });
  const lambs = createLambs({
    num: () => ({ lambSips: num('lambSips'), teenSips: num('teenSips'), ripeTime: num('ripeTime') }),
    sim: () => sheep.sim,
    // (one at a bottle is the bar's: it presses it and pops it there)
    busy: (id) => grab.busy(id) || stations.has(id) || milk.has(id),
    staged: (id, stage, how) => {
      look.staged(id, stage, how);
      if (stage === 'adult' && how === 'grew') grownUp(id);
    },
    ripe: look.ripe,
    swelled: look.swelled,
  });
  /** A sheep grown up just now has level2.grownWool layers of wool on it (none: bare, hungry at once); in full wool it goes to be shorn before it eats. */
  soundStages((id) => (sheep.sim.get(id) ? lambs.stageOf(id) : null));
  const grownUp = (id: number): void => {
    const s = sheep.sim.get(id);
    if (!s) return;
    sheep.sim.setFleece(id, num('grownWool') * Math.max(1, s.mass));
    if (layersOf(s) >= get('fleece.perMass')) trough.fedNow(id);
  };
  const milk = createMilk({
    num: () => milkNumbers(num),
    // (a column along the left fence, drunk at from the right)
    row: () => plan().milk,
    sim: () => sheep.sim,
    stations,
    lambs,
    busy: (id) => grab.busy(id) || trough.has(id) || walker.has(id),
    may: (id) => {
      const s = sheep.sim.get(id);
      return !!s && inPen(field(), s.x, s.z);
    },
    ripe: look.ripe,
    // (grown under its bottle: tufts fly off it all round)
    beat: (what, at) => {
      bus.emit('level2:beat', { thing: 'milk', what, id: at.id, x: at.x, z: at.z });
      const s = what === 'pop' && at.id !== undefined ? sheep.sim.get(at.id) : undefined;
      if (s) tufts.wool(s.x, 0.8 * s.scale, s.z, 10, 7, 0.12, (time.now * 1013) | 0);
    },
    turn: turner,
    room,
    crouch,
    // (its muzzle at the teat, whatever size it is; grown, its head is level again, and it stands clear of the teat)
    stand: (id) => {
      const s = sheep.sim.get(id);
      return drinkFrom(tune, lambs.stageOf(id), s?.scale ?? 1, s ? layersOf(s) : 0, lambs.isAdult(id) ? 0 : num('milkTuck'));
    },
  });
  stations.add(milk.station);

  // ----- the counter: how many sheep there are (each once; a new one from the machine adds one)
  let hitCounter: ((total: number) => void) | null = null;
  const icon = new CanvasTexture(drawSheepIcon());
  icon.colorSpace = SRGBColorSpace;
  icon.minFilter = LinearMipmapLinearFilter;
  icon.magFilter = LinearFilter;
  icon.generateMipmaps = true;
  const counter = buildCounter(ctx, {
    name: 'sheep-counter',
    icon: { map: icon, fill: SHEEP_FILL },
    down: num('counterDown'),
    listen: (hit) => {
      hitCounter = hit;
    },
    stateKey: 'sheepCounter',
    stampIcon: 'sheep',
  });
  // (not shown: no level shows how many sheep there are; it still counts. ?variant=l2count=on: shown,
  // as it was. Hung under a hidden group, so that what looks for it by name still finds it and the
  // corner's paper takes it to be away, as the third level does with the meadow's)
  if (parseVariants(window.location.search).l2count !== 'on') {
    const shown = ctx.scene.getObjectByName('sheep-counter');
    if (shown) {
      const off = new Group();
      off.name = 'sheep-counter-off';
      off.visible = false;
      ctx.scene.add(off);
      off.add(shown);
    }
  }

  // ----- the wool carts (./vacuum.ts): they call nobody; one with wool on it that walks by is caught
  /** The sheep in full wool that stroll: grown, and nobody else's (not in the hand, at a trough, on its way or in a thing). */
  const woolly = (): Readonly<Sheep>[] =>
    sheep.sim.sheep.filter(
      (s) => lambs.isAdult(s.id) && (s.sated || layersOf(s) >= get('fleece.perMass')) && !s.held && !grab.busy(s.id) && !trough.has(s.id) && !walker.has(s.id) && !stations.has(s.id),
    );
  const vacuumNow = (): VacuumNumbers => vacuumNumbers(num, num('shearers'), plan().vacuums);
  const vacuum = createVacuum({
    num: vacuumNow,
    sim: () => sheep.sim,
    stations,
    // (any grown sheep with a whole layer of wool on it, nobody else's)
    passing: () => sheep.sim.sheep.filter((s) => lambs.isAdult(s.id) && layersOf(s) >= 1 && !s.held && !grab.busy(s.id) && !trough.has(s.id) && !walker.has(s.id) && !stations.has(s.id)),
    // (the hand may put one before a funnel: any grown sheep with a whole layer of wool on it)
    takes: (id) => {
      const s = sheep.sim.get(id);
      return !!s && lambs.isAdult(id) && layersOf(s) >= 1;
    },
    counted: (_n, id) => trough.hungryNow(id),
    // (out of the bag's mouth, with a pop: a ring where it was, a star on it, tufts of wool thrown out all round)
    launch(puffs, cart) {
      const { x, y, z } = vacuumView.bagMouth(cart);
      const size = ballSize(puffs);
      bus.emit('wool:launch', { x, y, z, worth: puffs, size });
      tufts.wool(x, y, z, 14 + Math.round(6 * size), 11 + 3 * size, 0.17 + 0.06 * size, (time.now * 1013) | 0);
      marks.grow(x, y, z, 1.1 + size * 0.7, (time.now * 1000) | 0, { x: x + 0.3, y: y + size, z });
    },
  });
  stations.add(vacuum.station);
  const stroll = createStroll({
    num: () => ({ rest: num('vacuumStrollRest'), pace: num('vacuumStrollPace') }),
    sim: () => sheep.sim,
    who: () => (num('vacuumStroll') >= 1 ? woolly() : []),
    // (round one of the carts there are, or anywhere in the field; on open floor, not before a machine's door)
    spot: (u, v, id) => {
      const round = plan().strolls.slice(0, vacuumNow().carts.length);
      const f = field();
      const all = { x0: f.x - f.hx, x1: f.x + f.hx, z0: f.z - f.hz, z1: f.z + f.hz };
      // (any cart's patch, or with level2.vacuumStrollPick 1 the patch of the cart whose funnel is nearest to it)
      const { k, across } = strollPatch(vacuum.mouths().slice(0, round.length), u, num('vacuumStrollPick'), sheep.sim.get(id));
      const r = num('vacuumStroll') >= 2 || round.length === 0 ? all : round[k];
      const x = r.x0 + (r.x1 - r.x0) * (r === all ? u : across);
      const z = r.z0 + (r.z1 - r.z0) * v;
      return mayWaitAt(map ? -map.fieldSdf(x, z) : Infinity, get('sheep.edgeHard') + WAIT_CLEAR, x, z, cloneDoors()) ? { x, z } : null;
    },
  });
  // The belt at the end (./belt-install.ts): only the lambs go on it (the next level has only
  // lambs), and while it runs every lamb is busy for everything else; the grown sheep stay.
  // (two that ride one after the other are as far apart as their coats are wide: ./keep-off.ts)
  const belt = installBelt(ctx, {
    field,
    sheep,
    grab,
    stations,
    walker,
    wool,
    moved: () => (mapDirty = true),
    turn: turner,
    half: (id) => {
      const s = sheep.sim.get(id);
      return s ? halfWide(tune, lambs.stageOf(id), s.scale, layersOf(s)) : 0;
    },
    line: () => plan().belt,
    goes: (id) => !lambs.isAdult(id),
    stageOf: (id) => lambs.stageOf(id),
    // (each one carried out of the picture: the sheep counter jumps, its number as it is)
    counted: () => hitCounter?.(sheep.sim.sheep.length),
    marks,
  });
  // Off whatever new comes down on it (./clear.ts).
  const clear = createClear({
    sim: () => sheep.sim,
    stations,
    // (a sheep outside the fence is left to strays(), which hops it back in over the fence)
    room: (x, z) => (map && inPen(field(), x, z) ? -map.fieldSdf(x, z) : Infinity),
    least: () => get('sheep.edgeHard'),
    may: (id) => arrivalHold.may(id),
  });
  stations.add(clear.station);

  // The cloning machines in a row along the back fence, each making a lamb now and then; the new
  // ones walk out of its door and a few steps on into the field.
  /** How far a machine's door is from its middle: as drawn, once the view is there to say (until then, and for the shape made in code: its side). */
  let cloneDoor = (): number | undefined => undefined;
  /** ... how far to the right of its middle, and half its size along the row and front to back, as drawn. */
  let cloneDoorSide = (): number | undefined => undefined;
  let cloneHalf = (): { w: number; d: number } | undefined => undefined;
  let cloneHigh = (): number | undefined => undefined;
  const cloneNumbers = (): CloneNumbers => {
    return {
      ...plan().clone,
      time: num('cloneTime'),
      halfW: cloneHalf()?.w ?? num('cloneHalfW') * big(),
      halfD: cloneHalf()?.d ?? num('cloneHalfD') * big(),
      height: num('cloneHeight') * big(),
      most: belt.active ? 0 : num('most'),
      door: cloneDoor(),
      doorSide: cloneDoorSide(),
      pace: num('walkPace'),
      spitFar: num('spitFar'),
      spitHigh: num('spitHigh'),
      spitTime: num('spitTime'),
      // (?variant=spit=slow: it sits dazed spitDaze s, as it did)
      daze: spitSlow ? num('spitDaze') : get('level2Feel.spitQuick'),
      quick: !spitSlow,
      lookGap: get('level2Feel.spitLookGap'),
    };
  };
  const clone = createClone({
    num: cloneNumbers,
    look: (id, yaw) => {
      const a = sheep.animOf(id);
      if (a) glance(a, sheep.look, yaw);
    },
    sim: () => sheep.sim,
    stations,
    walk: walker,
    // (every new sheep is a lamb)
    made: (id) => void lambs.born(id),
    veil: (id, on) => sheep.setHidden(id, on),
    beat: (what, at, id) => {
      bus.emit('level2:beat', { thing: 'clone', what, id, x: at?.x, z: at?.z });
      if (what === 'out') view.pop(time.now);
      // (a puff of dust in the doorway it is thrown out of)
      if (what === 'hop' && at) marks.cloud(at.x, 0.25, at.z, DOOR_DUST, (time.now * 1000) | 0);
    },
  });
  stations.add(clone.station);
  /** The cloning machines, for the sheep's map (they stand in the field: nobody walks through one). */
  const cloneBoxes = (): Box[] => boxesOfClones(clone.spots(), cloneNumbers());
  /** The floor before each machine's door, the way its own new sheep come out: nobody waits there. */
  const cloneDoors = (): Rect[] => {
    const ways = clone.ways();
    return cloneBoxes().flatMap((b, i) => noWaiting([b], ways[i].dx, ways[i].dz));
  };
  // what stands outside the fence (./backdrop.ts)
  const backdrop = buildLevel2Backdrop(tune, ctx.scene, field, ctx.time);
  // (the fence opens where the belt goes out over it)
  const view = buildLevel2View(
    tune,
    ctx.scene,
    field,
    clone,
    trough,
    milk,
    () => belt.boxes(),
    (i) => {
      const way = clone.ways()[i] ?? { dx: 0, dz: 1 };
      return Math.atan2(way.dx, way.dz);
    },
    // (a cell of a trough full again: a puff of dust over it)
    (x, y, z, wide) => marks.cloud(x, y, z, wide, (time.now * 1000) | 0),
    // (the milk bar grown comes down with its bounce: dust round its foot)
    () => {
      bus.emit('level2:beat', { thing: 'machine', what: 'land' });
      for (const box of milk.boxes()) footDust(marks, box, (time.now * 1000) | 0);
    },
  );
  const vacuumView: VacuumView = buildVacuumView(tune, ctx.scene, {
    num: vacuumNow,
    vacuum,
    sheep,
    ball: ballSize,
    dust: (x, z, wide) => marks.cloud(x, 0.15, z, wide, (time.now * 1000) | 0),
    // (?variant=l2wind=arcs|lines: the two ways the wind is drawn)
    wind: vacuumWindVariant(window.location.search),
  });
  // Where the hand may put a sheep (./drop-spots.ts), marked while one is in the hand: a ring round each spot of a trough or a milk bar, and each wool cart's whole fan.
  const dropSpots = buildDropSpotsView(tune, ctx.scene, {
    held: () => grab.held,
    things: (id) => [
      { name: 'trough', spots: trough.drops(id), under: trough.dropAt },
      { name: 'milk', spots: milk.drops(id), under: milk.dropAt },
    ],
    // (?variant=l2ring=slots: a ring round each spot, as it was; else one round each whole trough and round the milk bar)
    kind: ringVariant(window.location.search),
    wholes: (id) => {
      // (a trough's two rows are its two sides: the rows with one middle are one trough)
      const rows = trough.rows();
      const boxes = trough.boxes();
      const spots = trough.drops(id);
      const out: DropWhole[] = [];
      const troughs = new Map<string, DropWhole & { spots: DropSpot[] }>();
      let k = 0;
      rows.forEach((row, i) => {
        const key = `${row.x.toFixed(2)} ${row.z.toFixed(2)}`;
        let t = troughs.get(key);
        if (!t) {
          t = { name: `trough ${troughs.size}`, spots: [], body: boxes[i] ?? null, under: false };
          troughs.set(key, t);
          out.push(t);
        }
        for (let j = 0; j < row.places.length; j++, k++) {
          if (spots[k]) t.spots.push(spots[k]);
          if (trough.dropAt === k) t.under = true;
        }
      });
      const bar = milk.drops(id);
      if (bar.length) out.push({ name: 'milk', spots: bar, body: milk.boxes()[0] ?? null, under: milk.dropAt >= 0 });
      return out;
    },
    // (the floor a cart draws from, as the rules have it: one let go anywhere in it is caught there; over the cart itself, it goes to the spot before its lip)
    fans: (id) => {
      const n = vacuumNow();
      const spots = vacuum.drops(id);
      const s = sheep.sim.get(id);
      const angle = n.fan?.angle ?? Math.PI;
      return vacuum.mouths().map((m, k) => {
        const far = s ? inFan(m, s.x, s.z, angle) : null;
        return { x: m.x, z: m.z, nx: m.nx, nz: m.nz, angle, reach: n.reach, open: spots[k]?.open ?? false, under: vacuum.dropAt === k || (far !== null && far <= n.reach) };
      });
    },
  });
  // (a new sheep walks out of the door as drawn)
  cloneDoor = () => (view.props.on ? view.props.cloneDoor() : undefined);
  cloneDoorSide = () => (view.props.on ? view.props.cloneDoorSide() : undefined);
  cloneHalf = () => (view.props.on ? view.props.cloneHalf() : undefined);
  cloneHigh = () => (view.props.on ? view.props.cloneHigh() : undefined);
  mapDirty = true;
  // The cloud: further back and to the left, in the picture's top left corner beside the trees, and
  // bigger and higher as over the factory's ground (../props/clouds.ts reads userData.over).
  const cloud = ctx.scene.getObjectByName('clouds');
  if (cloud) {
    cloud.position.x = -num('cloudLeft');
    cloud.position.z = -num('cloudBack');
    cloud.userData.over = num('cloudOver');
  }
  // What is bought comes down with a bounce, a ring, a star and dust; the sheep on the spot hop off first (./landing.ts).
  const landings = createLandings({
    pop: () => readPop(tune),
    marks,
    // (one in the hand does not count; those ./clear.ts has just sent off it do: they are over it still)
    crowded: (box) => sheep.sim.sheep.some((s) => (!s.held || stations.has(s.id)) && boxDist(box, s.x, s.z) < get('sheep.edgeHard')),
    landed: (x, z) => bus.emit('level2:beat', { thing: 'machine', what: 'land', x, z }),
  });
  /** The things that land so, each with what is drawn of it. */
  const roots = new Map<string, Object3D>();
  const rootOf = (name: string): Object3D | null => {
    const found = roots.get(name) ?? ctx.scene.getObjectByName(name);
    if (found) roots.set(name, found);
    return found ?? null;
  };
  const landed = (): Parameters<typeof landings.step>[1] => {
    const drawn = (root: string, name: string) => (box: Box) => drawnNear(rootOf(root), name, box.x, box.z);
    const kind = (key: string, boxes: Box[], high: number, object: (box: Box) => ReturnType<typeof drawnNear>) => ({ key, things: boxes.map((box) => ({ box, high })), object: (i: number) => object(boxes[i]) });
    return [
      kind('clone', cloneBoxes(), cloneNumbers().height, drawn('level2-models', 'level2-clone-capsule')),
      kind('cart', vacuum.boxes(), CART.high * vacuumNow().long, drawn('level2-vacuum', 'level2-vacuum-cart-')),
    ];
  };
  const levels = (): void => {
    clone.set(num('clone'));
  };

  // ----- what a sheep in the air is held over and comes down round (./over-things.ts): each thing as high as it is drawn
  const tall = (): TallBox[] => {
    const high = (boxes: Box[], h: number): TallBox[] => boxes.map((b) => ({ ...b, high: h }));
    return [
      ...high(trough.boxes(), get('level2Models.troughHigh') + FEED_OVER),
      ...high(vacuum.boxes(), CART.high * vacuumNow().long),
      ...high(cloneBoxes(), cloneHigh() ?? cloneNumbers().height),
      ...high(milk.boxes(), get('level2Models.milkHigh') + MILK_OVER),
      ...high(belt.boxes(), Math.max(get('level2Belt.top'), 2 * get('level2Belt.roller'))),
    ];
  };
  /** How high a sheep's feet have to be at (x, z). */
  const overThings = overThingsOf(tune, () => sheep.sim, (id) => lambs.stageOf(id), tall);
  tune.onChange((path) => {
    if (path === 'level2.clone') levels();
  });
  levels();
  // (its sheep in the saved game: ./keep.ts)
  keepLevel2Sheep({ sheep, lambs, spot: (i) => spotInPen(field(), i, 1.2), most: () => num('most') });

  // ----- window.__game
  const project = new Vector3();
  let registered = false;
  /** The milk bar's numbers with every bottle out. */
  const everyBottle = (): ReturnType<typeof milkNumbers> => {
    const n = milkNumbers(num);
    return { ...n, count: milkBottlesAt(MILK_LEVELS, n.perLevel) };
  };
  /** One more sheep in the field (not the sim's own spawn, which goes anywhere on the map); null when the level holds no more. */
  const addOne = (): number | null => {
    const sim = sheep.sim;
    if (sim.sheep.length >= num('most')) return null;
    const at = spotInPen(field(), sim.sheep.length, 1.2);
    const [lx, lz] = sim.landingSpot(at.x, at.z);
    const s = sim.birth(lx, lz);
    sim.release(s.id, lx, lz);
    return s.id;
  };
  const fullAll = (): void => {
    for (const s of sheep.sim.sheep) if (!s.held && !stations.has(s.id)) sheep.sim.setFleece(s.id, 1000);
  };
  // (C + V + U's shortcuts, ../flow/quick.ts: the panel's "+ sheep" at a stage, and its "quick through"'s
  // flock, ./panel.ts QUICK_FLOCK: up to 24, every fleece full)
  offerQuick({
    sheep(size) {
      const id = addOne();
      if (id !== null) lambs.setStage(id, STAGE_OF[size]);
    },
    buyThen() {
      for (let k = sheep.sim.sheep.length; k < 24; k++) if (addOne() === null) break;
      fullAll();
    },
  });
  const register = (): void => {
    registered = true;
    const g = window.__game;
    if (!g) return;
    const tools: Level2Tools = {
      level(thing, n) {
        if (thing === 'troughs') {
          const key = `level2.${thing}` as const;
          if (n !== undefined) tune.set(key, Math.max(1, Math.min(thing === 'troughs' ? 4 : 3, Math.round(n))));
          return get(key);
        }
        const key = thing === 'clone' ? 'level2.clone' : thing === 'milk' ? 'level2.milk' : 'level2.shearers';
        // (the tune value's own range: up to 3 machines, 2 milk bars, 3 wool carts)
        if (n !== undefined) tune.set(key, Math.max(0, Math.round(n)));
        return get(key);
      },
      add: addOne,
      full: fullAll,
      screen(x, y, z) {
        project.set(x, y, z).project(camera);
        const box = renderer.domElement.getBoundingClientRect();
        return [box.left + ((project.x + 1) / 2) * box.width, box.top + ((1 - project.y) / 2) * box.height];
      },
      overAt: (id, x, z) => overThings(id, x, z),
      finish: () => bus.emit('market:buy', { id: 'belt', thing: 'belt', level: 1, price: 0 }),
      stage: (id, stage) => lambs.setStage(id, stage),
      walkTo: (id, x, z, pace) => sheep.sim.trip(id, { x, z, r: 0.3, pace }),
      places: {
        lay(laid) {
          layout = laid ? (n) => laidPlan(n, laid) : named;
          mapDirty = true;
        },
        ground: () => {
          const n = cloneNumbers();
          const v = vacuumNow();
          return groundOf(plan(), {
            pen: field(),
            ...fit(),
            gap: num('queueSpace'),
            cloneHalfW: n.halfW,
            cloneHalfD: n.halfD,
            cloneHigh: n.height,
            cartLong: v.long,
            cartWide: v.wide,
            reach: v.reach,
            milk: everyBottle(),
            beltWide: get('level2Belt.wide'),
            pitch: get(get('lens.on') ? 'lens.pitch' : 'camera.pitch'),
          });
        },
      },
      machine: clone,
      milk,
      fillMilk: () => milk.fill(),
      vacuum,
      trough,
    };
    (g as unknown as { level2: Level2Tools }).level2 = tools;
    g._register({
      state: () => ({
        level2: {
          sheep: sheep.sim.sheep.length,
          counted: vacuum.counted,
          shearing: [...vacuum.inside],
          vacuum: { ...vacuumView.state(), carts: vacuumNow().carts.length, mouths: vacuum.mouths(), caught: vacuum.caught.map((c) => ({ id: c.id, cart: c.cart, t: c.t })), bags: vacuumNow().carts.map((_, k) => vacuum.bag(k)), strolling: stroll.going.length },
          models: view.props.state(),
          backdrop: backdrop.state(),
          drops: dropSpots.state(),
          troughs: view.troughs?.state() ?? null,
          walking: sheep.sim.sheep.filter((s) => walker.has(s.id)).length,
          // (the sheep one of the things has just now: eating, drinking, hopping on or off it)
          stationed: sheep.sim.sheep.filter((s) => stations.has(s.id)).map((s) => s.id),
          wallLooked,
          inPen: sheep.sim.sheep.filter((s) => inPen(field(), s.x, s.z)).length,
          pen: field(),
          belt: belt.state(),
          clone: { level: clone.level, inside: clone.inside, made: clone.made, spots: clone.spots() },
          stages: lambs.count(),
          young: [...lambs.records].map(([id, r]) => ({ id, stage: r.stage })),
          milk: { bottles: milk.bottles.filter((b) => b.on).map((b) => ({ x: b.x, z: b.z, left: b.left, id: b.id, how: b.how })), waiting: milk.waiting },
          trough: {
            rows: trough.rows().length,
            places: trough.places,
            eats: trough.eats,
            lines: trough.lines,
            lineLengths: trough.lines.map((l) => l.length),
            spare: trough.spare.length,
            fed: trough.fed,
            feedLeft: trough.feedLeft,
            feedAt: trough.feedAt,
            at: trough.rows().map((r) => ({ x: r.x, z: r.z, places: r.places })),
          },
        },
      }),
    });
  };

  // A free sheep stopped by the fence or a thing looks away from it (./wall-look.ts).
  const wallLook = createWallLook(() => ({
    from: get('level2Feel.wallLookFrom'),
    to: 0.12,
    within: 0.6,
    ahead: 0.9,
    yaw: get('level2Feel.wallLookTurn'),
    rest: get('level2Feel.wallLookRest'),
  }));
  /** How many have looked away from a wall, and the last one (state().level2.wallLooked). */
  let wallLooked = { id: -1, t: 0, n: 0 };
  /** The number the sheep counter was last told. */
  let shown = -1;
  let lastBites: number[] = [];
  let lastSucked = new Set<number>();
  let lastBrewing = 0;
  time.onTick((dt, now) => {
    if (!registered) register();
    view.step(dt, now);
    vacuumView.step(dt, now);
    dropSpots.step(dt);
    landings.step(now, landed());
    belt.tick(dt);
    tufts.step(dt);
    marks.step(dt);
    if (map && get('level2Feel.wallLook') > 0) {
      const ground = map;
      const hard = get('sheep.edgeHard');
      const free = (id: number): boolean => !stations.has(id) && !trough.has(id) && !milk.has(id) && !walker.has(id);
      wallLook.step(
        now,
        sheep.sim.sheep.map((s) => ({ id: s.id, x: s.x, z: s.z, heading: s.heading, speed: s.speed, scale: s.scale, busy: s.held || !free(s.id) })),
        (x, z) => -ground.fieldSdf(x, z) - hard,
        (id, yaw) => {
          const a = sheep.animOf(id);
          if (a) glance(a, sheep.look, yaw);
          wallLooked = { id, t: now, n: wallLooked.n + 1 };
        },
      );
    }
    // (those the super wool cart has taken are no longer on the field: the counter goes down with each)
    const flock = sheep.sim.sheep.length - belt.gone;
    if (flock !== shown && hitCounter) {
      if (shown >= 0) bus.emit('level2:beat', { thing: 'flock', what: flock > shown ? 'more' : 'less' });
      shown = flock;
      hitCounter(flock);
    }
    // (for the sound: how many cloning machines are making a lamb now)
    const brewing = clone.inside.filter((x) => x !== null).length;
    if (brewing !== lastBrewing) bus.emit('level2:beat', { thing: 'clone', what: 'brew', n: brewing });
    lastBrewing = brewing;
    // (for the sound: the carts take sheep in and let them go; how many are being sucked at now)
    const sucked = new Set(vacuum.caught.map((c) => c.id));
    for (const id of sucked) if (!lastSucked.has(id)) bus.emit('level2:beat', { thing: 'cart', what: 'catch', id });
    for (const id of lastSucked) if (!sucked.has(id)) bus.emit('level2:beat', { thing: 'cart', what: 'free', id });
    if (sucked.size !== lastSucked.size) bus.emit('level2:beat', { thing: 'cart', what: 'suck', n: sucked.size });
    lastSucked = sucked;
    // (for the sound: a sheep at a trough takes a bite when the time since its last one starts again)
    const bites = trough.biteAt.flat();
    if (bites.some((b, i) => b < 0.1 && b < (lastBites[i] ?? Infinity))) bus.emit('level2:beat', { thing: 'trough', what: 'bite' });
    lastBites = bites;
  });
  sheep.beforeStep((dt) => {
    if (mapDirty || mapSim !== sheep.sim) {
      const fresh = mapSim !== sheep.sim;
      if (mapSim !== null && fresh) {
        stations.reset();
        // (a new flock: every sheep grown)
        lambs.reset();
        look.reset();
        turner.reset();
        crouch.reset();
        giveWay.reset();
        stroll.reset();
      }
      applyMap();
      if (fresh) fenceUp();
    }
    look.keep(lambs.isAdult);
    strays();
    // (come from the first level: not till the things are put down, src/trans1/arrive.ts)
    if (!arrivalHold.clear) clear.step(dt);
    walker.step(dt);
    trough.step(dt);
    // (the bars before the lambs: one ready at a bottle is pressed and popped there)
    milk.step(dt);
    lambs.step(dt);
    vacuum.step(dt);
    stroll.step(dt);
    clone.step(dt);
    belt.step(dt);
    giveWay.step();
    turner.step(dt);
    crouch.step(dt);
    stations.step(dt);
  });
  counter.start();
}

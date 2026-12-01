// The sheep on the page: builds the simulation (sim.ts), the meshes (mesh.ts) and wires the two
// together every tick through the poses of anim.ts. Also follows tune, and plugs the sheep
// into window.__game. The hand that picks them up is grab.ts.
import { Box3, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { InstancedMesh, Object3D } from 'three';
import type { Ctx } from '../main';
import { readTerrain } from '../world/params';
import type { Terrain } from '../world/layout';
import { askIdle, createAnim, idleOf, LEGS, makePose, nowAndThen, readSheepLook, restBox, fullLayers, layersOn, sheepPose, sheepShape, stepAnim, styleLook } from './anim';
import type { SheepAnim, SheepLook, SheepShape, SheepStyle, WoolFronts } from './anim';
import { drawnOf } from './drawn';
import { coatThick, readCoatLaw } from './fleece2';
import { buildSheepMeshes, WOOL_SHAPE_KEYS } from './mesh';
import { rulesHere } from '../levels/rules';
import { readSheepParams, REWARD_MODES } from './params';
import type { RewardMode } from './params';
import { createSheepSim, fleeceCapOf, layersOf, SHEEP_STATES, withObstacles } from './sim';
import { meadowObstacles } from '../props/meadow-things';
import { parseVariants } from '../world/variant';
import { IDLE_SPOT } from '../dev/idle-panel';
import { parseParams } from '../dev/params';
import { IDLE_KINDS, idlePlan } from './idle';
import type { IdleKind } from './idle';
import { buildMoments, HEART, NOTE, ZED } from './moments';
import { outsideParts, projectPoints } from './pick';
import { buildTreats } from './treat';
import type { GrassFood, Sheep, SheepSim, SheepState } from './sim';
import type { SheepParams } from './params';

export interface SheepHandle {
  /** The simulation in use. It is replaced by a new one when world.seed or sheep.count change. */
  readonly sim: SheepSim;
  /**
   * The world-space box around one sheep as it stands (wool, legs and head; it follows the
   * sheep's place, facing, size and jump height, not the swing of its head). Null for an unknown id.
   */
  boxOf(id: number, target?: Box3): Box3 | null;
  /**
   * Points on the sheep as it stands, world space: the wool's surface (taken as the ellipsoid in
   * its box), the head held level and the four feet on the ground. They follow its place, facing,
   * size and jump height but not the legs' swing, the head's movements or the breathing, so their
   * screen outline is steady while it walks. Written into `out` (grown as needed); null for an unknown id.
   * `feet` false leaves the four feet out: only the body and the head.
   */
  outlineOf(id: number, out?: Vector3[], feet?: boolean): Vector3[] | null;
  /**
   * The outline outlineOf() wrote last is two pieces, each to be taken by itself (a press in the
   * notch between a head and a back is the grass's): the points before this index are the body
   * and its wool, the ones from it on the head (and the feet, when asked for). 0: one piece.
   */
  readonly outlineCut: number;
  /** The sheep's own size in metres: nose to tail, side to side, ground to top. Does not change as it turns. */
  sizeOf(id: number): { length: number; width: number; height: number } | null;
  /**
   * Points on the outside of the sheep's wool as it is drawn now, every ball of it (the second
   * sheep's coat; false for none), in its own space at a size of 1: x across, y up from its feet, z
   * the way it faces. Read only.
   */
  coatPointsOf(id: number, put: (x: number, y: number, z: number) => void): boolean;
  /** The instanced meshes the sheep are drawn with, for a Raycaster. */
  readonly meshes: readonly InstancedMesh[];
  /** Which sheep a ray hit: pass the hit's `object` and `instanceId`. Null if it is not a sheep. */
  idAt(object: Object3D, instanceId: number | undefined): number | null;
  /** How a sheep is drawn from frame to frame (springs the hand writes into), or undefined. */
  animOf(id: number): SheepAnim | undefined;
  /** The look and the sim numbers in use now. */
  readonly look: SheepLook;
  readonly params: SheepParams;
  /** Set the look of one sheep apart (null: a sheep as any other). */
  setStyle(id: number, style: SheepStyle | null): void;
  /** The look and shape one sheep is drawn with. */
  lookOf(id: number): SheepLook;
  /**
   * Draw one sheep's body and coat in their colours multiplied by this one (null: as any other).
   * Only the second sheep; until some sheep is given one, nothing is drawn any differently.
   */
  setTint(id: number, colour: string | null): void;
  /**
   * Draw this sheep or not: hidden, it is in none of the meshes (one instance fewer, also in the
   * shadows), the others are drawn as they are, and nothing is rebuilt. Only the second sheep.
   */
  setHidden(id: number, hidden: boolean): void;
  /** The middle of its head as drawn last, world metres (null: not drawn yet), and how far its top is over that. */
  headOf(id: number, out?: Vector3): Vector3 | null;
  /** Run `fn` every tick before the sim steps (the hand moves the sheep it holds here). */
  beforeStep(fn: (dt: number) => void): void;
  /** Height of the top of a sheep's wool above its feet, metres, at its size now (0 for an unknown id). */
  topOf(id: number): number;
  /** Width of its wool across, metres (0 for an unknown id). */
  widthOf(id: number): number;
  /** Its wool seen from above: width across and length along it, metres. */
  footprintOf(id: number): { width: number; length: number };
}

/** outlineOf: rings of latitude (pole to pole) and points round each ring on the wool ellipsoid. */
const OUTLINE_RINGS = 6;
const OUTLINE_STEPS = 16;

/** Changing one of these moves the map outline under the sheep. */
const TERRAIN_KEYS: ReadonlySet<string> = new Set(['world.width', 'world.depth', 'world.corner']);

export function buildSheep(ctx: Ctx): SheepHandle {
  const { scene, tune, time, bus } = ctx;
  // ?variant=reward=stay|seek|rich|both|off: how better grass shows in the wool (tune reward.mode).
  const wanted = parseVariants(window.location.search).reward as RewardMode;
  if (REWARD_MODES.includes(wanted)) tune.set('reward.mode', wanted);
  // ?dev=idle: one sheep that only stands and does nothing of its own accord (the buttons of src/dev/idle-panel.ts ask it).
  const idleDev = parseParams(window.location.search).dev.has('idle');
  if (idleDev) {
    tune.set('sheep.count', 1);
    for (const key of ['weightGraze', 'weightWalk', 'weightJump', 'standMax'] as const) tune.set(`sheep.${key}`, 0);
    for (const key of ['awayEvery', 'stretchEvery', 'rearEvery', 'dashEvery', 'boundEvery', 'shakeEvery', 'napEvery'] as const) tune.set(`sheepMotion.${key}`, 0);
  }

  // the map, less the things standing on the paper (none unless rocks.on)
  const readGround = (): Terrain => withObstacles(readTerrain(tune), meadowObstacles(tune));
  let terrain: Terrain = readGround();
  let look: SheepLook = readSheepLook(tune);
  // The first level starts with a few grown sheep, all in full wool (tune level1.start).
  const rules = rulesHere();
  const readParams = (): SheepParams => {
    const p = readSheepParams(tune);
    if (rules.life) p.count = p.startFull = tune.get('level1.start');
    return p;
  };
  let params: SheepParams = readParams();
  // The sheep graze on ctx.grass; read through ctx each bite, as the ground may replace it.
  const grass: GrassFood = {
    graze: (x, z, radius, amount) => (bus.emit('sheep:chew', { x, z }), ctx.grass.graze(x, z, radius, amount)),
    fullnessAt: (x, z) => ctx.grass.fullnessAt(x, z),
    gradeAt: (x, z) => ctx.grass.gradeAt(x, z),
  };
  const newSim = (): SheepSim => createSheepSim({ terrain, seed: tune.get('world.seed'), params, grass });
  let sim = newSim();
  /** Put a sheep somewhere, facing some way, standing (tests and the dev tools: it is there at once). */
  const stand = (id: number, x: number, z: number, heading: number): boolean => {
    const s = sim.sheep.find((o) => o.id === id);
    if (!s || s.held || !Number.isFinite(x + z + heading)) return false;
    sim.hold(id);
    sim.release(id, x, z);
    // (the sim has no way to turn a sheep on the spot: its own record is written here, for these tools only)
    (s as Sheep).heading = Math.atan2(Math.sin(heading), Math.cos(heading));
    return true;
  };
  if (idleDev && sim.sheep[0]) stand(sim.sheep[0].id, IDLE_SPOT.x, IDLE_SPOT.z, IDLE_SPOT.heading);
  const flock = buildSheepMeshes(scene, tune);
  const treats = buildTreats(scene, tune);
  const moments = buildMoments(scene, tune);

  const anims = new Map<number, SheepAnim>();
  let shapes: SheepShape[] = [];
  let fronts: WoolFronts = [];
  let seenRevision = -1;
  const pose = makePose();
  /** Where the head's points began in the outline written last (outlineCut). */
  let cut = 0;
  /** How far off the ground each sheep was drawn last (for tests). */
  const lifts = new Map<number, number>();
  /** The sheep as drawn last, for the test hooks: the head's [yaw, pitch, left ear, right ear], its size and its turn about its nose line with every bounce on it (SheepPose). */
  const headsDrawn = new Map<number, [number, number, number, number, number, number]>();

  // Sheep whose look is set apart (setStyle), and the look of each style (made anew when tune changes).
  const styles = new Map<number, SheepStyle>();
  const styled = new Map<SheepStyle, SheepLook>();
  const lookOf = (id: number): SheepLook => {
    const style = styles.size > 0 ? styles.get(id) : undefined;
    if (!style) return look;
    let own = styled.get(style);
    if (!own) styled.set(style, (own = styleLook(look, style)));
    return own;
  };
  const dress = (id: number, a: SheepAnim): void => {
    const style = styles.get(id);
    a.hops = style?.hops ?? false;
    a.hopUp = style?.hopUp ?? 1;
    a.restless = style?.restless ?? 0;
    a.habits = style && look.v2 ? { ...look.v2, ...style.rates } : null;
  };
  /** Sheep that are not drawn (setHidden). */
  const hiddenIds = new Set<number>();
  /** Where each head was drawn last, world. */
  const heads = new Map<number, Vector3>();

  /** The meshes follow the flock: called when sheep were added or removed, or their builds changed. */
  const syncFlock = (): void => {
    seenRevision = sim.revision;
    // First the shapes alone, so the wool meshes exist; then again with the measured wool ends.
    flock.setFlock(sim.sheep.map((s) => s.id), sim.sheep.map((s) => sheepShape(s.bodySeed, lookOf(s.id))));
    fronts = flock.woolFronts();
    shapes = sim.sheep.map((s) => sheepShape(s.bodySeed, lookOf(s.id), fronts));
    const alive = new Set<number>();
    sim.sheep.forEach((s, i) => {
      alive.add(s.id);
      if (!anims.has(s.id)) {
        const a = createAnim(s, lookOf(s.id), shapes[i]);
        anims.set(s.id, a);
        if (styles.size > 0) dress(s.id, a);
      }
    });
    for (const id of [...anims.keys()]) if (!alive.has(id)) anims.delete(id);
    for (const id of [...styles.keys()]) if (!alive.has(id)) styles.delete(id);
    for (const id of [...heads.keys()]) if (!alive.has(id)) heads.delete(id);
    for (const id of [...hiddenIds]) {
      if (alive.has(id)) continue;
      hiddenIds.delete(id);
      flock.setHidden?.(id, false);
    }
    // Looks are kept only for the styles some sheep still has (a caller that makes a new style
    // object each time would otherwise pile them up).
    if (styled.size > 0) {
      const inUse = new Set(styles.values());
      for (const style of [...styled.keys()]) if (!inUse.has(style)) styled.delete(style);
    }
  };

  // Tune changes are only noted here and acted on at the next tick (main.ts redraws after any
  // change, also while paused), so a reset of fifty values rebuilds things once.
  const dirty = { flock: false, terrain: false, params: false, look: false, shape: false };
  tune.onChange((path) => {
    if (path === 'world.seed' || path === 'sheep.count') dirty.flock = true;
    // A new flock is made from the params, so a new count has to be read into them first.
    if (rules.life && path === 'level1.start') dirty.flock = dirty.params = true;
    if (path === 'sheep.count') dirty.params = true;
    else if (TERRAIN_KEYS.has(path) || path.startsWith('rocks.')) dirty.terrain = true;
    else if (path.startsWith('sheep.') || path.startsWith('fleece.') || path.startsWith('reward.') || path === 'sheepLook.length' || path === 'sheepLook.width') dirty.params = true;
    if (path.startsWith('sheepLook.') || path.startsWith('sheepLook2.') || path.startsWith('sheepMotion.') || path.startsWith('sheep.') || path.startsWith('fleece.') || path.startsWith('grab.') || path.startsWith('reward.')) dirty.look = true;
    if (WOOL_SHAPE_KEYS.has(path)) dirty.shape = true;
  });
  const applyTune = (): void => {
    if (dirty.terrain) {
      terrain = readGround();
      sim.setTerrain(terrain);
    }
    if (dirty.params) {
      params = readParams();
      sim.setParams(params);
    }
    if (dirty.flock) {
      sim = newSim();
      anims.clear();
      marked.clear();
      seenRevision = -1;
    }
    if (dirty.look) {
      look = readSheepLook(tune);
      styled.clear();
      for (const [id, a] of anims) dress(id, a);
      flock.applyLook();
      seenRevision = -1;
    }
    if (dirty.shape) {
      flock.rebuild();
      seenRevision = -1;
    }
    dirty.flock = dirty.terrain = dirty.params = dirty.look = dirty.shape = false;
  };

  // window.__game is installed after the scene is built and before the first tick.
  let registered = false;
  const register = (): void => {
    registered = true;
    window.__game?._register({
      state: () => ({
        sheep: sim.sheep.map((s) => ({
          id: s.id,
          x: s.x,
          z: s.z,
          heading: s.heading,
          state: s.state,
          command: s.command,
          y: s.y,
          mass: s.mass,
          fleece: s.fleece,
          fleeceCap: fleeceCapOf(params, s),
          // Better grass (tune reward): mean grade of the wool on it, grade of its last bite (0 with reward off).
          woolGrade: s.woolGrade,
          biteGrade: s.biteGrade,
          scale: s.scale,
          held: s.held,
          // Grazing: food per second the last bite brought (0 when not grazing), all food eaten,
          // and whether it is walking on to find more grass.
          food: s.food,
          eaten: s.eaten,
          seekGrass: s.seekGrass,
          // Bites you can see so far (the tugs: src/sheep/anim.ts), and seconds since the last one.
          tugs: anims.get(s.id)?.tugs ?? 0,
          sinceTug: anims.get(s.id)?.tugT ?? Infinity,
          // The second sheep: seconds since it was clicked and began its one hop (null: never).
          sinceTap: Number.isFinite(anims.get(s.id)?.tapT ?? Infinity) ? anims.get(s.id)!.tapT : null,
          // How far off the ground it is as drawn, metres (the sim's own height and the hops only the picture has), and its layers of wool as drawn.
          lift: lifts.get(s.id) ?? 0,
          coat: anims.get(s.id)?.coat ?? 0,
          // How the body hangs tilted, radians (SheepPose.swingX / swingZ without the bounces): in the hand, the lean.
          swingX: anims.get(s.id)?.swingX.x ?? 0,
          swingZ: anims.get(s.id)?.swingZ.x ?? 0,
          // The head as drawn: turned and pitched against the body, radians, and how far each ear is up (SheepPose).
          headYaw: headsDrawn.get(s.id)?.[0] ?? 0,
          headPitch: headsDrawn.get(s.id)?.[1] ?? 0,
          earL: headsDrawn.get(s.id)?.[2] ?? 0,
          earR: headsDrawn.get(s.id)?.[3] ?? 0,
          // ... and its size as drawn (its own scale times every bounce and swell on it), and its turn about its nose line with the wobbles on it.
          sizeDrawn: headsDrawn.get(s.id)?.[4] ?? 0,
          turnDrawn: headsDrawn.get(s.id)?.[5] ?? 0,
          // How far it is squashed (-) or stretched (+) just now, as a share of its height (the squash spring; its width goes the other way).
          squash: anims.get(s.id)?.squash.x ?? 0,
          // Its width across, metres (as widthOf).
          width: shapeOf(s.id) ? 2 * shapeOf(s.id)!.halfWidth * s.scale : 0,
          // The second sheep's idle moment that is on (src/sheep/idle.ts; null: none), and whether it sleeps.
          idle: anims.has(s.id) ? idleOf(anims.get(s.id)!) : null,
          asleep: s.asleep,
          // What the pointer can pick (src/sheep/pick.ts): the body and head outline, world [x, y, z]
          // points, and the four feet on the ground (not part of what picks it).
          outline: (handle.outlineOf(s.id, [], false) ?? []).map((v) => [v.x, v.y, v.z]),
          feet: (handle.outlineOf(s.id, []) ?? []).slice(-LEGS.length).map((v) => [v.x, v.y, v.z]),
          // For tests: signed distance to the map's outline the sim uses (metres; off the map is positive).
          fieldSdf: terrain.fieldSdf(s.x, s.z),
        })),
        reward: { mode: params.reward.mode, treats: treats.count, shown: treats.shown, crumbs: treats.crumbs },
        // The second sheep's moments: things in the air now, and sheep the pointer has pleased so far.
        moments: { count: moments.count, pleased: icons },
      }),
      setSheepState: (id, state) => {
        if (!SHEEP_STATES.includes(state as SheepState)) throw new Error(`setSheepState: unknown state ${state}`);
        if (!sim.command(id, state as SheepState)) throw new Error(`setSheepState: no sheep with id ${id}`);
      },
      setFleece: (id, fleece) => sim.setFleece(id, fleece),
      idle: (id, name) => {
        const s = sim.sheep.find((o) => o.id === id);
        const a = anims.get(id);
        if (!s || !a || !look.v2 || s.held) return false;
        // Asked for by hand: a sleeping sheep gets up first, one doing something else stands.
        if (s.asleep || s.state !== 'Idle') sim.command(id, 'Idle');
        if (name === 'wake') return true;
        if (!(IDLE_KINDS as readonly string[]).includes(name)) throw new Error(`idle: unknown moment ${name}`);
        const plan = idlePlan(name as IdleKind, look.v2);
        // (it stands for as long as the moment takes)
        if (Number.isFinite(plan.total)) (s as Sheep).stateDur = Math.max(s.stateDur, s.stateT + plan.total + 0.5);
        // No room the way it faces: it is turned round (and still none: it cannot).
        if (plan.far > 0 && !sim.dashClear(id, plan.far * s.scale)) {
          stand(id, s.x, s.z, s.heading + Math.PI);
          if (!sim.dashClear(id, plan.far * s.scale)) return false;
        }
        askIdle(a, name as IdleKind);
        return true;
      },
      stand,
    });
  };

  // The second sheep's moments (src/sheep/moments.ts). Per sheep: its mass and its layers of wool
  // when last seen.
  const marked = new Map<number, { mass: number; shown: number; joy: number; note: boolean; rest: number; zed: number }>();
  const star = new Vector3();
  /** Sheep the pointer has pleased so far (for tests). */
  let icons = 0;
  const at = new Vector3();
  // Where the pointer is over the meadow (at about the height of a sheep's middle), or off the page.
  // `still`: seconds it has been all but standing (slower than tune sheepMotion.joyStill).
  // `px`, `py`: where it is on the canvas (CSS px), and the canvas's size then.
  const pointer = { on: false, x: 0, z: 0, lastX: 0, lastZ: 0, still: 0, down: false, px: 0, py: 0, w: 1, h: 1 };
  const rim: Vector3[] = [];
  const flat: number[] = [];
  /** Is the pointer on this sheep as the hand would pick it (inside its outline on the page)? */
  const pointerOn = (id: number): boolean => {
    const pts = handle.outlineOf(id, rim, false);
    ctx.camera.updateMatrixWorld();
    return pts !== null && projectPoints(pts, ctx.camera, pointer.w, pointer.h, flat) && outsideParts(flat, handle.outlineCut, pointer.px, pointer.py) === 0;
  };
  // Something else is in the hand (a piece of grass, a bag of seed): no sheep is pleased by the pointer then.
  let handFull = false;
  bus.on('grass:cut', () => (handFull = true));
  bus.on('grass:paste', () => (handFull = false));
  bus.on('grass:cancel', () => (handFull = false));
  bus.on('shop:buy', () => (handFull = true));
  bus.on('seed:sow', () => (handFull = false));
  bus.on('seed:refund', () => (handFull = false));
  const caster = new Raycaster();
  const ndc = new Vector2();
  const level = new Plane(new Vector3(0, 1, 0), -0.7);
  const onPointer = (e: PointerEvent): void => {
    const r = ctx.renderer.domElement.getBoundingClientRect();
    pointer.on = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && r.width > 0;
    pointer.down = e.buttons !== 0;
    pointer.px = e.clientX - r.left;
    pointer.py = e.clientY - r.top;
    pointer.w = r.width;
    pointer.h = r.height;
    if (!pointer.on) return;
    caster.setFromCamera(ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), ctx.camera);
    if (caster.ray.intersectPlane(level, at)) {
      pointer.x = at.x;
      pointer.z = at.z;
    } else pointer.on = false;
  };
  window.addEventListener('pointermove', onPointer);
  window.addEventListener('pointerdown', onPointer);
  window.addEventListener('pointerup', onPointer);
  document.addEventListener('pointerleave', () => {
    pointer.on = false;
  });
  // Put down: pleased once it has landed. A shake that takes wool: eyes shut; the last of it: a cloud.
  // Picked up, and when in game time; and the sheep that was only clicked (let go at once).
  const taken = { id: -1, at: 0, tapped: false };
  bus.on('sheep:grab', ({ id }) => {
    taken.id = id;
    taken.at = time.now;
    taken.tapped = false;
  });
  window.addEventListener('pointerup', () => {
    // (grab.tapPat: a click is a pat and picks nothing up; a sheep that was picked up was not clicked.)
    if (tune.get('grab.tapPat') > 0) return;
    if (taken.id < 0 || time.now - taken.at > tune.get('sheepMotion.tapPress')) return;
    taken.tapped = true;
    const a = anims.get(taken.id);
    if (a && look.v2) a.tossed = true;
  });
  bus.on('sheep:drop', ({ id }) => {
    const a = anims.get(id);
    const m = marked.get(id);
    const tapped = taken.id === id && taken.tapped;
    if (taken.id === id) taken.id = -1;
    if (a) a.tossed = false;
    if (!look.v2 || !a || !m) return;
    // Clicked: the hand threw it up and it has come down, that was its hop; pleased at once.
    // Carried and put down: pleased once it has settled.
    if (tapped) a.tapT = 0;
    a.joyT = tapped ? -1e-6 : -0.45;
    // Put down out of the hand it is pleased (the smile, the note) without the wobble of its body (sheepMotion.dropShake).
    a.joyShake = tune.get('sheepMotion.dropShake');
    m.joy = a.joyT;
    m.note = true;
    m.rest = tune.get('sheepMotion.joyRest');
  });
  // Patted on the head: pleased at once, with a note (no hop: it was pressed down, it comes back up).
  bus.on('sheep:pat', ({ id }) => {
    const a = anims.get(id);
    const m = marked.get(id);
    if (!look.v2 || !a || !m) return;
    a.tapT = 0;
    a.joyT = -1e-6;
    m.joy = a.joyT;
    m.note = true;
    m.rest = tune.get('sheepMotion.joyRest');
  });
  bus.on('sheep:shear', ({ id, x, y, z }) => {
    const a = anims.get(id);
    const s = sim.get(id);
    if (!look.v2 || !a || !s) return;
    a.winceT = 0;
    // (its last layer: a merged sheep is shorn with less than one layer on it, a few puffs)
    if (layersOf(s) < 1) moments.cloud(x, y, z, handle.widthOf(id), id * 7919 + (time.frame & 1023));
  });
  /** Held by the hand (not by something on the meadow). */
  const inHand = (o: Readonly<Sheep>): boolean => o.held && !anims.get(o.id)?.placed;
  const markMoments = (s: Readonly<Sheep>, i: number, a: SheepAnim, dt: number): void => {
    const look = lookOf(s.id);
    let m = marked.get(s.id);
    if (!m) marked.set(s.id, (m = { mass: s.mass, shown: a.shown, joy: a.joyT, note: false, rest: 0, zed: 0 }));
    // Two made one: the wool of both is on it, nothing grew.
    if (s.mass !== m.mass) {
      m.mass = s.mass;
      m.shown = a.shown;
    }
    const layers = fullLayers(look);
    // A whole layer more (on the ground): a star on top of the coat, a ring round the whole sheep, bits of wool off its outline.
    if (a.shown > m.shown && !s.held) {
      const up = (look.clear + shapes[i].halfHeight) * a.grow.x;
      const top = flock.coatAt?.(i, a.shown * 3 + s.bodySeed, star) ?? null;
      bus.emit('sheep:grow', { id: s.id, x: top?.x ?? s.x, y: top?.y ?? s.y + up, z: top?.z ?? s.z, puffs: Math.floor(Math.max(0, s.fleece) + 1e-9), full: a.shown >= layers });
      moments.grow(s.x, s.y + up, s.z, a.grow.x, s.id * 7919 + a.shown * 131 + (time.frame & 1023), top);
    }
    m.shown = a.shown;
    // The pointer: an idle sheep looks at it now and then; resting on a sheep, it pleases it.
    const busy = sim.sheep.some(inHand);
    const dx = pointer.x - s.x;
    const dz = pointer.z - s.z;
    const far = Math.hypot(dx, dz);
    let yaw = (Math.atan2(dx, dz) - s.heading) % (2 * Math.PI);
    if (yaw > Math.PI) yaw -= 2 * Math.PI;
    if (yaw < -Math.PI) yaw += 2 * Math.PI;
    // Resting on this sheep: on it, all but still, nothing pressed, nothing in the hand.
    const free = !busy && !handFull && !pointer.down && !ctx.press.busy;
    const over = pointer.on && free && !s.held && !s.asleep && far < 2 * s.scale && pointer.still >= tune.get('sheepMotion.joyDwell') && pointerOn(s.id);
    const glances = tune.get('sheepMotion.gazeGap') > 0 && nowAndThen(a.clock, tune.get('sheepMotion.gazeGap'), tune.get('sheepMotion.gazeTime'), s.bodySeed ^ 0x1b3d) > 0;
    // (It does not turn its head to a pointer just beside it: a press there is the grass's, and its head would be in the way.)
    a.gazeOn = pointer.on && !s.held && (over || (s.state === 'Idle' && far > 2.4 * s.scale && far < tune.get('sheepMotion.gazeFar') && glances));
    // (Pleased by being put down, it does not turn its head to a pointer just beside it either: only to one that rests on it, or is well away.)
    if (pointer.on) a.gazeYaw = over || far > 2.4 * s.scale ? yaw : 0;
    m.rest -= dt;
    if (over && m.rest <= 0 && s.state !== 'Jump') {
      bus.emit('sheep:pleased', { id: s.id });
      icons++;
      a.joyT = -1e-6;
      m.note = false;
      m.rest = tune.get('sheepMotion.joyRest');
    }
    if (m.joy < 0 && a.joyT >= 0 && !s.held) {
      const up = (look.clear + 2 * shapes[i].halfHeight) * a.grow.x + tune.get('sheepMotion.iconUp') * a.grow.x;
      const out = 0.95 * shapes[i].halfLength * a.grow.x;
      // (which, on this level: src/levels/rules.ts)
      moments.icon(m.note || rules.pleased === 'note' ? NOTE : HEART, s.x + Math.sin(s.heading) * out, s.y + up, s.z + Math.cos(s.heading) * out, tune.get('sheepMotion.iconSize') * Math.max(1, a.grow.x) ** 0.5, tune.get('sheepMotion.joyTime'), s.id);
    }
    m.joy = a.joyT;
    // Asleep: a z over its head now and then.
    const overHead = (kind: number, life: number, low: number): void => {
      const up = (look.clear + 2 * shapes[i].halfHeight) * a.grow.x + (tune.get('sheepMotion.iconUp') - low) * a.grow.x;
      const out = 0.95 * shapes[i].halfLength * a.grow.x;
      moments.icon(kind, s.x + Math.sin(s.heading) * out, s.y + up, s.z + Math.cos(s.heading) * out, tune.get('sheepMotion.iconSize') * Math.max(1, a.grow.x) ** 0.5, life);
    };
    if (s.asleep && a.sleptT > 1.6) {
      m.zed -= dt;
      if (m.zed <= 0) {
        overHead(ZED, tune.get('sheepMotion.zedTime'), 0.45);
        m.zed = tune.get('sheepMotion.zedGap');
      }
    } else m.zed = 0;
    // A full fleece winks a star now and then, somewhere else on it each time.
    const gap = tune.get('sheepMotion.twinkleGap');
    const wink = a.shown >= layers && !s.held ? nowAndThen(a.clock, gap, tune.get('sheepMotion.twinkleTime'), s.bodySeed ^ 0x3c6f) : 0;
    if (wink > 0) {
      const slot = Math.floor(a.clock / gap);
      if (flock.coatAt?.(i, slot * 5 + s.bodySeed, at)) moments.twinkle(at.x, at.y + 0.3 * a.grow.x, at.z, tune.get('sheepMotion.twinkleSize') * a.grow.x, Math.sqrt(wink), 0.5 * (1 - wink));
    }
  };

  /** Where the head is in the pose written last: its middle, up by its height. */
  const noteHead = (id: number): void => {
    const v = heads.get(id) ?? new Vector3();
    const c = Math.cos(pose.yaw);
    const n = Math.sin(pose.yaw);
    const hx = pose.headX * pose.scale;
    const hz = pose.headZ * pose.scale;
    v.set(pose.x + hx * c + hz * n, pose.y + pose.headY * pose.scale, pose.z - hx * n + hz * c);
    heads.set(id, v);
  };

  const before: ((dt: number) => void)[] = [];
  time.onTick((dt) => {
    if (!registered) register();
    applyTune();
    for (const fn of before) fn(dt);
    sim.step(dt);
    if (sim.revision !== seenRevision) syncFlock();
    // (the sim keeps them off each other by what they are drawn as now: tune sheep.drawn)
    const drawn = tune.get('sheep.drawn');
    const law = drawn ? readCoatLaw(tune) : null;
    sim.sheep.forEach((s, i) => {
      const anim = anims.get(s.id)!;
      const own = lookOf(s.id);
      stepAnim(anim, s, own, dt, shapes[i], sim);
      flock.write(i, sheepPose(s, anim, own, shapes[i], pose), own);
      sim.drawn(s.id, law ? drawnOf(pose, own, shapes[i], law, tune.get('sheepLook2.coatFront'), tune.get('sheepLook2.coatBack')) : null);
      if (rules.life) noteHead(s.id);
      lifts.set(s.id, pose.y);
      const hd = headsDrawn.get(s.id);
      if (hd) [hd[0], hd[1], hd[2], hd[3], hd[4], hd[5]] = [pose.headYaw, pose.headPitch, pose.earL, pose.earR, pose.scale, pose.swingZ];
      else headsDrawn.set(s.id, [pose.headYaw, pose.headPitch, pose.earL, pose.earR, pose.scale, pose.swingZ]);
    });
    flock.commit();
    if (look.v2) {
      // How long the pointer has been all but still, in game time (a pointer that moves on resets it).
      const sped = dt > 0 ? Math.hypot(pointer.x - pointer.lastX, pointer.z - pointer.lastZ) / dt : 0;
      // (Only with nothing pressed and nothing in the hand: after a press it has to rest anew.)
      const idle = pointer.on && !pointer.down && !ctx.press.busy && !handFull && !sim.sheep.some(inHand);
      pointer.still = idle && sped <= tune.get('sheepMotion.joyStill') ? pointer.still + dt : 0;
      pointer.lastX = pointer.x;
      pointer.lastZ = pointer.z;
      sim.sheep.forEach((s, i) => markMoments(s, i, anims.get(s.id)!, dt));
      for (const id of [...marked.keys()]) if (!anims.has(id)) marked.delete(id);
    }
    moments.step(dt);
    treats.step(sim.sheep, params, dt, (id) => anims.get(id)?.tugs ?? 0);
  });

  /** The second sheep: how far out of its body its coat reaches now on the back and flanks (as drawn), metres at size 1. */
  const coatNow = (s: Readonly<Sheep>): number => coatThick(readCoatLaw(tune), anims.get(s.id)?.coat ?? layersOn(s, look));

  const shapeOf = (id: number): SheepShape | null => {
    const s = sim.get(id);
    return s ? sheepShape(s.bodySeed, lookOf(id), fronts) : null;
  };

  const handle: SheepHandle = {
    get sim() {
      return sim;
    },
    get meshes() {
      return flock.meshes;
    },
    get look() {
      return look;
    },
    get params() {
      return params;
    },
    setStyle(id, style) {
      // The style it already has: nothing to rebuild.
      if ((styles.get(id) ?? null) === style) return;
      if (style) styles.set(id, style);
      else styles.delete(id);
      const a = anims.get(id);
      if (a) dress(id, a);
      seenRevision = -1;
    },
    lookOf,
    setTint: (id, colour) => flock.setTint?.(id, colour),
    setHidden(id, hide) {
      if (hide) hiddenIds.add(id);
      else hiddenIds.delete(id);
      flock.setHidden?.(id, hide);
    },
    headOf(id, out = new Vector3()) {
      const v = heads.get(id);
      return v ? out.copy(v) : null;
    },
    idAt: flock.idAt,
    animOf: (id) => anims.get(id),
    beforeStep(fn) {
      before.push(fn);
    },
    topOf(id) {
      const s = sim.get(id);
      const shape = shapeOf(id);
      return s && shape ? (lookOf(id).clear + 2 * shape.halfHeight) * s.scale : 0;
    },
    widthOf(id) {
      const s = sim.get(id);
      const shape = shapeOf(id);
      return s && shape ? 2 * shape.halfWidth * s.scale : 0;
    },
    footprintOf(id) {
      const s = sim.get(id);
      const shape = shapeOf(id);
      if (!s || !shape) return { width: 0, length: 0 };
      if (look.v2) {
        // The second sheep is as wide and long as the coat on it now: shorn, its slim body.
        const coat = coatNow(s);
        return {
          width: (look.v2.bodyWidth + 2 * coat) * shape.mx * s.scale,
          length: (look.v2.bodyLength + (tune.get('sheepLook2.coatFront') + tune.get('sheepLook2.coatBack')) * coat) * shape.mz * s.scale,
        };
      }
      return { width: 2 * shape.halfWidth * s.scale, length: 2 * shape.halfLength * s.scale };
    },
    coatPointsOf(id, put) {
      const s = sim.get(id);
      if (!s) return false;
      const look = lookOf(id);
      if (!look.v2) return false;
      const shape = sheepShape(s.bodySeed, look, fronts);
      const midY = look.clear + shape.halfHeight;
      // (as outlineOf puts the wool's points)
      return flock.woolPoints?.(sim.sheep.findIndex((o) => o.id === id), (x, y, z) => put(x * shape.mx, midY + y * shape.my, z * shape.mz)) ?? false;
    },
    sizeOf(id) {
      const s = sim.get(id);
      if (!s) return null;
      const { min, max } = restBox(sheepShape(s.bodySeed, lookOf(id), fronts), lookOf(id));
      return { length: (max[2] - min[2]) * s.scale, width: (max[0] - min[0]) * s.scale, height: (max[1] - min[1]) * s.scale };
    },
    get outlineCut() {
      return cut;
    },
    outlineOf(id, out = [], feet = true) {
      const s = sim.get(id);
      if (!s) return null;
      const look = lookOf(id);
      const shape = sheepShape(s.bodySeed, look, fronts);
      const cos = Math.cos(s.heading);
      const sin = Math.sin(s.heading);
      // (one that something on the meadow has stands where that holds it)
      const a = anims.get(id);
      const baseY = a?.placed ? s.y + a.lift : s.y;
      let n = 0;
      const put = (lx: number, ly: number, lz: number): void => {
        const p = out[n] ?? (out[n] = new Vector3());
        n++;
        // Model +z is the way the sheep faces: (sin heading, cos heading) on the map.
        p.set(s.x + (lx * cos + lz * sin) * s.scale, baseY + ly * s.scale, s.z + (-lx * sin + lz * cos) * s.scale);
      };
      const { halfWidth: hw, halfHeight: hh, halfLength: hl } = shape;
      const midY = look.clear + hh;
      // Front and back as measured on the wool geometry (the wool turned round has its back in front).
      const ends = fronts[shape.variant];
      const zFront = shape.front;
      const zBack = ends ? ends[shape.flip ? 0 : 1] * shape.mz : hl;
      // The second sheep: its body, always; then its coat as it is now, and the wool tail.
      const v2 = look.v2;
      let cover = 1;
      let tail: [number, number, number] | null = null;
      if (v2) {
        // (out to the tops of the bumps of its short fleece)
        const nub = 0.75 * tune.get('sheepLook2.nubSize') * tune.get('sheepLook2.nubShow');
        const bx = (v2.bodyWidth / 2 + nub) * shape.mx;
        const by = (v2.bodyHeight / 2 + nub) * shape.my;
        const bz = (v2.bodyLength / 2 + nub) * shape.mz;
        const bodyZ = v2.bodyForward * shape.mz;
        const bodyY = midY - v2.bodyDrop * shape.my;
        for (let i = 0; i <= OUTLINE_RINGS; i++) {
          const lat = Math.PI * (i / OUTLINE_RINGS - 0.5);
          const ring = Math.cos(lat);
          for (let j = 0; j < (i === 0 || i === OUTLINE_RINGS ? 1 : OUTLINE_STEPS); j++) {
            const lon = (2 * Math.PI * j) / OUTLINE_STEPS;
            put(bx * ring * Math.cos(lon), bodyY + by * Math.sin(lat), bodyZ + bz * ring * Math.sin(lon));
          }
        }
        // (a rough point for the tail, used only if the coat's own points are not to be had below)
        if (v2.tailSize > 0) tail = [0, bodyY + by * 0.3 + v2.tailSize, bodyZ - bz - v2.tailSize * 1.3];
        // The wool: its box drawn in towards the body by the layers that are missing.
        cover = Math.min(1, coatNow(s) / Math.max(0.6 * tune.get('sheepLook2.layerFull'), 1e-6));
      }
      const grown = v2 ? 0.6 + 0.4 * cover : 1;
      // The second sheep's wool: the coat as thick as it is now (not the box a full fleece fills),
      // so a press on the grass beside a thin coat is the grass's.
      const hugged = v2 !== null && (flock.woolPoints?.(sim.sheep.findIndex((o) => o.id === id), (x, y, z) => put(x * shape.mx, midY + y * shape.my, z * shape.mz)) ?? false);
      // (the coat's points have the tail as it is drawn; the rough one stuck out past a shorn rump)
      if (tail && !hugged) put(tail[0], tail[1], tail[2]);
      for (let i = 0; !hugged && i <= OUTLINE_RINGS; i++) {
        const lat = Math.PI * (i / OUTLINE_RINGS - 0.5);
        const ring = Math.cos(lat);
        for (let j = 0; j < (i === 0 || i === OUTLINE_RINGS ? 1 : OUTLINE_STEPS); j++) {
          const lon = (2 * Math.PI * j) / OUTLINE_STEPS;
          const z = ring * Math.sin(lon);
          if (cover <= 0) continue;
          put(hw * ring * Math.cos(lon) * grown, midY + hh * Math.sin(lat) * grown, z * (z > 0 ? zFront : zBack) * grown);
        }
      }
      // (The second sheep's outline is two pieces: the head's points begin here.)
      cut = v2 ? n : 0;
      // The head as anim.ts holds it with nothing to do (not grazing, looking ahead): its middle,
      // both ends along it (tipped muzzle down like the head) and both sides.
      const neckY = midY + look.neckHeight * hh;
      const neckZ = look.neckForward * shape.front;
      const headY = neckY - look.neckLength * look.head * Math.sin(look.headPitch);
      const headZ = neckZ + look.neckLength * look.head * Math.cos(look.headPitch);
      const tip = look.headPitch + look.headTilt;
      const along = (look.headLength * look.head) / 2;
      for (const d of [-1, 1]) {
        // (The second sheep's muzzle is narrow and its head is never quite still: the point in front is a little short of the tip.)
        const reach = v2 && d > 0 ? along - 0.1 : along;
        put(0, headY - d * reach * Math.sin(tip), headZ + d * reach * Math.cos(tip));
        put((d * look.headWidth * look.head) / 2, headY, headZ);
      }
      // (the tuft on the second sheep's head: its top, back and sides; and the tips of its ears)
      const big = look.head;
      if (v2 && v2.capSize > 0) {
        const tuft = v2.capSize * big;
        const capY = headY + look.headHeight * big * 0.36;
        const capZ = headZ - look.headLength * big * 0.2;
        put(0, capY + tuft, capZ);
        put(0, capY + tuft * 0.5, capZ - tuft * 1.2);
        for (const d of [-1, 1]) put(d * (look.headWidth * big * 0.28 + tuft * 0.8), capY + tuft * 0.5, capZ);
      }
      if (v2) {
        const ear = (look.headWidth * 0.39 + 0.92 * tune.get('sheepLook2.earLength')) * big;
        for (const d of [-1, 1]) put(d * ear, headY + look.headHeight * big * 0.2, headZ - look.headLength * big * 0.23);
      }
      if (feet) for (const leg of LEGS) put(leg.side * look.legSpread * hw, 0, leg.end * look.legStance * hl);
      out.length = n;
      return out;
    },
    boxOf(id, target = new Box3()) {
      const s = sim.get(id);
      if (!s) return null;
      const { min, max } = restBox(sheepShape(s.bodySeed, lookOf(id), fronts), lookOf(id));
      const cos = Math.cos(s.heading);
      const sin = Math.sin(s.heading);
      target.makeEmpty();
      for (const lx of [min[0], max[0]]) {
        for (const lz of [min[2], max[2]]) {
          // Model +z is the way the sheep faces: (sin heading, cos heading) on the map.
          const x = s.x + (lx * cos + lz * sin) * s.scale;
          const z = s.z + (-lx * sin + lz * cos) * s.scale;
          target.min.x = Math.min(target.min.x, x);
          target.max.x = Math.max(target.max.x, x);
          target.min.z = Math.min(target.min.z, z);
          target.max.z = Math.max(target.max.z, z);
        }
      }
      target.min.y = s.y + min[1] * s.scale;
      target.max.y = s.y + max[1] * s.scale;
      return target;
    },
  };
  return handle;
}

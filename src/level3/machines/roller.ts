// The rollers on the page, each frame (./index.ts calls it). The roller goes straight into a
// square press on the goods belt's side: it comes down onto the wool and winds it in, a go at a
// time (a ring of cotton balls wound up from the sheep's wool round it, one ball after another,
// right over the sheep); as each go starts the rings before it go one place on along the roller
// towards the collar where it goes into the press, and the one that gets there is squeezed in: a
// layer more of wool in the press, seen through its window. Once the sheep is bare the rings left
// are fed in. It stops dead and goes back up; the press's lid lifts a little, holds, comes down
// hard (the wool is a block), bounces; the press's right wall folds down to be a slide, the pusher
// pushes the block out and it slides down onto the goods belt; then the pusher, the wall and the
// lid go back. Only these parts move: the machine's body never moves as it works, only as its
// upgrade is bought (a bounce). As the belt takes the bare sheep out from under the roller, a star
// and a few bits of wool over it (it shakes itself: ../sheep/canner.ts).
import { Box3, Color, IcosahedronGeometry, InstancedMesh, Matrix4, Vector3 } from 'three';
import type { Object3D } from 'three';
import { addToScene } from '../../props/add';
import { createToon } from '../../props/toon';
import { bounce } from '../../stations/curves';
import { woolLook } from '../../wool/look';
import { revealAlong } from '../acts/along';
import { lift, liftOf } from '../acts/curves';
import { blockOut, clearOfWall, heapBalls, hopOff, onSlide, pushOut, pushOutRate, ringPlaces, ringPuffs, showSwell, slideRun, slideTop } from '../acts/roll';
import type { BlockOut, HeapLook, SlideRun, SlideShape } from '../acts/roll';
import { rollerClock, rollerGo } from '../acts/roller-tracks';
import { eased, through } from '../acts/timeline';
import { dropOn, LAYOUT, routeAt } from '../layout';
import { cargoAt, WOOL } from '../scene/cargo';
import { hopTimeOf } from '../rules';
import { inChute } from './drive';
import { bigScale } from '../big-look';
import type { BodyPose, Frame, Machine, MachineKit, Roll, Turn } from './kit';

/** Rings of wool on one roller, at most. */
export const MOST_BANDS = 12;
/** Rings of cotton balls on one roller at most (the goes and one more), and balls in a ring. */
const MOST_RINGS = 5;
const MOST_PUFFS = 20;
/** Layers of wool in the press at most, and balls in a layer. */
const MOST_LAYERS = 6;
const LAYER_BALLS = 6;

/** The press's moving parts in the model (the rest of it never moves). */
export const PRESS_NODES = { collar: 'ROLL_COLLAR', lid: 'ROLL_LID', rod: 'ROLL_ROD', pusher: 'ROLL_PUSHER', pushRod: 'ROLL_PUSH_ROD', gate: 'ROLL_GATE' } as const;

/**
 * Where the press's parts are in the machine at rest (m; as the model is built, measured on it):
 * used where the model has no such part (the clay one, or a model from before the press).
 */
const PRESS_REST = { collarZ: 2.18, lidY: 4.33, lidZ: 3.05, lidThick: 0.2, rodTop: 5.08, pusherX: -0.53, pusherThick: 0.14, pushRodX: -0.67, hingeX: 0.74, hingeY: 2.05, hingeHalf: 0.07, gateLong: 1.15 };

/** The press's parts as the model has them, and where each is in the machine at rest. */
interface PressParts {
  collar: Object3D | null;
  lid: Object3D | null;
  rod: Object3D | null;
  pusher: Object3D | null;
  pushRod: Object3D | null;
  gate: Object3D | null;
  at: typeof PRESS_REST;
}

/** Each node's own place, turn and size as the file has them (what the moves are added to). */
interface Rest {
  x: number;
  y: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

const restOf = (o: Object3D): Rest => {
  o.userData.rest ??= { x: o.position.x, y: o.position.y, rz: o.rotation.z, sx: o.scale.x, sy: o.scale.y, sz: o.scale.z };
  return o.userData.rest as Rest;
};

/** The press's parts of a model (or clay) the first time it is seen: measured in the machine (the part's own space). */
function pressPartsOf(part: Object3D, cache: WeakMap<Object3D, PressParts>): PressParts {
  const had = cache.get(part);
  if (had) return had;
  part.updateMatrixWorld(true);
  const node = (name: string): Object3D | null => part.getObjectByName(name) ?? null;
  const local = (o: Object3D): Vector3 => part.worldToLocal(o.getWorldPosition(new Vector3()));
  const box = (o: Object3D): Box3 => {
    const b = new Box3().setFromObject(o);
    const inv = new Matrix4().copy(part.matrixWorld).invert();
    return b.applyMatrix4(inv);
  };
  const made: PressParts = { collar: node(PRESS_NODES.collar), lid: node(PRESS_NODES.lid), rod: node(PRESS_NODES.rod), pusher: node(PRESS_NODES.pusher), pushRod: node(PRESS_NODES.pushRod), gate: node(PRESS_NODES.gate), at: { ...PRESS_REST } };
  for (const o of [made.collar, made.lid, made.rod, made.pusher, made.pushRod, made.gate]) if (o) restOf(o);
  if (made.collar) made.at.collarZ = local(made.collar).z;
  if (made.lid) {
    const at = local(made.lid);
    made.at.lidY = at.y;
    made.at.lidZ = at.z;
    const b = box(made.lid);
    if (!b.isEmpty()) made.at.lidThick = b.max.y - b.min.y;
  }
  if (made.rod) made.at.rodTop = local(made.rod).y;
  if (made.pusher) {
    made.at.pusherX = local(made.pusher).x;
    const b = box(made.pusher);
    if (!b.isEmpty()) made.at.pusherThick = b.max.x - b.min.x;
  }
  if (made.pushRod) made.at.pushRodX = local(made.pushRod).x;
  if (made.gate) {
    const at = local(made.gate);
    made.at.hingeX = at.x;
    made.at.hingeY = at.y;
    const b = box(made.gate);
    if (!b.isEmpty()) {
      made.at.hingeHalf = (b.max.x - b.min.x) / 2;
      made.at.gateLong = b.max.y - at.y;
    }
  }
  cache.set(part, made);
  return made;
}

/** Seconds a lift has to have run to be still (it is 1 from then on). */
const liftOn = (t: number, w: number, z: number): number => (t > 5 ? 1 : lift(t, w, z));

const Z = new Vector3(0, 0, 1);

/** Where a model's roller is (the node of that name): its axle's height, how thick, from where to where along z. */
export function rollerOf(model: Object3D, name = 'ROLL_ROLLER'): Roll | null {
  const roller = model.getObjectByName(name);
  if (!roller) return null;
  const box = new Box3().setFromObject(roller);
  const at = roller.getWorldPosition(new Vector3());
  return { x: at.x, high: at.y, round: (box.max.y - box.min.y) / 2, from: box.min.z, to: box.max.z };
}

/** What one machine keeps from frame to frame. */
interface Own {
  /** Its upgrade's level as last seen, and when it was bought (its bounce). */
  level: number;
  boughtAt: number;
  /** When the press last went back (the pusher, the wall and the lid going back: in real seconds, so that it goes on into the next sheep's work). */
  backAt: number;
  /** When the press's wall last started to fold down (the lid lets go then and goes back). */
  gateAt: number;
  /** When the lid last came down on the wool (its bounce, its star). */
  hitAt: number;
  /** Goes of the sheep's wool on the roller as last seen. */
  parted: number;
  /** When its block first showed out of the press's mouth (null: not yet), when it was due to have run down the slide, and when it was out of the way of the right wall shutting (Infinity: not yet). */
  showAt: number | null;
  slideEndAt: number;
  leftAt: number;
  /** The rules' id of its block once it is in the door (followed onto the belt till it is out of the wall's way). */
  blockId: number | null;
  /** Where each bare sheep on its line was last frame. */
  seen: Map<number, number>;
  /** How far the roller had turned (radians, the way it winds) as each ring of this sheep closed. */
  closed: number[];
}

export function rollerStep(kit: MachineKit): (mc: Machine, t: Turn, f: Frame) => BodyPose {
  const { tune, num, fx, cargo, cam, scratch } = kit;
  const goodsTop = tune.get('level3scene.goodsTop');
  const R = (k: string): number => tune.get(`level3actRoller.${k}` as 'level3actRoller.pressBy');
  /** Where a line's block of wool lands on its goods belt: where the rules put it, on the belt's top. */
  const woolLands = (line: number): { x: number; y: number; z: number } => {
    const l = LAYOUT.lines[line];
    const at = routeAt(l.goods, dropOn(l, 'rollers'));
    return { x: at.x, y: goodsTop, z: at.z };
  };
  // the cotton balls of the rings of wool on the rollers and of the wool in their presses: one mesh
  // of their own, put in with the machines the first time; every line's in it, drawn afresh each
  // frame. Shaded as the sheep's wool, each ball light, middle or dark (tinted by its shade over
  // the light one)
  const wool = woolLook(tune);
  const puffs = new InstancedMesh(new IcosahedronGeometry(1, 1), createToon(tune, wool).material, LAYOUT.lines.length * (MOST_RINGS * MOST_PUFFS + MOST_LAYERS * LAYER_BALLS));
  puffs.name = 'level3-roller-puffs';
  puffs.count = 0;
  puffs.frustumCulled = false;
  puffs.visible = false;
  const light = new Color(wool.light);
  const tints = [new Color(1, 1, 1), new Color(wool.mid), new Color(wool.dark)].map((c, i) => (i === 0 ? c : new Color(c.r / Math.max(1e-3, light.r), c.g / Math.max(1e-3, light.g), c.b / Math.max(1e-3, light.b))));
  let frameOf = -Infinity;
  let balls = 0;
  const own = new WeakMap<Machine, Own>();
  const pressParts = new WeakMap<Object3D, PressParts>();
  const tilt = new Matrix4();
  const shift = new Matrix4();
  const back = new Matrix4();

  return (mc, { part, useModel, w, wasDone }, { now, dt, state, v, pace, acts, trayTop, workSeconds, counts }) => {
    const { m4, q, p, s3 } = scratch;
    if (!puffs.parent && mc.root.parent) addToScene(mc.root.parent, puffs, { cast: true });
    if (now !== frameOf) {
      frameOf = now;
      balls = 0;
    }
    let o = own.get(mc);
    if (!o) {
      o = { level: mc.level, boughtAt: -Infinity, backAt: -Infinity, gateAt: -Infinity, hitAt: -Infinity, showAt: null, slideEndAt: -Infinity, leftAt: Infinity, blockId: null, parted: 0, seen: new Map(), closed: [] };
      own.set(mc, o);
    }
    // its body bounces only as its upgrade is bought (./index.ts puts it on)
    if (mc.level > o.level) o.boughtAt = now;
    o.level = mc.level;
    const pop = bounce(now - o.boughtAt, num('popTime'), num('popTurn'), num('popSwell'));
    const beats = acts.get('roller').beats;
    // the work's clock: the goes and the feeding as long as the line makes them, the press nearly
    // its own length (idle: as it was left at the end of its last go)
    const secs = workSeconds('rollers');
    const clock = rollerClock(tune, acts, secs);
    const done = w.busy ? w.done : 1;
    const u = clock.beats(done);
    const t = done * secs;
    /** Seconds since a beat began (or ended), as far as the work is (below 0: not yet). */
    const since = (beat: string, edge: 'from' | 'to' = 'from'): number => (beats[beat] ? clock.since(clock.when(beats[beat][edge]), done) : -Infinity);
    // (the rules may end the work a step before a beat at its very end is reached: done jumps from
    // just short of it to finished, which is no longer busy; that is crossing it too)
    const ended = !w.busy && wasDone > 0 && wasDone < 1 - 1e-6;
    const crossed = (beat: string, edge: 'from' | 'to' = 'from'): boolean => {
      const at = beats[beat] ? clock.when(beats[beat][edge]) : 2;
      return wasDone < at && ((w.busy && w.done >= at) || ended);
    };
    if (crossed('back')) o.backAt = now - since('back');
    if (crossed('gate')) o.gateAt = now - since('gate');
    const hit = crossed('lidDown', 'to');
    if (hit) o.hitAt = now - since('lidDown', 'to');
    // (a new block: not out of the press's mouth yet, not off the slide yet; and when it is due to
    // have run down the slide, in real seconds, as it goes on down it after the work is done)
    if (hit) o.showAt = null;
    if (crossed('slide')) {
      o.leftAt = Infinity;
      o.blockId = null;
    }
    if (crossed('slide', 'to')) o.slideEndAt = now - since('slide', 'to');
    const quick = liftOf(tune, 'quick');
    const slow = liftOf(tune, 'slow');
    const roller = part.getObjectByName(useModel ? 'ROLL_ROLLER' : 'roller');
    const press = pressPartsOf(part, pressParts);
    const at = press.at;
    // down onto the wool as it starts to turn, and down there while it winds and feeds; back up
    // on the slow lift as it stops (it never lifts past where it was: only down and back)
    const tStop = since('stop');
    const sink = R('sinkBy') * (tStop >= 0 ? 1 - liftOn(tStop, slow.w, slow.z) : eased('in', through(beats.start, u)));
    if (roller) roller.position.y = restOf(roller).y - sink;
    // (the collar the roller goes into the press through: up and down with it, nothing else)
    if (press.collar) press.collar.position.y = restOf(press.collar).y - sink;
    // (turning so its top goes the way the belt does; the faster the line, the faster it turns;
    // only ever the one way)
    const spin = acts.at('roller', 'spin', u);
    if (roller) roller.rotation.z -= dt * Math.max(0, spin) * num('rollerSpin') * pace * Math.PI * 2;
    const turned = roller ? -roller.rotation.z : 0;
    // ----- the press's parts. Going back (in real seconds: at the third speed it goes on into the
    // next sheep's work): the lid as the wall starts to fold down, on the slow lift; the pusher at
    // the back beat on the quick lift, the wall gateLate s later
    const tBack = now - o.backAt;
    const tLid = now - o.gateAt;
    const lidGone = !w.busy || done >= clock.when(beats.gate.from);
    const goneBack = !w.busy || done >= clock.when(beats.back.from);
    const backK = (late: number, l: { w: number; z: number }): number => liftOn(tBack - late, l.w, l.z);
    // the lid: lifted lidPre first, then down pressBy onto the wool
    const ready = acts.at('roller', 'ready', u);
    const pressed = acts.at('roller', 'press', u);
    // (before its beats in a sheep's work, still on its way back from the last one's, if it is)
    const settling = tBack < 5;
    // (down onto the block as it is in the press: the goods' size there as everywhere)
    const pressTo = R('pressBy');
    const lidBack = (): number => pressTo * (1 - liftOn(tLid, slow.w, slow.z));
    let lidDown = 0;
    if (lidGone) lidDown = lidBack();
    else if (ready > 0 || pressed > 0) lidDown = -R('lidPre') * ready * (1 - pressed) + pressTo * pressed;
    else if (tLid < 5) lidDown = lidBack();
    const lidY = at.lidY - lidDown;
    // (hit: the lid and its rod bounce, about the lid's underside)
    const lidPop = bounce(now - o.hitAt, R('lidPopTime'), R('lidPopTurn'), R('lidPopSwell'));
    if (press.lid) {
      const r = restOf(press.lid);
      press.lid.position.y = r.y - lidDown;
      press.lid.rotation.z = r.rz + lidPop.turn;
      press.lid.scale.set(r.sx * lidPop.size, r.sy * lidPop.size, r.sz * lidPop.size);
    }
    if (press.rod) {
      const r = restOf(press.rod);
      // (as long as the file has it, and as much longer as the lid is down: it stays on the lid)
      press.rod.scale.set(r.sx * lidPop.size, Math.max(0.02, r.sy + lidDown), r.sz * lidPop.size);
    }
    // ----- the block's way out and down (../acts/roll.ts): pushed out of the press, tipping over the
    // slide's top edge, running down the slide as one curve from the speed it came onto it with, and
    // (once its work is done and the rules have it in the door) hopping off the slide's foot onto the
    // belt in one curve at the speed it slid; waiting on the slide if there is no room on the belt
    const blockSize = tune.get('level3.stackScale');
    const shape: SlideShape = { floor: R('floorAt'), hingeX: at.hingeX, hingeY: at.hingeY, hingeHalf: at.hingeHalf, long: at.gateLong, open: R('gateOpen'), half: R('blockHalf') * blockSize, tip: R('tipBy') };
    const top = slideTop(shape);
    const faceTo = at.pusherX + R('pushBy');
    const length = (beat: string): number => Math.max(1e-3, clock.since(clock.when(beats[beat].from), 1) - clock.since(clock.when(beats[beat].to), 1));
    const slideSecs = length('slide');
    // (the pusher's speed as it ends its push, and how fast the block would go on down the slide at that)
    const push = { peak: R('pushPeak'), end: R('pushEndRate') };
    const pushEnd = (R('pushBy') * pushOutRate(1, push)) / length('push');
    const vLin = (shape.tip * pushEnd) / Math.max(1e-3, faceTo + shape.half - top.px);
    // (due off the slide as the rules set its hop going: the work's end, and doorLag after it; slowing
    // all the way down it, never slower in the middle than at the end, to slideOff at least)
    const runSecs = slideSecs + Math.max(0, clock.since(clock.when(beats.slide.to), 1)) + R('doorLag');
    const runLong = top.rest - R('offBy') - shape.tip;
    // (tipping over the slide's top edge: on at the speed it was pushed at as it starts to, and onto the
    // slide at the speed it goes on down it with, slowing all the way, never faster again: ../acts/roll.ts
    // blockOut; its curve only slows all the way if it comes onto the slide at most 1.5 - in / 2 of the
    // speed the pusher would take it there)
    const span = Math.max(1e-3, faceTo + shape.half - top.px);
    const tipIn = shape.tip > 1e-6 ? Math.min(3, span / shape.tip) : 1;
    const vIn = Math.min(R('slideIn'), vLin * Math.min(1, 1.5 - tipIn / 2), (0.95 * 3 * runLong) / runSecs);
    const run: SlideRun = { from: shape.tip, vIn, off: top.rest - R('offBy'), vOff: Math.max(R('slideOff'), ((3 * runLong) / runSecs - vIn) / 2), secs: runSecs, rest: top.rest };
    const tipPace = { in: tipIn, out: vLin > 1e-6 ? Math.min(1, run.vIn / vLin) : 1 };
    const mx = mc.root.position.x;
    const lands = woolLands(mc.line);
    // in the door (done, the rules' now): on the slide while it waits, then hopping off it
    const atDoor = v.fake ? undefined : state.goods.find((g) => g.kind === 'wool' && g.line === mc.line && inChute(g, LAYOUT));
    // (and on the step its work is all done, before the rules have taken its wool off the sheep and
    // made it a block there: the sheep not bare yet. Without this it is gone for that frame)
    const notYet = state.sheep.some((s) => s.line === mc.line && s.in === 'rollers' && s.done >= 1 - 1e-6 && s.form !== 'bare');
    // (a big block, ../big-look.ts: the one in the door, or the one being pressed off a sheep the
    // spray made fluffier: bigger and tinted from the moment it shows)
    const big = atDoor ? atDoor.big === true : state.sheep.some((s) => s.line === mc.line && s.in === 'rollers' && s.layers > 1);
    let doorPose: BlockOut | null = null;
    let doorHop = 0;
    if (!v.fake && (atDoor || notYet)) {
      const hop = atDoor?.door?.hop ?? null;
      // (seconds since it started down the slide, in real seconds from when it was due to have)
      const tRun = now - o.slideEndAt + slideSecs;
      if (hop === null) doorPose = onSlide(slideRun(tRun, run).q, shape);
      else {
        const s0 = slideRun(tRun - hop, run);
        const p0 = onSlide(s0.q, shape);
        const way = Math.sign(lands.x - mx - top.px) || 1;
        doorHop = Math.min(1, hop / Math.max(1e-6, hopTimeOf(tune)));
        doorPose = hopOff(hop, { x0: p0.x, y0: p0.y, vx0: s0.v * top.dx, vy0: s0.v * top.dy, lean0: p0.lean, x1: lands.x - mx, y1: lands.y, vx1: way * R('hopLandX'), vy1: -R('hopLandY'), secs: hopTimeOf(tune) });
      }
      if (atDoor) o.blockId = atDoor.id;
    }
    // (out of the right wall's way once none of it is where the wall sweeps as it shuts: off the slide
    // and on along the belt; followed there by its id)
    if (o.leftAt === Infinity && !v.fake) {
      const onBelt = doorPose || o.blockId === null ? undefined : state.goods.find((g) => g.id === o.blockId && g.on === 'goods' && !inChute(g, LAYOUT));
      const pose = doorPose ?? (onBelt ? { x: routeAt(LAYOUT.lines[mc.line].goods, onBelt.s).x - mx, y: goodsTop, lean: 0 } : null);
      if (pose) {
        if (clearOfWall(pose, shape, WOOL.high * blockSize, R('gateClear'))) o.leftAt = now;
      } else if (o.blockId !== null) o.leftAt = now;
    }
    // the right wall: down to be a slide on the quick lift (a little past: it slaps down), back up
    // gateLate s after the pusher goes back, but never while the block is still on it or where it
    // swings up through: only once the block is out of its way
    const tGate = since('gate');
    // (shut again on a slower lift of its own, so it is seen going: a little past and back)
    const shut = { w: R('gateCloseW'), z: R('gateCloseZ') };
    // (still on it, or where it sweeps: held down till the block is out of its way)
    const onBoard = o.leftAt === Infinity && (doorPose !== null || o.blockId !== null);
    const shutAt = Math.max(o.backAt + R('gateLate'), o.leftAt === Infinity ? -Infinity : o.leftAt);
    const shutK = liftOn(now - shutAt, shut.w, shut.z);
    const open = onBoard ? 1 : goneBack ? 1 - shutK : tGate >= 0 ? liftOn(tGate, quick.w, quick.z) : settling ? 1 - shutK : 0;
    if (press.gate) press.gate.rotation.z = restOf(press.gate).rz - R('gateOpen') * open;
    // the pusher: out pushBy (faster and faster, even at the end), back on the quick lift
    const pushed = goneBack ? 1 - backK(0, quick) : u >= beats.push.from ? pushOut(through(beats.push, u), push) : settling ? 1 - backK(0, quick) : 0;
    const pusherX = at.pusherX + R('pushBy') * pushed;
    if (press.pusher) press.pusher.position.x = restOf(press.pusher).x + R('pushBy') * pushed;
    // (out of the left wall behind the pusher as far as the pusher has gone)
    if (press.pushRod) press.pushRod.scale.x = Math.max(restOf(press.pushRod).sx, R('pushBy') * pushed);
    const roll = useModel ? mc.rolls.model : mc.rolls.clay;
    const line = LAYOUT.lines[mc.line];
    // the bare sheep seen again as the belt takes it out from under the roller: a star and bits over it
    if (!v.fake && line) {
      const mark = revealAlong(mc.line, R('revealAt'));
      const seen = new Map<number, number>();
      for (const s of state.sheep) {
        if (s.line !== mc.line || s.form !== 'bare' || s.on !== 'belt' || s.s > line.machines.canner) continue;
        const was = o.seen.get(s.id);
        seen.set(s.id, s.s);
        if (was === undefined || !(was < mark && s.s >= mark)) continue;
        const spot = routeAt(line.belt, s.s);
        const head = trayTop + R('revealHigh');
        fx.grow(mc.line, spot.x, head, spot.z, 1, s.id * 7 + 5, head + 0.5, 'reveal');
      }
      o.seen = seen;
    }
    if (!roll) return { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop };
    const x0 = mc.root.position.x;
    const z0 = mc.root.position.z;
    // the wool is a block: a ring and a star out of the press's window
    if (hit) fx.grow(mc.line, x0, R('starHigh'), z0 + at.lidZ + R('starOut'), R('starSize'), mc.line * 17 + 3, undefined, 'press');
    /** The block drawn at a pose (the machine's x; leaning down to the right about its bottom's middle), `size` of the goods' size, `along` of its way from the press to the belt (z). */
    const putBlock = (pose: BlockOut, size: number, along: number): void => {
      const bx = x0 + pose.x;
      const by = pose.y;
      const bz = z0 + at.lidZ + (lands.z - (z0 + at.lidZ)) * Math.max(0, Math.min(1, along));
      cargoAt(m4, 'wool', bx, by, bz, 0, blockSize * size * bigScale(tune, 'wool', big), cam);
      if (pose.lean !== 0) {
        tilt.makeRotationZ(-pose.lean);
        shift.makeTranslation(bx, by, bz).multiply(tilt).multiply(back.makeTranslation(-bx, -by, -bz));
        m4.premultiply(shift);
      }
      cargo.put('wool', counts.blocks++, m4, undefined, big);
    };
    // in the door (or done, not yet made a block by the rules): its own size from here on to the belt
    if (doorPose) putBlock(doorPose, 1, 0.5 + 0.5 * doorHop);
    // ----- the wool on the roller: the goes, how far the rollers are with this sheep's wool
    const goes = Math.max(1, Math.round(tune.get('level3sheep.rollGoes')));
    const go = rollerGo(acts, clock, w.busy ? w.done : -1, goes, secs);
    const parted = w.busy ? go.parted : 0;
    // (as a ring closes, the roller's wool swells: a spring, 5 Hz, damping 0.35, as the first
    // level's drum; at most swellMost more)
    if (parted > o.parted) mc.swellV += R('swellKick');
    // (how far the roller had turned as each ring closed: it turns on with the roller from there;
    // the ring winds round in go.wind s, so it closed go.since s before now)
    const spinRate = (2 * Math.PI) / Math.max(1e-3, go.wind);
    if (parted < o.parted || parted === 0) o.closed = [];
    for (let i = o.closed.length; i < parted; i++) o.closed.push(turned - spinRate * Math.min(go.since, go.wind));
    o.parted = parted;
    const wHz = 2 * Math.PI * 5;
    mc.swellV += (-wHz * wHz * mc.swellX - 2 * 0.35 * wHz * mc.swellV) * dt;
    mc.swellX = Math.max(-0.25, Math.min(R('swellMost'), mc.swellX + mc.swellV * dt));
    // the rings: each born as its go starts, right over the sheep; one place on towards the collar
    // as each later go starts, then as the feeding goes (the sheep bare); squeezed in at the collar
    const shear = { from: clock.when(beats.shear.from) * secs, to: clock.when(beats.shear.to) * secs };
    const goSecs = (shear.to - shear.from) / goes;
    const places = Math.max(1, Math.round(R('ringPlaces')));
    const births = Array.from({ length: goes }, (_, i) => shear.from + i * goSecs);
    const feed = { from: clock.when(beats.feed.from) * secs, to: clock.when(beats.feed.to) * secs };
    const moves = [...births.slice(1), ...Array.from({ length: places }, (_, j) => feed.from + (j * (feed.to - feed.from)) / places)];
    const slide = R('ringSlide');
    const { rings, inAt } = w.busy ? ringPlaces(t, births, moves, places, slide) : { rings: [], inAt: [] as number[] };
    const mouth = (press.collar ? at.collarZ : roll.to) - R('ringMouth');
    const look = {
      many: Math.min(MOST_PUFFS, R('puffs')),
      thick: R('woolThick') * (1 + mc.swellX),
      sizeBy: R('puffSize'),
      along: R('puffAlong'),
      outBy: R('puffOut'),
      turnBy: R('puffTurn'),
      grow: R('puffGrow') / Math.max(1e-3, go.wind),
      mid: R('puffMid'),
      dark: R('puffDark'),
    };
    const axleX = x0 + roll.x;
    const axleY = roll.high - sink;
    const flat = R('puffFlat');
    for (const ring of rings) {
      const i = ring.ring;
      // (the last ring closed finishes growing its last balls after it closes)
      const wound = i < parted - 1 ? 2 : i === parted - 1 ? 1 + Math.min(1, go.since / Math.max(1e-3, go.wind)) : go.t / Math.max(1e-3, go.wind);
      const on = i < parted ? turned - (o.closed[i] ?? turned) : 0;
      const z = z0 + (mouth * ring.place) / places;
      const small = 1 - (1 - R('ringSqueeze')) * ring.squeezed;
      for (const b of ringPuffs(i, roll.round, wound, on, R('puffFrom'), look)) {
        if (balls >= puffs.instanceMatrix.count) break;
        // (round from the roller's bottom the way it turns: its bottom towards -x, then up; the
        // ball's own up is out from the roller there; squeezed in, down onto the roller's face)
        const out = roll.round + (b.out - roll.round) * (1 - ring.squeezed);
        p.set(axleX - out * Math.sin(b.turn), axleY - out * Math.cos(b.turn), z + b.dz);
        q.setFromAxisAngle(Z, Math.PI - b.turn);
        s3.set(b.size * small, b.size * flat * small, b.size * small);
        puffs.setMatrixAt(balls, m4.compose(p, q, s3));
        puffs.setColorAt(balls++, tints[b.shade]);
      }
    }
    // ----- the wool in the press: a layer for each ring in, till the lid has pressed it into a block
    const hitT = clock.when(beats.lidDown.to) * secs;
    if (w.busy && t < hitT) {
      const heap: HeapLook = {
        balls: Math.min(LAYER_BALLS, R('heapBalls')),
        size: R('heapSize'),
        sizeBy: R('heapSizeBy'),
        x0: R('heapX'),
        gap: R('heapGap'),
        rows: R('heapRows'),
        jitter: R('heapJitter'),
        floor: R('floorAt'),
        up: R('heapUp'),
        step: R('heapStep'),
        middle: at.lidZ,
        fromZ: roll.to,
        fromY: roll.high - sink,
        fall: R('heapFall'),
        squash: R('heapSquash'),
      };
      for (const b of heapBalls(t, inAt.slice(0, MOST_LAYERS), lidY, heap, (s) => liftOn(s, quick.w, quick.z))) {
        if (balls >= puffs.instanceMatrix.count) break;
        p.set(x0 + b.x, b.y, z0 + b.z);
        q.identity();
        s3.set(b.size * b.wide, b.size * b.tall, b.size * b.wide);
        puffs.setMatrixAt(balls, m4.compose(p, q, s3));
        puffs.setColorAt(balls++, tints[b.shade]);
      }
    }
    puffs.count = balls;
    puffs.visible = balls > 0;
    puffs.instanceMatrix.needsUpdate = true;
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
    // ----- the block: in the press from the hit (the goods' size, as on the belt), against the pusher's
    // face as it is pushed out, swelling out past its size and back from the first frame any of it is
    // out of the press's mouth (as a can does as it shows: the same numbers); tipping over the slide's
    // top edge and running on down the slide (../acts/roll.ts)
    if (w.busy && t >= hitT) {
      const grown = (): number => (o!.showAt === null ? 1 : showSwell(now - o!.showAt, tune.get('level3actCanner.canShowFrom'), R('showTime'), (s) => lift(s, quick.w, quick.z)));
      let size = grown();
      let pose: BlockOut;
      let along = 0;
      if (u < beats.slide.from) {
        pose = blockOut(pusherX, faceTo, shape, tipPace);
        if (o.showAt === null && (pose.lean > 0 || pose.x + shape.half > top.px)) o.showAt = now;
      } else {
        if (o.showAt === null) o.showAt = now - R('showTime');
        size = grown();
        const q = slideRun(since('slide'), run).q;
        pose = onSlide(q, shape);
        along = (0.5 * (q - run.from)) / Math.max(1e-6, run.rest - run.from);
      }
      putBlock(pose, size, along);
    }
    return { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop };
  };
}

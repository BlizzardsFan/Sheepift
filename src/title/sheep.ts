// The sheep in the title: one of the game's own sheep (the same meshes, the same poses, a little
// simulation of its own in which it only stands), facing out of the picture - without its legs:
// a round ball of wool afloat on the sky, with a head that comes out of the wool to look and
// goes back in.
//
// Its day is its own (a little state machine): with its head out it does one small thing after
// another, never the same twice running (looks about, yawns, nods off and starts awake, turns its
// ears, shakes its head, drifts up a little, looks up at the letters, daydreams); after a while
// it goes in, and is a ball of wool, a cloud among the clouds, for some seconds, whatever the
// pointer does; then it comes out again, facing some way. Going in and coming out are each done
// once begun. The pointer is only one of the things in its day: with its head out it sometimes
// watches the pointer for a while (and then stretches towards it and sniffs when it is close, and
// ducks when it whips past), and a pointer that comes right up to it gets a look. A click gets
// one of a handful of small answers, or calls it out of its wool. Its ears and eyes are on
// springs of their own, so whatever it was doing when something else began, nothing of it jumps.
//
// Its wool is one round ball (no tail). The head comes out of it anywhere on the side that is to
// the viewer, and goes into it at its full size, straight in towards the middle of the ball: the
// ears are laid flat along the head first, the wool swells out round it and closes over it; coming
// out is the same the other way round, the ears springing out last. Held and dragged, the ball
// turns, the head with it; turned to the back, the head goes in and comes out in front again.
import { Matrix4, Quaternion, Group, Raycaster, Vector3 } from 'three';
import type { Intersection, Material, PerspectiveCamera } from 'three';
import type { Tune } from '../config/tune';
import { createAnim, makePose, readSheepLook, sheepPose, sheepShape, spring, stepAnim } from '../sheep/anim';
import type { SheepAnim, SheepLook, SheepShape, SpringState } from '../sheep/anim';
import { buildSheepMeshes } from '../sheep/mesh';
import { builtValue, COAT_KEYS } from '../render/quality';
import { readSheepParams } from '../sheep/params';
import { createSheepSim } from '../sheep/sim';
import type { Sheep } from '../sheep/sim';
import { readTerrain } from '../world/params';
import { makeWoolSocket } from './socket';
import type { WoolSocket } from './socket';
import { sceneSound } from '../audio/ui';

/** Where the pointer is in the picture: x, y in -1 .. 1 (y up); `still`: seconds since it last moved; `speed`: half picture heights a second; `on`: over the page. */
export interface TitlePointer {
  on: boolean;
  x: number;
  y: number;
  still: number;
  speed: number;
}

export const IDLE_ACTS = ['look', 'yawn', 'doze', 'ears', 'shake', 'float', 'up', 'ponder'] as const;
/** Where its head is: out, on its way in, in, on its way out. The two ways are done once begun: nothing breaks them off. */
export type TitleMode = 'out' | 'going' | 'in' | 'coming';
/** What it does with its head out, one after another: looks about, watches the pointer a while, or one of its acts. */
export type TitleBeat = 'rest' | 'watch' | 'act';
export type IdleAct = (typeof IDLE_ACTS)[number];
export const CLICK_ACTS = ['flinch', 'tilt', 'hop', 'nuzzle', 'jelly'] as const;
export type ClickAct = (typeof CLICK_ACTS)[number];

export interface TitleSheep {
  /** Where it is: put this on the baseline, under its middle. Its own axes are the world's. */
  readonly group: Group;
  step(dt: number, camera: PerspectiveCamera, pointer: TitlePointer): void;
  /** Is this place in the picture (x, y in -1 .. 1) on the sheep? */
  hit(x: number, y: number, camera: PerspectiveCamera): boolean;
  /** Clicked at a place in the picture: one of its answers (`act`: that one). */
  click(x: number, y: number, camera: PerspectiveCamera, act?: ClickAct): void;
  /** In the opening's hands: it follows no pointer and does nothing of its own accord. */
  busy: boolean;
  /** Moved by the opening: metres to the right of and above where it rests. */
  readonly offset: { x: number; y: number };
  /** The head comes out now (`front`: right in front, looking out; default: somewhere on the side of its wool that is to the viewer) / goes in (`atOnce`: it is in, without the going). */
  comeOut(front?: boolean, startled?: boolean): void;
  goIn(atOnce?: boolean): void;
  readonly out: boolean;
  /** While `busy`: where its head is turned (rad to the right, rad up, added to how it rests), and how startled it looks (0 .. 1). */
  readonly gaze: { x: number; y: number; startled: number };
  /** While `busy`: the wool drawn out longer upwards by this share (falling), on top of its own give. */
  stretch: number;
  /** Held by the pointer and turned: `by` rad more about its upright axis (positive: its front to the right). Its head goes with its wool. */
  turn(by: number): void;
  /** Let go: it turns on by itself and comes to rest. */
  letGo(): void;
  readonly held: boolean;
  /** The wool is pushed in by `depth` of its height (it has landed) and wobbles back. */
  squash(depth: number): void;
  /** One idle act now (tools and tests). False if its head is in. */
  act(kind: IdleAct): boolean;
  /** For tools: its head is out at this place on its wool now (rad round from straight at the viewer, rad up), and stays out. */
  putOut(yaw: number, up: number): void;
  /** Over its head, in the world. */
  top(out: Vector3): Vector3;
  /** The middle of its head, in the world; returns how much of it shows, 0 (in its wool) .. 1. */
  head(out: Vector3): number;
  /** For tests and tools: what it is doing. */
  state(): { surf: number; spin: number; spinSpeed: number; held: boolean; spotYaw: number; spotUp: number; mode: TitleMode; beat: TitleBeat; out: boolean; outBy: number; act: string | null; clicked: string | null; headYaw: number; headPitch: number; headSize: number; earL: number; earR: number; blink: number; wide: number; ducks: number; near: number; acts: number };
}

/** A pulse that is 0 outside 0 .. time and swings `turns` times from side to side inside it, dying away. */
export function wagAt(t: number, time: number, turns: number): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  const u = t / time;
  return Math.sin(2 * Math.PI * turns * u) * (1 - u) ** 1.5 * Math.min(1, u * 8);
}

/** A quick there-and-back, 0 outside 0 .. time, 1 at `peak` of it. */
export function flickAt(t: number, time: number, peak = 1 / 3): number {
  if (!(t >= 0) || !(t < time) || !(time > 0)) return 0;
  const u = t / time;
  return u < peak ? Math.sin((Math.PI / 2) * (u / peak)) : Math.cos((Math.PI / 2) * ((u - peak) / (1 - peak))) ** 2;
}

/** 0 before `a`, 1 from `b` to `c`, 0 after `d`, smooth between. */
export function holdAt(t: number, a: number, b: number, c: number, d: number): number {
  return smooth(a, b, t) * (1 - smooth(c, d, t));
}

/**
 * The head on its way in or out, for how far out it is (0 .. 1, past 1 for a moment as it comes):
 * how far back along the way it faces it is drawn (share of the whole way; below 0: further out
 * than it rests), how flat its ears are laid back along it (0 .. 1), and whether it is drawn at
 * all. It keeps its size: it goes into the wool, it does not dwindle. The ears are flat before
 * the wool reaches them, and nothing is drawn once the wool has closed over the nose.
 */
export function tuckAt(out: number): { back: number; flat: number; shown: boolean } {
  const k = Math.max(0, out);
  return {
    back: 1 - Math.min(1.2, k),
    flat: 1 - smooth(0.72, 1, k),
    shown: k > 0.05,
  };
}

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
function smooth(a: number, b: number, x: number): number {
  const u = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return u * u * (3 - 2 * u);
}

export function buildTitleSheep(tune: Tune): TitleSheep {
  const group = new Group();
  group.name = 'title-sheep';
  const t = <K extends string>(key: K): number => tune.get(`title.${key}` as 'title.pitch');

  // Its wool is one round ball: the meadow's sheep with a body as long as it is wide, and no tail.
  // (The meshes read their shape from tune: this one reads it through a tune of its own that says so.)
  // (its coat cut as finely as built, whatever the picture's quality: src/render/quality.ts)
  const shapeOf = (): Record<string, number> => ({
    ...Object.fromEntries(COAT_KEYS.map((k) => [k, (builtValue(k) ?? tune.get(k as 'sheepLook2.clumpDetail')) as number])),
    'sheepLook2.tailSize': 0,
    'sheepLook2.bodyWidth': t('ballWide'),
    'sheepLook2.bodyHeight': t('ballTall'),
    'sheepLook2.bodyLength': t('ballLong'),
  });
  let shapeNow = shapeOf();
  const roundTune = new Proxy(tune, {
    get(target, prop, receiver) {
      if (prop === 'get') return (path: string): unknown => (path in shapeNow ? shapeNow[path] : (target.get as (p: string) => unknown)(path));
      const value: unknown = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  }) as Tune;
  let look: SheepLook = readSheepLook(roundTune);
  // One grown sheep that never grazes, walks or jumps of its own accord.
  const params = { ...readSheepParams(tune), count: 1, startFull: 1, weightGraze: 0, weightWalk: 0, weightJump: 0, standMax: 0 };
  const sim = createSheepSim({ terrain: readTerrain(tune), seed: 7, params });
  const s = sim.sheep[0] as Sheep;
  sim.hold(s.id);
  sim.release(s.id, 0, 0);
  s.heading = 0;
  sim.setFleece(s.id, t('wool') * s.mass);
  const flock = buildSheepMeshes(group, roundTune);
  let shape: SheepShape;
  let anim: SheepAnim;
  const sync = (): void => {
    flock.setFlock([s.id], [sheepShape(s.bodySeed, look)]);
    shape = sheepShape(s.bodySeed, look, flock.woolFronts());
    anim = createAnim(s, look, shape);
    // (none of the meadow's idle moments: what it does here is below)
    if (look.v2) anim.habits = { ...look.v2, awayEvery: 0, stretchEvery: 0, shakeEvery: 0, rearEvery: 0, dashEvery: 0, boundEvery: 0, napEvery: 0 };
    // (up in the sky its shadow would fall somewhere on the meadow)
    group.traverse((o) => (o.castShadow = false));
  };
  sync();
  // (the hollows its ears lie in: a step in the shader of its own wool)
  const socket: WoolSocket | null = look.v2 && flock.meshes.length > 1 ? makeWoolSocket([flock.meshes[0].material as Material, flock.meshes[1].material as Material]) : null;
  const rootM = new Matrix4();
  const headM = new Matrix4();
  const woolM = new Matrix4();
  const turnQ = new Quaternion();
  const tipQ = new Quaternion();
  const ONE = new Vector3(1, 1, 1);
  const UP = new Vector3(0, 1, 0);
  const ACROSS = new Vector3(1, 0, 0);
  const earMid = [new Vector3(), new Vector3()];

  let stale = false;
  let reshape = false;
  tune.onChange((path) => {
    if (path.startsWith('sheepLook') || path.startsWith('sheepMotion.') || path.startsWith('sheep.') || path.startsWith('fleece.')) stale = true;
    if (path === 'title.wool') stale = true;
    if (path.startsWith('title.ball')) reshape = true;
  });

  // --- What it is doing.
  let rng = 0x2f6e2b1;
  const rand = (): number => {
    rng = (rng + 0x6d2b79f5) | 0;
    let x = Math.imul(rng ^ (rng >>> 15), 1 | rng);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const pose = makePose();
  const offset = { x: 0, y: 0 };
  let clock = 0;
  // Where on its wool the head is (or last was): round its upright axis from its own front, and up from its middle (rad).
  const spot = { yaw: 0, up: -0.05 };
  let isOut = true;
  // Its own day: how long it has been in this mode and how long it means to be; what it is doing with its head out and for how long.
  let mode: TitleMode = 'out';
  let modeT = 0;
  let modeFor = 0;
  let beat: TitleBeat = 'rest';
  let beatT = 0;
  let beatFor = 1;
  const between = (a: string, b: string): number => t(a) + Math.max(0, t(b) - t(a)) * rand();
  /** How far out the head is, 0 .. 1 (past 1 for a moment as it comes). */
  const outBy: SpringState = { x: 1, v: 0 };
  const yaw: SpringState = { x: 0, v: 0 };
  const pitch: SpringState = { x: 0, v: 0 };
  const lean: SpringState = { x: 0, v: 0 };
  const reach: SpringState = { x: 0, v: 0 };
  const alert: SpringState = { x: 0, v: 0 };
  // The wool: pushed in and springing back (jelly), turned a little (wobble), up off its rest (float).
  const jelly: SpringState = { x: 0, v: 0 };
  const wobble: SpringState = { x: 0, v: 0 };
  const float: SpringState = { x: 0, v: 0 };
  let shiverT = Infinity;
  // Turned by the hand: the angle and its speed (rad, rad/s); what the hand has turned it since the last frame; how fast it got while held.
  const spin = { a: 0, v: 0 };
  let held = false;
  let handTurn = 0;
  let fastest = 0;
  let awayT = 0;
  let quickIn = false;
  let dizzyT = Infinity;
  const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  // Going in: seconds since it began (Infinity: not going), and how far out it was then.
  let inT = Infinity;
  let inFrom = 1;
  // Coming out: how fast (0: not coming, or all but out and on its spring).
  let coming = 0;
  let hopT = Infinity;
  // The ears and the eyes go where they are asked on springs of their own: nothing of them jumps, and the ears swing on past and back.
  const earLs: SpringState = { x: 0, v: 0 };
  const earRs: SpringState = { x: 0, v: 0 };
  const wideS: SpringState = { x: 0, v: 0 };
  const swellS: SpringState = { x: 0, v: 0 };
  let duckT = Infinity;
  let ducks = 0;
  let blinkT = Infinity;
  let aimWas = 0;
  let near = 0;
  let acts = 0;
  // The idle act that is on, and since when; the one before.
  let act: IdleAct | null = null;
  let actT = 0;
  let actTime = 0;
  let actSign = 1;
  let lastAct: IdleAct | null = null;
  // The answer to a click that is on.
  let clicked: ClickAct | null = null;
  let clickT = 0;
  let clickSign = 1;
  let lastClick: ClickAct | null = null;
  // Looking about by itself: where to, and until when.
  const own = { x: 0, y: 0, until: 0 };
  // Where its middle and its head were drawn last, in the group.
  const middle = new Vector3(0, 0.8, 0);
  const headAt = new Vector3(0, 0.8, 0.6);
  const p = new Vector3();
  const q = new Vector3();
  const world = (v: Vector3): Vector3 => v.applyMatrix4(group.matrixWorld);
  const inPicture = (v: Vector3, camera: PerspectiveCamera, out: Vector3): Vector3 => world(out.copy(v)).project(camera);

  // How far the wool reaches from the middle of the ball where the head is, as it is drawn now
  // (metres at size 1; NaN: not known yet): the least of a few rays round the place, so the back
  // of the head is in the wool whatever lumps and hollows are there. Followed a little slowly, so
  // the head rides the wool as it wobbles and nothing of it jumps.
  let surf = NaN;
  const caster = new Raycaster();
  const found: Intersection[] = [];
  const from = new Vector3();
  const way = new Vector3();
  const ROUND: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const woolAt = (): number => {
    const wool = flock.meshes[0];
    if (!wool || !(pose.scale > 0)) return NaN;
    group.updateMatrixWorld(true);
    const size = pose.scale;
    const c = Math.cos(pose.yaw);
    const n = Math.sin(pose.yaw);
    let least = Infinity;
    for (const [a, b] of ROUND) {
      const up = spot.up + 0.16 * b;
      const yaw = spot.yaw + (0.16 * a) / Math.max(0.3, Math.cos(up));
      const ce = Math.cos(up);
      // (in the sheep's own frame, then turned as it is turned, then where it is)
      const dx = Math.sin(yaw) * ce;
      const dy = Math.sin(up);
      const dz = Math.cos(yaw) * ce;
      const far = 4;
      const lx = dx * far;
      const ly = pose.bodyY + t('ballUp') + dy * far;
      const lz = t('ballBack') + dz * far;
      from.set(pose.x + (lx * c + lz * n) * size, pose.y + ly * size, pose.z + (-lx * n + lz * c) * size);
      way.set(-(dx * c + dz * n), -dy, -(-dx * n + dz * c));
      caster.set(world(from), way.transformDirection(group.matrixWorld));
      found.length = 0;
      wool.raycast(caster, found);
      for (const hit of found) least = Math.min(least, far - hit.distance / size);
    }
    return Number.isFinite(least) ? least : NaN;
  };

  /** A place on the side of its wool that is to the viewer: right in front, towards a place in the picture, or anywhere (not where it last was). */
  const placeFront = (): { yaw: number; up: number } => ({ yaw: 0, up: -0.05 });
  const placeFor = (px: number, py: number, camera: PerspectiveCamera): { yaw: number; up: number } => {
    group.updateMatrixWorld();
    inPicture(middle, camera, p);
    return { yaw: clamp((px - p.x) * camera.aspect * 4, -t('spotYaw'), t('spotYaw')), up: clamp((py - p.y) * 4, -t('spotDown'), t('spotUp')) };
  };
  const placeAny = (): { yaw: number; up: number } => {
    const was = wrap(spot.yaw + spin.a);
    for (let i = 0; i < 8; i++) {
      const yaw = (2 * rand() - 1) * t('spotYaw');
      const up = -t('spotDown') + (t('spotUp') + t('spotDown')) * rand();
      if (Math.hypot(yaw - was, up - spot.up) > 0.45 || i === 7) return { yaw, up };
    }
    return placeFront();
  };

  const emerge = (at: { yaw: number; up: number }, startled: boolean): void => {
    if (mode !== 'in') return;
    mode = 'coming';
    modeT = 0;
    isOut = true;
    // (the place is on the side that is to the viewer now, however its wool has been turned)
    spot.yaw = at.yaw - spin.a;
    spot.up = at.up;
    surf = NaN;
    yaw.x = 0;
    yaw.v = 0;
    outBy.x = 0;
    outBy.v = 0;
    coming = startled ? 1.6 : 1;
    inT = Infinity;
    jelly.v -= startled ? 1.6 : 1;
    wobble.v += (at.yaw >= 0 ? -1 : 1) * 0.7;
    blinkT = 0.05;
    alert.x = startled ? 1.3 : 0.6;
    act = null;
    clicked = null;
  };
  const retreat = (): void => {
    if (mode !== 'out') return;
    mode = 'going';
    modeT = 0;
    isOut = false;
    act = null;
    clicked = null;
    // (out a little first, as one draws breath before going under) the wool closes over it: a shiver once it is in
    inT = 0;
    inFrom = Math.min(1, Math.max(0, outBy.x));
    shiverT = -t('inTime');
  };
  /** Out, and its own again: how long it means to stay out, and a look about first. */
  const settleOut = (): void => {
    mode = 'out';
    modeT = 0;
    modeFor = between('outMin', 'outMax');
    beat = 'rest';
    beatT = 0;
    beatFor = between('restMin', 'restMax');
  };
  settleOut();

  const startAct = (kind: IdleAct): void => {
    act = kind;
    lastAct = kind;
    actT = 0;
    actSign = rand() < 0.5 ? -1 : 1;
    actTime = { look: 2.8, yawn: 2.1, doze: 3.4, ears: 1.3, shake: 0.9, float: 3.4, up: 1.9, ponder: 3.2 }[kind];
    if (kind === 'yawn' || kind === 'ponder') sceneSound(kind === 'yawn' ? 'title-sheep-yawn' : 'title-sheep-huh');
    acts++;
    beat = 'act';
    beatT = 0;
    beatFor = actTime;
    if (kind === 'float') float.v += 0.9;
  };

  const handle: TitleSheep = {
    group,
    busy: false,
    offset,
    gaze: { x: 0, y: 0, startled: 0 },
    stretch: 0,
    get out() {
      return isOut;
    },
    comeOut(front = false, startled = false) {
      emerge(front ? placeFront() : placeAny(), startled);
    },
    goIn(atOnce = false) {
      if (!atOnce) {
        retreat();
        return;
      }
      mode = 'in';
      modeT = 0;
      modeFor = between('inMin', 'inMax');
      isOut = false;
      act = null;
      clicked = null;
      inT = Infinity;
      coming = 0;
      outBy.x = outBy.v = 0;
      shiverT = Infinity;
    },
    turn(by) {
      if (!held) {
        held = true;
        fastest = 0;
        // (taken hold of: whatever it was doing gives way; eyes on whoever has it)
        if (mode === 'out') {
          act = null;
          beat = 'rest';
          beatT = 0;
          beatFor = 0.8;
        }
        alert.x = 1;
      }
      handTurn += by;
    },
    letGo() {
      if (!held) return;
      held = false;
      if (fastest > t('dizzyAt')) dizzyT = 0;
      if (mode === 'out') {
        beatT = 0;
        beatFor = 1 + rand();
      }
    },
    get held() {
      return held;
    },
    squash(depth) {
      jelly.v += depth * 22;
    },
    act(kind) {
      if (mode !== 'out') return false;
      startAct(kind);
      return true;
    },
    putOut(at, up) {
      spot.yaw = at - spin.a;
      spot.up = up;
      surf = NaN;
      isOut = true;
      inT = Infinity;
      coming = 0;
      outBy.x = 1;
      outBy.v = 0;
      act = null;
      clicked = null;
      settleOut();
      modeFor = Infinity;
    },
    top(out) {
      group.updateMatrixWorld();
      return world(out.copy(headAt).setY(headAt.y + 0.55 * t('sheepSize')));
    },
    head(out) {
      group.updateMatrixWorld();
      world(out.copy(headAt));
      return tuckAt(outBy.x).shown ? smooth(0.25, 0.6, outBy.x) : 0;
    },
    hit(x, y, camera) {
      group.updateMatrixWorld();
      inPicture(middle, camera, p);
      inPicture(q.copy(middle).setY(middle.y + 0.85 * t('sheepSize')), camera, q);
      const r = Math.abs(q.y - p.y);
      return Math.hypot((x - p.x) * camera.aspect, y - p.y) < r * 1.2;
    },
    click(x, y, camera, which) {
      // (on its way in or out it finishes that first: a click then is nothing)
      if (mode === 'going' || mode === 'coming') return;
      if (mode === 'in') {
        // Poked in its wool: out it comes, towards where it was poked, eyes wide.
        emerge(placeFor(x, y, camera), true);
        return;
      }
      // One of its answers, not the one before. Whatever it was doing gives way to it (everything of it is on springs: nothing jumps).
      let kind = which;
      while (!kind || (!which && kind === lastClick)) kind = CLICK_ACTS[Math.floor(rand() * CLICK_ACTS.length)];
      clicked = lastClick = kind;
      clickT = 0;
      clickSign = rand() < 0.5 ? -1 : 1;
      act = null;
      beat = 'rest';
      beatT = 0;
      beatFor = 1.6 + 0.6 * rand();
      if (kind === 'flinch') jelly.v += 1;
      else if (kind === 'hop') {
        // (down first, then up)
        hopT = 0;
        jelly.v += 1.3;
      } else if (kind === 'nuzzle') jelly.v -= 0.7;
      else if (kind === 'jelly') {
        jelly.v += 2.2;
        wobble.v += 2 * clickSign;
      }
    },
    step(dt, camera, pointer) {
      if (stale) {
        stale = false;
        look = readSheepLook(roundTune);
        sim.setFleece(s.id, t('wool') * s.mass);
        flock.applyLook();
        sync();
      }
      if (reshape) {
        reshape = false;
        shapeNow = shapeOf();
        look = readSheepLook(roundTune);
        flock.rebuild();
        sync();
      }
      clock += dt;
      actT += dt;
      clickT += dt;
      duckT += dt;
      blinkT += dt;
      shiverT += dt;
      hopT += dt;
      const busy = handle.busy;
      const maxYaw = t('lookYaw');
      const maxPitch = t('lookPitch');
      const gain = t('lookGain');
      const size = t('sheepSize');

      // --- The wool floats: a slow bob; pushed, it gives and springs back.
      const bob = t('bob') * Math.sin(0.9 * clock) + 0.5 * t('bob') * Math.sin(0.37 * clock + 1);
      spring(float, act === 'float' ? holdAt(actT, 0, 0.9, 2.2, 3.3) : 0, 3.2, 0.5, dt);
      spring(jelly, 0, t('jellySpring'), t('jellyDamping'), dt);
      spring(wobble, 0, 7, 0.22, dt);
      group.updateMatrixWorld();

      // --- Turned by the hand: it goes with the hand, and on by itself when let go, slower and
      // slower. Its head is on its wool and goes round with it. Turned so its head is behind and left
      // there a moment, it goes in; and in its wool it turns back to face out of the picture.
      dizzyT += dt;
      const top = t('spinMax');
      if (held) {
        // (however fast the hand goes, it turns no faster than it can)
        const by = clamp(handTurn, -top * dt, top * dt);
        spin.a += by;
        const now = dt > 0 ? by / dt : 0;
        spin.v += (now - spin.v) * Math.min(1, dt * 18);
        fastest = Math.max(fastest, Math.abs(spin.v));
      } else {
        spin.v = clamp(spin.v, -top, top);
        spin.a += spin.v * dt;
        spin.v *= Math.exp(-t('spinFriction') * dt);
      }
      handTurn = 0;
      const away = Math.abs(wrap(spot.yaw + spin.a)) > t('awayAt');
      awayT = away && !held && Math.abs(spin.v) < 2 && mode === 'out' ? awayT + dt : 0;
      if (!busy && awayT > t('awayFor') && !clicked) {
        quickIn = true;
        retreat();
      }

      // --- Its own day. With its head out it does one thing after another: a look about, an act of
      // its own, or - only if the pointer is about, and only sometimes - a while of watching the
      // pointer; each is done before the next begins. After a time of its own choosing it goes in,
      // stays in for a time of its own choosing whatever the pointer does, and comes out again.
      modeT += dt;
      beatT += dt;
      const about = pointer.on && pointer.still < t('aboutFor') && !held;
      // (a pointer right up against its face gets a look even between other things: never in the middle of an act)
      inPicture(headAt, camera, p);
      const close = pointer.on && Math.hypot((pointer.x - p.x) * camera.aspect, pointer.y - p.y) < t('nearIn') * 1.5;
      if (!busy && mode === 'out' && beat === 'rest' && !clicked && close && about) {
        beat = 'watch';
        beatT = 0;
        beatFor = between('watchMin', 'watchMax') * 0.6;
        alert.x = 1;
      }
      if (!busy && mode === 'out' && !clicked && !held && beatT >= beatFor) {
        if (act) act = null;
        if (modeT >= modeFor && !held) retreat();
        else {
          const was = beat;
          if (about && was !== 'watch' && rand() < t('watchChance')) {
            beat = 'watch';
            beatFor = between('watchMin', 'watchMax');
            beatT = 0;
            // it has noticed the pointer: ears up, a little start
            alert.x = 1;
            jelly.v -= 0.4;
            blinkT = 0;
          } else if (was !== 'act' || rand() < 0.35) {
            let kind: IdleAct;
            do kind = IDLE_ACTS[Math.floor(rand() * IDLE_ACTS.length)];
            while (kind === lastAct);
            startAct(kind);
          } else {
            beat = 'rest';
            beatFor = between('restMin', 'restMax');
            beatT = 0;
          }
        }
      }
      if (!busy && mode === 'in' && modeT >= modeFor) emerge(placeAny(), false);
      if (clicked && clickT > 1.5) clicked = null;
      if (busy && act && beatT >= beatFor) act = null;

      // What it looks at: the pointer while it watches it; else somewhere of its own choosing.
      const follows = !busy && mode === 'out' && beat === 'watch';
      inPicture(headAt, camera, p);
      let dx = 0;
      let dy = 0;
      if (follows) {
        dx = (pointer.x - p.x) * camera.aspect;
        dy = pointer.y - p.y;
      } else if (!busy && isOut) {
        if (clock >= own.until) {
          const back = rand() < 0.45;
          own.x = back ? 0 : (rand() < 0.5 ? -1 : 1) * (0.3 + 0.6 * rand());
          own.y = back ? 0.03 : -0.15 + 0.5 * rand();
          own.until = clock + (back ? 1.4 : 0.8) + 1.6 * rand();
        }
        dx = own.x / Math.max(gain, 1e-3);
        dy = own.y / Math.max(gain, 1e-3);
      }
      const far = Math.hypot(dx, dy);

      // --- The head's turn and nod: first the pointer or its own looking about, then what its act adds.
      let aim = clamp(dx * gain, -maxYaw, maxYaw);
      let nod = clamp(dy * gain * 0.6, -maxPitch, maxPitch);
      if (Math.abs(aim - aimWas) > 0.32 && blinkT > 0.6) blinkT = 0;
      if (Math.abs(aim - aimWas) > 0.32 || blinkT === 0) aimWas = aim;
      let shut = 0;
      let ears = 0;
      let earL = 0;
      let earR = 0;
      let sink = 0;
      let swell = 0;
      let wideBy = 0;
      let push = 0;
      if (held || Math.abs(spin.v) > 1.5) {
        // going round: eyes wide and on whoever is doing it (as far as its neck lets it), ears streaming behind
        aim = 0;
        nod = 0.05;
        wideBy += 0.16;
      }
      const dizzy = dizzyT < 1.6 && !held ? (1 - dizzyT / 1.6) ** 1.2 : 0;
      if (dizzy > 0) {
        // let go after a fast turn: its head goes round by itself a little longer
        aim += 0.3 * dizzy * Math.sin(12 * dizzyT);
        nod += 0.14 * dizzy * Math.cos(12 * dizzyT);
        shut = Math.max(shut, 0.45 * dizzy);
      }
      if (act === 'ponder') {
        // off into the sky with half-shut eyes, one ear slowly up ... and then it has it: ears up, eyes wide, a little start
        const off = holdAt(actT, 0.1, 0.7, 2.2, 2.45);
        const got = actT > 2.45;
        aim = actSign * 0.42 * off + (got ? 0 : 0.04 * Math.sin(1.9 * actT));
        nod = 0.3 * off;
        shut = 0.38 * off;
        if (actSign > 0) earL += 0.55 * holdAt(actT, 0.6, 1.5, 2.2, 2.45);
        else earR += 0.55 * holdAt(actT, 0.6, 1.5, 2.2, 2.45);
        ears += 0.55 * flickAt(actT - 2.45, 0.6, 0.2);
        wideBy = 0.2 * holdAt(actT, 2.45, 2.55, 2.85, 3.15);
        if (got && actT - dt <= 2.45) jelly.v -= 0.9;
      } else if (act === 'yawn') {
        // head back, eyes shut, ears back, the wool filling up and letting go
        const k = holdAt(actT, 0.1, 0.7, 1.3, 1.9);
        nod += 0.45 * k;
        shut = smooth(0.25, 0.6, actT) * (1 - smooth(1.45, 1.8, actT));
        ears = -0.4 * k;
        swell = -0.07 * k;
      } else if (act === 'doze') {
        // eyes fall shut, the head sinks, sinks ... and starts up again
        const down = smooth(0.2, 2.4, actT);
        const start = actT > 2.6;
        shut = start ? 0 : Math.min(1, down * 1.6 + 0.12 * Math.sin(5 * actT) * down);
        sink = start ? 0 : 0.22 * down;
        nod -= start ? 0 : 0.35 * down;
        aim *= start ? 1 : 1 - down;
        if (start && actT - dt <= 2.6) {
          outBy.v += 2.5;
          alert.x = 1.2;
          jelly.v -= 0.7;
        }
        ears = -0.3 * down * (start ? 0 : 1);
      } else if (act === 'ears') {
        earL = 0.9 * flickAt(actT, 0.3) + 0.9 * flickAt(actT - 0.55, 0.3);
        earR = 0.9 * flickAt(actT - 0.28, 0.3) + 0.9 * flickAt(actT - 0.83, 0.3);
      } else if (act === 'shake') {
        aim += t('shakeTurn') * wagAt(actT, t('shakeTime'), 3);
        if (actT - dt <= 0) wobble.v += 1.2 * actSign;
      } else if (act === 'float') {
        // it looks down at how high it has got
        nod -= 0.3 * holdAt(actT, 0.5, 1.1, 2.0, 2.8);
        wideBy = 0.15 * holdAt(actT, 0.5, 1.0, 2.0, 2.6);
      } else if (act === 'up') {
        // up at the letters over its head, one side then the other
        nod += 0.4 * holdAt(actT, 0.1, 0.5, 1.3, 1.8);
        aim = 0.3 * actSign * Math.sin(Math.min(actT, 1.5) * 2.6);
      } else if (act === 'look') {
        aim = actSign * 0.5 * holdAt(actT, 0.1, 0.6, 1.1, 1.5) - actSign * 0.45 * holdAt(actT, 1.4, 1.9, 2.3, 2.7);
        nod = 0.1 * holdAt(actT, 0.1, 0.6, 2.3, 2.7);
      }
      if (clicked === 'flinch') {
        // its head back into the wool part of the way, and out again with big eyes
        sink = Math.max(sink, 0.2 * flickAt(clickT, 0.7, 0.2));
        wideBy = 0.22 * holdAt(clickT, 0.3, 0.45, 0.9, 1.3);
        shut = clickT < 0.14 ? 1 : shut;
      } else if (clicked === 'tilt') {
        const k = holdAt(clickT, 0, 0.22, 0.85, 1.25);
        aim += 0.3 * clickSign * k;
        nod += 0.14 * k;
        shut = Math.max(flickAt(clickT - 0.35, 0.14), flickAt(clickT - 0.6, 0.14));
        earL += clickSign > 0 ? 0.5 * k : 0;
        earR += clickSign < 0 ? 0.5 * k : 0;
      } else if (clicked === 'hop') {
        // the whole ball hops (below); ears up as it goes, eyes on whoever did that
        ears += 0.5 * holdAt(clickT, 0.1, 0.25, 0.45, 0.7);
        wideBy = 0.12 * holdAt(clickT, 0.1, 0.25, 0.5, 0.8);
      } else if (clicked === 'nuzzle') {
        // its face pushed out towards the hand, eyes shut for a moment, ears up
        push = 0.2 * holdAt(clickT, 0, 0.25, 0.7, 1.15);
        ears += 0.45 * holdAt(clickT, 0.05, 0.3, 0.7, 1.1);
        nod += 0.12 * holdAt(clickT, 0, 0.25, 0.7, 1.1);
        shut = holdAt(clickT, 0.12, 0.3, 0.6, 0.85);
      } else if (clicked === 'jelly') {
        nod += 0.14 * wagAt(clickT, 0.9, 2.5);
        aim += 0.16 * clickSign * wagAt(clickT, 0.9, 2);
        wideBy = 0.12 * flickAt(clickT, 0.7, 0.2);
      }
      if (busy) wideBy += 0.3 * handle.gaze.startled;
      spring(yaw, busy ? handle.gaze.x : aim, t('headSpring'), 0.5, dt);
      spring(pitch, busy ? handle.gaze.y : nod, t('headSpring'), 0.5, dt);
      // (the body after the head: towards the pointer, or the way an act has it look)
      spring(lean, busy || !isOut ? 0 : follows ? clamp(dx * gain, -1, 1) : clamp(1.5 * aim, -1, 1), t('bodySpring'), 0.6, dt);

      // Close by: it stretches towards the pointer and sniffs. Whipping past close by: it ducks.
      const wasNear = near;
      near = follows && isOut ? 1 - smooth(t('nearIn'), t('nearOut'), far) : 0;
      if (near > 0.6 && wasNear <= 0.6) sceneSound('title-sheep-sniff');
      spring(reach, near, 7, 0.45, dt);
      spring(alert, follows && isOut ? clamp(0.3 + pointer.speed * 0.25 + near * 0.5, 0, 1) : 0, 9, 0.7, dt);
      if (follows && isOut && pointer.speed > t('duckSpeed') && far < t('duckNear') && duckT > 1.4) {
        duckT = 0;
        ducks++;
        jelly.v += 1;
      }
      const duck = flickAt(duckT, 0.45);

      // --- How far out the head is: out with a push and a little too far, in more gently; an act or a duck can draw it part of the way in.
      if (isOut && coming > 0) {
        // Coming out takes its time too, evenly, until it is nearly there; the last of the way it springs (past, and back).
        outBy.v = coming / Math.max(0.05, t('outTime'));
        outBy.x += outBy.v * dt;
        if (outBy.x >= 0.8) coming = 0;
      } else if (isOut) spring(outBy, 1 - sink - 0.2 * duck, t('outSpring'), t('outDamping'), dt);
      else if (inT < Infinity) {
        // Going in takes its time, so every frame shows the head a little further in: out a touch first (a breath), then
        // under - slowly at first, while there is something of it to see, and the rest of the way faster.
        inT += dt;
        const u = Math.min(1, inT / Math.max(0.05, t('inTime')));
        outBy.x = u < 0.15 ? inFrom + 0.06 * Math.sin((Math.PI * u) / 0.15) : inFrom * (1 - ((u - 0.15) / 0.85) ** t('inEase'));
        outBy.v = 0;
        if (u >= 1) {
          // in: it stays as long as it likes, whatever the pointer does
          inT = Infinity;
          mode = 'in';
          modeT = 0;
          modeFor = quickIn ? between('awayInMin', 'awayInMax') : between('inMin', 'inMax');
          quickIn = false;
        }
      } else outBy.x = outBy.v = 0;
      if (mode === 'coming' && coming === 0 && modeT > t('outTime') + 0.35) settleOut();
      const tuck = tuckAt(outBy.x);
      // (going in or coming out the wool gives way round the head: wider for as long as the head is in its surface)
      const through = Math.sin(Math.PI * clamp(outBy.x, 0, 1));
      const parted = t('part') * through;

      // --- Draw: the sheep as the meadow draws it, standing ...
      // (where it looks is this file's business: the meadow's own looking about would swing the head on its neck besides)
      s.look = 0;
      s.lookT = 10;
      sim.step(dt);
      stepAnim(anim, s, look, dt, shape, sim);
      sheepPose(s, anim, look, shape, pose);
      const shiver = shiverT >= 0 && shiverT < 0.5 ? (1 - shiverT / 0.5) ** 2 * (0.6 * Math.sin(61 * shiverT) + 0.4 * Math.sin(97 * shiverT)) : 0;
      spring(swellS, swell, 9, 0.6, dt);
      // (going round fast it is flung a little wider)
      const flung = t('spinFling') * Math.min(1, Math.abs(spin.v) / 10);
      const j = jelly.x + swellS.x + parted + flung + 0.015 * Math.sin(1.7 * clock) - (busy ? handle.stretch : 0);
      // A hop (a click's answer): down in the wool, up, down again with a give.
      const hopU = (hopT - 0.1) / 0.38;
      const hopUp = hopU > 0 && hopU < 1 ? 4 * hopU * (1 - hopU) : 0;
      if (hopU >= 1 && (hopT - dt - 0.1) / 0.38 < 1) jelly.v += 1.6;
      pose.scale = size;
      pose.x = offset.x + t('bodyStep') * lean.x + 0.25 * float.x * Math.sin(0.8 * actT) + 0.03 * shiver;
      // ... lower by its legs, which it has not got: the wool floats just over the baseline
      pose.y = offset.y + (t('bodyUp') - pose.bodyY) * size + bob + 0.35 * float.x + t('hopUp') * hopUp;
      pose.z = 0;
      pose.yaw = spin.a + t('bodyTurn') * lean.x;
      // (the wool gives where the head goes through it: it swells out round the head, and lies flat again)
      pose.swell += t('giveSwell') * through;
      pose.swingX = pose.swingZ = 0;
      pose.bodyRoll += -t('bodyLean') * lean.x + 0.12 * wobble.x + 0.03 * shiver;
      for (const key of ['bodySx', 'bodySz', 'skinSx', 'skinSz'] as const) pose[key] *= 1 + j;
      for (const key of ['bodySy', 'skinSy'] as const) pose[key] *= 1 - 0.8 * j;
      for (const leg of pose.legs) {
        leg.hip[0] = leg.foot[0] = 0;
        leg.hip[1] = leg.foot[1] = pose.bodyY;
        leg.hip[2] = leg.foot[2] = 0;
      }
      // ... and its head, on its wool where it came out: the whole of it out of the wool, ears and
      // all, the back of it just against the wool, facing out from there and turned towards what it
      // looks at. Going in it sinks straight in, at its own size, towards the middle of the ball,
      // and the wool closes over it; coming out is the same the other way.
      const B = clamp(tuck.back, 0, 1);
      const shownOut = tuck.shown;
      // (coming, it is carried a little past where it rests before it settles)
      const past = Math.max(0, -tuck.back);
      // (it turns its face from the way it sticks out towards what it looks at, as far as its neck lets it)
      const outward = wrap(spot.yaw + pose.yaw);
      const turned = clamp(yaw.x - outward, -t('turnMax'), t('turnMax')) * (1 - tuck.flat);
      // Out, it sits in the wool: the back of its head and the roots of its ears in the wool's own
      // surface there (measured, as the wool is drawn), its face and its ears out of it. However it
      // stretches (towards a hand, past its place as it comes), the back of its head stays in.
      const here = shownOut ? woolAt() : NaN;
      if (Number.isFinite(here)) surf = Number.isFinite(surf) ? surf + (here - surf) * Math.min(1, dt * 14) : here;
      const skin = Number.isFinite(surf) ? surf : t('ballR');
      const more = Math.min(t('headMost') - t('headSeat'), 0.3 * past + t('sniff') * reach.x + push);
      const far0 = (skin + t('headSeat') + more) * (1 - B) + (t('ballR') - t('headIn')) * B;
      // (it ducks as it goes: down along the wool while it sinks, so even seen from straight in front
      // it goes somewhere - under - and comes up from there again)
      const ducked = smooth(0, t('duckBy'), B);
      const upAt = spot.up - t('duckDown') * ducked;
      const ce = Math.cos(upAt);
      pose.headX = Math.sin(spot.yaw) * ce * far0;
      pose.headY = pose.bodyY + t('ballUp') + Math.sin(upAt) * far0;
      pose.headZ = t('ballBack') + Math.cos(spot.yaw) * ce * far0;
      pose.headSize = tuck.shown ? t('headSize') : 1e-4;
      pose.headYaw = spot.yaw + turned;
      // (and its face tips down as it ducks: the last of it to be seen is the tuft on its head, wool into wool)
      pose.headPitch = -t('headUp') + t('tipIn') * ducked - t('spotTip') * upAt - pitch.x * (1 - tuck.flat) + 0.05 * reach.x * Math.sin(2 * Math.PI * 5.5 * clock);
      // Ears: where its mood has them, swung a little by the head's own turning and nodding; on springs, so they go past and come back.
      const both = t('earUp') + ears + 0.5 * alert.x * (1 - smooth(0.3, 0.9, alert.x)) + 0.3 * reach.x - 0.5 * duck + clamp(0.05 * pitch.v, -0.3, 0.3);
      const swung = clamp(0.07 * yaw.v + 0.05 * spin.v, -0.45, 0.45);
      // (the ear on the side that has swung back towards the wool is lifted along it, not laid into it)
      const lifted = t('earClear') * turned;
      spring(earLs, both + earL + swung + Math.max(0, lifted), t('earSpring'), t('earDamping'), dt);
      spring(earRs, both + earR - swung + Math.max(0, -lifted), t('earSpring'), t('earDamping'), dt);
      pose.earL = (pose.earL + earLs.x) * (1 - tuck.flat) - t('earFlat') * tuck.flat;
      pose.earR = (pose.earR + earRs.x) * (1 - tuck.flat) - t('earFlat') * tuck.flat;
      spring(wideS, t('eyesAlert') * Math.min(1.3, alert.x) + wideBy, 18, 0.6, dt);
      pose.wide *= t('eyes') * (1 + wideS.x);
      pose.blink = Math.max(pose.blink, shut, flickAt(blinkT, 0.16), duckT < 0.14 ? 1 : 0, tuck.flat > 0.5 && !isOut ? 1 : 0);
      flock.write(0, pose, look);
      flock.commit();
      if (socket) {
        // Where each ear is on its head (as the meshes draw it), and the wool's own space seen from the head.
        const hs = pose.headSize;
        const length = tune.get('sheepLook2.earLength') * hs;
        for (let side = 0; side < 2; side++) {
          const sign = side === 0 ? 1 : -1;
          const droop = tune.get('sheepLook2.earDroop') - (side === 0 ? pose.earL : pose.earR);
          earMid[side].set(
            sign * ((look.headWidth / 2) * hs * 0.78 + 0.5 * length * Math.cos(0.3) * Math.cos(droop)),
            (look.headHeight / 2) * hs * 0.4 - 0.5 * length * Math.cos(0.3) * Math.sin(droop),
            -(look.headLength / 2) * hs * 0.46 - 0.5 * length * Math.sin(0.3),
          );
        }
        rootM.compose(p.set(pose.x, pose.y, pose.z), turnQ.setFromAxisAngle(UP, pose.yaw), q.setScalar(pose.scale));
        turnQ.setFromAxisAngle(UP, pose.headYaw).multiply(tipQ.setFromAxisAngle(ACROSS, pose.headPitch));
        headM.compose(p.set(pose.headX, pose.headY, pose.headZ), turnQ, ONE).premultiply(rootM);
        flock.meshes[0].getMatrixAt(0, woolM);
        woolM.premultiply(headM.invert());
        const by = t('hollowBy') * smooth(0.3, 0.85, clamp(outBy.x, 0, 1));
        socket.set(woolM, earMid[0], earMid[1], 0.5 * length + t('hollow'), t('hollow') + 0.06, t('hollowUnder'), by, by);
      }

      middle.set(pose.x, pose.y + pose.bodyY * size, 0);
      const c = Math.cos(pose.yaw);
      const n = Math.sin(pose.yaw);
      headAt.set(pose.x + (pose.headX * c + pose.headZ * n) * size, pose.y + pose.headY * size, (-pose.headX * n + pose.headZ * c) * size);
    },
    state: () => ({ surf, spin: spin.a, spinSpeed: spin.v, held, spotYaw: spot.yaw, spotUp: spot.up, mode, beat, out: isOut, outBy: outBy.x, act, clicked, headYaw: pose.headYaw, headPitch: pose.headPitch, headSize: pose.headSize, earL: pose.earL, earR: pose.earR, blink: pose.blink, wide: pose.wide, ducks, near, acts }),
  };
  return handle;
}

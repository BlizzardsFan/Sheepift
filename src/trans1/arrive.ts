// The second level's side of the way from the first (./carry.ts), on a page opened with ?from=1
// and something kept: the first level's flock where it stood, the first level's camera, and the
// first level's world laid on the ground as a picture (./picture.ts) over this level's own.
//
// The middle, as ?variant=trans1= says (./ways.ts):
//   d  (default) a line comes in at the right and goes across to the left; right of it this
//      level, left of it still the first
//   a  the first level is a cloth, pulled away to the left from under the flock; this level's
//      ground spreads out from under it
//   c  cut out round the flock, lifted, the rest pulled away, put down on this level's page
// and the camera draws back to this level's own meanwhile. Then the same end for all three: this
// level's things put down one by one (for a and c first the barn and the trees), each at level
// 1 and free; the fence goes up round the field in two runs and closes at the front; the sheep
// counter, the shop's cards, and the hand. The sheep meanwhile go on as they were, each its own
// way, with the wool they had: none of them hops (in c they stand while the piece carries them).
// A press or a key while it goes on is nothing: it plays at its own pace. Every beat goes on
// the bus as trans1:beat (for sounds later).
import { ticketAwayWhile } from '../menu/ticket-fade';
import { Box3, CircleGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { InstancedMesh, Object3D, PerspectiveCamera } from 'three';
import { backOut } from '../hud/juice';
import type { LevelDeps } from '../levels/index';
import { sizeOf, styleOf } from '../level1/stages';
import type { Ctx } from '../main';
import { HELD_ID, holdOnlyFor } from '../render/hold';
import { takeCloudOver } from './cloud-carry';
import type { CloudOver } from './cloud-carry';
import { glance } from '../sheep/anim';
import { buildMoments } from '../sheep/moments';
import { arrival, arrivalHold, growCarried, offFoot, trans1Options, trans1Wait, underFoot } from './carry';
import type { Carried, Foot } from './carry';
import { buildLaid } from './picture';
import type { RawPicture } from './picture';
import { inFrame, onSettle, takeHanded } from '../onepage/api';
import type { SheepSnapshot } from '../sheep/sim';
import type { GroundShade, Laid } from './picture';
import { buildMiddle } from './ways';
import type { MiddleDeps } from './ways';

/** What is not drawn till it is put down (top of the scene, by name): what it is put down as. The cloud is drawn after the picture (it is see-through), so it comes once the new page is there. */
const HIDDEN: Readonly<Record<string, string>> = { 'level2-troughs': 'trough', 'sheep-counter': 'counter', market: 'cards', clouds: 'cloud' };

/** Drawn after this level's world and before the sheep. */
const LAID_ORDER = 5;
const SHEEP_ORDER = 6;
/** Presses: nothing else takes one while it goes on (over everything). */
const BUSY = 60;

export interface ArriveTools {
  /** Seconds since it began (-1: not yet; Infinity: done). */
  readonly t: number;
  readonly done: boolean;
  readonly way: string;
  /** What has been put down so far. */
  readonly put: readonly string[];
  /** How fast it plays (1, or trans1.skip after a press). */
  readonly speed: number;
  /** Where each thing came down, and how wide it is taken to be (m). */
  readonly landed: Record<string, { x: number; z: number; wide: number } | null>;
  /** The flock as the first level handed it: id, x, z, heading. */
  readonly carried: readonly { id: number; x: number; z: number; heading: number }[];
  /** (land1=walk) Each thing's sheep sent off from under it: where to, and how long it has waited (s). */
  readonly walkers: Record<string, { since: number; off: { id: number; x: number; z: number; trip: { x: number; z: number } | null }[] }>;
}

export { easedRun } from './ways';

/** One thing put down: what is drawn of it, and how. */
interface Thing {
  name: string;
  /** Lands at this time (s). */
  at: number;
  roots: () => Object3D[];
  /** The tune value that makes it there (level 0 -> 1), if any; it comes then with ../level2/landing.ts's own spring as well. */
  level?: 'level2.clone' | 'level2.shearers' | 'level2.milk';
  /** Falls from (m), in (s); shadow first; marks round its foot (dust puffs, 0: none) and the ring and star. */
  high: number;
  fall: number;
  shadow: boolean;
  dust: number;
  ring: boolean;
}

interface ThingState {
  mid: Vector3 | null;
  wide: number;
  /** Its foot on the map, as measured. */
  foot: Foot | null;
  shadow: Mesh | null;
  shown: boolean;
  landed: boolean;
  base: { o: Object3D; position: Vector3; scale: Vector3 }[];
}

let groundLaid = false;
/** On the second level's page come from the first: this level's ground is all there (the line has gone across), from then on. */
export function arrivalLaid(): boolean {
  return groundLaid;
}

export function installArrive(ctx: Ctx, deps: LevelDeps): void {
  const got = arrival();
  if (!got) return;
  const { carried, picture } = got;
  const { tune, time, camera, scene, bus, renderer } = ctx;
  const { sheep } = deps;
  // (?variant=trans1wait=short, the default: the line sets off as soon as the page is up)
  const short = trans1Wait(window.location.search) === 'short';
  const get = (k: string): number => tune.get(`trans1.${k === 'lineIn' && short ? 'lineInShort' : k}` as 'trans1.lineIn');
  const opt = trans1Options(window.location.search);
  const way = opt.way === 'off' ? 'd' : opt.way;
  const drop = opt.paste === 'drop';

  // (the menu's ticket away till every thing is down, then back: src/menu/ticket-fade.ts)
  ticketAwayWhile(time, tune, () => !done);

  // ----- the flock as it was
  restoreFlock(ctx, deps, carried);
  // (in one page: the first level went on being played while this one was built; the flock as it
  // is the moment this one goes on, src/onepage/**)
  if (inFrame())
    onSettle((last) => {
      const flock = (last as { flock?: SheepSnapshot } | null)?.flock;
      if (!flock || !Array.isArray(flock.sheep) || flock.sheep.length !== carried.flock.sheep.length) return;
      sheep.sim.restore(flock);
      for (const s of sheep.sim.sheep) if (s.held) sheep.sim.release(s.id, s.x, s.z);
      // (as restoreFlock: before the saved stages are put back on the first tick, src/level2/keep.ts)
      growCarried(sheep.sim, carried.stages, (seed) => sizeOf(ctx.tune, 'adult', seed));
    });
  // (nobody is sent off where a thing will come down till it does)
  arrivalHold.clear = true;

  // ----- the things are down only as they are put down
  const levelKeys = ['level2.clone', 'level2.shearers', 'level2.milk'] as const;
  for (const k of levelKeys) tune.set(k, 0);
  const hide = new Map<string, Object3D>();

  // ----- the picture over this level's world
  let laid: Laid | null = null;
  // (in one page the frame before handed its pixels over as they were: src/onepage/**)
  const handed = inFrame() ? takeHanded<RawPicture>('picture') : null;
  const laidFrom = handed ?? picture;
  if (laidFrom && carried.picture) {
    laid = buildLaid(laidFrom, carried.picture, LAID_ORDER, groundShade(scene));
    // (the first level's picture covers this level's own world at first: the last page's frame goes
    // once it is in, without waiting for this level's models, which come in under it)
    holdOnlyFor(laid.ready);
    // (the sheep's shadows; not this level's trees' on the first level's farm)
    const far = carried.flock.sheep.reduce((m, q) => ({ x: Math.max(m.x, Math.abs(q.x)), z: Math.max(m.z, Math.abs(q.z)) }), { x: 0, z: 0 });
    laid.shadeWithin(far.x + 3, far.z + 3);
    scene.add(laid.mesh);
  }

  // ----- the camera: from the first level's to this level's own
  const from = { position: new Vector3().fromArray(carried.camera.position), target: new Vector3().fromArray(carried.camera.target) };
  const to = { position: new Vector3(), target: new Vector3(), quaternion: camera.quaternion.clone(), near: camera.near, far: camera.far, taken: false };
  const takeOwn = (): void => {
    to.position.copy(camera.position);
    to.quaternion.copy(camera.quaternion);
    to.near = camera.near;
    to.far = camera.far;
    const dir = camera.getWorldDirection(new Vector3());
    const k = dir.y < -1e-6 ? camera.position.y / -dir.y : 10;
    to.target.copy(camera.position).addScaledVector(dir, k);
    to.taken = true;
  };
  const look = new Vector3();
  const place = (cam: PerspectiveCamera, e: number): void => {
    if (e >= 1) {
      cam.position.copy(to.position);
      cam.quaternion.copy(to.quaternion);
      cam.near = to.near;
      cam.far = to.far;
    } else {
      cam.position.lerpVectors(from.position, to.position, e);
      cam.lookAt(look.lerpVectors(from.target, to.target, e));
      // (the near and far planes as the first level's on the way to this level's: nothing near is cut off)
      const near0 = carried.camera.near ?? to.near;
      cam.near = Math.min(to.near, near0 + (to.near - near0) * e);
      cam.far = Math.max(to.far, carried.camera.far ?? to.far);
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  };

  // ----- the sun: as the first level had it, turned to this level's own as the camera draws back
  const ownSun = tune.get('level2.sunAzimuth');
  const turnSun = (e: number): void => {
    if (typeof carried.sun !== 'number') return;
    const want = carried.sun + (ownSun - carried.sun) * e;
    if (Math.abs(tune.get('sun.azimuth') - want) > 1e-3) tune.set('sun.azimuth', want);
  };
  turnSun(0);

  // ----- the sheep over the picture
  const orders = new Map<Object3D, number>();
  const sheepOnTop = (on: boolean): void => {
    scene.getObjectByName('sheep')?.traverse((o) => {
      if (on) {
        if (!orders.has(o)) orders.set(o, o.renderOrder);
        o.renderOrder = SHEEP_ORDER;
      } else if (orders.has(o)) o.renderOrder = orders.get(o)!;
    });
  };

  // ----- the hand takes nothing; a press or a key does not hurry it (it plays at its own pace)
  const speed = 1;
  let t = -1;
  let done = false;
  ctx.press.register({
    priority: BUSY,
    claim: () => (done || t < 0 ? null : { move() {}, up() {}, cancel() {} }),
  });

  // ----- the beats
  const beat = (what: string, at?: { x: number; z: number }): void => bus.emit('trans1:beat', { what, x: at?.x ?? 0, z: at?.z ?? 0 });
  const put: string[] = [];
  const marks = buildMoments(scene, tune);

  const sheepRoot = (): Object3D | undefined => scene.getObjectByName('sheep');

  // ----- the middle (./ways.ts)
  const middleDeps: MiddleDeps = {
    tune,
    laid,
    camera,
    canvas: renderer.domElement,
    sheep,
    sheepRoot,
    beat,
    marks,
    newGround: () => ({ halfX: tune.get('world.width') / 2, halfZ: tune.get('world.depth') / 2 }),
    scene,
  };
  const middle = buildMiddle(way, opt, middleDeps);

  // ----- what is put down, and when
  const backdropPart = (name: string): Object3D[] => {
    const root = scene.getObjectByName('level2-backdrop');
    return root ? root.children.filter((c) => c.name.startsWith(`level2-backdrop-${name}`)) : [];
  };
  const named = (name: string) => (): Object3D[] => {
    const o = scene.getObjectByName(name);
    return o ? [o] : [];
  };
  const things = (): Thing[] => {
    const T0 = middle.ready + get('pasteGap');
    const every = get('pasteEvery');
    const list: Thing[] = [];
    let first = T0;
    if (middle.backdrop) {
      list.push({ name: 'barn', at: T0, roots: () => backdropPart('barn'), high: get('dropHigh'), fall: get('dropTime'), shadow: true, dust: 8, ring: true });
      list.push({ name: 'trees', at: T0 + 0.2, roots: () => [...backdropPart('crowns'), ...backdropPart('trunks')], high: 3, fall: 0.1, shadow: false, dust: 0, ring: false });
      first = T0 + 0.85;
    }
    const thing = (name: string, i: number, roots: () => Object3D[], level?: Thing['level']): Thing => ({ name, at: first + i * every, roots, level, high: get('dropHigh'), fall: get('dropTime'), shadow: true, dust: 6, ring: !level });
    list.push(thing('clone', 0, named('level2-models'), 'level2.clone'));
    list.push(thing('trough', 1, named('level2-troughs')));
    list.push(thing('shear', 2, named('level2-vacuum'), 'level2.shearers'));
    list.push(thing('milk', 3, named('level2-milk'), 'level2.milk'));
    // (each held back as long as it waited for the sheep under it to walk off; the others keep their time)
    for (const th of list) th.at += waited.get(th.name) ?? 0;
    return list;
  };
  const states = new Map<string, ThingState>();
  // ----- a sheep where one of the four things comes down (?variant=land1=walk): it walks off first
  const LEVEL_THINGS = new Set(['clone', 'trough', 'shear', 'milk']);
  // (not the troughs: they stand on the sheep's map from the first frame, with the strips their
  // sheep eat in, and a sheep in those cannot walk, only slide out or be hopped out: ../level2/clear.ts)
  const WALK_OFF = new Set(['clone', 'shear', 'milk']);
  /** How long each thing has been held in the air so far (s). */
  const waited = new Map<string, number>();
  const walking = new Map<string, { ids: number[]; sent: Map<number, { x: number; z: number }>; since: number }>();
  /** Is the thing to stay up this frame, the sheep under it on their way off? */
  const holdUp = (th: Thing, s: ThingState, dt: number): boolean => {
    if (opt.land !== 'walk' || !WALK_OFF.has(th.name) || !s.foot) return false;
    const foot = s.foot;
    let w = walking.get(th.name);
    if (!w) {
      // (one sent off from under another thing already goes where that sent it)
      const taken = new Set([...walking.values()].flatMap((o) => o.ids));
      w = { ids: sheep.sim.sheep.filter((q) => !taken.has(q.id) && underFoot(foot, q.x, q.z, 0.5)).map((q) => q.id), sent: new Map(), since: 0 };
      walking.set(th.name, w);
    }
    if (w.ids.length === 0 || w.since >= get('landWaitMost')) return false;
    w.since += dt;
    const g = deps.sheep.sim;
    const field = { halfX: tune.get('world.width') / 2, halfZ: tune.get('world.depth') / 2, edge: 1.5 };
    for (const id of w.ids) {
      const was = w.sent.get(id);
      if (was) {
        // (still under it and sent somewhere else meanwhile, to eat or to stroll: off it first)
        const q = g.get(id);
        const trip = g.tripOf(id);
        if (q && !q.held && underFoot(foot, q.x, q.z, 0.1) && (!trip || Math.hypot(trip.x - was.x, trip.z - was.z) > 0.05)) g.trip(id, { x: was.x, z: was.z, r: 0.3, pace: get('landPace') });
        continue;
      }
      // (each a little late of its own: none of them sets off on the same beat)
      const late = ((((id * 0.618 + th.name.length * 0.37) % 1) + 1) % 1) * get('landLate');
      const q = g.get(id);
      if (!q || w.since < late) continue;
      // (past its nearest side, at the nearest spot a sheep may stand on: the troughs' eating strips and the like are not)
      const off = offFoot(foot, q.x, q.z, get('landRoom'), field);
      const [x, z] = g.landingSpot(off.x, off.z, id);
      const to = underFoot(foot, x, z, 0.45) ? off : { x, z };
      w.sent.set(id, to);
      g.trip(id, { x: to.x, z: to.z, r: 0.3, pace: get('landPace') });
      beat('walkoff', to);
    }
    return w.ids.some((id) => {
      const q = g.get(id);
      return !!q && underFoot(foot, q.x, q.z, 0.1);
    });
  };
  /**
   * (land1=walk) The three machines' feet, measured once at the start: each made for a few frames
   * (not drawn), measured, and unmade again. So their shadows and the sheep's ways off are known
   * while the machines are not there yet: nothing of them works and nothing of them stands on the
   * sheep's map till their sheep have walked off.
   */
  let premeasured = opt.land === 'walk' ? -1 : Infinity;
  const premeasure = (): void => {
    if (premeasured === Infinity) return;
    if (premeasured < 0) {
      for (const k of levelKeys) tune.set(k, 1);
      premeasured = 0;
      return;
    }
    if (++premeasured < 3) return;
    for (const th of things()) if (th.level) measure(th, stateOf(th), true);
    for (const k of levelKeys) tune.set(k, 0);
    premeasured = Infinity;
  };
  // ----- who may be sent off a thing that came down on it, and from when (../level2/clear.ts, through arrivalHold.may)
  const goAt = new Map<number, number>();
  const lateOf = (id: number): number => ((((id * 0.618 + 0.17) % 1) + 1) % 1) * get('offLate');
  arrivalHold.may = (id) => {
    const at = goAt.get(id);
    return at !== undefined && t >= at;
  };
  const letGoUnder = (s: ThingState): void => {
    arrivalHold.clear = false;
    if (s.foot) for (const q of sheep.sim.sheep) if (!goAt.has(q.id) && underFoot(s.foot, q.x, q.z, 0.8)) goAt.set(q.id, t + lateOf(q.id));
    if ([...LEVEL_THINGS].every((n) => states.get(n)?.landed)) for (const q of sheep.sim.sheep) if (!goAt.has(q.id)) goAt.set(q.id, t + lateOf(q.id));
  };
  const stateOf = (th: Thing): ThingState => {
    let s = states.get(th.name);
    if (!s) {
      s = { mid: null, wide: 1, foot: null, shadow: null, shown: false, landed: false, base: [] };
      states.set(th.name, s);
    }
    return s;
  };
  const measure = (th: Thing, s: ThingState, again: boolean): void => {
    if (s.mid && !again) return;
    const box = new Box3();
    for (const o of th.roots()) box.expandByObject(o);
    if (box.isEmpty()) return;
    s.mid = box.getCenter(new Vector3());
    s.mid.y = 0;
    s.wide = Math.max(1, Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
    s.foot = { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
    // (only part of a root may be this thing: the models' root also holds the fence, which is not up
    // yet; the carts' root reaches further than the cart)
    const part = th.name === 'clone' ? 'level2-clone-capsule' : th.name === 'shear' ? 'level2-vacuum-cart-0' : null;
    if (part) {
      const capsule = scene.getObjectByName(part);
      if (capsule) {
        const b = new Box3().setFromObject(capsule);
        if (!b.isEmpty()) {
          s.mid = b.getCenter(new Vector3());
          s.mid.y = 0;
          s.wide = Math.max(1, b.max.x - b.min.x, b.max.z - b.min.z);
          s.foot = { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
        }
      }
    }
  };
  const shadowOf = (x: number, z: number, r: number): Mesh => {
    const m = new Mesh(new CircleGeometry(1, 40), new MeshBasicMaterial({ color: new Color('#3a2a33'), transparent: true, opacity: 0.25, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(r, r * 0.7, 1);
    m.position.set(x, 0.03, z);
    m.renderOrder = LAID_ORDER + 0.5;
    scene.add(m);
    return m;
  };
  /** The thing's roots drawn at (lift m up, squashed to sy, sx), about the middle of its foot. */
  const pose = (s: ThingState, lift: number, sx: number, sy: number): void => {
    const mid = s.mid;
    for (const b of s.base) {
      b.o.scale.set(b.scale.x * sx, b.scale.y * sy, b.scale.z * sx);
      if (mid) b.o.position.set(b.position.x + (mid.x - b.position.x) * (1 - sx), b.position.y + lift, b.position.z + (mid.z - b.position.z) * (1 - sx));
      else b.o.position.set(b.position.x, b.position.y + lift, b.position.z);
    }
  };
  const stepThing = (th: Thing, dt: number): void => {
    const s = stateOf(th);
    const lead = th.shadow && drop ? get('shadowLead') : 0;
    const fall = drop ? th.fall : 0;
    const k = t - th.at;
    if (k < -Math.max(lead, fall) - 0.05) {
      for (const o of th.roots()) o.visible = false;
      return;
    }
    // (the level a little before it shows, so it is drawn by then and can be measured; with land1=walk
    // only once its shadow has waited for the sheep under it, as it comes down)
    const levelAt = opt.land === 'walk' && s.foot ? -fall - 0.05 : -Math.max(lead, fall) - 0.05;
    if (th.level && tune.get(th.level) < 1 && k >= levelAt) tune.set(th.level, 1);
    if (!s.base.length) s.base = th.roots().map((o) => ({ o, position: o.position.clone(), scale: o.scale.clone() }));
    // (measured again every frame till it shows: a thing just made may be put in its place a frame later;
    // not while it is not made yet: what was measured at the start stands, not the fence round it)
    measure(th, s, k < -fall && !(th.level && tune.get(th.level) < 1));
    if (k < -fall) {
      for (const o of th.roots()) o.visible = false;
      if (lead > 0 && k >= -lead && s.mid && !s.shadow) {
        s.shadow = shadowOf(s.mid.x, s.mid.z, s.wide * 0.55);
        // (whoever stands where it comes down hops off now: ../level2/clear.ts does it for what has a level)
      }
      // (its shadow is there: whoever stands under it walks off, and it waits up there till they have)
      if (s.shadow && holdUp(th, s, dt)) waited.set(th.name, (waited.get(th.name) ?? 0) + dt);
      if (s.shadow && s.mid) {
        // (a cart's root reaches further than the cart: no wider than a machine)
        const r = Math.min(s.wide, 6) * 0.55 * (0.5 + 0.5 * Math.min(1, (k + lead) / 0.1));
        s.shadow.scale.set(r, r * 0.7, 1);
        s.shadow.position.set(s.mid.x, 0.03, s.mid.z);
      }
      return;
    }
    for (const o of th.roots()) o.visible = true;
    if (!s.shown) {
      s.shown = true;
      put.push(th.name);
    }
    if (k < 0) {
      // falling, faster and faster, a little turned
      const u = 1 + k / Math.max(1e-3, fall);
      pose(s, th.high * (1 - u * u), 1, 1);
      if (s.shadow) s.shadow.visible = true;
      return;
    }
    if (!s.landed) {
      s.landed = true;
      if (s.shadow) {
        scene.remove(s.shadow);
        s.shadow.geometry.dispose();
        s.shadow = null;
      }
      landedNear(th, s);
      beat(th.name, s.mid ?? undefined);
      // (the sheep it came down on are sent off it now, each a little late of its own: ../level2/clear.ts;
      // once all four are down, any other still in one)
      if (LEVEL_THINGS.has(th.name)) letGoUnder(s);
    }
    // squashed, then up past its size and back (as the things' own spring)
    let sx = 1;
    let sy = 1;
    if (drop) {
      if (k < 0.06) {
        const u = Math.sin((k / 0.06) * Math.PI * 0.5);
        sy = 1 - 0.2 * u;
        sx = 1 + 0.12 * u;
      } else if (k < 0.41) {
        const u = (k - 0.06) / 0.35;
        const b = backOut(u, 2.2);
        sy = 0.8 + 0.2 * b;
        sx = 1.12 - 0.12 * b;
      }
    } else if (!th.level && k < 0.35) {
      const b = 0.33 + 0.67 * backOut(k / 0.35);
      sx = sy = b;
    }
    pose(s, 0, sx, sy);
  };
  const landedNear = (th: Thing, s: ThingState): void => {
    if (!s.mid) return;
    const { x, z } = s.mid;
    if (th.ring) marks.grow(x, 0.4, z, s.wide * 0.5, 4711 + put.length, null);
    for (let i = 0; i < th.dust; i++) {
      const w = (i / Math.max(1, th.dust)) * Math.PI * 2;
      marks.cloud(x + Math.cos(w) * s.wide * 0.45, 0.15, z + Math.sin(w) * s.wide * 0.3, 0.8, 4711 + i * 7 + put.length);
    }
    // (the sheep near by turn their heads to it, each its own way; nobody hops)
    for (const sh of sheep.sim.sheep) {
      const d = Math.hypot(sh.x - x, sh.z - z) - s.wide * 0.5;
      if (d < 6) {
        const a = sheep.animOf(sh.id);
        if (a) glance(a, sheep.look, Math.atan2(x - sh.x, z - sh.z) - sh.heading);
      }
    }
  };

  // ----- the cloud comes in with a little bounce once the new page is all there; or, with the first
  // level's cloud carried over (./cloud-carry.ts), that one glides to where this one is and gives way to it
  let over: CloudOver | null = null;
  let cloudAt = -1;
  let cloudScale: Vector3 | null = null;
  const stepCloud = (): void => {
    const o = hide.get('clouds');
    if (!o) return;
    if (t < middle.ready) {
      o.visible = false;
      return;
    }
    if (cloudAt < 0) {
      cloudAt = t;
      put.push('cloud');
      // (the first level's cloud, carried over, is there already: it gives way to this one)
      over?.hand(get('cloudHand'));
    }
    o.visible = true;
    cloudScale ??= o.scale.clone();
    const k = over ? 1 : Math.min(1, (t - cloudAt) / 0.35);
    o.scale.copy(cloudScale).multiplyScalar(k >= 1 ? 1 : 0.6 + 0.4 * backOut(k));
  };

  // ----- the fence, piece by piece in two runs from the back to the front, where it closes
  let fence: InstancedMesh | null = null;
  const fenceMesh = (): InstancedMesh | null => {
    if (fence) return fence;
    let best: InstancedMesh | null = null;
    scene.getObjectByName('level2-models')?.children.forEach((c) => {
      const m = c as InstancedMesh;
      if (m.isInstancedMesh && m.count > 0 && (!best || m.count > best.count)) best = m;
    });
    fence = best;
    return fence;
  };
  let pieces: { matrix: Matrix4; at: number; wave: number; x: number; z: number }[] | null = null;
  const fencePieces = (): typeof pieces => {
    const f = fenceMesh();
    if (!f) return null;
    if (pieces && pieces.length === f.count) return pieces;
    const list: { matrix: Matrix4; along: number; x: number; z: number }[] = [];
    const p = new Vector3();
    for (let i = 0; i < f.count; i++) {
      const m = new Matrix4();
      f.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      // (how far round from the back's middle, either way: 0 at the back, pi at the front)
      list.push({ matrix: m, along: Math.abs(Math.atan2(p.x, -p.z)), x: p.x, z: p.z });
    }
    const ranked = [...list].sort((a, b) => a.along - b.along);
    const last = Math.floor((list.length - 1) / 2);
    pieces = list.map((q) => {
      const r = Math.floor(ranked.indexOf(q) / 2);
      return { matrix: q.matrix, x: q.x, z: q.z, at: r * get('fenceStep'), wave: (last - r) * 0.008 };
    });
    return pieces;
  };
  const fenceAt = (): number => Math.max(...things().map((th) => th.at)) + get('fenceWait');
  const fenceSteps = (): number => Math.ceil((fenceMesh()?.count ?? 64) / 2) - 1;
  const fenceShut = (): number => fenceAt() + fenceSteps() * get('fenceStep') + 0.08;
  const scaled = new Matrix4();
  const stepFence = (): void => {
    const f = fenceMesh();
    const list = fencePieces();
    if (!f || !list) return;
    const k = t - fenceAt();
    const shut = t - fenceShut();
    list.forEach((q, i) => {
      const u = k - q.at;
      const fall = 0.08;
      let y = 0;
      let sy = 1;
      // (not up yet: nothing of it, not even flat)
      if (u < 0) {
        f.setMatrixAt(i, scaled.makeScale(0, 0, 0));
        return;
      }
      else if (u < fall) y = 1.5 * (1 - (u / fall) ** 2);
      else {
        const w = u - fall;
        sy = w < 0.06 ? 1 - 0.15 * Math.sin((w / 0.06) * Math.PI * 0.5) : w < 0.3 ? 1 - 0.15 * Math.cos(((w - 0.06) / 0.24) * Math.PI * 0.5) : 1;
      }
      // (closed: the whole ring bounces once, from where it closed both ways)
      const b = shut - q.wave;
      if (b > 0 && b < 0.25) sy *= 1 + 0.12 * Math.sin((b / 0.25) * Math.PI);
      scaled.copy(q.matrix);
      scaled.elements[4] *= sy;
      scaled.elements[5] *= sy;
      scaled.elements[6] *= sy;
      scaled.elements[13] += y;
      f.setMatrixAt(i, scaled);
    });
    f.instanceMatrix.needsUpdate = true;
  };
  const fenceBack = (): void => {
    const f = fenceMesh();
    if (!f || !pieces) return;
    pieces.forEach((q, i) => f.setMatrixAt(i, q.matrix));
    f.instanceMatrix.needsUpdate = true;
  };
  const closeFence = (): void => {
    put.push('fence');
    const front = pieces?.reduce((m, q) => (q.z > m.z ? q : m), pieces[0]);
    const x = 0;
    const z = front ? front.z : 15;
    marks.grow(x, 0.5, z, 2, 9001, { x, y: 1.2, z });
    beat('fence', { x, z });
  };
  const counterAt = (): number => fenceShut() + get('counterAfter');
  const cardsAt = (): number => counterAt() + get('cardsAfter');
  const endAt = (): number => cardsAt() + get('handAfter');

  const start = (): void => {
    t = 0;
    if (!to.taken) takeOwn();
    place(camera, 0);
    for (const name of Object.keys(HIDDEN)) {
      const o = scene.getObjectByName(name);
      if (o) hide.set(name, o);
    }
    for (const o of hide.values()) o.visible = false;
    if (middle.backdrop) for (const o of scene.getObjectByName('level2-backdrop')?.children ?? []) o.visible = false;
    stepFence();
    sheepOnTop(true);
    beat('start');
  };

  const finish = (): void => {
    done = true;
    t = Infinity;
    place(camera, 1);
    turnSun(1);
    if (laid) {
      scene.remove(laid.mesh);
      laid.dispose();
      laid = null;
    }
    for (const s of states.values()) {
      if (s.shadow) scene.remove(s.shadow);
      pose(s, 0, 1, 1);
    }
    middle.end();
    arrivalHold.clear = false;
    arrivalHold.may = () => true;
    sheepOnTop(false);
    for (const o of hide.values()) o.visible = true;
    for (const o of scene.getObjectByName('level2-backdrop')?.children ?? []) o.visible = true;
    const cloud = hide.get('clouds');
    if (cloud && cloudScale) cloud.scale.copy(cloudScale);
    over?.hand(0);
    fenceBack();
    beat('done');
  };

  let first = true;
  time.onTick((dt) => {
    if (done) return;
    if (first) {
      // (once the first level's last frame held over this page is gone: this level's own camera is where its fit put it)
      if (document.getElementById(HELD_ID)) {
        if (!to.taken) {
          takeOwn();
          place(camera, 0);
        }
        return;
      }
      first = false;
      start();
      over = takeCloudOver(camera, hide.get('clouds'), renderer.domElement);
    }
    const step = dt * speed;
    t += step;
    if (t >= middle.ready) groundLaid = true;
    const e = middle.cam(t);
    place(camera, e);
    turnSun(e);
    // (a sheep's mesh made since, as one of another look comes in: over the picture too)
    sheepOnTop(true);
    middle.step(t, step);
    // hold the hidden ones hidden (some are shown by their own code every frame)
    for (const [name, o] of hide) if (name !== 'clouds' && !put.includes(HIDDEN[name])) o.visible = false;
    if (over && t < middle.ready) over.step(t, middle.ready);
    stepCloud();
    premeasure();
    for (const th of things()) stepThing(th, step);
    stepFence();
    if (t >= fenceShut() && !put.includes('fence')) closeFence();
    if (t >= counterAt() && !put.includes('counter')) {
      put.push('counter');
      beat('counter');
    }
    if (t >= cardsAt() && !put.includes('cards')) {
      put.push('cards');
      beat('cards');
    }
    marks.step(step);
    if (t >= endAt()) finish();
  });

  // ----- window.__game.trans1
  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    const tools: ArriveTools = {
      get t() {
        return t;
      },
      get done() {
        return done;
      },
      way,
      get put() {
        return put;
      },
      get speed() {
        return speed;
      },
      get landed() {
        const out: Record<string, { x: number; z: number; wide: number } | null> = {};
        for (const [name, st] of states) out[name] = st.mid ? { x: st.mid.x, z: st.mid.z, wide: st.wide } : null;
        return out;
      },
      carried: carried.flock.sheep.map((q) => ({ id: q.id, x: q.x, z: q.z, heading: q.heading })),
      get walkers() {
        const out: ArriveTools['walkers'] = {};
        for (const [name, w] of walking) {
          out[name] = {
            since: w.since,
            off: [...w.sent].map(([id, to]) => {
              const trip = sheep.sim.tripOf(id);
              return { id, x: to.x, z: to.z, trip: trip ? { x: trip.x, z: trip.z } : null };
            }),
          };
        }
        return out;
      },
    };
    (window.__game as unknown as { trans1: ArriveTools }).trans1 = tools;
  });
}

/** The flock as the first level had it: where each stood, how big, its wool, its stage. */
function restoreFlock(ctx: Ctx, deps: LevelDeps, carried: Carried): void {
  const { sheep } = deps;
  sheep.sim.restore(carried.flock);
  // (one the first level still had in a thing as the page changed is nobody's here: let go where it stands, or it would never move again)
  for (const s of sheep.sim.sheep) if (s.held) sheep.sim.release(s.id, s.x, s.z);
  for (const s of sheep.sim.sheep) {
    const stage = carried.stages[s.id] ?? 'adult';
    sheep.setStyle(s.id, styleOf(ctx.tune, stage));
  }
  // (each lamb and teen at the size it will have grown: the second level makes it small again as it
  // puts it at its stage, on its first tick, from the saved game, src/level2/keep.ts)
  growCarried(sheep.sim, carried.stages, (seed) => sizeOf(ctx.tune, 'adult', seed));
  // (drawn as big at once: the grow spring where it was)
  let left = 3;
  const off = ctx.time.onTick(() => {
    for (const s of sheep.sim.sheep) {
      const a = sheep.animOf(s.id);
      const g = carried.grown[s.id];
      if (a && g !== undefined) {
        a.grow.x = g;
        a.grow.v = 0;
      }
    }
    if (--left <= 0) off();
  });
}

/** The ground's own painted shadow uniforms (src/world/ground.ts puts them in as its shader is made): asked of its material the same way. */
function groundShade(scene: Object3D): GroundShade | null {
  const ground = scene.getObjectByName('ground') as Mesh | undefined;
  const material = ground?.material as { onBeforeCompile?: (shader: unknown, renderer: unknown) => void } | undefined;
  if (!material?.onBeforeCompile) return null;
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <opaque_fragment>' };
  try {
    material.onBeforeCompile(shader, null);
  } catch {
    return null;
  }
  const u = shader.uniforms;
  return u.uShadeMap && u.uShade && u.uShadowColor ? { uShadeMap: u.uShadeMap, uShade: u.uShade, uShadowColor: u.uShadowColor } : null;
}

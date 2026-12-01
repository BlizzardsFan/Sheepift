// The end of the first level on the page (only with ?dev=level1): the thing under the cloth at the
// paper's edge, the wind, and all the wool at once. What happens when is ./rules.ts; here it is drawn
// and wired to the sheep, the hand and the counter.
//
// window.__game.burst (tests, tools, the panel): show() pay() lift(), cloth() = where to press.
import type { Vector3 } from 'three';
import { Vector3 as Vec3 } from 'three';
import { installPointer } from '../hud/pointer';
import type { PressSession } from '../input/press';
import type { HopPlan, Station } from '../host/api';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { buildCloth } from '../props/cloth';
import type { Cloth, ClothForm } from '../props/cloth';
import { putDown } from '../sheep/anim';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildMoments } from '../sheep/moments';
import { mulberry32 } from '../world/layout';
import type { WoolBank } from '../wool/bank';
import type { WoolGoal } from '../wool/index';
import type { FlyTarget } from '../wool/sim';
import { buildBurstPuffs } from './puffs';
import { trans1Options } from '../trans1/carry';
import { createBurst, poseOf } from './rules';
import type { Blown, BurstTimes } from './rules';
import { buildWind } from './wind';

export interface BurstApi {
  readonly phase: string;
  show(): void;
  pay(): void;
  lift(): boolean;
  /** Client (CSS) px of the middle of the cloth, or null when it is not there. */
  cloth(): { x: number; y: number; r: number } | null;
}

/** Presses: the cloth after the sheep, before the ground; while it all goes on, before everything. */
const CLOTH_PRIORITY = 9;
const BUSY_PRIORITY = 40;

export function installBurst(ctx: Ctx, { sheep, grab, wool }: { sheep: SheepHandle; grab: GrabHandle; wool: WoolBank & WoolGoal }): void {
  if (!ctx.level1.on) return;
  const { tune, time, bus, scene, camera, renderer } = ctx;
  const { life, stations } = ctx.level1;
  const get = (k: string): number => tune.get(`burst.${k}` as 'burst.cover');
  const canvas = renderer.domElement;
  const place = (): { x: number; z: number } => ({ x: get('x'), z: get('z') });
  const times = (): BurstTimes => ({
    auto: get('auto'),
    windWait: get('windWait'),
    windSpeed: get('windSpeed'),
    steps: get('steps'),
    layer: get('layer'),
    full: get('full'),
    stop: get('stop'),
    cover: get('cover'),
    hold: get('hold'),
    drain: get('drain'),
    fly: get('fly'),
    joyWait: get('joyWait'),
    joyHops: get('joyHops'),
    joyTime: get('joyTime'),
  });
  const moments = buildMoments(scene, tune);
  const puffs = buildBurstPuffs(ctx);
  const wind = buildWind(ctx, puffs);
  const goal: FlyTarget = { x: 0, y: 0, z: 0, upX: 0, upY: 1, upZ: 0, size: 1 };

  // ----- the sheep's side: while the cloth is there they walk round it; then they are all ours
  const standing = (): boolean => burst.phase !== 'none' && burst.phase !== 'open' && burst.phase !== 'over';
  const station: Station = {
    name: 'cloth',
    takes: () => false,
    free: () => 0,
    door: () => null,
    over: () => null,
    cue() {},
    enter() {},
    lost() {},
    blocks: () => (standing() ? [{ ...place(), r: get('size') * 1.25 }] : []),
  };
  stations.add(station);

  /** Until when each is in the air on a hop of its own (its place is the hop's). */
  const air = new Map<number, number>();
  const burst = createBurst({
    times,
    place,
    flock: () => sheep.sim.sheep,
    seize(id) {
      const out = stations.ownerOf(id) !== null;
      if (!stations.seize(id, station)) return false;
      const s = sheep.sim.get(id)!;
      if (out) air.set(id, time.now + tune.get('level1.hopTime') + 0.05);
      else {
        // It starts.
        const plan: HopPlan = { x: s.x, z: s.z, height: get('startle'), time: 0.3 };
        stations.hop(id, plan);
        air.set(id, time.now + 0.32);
      }
      return true;
    },
    letGo(id) {
      const s = sheep.sim.get(id);
      if (s) stations.letOut(id, { x: s.x, z: s.z, height: 0.25, time: 0.22, heading: s.heading });
    },
    layers(id) {
      const row = life.row(id);
      return { now: row?.layers ?? 0, most: Math.max(1, row?.fullLayers ?? 1) };
    },
    take(id) {
      sheep.sim.setFleece(id, 1000);
      return life.takeWool(id);
    },
    beat(what, id) {
      const at = place();
      const a = id === undefined ? undefined : sheep.animOf(id);
      const s = id === undefined ? undefined : sheep.sim.get(id);
      switch (what) {
        case 'show':
          puffs.prepare();
          wind.prepare();
          since.show = time.now;
          roomDue = true;
          bus.emit('cloth:show', at);
          for (let i = 0; i < 4; i++) moments.cloud(at.x + Math.cos(i * 1.6 + 0.4) * 1.5, 0.15, at.z + Math.sin(i * 1.6 + 0.4) * 1.3, 0.8, 91 + i);
          break;
        case 'push':
          pushWay = 2.4 + (((pushes++ * 0.618) % 1) - 0.5) * 2.6;
          bus.emit('cloth:push', at);
          break;
        case 'fly':
          since.fly = time.now;
          held = null;
          pointer.shop(false);
          grab.cancel();
          bus.emit('cloth:fly', at);
          break;
        case 'layer':
          bus.emit('burst:layer', { id: id! });
          if (s && a) {
            const rand = (k: number): number => Math.abs(Math.sin(id! * 12.9 + time.now * 7.7 + k * 4.1));
            for (let k = 0; k < 3; k++) {
              const w = rand(k) * 6.28;
              puffs.dust({ x: s.x + Math.cos(w) * 0.5 * s.scale, y: 0.9 * s.scale, z: s.z + Math.sin(w) * 0.5 * s.scale, vx: Math.cos(w) * 4, vy: 1.6 + 2 * rand(k + 5), vz: Math.sin(w) * 4, size: 0.15 * s.scale, life: 0.3, drag: 5 });
            }
          }
          break;
        case 'full':
          bus.emit('burst:full', { id: id! });
          if (s) moments.grow(s.x, sheep.topOf(s.id) * 0.5, s.z, s.scale, s.id * 7919, { x: s.x, y: sheep.topOf(s.id), z: s.z + 0.2 });
          break;
        case 'stop':
          bus.emit('burst:stop', {});
          break;
        case 'pop':
          bus.emit('burst:pop', { sheep: burst.sheep.size, worth: burst.worth });
          break;
        case 'covered':
          moved = true;
          bareGround();
          bus.emit('level1:covered', {});
          break;
        case 'open':
          moved = true;
          bus.emit('level1:open', {});
          break;
        case 'over':
          bus.emit('level1:over', {});
          bus.emit('level1:done', {});
          break;
      }
    },
    burst(worth, off) {
      wool.target(goal);
      puffs.start(sourcesOf(off), worth, goal);
      for (const b of off) {
        const s = sheep.sim.get(b.id);
        if (!s) continue;
        // Tufts all round it, along the ground and up, at once.
        const n = 12;
        for (let k = 0; k < n; k++) {
          const w = ((k + b.own) / n) * Math.PI * 2;
          const r = sheep.widthOf(s.id) * 0.5;
          puffs.dust({ x: s.x + Math.cos(w) * r, y: 0.7 * s.scale, z: s.z + Math.sin(w) * r, vx: Math.cos(w) * 13, vy: 1 + (k % 3) * 2.4, vz: Math.sin(w) * 13, size: 0.24 * s.scale, life: 0.42, drag: 4 });
        }
        moments.grow(s.x, sheep.topOf(s.id) * 0.5, s.z, s.scale * 1.7, s.id * 7919, null);
      }
      shook = time.now;
    },
    rand: mulberry32(tune.get('world.seed') + 4051),
  });
  const sourcesOf = (off: readonly Blown[]): { x: number; y: number; z: number; r: number }[] =>
    off.flatMap((b) => {
      const s = sheep.sim.get(b.id);
      return s ? [{ x: s.x, y: sheep.topOf(b.id) * 0.5, z: s.z, r: Math.max(0.35, sheep.widthOf(b.id) * 0.5) }] : [];
    });
  /** A round of bare earth where it stood. */
  const bareGround = (): void => {
    const at = place();
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2;
      const far = i === 8 ? 0 : get('size') * 0.42;
      ctx.grass.clear(at.x - 0.2 * get('size') + Math.cos(a) * far * 1.15, at.z + Math.sin(a) * far, get('size') * 0.55);
    }
  };

  // ----- the cloth
  let cloth: Cloth | null = null;
  const since = { show: -Infinity, fly: Infinity };
  /** When everything went off (the picture jolts). */
  let shook = -Infinity;
  let jolted = false;
  let pushWay = 2.4;
  let pushes = 0;
  let roomDue = false;
  let moved = false;
  /** The press on it: where it began, how far it is pulled (px up; px to the side). */
  let held: { x: number; y: number; up: number; side: number } | null = null;
  /** As drawn: how far up it is pulled, its lean, how far it swells (metres; shares). */
  let pull = 0;
  let pullV = 0;
  let lean = 0;
  tune.onChange((path) => {
    if (path.startsWith('burst.cloth')) cloth?.look();
    if (path === 'burst.x' || path === 'burst.z' || path === 'burst.size') moved = true;
  });
  const build = (): Cloth => {
    if (!cloth) {
      cloth = buildCloth(tune);
      cloth.mesh.visible = false;
      addToScene(scene, cloth.mesh, { cast: true });
    }
    return cloth;
  };
  const form: ClothForm = { time: 0, push: 0, pushWay: 0, swell: 0, shake: 0, pull: 0, leanX: 0, leanZ: 0, sheet: 0 };
  const drawCloth = (dt: number, now: number): void => {
    const on = burst.phase !== 'none' && now - since.fly < get('flyTime') + 0.4;
    if (!on) {
      if (cloth) cloth.mesh.visible = false;
      return;
    }
    const c = build();
    c.mesh.visible = true;
    const at = place();
    const size = get('size');
    const k = size / c.shape.half;
    const flying = now - since.fly;
    const t = now - since.show;
    const held01 = held ? Math.min(1, Math.max(0, held.up) / Math.max(get('pullFar'), 1)) : 0;
    // The pull follows the hand and swings back when it is let go.
    const to = held ? get('pullUp') * (0.12 + 0.88 * held01) : 0;
    pullV += ((to - pull) * 420 - pullV * 22) * dt;
    pull += pullV * dt;
    lean += ((held ? Math.max(-0.6, Math.min(0.6, held.side / 160)) : 0) - lean) * (1 - Math.exp(-14 * dt));
    const urge = burst.phase === 'paid' ? 0.25 + 0.75 * burst.urge ** 1.5 : 0;
    form.time = now;
    const p = burst.sincePush;
    form.push = p < 1.2 ? get('push') * (burst.phase === 'paid' ? 1.2 + 0.5 * burst.urge : 1) * Math.exp(-4.2 * p) * Math.sin(Math.min(1, p / 0.07) * 1.571) * (0.62 + 0.38 * Math.cos(15 * p)) : 0;
    form.pushWay = pushWay;
    form.swell = get('urge') * urge * urge + 0.012 * Math.sin(1.9 * now);
    form.shake = urge * get('shake') + (p < 0.5 ? 0.02 * (1 - p / 0.5) : 0);
    form.pull = pull / k;
    form.leanX = lean;
    form.leanZ = 0;
    form.sheet = 0;
    // Up out of the ground: past its size, and back.
    const u = Math.min(1, t / Math.max(get('upTime'), 1e-3));
    const spring = u >= 1 ? 1 : 1 - Math.exp(-5.2 * u) * Math.cos(11.5 * u) * (1 - u);
    let tall = 0.02 + 0.98 * spring;
    let wide = u >= 1 ? 1 : 0.35 + 0.65 * Math.min(1.15, spring) + 0.25 * (1 - spring);
    c.mesh.position.set(at.x, -get('sink'), at.z);
    // (it rocks as it is pushed, the harder the sooner it goes)
    const rock = p < 0.7 ? get('rock') * (burst.phase === 'paid' ? 1 + burst.urge : 1) * Math.exp(-5 * p) * Math.sin(22 * p) : 0;
    c.mesh.rotation.set(0.5 * rock, 0.5, rock);
    if (u >= 1) {
      const hop = p < 0.7 ? Math.exp(-6 * p) * Math.sin(16 * p) : 0;
      tall *= 1 + 0.16 * hop;
      wide *= 1 - 0.07 * hop;
    }
    if (flying >= 0) {
      // Off: first stretched straight up, then a sheet that flaps, over the meadow and out of the picture.
      const f = flying / Math.max(get('flyTime'), 0.1);
      form.sheet = Math.min(1, Math.max(0, (flying - 0.08) / 0.36));
      // (snatched up by its top, whatever it was pulled so far)
      form.pull = (Math.max(pull, get('pullUp')) / k) * Math.min(1, Math.max(pull / Math.max(get('pullUp'), 1e-3), flying / 0.07));
      form.shake = form.push = 0;
      // Up and over the far side of the meadow on the wind, turning over on its way, and out at the top.
      const [dx] = into(at);
      const rise = 1 - (1 - Math.min(1, f)) ** 3;
      c.mesh.position.set(at.x + dx * get('flyFar') * f ** 1.25 + 0.7 * Math.sin(6 * flying) * f, -get('sink') + get('flyUp') * rise + 1.1 * Math.sin(5.2 * flying) * Math.min(1, 2 * f) + 6 * Math.max(0, f - 0.62) ** 1.5 * 4, at.z - 7.5 * f);
      const over = get('flyTurns') * 6.283 * Math.min(1, Math.max(0, f - 0.06)) ** 1.1;
      c.mesh.rotation.set(0.5 * Math.sin(4.4 * flying) * f, 0.5 * (1 - f) + 0.5 * Math.sin(3 * flying) * f, over + 0.25 * Math.sin(5 * flying) * f);
      tall = 1 + 0.5 * Math.exp(-9 * flying) * Math.sin(Math.min(1, flying / 0.05) * 1.57);
      wide = 1;
    }
    c.mesh.scale.set(k * wide, k * tall, k * wide);
    c.write(form);
  };
  /** From the cloth towards the meadow, unit. */
  const into = (at: { x: number; z: number }): [number, number] => {
    const d = Math.max(0.01, Math.hypot(at.x, at.z));
    return [-at.x / d, -at.z / d];
  };

  // ----- the hand on it
  const pointer = installPointer(canvas);
  const v = new Vec3();
  const onScreen = (x: number, y: number, z: number, out: Vector3 = v): { x: number; y: number } => {
    camera.updateMatrixWorld();
    out.set(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((out.x + 1) / 2) * r.width, y: r.top + ((1 - out.y) / 2) * r.height };
  };
  const clothAt = (): { x: number; y: number; r: number } | null => {
    if (burst.phase !== 'up' && burst.phase !== 'paid') return null;
    const at = place();
    const k = get('size');
    const mid = onScreen(at.x, k * 0.55, at.z);
    const side = onScreen(at.x + k, k * 0.55, at.z);
    return { ...mid, r: Math.hypot(side.x - mid.x, side.y - mid.y) * get('reach') };
  };
  const over = (e: PointerEvent): boolean => {
    const c = clothAt();
    return c !== null && Math.hypot(e.clientX - c.x, e.clientY - c.y) <= c.r;
  };
  const nothing: PressSession = { move() {}, up() {}, cancel() {} };
  ctx.press.register({ priority: BUSY_PRIORITY, claim: () => (burst.busy ? nothing : null) });
  ctx.press.register({
    priority: CLOTH_PRIORITY,
    claim(e) {
      if (!over(e)) return null;
      burst.push();
      if (burst.phase !== 'paid') return nothing;
      held = { x: e.clientX, y: e.clientY, up: 0, side: 0 };
      bus.emit('cloth:pull', place());
      pointer.hand('shut');
      const end = (): void => {
        held = null;
        pointer.hand(null);
      };
      return {
        move(m) {
          if (!held) return;
          held.up = held.y - m.clientY;
          held.side = m.clientX - held.x;
          if (held.up >= get('pullFar')) {
            end();
            burst.lift();
          }
        },
        // (a click, or a pull that did not go all the way: it is off too)
        up() {
          end();
          burst.lift();
        },
        cancel: end,
      };
    },
  });
  let hovering = false;
  window.addEventListener('pointermove', (e) => {
    const now = burst.phase === 'paid' && !ctx.press.busy && over(e);
    if (now === hovering) return;
    hovering = now;
    pointer.shop(now);
  });

  // ----- it comes of the shop
  // (only for the wind and the wool, ?variant=out1=burst: by default the last card goes straight on
  // to the second level, src/trans1/leave.ts, and no cloth is laid on the field or pushes under it)
  bus.on('market:up', () => {
    if (trans1Options(window.location.search).out !== 'plain') burst.show();
  });
  bus.on('market:buy', ({ thing }) => {
    // (?variant=out1=plain: no wind and wool; on to the second level at once, src/trans1/leave.ts)
    if (thing === 'cloth' && trans1Options(window.location.search).out !== 'plain') burst.pay();
  });

  // ----- every tick
  let sim = sheep.sim;
  sheep.beforeStep((dt) => {
    if (sheep.sim !== sim) {
      sim = sheep.sim;
      burst.reset();
      puffs.clear();
      wind.stop();
      air.clear();
    }
    if (moved || roomDue) stations.moved();
    moved = false;
    if (roomDue) {
      roomDue = false;
      makeRoom();
    }
    burst.step(dt);
    const T = times();
    const look = { lean: get('lean'), slide: get('slide'), pop: get('pop'), swell: get('swell'), over: get('over'), tremble: get('tremble'), shorn: get('shorn'), joy: get('joy') };
    for (const [id, b] of burst.sheep) {
      const pose = poseOf(b, burst, T, look);
      const was = stations.poseOf(id);
      const up = air.get(id);
      if (up !== undefined && up > time.now) {
        for (const k of ['x', 'y', 'z', 'size', 'squash', 'tuck', 'sway', 'pitch', 'roll'] as const) delete pose[k];
      } else if (up !== undefined && was) {
        // Down: there it stands.
        air.delete(id);
        b.x = pose.x = was.x;
        b.z = pose.z = was.z;
      }
      stations.pose(id, pose);
      // (it lands from its hops for joy)
      const a = sheep.animOf(id);
      if (a && was && pose.y !== undefined && was.y > 0.05 && pose.y <= 0.02 && burst.phase === 'open') putDown(a, sheep.look, 0.14);
    }
  });
  /** A sheep where it comes up hops out of the way. */
  const makeRoom = (): void => {
    const at = place();
    for (const s of [...sheep.sim.sheep]) {
      const r = get('size') * 1.25 + 0.3;
      if (Math.hypot(s.x - at.x, s.z - at.z) > r || stations.ownerOf(s.id) !== null || !stations.seize(s.id, station)) continue;
      const [dx, dz] = into(at);
      const [x, z] = sheep.sim.landingSpot(at.x + dx * (r + 1.2) + (s.x - at.x) * 0.3, at.z + dz * (r + 1.2) + (s.z - at.z) * 0.3);
      stations.letOut(s.id, { x, z });
    }
  };

  /** The picture jolts as it all goes off: a few px, up first, over in a moment. */
  const jolt = (now: number): void => {
    const t = now - shook;
    const long = get('joltTime');
    if (!(t >= 0 && t < long)) {
      if (jolted) camera.clearViewOffset();
      jolted = false;
      return;
    }
    jolted = true;
    const left = 1 - t / long;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    camera.setViewOffset(w, h, get('jolt') * 0.6 * Math.sin(47 * t + 1) * left * left, get('jolt') * Math.cos(40.8 * t) * left * left, w, h);
  };
  const market = (): void => {
    // (the shop's cards lie over the wool: they are off the picture while there is nothing but wool in it)
    const cards = scene.getObjectByName('market');
    if (cards) cards.visible = !(burst.phase === 'covered' || (burst.phase === 'burst' && burst.t > 0.55 * get('cover')) || (burst.phase === 'open' && burst.t < 0.5 * get('drain')));
  };
  let registered = false;
  let after = 0;
  time.onTick((dt, now) => {
    if (!registered) register();
    const run = burst.phase === 'stop' ? 0 : dt;
    drawCloth(run, burst.phase === 'stop' ? since.fly + flownAt : now);
    if (burst.phase !== 'stop') flownAt = now - since.fly;
    const at = place();
    const blowing = burst.phase === 'wind' || burst.phase === 'stop';
    const hard = blowing ? 1 : burst.phase === 'burst' ? Math.max(0, 1 - burst.t / 0.3) : 0;
    if (blowing || hard > 0) wind.step(run, at, burst.wind - get('windWait') * 0.6, hard, now);
    else if (burst.phase === 'covered') wind.stop();
    const g = burst.phase === 'wind' || burst.phase === 'stop' ? Math.min(1, burst.wind / 0.12) : burst.phase === 'burst' ? 1 + 0.5 * Math.min(1, burst.t / 0.15) : 0;
    const [dx, dz] = into(at);
    puffs.gush(at.x, at.z, g, dx, dz, burst.wind + (burst.phase === 'burst' ? burst.t : 0));
    puffs.stepDust(run);
    wind.draw(run);
    if (burst.phase === 'burst' || burst.phase === 'covered' || burst.phase === 'open') {
      after = burst.phase === 'burst' ? burst.t : after + dt;
      wool.target(goal);
      const done = puffs.step(after, burst.phase === 'open' ? burst.t : -1, goal, (n) => wool.add(n));
      if (done && burst.phase === 'open') burst.drained();
    }
    market();
    jolt(now);
    moments.step(run);
  });
  let flownAt = Infinity;

  function register(): void {
    registered = true;
    const g = window.__game;
    if (!g) return;
    const api: BurstApi = {
      get phase() {
        return burst.phase;
      },
      show: burst.show,
      pay: burst.pay,
      lift: burst.lift,
      cloth: clothAt,
    };
    (g as unknown as { burst: BurstApi }).burst = api;
    g._register({
      state: () => ({
        burst: { phase: burst.phase, t: burst.t, wind: burst.wind, sheep: burst.sheep.size, worth: burst.worth, balls: puffs.count, owed: puffs.owed, covered: burst.phase === 'covered' || burst.phase === 'burst' ? puffs.covered() : 0, held: held !== null, cloth: clothAt() },
      }),
    });
  }
}


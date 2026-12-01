// The little cannery on the meadow, all in the one scene (only with ?dev=can for now; ?dev=factory
// is the same cannery with its own models, coming in stage by stage: ./slice.ts): a machine
// a sheep can be let go into, which pops out cans that hop to a second counter; a pen that keeps
// the sheep inside it in; a feeding rack whose sheep stay put and eat (and grow wool) faster.
//
// window.__game.can (tests and tools):
//   feed(id)          the sheep goes into the machine at once, as if let go over it; false if it cannot
//   rack(id, slot)    the sheep goes straight into that slot of the rack; false if it cannot
//   where()           map spots: the machine's funnel, the pen, the rack's slots
//   screen(x, y, z)   a map point on the screen (client px)
// and __game.state().can: { cans, worth, lying, machine, inPen, rack }.
import type { Ctx } from '../main';
import { parseParams } from '../dev/params';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildGrabFx } from '../sheep/fx';
import { buildMoments } from '../sheep/moments';
import { layersOf } from '../sheep/sim';
import type { SheepObstacle } from '../sheep/sim';
import { withObstacles } from '../sheep/sim';
import { meadowObstacles } from '../props/meadow-things';
import { readTerrain } from '../world/params';
import { buildCanCounter } from '../hud/can-counter';
import type { FlyTarget } from '../wool/sim';
import { Vector3 } from 'three';
import { buildCanMeshes, newCan, readCanParams, stepCan } from './cans';
import type { Can } from './cans';
import { buildMachine } from './machine';
import { buildPen } from './pen';
import { buildRack, SLOT_BACK } from './rack';
import { installSlice } from './slice';
import { cansFor, inPen, withPen } from './rules';
import type { Pen } from './rules';

export interface FactoryApi {
  feed(id: number): boolean;
  rack(id: number, slot: number): boolean;
  where(): { mouth: { x: number; z: number; rim: number }; pen: Pen; slots: [number, number][] };
  screen(x: number, y: number, z: number): [number, number];
}

/** Builds the cannery when the page asks for it (?dev=can); nothing at all otherwise. */
export function installFactory(ctx: Ctx, deps: { sheep: SheepHandle; grab: GrabHandle }): void {
  const dev = parseParams(window.location.search).dev;
  // ?dev=factory: the cannery coming in stage by stage, with its own models (./slice.ts)
  if (dev.has('factory')) {
    installSlice(ctx, deps);
    return;
  }
  if (!dev.has('can')) return;
  const { tune, time, scene, camera, renderer } = ctx;
  const { sheep, grab } = deps;
  const get = tune.get.bind(tune);

  const fx = buildGrabFx(scene, tune);
  const moments = buildMoments(scene, tune);
  const cans: Can[] = [];
  let canId = 0;
  let banked = 0;
  const canMeshes = buildCanMeshes(ctx);

  // ----- the counter: whatever arrives is added here and shown (the counter is started last, below)
  let hitCounter: ((total: number) => void) | null = null;
  const shown = (): number => (get('factory.countWorth') ? banked * get('factory.canWorth') : banked);

  const machine = buildMachine(ctx, {
    sheep,
    moments,
    fx,
    popCan(x, y, z, vx, vy, vz, spin) {
      cans.push(newCan(canId++, x, y, z, vx, vy, vz, spin));
    },
  });
  buildPen(ctx);
  const rack = buildRack(ctx, { sheep, fx, moments });

  // ----- the sheep's map: the machine and the rack stand in the way, the pen's fence is a wall
  const pen = (): Pen => ({ x: get('factory.penX'), z: get('factory.penZ'), r: get('factory.penR'), wall: get('factory.penWall') });
  const things = (): SheepObstacle[] => {
    const out: SheepObstacle[] = [{ x: get('factory.machineX'), z: get('factory.machineZ'), r: 0.5 * Math.hypot(get('factory.bodyW'), get('factory.bodyD')) + 0.15 }];
    const n = Math.max(1, Math.round(get('factory.slots')));
    const long = n * get('factory.slotGap');
    for (let i = 0; i <= n * 2; i++) out.push({ x: get('factory.rackX') - long / 2 + (i / (n * 2)) * long, z: get('factory.rackZ'), r: 0.38 });
    return out;
  };
  let mapSim: unknown = null;
  let mapDirty = true;
  const applyMap = (): void => {
    const base = withObstacles(withObstacles(readTerrain(tune), meadowObstacles(tune)), things());
    sheep.sim.setTerrain(withPen(base, pen()));
    mapSim = sheep.sim;
    mapDirty = false;
  };
  tune.onChange((path) => {
    if (path.startsWith('factory.') || path.startsWith('world.') || path.startsWith('rocks.')) mapDirty = true;
  });

  // Sheep in the pen at the start.
  let started = false;
  const start = (): void => {
    started = true;
    const p = pen();
    const want = Math.round(get('factory.penStart'));
    const flock = sheep.sim.sheep.filter((s) => !s.held);
    for (let i = 0; i < want && i < flock.length; i++) {
      const s = flock[flock.length - 1 - i];
      const a = (i / Math.max(1, want)) * Math.PI * 2 + 0.6;
      const r = p.r * 0.45;
      sheep.sim.hold(s.id);
      sheep.sim.release(s.id, p.x + Math.sin(a) * r, p.z + Math.cos(a) * r);
    }
  };

  // ----- the hand: let go over the machine, or over a free slot of the rack
  grab.addSink({
    over: (_id, x, z, seeX, seeZ) => machine.over(x, z, seeX, seeZ),
    top: () => machine.mouth().rim + get('factory.hangOver'),
    cue: (id) => machine.hover(id),
    take(id, x, z, lift) {
      const s = sheep.sim.get(id);
      machine.swallow(id, x, z, lift, s ? cansFor(s.mass, layersOf(s), get('factory.canPerMass'), get('factory.canPerLayer')) : 1);
    },
    has: (id) => machine.has(id),
  });
  let rackHover: { id: number | null; x: number; z: number } = { id: null, x: 0, z: 0 };
  grab.addSink({
    over(id, x, z, seeX, seeZ) {
      const d = rack.over(x, z, seeX, seeZ);
      if (d !== null) rackHover = { id, x, z };
      return d;
    },
    cue(id) {
      rack.hover(id, rackHover.x, rackHover.z);
    },
    take: (id, x, z, lift) => rack.take(id, rackHover.id === id ? rackHover.x : x, rackHover.id === id ? rackHover.z : z, lift),
    has: (id) => rack.has(id),
  });

  // ----- collecting cans that wait (tune factory.collect click / hover)
  const project = new Vector3();
  const screen = (x: number, y: number, z: number): [number, number] => {
    camera.updateMatrixWorld();
    project.set(x, y, z).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return [r.left + ((project.x + 1) / 2) * r.width, r.top + ((1 - project.y) / 2) * r.height];
  };
  /** The waiting can nearest the pointer within factory.canPick px, or null. */
  const canAt = (px: number, py: number): Can | null => {
    let best: Can | null = null;
    let bestD = get('factory.canPick');
    for (const c of cans) {
      if (c.phase !== 'rest' || c.picked) continue;
      const [sx, sy] = screen(c.x, c.y, c.z);
      const d = Math.hypot(sx - px, sy - py);
      if (d <= bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };
  ctx.press.register({
    priority: 20,
    claim(e) {
      if (get('factory.collect') !== 'click') return null;
      const c = canAt(e.clientX, e.clientY);
      if (!c) return null;
      c.picked = true;
      return { move() {}, up() {}, cancel() {} };
    },
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (get('factory.collect') !== 'hover') return;
    const c = canAt(e.clientX, e.clientY);
    if (c) c.picked = true;
  });

  // ----- every tick
  sheep.beforeStep((dt) => {
    if (!started) start();
    if (mapDirty || mapSim !== sheep.sim) applyMap();
    machine.beforeStep(dt);
    rack.beforeStep(dt);
  });
  const target: FlyTarget = { x: 0, y: 0, z: 0, upX: 0, upY: 1, upZ: 0, size: 1 };
  let registered = false;
  time.onTick((dt, now) => {
    if (!registered) {
      registered = true;
      register();
    }
    machine.step(dt, now);
    rack.step(dt, now);
    fx.step(dt);
    moments.step(dt);
    const params = readCanParams(tune);
    counter.target(target);
    for (let i = cans.length - 1; i >= 0; i--) {
      const c = cans[i];
      if (stepCan(c, dt, params, target)) {
        banked++;
        hitCounter?.(shown());
      }
      if (c.phase === 'done') cans.splice(i, 1);
    }
    canMeshes.draw(cans);
  });
  tune.onChange((path) => {
    if (path.startsWith('factory.tin') || path.startsWith('factory.label')) canMeshes.applyLook();
  });
  // Last, so the number changes in the very frame a can lands.
  const counter = buildCanCounter(ctx, (hit) => {
    hitCounter = hit;
  });

  // ----- window.__game
  const api: FactoryApi = {
    feed(id) {
      const s = sheep.sim.get(id);
      if (!s || s.held || grab.busy(id)) return false;
      const n = cansFor(s.mass, layersOf(s), get('factory.canPerMass'), get('factory.canPerLayer'));
      sheep.sim.hold(id);
      const m = machine.mouth();
      machine.swallow(id, s.x, s.z, m.rim + get('factory.hangOver'), n);
      return true;
    },
    rack(id, slot) {
      const s = sheep.sim.get(id);
      if (!s || s.held || grab.busy(id)) return false;
      return rack.put(id, slot);
    },
    where: () => ({ mouth: machine.mouth(), pen: pen(), slots: rack.spots() }),
    screen,
  };
  function register(): void {
    const g = window.__game;
    if (!g) return;
    (g as unknown as { can: FactoryApi }).can = api;
    g._register({
      state: () => {
        const p = pen();
        return {
          can: {
            cans: banked,
            worth: banked * get('factory.canWorth'),
            shown: shown(),
            lying: cans.filter((c) => c.phase !== 'fly').length,
            flying: cans.filter((c) => c.phase === 'fly').length,
            phases: cans.map((c) => c.phase),
            machine: machine.state,
            inPen: sheep.sim.sheep.filter((s) => !s.held && inPen(p, s.x, s.z)).map((s) => s.id),
            rack: rack.sheepIn.slice(),
            slotBack: SLOT_BACK,
          },
        };
      },
    });
  }
}

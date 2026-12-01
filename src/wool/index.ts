// Wool on the page: when a sheep is shorn (`sheep:shear`), puffs pop out where it happened,
// drop onto the grass and go to the counter one after another; each one that gets there is
// added to the wool total (`wool:bank`, once per lump: a merged sheep's big lump adds its worth at once). This file wires the sim (sim.ts), the meshes (puffs.ts)
// and the total (bank.ts) together and follows tune.
import type { Ctx } from '../main';
import { createWoolBank } from './bank';
import type { WoolBank } from './bank';
import { installWoolDev } from './dev';
import { PUFF_SHAPE_KEYS, readWoolParams } from './params';
import { buildPuffMeshes } from './puffs';
import { createWoolSim } from './sim';
import type { FlyTarget, Puff } from './sim';

/** Whoever shows the wool total says where the puffs should go. */
export interface WoolGoal {
  target(out: FlyTarget): FlyTarget;
}

export function buildWool(ctx: Ctx, goal: WoolGoal): WoolBank {
  const { scene, tune, time, bus } = ctx;
  const bank = createWoolBank(bus);
  const sim = createWoolSim(tune.get('world.seed') + 77);
  const meshes = buildPuffMeshes(scene, tune);
  let params = readWoolParams(tune);

  const dirty = { params: false, look: false, shape: false };
  tune.onChange((path) => {
    if (path.startsWith('wool.') || path === 'fleece.lumpSize' || path === 'fleece.lumpArrive') dirty.params = true;
    if (path.startsWith('sheepLook.') || path === 'wool.crease' || path === 'wool.light' || path === 'wool.arriveColor' || path === 'wool.arriveShade') dirty.look = true;
    if (PUFF_SHAPE_KEYS.has(path)) dirty.shape = true;
  });

  bus.on('sheep:shear', ({ x, y, z, puffs, each, vx, vz, reach, land }) => {
    // One lump per `each` puffs (a merged sheep: one big lump a shake). Puffs there is no room to
    // draw are counted straight away, so the total never falls short. Shaken off in the hand
    // (vx, vz): thrown the way the body swung.
    const fling = vx !== undefined && vz !== undefined ? { vx, vz, reach: reach ?? 0, land } : undefined;
    bank.add(sim.shed(x, y, z, puffs, params, each, fling));
  });

  bus.on('wool:launch', ({ x, y, z, worth, size }) => sim.launch(x, y, z, size, worth, params));

  const target: FlyTarget = { x: 0, y: 0, z: 0, upX: 0, upY: 1, upZ: 0, size: 1 };
  /** For the test hooks: when each of the last puffs reached the counter (id, game seconds). */
  const arrived: [number, number][] = [];
  const arrive = (puff: Puff): void => {
    bank.add(puff.worth);
    arrived.push([puff.id, sim.time]);
    if (arrived.length > 64) arrived.shift();
  };

  let registered = false;
  time.onTick((dt) => {
    if (!registered) {
      registered = true;
      window.__game?._register({
        state: () => ({
          wool: bank.total,
          puffs: sim.puffs.length,
          // id, phase, age (s), height (m), thrown: every puff out; and the last arrivals
          woolPuffs: sim.puffs.map((p) => [p.id, p.phase, Math.round(p.age * 1000) / 1000, Math.round(p.y * 100) / 100, p.thrown]),
          woolArrived: arrived.slice(),
          woolTime: sim.time,
        }),
      });
      installWoolDev(ctx);
    }
    if (dirty.params) params = readWoolParams(tune);
    if (dirty.shape) meshes.rebuild();
    if (dirty.look) meshes.applyLook();
    dirty.params = dirty.look = dirty.shape = false;

    sim.step(dt, params, goal.target(target), arrive);
    meshes.draw(sim.puffs);
  });  return bank;
}

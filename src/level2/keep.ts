// The second level in the saved game (src/game/saving.ts). Its shop (what is bought, the wool) is
// kept by ./shop.ts; here: its sheep, how many and how grown each is. Put back, the flock is made up
// to as many in the field (or cut down to as many) and each is set to its stage.
import { keepLevel } from '../game/saving';
import { STAGES } from '../level1/api';
import type { SheepHandle } from '../sheep/index';
import type { Lambs } from './lambs';

export interface Level2Keep {
  sheep: SheepHandle;
  lambs: Lambs;
  /** Where the i-th sheep would stand in the field. */
  spot(i: number): { x: number; z: number };
  most(): number;
}

export function keepLevel2Sheep({ sheep, lambs, spot, most }: Level2Keep): void {
  keepLevel({
    read: () => ({ sheep: sheep.sim.sheep.map((s) => STAGES.indexOf(lambs.stageOf(s.id)) + 1), fleece: sheep.sim.sheep.map((s) => s.fleece) }),
    apply(saved) {
      if (saved.sheep.length === 0) return;
      const sim = sheep.sim;
      const want = Math.min(saved.sheep.length, most());
      while (sim.sheep.length < want) {
        const at = spot(sim.sheep.length);
        const [x, z] = sim.landingSpot(at.x, at.z);
        const s = sim.birth(x, z);
        sim.release(s.id, x, z);
      }
      // (and no more than were kept: a flock brought from the first level may be smaller than the one this level starts with)
      while (sim.sheep.length > want) sim.remove(sim.sheep[sim.sheep.length - 1].id);
      sim.sheep.forEach((s, i) => {
        const stage = STAGES[Math.round(saved.sheep[i] ?? 3) - 1] ?? 'adult';
        if (stage !== lambs.stageOf(s.id)) lambs.setStage(s.id, stage);
        // (the wool it had: a sheep the carts or the hand have shorn is not in full wool again)
        const wool = saved.fleece?.[i];
        if (wool !== undefined) sim.setFleece(s.id, wool);
      });
    },
  });
}

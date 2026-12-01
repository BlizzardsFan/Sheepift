// The first level in the saved game (src/game/saving.ts): its sheep, how many and how grown each
// is. Put back, the flock is made up to as many (the new ones set down among the others) and each
// is set to its stage, as the level does it for a sheep it starts with.
import { keepLevel } from '../game/saving';
import type { SheepHandle } from '../sheep/index';
import { STAGES } from './api';
import type { LifeHost } from './life';

export function keepLevel1Sheep(sheep: SheepHandle, life: LifeHost, most: () => number): void {
  keepLevel({
    read: () => ({ sheep: sheep.sim.sheep.map((s) => STAGES.indexOf(life.stageOf(s.id)) + 1), fleece: sheep.sim.sheep.map((s) => s.fleece) }),
    apply(saved) {
      if (saved.sheep.length === 0) return;
      const sim = sheep.sim;
      const want = Math.min(saved.sheep.length, most());
      // (set down next to one of the sheep there, in turn, on the nearest free spot)
      for (let i = 0; sim.sheep.length < want; i++) {
        const near = sim.sheep[i % sim.sheep.length];
        const turn = i * 2.4;
        const [x, z] = sim.landingSpot(near.x + Math.cos(turn) * 2.5, near.z + Math.sin(turn) * 2.5);
        const s = sim.birth(x, z);
        sim.release(s.id, x, z);
      }
      sim.sheep.forEach((s, i) => {
        const stage = STAGES[Math.round(saved.sheep[i] ?? 3) - 1] ?? 'adult';
        life.setStage(s.id, stage);
        if (stage === 'lamb') sim.setFleece(s.id, 0);
        // (the wool it had: a sheep shorn before the save is not in full wool again)
        const wool = saved.fleece?.[i];
        if (wool !== undefined) sim.setFleece(s.id, wool);
      });
    },
  });
}

// The third level in the saved game (src/game/saving.ts): each upgrade's level, what the player has
// (blocks of wool and cans: there is no money on this level), and what is in the wool and can stores. Its sheep are the line's own (made by the cloning machine), not
// kept; nor are the trucks or what is on the belts.
import { keepLevel } from '../game/saving';
import { UPGRADES } from './api';
import type { Level3State } from './api';

export interface Level3Keep {
  state(): Level3State;
  set(name: (typeof UPGRADES)[number], level: number): void;
  setBank(wool: number, cans: number): void;
  fill(kind: 'wool' | 'cans', n: number): void;
}

export function keepLevel3(line: Level3Keep): void {
  keepLevel({
    read() {
      const s = line.state();
      const ups: Record<string, number> = {};
      for (const name of UPGRADES) ups[name] = s.upgrades[name].level;
      // (what the level says the player has, under its own names, and the stores)
      const held: Record<string, number> = { woolStore: s.stores.wool.count, canStore: s.stores.cans.count };
      for (const [k, n] of Object.entries(s.bank)) if (typeof n === 'number') held[`bank.${k}`] = n;
      return { ups, held };
    },
    apply(saved) {
      for (const name of UPGRADES) {
        const n = saved.ups[name];
        if (n !== undefined) line.set(name, n);
      }
      const h = saved.held;
      if (h['bank.wool'] !== undefined || h['bank.cans'] !== undefined) line.setBank(h['bank.wool'] ?? 0, h['bank.cans'] ?? 0);
      if (h.woolStore !== undefined) line.fill('wool', h.woolStore);
      if (h.canStore !== undefined) line.fill('cans', h.canStore);
    },
  });
}

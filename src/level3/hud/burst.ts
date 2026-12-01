// The moment something is bought, on the floor where it shows: the first level's "something new"
// (src/sheep/moments.ts: a lilac ring opening out, a cream star with a lilac edge, bits of wool
// thrown off, a puff of cloud) at each place the upgrade changes. One upgrade can show in several
// places at once (a machine's own upgrade: that machine on every line; the line's speed: the plate at
// every line's start; the trucks: each gate they come in by). A level going up for any reason
// (bought, or set by a test) shows it.
import type { Ctx } from '../../main';
import { buildMoments } from '../../sheep/moments';
import type { Level3State, UpgradeName } from '../api';
import { UPGRADES } from '../api';
import { machineAt, routeAt } from '../layout';
import type { Level3Layout } from '../layout';
import { CLONE_VATS, cloneVatSpots } from '../scene/yard';
import { gateAlong } from './full';
import { sceneSound } from '../../audio/ui';

/** A place for the burst: its middle (metres) and how big it is (about the thing's width, metres). */
export interface BurstSpot {
  x: number;
  y: number;
  z: number;
  size: number;
}

export interface BurstSizes {
  cloneWide: number;
  cloneDeep: number;
  cloneHigh: number;
  vatWide: number;
  vatBack: number;
  /** The wall round the middle, half size (where the trucks' gates are). */
  wallX: number;
  wallZ: number;
  /** How far past a line's first tray its speed plate is (metres), and in front of its middle. */
  plateOn: number;
  plateAhead: number;
}

/**
 * Where an upgrade that just went up to `level` shows (in `state`, after it went up): a machine's
 * own on every bought line, the speed at every bought line's plate, a new line along its belt, the
 * cloning machine at its new vat, a store over it, the trucks at the gates they come in by.
 * `before`: how many lines were built before (the lines' own: only the new ones show).
 */
export function burstSpots(name: UpgradeName, level: number, state: Pick<Level3State, 'lines'>, layout: Level3Layout, s: BurstSizes, before = 0): BurstSpot[] {
  const built = layout.lines.filter((_, i) => state.lines[i]?.built);
  const machine = { needleDose: 'needle', sprayThick: 'spray', rollersDense: 'rollers', cannerCans: 'canner' } as const;
  switch (name) {
    case 'needleDose':
    case 'sprayThick':
    case 'rollersDense':
    case 'cannerCans':
      return built.map((line) => {
        const p = machineAt(line, machine[name]);
        return { x: p.x, y: 2.2, z: p.z - 1, size: 2.6 };
      });
    case 'speed':
      return built.map((line) => ({ x: line.belt[0].x + s.plateOn, y: 0.6, z: line.belt[0].z + s.plateAhead, size: 1.8 }));
    case 'lines': {
      // (the lines new at this level: built now, and past the `before` there were)
      const out: BurstSpot[] = [];
      layout.lines.forEach((line, i) => {
        if (!state.lines[i]?.built || i < before) return;
        const a = line.belt[0];
        const b = line.belt[line.belt.length - 1];
        for (const u of [0.15, 0.5, 0.85]) out.push({ x: a.x + (b.x - a.x) * u, y: 1, z: a.z + (b.z - a.z) * u, size: 3.2 });
      });
      return out;
    }
    case 'clone': {
      const front = layout.clone.z + s.cloneDeep / 2;
      const spots = cloneVatSpots(layout.clone.x, s.cloneWide, front, s.vatBack, CLONE_VATS, s.vatWide);
      const [x, z] = spots[Math.max(0, Math.min(spots.length - 1, level - 1))];
      return [{ x, y: s.cloneHigh + 1.4, z, size: 2 }];
    }
    case 'woolStore':
    case 'canStore': {
      const st = name === 'woolStore' ? layout.woolStore : layout.canStore;
      return [{ x: st.x, y: 2.6, z: st.z, size: Math.max(st.w, st.d) * 0.55 }];
    }
    case 'truckEvery':
    case 'truckSize':
      return (['wool', 'cans'] as const).map((kind) => {
        const route = layout.routes[kind];
        const p = routeAt(route, gateAlong(route, s.wallX, s.wallZ));
        return { x: p.x, y: 1.4, z: p.z, size: 2.6 };
      });
  }
}

export function buildBursts(ctx: Ctx, state: () => Level3State, layout: Level3Layout): { readonly fired: number } {
  const { scene, tune, time } = ctx;
  const moments = buildMoments(scene, tune);
  const had = new Map<UpgradeName, number>();
  let builtWas = -1;
  let seed = 7;
  let fired = 0;
  const sizes = (): BurstSizes => ({
    cloneWide: tune.get('level3scene.cloneWide'),
    cloneDeep: tune.get('level3scene.cloneDeep'),
    cloneHigh: tune.get('level3scene.cloneHigh'),
    vatWide: tune.get('level3feel.vatWide'),
    vatBack: tune.get('level3feel.vatBack'),
    wallX: tune.get('world.width') / 2 - tune.get('level3scene.wallInset'),
    wallZ: tune.get('world.depth') / 2 - tune.get('level3scene.wallInset'),
    // (as ../scene/lines.ts puts it)
    plateOn: 1.4,
    plateAhead: tune.get('level3scene.beltWide') / 2 + 1.05,
  });
  time.onTick((dt) => {
    const s = state();
    const built = s.lines.filter((l) => l.built).length;
    const before = builtWas < 0 ? built : builtWas;
    builtWas = built;
    for (const name of UPGRADES) {
      const level = s.upgrades[name].level;
      const was = had.get(name);
      had.set(name, level);
      if (was === undefined || level <= was) continue;
      const k = tune.get('level3feel.burst');
      for (const p of burstSpots(name, level, s, layout, sizes(), before)) {
        moments.grow(p.x, p.y, p.z, p.size * k, seed++, { x: p.x, y: p.y + p.size * 0.5, z: p.z });
        moments.cloud(p.x, p.y, p.z, p.size * k * 0.8, seed++);
        sceneSound('l3-burst');
        fired++;
      }
    }
    moments.step(dt);
  });
  return {
    get fired() {
      return fired;
    },
  };
}

// A look at the sizes (tune level3scene.sizes, off in the game): one of the first level's own
// sheep on every tray, as big as they are there, each looking as the machines would have made it
// by where it is: a lamb, a grown sheep after the needle, in full wool after the spray, bare
// after the rollers, gone at the canning machine. They ride the belts with the trays. Only
// to look at: the line's own sheep (../rules.ts) know nothing of them.
import type { Tune } from '../../config/tune';
import { sizeOf, traitsOf } from '../../level1/stages';
import { stageStyles } from '../sheep/styles';
import type { SheepHandle } from '../../sheep/index';
import { fleeceCapOf } from '../../sheep/sim';
import type { Sheep } from '../../sheep/sim';
import { linesBought, sheepOnTray, trayX, troughSpan } from './floor';
import type { FloorPlan } from './floor';
import type { FloorNow } from './lines';

/** A lamb is this big against a grown sheep (the first level's level1.lambSize). */
const LAMB = 0.56;

export interface Riders {
  step(view: FloorNow): void;
  /** Those on a tray now: what they look like, where they are (their feet `lift` over the floor) and how big, metres. */
  rows(): { id: number; kind: string; x: number; z: number; lift: number; length: number; width: number; height: number }[];
}

export function buildRiders(tune: Tune, sheep: SheepHandle, plan: FloorPlan): Riders {
  // (a round of the belt: the trays on top and one more, under the end)
  const places = plan.trays + 1;
  const round = places * plan.pitch;
  let ids: number[] = [];
  let keys: string[] = [];
  let names: (string | null)[] = [];
  let of: unknown = null;
  const top = (): number => tune.get('level3scene.beltTop') + tune.get('level3scene.trayThick');
  const dress = (id: number, grown: number, wool: number): void => {
    const sim = sheep.sim;
    const s = sim.get(id);
    if (!s) return;
    const stage = grown < 0.34 ? 'lamb' : grown < 0.67 ? 'teen' : 'adult';
    // (it stands and looks about: it does not graze the tray or walk off it)
    sim.setTraits(id, { ...traitsOf(tune, stage), idles: 1, grazes: 0, walks: 0, hungry: false });
    sim.setSize(id, sizeOf(tune, 'adult', s.bodySeed) * (LAMB + (1 - LAMB) * grown));
    sheep.setStyle(id, stageStyles(tune).of(stage));
    sim.setFleece(id, 0);
    sim.setFleece(id, wool * fleeceCapOf(sheep.params, sim.get(id) as Sheep));
  };
  const clear = (): void => {
    for (const id of ids) sheep.sim.remove(id);
    ids = [];
  };
  return {
    rows() {
      return ids.flatMap((id, n) => {
        const s = sheep.sim.get(id);
        const size = sheep.sizeOf(id);
        const kind = names[n];
        return s && size && kind ? [{ id, kind, x: s.x, z: s.z, lift: top(), ...size }] : [];
      });
    },
    step(view) {
      if (!tune.get('level3scene.sizes')) {
        if (ids.length > 0 && of === sheep.sim) clear();
        ids = [];
        return;
      }
      const sim = sheep.sim;
      const bought = linesBought(plan, view.lines);
      if (of !== sim || ids.length === 0) {
        of = sim;
        ids = [];
        keys = [];
        names = [];
        for (let n = 0; n < plan.lines.length * places; n++) {
          const s = sim.birth(plan.trough, 0);
          sim.release(s.id, plan.trough, 0);
          ids.push(s.id);
          keys.push('');
          names.push(null);
        }
      }
      const t = troughSpan(plan, bought, tune.get('level3scene.troughPast') - 0.8);
      const last = (plan.trays - 1) * plan.pitch;
      ids.forEach((id, n) => {
        const line = Math.floor(n / places);
        const s = ((((n % places) * plan.pitch + (view.shift[line] ?? 0)) % round) + round) % round;
        // (the tray it is on, counted from the first: until it has got to the next it is as the one before made it)
        const look = bought.includes(line) && s <= last + 1e-6 ? sheepOnTray(plan, Math.floor(s / plan.pitch + 1e-6)) : null;
        const key = look ? `${look.grown.toFixed(3)} ${look.wool.toFixed(3)}` : 'none';
        if (key !== keys[n]) {
          keys[n] = key;
          names[n] = look ? (look.grown < 1 ? (look.grown === 0 ? 'lamb' : 'growing') : look.wool > 0.95 ? 'fluffy' : look.wool < 0.05 ? 'bare' : 'big') : null;
          dress(id, look?.grown ?? 0, look?.wool ?? 1);
        }
        const one = sim.get(id) as Sheep | null;
        const a = sheep.animOf(id);
        if (!one) return;
        // (the sim has no way to carry a standing sheep along: its own record is written, for this look only)
        if (look) {
          one.x = plan.first + s;
          one.z = plan.lines[line];
          one.heading = Math.PI / 2;
          if (a) a.lift = top();
        } else {
          // no tray for it now: in the lambs' trough, spread along it
          const u = ((n * 0.618034) % 1 + 1) % 1;
          one.x = plan.trough + 0.5 * (((n * 7) % 3) - 1);
          one.z = t.from + (t.to - t.from) * u;
          one.heading = n * 2.4;
          if (a) a.lift = 0.3;
        }
      });
    },
  };
}

/** Where the n-th look-at sheep rides on a line with nothing bought changed: the x of its tray. */
export function riderX(plan: FloorPlan, tray: number): number {
  return trayX(plan, tray);
}

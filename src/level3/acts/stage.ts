// The line's state as the moves page shows it (./page.ts): the rules' own, with the sheep taken
// away but for one, on the line looked at, at `u` of the move being looked at: a lamb on the claw (or just set
// down in the first tray), or a sheep in front of the machine, in the form that machine takes it
// in. The belts stand (their trays where they stop), so every part of the page that draws from
// the state draws that one move. Plain numbers.
import type { Level3Sheep, Level3State, SheepForm } from '../api';
import type { BeltMachine } from '../layout';
import type { Level3Layout } from '../layout';
import type { ActName } from './timeline';

/** The sheep on the page: an id the rules never get to. */
export const STAGE_SHEEP = 9_000_001;

const MACHINE_OF: Readonly<Record<Exclude<ActName, 'claw'>, BeltMachine>> = { needle: 'needle', spray: 'spray', roller: 'rollers', canner: 'canner' };
const TAKES: Readonly<Record<BeltMachine, { form: SheepForm; size: number; layers: number }>> = {
  needle: { form: 'lamb', size: 0, layers: 0 },
  spray: { form: 'big', size: 1, layers: 0 },
  rollers: { form: 'fluffy', size: 1, layers: 1 },
  canner: { form: 'bare', size: 1, layers: 1 },
};

/** The machine of a move (null: the claw's). */
export function machineOfAct(act: ActName): BeltMachine | null {
  return act === 'claw' ? null : MACHINE_OF[act];
}

/**
 * The state with move `act` at `u` (0 .. 1) on line 0; `put`: where in the claw's round the lamb
 * is in the tray (./claw-path.ts clawPut); `go`: how many times the move has gone round; `on`: the line
 * (0 unless asked).
 */
export function stagedState(real: Level3State, layout: Level3Layout, act: ActName, u: number, put: number, go = 0, on = 0): Level3State {
  // (a new lamb each go of the claw: the last one has gone on down the belt)
  const id = STAGE_SHEEP + (act === 'claw' ? go : 0);
  const pitch = real.pitch > 0 ? real.pitch : 4.2;
  const lines = real.lines.map((l) => ({ ...l, claw: { ...l.claw } }));
  const sheep: Level3Sheep[] = [];
  const machine = machineOfAct(act);
  const line = layout.lines[on];
  if (machine) {
    const takes = TAKES[machine];
    const s = line.machines[machine];
    sheep.push({ id: STAGE_SHEEP, line: on, form: takes.form, on: 'belt', s, slot: Math.round(s / pitch), in: machine, done: Math.min(u, 0.999), size: takes.size, layers: takes.layers, scraps: false });
    if (lines[on]) lines[on].claw = { holding: null, done: 0, waiting: true };
  } else if (lines[on]) {
    const held = u < put;
    lines[on].claw = { holding: held ? id : null, done: held ? u / Math.max(1e-6, put) : 0, waiting: !held };
    sheep.push({ id, line: on, form: 'lamb', on: held ? 'claw' : 'belt', s: 0, slot: held ? -1 : 0, in: null, done: 0, size: 0, layers: 0, scraps: false });
  }
  // (the other lines' claws hold nothing either: nothing else moves on the page)
  for (let i = 0; i < lines.length; i++) if (i !== on) lines[i].claw = { holding: null, done: 0, waiting: true };
  return {
    ...real,
    lines,
    sheep,
    // (a heap in the trough for the claw to take from)
    stores: act === 'claw' ? { ...real.stores, pile: { ...real.stores.pile, count: Math.max(real.stores.pile.count, Math.min(8, real.stores.pile.cap)) } } : real.stores,
    // (the lamb the claw takes waits in the trough at its line's pick until the fingers shut on it)
    trough: act === 'claw' && u < put && real.trough ? { ...real.trough, lambs: [...real.trough.lambs.filter((l) => l.line !== on), { id, s: real.trough.picks[on] ?? 0, line: on, waiting: true, taken: true, held: true }] } : real.trough,
    beat: { ...real.beat, phase: 'work', move: 0 },
    // (the trays where they stop)
    beltShift: Math.round(real.beltShift / pitch) * pitch,
  };
}

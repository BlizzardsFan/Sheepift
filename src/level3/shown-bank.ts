// What the wool and can tags show (and what the shop goes by): what the player has, as the rules
// have it (Level3State.bank), but a truck's load only once the truck is SEEN to drive out through
// the gate. The rules count it in as their truck gets there; the truck drawn on the map may still
// be at its bay then, waiting for the last of its load to come up the loading belt
// (./scene/trucks.ts), and catch up after. So the picture of the trucks notes each one that drives
// off the map (noteTruckOut), and this holds back each load counted in (`level3:bank`) till its
// truck is noted out, or `most` seconds have gone by, whichever is first. Then it sends
// `level3:bankShown` (where the truck went out), the moment the tags go up.
//
// No three.js, no DOM (tests/level3-shown-bank.test.ts).
import type { Bus } from '../game/bus';

interface Out {
  id: number;
  x: number;
  z: number;
}

/** Trucks the picture has seen drive off the map, not yet taken by the tags. */
const outs: Out[] = [];

/** The truck with this id is drawn driving off the map, at (x, z) (./scene/trucks.ts). */
export function noteTruckOut(id: number, x: number, z: number): void {
  outs.push({ id, x, z });
  if (outs.length > 256) outs.shift();
}

/** Take the trucks noted out since the last call. */
export function takeTruckOuts(): Out[] {
  return outs.splice(0, outs.length);
}

/** The one the page's tags follow (the last made), for whatever else shows a price (the tag on the next line's plot). */
let current: ShownBank | null = null;

/** What the tags show now, or null when there are none (then go by the rules' own bank). */
export function shownBankNow(): { wool: number; cans: number } | null {
  return current ? { wool: current.wool, cans: current.cans } : null;
}

export interface ShownBank {
  /** What the tags show now. */
  readonly wool: number;
  readonly cans: number;
  /** Move on to `now` (rules seconds): take the trucks noted out, let go of loads held too long. */
  step(now: number, bank: { wool: number; cans: number }): void;
}

interface Held {
  id: number;
  truck: 'wool' | 'cans';
  wool: number;
  cans: number;
  since: number;
  out: { x: number; z: number };
}

/**
 * Follow the bus's `level3:bank` (what the rules count in, with the truck's id) and the trucks
 * noted out; `most`: the longest a load is held back (seconds). `take` is where the noted outs come
 * from (takeTruckOuts; tests give their own).
 */
export function createShownBank(bus: Bus, most: () => number, take: () => Out[] = takeTruckOuts): ShownBank {
  const held = new Map<number, Held>();
  /** Trucks seen out before the rules counted them in (the picture ahead of the rules: rare). */
  const early = new Map<number, Out>();
  let now = 0;
  const shown = { wool: 0, cans: 0 };
  const show = (h: Held, at: { x: number; z: number }, seen: boolean): void => {
    held.delete(h.id);
    bus.emit('level3:bankShown', { id: h.id, truck: h.truck, wool: h.wool, cans: h.cans, at: { x: at.x, z: at.z }, seen });
  };
  bus.on('level3:bank', (e) => {
    const h: Held = { id: e.id, truck: e.truck, wool: e.wool, cans: e.cans, since: now, out: e.out };
    held.set(e.id, h);
    const o = early.get(e.id);
    if (o) {
      early.delete(e.id);
      show(h, o, true);
    }
  });
  const sumHeld = (bank: { wool: number; cans: number }): void => {
    let w = 0;
    let c = 0;
    for (const h of held.values()) {
      w += h.wool;
      c += h.cans;
    }
    shown.wool = Math.max(0, bank.wool - w);
    shown.cans = Math.max(0, bank.cans - c);
  };
  const made: ShownBank = {
    get wool() {
      return shown.wool;
    },
    get cans() {
      return shown.cans;
    },
    step(t, bank) {
      // (the rules started again: nothing is held)
      if (t < now - 1e-9) held.clear();
      now = t;
      for (const o of take()) {
        const h = held.get(o.id);
        if (h) show(h, o, true);
        else {
          early.set(o.id, o);
          if (early.size > 64) early.delete(early.keys().next().value as number);
        }
      }
      for (const h of [...held.values()]) if (now - h.since >= most() - 1e-9) show(h, h.out, false);
      sumHeld(bank);
    },
  };
  current = made;
  return made;
}

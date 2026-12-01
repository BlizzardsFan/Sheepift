// The third level's sounds: from what its lines say on the bus (`level3:*`) and from how their
// state changed since the frame before (the belts going on and standing, the line held up and
// going again, the trucks, a card that can be paid now). Plain data, no Web Audio
// (tests/audio-level3.test.ts). The keys are those of src/audio/catalog.ts.
import type { Level3State, TruckPhase } from '../level3/api';
import type { Cue } from './cues';

export interface Level3Numbers {
  /** Each step of the line's speed puts its machines' sounds this share higher. */
  speedPitch: number;
  /** A big block of wool or a big can sounds this many semitones lower. */
  bigLower: number;
}

export const LEVEL3_DEFAULTS: Level3Numbers = { speedPitch: 0.04, bigLower: 3 };

/** The machines whose sounds go up with the line's speed. */
const MACHINE = new Set(['l3-belt-go', 'l3-belt-stop', 'l3-claw-grab', 'l3-claw-put', 'l3-needle', 'l3-spray', 'l3-canner', 'l3-can-pop', 'l3-clone']);
/** By truck size 1, 2, 3: a pickup higher, a lorry lower. */
const TRUCK_PITCH = [1.15, 1, 0.85] as const;

const semitones = (n: number): number => 2 ** (n / 12);

export interface Level3Sounds {
  /** One of its events. */
  for(type: string, e: unknown, state: Level3State | null, p: Level3Numbers): Cue[];
  /** Once a frame, from how the state changed (nothing for how it is when first seen). */
  frame(state: Level3State, p: Level3Numbers): Cue[];
}

/**
 * ?variant=trucksfx=on: the trucks are heard coming in and driving off again. Off by default (the
 * two sounds were not liked); the sink as a truck goes stays either way.
 */
export function truckSfx(search: string): boolean {
  let on = false;
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (k === 'trucksfx' && (v === 'on' || v === 'off')) on = v === 'on';
    }
  }
  return on;
}

export function createLevel3Sounds(options: { trucks?: boolean } = {}): Level3Sounds {
  const trucksHeard = options.trucks ?? false;
  let was: { phase: 'work' | 'move'; stopped: boolean; trucks: Map<number, TruckPhase>; ready: Set<string>; top: Set<string>; allTop: boolean } | null = null;

  const truckPitch = (size: number | undefined): number => TRUCK_PITCH[Math.min(3, Math.max(1, Math.round(size ?? 2))) - 1];
  const machine = (c: Cue, state: Level3State | null, p: Level3Numbers): Cue => (MACHINE.has(c.id) && state ? { ...c, pitch: (c.pitch ?? 1) * (1 + p.speedPitch * Math.max(0, state.speed.level - 1)) } : c);

  /** What can be paid for now (open, not at its top, and there is enough of both). */
  const readyOf = (state: Level3State): Set<string> => {
    const out = new Set<string>();
    for (const u of Object.values(state.upgrades)) {
      if (!u.open || !u.price) continue;
      if (state.bank.wool >= u.price.wool && state.bank.cans >= u.price.cans) out.add(u.name);
    }
    return out;
  };

  const heard = (type: string, e: Record<string, unknown>, state: Level3State | null, p: Level3Numbers): Cue[] => {
    switch (type) {
      case 'level3:made':
        return [{ id: 'l3-clone' }];
      // (the claws, the needle, the spray and the canning machine are heard on the frame their drawing
      // hits, from the machines' own pictures: src/level3/machines/*, src/level3/sheep/index.ts; the
      // rollers brush on while a sheep is in them)
      case 'level3:in':
        return e.station === 'rollers' ? [{ id: 'l3-rollers', hold: true }] : [];
      case 'level3:out':
        return e.station === 'rollers' ? [{ id: 'l3-rollers', stop: true }] : [];
      case 'level3:change':
        if (e.to === 'big') return [{ id: 'l3-grow' }];
        if (e.to === 'fluffy') return [{ id: 'l3-fluff' }];
        return [];
      // (a can is heard as the canning machine is seen to let it out; a block of wool as it is made)
      case 'level3:item':
        return e.kind === 'wool' ? [{ id: 'l3-wool-drop', pitch: e.big ? semitones(-p.bigLower) : undefined }] : [];
      case 'level3:store':
        return e.store === 'wool' ? [{ id: 'l3-store-wool' }] : e.store === 'cans' ? [{ id: 'l3-store-can' }] : [];
      case 'level3:load': {
        const truck = state?.trucks.find((t) => t.kind === e.truck && t.phase === 'loading') ?? state?.trucks.find((t) => t.kind === e.truck);
        return [{ id: e.truck === 'cans' ? 'l3-load-can' : 'l3-load-wool', pitch: truckPitch(truck?.size) }];
      }
      // A truck seen out through the gate: the till (each thing it had on it ticks as it lands on its tag, src/level3/hud/fly.ts).
      case 'level3:bankShown':
        return e.seen === false ? [] : [{ id: 'l3-sell' }];
      case 'level3:buy':
        return [{ id: 'l3-buy' }, { id: 'l3-count', delay: 0.15, pitch: semitones(-3) }];
      case 'level3:deny':
        return [{ id: 'cancel', key: 'market-deny' }];
      default:
        return [];
    }
  };

  return {
    for(type, e, state, p) {
      return heard(type, (e ?? {}) as Record<string, unknown>, state, p).map((c) => machine(c, state, p));
    },
    frame(state, p) {
      const stopped = state.stop !== null;
      const trucks = new Map(state.trucks.map((t) => [t.id, t.phase]));
      const ready = readyOf(state);
      const top = new Set(Object.values(state.upgrades).filter((u) => u.level >= u.top).map((u) => u.name));
      const out: Cue[] = [];
      if (was) {
        if (was.phase === 'work' && state.beat.phase === 'move') out.push({ id: 'l3-belt-go' });
        if (was.phase === 'move' && state.beat.phase === 'work') out.push({ id: 'l3-belt-stop' });
        if (!was.stopped && stopped) out.push({ id: 'l3-halt' }, { id: 'l3-rollers', stop: true });
        if (was.stopped && !stopped) out.push({ id: 'l3-go' });
        for (const t of state.trucks) {
          const before = was.trucks.get(t.id);
          if (before === t.phase) continue;
          if (t.phase === 'loading' && trucksHeard) out.push({ id: 'l3-truck-in', pitch: truckPitch(t.size) });
          if (t.phase === 'leaving' && before !== undefined) {
            out.push({ id: 'l3-truck-sink' });
            if (trucksHeard) out.push({ id: 'l3-truck-out', delay: 0.2, pitch: truckPitch(t.size) });
          }
        }
        for (const name of ready) if (!was.ready.has(name)) out.push({ id: 'card-pop', key: 'market-ready' });
        for (const name of top) if (!was.top.has(name)) out.push({ id: 'l3-max', delay: 0.3 });
        if (!was.allTop && state.allTop) out.push({ id: 'card-pop', key: 'market-ask', delay: 0.5 });
      }
      was = { phase: state.beat.phase, stopped, trucks, ready, top, allTop: state.allTop };
      return out.map((c) => machine(c, state, p));
    },
  };
}

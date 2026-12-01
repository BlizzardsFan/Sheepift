// What a machine's own upgrade adds to it, a piece for each level past the first, so that what was
// bought shows on the machine (from the line's state: state.upgrades): the needle's bigger dose
// another jar of potion beside its own; the spray's thicker tonic another bottle; the rollers'
// denser brush a ring of white bristle round the roller; the canning machine's more cans a chimney
// more on its roof. Where they stand is from the models' own numbers (the artists' spots files).
// Plain numbers: ./index.ts draws all the pieces of a kind, on every line, as one instanced mesh.
import type { UpgradeName } from '../api';
import type { BeltMachine } from '../layout';

/** The upgrade of each machine. */
export const EXTRA_OF: Readonly<Record<BeltMachine, UpgradeName>> = { needle: 'needleDose', spray: 'sprayThick', rollers: 'rollersDense', canner: 'cannerCans' };

/** The kinds of piece: a jar's glass and the potion in it, a bottle's glass and the tonic in it, a ring of bristle, a chimney. */
export const EXTRA_KINDS = ['jar', 'potion', 'bottle', 'tonic', 'ring', 'chimney'] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

/** The most pieces a machine gets (levels past the first). */
export const MOST_EXTRAS = 3;

export interface ExtraPiece {
  kind: ExtraKind;
  /** In the machine's own frame (its foot at the origin, +x the way the belt goes). */
  x: number;
  y: number;
  z: number;
  /** Lying along z (the ring round the roller) rather than standing; drawn this many times its kind's size. */
  along: boolean;
  size: number;
}

/** The ring's own radius as drawn at size 1 (./index.ts makes it so). */
export const RING_RADIUS = 0.75;

/** The pieces a machine has at upgrade `level` (1: none). `roll`: where the rollers' roller is. */
export function extraPieces(machine: BeltMachine, level: number, roll: { x: number; high: number; round: number; from: number; to: number } | null): ExtraPiece[] {
  const out: ExtraPiece[] = [];
  for (let k = 1; k <= Math.min(MOST_EXTRAS, level - 1); k++) {
    if (machine === 'needle') {
      // a jar of potion on the base beside the big one (before it, upstream)
      const at = { x: -2.06 - 1.25 * k, y: 1.09, z: -2.7, along: false };
      out.push({ kind: 'potion', ...at, y: at.y + 0.04, size: 1 }, { kind: 'jar', ...at, size: 1 });
    } else if (machine === 'spray') {
      const at = { x: -3.07 - 1.25 * k, y: 1.26, z: -2.7, along: false };
      out.push({ kind: 'tonic', ...at, y: at.y + 0.04, size: 1 }, { kind: 'bottle', ...at, size: 1 });
    } else if (machine === 'rollers' && roll) {
      // a ring of bristle round the roller, from its far end in (the near end is in the press)
      out.push({ kind: 'ring', x: roll.x, y: roll.high, z: roll.from + 0.5 + 0.6 * (k - 1), along: true, size: (roll.round + 0.12) / RING_RADIUS });
    } else if (machine === 'canner') {
      // (on the can's top line, between its two big chimneys, standing a little into its round top)
      out.push({ kind: 'chimney', x: -0.8 + 0.8 * (k - 1), y: 4.05, z: -0.32, along: false, size: 1 });
    }
  }
  return out;
}

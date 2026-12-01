// Where everything on the third level's floor stands, as plain numbers (no three.js): four
// straight lines side by side, each running from the left to the right, bought in three levels
// (one, two, four). On a line: the claw's tray, then the needle, the spray, the rollers and the
// canning machine, one of each, a tray or two between them to show what each made of the sheep.
// Map metres: x to the right, z towards the camera.
//
// On the left, down the wall, the lambs' store is one long trough whose floor is a slow belt: the
// cloning machine's pipe drops the lambs in at its far end and it carries them forward past the
// claw at the head of each line. Before each line runs its goods belt: the rollers drop their
// blocks of wool on it and the canning machine its cans. On the right one belt runs across the
// ends of the goods belts, its two halves towards its middle, where the wool and the cans part
// into two long narrow stores, end to end, a truck's place beside each.
//
// The numbers themselves are in ../layout.ts (LAYOUT), which the line's rules read too; here they
// are read out in the shape the floor is built from (floorOf).
import { tune } from '../../config/tune';
import { LAYOUT, routeLength } from '../layout';
import type { BeltMachine, Level3Layout, StorePlace } from '../layout';

export interface FloorPlan {
  /** The lines' z, from the back to the front. */
  lines: readonly number[];
  /** The lines in the order they are bought (indexes into `lines`). */
  order: readonly number[];
  /** How many lines there are at each level of the upgrade that buys them. */
  levels: readonly number[];
  /** A line's trays: the x of the first one, metres from one to the next, how many are on top. */
  first: number;
  pitch: number;
  trays: number;
  /** The tray each machine stands at (counted from 0, where the claw sets a lamb down): one of each on a line. */
  machines: Readonly<Record<BeltMachine, number>>;
  /** How far on along the belt from the rollers their wool comes out, and from the canning machine's tray the machine itself stands (metres). */
  outlets: Readonly<Record<'rollers' | 'canner', number>>;
  /** A line's goods belt: so far before the line's middle, from `goodsFrom` (a little before the rollers) to the belt across. */
  goodsAhead: number;
  goodsFrom: number;
  /** The belt across the lines' ends: its x, the z its two halves run to, and the x the wool and the cans part at. */
  across: { x: number; meet: number; part: number };
  /** The lambs' trough down the left wall (its middle line; `troughEnds`: as the layout has it, from end to end), and the cloning machine at its far end. */
  trough: number;
  troughEnds: Level3Layout['trough'];
  clone: { x: number; z: number; turn: number };
  woolStore: StorePlace;
  canStore: StorePlace;
}

export const MACHINES: readonly BeltMachine[] = ['needle', 'spray', 'rollers', 'canner'];

/**
 * The floor's plan read out of the line's layout (../layout.ts, where the numbers are): its lines
 * are straight, from left to right, all alike; the goods come together on the belt across the
 * lines' ends, where the pieces of the gather belt end.
 */
export function floorOf(layout: Level3Layout, pitch: number): FloorPlan {
  const bought = layout.lines.map((l) => l.belt[0].z);
  const lines = [...bought].sort((a, b) => a - b);
  const first = layout.lines[0];
  const piece = layout.gather[0];
  const meet = piece[piece.length - 1];
  return {
    lines,
    order: bought.map((z) => lines.indexOf(z)),
    // (one line, then two, then all four: there is no level with three)
    levels: [1, 2, 4],
    first: first.belt[0].x,
    pitch,
    trays: Math.round(routeLength(first.belt) / pitch) + 1,
    // (the layout has them in metres along the belt, on whole trays)
    machines: Object.fromEntries(MACHINES.map((m) => [m, Math.round(first.machines[m] / pitch)])) as Record<BeltMachine, number>,
    outlets: { rollers: first.outlets?.rollers ?? 0, canner: first.outlets?.canner ?? 0 },
    goodsAhead: first.goods[0].z - first.belt[0].z,
    goodsFrom: first.goods[0].x,
    across: { x: meet.x, meet: meet.z, part: layout.toStore.wool[1].x },
    trough: layout.trough.from.x,
    troughEnds: layout.trough,
    clone: layout.clone,
    woolStore: layout.woolStore,
    canStore: layout.canStore,
  };
}

/** The floor as it is laid out (trays level3.pitch apart, as the rules have them). */
export const FLOOR: FloorPlan = floorOf(LAYOUT, tune.get('level3.pitch'));

/** The x of a line's tray `k` (0 = the first). */
export function trayX(plan: FloorPlan, k: number): number {
  return plan.first + plan.pitch * k;
}

/** The lines there are with `bought` of them bought: indexes into plan.lines, back to front. */
export function linesBought(plan: FloorPlan, bought: number): number[] {
  const n = Math.max(1, Math.min(plan.lines.length, Math.round(bought)));
  return plan.order.slice(0, n).sort((a, b) => a - b);
}

/** How many lines there are at a level (1 = the first) of the upgrade that buys them. */
export function linesAtLevel(plan: FloorPlan, level: number): number {
  return plan.levels[Math.max(0, Math.min(plan.levels.length - 1, Math.round(level) - 1))];
}

/** How far the belt across the ends reaches with these lines there: from the back-most goods belt to the front-most, and always to where its halves meet. */
export function acrossSpan(plan: FloorPlan, lines: readonly number[]): { from: number; to: number } {
  const zs = lines.map((i) => plan.lines[i] + plan.goodsAhead);
  return { from: Math.min(plan.across.meet, ...zs), to: Math.max(plan.across.meet, ...zs) };
}

/** How far the lambs' trough reaches with these lines there: from its far end in the cloning machine's front to `room` past the front-most line. */
export function troughSpan(plan: FloorPlan, lines: readonly number[], room: number): { from: number; to: number } {
  const zs = lines.map((i) => plan.lines[i]);
  // (its far end is always where it is with every line there, `room` behind the back-most one: in
  // under the cloning machine's front, so no end wall stands under the machine's pipe, where the
  // lambs come down. They drop in at the layout's far end and ride its floor to the claws.)
  return { from: Math.min(plan.troughEnds.from.z, Math.min(...plan.lines) - room), to: Math.max(...zs) + room };
}

/**
 * What a sheep on tray `k` of a line looks like: how far grown (0 a lamb, 1 a grown sheep) and
 * how much of its full wool it has on (0 .. 1); null past the canning machine (it is cans by
 * then). At a machine's own tray it is still as it came: the next tray shows what was made of it.
 */
export function sheepOnTray(plan: FloorPlan, k: number): { grown: number; wool: number } | null {
  const past = (machine: BeltMachine): boolean => k > plan.machines[machine];
  if (past('canner')) return null;
  if (!past('needle')) return { grown: 0, wool: 1 };
  // (a sheep fresh from the needle is in a little wool; the spray brings it all out; the rollers take it off)
  return { grown: 1, wool: past('rollers') ? 0 : past('spray') ? 1 : 0.3 };
}

/**
 * How high a thing may stand `ahead` metres before a line's middle (towards the camera) without
 * hiding a spot `keepAhead` metres before the middle of the line behind, `keepHigh` up: the
 * camera looks down at `pitchDeg`, so a line of sight drops by tan(pitch) for every metre back.
 */
export function clearHeight(gap: number, ahead: number, keepAhead: number, keepHigh: number, pitchDeg: number): number {
  return keepHigh + Math.tan((pitchDeg * Math.PI) / 180) * (gap + ahead - keepAhead);
}

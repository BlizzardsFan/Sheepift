// How the third level's machines move, as plain numbers (no three.js): what each one is doing at
// this moment, read from the line's state (../api.ts), and the pose of its moving parts for that.
// ./index.ts draws them; the poses are kept here so they can be checked without a page.
import { ACT_OF } from '../acts/timeline';
import type { Acts } from '../acts/timeline';
import type { Level3Good, Level3State } from '../api';
import type { BeltMachine, Level3Layout } from '../layout';

/** What one machine on one line is doing: working on a sheep (`busy`), and how far along (0 .. 1). */
export interface Work {
  busy: boolean;
  done: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 0 .. 1 over [a, b] of `t`, eased in and out. */
export function ease(t: number, a: number, b: number): number {
  const u = clamp01((t - a) / Math.max(1e-6, b - a));
  return u * u * (3 - 2 * u);
}

/** What a machine on a line is doing in the line's state. */
export function workOf(state: Level3State, line: number, machine: BeltMachine): Work {
  for (const s of state.sheep) {
    if (s.line !== line || s.in !== machine) continue;
    return { busy: state.beat.phase === 'work' && s.done < 1 - 1e-6, done: clamp01(s.done) };
  }
  return { busy: false, done: 0 };
}

/**
 * A made-up beat for looking at the floor without the rules (tune level3scene.fake): a tray on
 * every `beat` seconds, the first `move` of them moving; while they stand every machine works,
 * done a little before the belts go on.
 */
export function fakeWork(now: number, beat: number, move: number): Work {
  const b = Math.max(0.1, beat);
  const t = ((now % b) + b) % b;
  const m = Math.min(move, b * 0.9);
  if (t < m) return { busy: false, done: 0 };
  const done = clamp01((t - m) / Math.max(0.05, (b - m) * 0.85));
  return { busy: done < 1, done };
}

/**
 * The moment in a machine's work (of `done`, 0 .. 1) that is heard and seen most: the needle all
 * the way in, the mist out of the spray's nozzle, the can out of the canning machine's spout, the
 * press down on the rollers' wool. It is a beat's start or end in the machine's move
 * (../acts/timeline.ts ACT_HIT), so it goes where the move does; the sounds are played there too.
 */
export function hitAt(acts: Acts, machine: BeltMachine): number {
  return acts.hit(ACT_OF[machine]);
}

/**
 * The needle: `stab` 0 up .. 1 in (below 0 drawn back before the jab); `press` how far the plunger
 * is down (0 .. 1); `jar` how far the jar's liquid is one step down (0 .. 1).
 */
export function needlePose(w: Work, acts: Acts): { stab: number; press: number; jar: number; crouch: number } {
  // (idle: as it was left at the end of its last go)
  const d = w.busy ? w.done : 1;
  return { stab: acts.at('needle', 'stab', d), press: acts.at('needle', 'press', d), jar: acts.at('needle', 'jar', d), crouch: acts.at('needle', 'crouch', d) };
}

/**
 * The spray: `pump` how far the pump is down, `tonic` how far its tonic is one step down, `mist`
 * 0 .. 1 how much mist there is, `spread` 0 .. 1 how far it has spread out over the sheep, `reach`
 * 0 .. 1 how far it leans over to the sheep.
 */
export function sprayPose(w: Work, acts: Acts): { pump: number; tonic: number; mist: number; spread: number; reach: number } {
  const d = w.busy ? w.done : 0;
  return { pump: acts.at('spray', 'pump', d), tonic: acts.at('spray', 'tonic', d), mist: Math.max(0, acts.at('spray', 'mist', d)), spread: Math.max(0, acts.at('spray', 'spread', d)), reach: acts.at('spray', 'reach', d) };
}

/**
 * Where a nozzle's mouth is: of a nozzle's points, the middle of those that reach furthest towards
 * what it sprays at (`aim`), as seen from the middle of them all (within `band` metres of the
 * furthest).
 */
export function nozzleOf(points: readonly { x: number; y: number; z: number }[], aim: { x: number; y: number; z: number }, band = 0.12): { x: number; y: number; z: number } | null {
  if (points.length === 0) return null;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= points.length;
  cy /= points.length;
  cz /= points.length;
  let dx = aim.x - cx;
  let dy = aim.y - cy;
  let dz = aim.z - cz;
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  const along = (p: { x: number; y: number; z: number }): number => (p.x - cx) * dx + (p.y - cy) * dy + (p.z - cz) * dz;
  let far = -Infinity;
  for (const p of points) far = Math.max(far, along(p));
  let n = 0;
  const out = { x: 0, y: 0, z: 0 };
  for (const p of points) {
    if (along(p) < far - band) continue;
    out.x += p.x;
    out.y += p.y;
    out.z += p.z;
    n++;
  }
  return { x: out.x / n, y: out.y / n, z: out.z / n };
}

/**
 * The can on the canning machine's spout while the machine works (null when there is none): it
 * shows at the spout's mouth as the `out` beat starts, slides out along the spout and drops onto
 * the goods belt as the beat ends (where the rules then put their can). `from`: how far before the
 * line's middle the spout's mouth is; `to`: the goods belt's middle; `spout`, `belt`: the spout's
 * top and the goods belt's top. z is metres before the line's middle, y up.
 */
export function canOnSpout(w: Work, acts: Acts, from: number, to: number, spout: number, belt: number): { z: number; y: number } | null {
  const out = acts.get('canner').beats.out;
  if (!w.busy || w.done < out.from) return null;
  const u = Math.max(0, Math.min(1, acts.at('canner', 'can', w.done)));
  const slide = ease(u, 0, 0.8);
  const fall = clamp01((u - 0.8) / 0.2);
  return { z: from + (to - from) * slide, y: spout + (belt - spout) * fall * fall };
}

/** Did `done` get to the machine's moment (HIT) between the last frame (`was`) and this one? */
export function hitNow(acts: Acts, machine: BeltMachine, was: number, done: number): boolean {
  const at = hitAt(acts, machine);
  return was < at && done >= at;
}

/** Of `turns` levels of speed, how fast the moving parts go: 1 at the first, more at each one after. */
export function paceOf(level: number): number {
  return 0.7 + 0.3 * Math.max(1, level);
}

/**
 * How the needle's syringe turns (rotation.y, then rotation.x as three.js puts them together) so
 * that its tip, `tip` as the model has it with the syringe up, comes to `aim`, turning about
 * `pivot` (all in the machine's own frame). Null when it cannot reach so low.
 */
export function syringeAim(pivot: Pt3, tip: Pt3, aim: Pt3): { yaw: number; pitch: number } | null {
  const rx = tip.x - pivot.x;
  const ry = tip.y - pivot.y;
  const rz = tip.z - pivot.z;
  const tx = aim.x - pivot.x;
  const ty = aim.y - pivot.y;
  const tz = aim.z - pivot.z;
  const yaw = Math.atan2(tx, tz) - Math.atan2(rx, rz);
  // (after the turn about y, the tip's distance out along z, and its nod about x down to the aim's height)
  const z = -rx * Math.sin(yaw) + rz * Math.cos(yaw);
  const r = Math.hypot(ry, z);
  if (Math.abs(ty) > r) return null;
  const pitch = Math.atan2(ry, z) - Math.asin(ty / r);
  return { yaw, pitch };
}

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

/**
 * A thing out of a machine that is still in its door (the rules mark it: api.ts Level3Good.door),
 * waiting there for room on the goods belt or hopping down to it: the machine draws it, not the
 * belt, until it is down.
 */
export function inChute(g: Level3Good, _layout: Level3Layout): boolean {
  return g.on === 'goods' && g.door !== undefined;
}

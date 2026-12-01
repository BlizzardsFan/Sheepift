// What every sheep does in the ending, worked out once when it begins, as plain numbers (no
// three.js: tests/ending-plan.test.ts). Each sheep gets a script: when its strap pops, when it
// jumps off the line and where it lands, and then a thing of its own. Nobody works together at
// one big thing: two bounce on the canning machine (a can pops out of it at every landing), three
// kick a can about the front of the floor, some go up the chimneys, some chew a belt through, one
// calls the lambs out of their trough and walks them off, a few stroll out by the trucks' road, a
// few lie down for a nap, one climbs up to sit on the rollers, the rest roam, each its own way.
// Where each is at any moment is read off its script (./pose.ts), and the cans off their tracks
// (canAt), so the whole thing can be played at any speed, the same each time.
import { around, bareSpot, cuts, dist, firstBlock, hopMarks, inBlock, onFloor, pathLength } from './floor';
import type { Block, FloorBand, Pt3, Room } from './floor';
import { mulberry32 } from '../world/layout';

export type { FloorBand, Pt3 } from './floor';
export { groundAt } from './floor';

/** The numbers of the ending's moves (tune `ending.*`; times already with the middle stretched: ./numbers.ts). */
export interface EndingNumbers {
  popAt: number;
  popTime: number;
  popCurve: number;
  popSwell: number;
  jumpEarliest: number;
  jumpAfterLow: number;
  jumpAfterHigh: number;
  jumpApart: number;
  jumpTime: number;
  jumpHigh: number;
  jumpFar: number;
  lateJoin: number;
  hopLong: number;
  hopTime: number;
  hopHigh: number;
  paceLow: number;
  chimneySheep: number;
  chimneyFirst: number;
  chimneyEvery: number;
  chimneyPopHigh: number;
  chimneyNextHigh: number;
  chewSheep: number;
  chewFrom: number;
  chewTo: number;
  chewBite1: number;
  chewBite2: number;
  chewBite3: number;
  chewBite4: number;
  chewBreak: number;
  bounceSheep: number;
  bounceAt: number;
  bounceEvery: number;
  bounceHigh: number;
  bounceUntil: number;
  ballSheep: number;
  ballAt: number;
  ballSpeed: number;
  ballSize: number;
  ballUntil: number;
  napSheep: number;
  foamSheep: number;
  foamAt: number;
  foamTime: number;
  pileLambs: number;
  leadAt: number;
  lambEvery: number;
  leaveSheep: number;
  leaveFrom: number;
  leaveTo: number;
}

/** The floor as the ending needs it. */
export interface EndingWorld {
  bands: readonly FloorBand[];
  /** The feet of the machines: gone round, never through (none: the floor is all belts). */
  blocks?: readonly Block[];
  /** Where sheep may run about (on the floor, in from its wall). */
  room: Room;
  /** The whole floor inside the wall (the ways round the machines keep to it; default: room). */
  floor?: Room;
  /** Every line there is (its z), with sheep on it or not (default: those the sheep are on). */
  lines?: readonly number[];
  /** What the camera looks at as it comes in: the first straps to pop are the big sheep nearest it. */
  look: { x: number; z: number };
  /** The door the chimney sheep go in by (in the row's front). */
  door: { x: number; z: number };
  /** The chimneys' mouths (left to right). */
  chimneys: readonly Pt3[];
  /** The row's front, back and roof height (`step`: how far the step its houses stand on comes out before their fronts). */
  row: { front: number; back: number; high: number; step?: number };
  /** Each house's roof (outline, the height of its top) and the feet of what stands up on the roofs: where a sheep can stand up there. */
  roofs?: readonly RoofTop[];
  roofThings?: readonly Rect[];
  /** The stretch of belt that is chewed through: its line's z, from x0 to x1. */
  chew: { z: number; x0: number; x1: number } | null;
  /** The canning machine two of them bounce on: its middle, and how high its top is. */
  canner: { x: number; z: number; top: number } | null;
  /** The canning machine at the front line's end (a barrel lying along x: its middle, top, and how deep it is). */
  frontCanner?: { x: number; z: number; top: number; deep: number } | null;
  /** The can that is kicked about, where it stands as the line stops (in the cans' store). */
  ball: Pt3 | null;
  /** Where it is kicked about: the bare floor in front of the front line. */
  pitch: Room;
  /** The way out by the trucks' road: the points gone through, the last one out of the picture (none: nobody walks off by it). */
  road: readonly { x: number; z: number }[];
  /** A bare bit of floor out of the way, where a few go to sit and watch it all. */
  nook?: Room;
  /** The lambs' way out: onto the floor beside their trough (at this x), along it to the first of these, then through them in a line across the floor, the last one out of the picture. */
  lane: { x: number; out: readonly { x: number; z: number }[] } | null;
  /** The sprays (where each stands over its line: the tray under its head). */
  sprays: readonly { x: number; z: number }[];
  /** A can that ends up on a sheep's head (it stands on the short belt into the cans' store). */
  hat: Pt3 | null;
  /** A high place one of them sits on (the rollers' top). */
  perch: Pt3 | null;
  /** The top of the rollers on the canning machine's line (the housing in front of them): the two that bounce leap onto it on their way up, past the rollers and the belts beside them. */
  via?: Pt3 | null;
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export interface RoofTop extends Rect {
  top: number;
}

/**
 * Where on the roofs a sheep `long` m long, facing along z, can stand beside the chimney it comes
 * out of (`from`; `want`: where it would rather be, its side of it and its z): all of it on one
 * roof, in from its rim, clear of what stands up there and of `taken` (the others already up
 * there). Of those spots the nearest the chimney, the side it would rather a little before the
 * other; null when there is none.
 */
export function roofSpot(roofs: readonly RoofTop[], things: readonly Rect[], want: { x: number; z: number }, from: { x: number }, long: number, taken: readonly { x: number; z: number }[]): Pt3 | null {
  const hx = long * 0.3 + 0.2;
  const hz = long * 0.5 + 0.15;
  const rim = 0.5;
  const side = Math.sign(want.x - from.x) || 1;
  const tries: { x: number; z: number; cost: number }[] = [];
  for (let dx = -8; dx <= 8; dx += 0.1)
    for (let dz = -3; dz <= 3; dz += 0.1) {
      const x = from.x + dx;
      tries.push({ x, z: want.z + dz, cost: Math.abs(dx) + Math.abs(dz) * 0.3 + (Math.sign(dx) === side ? 0 : 1.5) });
    }
  tries.sort((a, b) => a.cost - b.cost);
  for (const t of tries) {
    const roof = roofs.find((r) => t.x - hx >= r.x0 + rim && t.x + hx <= r.x1 - rim && t.z - hz >= r.z0 + rim && t.z + hz <= r.z1 - rim);
    if (!roof) continue;
    if (things.some((r) => t.x + hx > r.x0 && t.x - hx < r.x1 && t.z + hz > r.z0 && t.z - hz < r.z1)) continue;
    if (taken.some((o) => Math.abs(o.x - t.x) < hx * 2 + 0.3 && Math.abs(o.z - t.z) < hz * 2)) continue;
    return { x: t.x, y: roof.top, z: t.z };
  }
  return null;
}

/** A sheep on the line when it stops. */
export interface EndingSheep {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** How long it is, metres (the first straps to pop are big ones; how far down it lies). */
  size: number;
  /** How many layers of wool it wears (0: a lamb, or shorn; the great woolly ones 5 and more). */
  wool: number;
  /** It wears a strap (it is in a tray): the strap pops before it is free. */
  strap: boolean;
  /** The z of the line it is on (null: in the trough, or not on a line). */
  lineZ: number | null;
  /** A lamb the cloning machine spits out (from where it is, at spitAt, to spitTo); not seen before. */
  spitAt?: number;
  spitTo?: { x: number; z: number };
}

export type EndingAct = 'roam' | 'chimney' | 'chew' | 'bounce' | 'ball' | 'canhead' | 'foam' | 'nap' | 'perch' | 'lead' | 'lamb' | 'pile' | 'leave';

/**
 * One piece of a sheep's way, from t0 to t1:
 * - `still`: stands (`style`: what it does meanwhile);
 * - `jump`: one jump through the air, `high` m over the higher end;
 * - `hops`: hopping along the floor through `via` (`high`: how high each hop, else the tune's);
 * - `strike`: at each of `hits` it backs `back` m and charges `charge` m the way it faces, squashed as it hits;
 * - `chew`: its head at the belt, a bite (head down, pulled back) at each of `hits`;
 * - `popout`: up out of a chimney's mouth `high` m and down to sit in it;
 * - `sit`: sat in a chimney's mouth, half in it, looking about;
 * - `bounce`: up and down on the spot, landing at each of `hits`, `high` m up between them.
 */
export type LegKind = 'still' | 'jump' | 'hops' | 'strike' | 'chew' | 'popout' | 'sit' | 'bounce';

/**
 * What a sheep standing still does meanwhile: looks about, shakes itself, turns once round, hops
 * on the spot, tumbles over once (landing), lies asleep, sits down, stands ready (low, wriggling),
 * sniffs at the floor, calls (head up, two hops), pushes its head into something (`dive`), sways
 * where it stands as one that cannot see (`dizzy`), or by turns a little of everything (`idle`;
 * `perched`: the same but never turning round, where there is no room for it).
 */
export type StillStyle = 'look' | 'shake' | 'spin' | 'bounce' | 'tumble' | 'nap' | 'rest' | 'ready' | 'sniff' | 'call' | 'dive' | 'dizzy' | 'idle' | 'perched';

export interface Leg {
  kind: LegKind;
  t0: number;
  t1: number;
  from: Pt3;
  to: Pt3;
  /** hops: the points it goes through (from first, to last); where each hop lands and the highest floor under each. */
  via?: Pt3[];
  marks?: number[];
  tops?: number[];
  /** jump, popout, bounce: how high over the higher end; hops: how high each hop. */
  high?: number;
  /** The way it faces through it (else the way it goes). */
  face?: number;
  /** strike, chew, bounce: when each one is. */
  hits?: number[];
  back?: number;
  charge?: number;
  /** still: what it does meanwhile. */
  style?: StillStyle;
  /** still: it turns to keep its eyes on this can (an index into the plan's cans). */
  watch?: number;
  /** hops: it cannot see where it goes (a can on its head): it weaves and sways. */
  dizzy?: boolean;
  /** still: a start at each of these (ears up, eyes wide, a little hop): something went by. */
  starts?: number[];
}

export interface SheepScript {
  id: number;
  /** When its strap pops (null: it has none). */
  popAt: number | null;
  /** When it is free (from then on it is the ending's to move): as it swells before its strap pops. */
  freeAt: number;
  /** When it jumps off the line (Infinity: it stays where it is). */
  jumpAt: number;
  act: EndingAct;
  /** How long it is, metres. */
  long: number;
  /** Under a spray that foams over, it comes up in froth: from when, over how long, to a great ball of wool. */
  foam?: { from: number; time: number };
  /** Times it is not to be seen (in the row). */
  hidden: [number, number][];
  pace: number;
  legs: Leg[];
}

/** One piece of a can's way: rolled along the floor (slowing to a stop) or thrown through the air, `high` m over the higher end. */
export interface CanSeg {
  t0: number;
  t1: number;
  from: Pt3;
  to: Pt3;
  high: number;
  roll: boolean;
}

export interface CanTrack {
  /**
   * `ball`: the one that stood in the store (it is there from the start); `pop`: out of the canning
   * machine at its first piece's start; `hat`: it stands where it stood (`stood`) until a sheep has
   * its head in it (`worn`), and goes about on that sheep's head from then on (with pieces of its
   * own it is one let out of a machine first, that comes to lie at `stood`).
   */
  kind: 'ball' | 'pop' | 'hat';
  stood?: Pt3;
  /** The sheep (its id) and from when. */
  worn?: { sheep: number; at: number };
  /** Its size against a can of the line's. */
  size: number;
  segs: CanSeg[];
}

/** Everything the ending is played from. */
export interface EndingPlan {
  scripts: SheepScript[];
  cans: CanTrack[];
  /** When a sheep lands on the canning machine (it gives under it, and at some a can pops out). */
  thumps: number[];
  /** When a sheep lands on the rollers' top on its way there (they give under it too). */
  steps: number[];
}

/**
 * The times the straps pop, `count` of them from `at` over `time` s: the i-th at
 * at + time * (i / (count - 1))^(1 / curve): curve 2 gives 1.00, 1.34, 1.48, 1.59 ... 3.00 for 36
 * from 1 over 2 s: far apart at first, closer and closer, like popcorn.
 */
export function popTimes(count: number, at: number, time: number, curve: number): number[] {
  const k = 1 / Math.max(1, curve);
  return Array.from({ length: count }, (_, i) => at + time * Math.pow(count > 1 ? i / (count - 1) : 0, k));
}

function shuffle<T>(a: T[], rnd: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A way of hopping: how long a hop, how long it takes, how high. */
interface Gait {
  long: number;
  time: number;
  high: number;
}

/** Work out every sheep's script and the cans' tracks. The same sheep, world, numbers and seed give the same plan. */
export function planEnding(sheep: readonly EndingSheep[], world: EndingWorld, n: EndingNumbers, seed: number): EndingPlan {
  const rnd = mulberry32(seed >>> 0 || 1);
  const { bands, room } = world;
  const blocks = [...(world.blocks ?? [])];
  const inside = world.floor ?? room;
  // how far round the machines the sheep being planned keeps (from its middle: it is long)
  let pad = 1;
  let reachNose = 1.5;
  let halfWide = 0.6;
  const padOf = (i: number): number => {
    reachNose = sheep[i].size * 0.5 + 0.2;
    // (half its width: a great ball of wool is half again as wide)
    halfWide = sheep[i].size * 0.2 + (sheep[i].wool >= 4 ? 0.4 : 0);
    return sheep[i].size * 0.35 + 0.15;
  };
  /** Is this sheep (as the line stops) in or under a machine? */
  const inMachine = (i: number): boolean => inBlock(blocks, sheep[i], 0.3);
  /** `p`, or if it is on a machine's foot the nearest spot beside it (on the floor). */
  // (nor on a goods belt: what stands on it is in the way)
  // (nor, unless it is one of the players, in the game with the can)
  let playing = false;
  let onBelts = false;
  const byBelt = (q: { x: number; z: number }): boolean => {
    const m = halfWide + 0.25;
    return bands.some((b) => q.x > b.x0 - m && q.x < b.x1 + m && q.z > b.z0 - m && q.z < b.z1 + m);
  };
  const bad = (q: { x: number; z: number }): boolean => (!onBelts && byBelt(q)) || (!playing && q.x > world.pitch.x0 && q.x < world.pitch.x1 && q.z > world.pitch.z0 - pad && q.z < world.pitch.z1 + pad) || inBlock(blocks, q, pad) || bands.some((b) => b.over !== undefined && b.over > b.top && q.x > b.x0 - pad * 0.5 && q.x < b.x1 + pad * 0.5 && q.z > b.z0 - pad * 0.5 && q.z < b.z1 + pad * 0.5);
  const clear = (p: { x: number; z: number }): { x: number; z: number } => {
    if (!bad(p)) return p;
    let best: { x: number; z: number } = p;
    let least = Infinity;
    for (let r = 0.25; r < 12 && least === Infinity; r += 0.25)
      for (let a = 0; a < 16; a++) {
        const q = { x: p.x + Math.sin((a / 16) * Math.PI * 2) * r, z: p.z + Math.cos((a / 16) * Math.PI * 2) * r };
        if (q.x < inside.x0 || q.x > inside.x1 || q.z < inside.z0 || q.z > inside.z1 || bad(q)) continue;
        if (r < least) {
          least = r;
          best = q;
        }
      }
    return best;
  };
  const between = (a: number, b: number): number => a + (b - a) * rnd();
  const ids = [...sheep.keys()];
  const cans: CanTrack[] = [];
  const thumps: number[] = [];
  const steps: number[] = [];

  // ----- who does what, by where each sheep is
  const acts = new Array<EndingAct>(sheep.length).fill('roam');
  const pick = (count: number, act: EndingAct, ok: (i: number) => boolean, near: (i: number) => number): number[] => {
    const can = ids.filter((i) => acts[i] === 'roam' && sheep[i].lineZ !== null && sheep[i].strap && ok(i));
    const score = new Map(can.map((i) => [i, near(i) + rnd() * 0.5]));
    can.sort((a, b) => (score.get(a) ?? 0) - (score.get(b) ?? 0));
    const got = can.slice(0, Math.max(0, Math.round(count)));
    for (const i of got) acts[i] = act;
    return got;
  };
  const lines = [...new Set(world.lines ?? sheep.map((s) => s.lineZ).filter((z): z is number => z !== null))].sort((a, b) => a - b);
  const backLine = lines[0];
  const frontLine = lines[lines.length - 1];
  /** How far a sheep's line is from the line at z (a sheep not on a line: far). */
  const linesOff = (i: number, z: number | undefined): number => (z === undefined || sheep[i].lineZ === null ? 99 : Math.abs((sheep[i].lineZ as number) - z));
  // (how a sheep is seen from far off: the great woolly ones, the grown ones, the lambs)
  const great = (i: number): boolean => sheep[i].wool >= 4;
  const grown = (i: number): boolean => sheep[i].size >= 2.2;
  const small = (i: number): boolean => !grown(i);
  // The things the ending is known by come first, a sheep or two at each, whichever line it stands on
  // (the nearest to each thing first; from further off it goes there over the floor): with few sheep,
  // or all of them on one line, they are all still there. Only then a second and a third at each,
  // and those that walk off, sleep or roam. What must be seen from far off goes to the great woolly
  // ones, unless they would have a long way to go (they are slow).
  const canner = world.canner;
  const cannerLine = canner && lines.length > 0 ? lines.reduce((a, b) => (Math.abs(b - canner.z) < Math.abs(a - canner.z) ? b : a)) : undefined;
  const ball = world.ball;
  const pitch = world.pitch;
  const fc = world.frontCanner ?? null;
  // (the can that is kicked about: the one that stands in the store, or with none there one the front line's canning machine lets out)
  const ballFrom: Pt3 | null = ball ?? (fc ? { x: fc.x + 2.6, y: fc.top + 0.5, z: fc.z } : null);
  const chew = world.chew;
  const hat = world.hat;
  /** With no can waiting by the store: where the one a line's canning machine lets out as it stops comes to lie (on the bare floor before that line). */
  // (left of the machine, where the line in front has nothing tall before it, and near its own line: seen from the camera)
  const hatSpot = (z: number): { x: number; z: number } | null => (canner ? { x: canner.x - 5.8, z: z + 4.75 } : null);
  const perch = world.perch;
  const lane = world.lane;
  const lambs = ids.filter((i) => sheep[i].lineZ === null || sheep[i].spitAt !== undefined || (lane !== null && small(i)));
  if (lane) for (const i of lambs) acts[i] = 'lamb';
  const bounceOnes: number[] = [];
  const ballOnes: number[] = [];
  const hatOnes: number[] = [];
  const chewOnes: number[] = [];
  const chimneyOnes: number[] = [];
  const leadOnes: number[] = [];
  const foamOnes: number[] = [];
  const perchOnes: number[] = [];
  const napOnes: number[] = [];
  const leaveOnes: number[] = [];
  const left = (): number => ids.filter((i) => acts[i] === 'roam' && sheep[i].lineZ !== null && sheep[i].strap && grown(i)).length;
  // (a great woolly one is the one to see, where it has not far to go)
  const showy = (i: number, z: number | undefined): number => (linesOff(i, z) > 5 ? (great(i) ? 40 : 0) : great(i) ? 0 : 30);
  const more = {
    bounce(): void {
      if (canner && bounceOnes.length < Math.round(n.bounceSheep)) bounceOnes.push(...pick(1, 'bounce', grown, (i) => (great(i) ? 0 : 50) + linesOff(i, cannerLine) * 2 + Math.abs(sheep[i].x - canner.x) * 0.1));
    },
    // (two at the least, or there is no game: one by where the can comes from, the others spread along the pitch;
    // not one that is in a canning machine as the line stops: it would leap out through it)
    ball(): void {
      if (!ballFrom || ballOnes.length >= Math.round(n.ballSheep) || (ballOnes.length === 0 && (n.ballSheep < 2 || left() < 2))) return;
      if (ballOnes.length === 0) ballOnes.push(...pick(1, 'ball', grown, (i) => linesOff(i, frontLine) * 3 + Math.abs(sheep[i].x - ballFrom.x) + (inMachine(i) ? 200 : 0) + (great(i) && linesOff(i, frontLine) > 5 ? 40 : 0)));
      // (not the one that stands by where a can will be let out for a head; a third and a fourth only of the front line itself)
      const pair = ballOnes.length < 2;
      ballOnes.push(...pick(1, 'ball', (i) => grown(i) && (pair || linesOff(i, frontLine) < 5), (i) => showy(i, frontLine) + linesOff(i, frontLine) * 3 + Math.abs(sheep[i].x - (pitch.x0 + pitch.x1) / 2) * 0.1 + (!hat && canner && hatOnes.length === 0 && sheep[i].lineZ !== frontLine && Math.abs(sheep[i].x - (canner.x - 6.5)) < 4.5 ? 8 : 0)));
    },
    // (the nearest to the can that is not one of the great ones; with no can waiting, the one whose line's machine lets one out nearest it)
    canhead(): void {
      if (hatOnes.length > 0) return;
      // (not one under a machine if another is as good: that one has to wait to get out from under it)
      if (hat) hatOnes.push(...pick(1, 'canhead', grown, (i) => dist(sheep[i], hat) + (great(i) ? 40 : 0) + (inMachine(i) ? 12 : 0)));
      else if (canner) hatOnes.push(...pick(1, 'canhead', grown, (i) => Math.abs(sheep[i].x - (canner.x - 6.5)) + (great(i) ? 40 : 0) + (inMachine(i) ? 12 : 0) + (sheep[i].lineZ === cannerLine ? 6 : 0) + (sheep[i].lineZ === frontLine ? 30 : 0)));
    },
    chew(): void {
      if (chew && chewOnes.length < Math.round(n.chewSheep)) chewOnes.push(...pick(1, 'chew', (i) => grown(i) && linesOff(i, chew.z) < 10, (i) => Math.max(0, chew.x0 - sheep[i].x, sheep[i].x - chew.x1) + Math.abs(sheep[i].x - (chew.x0 + chew.x1) / 2) * 0.1 + linesOff(i, chew.z) * 1.5));
    },
    chimney(): void {
      if (world.chimneys.length > 0 && backLine !== undefined && chimneyOnes.length < Math.round(n.chimneySheep)) chimneyOnes.push(...pick(1, 'chimney', (i) => grown(i) && linesOff(i, backLine) < 10, (i) => (great(i) ? 60 : 0) + linesOff(i, backLine) * 2 + Math.abs(sheep[i].x - (world.door.x - 4))));
    },
    lead(): void {
      if (lane && lambs.length > 0 && leadOnes.length === 0) leadOnes.push(...pick(1, 'lead', grown, (i) => linesOff(i, frontLine) + Math.abs(sheep[i].x - lane.x)));
    },
    // (great woolly ones first, no two on a line)
    nap(): void {
      if (napOnes.length < Math.round(n.napSheep)) napOnes.push(...pick(1, 'nap', (i) => grown(i) && !napOnes.some((j) => sheep[j].lineZ === sheep[i].lineZ), (i) => (great(i) ? 0 : 30) + rnd() * 20));
    },
    leave(): void {
      if (leaveOnes.length < Math.round(n.leaveSheep)) leaveOnes.push(...pick(1, 'leave', (i) => !great(i), () => rnd() * 10));
    },
  };
  // one at each of them (a pair at the can), then a second where two are funnier than one
  more.bounce();
  more.ball();
  more.canhead();
  more.chew();
  more.chimney();
  more.lead();
  more.chew();
  more.chimney();
  more.bounce();
  // (those in the trays under the sprays of the two front lines come up in froth)
  for (const sp of [...world.sprays].sort((a, b) => b.z - a.z).slice(0, Math.max(0, Math.round(n.foamSheep)))) foamOnes.push(...pick(1, 'foam', (i) => grown(i) && !great(i) && sheep[i].lineZ === sp.z && Math.abs(sheep[i].x - sp.x) < 2.5, (i) => Math.abs(sheep[i].x - sp.x)));
  // (one of the line those rollers are on: from another it would have a line to get over on its way up)
  if (perch) perchOnes.push(...pick(1, 'perch', (i) => grown(i) && Math.abs((sheep[i].lineZ ?? 99) - perch.z) < 4.6, (i) => dist(sheep[i], perch) + (great(i) ? 40 : 0)));
  more.nap();
  // and with sheep to spare, more at each by turns
  for (let k = 0; k < 8; k++) {
    more.ball();
    more.chimney();
    more.chew();
    more.leave();
    more.nap();
  }
  // (of the two that bounce the one nearer the machine goes up first: they do not go round one another on the way)
  if (canner) bounceOnes.sort((a, b) => Math.abs(sheep[a].x - canner.x) - Math.abs(sheep[b].x - canner.x));
  // (a few of the tray lambs huddle up to sleep)
  const pileOnes = lane && lines.length >= 3 ? lambs.filter((i) => sheep[i].strap && (sheep[i].lineZ === lines[1] || sheep[i].lineZ === lines[2])).slice(0, Math.max(0, Math.round(n.pileLambs))) : [];
  for (const i of pileOnes) acts[i] = 'pile';
  // (the floor behind the chewed belt, where the chewers come out through the gap, is kept for them: nobody
  // else comes down there, stops there or goes through it)
  if (chew && chewOnes.length > 0) {
    const wide = chewOnes.reduce((sum, i) => sum + (great(i) ? 3.5 : 1.7), 0);
    blocks.push({ x0: (chew.x0 + chew.x1) / 2 - wide / 2 - 1, x1: (chew.x0 + chew.x1) / 2 + wide / 2 + 2.6, z0: chew.z - 5.2, z1: chew.z - 2.5 });
  }
  /** A chewer that is by the stretch of belt it bites as the line stops (the others come to it over the floor). */
  const chewNear = (i: number): boolean => chew !== null && sheep[i].lineZ === chew.z && sheep[i].x > chew.x0 - 3 && sheep[i].x < chew.x1 + 3;
  /** A chimney sheep that can be at the door in one jump off its tray (the others come to it over the floor). */
  const doorNear = (i: number): boolean => sheep[i].lineZ === backLine && Math.abs(sheep[i].x - (world.door.x - 4)) < 7;

  // ----- the straps pop in a random order, from far apart to close together; the first three are
  // the big ones nearest where the camera looks (they are in the middle of the picture then)
  const strapped = ids.filter((i) => sheep[i].strap && sheep[i].spitAt === undefined);
  const sizes = strapped.map((i) => sheep[i].size).sort((a, b) => a - b);
  const bigFrom = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const first = [...strapped].filter((i) => sheep[i].size >= bigFrom).sort((a, b) => dist(sheep[a], world.look) - dist(sheep[b], world.look)).slice(0, 3);
  // (those whose thing starts the others off are among the first after those three)
  const early = new Set([...bounceOnes, ...ballOnes, ...chimneyOnes.slice(0, 3), ...leadOnes, ...hatOnes, ...chewOnes.filter((i) => !chewNear(i))]);
  const rest = shuffle(strapped.filter((i) => !first.includes(i) && !early.has(i)), rnd);
  // (the one that goes for the can first of them: it has furthest to go before it is funny)
  // (and those with a long way to go to the game with the can before it)
  const farOnes = ballOnes.filter((i) => linesOff(i, frontLine) > 5 && !first.includes(i));
  const order = [...shuffle(first, rnd), ...farOnes, ...hatOnes.filter((i) => !first.includes(i) && !farOnes.includes(i)), ...shuffle([...early].filter((i) => !first.includes(i) && !hatOnes.includes(i) && !farOnes.includes(i)), rnd), ...rest];
  const pops = popTimes(order.length, n.popAt, n.popTime, n.popCurve);
  const popAt = new Array<number | null>(sheep.length).fill(null);
  order.forEach((i, k) => (popAt[i] = pops[k]));
  // (those without a strap, in the trough or on a claw, come in by themselves from lateJoin)
  const freeAt = ids.map((i) => (popAt[i] !== null ? (popAt[i] as number) - n.popSwell : (sheep[i].spitAt ?? n.lateJoin + rnd() * 0.8)));

  // ----- the jumps off the line: each its own moment after its pop, never two at once
  const jumpAt = ids.map((i) => {
    const p = popAt[i];
    if (sheep[i].spitAt !== undefined) return freeAt[i];
    if (p === null) return freeAt[i] + 0.1;
    switch (acts[i]) {
      case 'chew':
        // (from further off it sets out sooner, to be at the belt for its bite)
        return chewNear(i) ? Math.max(p + 0.3, between(n.chewFrom, n.chewTo)) : Math.max(n.jumpEarliest - 0.5, p + 0.3);
      case 'bounce':
        return Math.max(n.jumpEarliest - 0.4, p + 0.3) + bounceOnes.indexOf(i) * 0.35;
      case 'ball':
        // (all of them early: those that stand back at the far end have a way to go, and they are slow)
        return ballOnes[0] === i || linesOff(i, frontLine) > 5 ? Math.max(n.jumpEarliest - 0.4, p + 0.3) : Math.max(n.jumpEarliest - 0.4, p + between(0.3, 0.6));
      case 'chimney':
        return Math.max(n.jumpEarliest - 0.4, p + 0.3) + rnd() * 0.3;
      case 'lead':
        return Math.max(n.jumpEarliest - 0.5, p + 0.4);
      case 'canhead':
        return Math.max(n.jumpEarliest - 0.6, p + 0.3);
      case 'leave':
        return Math.max(n.jumpEarliest + 0.4, p + 0.5, between(n.leaveFrom, n.leaveTo));
      default:
        return Math.max(n.jumpEarliest, p + between(n.jumpAfterLow, n.jumpAfterHigh));
    }
  });
  const byJump = [...ids].sort((a, b) => jumpAt[a] - jumpAt[b]);
  for (let k = 1; k < byJump.length; k++) jumpAt[byJump[k]] = Math.max(jumpAt[byJump[k]], jumpAt[byJump[k - 1]] + n.jumpApart);

  // ----- the pieces
  const speedOf = (pace: number, g?: Gait): number => ((g?.long ?? n.hopLong) / (g?.time ?? n.hopTime)) * pace;
  const hops = (pts: { x: number; z: number }[], t0: number, pace: number, g?: Gait): Leg => {
    // (round the machines' feet, never through them)
    const on = around(blocks, pts, pad, inside).map((p) => onFloor(bands, p));
    return { kind: 'hops', t0, t1: t0 + pathLength(on) / speedOf(pace, g), from: on[0], to: on[on.length - 1], via: on, high: g?.high, ...hopMarks(on, bands, (g?.long ?? n.hopLong) * pace, reachNose - 0.05, halfWide) };
  };
  const faceTo = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.atan2(b.x - a.x, b.z - a.z);
  const endOf = (legs: Leg[]): Leg => legs[legs.length - 1];
  const faceOf = (leg: Leg): number => leg.face ?? (dist(leg.from, leg.to) > 1e-3 ? faceTo(leg.from, leg.to) : 0);
  /** Hop on to `to`. */
  /** Where a wander from `from` toward `where` ends: there, or if it would have to go a long way round a machine, short of it. */
  const reach = (from: { x: number; z: number }, where: { x: number; z: number }): { x: number; z: number } => {
    const to = clear(where);
    const straight = dist(from, to);
    if (straight < 0.05 || pathLength(around(blocks, [from, to], pad, inside)) <= straight * 1.8 + 2) return to;
    // (its nose stops short of it: it is going that way, so it is half its length out in front)
    const k = Math.max(0, firstBlock(blocks, from, to, pad) - (reachNose - pad + 0.3) / straight);
    return clear({ x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k });
  };
  const go = (legs: Leg[], where: { x: number; z: number }, pace: number, g?: Gait): void => {
    const last = endOf(legs);
    const to = reach(last.to, where);
    if (dist(last.to, to) > 0.05) legs.push(hops([last.to, to], last.t1, pace, g));
  };
  /** Hop to `to` and be there by `by` (sooner if it can; up to `most` times as fast if it must). */
  const goBy = (legs: Leg[], where: { x: number; z: number }, by: number, pace: number, most = 1.6, g?: Gait): void => {
    const last = endOf(legs);
    const to = clear(where);
    const way = pathLength(around(blocks, [last.to, to], pad, inside));
    if (way < 0.05) return;
    const need = by - last.t1;
    const fast = need > 0 ? Math.min(most, Math.max(pace, way / (need * speedOf(1, g)))) : most;
    legs.push(hops([last.to, to], last.t1, fast, g));
  };
  /** Stand until `until`, doing `style`. */
  const stand = (legs: Leg[], until: number, style: StillStyle, more: Partial<Leg> = {}): void => {
    const last = endOf(legs);
    if (until > last.t1 + 1e-6) legs.push({ kind: 'still', t0: last.t1, t1: until, from: last.to, to: last.to, face: faceOf(last), style, ...more });
  };
  const jumpTo = (legs: Leg[], to: Pt3, time: number, high: number, face?: number): void => {
    const last = endOf(legs);
    legs.push({ kind: 'jump', t0: last.t1, t1: last.t1 + time, from: last.to, to, high, face });
  };
  const FOREVER = 1e9;
  const STROLL: Gait = { long: 1.3, time: 0.26, high: 0.3 };
  const TROT: Gait = { long: 1.7, time: 0.22, high: 0.45 };
  const PRONK: Gait = { long: 2.4, time: 0.42, high: 1.5 };
  const LAMB: Gait = { long: 1.1, time: 0.2, high: 0.5 };
  const BLIND: Gait = { long: 1.3, time: 0.24, high: 0.35 };
  // The great woolly ones are heavy: when they hurry it is in slow big hops (under 5 m/s, a third
  // again at most: the others dash at 9 and more), and their glad leaps are slow bounds.
  const HEAVY: Gait = { long: 2, time: 0.42, high: 0.7 };
  const BOUND: Gait = { long: 2, time: 0.52, high: 1.25 };
  const HEAVY_MOST = 1.3;
  /** How a sheep hurries: its gait and how many times that at most. */
  const hurry = (i: number): { g: Gait | undefined; most: number } => (great(i) ? { g: HEAVY, most: HEAVY_MOST } : { g: undefined, most: 1.9 });

  const scripts = new Array<SheepScript>(sheep.length);
  const legsOf = new Map<number, Leg[]>();
  const hiddenOf = new Map<number, [number, number][]>();
  const paceOf = new Map<number, number>();
  /** The first pieces of every sheep that leaves its tray: free on it, then off onto the floor. */
  /** Where a sheep at x on the line at z jumps down to: the bare floor `toward` that side of it, unless a machine's foot is there and the other side is bare sooner. */
  const offTray = (x: number, z: number, toward: number, only = false): { x: number; z: number } | null => {
    // (clear of the belts by about half its length; if there is no such room straight out either side, a
    // little along the line; and only then as near the belts as before, rather than onto one)
    const side = Math.max(0.6, pad * 1.2);
    let a: { x: number; z: number } | null = null;
    let b: { x: number; z: number } | null = null;
    for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
      a = bareSpot(bands, x + dx, z, toward, n.jumpFar, room, blocks, pad, side);
      b = bareSpot(bands, x + dx, z, -toward, n.jumpFar, room, blocks, pad, side);
      if (a || b) break;
    }
    // (then nearer the machines' feet than it would like, anywhere along there; and only then as near the belts as before)
    for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
      if (a || b) break;
      a = bareSpot(bands, x + dx, z, toward, n.jumpFar, room, blocks, pad * 0.4, 0.9);
      b = bareSpot(bands, x + dx, z, -toward, n.jumpFar, room, blocks, pad * 0.4, 0.9);
    }
    if (!a && !b) {
      a = bareSpot(bands, x, z, toward, n.jumpFar, room, blocks, pad);
      b = bareSpot(bands, x, z, -toward, n.jumpFar, room, blocks, pad);
    }
    // (not a jump through a machine: over the side of it that is clear)
    const through = (p: { x: number; z: number } | null): boolean => p !== null && blocks.some((r) => cuts({ x0: r.x0 - 0.3, x1: r.x1 + 0.3, z0: r.z0, z1: r.z1 }, { x, z }, p));
    if (only) return a;
    const ok = [a, b].filter((p) => p !== null && !through(p));
    if (ok.length === 2 && a && b) return Math.abs(a.z - z) <= Math.abs(b.z - z) + 1.5 ? a : b;
    return ok[0] ?? a ?? b;
  };
  /** Where along its line a sheep at (x, z) is out from under a machine (x; itself if it is not under one): the nearer way. */
  const outFrom = (x: number, z: number): number => {
    const under = (xx: number): boolean => blocks.some((r) => xx > r.x0 - pad && xx < r.x1 + pad && z > r.z0 && z < r.z1);
    if (!under(x)) return x;
    for (let d = 0.25; d < 12; d += 0.25) {
      if (!under(x - d) && x - d > room.x0) return x - d;
      if (!under(x + d) && x + d < room.x1) return x + d;
    }
    return x;
  };
  /** A sheep under a machine as it goes to jump off its line: along its belt out from under it first (its jump then from there, that much later). Where it is then. */
  const getOut = (i: number, legs: Leg[]): Pt3 => {
    const s = sheep[i];
    const here = endOf(legs).to;
    const x = s.lineZ === null ? here.x : outFrom(here.x, s.lineZ);
    if (Math.abs(x - here.x) < 1e-6) return here;
    // (not onto the tray of one that has not gone yet: it waits until that one is off)
    let at = Math.max(endOf(legs).t1, jumpAt[i]);
    for (const j of ids) if (j !== i && sheep[j].lineZ === s.lineZ && sheep[j].strap && Math.abs(sheep[j].x - x) < 2.6 && Number.isFinite(jumpAt[j]) && jumpAt[j] < 9) at = Math.max(at, jumpAt[j] + 0.45);
    endOf(legs).t1 = at;
    legs.push(hops([here, { x, z: here.z }], at, 1, TROT));
    jumpAt[i] = endOf(legs).t1;
    return endOf(legs).to;
  };
  const begin = (i: number, toward: number | { x: number; z: number } | null): Leg[] => {
    const s = sheep[i];
    pad = padOf(i);
    const start: Pt3 = { x: s.x, y: s.y, z: s.z };
    const legs: Leg[] = [{ kind: 'still', t0: freeAt[i], t1: jumpAt[i], from: start, to: start, face: s.heading, style: (['look', 'shake', 'look'] as const)[Math.floor(rnd() * 3)] }];
    if (toward !== null) {
      const from = getOut(i, legs);
      const x = from.x;
      const spot =
        typeof toward !== 'number'
          ? toward
          : s.lineZ === null
            ? { x: s.x + n.jumpFar + rnd() * 1.5, z: s.z + (rnd() - 0.5) * 1.5 }
            : offTray(x + (rnd() - 0.5) * 1.6, s.lineZ, !playing && s.lineZ === frontLine && lines.length > 1 ? -1 : toward, !playing && s.lineZ === frontLine && lines.length > 1) ?? { x, z: s.z - n.jumpFar * 1.6 };
      // (straight off a line it lands turned part of the way back to how it stood on its tray: across the strip
      // of floor between two belts it is as long as the strip is wide, and its tail would be in the belt)
      const to = onFloor(bands, spot);
      const dir = faceTo(from, to);
      const turned = typeof toward === 'number' && s.lineZ !== null ? dir + (Math.sin(s.heading - dir) >= 0 ? 0.95 : -0.95) : undefined;
      legs.push({ kind: 'jump', t0: jumpAt[i], t1: jumpAt[i] + n.jumpTime, from, to, high: n.jumpHigh * between(0.8, 1.2), face: turned });
    }
    legsOf.set(i, legs);
    return legs;
  };
  const inRoom = (p: { x: number; z: number }, r: Room): { x: number; z: number } => ({ x: Math.max(r.x0, Math.min(r.x1, p.x)), z: Math.max(r.z0, Math.min(r.z1, p.z)) });
  /** Is `p` at least `least` m from everywhere a sheep planned so far stops on the floor for a while (not `but`'s own stops)? */
  const apart = (p: { x: number; z: number }, least: number, but = -1): boolean => {
    for (const [id, legs] of legsOf) {
      if (id === but) continue;
      for (const l of legs) if ((l.kind === 'still' || l.kind === 'chew' || l.kind === 'strike') && l.t1 - l.t0 > 0.4 && l.from.y < 0.3 && dist(l.from, p) < least) return false;
    }
    return true;
  };
  /** The first of up to `tries` spots `make` gives that is `least` m from where the others stop (the last one made if none is). */
  const lonely = (make: () => { x: number; z: number }, least: number, but = -1, tries = 8): { x: number; z: number } => {
    let q = make();
    for (let a = 1; a < tries && !apart(q, least, but); a++) q = make();
    return q;
  };

  // ----- two bounce on the canning machine: by turns, a can out of it at every other landing
  if (canner) {
    const landings: { at: number; who: number }[] = [];
    bounceOnes.forEach((i, k) => {
      // down off its tray, round to the machine's front, a moment low and ready, and up onto its top
      const legs = begin(i, 1);
      const top: Pt3 = { x: canner.x + (k === 0 ? -2 : 2), y: canner.top, z: canner.z + (k === 0 ? 0.3 : -0.3) };
      const via = world.via;
      if (via) {
        // (the rollers and the belts beside them are a wall across the floor: it gets ready before them, leaps
        // up onto their top, a moment there as they give under it, and on over to the machine's top; the
        // second a little behind the first, so never both up there at once)
        const stone: Pt3 = { x: via.x + (k === 0 ? 0.3 : -0.3), y: via.y, z: via.z };
        const foot = clear({ x: via.x - 3.8 - k * 4, z: (cannerLine ?? canner.z) + 5.45 });
        const up1 = 0.6;
        const dwell = 0.35;
        const up2 = Math.max(0.6, dist(stone, top) / 9);
        goBy(legs, foot, n.bounceAt + k * (n.bounceEvery / 2) - up1 - dwell - up2 - 0.25, 1, hurry(i).most, hurry(i).g);
        let first = n.bounceAt + k * (n.bounceEvery / 2);
        while (first < endOf(legs).t1 + up1 + dwell + up2 + 0.12) first += n.bounceEvery;
        stand(legs, first - up2 - dwell - up1, 'ready', { face: faceTo(foot, stone) });
        jumpTo(legs, stone, up1, 1.2);
        steps.push(endOf(legs).t1);
        stand(legs, first - up2, 'ready', { face: faceTo(stone, top) });
        jumpTo(legs, top, up2, 1.5);
        const hits: number[] = [];
        for (let t = first; t <= n.bounceUntil; t += n.bounceEvery) hits.push(t);
        for (const h of hits) landings.push({ at: h, who: k });
        legs.push({ kind: 'bounce', t0: first, t1: FOREVER, from: top, to: top, high: n.bounceHigh * (k === 0 ? 1 : 0.85), hits, face: k === 0 ? 0.5 : -0.4 });
        return;
      }
      const foot = { x: top.x + (k === 0 ? -0.6 : 0.6), z: canner.z + 5.4 };
      goBy(legs, foot, n.bounceAt + k * (n.bounceEvery / 2) - 0.85, 1, hurry(i).most, hurry(i).g);
      const up = 0.6;
      // (each lands again every bounceEvery s; the second half of that after the first, whenever it gets there)
      let first = n.bounceAt + k * (n.bounceEvery / 2);
      while (first < endOf(legs).t1 + up + 0.12) first += n.bounceEvery;
      stand(legs, first - up, 'ready', { face: faceTo(foot, top) });
      jumpTo(legs, top, up, 2.4);
      const hits: number[] = [];
      for (let t = first; t <= n.bounceUntil; t += n.bounceEvery) hits.push(t);
      for (const h of hits) landings.push({ at: h, who: k });
      legs.push({ kind: 'bounce', t0: first, t1: FOREVER, from: top, to: top, high: n.bounceHigh * (k === 0 ? 1 : 0.85), hits, face: k === 0 ? 0.5 : -0.4 });
    });
    landings.sort((a, b) => a.at - b.at);
    for (const l of landings) thumps.push(l.at);
  }
  // (out of its top like a cork at every landing after the first; where each comes down is settled last of
  // all, when it is known where every sheep is: see `pops` below)

  // ----- three kick a can about the front of the floor
  if (ballFrom && ballOnes.length >= 2) {
    // (with none in the store it is one the front line's canning machine lets out: not there to be seen before)
    const track: CanTrack = { kind: ball ? 'ball' : 'pop', size: n.ballSize, segs: [] };
    const ballIndex = cans.length;
    cans.push(track);
    const mid = (pitch.z0 + pitch.z1) / 2;
    playing = true;
    // The game: the can goes to and fro along one lane of the pitch between two ends. At each end one
    // of them plays: it stands beyond where the can comes to rest and sends it back, so it never rolls
    // through anybody. The others (the great woolly ones: they are slow) stand back, one behind each
    // end, a good way out: they watch it go, hop when their end sends it, and the one at the left-hand
    // end has what gets past the one before it.
    const lane = mid + 0.1;
    const waitZ = pitch.z0 + 0.25;
    // (how far back from the can a player stands to charge `charge` m and meet it with its head, not through it)
    const meet = (i: number, charge: number, slack = 0.1): number => sheep[i].size / 2 + CAN_R * n.ballSize + charge + slack;
    const first = ballOnes[0];
    // (the front shoulder of a canning machine, in front of the row of its chimneys)
    const r = fc ? fc.deep / 2 : 0;
    const shoulder = (c: { x: number; z: number; top: number }): Pt3 => ({ x: c.x + 0.35, y: c.top - (r - Math.sqrt(Math.max(0, r * r - 1.3 * 1.3))), z: c.z + 1.3 });
    // (with no can in the store and the first of them on a line further back, beside its own line's canning
    // machine: that is the one that lets a can out, in a great arc right over the floor to the pitch's far
    // end, where the others are by then; it comes after it and takes the near end)
    const ownZ = sheep[first].lineZ;
    const ownCanner = !ball && fc && ownZ !== null && frontLine !== undefined && ownZ !== frontLine ? { x: fc.x, z: ownZ + (fc.z - frontLine), top: fc.top } : null;
    const own = ownCanner;
    const from0: Pt3 = own ? { x: own.x + 2.6, y: own.top + 0.5, z: own.z } : ballFrom;
    const endR = { x: Math.min(pitch.x1 - 8.5, ballFrom.x - (ball ? 11 : 7)), z: lane };
    const endL = { x: Math.max(pitch.x0 + 9.5, endR.x - 10.5), z: lane };
    // (it is sent out to one end: its last hop of 2.4 m ends there)
    const end0 = own ? endL : endR;
    const toward = { x: end0.x + ((from0.x - end0.x) / Math.max(1e-6, dist(from0, end0))) * 2.4, z: end0.z + ((from0.z - end0.z) / Math.max(1e-6, dist(from0, end0))) * 2.4 };
    const aim0 = faceTo(from0, toward);
    const by = { x: from0.x - Math.sin(aim0) * meet(first, 0.7, -0.25), y: from0.y, z: from0.z - Math.cos(aim0) * meet(first, 0.7, -0.25) };
    const edge: Pt3 | null = own ? shoulder(own) : fc ? shoulder(fc) : null;
    // (the first of them is up there in one leap off its tray if that is beside it; else it comes round by the pitch)
    const direct = own ? dist(sheep[first], shoulder(own)) < 7 : sheep[first].lineZ === frontLine && (!edge || dist(sheep[first], edge) < 7);
    // (the first of them plays the right-hand end; of the rest the quickest of the front line plays the left-hand
    // one; the others stand back, each behind the end nearer where it stands, so none goes through the game to its place)
    // (the rest all to the left-hand end, in the order they stand along the line, so none has to pass another or
    // the first of them: the right-most plays that end, the next stands back behind it, a third further back still)
    const restIds = ballOnes.slice(1).sort((a, b) => sheep[a].x - sheep[b].x);
    const playLId = restIds[restIds.length - 1];
    const keepLId = restIds.length >= 2 ? restIds[restIds.length - 2] : -1;
    const fanId = restIds.length >= 3 ? restIds[restIds.length - 3] : -1;
    const keepRId = -1;
    // (those of the front line come down in the lane beside the can's, on their own side of where it first
    // comes down, and a good body from one another)
    const downX = new Map<number, number>();
    let lastX = endR.x - 0.4;
    for (const i of [...restIds].reverse()) {
      lastX = Math.min(sheep[i].x + (rnd() - 0.5) * 0.8, lastX - 3.6);
      downX.set(i, lastX);
    }
    const players = ballOnes.map((i, k) => {
      const s = sheep[i];
      let down: number | { x: number; z: number } = 1;
      if (s.lineZ === frontLine && k > 0) down = inRoom({ x: downX.get(i) ?? s.x, z: waitZ }, pitch);
      const legs = begin(i, k === 0 && direct ? null : down);
      return { i, legs };
    });
    // the first of them into the store beside it, and with its nose under it: out over the store's side onto the pitch;
    // or, no can there, up onto the canning machine, which gives under it and lets one out
    const p0 = players[0];
    let kick0 = n.ballAt;
    {
      const legs = p0.legs;
      const s = sheep[p0.i];
      let off = Math.max((popAt[p0.i] ?? 0) + 0.12, Math.min(jumpAt[p0.i], n.ballAt - 1.15));
      if (direct) {
        jumpAt[p0.i] = off;
        endOf(legs).t1 = off;
      } else {
        pad = padOf(p0.i);
        // (before the machine it leaps onto: on the pitch, or on the bare floor before its own line's)
        const foot = clear({ x: (edge ?? by).x + 0.2, z: own ? own.z + r + 2.7 : pitch.z0 + 0.7 });
        goBy(legs, foot, n.ballAt - 1.5, 1, hurry(p0.i).most, hurry(p0.i).g);
        off = Math.max(n.ballAt - 1.15, endOf(legs).t1 + 0.3);
        stand(legs, off, 'ready', { face: faceTo(foot, edge ?? by) });
      }
      kick0 = off + 1.15;
      // (over the canning machine at the line's end, not through it: onto its front shoulder, and from
      // there down into the store; both arcs high enough to clear it)
      const up: Pt3 = edge ?? onFloor(bands, { x: (s.x + by.x) / 2, z: (s.z + by.z) / 2 + 1.5 });
      legs.push({ kind: 'jump', t0: off, t1: off + 0.4, from: endOf(legs).to, to: up, high: edge ? 2.2 : 1 });
      if (ball) {
        legs.push({ kind: 'jump', t0: off + 0.4, t1: off + 0.85, from: up, to: by, high: edge ? 2.2 : 1.6, face: aim0 });
        legs.push({ kind: 'strike', t0: off + 0.85, t1: kick0 + 0.45, from: by, to: by, face: aim0, hits: [kick0], back: 0.5, charge: 0.7 });
      } else {
        // (it lands, the machine gives, and a moment later the can is out of its top: a start, and its eyes after it)
        kick0 = off + 0.4 + 0.15;
        stand(legs, kick0 + 0.5, 'look', { face: aim0, starts: [kick0 + 0.02], watch: ballIndex });
      }
    }
    // (a lob: through the air and one hop on; a pass: rolled along the floor, slowing)
    let sent = kick0;
    const lob = (from: Pt3, to: { x: number; z: number }, t0: number, high: number): { at: number; end: Pt3 } => {
      sent = t0;
      const land = onFloor(bands, to);
      const d = dist(from, land);
      const fly = 0.45 + d / 24;
      const dir = { x: (land.x - from.x) / Math.max(1e-6, d), z: (land.z - from.z) / Math.max(1e-6, d) };
      const hop = onFloor(bands, inRoom({ x: land.x + dir.x * 2.4, z: land.z + dir.z * 2.4 }, pitch));
      track.segs.push({ t0, t1: t0 + fly, from, to: land, high, roll: false });
      track.segs.push({ t0: t0 + fly, t1: t0 + fly + 0.34, from: land, to: hop, high: high * 0.3, roll: false });
      return { at: t0 + fly + 0.34, end: hop };
    };
    const roll = (from: Pt3, to: { x: number; z: number }, t0: number): { at: number; end: Pt3 } => {
      sent = t0;
      const end = onFloor(bands, to);
      const t1 = t0 + dist(from, end) / n.ballSpeed;
      track.segs.push({ t0, t1, from, to: end, high: 0, roll: true });
      return { at: t1, end };
    };
    // (the first of them plays the right-hand end; of the rest the quickest plays the left-hand one; the
    // others stand back, the first of those behind the left-hand end)
    // (each to the end nearer where it stands, so none goes through the game to its place)
    const playL = players.find((q) => q.i === playLId) ?? players[1];
    const teams = { R: p0, L: playL };
    const keeper: { R: (typeof p0) | null; L: (typeof p0) | null } = { L: players.find((q) => q.i === keepLId) ?? null, R: players.find((q) => q.i === keepRId) ?? null };
    const fan = players.find((q) => q.i === fanId) ?? null;
    const out = (side: 'R' | 'L'): number => (side === 'R' ? 1 : -1);
    const endOfSide = (side: 'R' | 'L'): { x: number; z: number } => (side === 'R' ? endR : endL);
    /** How far past the one that leaps over it a missed can rolls on, metres. */
    const PAST = 7.4;
    /** Where the one that plays an end stands ready, and where the one behind it stands (far enough out for a missed can to come to rest before its nose). */
    const readyAt = (side: 'R' | 'L', i: number): { x: number; z: number } => ({ x: endOfSide(side).x + out(side) * meet(i, 1.6), z: lane });
    const backAt = (side: 'R' | 'L', i: number): { x: number; z: number } => inRoom({ x: endOfSide(side).x + out(side) * (side === 'L' ? PAST + meet(i, 0.7) : meet(i, 1.6) + 6.2), z: lane - (great(i) ? 0.6 : 0) }, { ...pitch, x1: pitch.x1 + 2.3 });
    // (out of the store high over the canning machine's end; out of the machine's own top not so high)
    let now = lob(from0, toward, kick0, ball ? 5.5 : own ? 7 : 3.2);
    // the others down on the pitch and out to their places, turned to where it will come from, low and ready
    // (one that has to go by where it first comes down watches it down first)
    /** To its place; not before `after`. When it sets off. */
    const place = (q: typeof p0, to: { x: number; z: number }, side: 'R' | 'L', after: number, wait: boolean): number => {
      const here = endOf(q.legs).to;
      const passes = (here.x - (end0.x + out(side) * 3.2)) * (to.x - (end0.x + out(side) * 3.2)) < 0 || (here.x - (end0.x - out(side) * 3.2)) * (to.x - (end0.x - out(side) * 3.2)) < 0;
      stand(q.legs, Math.max(after, wait || (passes && endOf(q.legs).t1 + 1.2 > now.at - 1) ? Math.max(endOf(q.legs).t1 + 0.1, now.at + (wait ? 1.1 : -0.1)) : endOf(q.legs).t1 + 0.01 + between(0.1, 0.4)), 'look', { watch: ballIndex });
      const off = endOf(q.legs).t1;
      // (along the lane beside the can's, where they came down in the order they go, and into its place only there)
      pad = padOf(q.i);
      goBy(q.legs, { x: to.x, z: waitZ }, kick0 + 1, 1, hurry(q.i).most, hurry(q.i).g);
      goBy(q.legs, to, kick0 + 1.2, 1, hurry(q.i).most, hurry(q.i).g);
      stand(q.legs, endOf(q.legs).t1 + 0.01, 'look', { face: (-out(side) * Math.PI) / 2 });
      return off;
    };
    // (the one that goes furthest first, with a start on the one behind it: more of one if it is a slow great one;
    // the one behind the right-hand end only when the can is down and the first of them has gone by)
    // (the one that plays sets off so that, as it gets to its place, the one going on beyond it is a good body past it)
    /** When `q` may set off for `to` behind `before`, which set off at `went` from x `from`. */
    const behind = (q: typeof p0, to: { x: number; z: number }, before: typeof p0, from: number, went: number): number => went + (from - to.x + 3.6) / speedOf(hurry(before.i).most, hurry(before.i).g) - Math.abs(endOf(q.legs).to.x - to.x) / speedOf(hurry(q.i).most, hurry(q.i).g);
    let last: { q: typeof p0; from: number; went: number } | null = null;
    if (fan) {
      // (the third: a good body further out than the one that stands back, on the floor beyond the pitch's end)
      const from = endOf(fan.legs).to.x;
      const to = { x: Math.max(room.x0 + 2, backAt('L', fan.i).x - 5.8), z: lane - (great(fan.i) ? 0.6 : 0) };
      last = { q: fan, from, went: place(fan, to, 'L', 0, false) };
    }
    if (keeper.L) {
      const from = endOf(keeper.L.legs).to.x;
      const to = backAt('L', keeper.L.i);
      last = { q: keeper.L, from, went: place(keeper.L, to, 'L', last ? behind(keeper.L, to, last.q, last.from, last.went) : 0, false) };
    }
    const mine = readyAt('L', playL.i);
    place(playL, mine, 'L', last ? behind(playL, mine, last.q, last.from, last.went) : 0, false);
    if (keeper.R) place(keeper.R, backAt('R', keeper.R.i), 'R', 0, true);
    // (the one who sent it off comes after it, out of the store or down off the machine, to beyond where it comes down)
    if (ball) jumpTo(p0.legs, onFloor(bands, { x: pitch.x1 + 0.3, z: pitch.z0 + 0.9 }), 0.7, 2.4);
    else if (own) {
      pad = padOf(p0.i);
      jumpTo(p0.legs, onFloor(bands, clear({ x: endOf(p0.legs).to.x + 0.6, z: own.z + r + 2.7 })), 0.55, 1.8);
      goBy(p0.legs, readyAt('R', p0.i), now.at + 0.3, 1, hurry(p0.i).most, hurry(p0.i).g);
      stand(p0.legs, endOf(p0.legs).t1 + 0.01, 'look', { face: -Math.PI / 2 });
    } else jumpTo(p0.legs, onFloor(bands, { x: endOf(p0.legs).to.x + 0.6, z: pitch.z0 + 0.9 }), 0.55, 1.8);
    let side: 'R' | 'L' = own ? 'L' : 'R';
    // (whose it is: the one that plays that end, or, when it has got past that one, the one behind it)
    let past = false;
    let sinceMiss = 0;
    for (let touch = 0; now.at < n.ballUntil && touch < 60; touch++) {
      const back = past ? keeper[side] : null;
      const p = back ?? teams[side];
      const legs = p.legs;
      const other: 'R' | 'L' = side === 'R' ? 'L' : 'R';
      // (back to the other end, a little this way or that of it each time)
      const next = { x: endOfSide(other).x + between(-0.8, 0.8), z: lane + between(-0.25, 0.25) };
      const aim = faceTo(now.end, next);
      const charge = back ? 0.7 : 1.6;
      const spot = { x: now.end.x - Math.sin(aim) * meet(p.i, charge), z: now.end.z - Math.cos(aim) * meet(p.i, charge) };
      // (met as it gets there; if nobody can be there by then it lies there till somebody is)
      // (a start as the other end sends it: ears up, a little hop)
      stand(legs, sent + 0.08, 'ready', { watch: ballIndex, starts: [sent - 0.02] });
      // (round by the lane beside the can's when it is to be passed: never across where it lies)
      const here = endOf(legs).to;
      const round = out(side) * (here.x - now.end.x) < 0.5 ? [here, { x: here.x, z: waitZ }, { x: spot.x, z: waitZ }, spot] : [here, spot];
      const way = pathLength(round);
      if (way > 0.05) {
        const need = now.at - 0.3 - endOf(legs).t1;
        const h = hurry(p.i);
        legs.push(hops(round, endOf(legs).t1, need > 0 ? Math.min(h.most, Math.max(1, way / (need * speedOf(1, h.g)))) : h.most, h.g));
      }
      const hit = Math.max(now.at, endOf(legs).t1 + 0.28);
      // (a miss now and then, at the left-hand end where there is room behind it: it goes on under a leap)
      const miss = side === 'L' && !past && touch > 0 && sinceMiss >= 4;
      sinceMiss = miss ? 0 : sinceMiss + 1;
      if (miss) {
        // over it instead: a leap on the spot as it goes on under it, a turn after it, and aside out of
        // its way back (to the lane beside the can's); the one behind has it, or with none there it goes round after it itself
        stand(legs, hit - 0.25, 'ready', { face: aim, watch: ballIndex });
        const at = endOf(legs).to;
        legs.push({ kind: 'jump', t0: hit - 0.25, t1: hit + 0.5, from: at, to: at, high: 2.6, face: aim });
        now = roll(now.end, inRoom({ x: now.end.x - out(other) * PAST, z: now.end.z }, pitch), hit);
        stand(legs, hit + 1.1, 'spin', { face: aim });
        if (keeper[side]) {
          legs.push(hops([at, { x: at.x, z: waitZ }], endOf(legs).t1, 1, STROLL));
          stand(legs, endOf(legs).t1 + 0.01, 'look', { face: (out(side) * Math.PI) / 2, watch: ballIndex });
          past = true;
        }
        continue;
      }
      stand(legs, hit - 0.36, 'ready', { face: aim, watch: ballIndex });
      legs.push({ kind: 'strike', t0: endOf(legs).t1, t1: hit + 0.42, from: endOf(legs).to, to: endOf(legs).to, face: aim, hits: [hit], back: back ? 0.5 : 1, charge });
      now = !back && touch % 4 === 2 ? lob(now.end, { x: next.x - Math.sin(aim) * 2.4, z: next.z - Math.cos(aim) * 2.4 }, hit, between(2.4, 3.6)) : roll(now.end, next, hit);
      // (a glad hop after it; the one behind its end hops too, a moment later, heavily)
      stand(legs, hit + 0.42 + 0.4, 'bounce', { face: aim });
      if (!back) {
        // (and while it is away: its eyes after it, half a step back from where it met it, up on its toes
        // twice, and low again, so it is never just stood there)
        const at = endOf(legs).to;
        const off: Pt3 = onFloor(bands, inRoom({ x: at.x + out(side) * 0.7, z: at.z + between(-0.2, 0.2) }, { ...pitch, x1: pitch.x1 + 1.5 }));
        stand(legs, endOf(legs).t1 + between(0.15, 0.3), 'look', { face: aim, watch: ballIndex });
        legs.push({ kind: 'jump', t0: endOf(legs).t1, t1: endOf(legs).t1 + 0.24, from: at, to: off, high: 0.25, face: aim });
        stand(legs, endOf(legs).t1 + 0.42, 'bounce', { face: aim, watch: ballIndex });
      }
      for (const glad of back ? [] : [keeper[side], side === 'L' ? fan : null]) {
        if (!glad || endOf(glad.legs).t1 >= hit + 0.3) continue;
        stand(glad.legs, hit + between(0.3, 0.6), 'ready', { watch: ballIndex });
        stand(glad.legs, endOf(glad.legs).t1 + 0.55, 'bounce', { face: (-out(side) * Math.PI) / 2 });
      }
      if (back) {
        // (and the one it got past steps back into its place)
        const q = teams[side];
        stand(q.legs, hit + 0.7, 'look', { watch: ballIndex });
        go(q.legs, readyAt(side, q.i), 1, STROLL);
        past = false;
      }
      side = other;
    }
    for (const p of players) stand(p.legs, FOREVER, 'ready', { watch: ballIndex });
    playing = false;
  }

  // ----- up the chimneys: in by the door, and out of a chimney's mouth one after another
  const onRoof: Pt3[] = [];
  let lastIn = -1;
  chimneyOnes.forEach((i, k) => {
    // (one long jump off its tray to before the door: its nose short of the wall and the step it stands on;
    // from further off it comes down behind its line and along the floor to the door)
    const legs = begin(i, doorNear(i) ? null : sheep[i].lineZ === backLine ? 1 : -1);
    const c = world.chimneys[k % world.chimneys.length];
    const s = sheep[i];
    // (side by side in a row before it, each its own place: in at the door one after another from there)
    const door = { x: world.door.x - 0.4 - k * 1.6, z: world.door.z + (world.row.step ?? 0) + s.size / 2 + 0.15 };
    if (doorNear(i)) {
      const off = getOut(i, legs);
      legs.push({ kind: 'jump', t0: jumpAt[i], t1: jumpAt[i] + n.jumpTime, from: off, to: onFloor(bands, door), high: n.jumpHigh });
    } else {
      // (along the floor it came down on to before its place, and straight over the back line's belt to it)
      const from = endOf(legs).to;
      let over = door.x;
      if (from.z > (backLine ?? from.z)) {
        const onTrays = ids.filter((j) => j !== i && sheep[j].lineZ === backLine && sheep[j].strap).map((j) => sheep[j].x);
        for (const d of [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2, -1.6, 1.6, -2, 2]) {
          if (onTrays.every((x) => Math.abs(x - (door.x + d)) > 1.7)) {
            over = door.x + d;
            break;
          }
        }
      }
      legs.push(hops([from, { x: over, z: from.z }, { x: over, z: door.z }, door], endOf(legs).t1, great(i) ? HEAVY_MOST : 1.4, hurry(i).g));
    }
    const inT = Math.max(endOf(legs).t1 + rnd() * 0.2, lastIn + 0.32);
    lastIn = inT;
    // (turned a little along the wall to the door, so that it is not only their backs that are seen)
    stand(legs, inT, 'look', { face: Math.PI - 0.55 });
    const inside = world.door.z - 0.8;
    legs.push({ kind: 'jump', t0: inT, t1: inT + 0.3, from: endOf(legs).to, to: { x: world.door.x, y: 0, z: inside }, high: 0.4 });
    const popT = Math.max(inT + 0.5, n.chimneyFirst + k * n.chimneyEvery);
    // (gone in as its nose comes to the door, not halfway through the wall)
    hiddenOf.set(i, [[inT + 0.3 * Math.max(0, Math.min(1, (door.z - s.size / 2 - world.door.z) / (door.z - inside))), popT]]);
    // (held inside until its moment, at the chimney's foot)
    const mouth: Pt3 = { x: c.x, y: c.y, z: c.z };
    legs.push({ kind: 'still', t0: inT + 0.3, t1: popT, from: mouth, to: mouth, face: 0 });
    legs.push({ kind: 'popout', t0: popT, t1: popT + 0.7, from: mouth, to: mouth, high: k < world.chimneys.length ? n.chimneyPopHigh : n.chimneyNextHigh, face: 0 });
    const sat = popT + 0.7;
    const next = n.chimneyFirst + (k + world.chimneys.length) * n.chimneyEvery;
    if (k + world.chimneys.length < chimneyOnes.length) {
      // the first out sits until the next comes up under it, then hops onto the roof beside it to make room
      // (on a bare bit of a roof: not into what stands up there, nor sunk in a higher roof)
      const want = { x: c.x + (k % 2 === 1 ? -2 : 2), z: world.row.back + 1.6 };
      const roof: Pt3 = (world.roofs && roofSpot(world.roofs, world.roofThings ?? [], want, c, sheep[i].size, onRoof)) || { ...want, y: world.row.high + 0.3 };
      onRoof.push(roof);
      legs.push({ kind: 'sit', t0: sat, t1: Math.max(sat, next - 0.45), from: mouth, to: mouth, face: 0 });
      jumpTo(legs, roof, 0.45, 0.8);
      legs.push({ kind: 'still', t0: endOf(legs).t1, t1: FOREVER, from: roof, to: roof, face: 0, style: 'perched' });
    } else legs.push({ kind: 'sit', t0: sat, t1: FOREVER, from: mouth, to: mouth, face: 0 });
  });

  // ----- a belt chewed through: down along its near edge, a bite each, it gives, they start back, and off through the gap
  if (chew) {
    // (each to the place along it nearest where it stands: left to right as they stand)
    const inOrder = [...chewOnes].sort((a, b) => sheep[a].x - sheep[b].x);
    const wideOf = (i: number): number => (great(i) ? 3.5 : 1.7);
    const outAt = inOrder.map((i, k) => inOrder.slice(0, k).reduce((sum, j) => sum + wideOf(j), 0) + wideOf(i) / 2);
    const outWide = inOrder.reduce((sum, j) => sum + wideOf(j), 0);
    inOrder.forEach((i, k) => {
      const s = sheep[i];
      const x = chew.x0 + ((k + 0.5) / Math.max(1, chewOnes.length)) * (chew.x1 - chew.x0);
      const edge = { x, z: chew.z + 2.2 + 0.9 };
      const land = onFloor(bands, edge);
      // (one jump off its tray if that is beside its place; from further off down onto the floor and along it)
      const near = chewNear(i) && Math.hypot(s.x - edge.x, s.z - edge.z) < 6;
      const legs = begin(i, near ? null : 1);
      if (near) legs.push({ kind: 'jump', t0: jumpAt[i], t1: jumpAt[i] + n.jumpTime, from: { x: s.x, y: s.y, z: s.z }, to: land, high: 0.6 });
      else legs.push(hops([endOf(legs).to, edge], endOf(legs).t1, 1.5));
      const bite = Math.max([n.chewBite1, n.chewBite2, n.chewBite3, n.chewBite4][k % 4], endOf(legs).t1 + 0.2);
      // (one that is not there in time for a bite stands and looks on as it gives)
      if (bite < n.chewBreak - 0.1) legs.push({ kind: 'chew', t0: endOf(legs).t1, t1: n.chewBreak, from: land, to: land, face: Math.PI, hits: [bite] });
      else stand(legs, Math.max(n.chewBreak, endOf(legs).t1 + 0.1), 'look', { face: Math.PI });
      // started back 1.5 m, a look at one another
      const back = onFloor(bands, { x, z: edge.z + 1.5 });
      legs.push({ kind: 'jump', t0: endOf(legs).t1, t1: endOf(legs).t1 + 0.35, from: land, to: back, high: 0.9, face: Math.PI });
      stand(legs, n.chewBreak + 0.75 + k * 0.28, 'look', { face: Math.PI + (k % 2 === 0 ? 0.5 : -0.5) });
      // through the gap they made, one after another, and away over the floor behind it
      const gap = { x: (chew.x0 + chew.x1) / 2 + (k - 1.5) * 0.5, z: chew.z };
      go(legs, { x: gap.x, z: chew.z + 2.6 }, 1, TROT);
      // (spread out on the floor behind it, side by side in two rows: not in one another)
      // (each as far along as the ones before it are wide: a great ball of wool takes the room of two)
      legs.push(hops([endOf(legs).to, { x: (chew.x0 + chew.x1) / 2 - outWide / 2 + outAt[k], z: chew.z - 3.75 + (great(i) ? 0 : k % 2 === 0 ? 0.5 : -0.5) }], endOf(legs).t1, 1, great(i) ? BOUND : PRONK));
      stand(legs, endOf(legs).t1 + 0.5, 'bounce');
      stand(legs, FOREVER, 'idle');
    });
  }

  // ----- the lambs out of their trough behind the one that calls them: along the floor beside it to where
  // the line begins, and in a line right across the floor between the two front belts, through all that
  // is going on, to the road and away
  if (lane) {
    const out = lane.out;
    const corner = out[0];
    const callAt = { x: corner.x + 2.2, z: corner.z };
    // (it calls once it is there: at leadAt, or as soon after as it can be)
    let called = n.leadAt;
    for (const i of leadOnes) {
      const legs = begin(i, -1);
      goBy(legs, callAt, n.leadAt - 0.1, 1, 1.6);
      called = Math.max(n.leadAt, endOf(legs).t1 + 0.05);
      stand(legs, called + 0.85, 'call', { face: -Math.PI / 2 });
      stand(legs, called + 1.2, 'look', { face: -Math.PI / 2 - 0.6 });
      legs.push(hops([endOf(legs).to, ...out.slice(1)], endOf(legs).t1, 1, STROLL));
      stand(legs, FOREVER, 'look');
    }
    // (the nearest to where the line begins first)
    const order = [...lambs].sort((a, b) => Math.abs(sheep[a].z - corner.z) - Math.abs(sheep[b].z - corner.z));
    // All at the leader's own pace, each with its own place in the line: a lamb sets out when the place
    // behind the one before it comes by where it joins (a body and a bit behind it), so none walks in another.
    const speed = STROLL.long / STROLL.time;
    const pace = speed / (LAMB.long / LAMB.time);
    interface Walk {
      i: number;
      /** What it does before it sets out (the last of these is stretched until it does), and how long its jump down takes. */
      wait: Leg;
      jump: Leg | null;
      way: { x: number; z: number }[];
      /** When it could set out along `way` at the soonest; and when, setting out then, it would have gone by where the line begins. */
      at: number;
      phase: number;
    }
    const walks: Walk[] = [];
    let turn = 0;
    /** How far along the line's first stretch (from where it begins) a point is. */
    const along = (q: { x: number; z: number }): number => Math.hypot(q.x - corner.x, q.z - corner.z);
    order.forEach((i) => {
      if (acts[i] === 'pile') return;
      // (its turn out of the trough: only those in it take one)
      const k = sheep[i].lineZ === null && sheep[i].spitAt === undefined ? turn++ : 0;
      const s = sheep[i];
      pad = padOf(i);
      const start: Pt3 = { x: s.x, y: s.y, z: s.z };
      const legs: Leg[] = [];
      legsOf.set(i, legs);
      let at = Math.max(freeAt[i], called + 0.6 + k * n.lambEvery);
      let wait: Leg;
      let jump: Leg | null = null;
      let way: { x: number; z: number }[];
      // (which point of its way is on the line: from there on it is in it)
      let joins: number;
      if (s.spitAt !== undefined && s.spitTo) {
        // spat out of the cloning machine: flung in a high arc onto the floor, a tumble, a shake, and after the others
        const land = onFloor(bands, s.spitTo);
        legs.push({ kind: 'jump', t0: s.spitAt, t1: s.spitAt + 0.7, from: start, to: land, high: 3 });
        legs.push({ kind: 'still', t0: s.spitAt + 0.7, t1: s.spitAt + 1.2, from: land, to: land, face: faceTo(start, land), style: 'tumble' });
        legs.push({ kind: 'still', t0: s.spitAt + 1.2, t1: s.spitAt + 1.6, from: land, to: land, face: faceTo(start, land), style: 'shake' });
        at = Math.max(at, s.spitAt + 1.6);
        wait = { kind: 'still', t0: s.spitAt + 1.6, t1: at, from: land, to: land, face: faceTo(start, land), style: 'look' };
        way = [land, { x: lane.x + (rnd() - 0.5) * 0.6, z: land.z + 2.5 }, ...out];
        joins = 2;
      } else if (s.lineZ !== null) {
        // a lamb still in its tray: free with the rest, it waits for the call, then down and into the line
        // (from the front line straight into it; from the others round by the trough)
        const front = s.lineZ > corner.z;
        const land = onFloor(bands, bareSpot(bands, s.x, s.lineZ, front ? -1 : 1, n.jumpFar, room, blocks, pad, pad * 1.2) ?? bareSpot(bands, s.x, s.lineZ, front ? 1 : -1, n.jumpFar, room, blocks, pad, pad * 1.2) ?? { x: s.x, z: s.z + n.jumpFar });
        at = Math.max(jumpAt[i], called + 0.8 + rnd() * 0.8);
        wait = { kind: 'still', t0: freeAt[i], t1: at, from: start, to: start, face: s.heading, style: 'look', starts: [called + 0.15 + rnd() * 0.3] };
        jump = { kind: 'jump', t0: at, t1: at + n.jumpTime, from: start, to: land, high: n.jumpHigh };
        // (straight down the floor into the line: it goes by in front of every line)
        way = front ? [land, { x: land.x + 2.5, z: corner.z }, ...out.slice(1)] : [land, { x: land.x, z: corner.z }, ...out.slice(1)];
        joins = 1;
      } else {
        // its head up over the trough's side at the call, then out onto the floor beside it and into the line
        wait = { kind: 'still', t0: freeAt[i], t1: at, from: start, to: start, face: Math.PI / 2, style: 'look', starts: [called + 0.15 + rnd() * 0.3] };
        const beside = onFloor(bands, { x: lane.x + (rnd() - 0.5) * 0.5, z: s.z + (s.z < corner.z ? 0.6 : -0.6) });
        jump = { kind: 'jump', t0: at, t1: at + 0.42, from: start, to: beside, high: 1.9 };
        way = [beside, ...out];
        joins = 1;
      }
      const sets = at + (jump ? jump.t1 - jump.t0 : 0);
      walks.push({ i, wait, jump, way, at, phase: sets + pathLength(around(blocks, way.slice(0, joins + 1), pad, inside)) / speed - along(way[joins]) / speed });
    });
    // (the leader is the head of the line: the first lamb a good way behind it)
    let before = leadOnes.length > 0 ? { phase: called + 1.2 - 2.2 / speed, long: sheep[leadOnes[0]].size + 0.6 } : null;
    for (const w of [...walks].sort((a, b) => a.phase - b.phase)) {
      const s = sheep[w.i];
      const late = before ? Math.max(0, before.phase + (before.long / 2 + s.size / 2 + 0.3) / speed - w.phase) : 0;
      before = { phase: w.phase + late, long: s.size };
      const legs = legsOf.get(w.i) as Leg[];
      w.wait.t1 += late;
      if (w.wait.t1 > w.wait.t0 + 1e-6) legs.push(w.wait);
      if (w.jump) legs.push({ ...w.jump, t0: w.jump.t0 + late, t1: w.jump.t1 + late });
      pad = padOf(w.i);
      legs.push(hops(w.way, w.at + late + (w.jump ? w.jump.t1 - w.jump.t0 : 0), pace, LAMB));
      stand(legs, FOREVER, 'look');
      jumpAt[w.i] = w.at + late;
    }
  }

  // ----- under a spray that foams over: it comes up in froth where it stands, shakes, and is a great ball
  // of wool; a proud hop, down off its tray, and away in great leaps
  const foamOf = new Map<number, { from: number; time: number }>();
  foamOnes.forEach((i, k) => {
    const legs = begin(i, null);
    const from = Math.max(n.foamAt + k * 0.9, freeAt[i] + 0.8);
    foamOf.set(i, { from, time: n.foamTime });
    endOf(legs).t1 = from + n.foamTime;
    endOf(legs).style = 'shake';
    stand(legs, endOf(legs).t1 + 0.9, 'call');
    const s = sheep[i];
    jumpAt[i] = endOf(legs).t1;
    // (from under the spray it came up under: along its belt out from under it first)
    const off = getOut(i, legs);
    // (off behind its line: in front of it is the game with the can)
    legs.push({ kind: 'jump', t0: jumpAt[i], t1: jumpAt[i] + n.jumpTime, from: off, to: onFloor(bands, offTray(off.x, s.lineZ ?? s.z, -1) ?? { x: off.x, z: s.z + n.jumpFar }), high: n.jumpHigh * 1.3 });
    for (let j = 0; j < 3; j++) {
      const here = endOf(legs).to;
      // (a great ball of wool now: slow bounds, a look about between them)
      go(legs, lonely(() => clear(inRoom({ x: here.x + between(5, 10), z: here.z + between(-4, 5) }, room)), 3.4, i), 1, BOUND);
      stand(legs, endOf(legs).t1 + between(0.5, 0.9), j % 2 === 0 ? 'look' : 'shake');
    }
    stand(legs, FOREVER, 'idle');
  });

  // ----- a few lambs out of their trays into a huddle on the floor, asleep in a heap
  if (pileOnes.length > 0 && lines.length >= 3) {
    const heap = { x: Math.min(...pileOnes.map((i) => sheep[i].x)) + 3.5, z: (lines[1] + lines[2]) / 2 };
    pileOnes.forEach((i, k) => {
      const legs = begin(i, sheep[i].lineZ === lines[1] ? 1 : -1);
      const a = (k / Math.max(1, pileOnes.length)) * Math.PI * 2;
      const r = k === 0 ? 0 : 1.15;
      go(legs, { x: heap.x + Math.sin(a) * r * 1.3, z: heap.z + Math.cos(a) * r }, 1, LAMB);
      stand(legs, endOf(legs).t1 + 0.3 + k * 0.12, 'look', { face: faceTo(endOf(legs).to, heap) + 0.4 });
      stand(legs, FOREVER, 'nap', { face: faceTo(endOf(legs).to, heap) + 0.4 });
    });
  }

  // ----- a can on its head: to the cans waiting by the store, a sniff, its head in one, and then it cannot
  // get it off: back, round, and off along the floor weaving, with stops to shake at it
  {
    for (const i of hatOnes) {
      const own = sheep[i].lineZ ?? 0;
      // (the can: one waiting by the store; or, none there, the last one its own line's canning machine
      // lets out as the line stops: out of its top, a hop, and a little roll to lie on the bare floor before it)
      let lies: Pt3;
      const segs: CanSeg[] = [];
      if (hat) lies = hat;
      else {
        const spot = hatSpot(own);
        if (!spot || !canner) continue;
        pad = padOf(i);
        lies = onFloor(bands, clear(spot));
        const from: Pt3 = { x: canner.x - 4.1, y: canner.top + 0.8, z: own };
        const far = Math.max(1e-6, dist(from, lies));
        const back = (m: number): Pt3 => onFloor(bands, { x: lies.x - ((lies.x - from.x) / far) * m, z: lies.z - ((lies.z - from.z) / far) * m });
        // (just as the line comes to a stop, before the first strap goes)
        const t0 = Math.max(0.4, n.popAt - 0.2);
        segs.push({ t0, t1: t0 + 0.8, from, to: back(1.7), high: 2.4, roll: false });
        segs.push({ t0: t0 + 0.8, t1: t0 + 1.1, from: back(1.7), to: back(0.7), high: 0.7, roll: false });
        segs.push({ t0: t0 + 1.1, t1: t0 + 1.6, from: back(0.7), to: lies, high: 0, roll: true });
      }
      // (straight off its tray to beside the can when that is near; else down and over the floor to it)
      pad = padOf(i);
      // (by the store it stands where it did, between the belt across and the bays: that is hard by a belt, and meant)
      const beside = hat ? { x: lies.x - 2.1, z: lies.z + 0.2 } : clear({ x: lies.x - 2.1, z: lies.z + 0.2 });
      const legs = begin(i, !hat && dist(sheep[i], beside) < 7.5 ? beside : sheep[i].lineZ !== null && sheep[i].lineZ > lies.z ? -1 : 1);
      if (dist(endOf(legs).to, beside) > 0.05) legs.push(hops([endOf(legs).to, beside], endOf(legs).t1, 1.3));
      const by = endOf(legs).to;
      const face = faceTo(by, lies);
      stand(legs, endOf(legs).t1 + 0.28, 'sniff', { face });
      const on = endOf(legs).t1 + 0.18;
      stand(legs, on + 0.2, 'dive', { face });
      cans.push({ kind: 'hat', size: 1.7, segs, stood: lies, worn: { sheep: sheep[i].id, at: on } });
      // a great start back with it: up onto the roof of the canning machine beside it (where it is seen
      // from everywhere), along the roof, off its end onto the floor before the rollers, and on along
      // the floor between the lines, weaving, brought up short now and then
      const roofZ = hat ? (lines.length >= 2 ? lines[lines.length - 2] : null) : own;
      let here: Pt3;
      if (canner && roofZ !== null && roofZ !== cannerLine) {
        // (from the store's side it lands on the roof's near end and goes all along it; from the floor before the machine, by its far end)
        const roof: Pt3 = { x: canner.x + (hat ? 2.4 : -1.2), y: canner.top, z: roofZ };
        legs.push({ kind: 'jump', t0: endOf(legs).t1, t1: endOf(legs).t1 + 0.6, from: by, to: roof, high: 2.2, face });
        stand(legs, endOf(legs).t1 + 0.7, 'spin', { face: -Math.PI / 2 });
        const end: Pt3 = { x: canner.x - (hat ? 3 : 3.6), y: canner.top, z: roofZ + 0.4 };
        // (three blind hops along it)
        for (let j = 1; j <= 3; j++) {
          const at: Pt3 = { x: roof.x + ((end.x - roof.x) * j) / 3, y: canner.top, z: roof.z + ((end.z - roof.z) * j) / 3 + (j === 2 ? 0.5 : 0) };
          jumpTo(legs, at, 0.36, 0.5, -Math.PI / 2 + (j % 2 === 0 ? 0.5 : -0.5));
        }
        stand(legs, endOf(legs).t1 + 0.5, 'dizzy', { face: -Math.PI / 2, starts: [endOf(legs).t1 + 0.02] });
        // (down on the far side of that line: the lambs' line goes by on the near side)
        here = onFloor(bands, clear(inRoom({ x: canner.x - 8.5, z: roofZ - 3.6 }, room)));
        legs.push({ kind: 'jump', t0: endOf(legs).t1, t1: endOf(legs).t1 + 0.6, from: endOf(legs).to, to: here, high: 1.2 });
      } else {
        here = onFloor(bands, clear(inRoom({ x: by.x - 6, z: by.z + 0.4 }, room)));
        legs.push({ kind: 'jump', t0: endOf(legs).t1, t1: endOf(legs).t1 + 0.6, from: by, to: here, high: 2.4, face });
      }
      stand(legs, endOf(legs).t1 + 0.6, 'shake', { face: -Math.PI / 2 });
      for (let k = 0; k < 6; k++) {
        const to = onFloor(bands, reach(here, inRoom({ x: here.x - between(5, 7), z: here.z + (k % 2 === 0 ? -1 : 1) * between(0.4, 0.9) }, room)));
        legs.push({ ...hops([here, to], endOf(legs).t1, 1, BLIND), dizzy: true });
        const until = endOf(legs).t1 + between(0.6, 0.9);
        stand(legs, until, k % 2 === 0 ? 'dizzy' : 'shake', { starts: [endOf(legs).t1 + 0.02] });
        here = to;
      }
      stand(legs, FOREVER, 'dizzy');
    }
  }

  // ----- a few want none of it: each strolls a little way off along the bare floor it came down on (not
  // across the floor: the game with the can is in the way of the corner they used to go to, and they
  // got there only after the camera had looked up), a look back at it all, round to its own way, and
  // down to watch, lying or sat, none at the same moment
  {
    const taken: { x: number; z: number }[] = [];
    leaveOnes.forEach((i, k) => {
      const legs = begin(i, k % 2 === 0 ? 1 : -1);
      stand(legs, endOf(legs).t1 + between(0.3, 0.8) + k * 0.5, k % 2 === 0 ? 'look' : 'shake');
      const here = endOf(legs).to;
      // (a spot along the same strip of floor, a body and more from the others of them and from where anybody
      // else stops, with room to lie along the belt: half its length and a bit from any machine)
      let to: { x: number; z: number } = here;
      pad = sheep[i].size * 0.5 + 0.4;
      for (let a = 0; a < 30; a++) {
        const q = reach(here, inRoom({ x: here.x + (rnd() < 0.5 ? -1 : 1) * between(3.5, 9 + a * 0.3), z: here.z }, room));
        if (dist(q, here) > 2.5 && taken.every((o) => dist(o, q) > sheep[i].size + 1.2) && apart(q, sheep[i].size + 0.4, i)) {
          to = q;
          break;
        }
      }
      pad = padOf(i);
      taken.push(to);
      if (dist(to, here) > 0.05) legs.push(hops([here, to], endOf(legs).t1, 1, k % 2 === 0 ? TROT : STROLL));
      // (a look back at the floor from there, then round to lie along the belt beside it, and down)
      stand(legs, endOf(legs).t1 + between(0.5, 1.1), 'look', { face: faceTo(to, world.look) });
      const face = (k % 2 === 0 ? 1 : -1) * (Math.PI / 2) + between(-0.25, 0.25);
      stand(legs, endOf(legs).t1 + between(0.3, 0.7), 'idle', { face });
      stand(legs, FOREVER, k % 3 === 1 ? 'nap' : 'rest', { face });
    });
  }

  // ----- nappers: one where it is, in its tray; the others down on a quiet bit of floor
  napOnes.forEach((i, k) => {
    if (k === 0) {
      const legs = begin(i, null);
      endOf(legs).t1 = Math.max(freeAt[i] + 0.9, n.jumpEarliest + 0.2 + rnd());
      endOf(legs).style = 'look';
      stand(legs, FOREVER, 'nap');
      jumpAt[i] = Infinity;
      return;
    }
    const legs = begin(i, k % 2 === 0 ? 1 : -1);
    stand(legs, endOf(legs).t1 + 0.5, 'look');
    const here = endOf(legs).to;
    go(legs, lonely(() => inRoom({ x: here.x + between(-6, 6), z: here.z }, room), sheep[i].size + (great(i) ? 1.7 : 0.4), i, 16), 1, STROLL);
    stand(legs, endOf(legs).t1 + 0.7, 'spin');
    stand(legs, FOREVER, 'nap', { face: (k % 2 === 0 ? 1 : -1) * (Math.PI / 2) });
  });

  // ----- one up onto the rollers, to sit and look down at it all
  if (perch) {
    for (const i of perchOnes) {
      const legs = begin(i, perch.z > (sheep[i].lineZ ?? 0) ? 1 : -1);
      const foot = onFloor(bands, { x: perch.x + 2.6, z: endOf(legs).to.z });
      go(legs, foot, 1, TROT);
      stand(legs, endOf(legs).t1 + 0.35, 'ready', { face: faceTo(foot, perch) });
      jumpTo(legs, perch, 0.7, 2.2);
      stand(legs, endOf(legs).t1 + 0.6, 'call', { face: 0.3 });
      stand(legs, FOREVER, 'rest', { face: 0.3 });
    }
  }

  // ----- the rest roam: each a way of its own, picked in turn so that neighbours differ
  const roamers = shuffle(ids.filter((i) => acts[i] === 'roam'), rnd);
  const WAYS = 6;
  roamers.forEach((i, k) => {
    const s = sheep[i];
    const pace = between(n.paceLow, 1);
    paceOf.set(i, pace);
    const legs = begin(i, rnd() < 0.5 ? 1 : -1);
    const spot = (far: number): { x: number; z: number } => {
      const here = endOf(legs).to;
      return lonely(() => {
        const a = rnd() * Math.PI * 2;
        return clear(inRoom({ x: here.x + Math.sin(a) * far, z: here.z + Math.cos(a) * far * 0.6 }, room));
      }, 3, i, 6);
    };
    switch (great(i) ? 0 : k % WAYS) {
      case 0:
        // glad leaps round the floor: the great woolly ones in slow bounds, with a stop to look about after each
        stand(legs, endOf(legs).t1 + 0.3, 'shake');
        for (let j = 0; j < 4; j++) {
          go(legs, spot(between(7, 12)), pace, great(i) ? BOUND : PRONK);
          if (great(i)) stand(legs, endOf(legs).t1 + between(0.5, 1), j % 2 === 0 ? 'look' : 'shake');
        }
        stand(legs, endOf(legs).t1 + 0.8, 'spin');
        go(legs, spot(8), pace, great(i) ? BOUND : PRONK);
        break;
      case 1: {
        // along the top of a belt, as on a wall: up, along it, a turn, down
        const z = s.lineZ ?? frontLine ?? 0;
        const dir = s.x > (room.x0 + room.x1) / 2 ? -1 : 1;
        stand(legs, endOf(legs).t1 + 0.4, 'look');
        onBelts = true;
        go(legs, { x: s.x + dir * 1.5, z }, pace, TROT);
        onBelts = false;
        // (as far as the first machine over the belt, its nose short of it: never off round it and on again)
        const shortOf = (to: { x: number; z: number }): { x: number; z: number } => {
          const from = endOf(legs).to;
          const far = dist(from, to);
          const k = firstBlock(blocks, from, to, pad);
          return k >= 1 || far < 0.05 ? to : { x: from.x + (to.x - from.x) * Math.max(0, k - (reachNose - pad + 0.3) / far), z: to.z };
        };
        const on = endOf(legs);
        if (Math.abs(on.to.z - z) < 0.1) {
          const far = shortOf(inRoom({ x: s.x + dir * between(9, 15), z }, room));
          if (dist(on.to, far) > 0.05) legs.push(hops([on.to, far], on.t1, pace, STROLL));
          stand(legs, endOf(legs).t1 + 0.7, 'spin');
          const back = shortOf(inRoom({ x: endOf(legs).to.x - dir * between(4, 7), z }, room));
          if (dist(endOf(legs).to, back) > 0.05) legs.push(hops([endOf(legs).to, back], endOf(legs).t1, pace, STROLL));
        }
        stand(legs, endOf(legs).t1 + 1.2, 'look');
        break;
      }
      case 2:
        // to the canning machine, to watch the two on it: a hop with every landing
        if (canner) {
          go(legs, lonely(() => clear(inRoom({ x: canner.x + between(-9, 3), z: canner.z + between(4.4, 6.4) }, room)), 3.5, i, 14), pace, TROT);
          stand(legs, endOf(legs).t1 + between(1.2, 2.2), 'bounce', { face: faceTo(endOf(legs).to, canner) });
          stand(legs, endOf(legs).t1 + 1, 'look', { face: faceTo(endOf(legs).to, canner) });
        } else go(legs, spot(8), pace);
        break;
      case 3:
        // nose down along the floor, here, there
        for (let j = 0; j < 3; j++) {
          go(legs, spot(between(3, 6)), pace, STROLL);
          stand(legs, endOf(legs).t1 + between(0.7, 1.3), 'sniff');
        }
        break;
      case 4:
        // a dash, a stop to look, a dash the other way
        for (let j = 0; j < 3; j++) {
          go(legs, spot(between(6, 10)), pace);
          stand(legs, endOf(legs).t1 + between(0.4, 0.9), j % 2 === 0 ? 'look' : 'shake');
        }
        break;
      default:
        // sits down where it lands to watch, gets up, and on a little
        stand(legs, endOf(legs).t1 + between(1.5, 2.5), 'rest');
        go(legs, spot(between(4, 7)), pace, STROLL);
        stand(legs, endOf(legs).t1 + between(1, 2), 'rest');
    }
    stand(legs, FOREVER, 'idle');
  });

  // ----- the cans out of the canning machine: one at every landing on it after the first
  if (canner) {
    /** Roughly where a sheep is at t (straight along each piece of its way). */
    const roughAt = (legs: Leg[], t: number): { x: number; z: number } => {
      const l = legs.find((g) => t < g.t1) ?? legs[legs.length - 1];
      const u = Math.max(0, Math.min(1, (t - l.t0) / Math.max(1e-6, l.t1 - l.t0)));
      return { x: l.from.x + (l.to.x - l.from.x) * u, z: l.from.z + (l.to.z - l.from.z) * u };
    };
    const lain: { x: number; z: number }[] = [];
    /** Of a few spots `make` gives, the one furthest from any sheep as the can comes down at `t`, from where any sheep ends, and from the cans already lying. */
    const free = (make: () => { x: number; z: number }, t: number): { x: number; z: number } => {
      let best = make();
      let most = -1;
      for (let a = 0; a < 14 && most < 2.6; a++) {
        const q = a === 0 ? best : make();
        let least = 9;
        for (const legs of legsOf.values()) least = Math.min(least, dist(roughAt(legs, t), q), dist(roughAt(legs, t + 0.6), q), dist(legs[legs.length - 1].to, q));
        for (const o of lain) least = Math.min(least, dist(o, q) + 1);
        if (least > most) {
          most = least;
          best = q;
        }
      }
      lain.push(best);
      return best;
    };
    [...thumps].forEach((at, j) => {
      const l = { at };
      if (j === 0) return;
      // out of its top like a cork, over to this side of the machine: onto the floor or a belt, a hop, a roll
      // (from the machine's far end, past the two up there: not out of one of them)
      // (by turns from one end and the other, and down on that side of the machine: never across the two up there;
      // onto the bare floor, not into a machine or onto one that sits on the rollers)
      const end = j % 2 === 0 ? 1 : -1;
      const from: Pt3 = { x: canner.x + end * 4.1, y: canner.top + 0.8, z: canner.z };
      pad = 0.9;
      // (the first of them a long way: down by the game at the front)
      const far = j === 1 && ballOnes.length >= 2;
      const fly = far ? 1.5 : between(0.7, 0.95);
      const to = far ? onFloor(bands, { x: (pitch.x0 + pitch.x1) / 2 + between(-4, 6), z: pitch.z0 - 0.2 }) : onFloor(bands, free(() => clear(inRoom({ x: canner.x + (end > 0 ? between(0.8, 3.4) : between(-12, -5)), z: canner.z + between(4.2, 9.5) }, room)), l.at + fly));
      const segs: CanSeg[] = [{ t0: l.at, t1: l.at + fly, from, to, high: far ? 9 : between(2.5, 4.5), roll: false }];
      const dir = { x: (to.x - from.x) / Math.max(1e-6, dist(from, to)), z: (to.z - from.z) / Math.max(1e-6, dist(from, to)) };
      const hop = onFloor(bands, { x: to.x + dir.x * 1.1, z: to.z + dir.z * 1.1 });
      const stop = onFloor(bands, { x: hop.x + dir.x * between(0.6, 1.4), z: hop.z + dir.z * between(0.6, 1.4) });
      if (!far && !bad(hop)) {
        segs.push({ t0: l.at + fly, t1: l.at + fly + 0.35, from: to, to: hop, high: 0.9, roll: false });
        if (stop.y === hop.y && !bad(stop)) segs.push({ t0: l.at + fly + 0.35, t1: l.at + fly + 0.35 + 0.7, from: hop, to: stop, high: 0, roll: true });
      }
      cans.push({ kind: 'pop', size: 1.3, segs });
      // (and at every third a second one, the other way)
      if (j % 3 === 0) {
        const to2 = onFloor(bands, free(() => clear(inRoom({ x: canner.x + (end > 0 ? between(0.8, 3.4) : between(-9, -5)), z: canner.z + between(4.5, 8) }, room)), l.at + 0.9));
        cans.push({ kind: 'pop', size: 1.3, segs: [{ t0: l.at + 0.08, t1: l.at + 0.9, from: { x: from.x, y: from.y, z: from.z }, to: to2, high: between(3, 5), roll: false }] });
      }
    });
  }

  for (const i of ids) {
    const s = sheep[i];
    const legs = legsOf.get(i) ?? [{ kind: 'still' as const, t0: freeAt[i], t1: FOREVER, from: { x: s.x, y: s.y, z: s.z }, to: { x: s.x, y: s.y, z: s.z }, face: s.heading, style: 'idle' as const }];
    if (endOf(legs).t1 < FOREVER) stand(legs, FOREVER, 'idle');
    scripts[i] = { id: s.id, popAt: popAt[i], freeAt: freeAt[i], jumpAt: jumpAt[i], act: acts[i], long: s.size, hidden: hiddenOf.get(i) ?? [], pace: paceOf.get(i) ?? 1, foam: foamOf.get(i), legs: fillGaps(legs) };
  }
  return { scripts, cans, thumps, steps };
}

/** No gaps between the pieces: where there is one it stands where the last left it. */
function fillGaps(legs: Leg[]): Leg[] {
  for (let k = 1; k < legs.length; k++) {
    const a = legs[k - 1];
    if (legs[k].t0 > a.t1 + 1e-9) legs.splice(k, 0, { kind: 'still', t0: a.t1, t1: legs[k].t0, from: a.to, to: a.to, face: a.face ?? Math.atan2(a.to.x - a.from.x, a.to.z - a.from.z) });
  }
  return legs;
}

/** Where a can is at second t. */
export interface CanPose {
  x: number;
  y: number;
  z: number;
  /** Drawn at all (one out of the machine is not, before it comes out). */
  show: boolean;
  /** Still standing where the line left it (the ball, before it is sent off). */
  standing: boolean;
  /** How far it has turned over, radians, and the way it is going (to turn it about). */
  turned: number;
  dirX: number;
  dirZ: number;
  /** Seconds since it was first moved (below 0: not yet). */
  moving: number;
}

/** A can's radius at size 1 (to turn it by how far it has rolled). */
const CAN_R = 0.56;

export function canAt(c: CanTrack, t: number): CanPose {
  // (one let out of a machine that ends up on a head: on its way and lying where it stopped, as any that pops out)
  if (c.kind === 'hat' && c.segs.length > 0) return { ...canAt({ kind: 'pop', size: c.size, segs: c.segs }, t), moving: c.worn ? t - c.worn.at : -1 };
  if (c.kind === 'hat' && c.stood) return { x: c.stood.x, y: c.stood.y, z: c.stood.z, show: true, standing: true, turned: 0, dirX: 0, dirZ: 1, moving: c.worn ? t - c.worn.at : -1 };
  const first = c.segs[0];
  if (!first) return { x: 0, y: 0, z: 0, show: false, standing: true, turned: 0, dirX: 0, dirZ: 1, moving: -1 };
  if (t < first.t0) return { x: first.from.x, y: first.from.y, z: first.from.z, show: c.kind === 'ball', standing: true, turned: 0, dirX: 0, dirZ: 1, moving: t - first.t0 };
  let turned = 0;
  let out: CanPose | null = null;
  for (const s of c.segs) {
    const long = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z);
    const d = long > 1e-6 ? { x: (s.to.x - s.from.x) / long, z: (s.to.z - s.from.z) / long } : { x: 0, z: 1 };
    // (thrown, it turns over as if it rolled half again as far)
    const turns = (long * (s.roll ? 1 : 1.5)) / (CAN_R * c.size);
    if (t >= s.t1) {
      turned += turns;
      out = { x: s.to.x, y: s.to.y, z: s.to.z, show: true, standing: false, turned, dirX: d.x, dirZ: d.z, moving: t - first.t0 };
      continue;
    }
    if (t < s.t0) break;
    const u = (t - s.t0) / Math.max(1e-6, s.t1 - s.t0);
    // (rolled, it slows, but is still going as it gets there)
    const w = s.roll ? (1 - Math.pow(1 - u, 1.7) * 0.85 - 0.15 * (1 - u)) : u;
    const lift = Math.max(0, s.high) + Math.abs(s.to.y - s.from.y) / 2;
    const y = s.from.y + (s.to.y - s.from.y) * (s.roll ? w : u) + (s.roll ? 0 : lift * 4 * u * (1 - u));
    return { x: s.from.x + (s.to.x - s.from.x) * w, y, z: s.from.z + (s.to.z - s.from.z) * w, show: true, standing: false, turned: turned + turns * w, dirX: d.x, dirZ: d.z, moving: t - first.t0 };
  }
  return out ?? { x: first.from.x, y: first.from.y, z: first.from.z, show: true, standing: false, turned: 0, dirX: 0, dirZ: 1, moving: t - first.t0 };
}

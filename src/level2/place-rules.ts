// Putting the second level's things down by hand (./place.ts): the places as they are moved and
// turned, the text they are copied as, what each thing covers on the floor, and what is wrong with
// where it stands. Plain numbers, no page.
import type { Box } from '../factory/rules';
import { cloneBoxes, CLONES_MOST, cloneSpots, cloneWays } from './clone';
import { behindThings, hiddenBehind } from './layout';
import type { Pen, Rect } from './layout';
import { WAYS } from './layouts';
import type { Bar, Laid, Trough, Way } from './layouts';
import { milkBar, milkBottles, milkCount, milkSpot, milkWaitSpot } from './milk';
import type { MilkNumbers } from './milk';
import type { Plan } from './plans';
import { lineSpot, troughBoxes } from './trough';

export type Kind = 'trough' | 'cart' | 'clone' | 'bar';

const LABEL: Record<Kind, string> = { trough: '食槽', cart: '吸毛车', clone: '克隆机', bar: '奶吧' };
/** What the list of a kind is called in the places (the bar is the one there is). */
const LIST = { trough: 'troughs', cart: 'carts', clone: 'clones' } as const;

/** A thing as it stands: what it covers on the floor and how high it is (m). */
export interface Standing {
  /** `cart 2`: the kind and which of them, from 1. */
  name: string;
  kind: Kind;
  i: number;
  label: string;
  box: Box;
  high: number;
}

/** Everything a check looks at, as the plan has it. */
export interface Ground {
  pen: Pen;
  things: Standing[];
  /** The floor the belt comes in over at the end. */
  belt: Rect;
  /** For each trough: the two strips its sheep eat in, and where its two lines stand. */
  aprons: Box[][];
  lines: { x: number; z: number }[][];
  /** For each machine: the floor before its door, and the floor behind it that the camera does not see. */
  doors: Box[];
  hidden: (Box | null)[];
  /** For each cart: its funnel's lip and the way it points, the floor its sheep stroll over. */
  mouths: { x: number; z: number; nx: number; nz: number }[];
  reach: number;
  strolls: Rect[];
  /** Spots over the patch the lambs wait in before the bar, and where a lamb stands to drink at each bottle. */
  queue: { x: number; z: number }[];
  drinks: { x: number; z: number }[];
}

export interface GroundNumbers {
  pen: Pen;
  /** A trough's width, where a sheep eats from its middle line, a line's space (m). */
  wide: number;
  eat: number;
  gap: number;
  /** A machine: half its size across and along its way out, its height (m). */
  cloneHalfW: number;
  cloneHalfD: number;
  cloneHigh: number;
  /** A cart: along its funnel's way and across, and how far its funnel reaches (m). */
  cartLong: number;
  cartWide: number;
  reach: number;
  /** The milk bar, every bottle out. */
  milk: MilkNumbers;
  /** The belt's width (m), and the camera's pitch (degrees). */
  beltWide: number;
  pitch: number;
}

const QUEUE_SPOTS = 120;
/** About how high the things stand (m): to take hold of one where it is seen. */
const HIGH = { trough: 1.2, cart: 3, bar: 2.4 };
/** A grown sheep in full wool (m). */
const SHEEP_HIGH = 1.5;

export function groundOf(p: Plan, n: GroundNumbers): Ground {
  const thing = (kind: Kind, i: number, box: Box, high: number): Standing => ({ name: `${kind} ${i + 1}`, kind, i, label: kind === 'bar' ? LABEL.bar : `${LABEL[kind]}${i + 1}`, box, high });
  const troughs = troughBoxes(p.troughs, n.wide).filter((_, i) => i % 2 === 0);
  const carts = p.vacuums.map((c) => ({ x: c.x, z: c.z, hx: n.cartWide / 2, hz: n.cartLong / 2, turn: Math.atan2(c.nx, c.nz) }));
  const spots = cloneSpots(CLONES_MOST, p.clone.x, p.clone.z, p.clone.gap, p.clone.dx, p.clone.dz, p.clone.places);
  const ways = cloneWays(CLONES_MOST, p.clone.dx, p.clone.dz, p.clone.places);
  const clones = cloneBoxes(spots, { halfW: n.cloneHalfW, halfD: n.cloneHalfD, places: p.clone.places });
  const bar = milkBar(p.milk, n.milk);
  const bars = bar ? [{ x: bar.x, z: bar.z, hx: bar.long / 2, hz: n.milk.deep / 2, turn: bar.turn }] : [];
  const tn = { eat: n.eat, behind: p.behind, gap: n.gap };
  const deep = hiddenBehind(n.cloneHigh, SHEEP_HIGH, n.pitch);
  return {
    pen: n.pen,
    things: [
      ...troughs.map((b, i) => thing('trough', i, b, HIGH.trough)),
      ...carts.map((b, i) => thing('cart', i, b, HIGH.cart)),
      ...clones.map((b, i) => thing('clone', i, b, n.cloneHigh)),
      ...bars.map((b, i) => thing('bar', i, b, HIGH.bar)),
    ],
    // (from its head on to the right fence; the lambs hop on from the left of its head)
    belt: { x0: n.pen.x + n.pen.hx - p.belt.fromFence - 3, x1: n.pen.x + n.pen.hx, z0: n.pen.z + n.pen.hz - p.belt.fromFront - n.beltWide / 2 - 1, z1: n.pen.z + n.pen.hz - p.belt.fromFront + n.beltWide / 2 + 1 },
    aprons: troughs.map((_, i) => p.aprons.slice(2 * i, 2 * i + 2)),
    lines: troughs.map((_, i) => p.troughs.slice(2 * i, 2 * i + 2).flatMap((r) => [0, 1, 2].map((q) => lineSpot(r, q, tn)))),
    // (6 m of it, a metre wider than the machine at each side, turned as the machine is)
    doors: spots.map((c, i) => ({ x: c.x + ways[i].dx * (n.cloneHalfD + 3), z: c.z + ways[i].dz * (n.cloneHalfD + 3), hx: n.cloneHalfW + 1, hz: 3, turn: Math.atan2(ways[i].dx, ways[i].dz) })),
    hidden: clones.map((b) => behindThings([b], n.pen, deep)[0] ?? null),
    mouths: p.vacuums.map((c) => ({ x: c.x + (c.nx * n.cartLong) / 2, z: c.z + (c.nz * n.cartLong) / 2, nx: c.nx, nz: c.nz })),
    reach: n.reach,
    strolls: p.strolls,
    queue: Array.from({ length: QUEUE_SPOTS }, (_, k) => milkWaitSpot(p.milk, n.milk, k)),
    drinks: milkBottles(p.milk, n.milk)
      .slice(0, milkCount(n.milk))
      .map((at) => milkSpot(p.milk, at, n.milk, 1)),
  };
}

// ----- boxes and spots

/** A spot in a box's own frame. */
function local(b: Box, x: number, z: number): [number, number] {
  const c = Math.cos(b.turn);
  const s = Math.sin(b.turn);
  return [(x - b.x) * c - (z - b.z) * s, (x - b.x) * s + (z - b.z) * c];
}

/** How far a spot is from a box (0: in it). */
export function spotGap(b: Box, x: number, z: number): number {
  const [lx, lz] = local(b, x, z);
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hx), Math.max(0, Math.abs(lz) - b.hz));
}

export function cornersOf(b: Box, pad = 0): { x: number; z: number }[] {
  const c = Math.cos(b.turn);
  const s = Math.sin(b.turn);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz]) => {
    const lx = sx * (b.hx + pad);
    const lz = sz * (b.hz + pad);
    return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
  });
}

/** Spots along a box's outline, about `step` m apart. */
function rim(b: Box, step = 0.4): { x: number; z: number }[] {
  const cs = cornersOf(b);
  return cs.flatMap((a, i) => {
    const to = cs[(i + 1) % 4];
    const k = Math.max(1, Math.floor(Math.hypot(to.x - a.x, to.z - a.z) / step));
    return Array.from({ length: k }, (_, j) => ({ x: a.x + ((to.x - a.x) * j) / k, z: a.z + ((to.z - a.z) * j) / k }));
  });
}

/** How far apart two boxes are (0: one on the other). */
export function boxGap(a: Box, b: Box): number {
  if (spotGap(b, a.x, a.z) === 0 || spotGap(a, b.x, b.z) === 0) return 0;
  return Math.min(...rim(a).map((p) => spotGap(b, p.x, p.z)), ...rim(b).map((p) => spotGap(a, p.x, p.z)));
}

const boxOf = (r: Rect): Box => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, hx: (r.x1 - r.x0) / 2, hz: (r.z1 - r.z0) / 2, turn: 0 });
const inRect = (r: Rect, x: number, z: number): boolean => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** How far a spot is outside the half disc a funnel reaches over (below 0: in it). */
function reachGap(m: { x: number; z: number; nx: number; nz: number }, reach: number, x: number, z: number): number {
  const along = (x - m.x) * m.nx + (z - m.z) * m.nz;
  const d = Math.hypot(x - m.x, z - m.z);
  return along < 0 ? Math.max(d - reach, -along) : d - reach;
}

// ----- what is wrong

/** Things nearer each other than this are too near (m), and so near the fence. */
const APART = 0.5;
const FROM_FENCE = 0.39;
const BAR_FROM_FENCE = 0.3;
/** A sheep in a line has this much floor round its middle (m): off the fence, off a thing. */
const LINE_ROOM = 1;
/** A lamb at the bar and a sheep in a trough's line stand this far apart at least (m). */
const LINE_APART = 1.5;
/** A line stands this clear of the floor a funnel reaches over (m). */
const LINE_CLEAR = 0.4;
/** The lambs that wait keep this clear of where the sheep eat (m). */
const QUEUE_CLEAR = 1;
/** So many of the bar's waiting spots in the wrong place is wrong (a share of them). */
const QUEUE_SHARE = 0.1;
/** Behind a cart, between its end and the fence: narrower than this nobody gets in, wider than that there is room; between the two is a slot (m). */
const SLOT = { from: 1.5, to: 4.5 };

/** What is wrong with where each thing stands, by name (nothing: an empty list). */
export function problems(g: Ground): Map<string, string[]> {
  const out = new Map<string, string[]>(g.things.map((t) => [t.name, []]));
  const say = (t: Standing, what: string): void => {
    const list = out.get(t.name)!;
    if (!list.includes(what)) list.push(what);
  };
  const of = (kind: Kind): Standing[] => g.things.filter((t) => t.kind === kind);
  const troughs = of('trough');
  const carts = of('cart');
  const clones = of('clone');
  const bars = of('bar');
  const belt = boxOf(g.belt);
  const many = (spots: readonly { x: number; z: number }[], hit: (s: { x: number; z: number }) => boolean): boolean => spots.length > 0 && spots.filter(hit).length >= QUEUE_SHARE * spots.length;

  g.things.forEach((t, a) => {
    // on another, out of the fence, on the belt's floor
    g.things.forEach((o, b) => {
      if (b <= a) return;
      const d = boxGap(t.box, o.box);
      if (d >= APART) return;
      say(t, d === 0 ? `压到${o.label}` : `离${o.label}太近`);
      say(o, d === 0 ? `压到${t.label}` : `离${t.label}太近`);
    });
    const edge = Math.min(...cornersOf(t.box).map((c) => Math.min(g.pen.hx - Math.abs(c.x - g.pen.x), g.pen.hz - Math.abs(c.z - g.pen.z))));
    if (edge < 0) say(t, '出了栅栏');
    else if (edge < (t.kind === 'bar' ? BAR_FROM_FENCE : FROM_FENCE)) say(t, '贴着栅栏');
    if (boxGap(belt, t.box) === 0) say(t, '压到传送带的地');
  });

  troughs.forEach((t) => {
    const line = g.lines[t.i];
    if (line.some((s) => inRect(g.belt, s.x, s.z))) say(t, '队排到传送带的地');
    // (a sheep in a line needs the floor it stands on: inside the fence, off every thing and off the strips where others eat)
    if (line.some((s) => Math.min(g.pen.hx - Math.abs(s.x - g.pen.x), g.pen.hz - Math.abs(s.z - g.pen.z)) < LINE_ROOM)) say(t, '队排到栅栏外');
    for (const o of g.things) if (o !== t && line.some((s) => spotGap(o.box, s.x, s.z) < LINE_ROOM)) say(t, `队排到${o.label}上`);
    for (const o of troughs) if (o !== t && g.aprons[o.i].some((a) => line.some((s) => spotGap(a, s.x, s.z) === 0))) say(t, `队排到${o.label}吃草的地`);
    clones.forEach((c) => {
      if (!line.some((s) => spotGap(g.doors[c.i], s.x, s.z) === 0)) return;
      say(t, `队排到${c.label}门口`);
      say(c, `门口有${t.label}的队`);
    });
    carts.forEach((c) => {
      if (!line.some((s) => reachGap(g.mouths[c.i], g.reach, s.x, s.z) < LINE_CLEAR)) return;
      say(t, `队排进${c.label}的喇叭口`);
      say(c, `喇叭口里有${t.label}的队`);
    });
  });

  clones.forEach((c) => {
    const door = g.doors[c.i];
    if (boxGap(belt, door) === 0) say(c, '门口对着传送带的地');
    for (const t of troughs) if (g.aprons[t.i].some((a) => boxGap(door, a) === 0)) say(c, `门口是${t.label}吃草的地`);
    for (const t of carts) if (boxGap(door, t.box) === 0) say(c, `门口对着${t.label}`);
    const hidden = g.hidden[c.i];
    if (hidden) for (const t of [...troughs, ...carts, ...bars]) if (boxGap(hidden, t.box) === 0) say(t, `被${c.label}挡住`);
  });

  carts.forEach((c) => {
    const m = g.mouths[c.i];
    for (const t of troughs) if (g.aprons[t.i].some((a) => rim(a).some((s) => reachGap(m, g.reach, s.x, s.z) <= 0))) say(c, `喇叭口伸到${t.label}吃草的地`);
    // (the slot between a cart's back end and the fence behind it, with the strolling floor running into it)
    const half = c.box.hz;
    const end = { x: c.box.x - m.nx * half, z: c.box.z - m.nz * half };
    const tx = Math.abs(m.nx) > 1e-6 ? (g.pen.hx + Math.sign(m.nx) * (end.x - g.pen.x)) / Math.abs(m.nx) : Infinity;
    const tz = Math.abs(m.nz) > 1e-6 ? (g.pen.hz + Math.sign(m.nz) * (end.z - g.pen.z)) / Math.abs(m.nz) : Infinity;
    const room = Math.min(tx, tz);
    const stroll = g.strolls[c.i];
    if (stroll && room >= SLOT.from && room < SLOT.to && inRect(stroll, end.x - m.nx * 1.2, end.z - m.nz * 1.2)) say(c, '车尾和栅栏之间是条窄缝');
  });

  bars.forEach((b) => {
    const q = g.queue;
    for (const t of troughs) if (g.aprons[t.i].some((a) => q.some((s) => spotGap(a, s.x, s.z) < QUEUE_CLEAR))) say(b, `排队的地方压到${t.label}吃草的地`);
    for (const c of clones) if (many(q, (s) => spotGap(g.doors[c.i], s.x, s.z) === 0)) say(b, `排队的地方在${c.label}门口`);
    for (const c of carts) if (many(q, (s) => reachGap(g.mouths[c.i], g.reach, s.x, s.z) <= 0)) say(b, `排队的地方在${c.label}的喇叭口`);
    if (many(q, (s) => inRect(g.belt, s.x, s.z))) say(b, '排队的地方在传送带的地上');
    // (they wait on open floor: off the other things, and not where a cart's sheep stroll)
    for (const o of g.things) if (o !== b && (g.drinks.some((s) => spotGap(o.box, s.x, s.z) < LINE_ROOM) || many(q, (s) => spotGap(o.box, s.x, s.z) < 0.5))) say(b, `排队的地方压到${o.label}`);
    for (const c of carts) if (g.strolls[c.i] && many(q, (s) => inRect(g.strolls[c.i], s.x, s.z))) say(b, `排队的地方是${c.label}的羊溜达的地`);
    // (the lambs that drink, and those that wait, stand clear of where a trough's line stands)
    for (const t of troughs) {
      const line = g.lines[t.i];
      if (g.drinks.some((s) => line.some((l) => Math.hypot(s.x - l.x, s.z - l.z) < LINE_APART))) say(b, `喝奶的地方是${t.label}的队`);
      else if (many(q, (s) => line.some((l) => Math.hypot(s.x - l.x, s.z - l.z) < LINE_APART))) say(b, `排队的地方挨着${t.label}的队`);
    }
  });
  return out;
}

/** A lamb that has further than this to walk from its machine's door to the bar is a long time about it (m). */
const BAR_FAR = 18;

/** What makes a game slower, though nothing stands wrong. */
export function hints(g: Ground): string[] {
  const out: string[] = [];
  const bars = g.things.filter((t) => t.kind === 'bar');
  g.things
    .filter((t) => t.kind === 'clone')
    .forEach((c) => {
      const door = g.doors[c.i];
      const d = Math.min(...bars.map((b) => spotGap(b.box, door.x, door.z)));
      if (d > BAR_FAR) out.push(`${c.label}离奶吧 ${Math.round(d)} m：小羊要走很远`);
    });
  return out;
}

// ----- the places in the hand

const round1 = (v: number): number => Math.round(v * 10) / 10;

export function copyOf(l: Laid): Laid {
  return JSON.parse(JSON.stringify(l)) as Laid;
}

/** The ways a cart may face, round the clock; a machine never faces the back, where its door would not be seen. */
const ROUND: readonly Way[] = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left'];
const MACHINE: readonly Way[] = ['left', 'front-left', 'front', 'front-right', 'right'];
/** The ways a trough may lie, a step an eighth of a turn: across, askew, front to back, askew the other way. */
const TROUGH: readonly Trough['turn'][] = [undefined, 45, true, 135];
/** The bar is turned by this at a step (degrees). */
const BAR_STEP = 5;

type MachineWay = NonNullable<Laid['clones'][number]['to']>;
const machineWay = (w: Way): MachineWay => (MACHINE.includes(w) ? (w as MachineWay) : 'front');

/** Where thing `i` of a kind stands. */
export function placeOf(l: Laid, kind: Kind, i: number): { x: number; z: number } {
  const at = kind === 'bar' ? l.bar : l[LIST[kind]][i];
  return { x: at.x, z: at.z };
}

/** The places with thing `i` of a kind at (x, z), to a tenth of a metre. A cart moved takes the floor its sheep stroll over with it. */
export function moved(l: Laid, kind: Kind, i: number, x: number, z: number): Laid {
  const out = copyOf(l);
  const at = (kind === 'bar' ? out.bar : out[LIST[kind]][i]) as { x: number; z: number; stroll?: Rect } | undefined;
  if (!at) return out;
  at.x = round1(x);
  at.z = round1(z);
  delete at.stroll;
  return out;
}

/** ... turned by `steps`: a machine or a cart to the next way it may face, a trough an eighth of a turn, a bar by 5 degrees. */
export function turned(l: Laid, kind: Kind, i: number, steps: number): Laid {
  const out = copyOf(l);
  const wrap = (k: number, n: number): number => ((k % n) + n) % n;
  if (kind === 'trough' && out.troughs[i]) {
    const t = out.troughs[i] as { turn?: Trough['turn'] };
    const k = wrap(Math.max(0, TROUGH.indexOf(t.turn || undefined)) + steps, TROUGH.length);
    if (TROUGH[k] === undefined) delete t.turn;
    else t.turn = TROUGH[k];
  } else if (kind === 'cart' && out.carts[i]) {
    const c = out.carts[i] as { to: Way; stroll?: Rect };
    c.to = ROUND[wrap(ROUND.indexOf(c.to) + steps, ROUND.length)];
    delete c.stroll;
  } else if (kind === 'clone' && out.clones[i]) {
    const c = out.clones[i] as { to?: MachineWay };
    const k = Math.max(0, MACHINE.indexOf(c.to ?? 'front'));
    c.to = machineWay(MACHINE[wrap(k + steps, MACHINE.length)]);
  } else if (kind === 'bar') {
    const b = out.bar as { turn: number };
    const deg = wrap(Math.round((b.turn * 180) / Math.PI / BAR_STEP) * BAR_STEP + steps * BAR_STEP, 360);
    b.turn = Math.round(((deg * Math.PI) / 180) * 1e4) / 1e4;
  }
  return out;
}

/** The places as text, a kind a line: what 复制 gives, to write into ./layouts.ts. */
export function laidText(l: Laid): string {
  const line = (key: 'troughs' | 'carts' | 'clones' | 'bar'): string => `  "${key}": ${JSON.stringify(l[key])},`;
  return ['# 第二关摆法。坐标是每样东西的中心，米；x 右为正，z 前为正；奶吧的 turn 是弧度', '{', line('troughs'), line('carts'), line('clones'), line('bar'), `  "spare": ${JSON.stringify(l.spare)}`, '}', ''].join('\n');
}

/**
 * Places read from what was kept or copied, if they are whole: three troughs and carts, two
 * machines and the bar, every one a spot. Kept when there were two bars and three machines: the
 * first of the bars is the bar, the first two machines the machines.
 */
export function readLaid(v: unknown): Laid | null {
  if (typeof v !== 'object' || v === null) return null;
  const { bars, ...rest } = v as Record<string, unknown>;
  const l: Record<string, unknown> = Array.isArray(bars) && rest.bar === undefined ? { ...rest, bar: bars[0] as unknown } : rest;
  if (Array.isArray(l.clones) && l.clones.length > CLONES_MOST) l.clones = l.clones.slice(0, CLONES_MOST);
  return wholeLaid(l) ? l : null;
}

function wholeLaid(v: object): v is Laid {
  const l = v as Record<string, unknown>;
  const spots = (key: string, n: number): boolean => {
    const list = l[key];
    return Array.isArray(list) && list.length === n && list.every((at) => typeof at === 'object' && at !== null && Number.isFinite((at as { x: unknown }).x) && Number.isFinite((at as { z: unknown }).z));
  };
  const s = l.spare as Rect | undefined;
  return (
    spots('troughs', 3) &&
    spots('carts', 3) &&
    spots('clones', CLONES_MOST) &&
    (l.carts as { to: string }[]).every((c) => Object.hasOwn(WAYS, c.to)) &&
    (l.clones as { to?: string }[]).every((c) => c.to === undefined || MACHINE.includes(c.to as Way)) &&
    typeof l.bar === 'object' &&
    l.bar !== null &&
    [(l.bar as Bar).x, (l.bar as Bar).z, (l.bar as Bar).turn].every(Number.isFinite) &&
    typeof s === 'object' &&
    s !== null &&
    [s.x0, s.x1, s.z0, s.z1].every(Number.isFinite)
  );
}

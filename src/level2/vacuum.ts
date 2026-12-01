// The wool carts (no three.js; ./vacuum-view.ts draws them): a small cart that stands in the
// field and does not go anywhere, a wide funnel at its front, a cloth bag at its back. Up to
// three of them, as they are bought, each where the field has a place for it (./plans.ts). A
// cart calls nobody over. A sheep with wool on it (a whole layer or more: it need not be in full
// wool) that happens to walk by, no further than `reach` m before a funnel's lip, is caught
// there: it is drawn `pull` m nearer at the most and stands, its whole coat is sucked off it into
// the funnel (`time` s a sheep, one sheep to a cart at a time; how the sheep is drawn meanwhile:
// ./vacuum-pose.ts), and it is let go where it stands, bare, with a small hop. The wool, as many
// layers as it had, goes through the cart into the bag (`pipe` s), lies there a moment (`hold` s;
// the bag is as fat as the wool in it) and flies off to the counter as one ball.
//   - Of several in reach a cart takes the nearest.
//   - With ?variant=l2vac=fan (the default) a cart reaches over a fan before its lip instead
//     (`fan`): it takes every one in it, as many at once as there are (or no more than `fan.most`),
//     each on its own clock; one done and another walking in, it goes on drawing. Those caught
//     skid round to face the lip and stand in an arc round it, each on the way it came from,
//     `fan.gap` m apart, a second arc further out when the first is full (arcSpot). With
//     l2vac=spot: as described above,
//     one to a cart in the half disc of `reach`.
//   - The hand may take one from a funnel: in the first OFF_FROM of its time it keeps its wool;
//     after, the wool is off and counted all the same.
//   - With no cart nobody is caught: the wool comes off by hand.
//   - The hand may put a sheep straight before a funnel (./drop-spots.ts): one with a whole layer
//     of wool or more (deps.takes), let go while it hangs over the spot before the lip of a cart
//     with nobody at it (or over that cart), comes down on the spot and its coat is taken at once,
//     as above. Bare, a lamb, or with the cart taken, it hops off to the floor beside the cart
//     (where a cart that is free again may catch it as it walks by).
import type { Box } from '../factory/rules';
import type { Station } from '../host/api';
import type { StationHost } from '../host/index';
import { layersOf } from '../sheep/sim';
import type { SheepSim } from '../sheep/sim';
import { DROP, dropNumbers, overThing } from './drop-spots';
import type { DropNumbers, DropSpot } from './drop-spots';
import { suckPose, towardOf } from './vacuum-pose';
import { parseVariants } from '../world/variant';

/** ?variant=l2vac=fan|spot and l2fanshape=wide|narrow: how far a cart reaches. The page sets them as the level is set up (./setup.ts); in Node: fan, wide, till set. */
let catchBy: 'fan' | 'spot' = 'fan';
let fanShape: 'wide' | 'narrow' = 'wide';
export function vacuumCatch(): { by: 'fan' | 'spot'; shape: 'wide' | 'narrow' } {
  return { by: catchBy, shape: fanShape };
}
export function setVacuumCatch(by: 'fan' | 'spot', shape: 'wide' | 'narrow' = 'wide'): void {
  catchBy = by;
  fanShape = shape;
}
/** What the page's address asks for: fan unless spot, wide unless narrow. */
export function vacuumCatchVariant(search: string): { by: 'fan' | 'spot'; shape: 'wide' | 'narrow' } {
  const v = parseVariants(search);
  return { by: v.l2vac === 'spot' ? 'spot' : 'fan', shape: v.l2fanshape === 'narrow' ? 'narrow' : 'wide' };
}

/**
 * A cart that reaches over a fan: how wide it is (rad, all of it), how many it takes at once at the
 * most (Infinity: no limit), in what share of its time one is drawn nearer (it skids there:
 * ./vacuum-pose.ts, ./vacuum-view.ts), and where to: an arc `ring` m round the lip, no further
 * round than `side` rad from straight ahead, those on it `gap` m apart (times their size), and
 * another arc `step` m further out when it is full, none dragged further than `drag` m nor
 * nearer than `clear` m to a sheep that is not at the funnel (arcSpot). Its length is `reach`.
 */
export interface Fan {
  angle: number;
  most: number;
  gap: number;
  pull: number;
  ring: number;
  step: number;
  side: number;
  drag: number;
  clear: number;
}

/** A sheep a cart may catch: where it is. */
export interface PassingSheep {
  id: number;
  x: number;
  z: number;
}

/** Where a cart stands: its middle on the map and the way its funnel points (a unit vector along x or z, or between two of those). */
export interface CartPlace {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export interface VacuumNumbers {
  /** The carts there are, the first bought first. */
  carts: readonly CartPlace[];
  /** A cart's size on the map along its funnel's way and across (m); the funnel's lip is at its front end. */
  long: number;
  wide: number;
  /** A sheep is caught no further than this before a lip (m), and its coat is off after `time` s. */
  reach: number;
  time: number;
  /** It is drawn up to `pull` m nearer, but its middle no nearer to the lip than `stand` m (times its size). */
  pull: number;
  stand: number;
  /** Let go, it hops so high over so long where it stands. */
  hop: number;
  hopTime: number;
  /** The wool is in the bag `pipe` s after it is off, and flies off `hold` s after that. */
  pipe: number;
  hold: number;
  /** A sheep let go by the hand before a funnel (./drop-spots.ts). Left out: DROP. */
  drop?: DropNumbers;
  /** Reaching over a fan, `reach` long, as many at once as there are in it; left out: one at a time in the half disc of `reach`. */
  fan?: Fan;
}

/** How many carts there are: as many as are bought (0: none), and no more than there are places for. */
export function vacuumCount(bought: number, places: number): number {
  return Math.max(0, Math.min(places, Math.round(bought)));
}

/** The carts' numbers from the tune group they are in (level2.*: `get`), as many as are bought, standing where `places` says. */
export function vacuumNumbers(get: (key: string) => number, bought: number, places: readonly CartPlace[]): VacuumNumbers {
  const narrow = fanShape === 'narrow';
  const most = Math.round(get('vacuumFanMost'));
  const fan: Fan | undefined =
    catchBy === 'fan'
      ? {
          angle: (get(narrow ? 'vacuumFanNarrowAngle' : 'vacuumFanAngle') * Math.PI) / 180,
          most: most > 0 ? most : Infinity,
          gap: get('vacuumFanGap'),
          pull: get('vacuumFanPullShare'),
          ring: get('vacuumFanRing'),
          step: get('vacuumFanRingStep'),
          drag: get('vacuumFanDragMost'),
          clear: get('vacuumFanClear'),
          side: (Math.min(get(narrow ? 'vacuumFanNarrowAngle' : 'vacuumFanAngle') / 2, get('vacuumFanSide')) * Math.PI) / 180,
        }
      : undefined;
  return {
    carts: places.slice(0, vacuumCount(bought, places.length)),
    long: get('vacuumLong'),
    wide: get('vacuumWide'),
    reach: fan ? get(narrow ? 'vacuumFanNarrowReach' : 'vacuumFanReach') : get('vacuumReach'),
    ...(fan ? { fan } : {}),
    time: get('vacuumTime'),
    pull: get('vacuumPull'),
    stand: get('vacuumStand'),
    hop: get('vacuumHop'),
    hopTime: get('vacuumHopTime'),
    pipe: get('vacuumPipe'),
    hold: get('vacuumHold'),
    drop: dropNumbers(get),
  };
}

/** Of its time at a funnel a sheep is drawn nearer in this share; from OFF_FROM on its coat is counted whoever takes the sheep. */
export const PULL_SHARE = 0.25;
export const OFF_FROM = 0.4;

/** A funnel: its lip's middle on the map and the way it points. */
export interface Mouth {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/** Each cart's funnel: at its front end. */
export function vacuumMouths(n: Pick<VacuumNumbers, 'carts' | 'long'>): Mouth[] {
  const half = n.long / 2;
  return n.carts.map((c) => ({ x: c.x + c.nx * half, z: c.z + c.nz * half, nx: c.nx, nz: c.nz }));
}

/** How far a spot is before a lip (m), or null when it is behind it or beside the cart. */
export function beforeMouth(m: Mouth, x: number, z: number): number | null {
  const dx = x - m.x;
  const dz = z - m.z;
  return dx * m.nx + dz * m.nz < 0 ? null : Math.hypot(dx, dz);
}

/** How far a spot is from a lip (m) when it is inside the fan before it (`angle` rad wide, straight ahead in its middle), or null. A fan of half a turn is the half disc before the lip. */
export function inFan(m: Mouth, x: number, z: number, angle: number): number | null {
  const dx = x - m.x;
  const dz = z - m.z;
  const d = Math.hypot(dx, dz);
  const ahead = dx * m.nx + dz * m.nz;
  if (ahead < 0) return null;
  if (d < 1e-9) return 0;
  // (a little slack on the edges: a half turn takes all that is not behind)
  return ahead >= d * Math.cos(angle / 2) - 1e-9 ? d : null;
}

/** All the sheep in a funnel's fan no further than `reach`, the nearest first. */
export function allInFan(m: Mouth, sheep: readonly PassingSheep[], reach: number, angle: number): PassingSheep[] {
  const found: { s: PassingSheep; d: number }[] = [];
  for (const s of sheep) {
    const d = inFan(m, s.x, s.z, angle);
    if (d !== null && d <= reach) found.push({ s, d });
  }
  return found.sort((a, b) => a.d - b.d).map((f) => f.s);
}

/**
 * Where one caught by a fan at (x, z) is drawn to, with others already drawn to `others` at the
 * same funnel: on an arc round the lip, `fan.ring` m out (or where it is, nearer than that), on the way it came from
 * (no further round than `fan.side` either way from straight ahead), facing the lip. Where that is
 * nearer than `fan.gap` (times the larger size) to another, the nearest spot along the arc that
 * is not; with no room on the arc, on one `fan.step` m further out, and so on (`RINGS` arcs).
 * The other sheep about (`about`: those not at this funnel) are kept clear of too, the spot and
 * all its way there `fan.clear` m from them (times the larger size), and those being drawn here
 * where they are now (`drawn`) `fan.gap` m on its way, so that it is never dragged into one; and
 * it is dragged no further than `fan.drag` m, nor to an arc further from the lip than where it
 * was caught. Null with no room on any: it stands where it was caught.
 */
export function arcSpot(
  m: Mouth,
  x: number,
  z: number,
  fan: Pick<Fan, 'ring' | 'step' | 'side' | 'gap' | 'drag' | 'clear'>,
  others: readonly { x: number; z: number; scale: number }[],
  scale = 1,
  about: readonly { x: number; z: number; scale: number }[] = [],
  drawn: readonly { x: number; z: number; scale: number }[] = [],
): { x: number; z: number; ring: number } | null {
  const apart = (list: readonly { x: number; z: number; scale: number }[], p: { x: number; z: number }, room: number): boolean =>
    list.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= room * Math.max(scale, o.scale));
  /** Its way from where it was caught to p keeps clear of those about by `fan.clear`, and of those being drawn at this funnel (where they are now) by `fan.gap` (any of them near where it starts: not nearer than they are there). */
  const wayClear = (p: { x: number; z: number }): boolean => {
    const far = Math.hypot(p.x - x, p.z - z);
    const steps = Math.max(1, Math.ceil(far / 0.2));
    const all = [...about.map((o) => ({ o, room: fan.clear })), ...drawn.map((o) => ({ o, room: fan.gap }))];
    return all.every(({ o, room: r }) => {
      const room = Math.min(r * Math.max(scale, o.scale), Math.hypot(o.x - x, o.z - z));
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        if (Math.hypot(o.x - (x + (p.x - x) * u), o.z - (z + (p.z - z) * u)) < room - 1e-9) return false;
      }
      return true;
    });
  };
  const side = Math.max(0, fan.side);
  const dx = x - m.x;
  const dz = z - m.z;
  // (the way it came from, round from straight ahead: above 0 to the lip's left, (-nz, nx))
  const came = Math.atan2(dx * -m.nz + dz * m.nx, dx * m.nx + dz * m.nz);
  const from = Math.max(-side, Math.min(side, Number.isFinite(came) ? came : 0));
  const at = (r: number, a: number): { x: number; z: number } => ({
    x: m.x + r * (m.nx * Math.cos(a) - m.nz * Math.sin(a)),
    z: m.z + r * (m.nx * Math.sin(a) + m.nz * Math.cos(a)),
  });
  // (one caught nearer than the first arc is not drawn away: its first arc is where it is)
  const d = Math.hypot(dx, dz);
  for (let ring = 0; ring < RINGS; ring++) {
    const r = ring === 0 ? Math.min(fan.ring, d) : fan.ring + ring * fan.step;
    // (never further from the lip than where it was caught)
    if (r > d + 1e-9) break;
    // (along the arc a step a tenth of the gap at a time, this side and that, the nearer first)
    const da = (0.1 * fan.gap) / Math.max(r, 1e-3);
    for (let k = 0; k * da <= 2 * side + da; k++) {
      for (const sign of k === 0 ? [1] : [1, -1]) {
        const a = from + sign * k * da;
        if (a < -side - 1e-9 || a > side + 1e-9) continue;
        const p = at(r, a);
        if (Math.hypot(p.x - x, p.z - z) <= fan.drag && apart(others, p, fan.gap) && apart(about, p, fan.clear) && wayClear(p)) return { ...p, ring };
      }
    }
  }
  return null;
}

/** How many arcs round a fan's lip those drawn to it stand on at the most. */
export const RINGS = 3;

/** The way one at (x, z) faces to look at a lip. */
export function facingLip(m: Mouth, x: number, z: number): number {
  return Math.atan2(m.x - x, m.z - z);
}

/** The sheep a funnel takes: the nearest before its lip, no further than `reach`; null with none. */
export function nearestBefore(m: Mouth, sheep: readonly PassingSheep[], reach: number): PassingSheep | null {
  let best: PassingSheep | null = null;
  let bestD = reach;
  for (const s of sheep) {
    const d = beforeMouth(m, s.x, s.z);
    if (d !== null && d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Where a sheep caught at (x, z) stands to have its coat taken: up to `pull` m nearer to the lip, its middle no nearer than `stand` m (times its size). */
export function standSpot(m: Mouth, x: number, z: number, n: Pick<VacuumNumbers, 'pull' | 'stand'>, scale = 1): { x: number; z: number } {
  const dx = x - m.x;
  const dz = z - m.z;
  const d = Math.hypot(dx, dz);
  const to = Math.min(d, Math.max(n.stand * scale, d - n.pull));
  if (d < 1e-6) return { x, z };
  return { x: m.x + (dx / d) * to, z: m.z + (dz / d) * to };
}

/** Let go over a cart itself, a sheep counts as over it this far past its sides (m), and goes to its spot from this much further than the cart is long and the spot before it. */
const DROP_SLACK = 0.3;
const DROP_FAR = 1;

/** One at a funnel. */
export interface Caught {
  id: number;
  /** The cart it is at. */
  cart: number;
  /** Seconds since it was caught, and how long its coat takes. */
  t: number;
  time: number;
  /** Where it was caught and where it stands. */
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  heading: number;
  /** Its size against a sheep of size 1. */
  scale: number;
  /** Caught by a fan: it skids nearer, in this share of its time (left out: drawn nearer in PULL_SHARE), turning to face this way as it goes (left out: it keeps `heading`). */
  skid?: number;
  face?: number;
}

function smooth(u: number): number {
  return u * u * (3 - 2 * u);
}

/** Where one at a funnel is now: drawn nearer in the first PULL_SHARE (or `skid`) of its time, then where it stands. */
export function caughtAt(c: Readonly<Caught>): { x: number; z: number } {
  const u = smooth(Math.min(1, c.t / Math.max((c.skid ?? PULL_SHARE) * c.time, 1e-6)));
  return { x: c.fromX + (c.x - c.fromX) * u, z: c.fromZ + (c.z - c.fromZ) * u };
}

/** The way one at a funnel faces now: turned from `heading` to `face` (the short way round) as it is drawn nearer. */
export function caughtHeading(c: Readonly<Caught>): number {
  if (c.face === undefined) return c.heading;
  const u = smooth(Math.min(1, c.t / Math.max((c.skid ?? PULL_SHARE) * c.time, 1e-6)));
  const d = Math.atan2(Math.sin(c.face - c.heading), Math.cos(c.face - c.heading));
  return c.heading + d * u;
}

/** Wool on its way through a cart or in its bag: the cart, its puffs, and seconds since it came off. */
export interface Wad {
  cart: number;
  puffs: number;
  t: number;
}

export interface VacuumDeps {
  num: () => VacuumNumbers;
  sim: () => SheepSim;
  stations: StationHost;
  /** The sheep that may be caught now (with wool on, nobody else's). Without it nobody is. */
  passing?: () => readonly PassingSheep[];
  /** May the hand put this sheep before a funnel (a grown one with wool on)? Without it: none. */
  takes?: (id: number) => boolean;
  /** Its wool came off, worth `puffs`: counted (the total so far), bare now. */
  counted?: (total: number, id: number, puffs: number) => void;
  /** A ball of so many puffs goes off from that cart's bag, to the counter. */
  launch?: (puffs: number, cart: number) => void;
}

export interface Vacuum {
  station: Station;
  /** Sheep whose wool the carts have taken so far. */
  readonly counted: number;
  /** The sheep at the funnels now. */
  readonly inside: readonly number[];
  readonly caught: readonly Caught[];
  /** Each cart's funnel. */
  mouths(): Mouth[];
  /** Puffs of wool in a cart's bag now. */
  bag(cart: number): number;
  /** Seconds till the next ball goes off from a cart's bag (Infinity: there is no wool in it). */
  leaves(cart: number): number;
  /** The carts, for the sheep's map. */
  boxes(): Box[];
  /** Before every funnel, the spot the hand may put this sheep on (cart after cart). */
  drops(id: number): DropSpot[];
  /** Which of those the sheep in the hand hangs over now (-1: none). */
  readonly dropAt: number;
  step(dt: number): void;
}

export function createVacuum(deps: VacuumDeps): Vacuum {
  const caught: Caught[] = [];
  let wads: Wad[] = [];
  let counted = 0;
  let lastSim: SheepSim | null = null;

  /** Its wool comes off, every whole layer of it, and it is counted; the wool goes on to the bag. */
  const off = (c: Caught): void => {
    const sim = deps.sim();
    let puffs = 0;
    for (let k = 0; k < 64; k++) {
      const got = sim.shear(c.id);
      if (!(got > 0)) break;
      puffs += got;
    }
    counted++;
    deps.counted?.(counted, c.id, puffs);
    if (puffs > 0) wads.push({ cart: c.cart, puffs, t: 0 });
  };

  // ----- the hand (./drop-spots.ts)
  /** Those the hand has let go before a funnel, in the air still: the cart is theirs. */
  let coming: { id: number; cart: number }[] = [];
  /** The cart the sheep in the hand hangs over, as drops() counts them (-1: none). */
  let under = -1;
  const takes = (id: number): boolean => !!deps.sim().get(id) && (deps.takes?.(id) ?? false);
  /** Those at a cart's funnel and on their way down to it. */
  const atCart = (cart: number): number => caught.filter((c) => c.cart === cart).length + coming.filter((c) => c.cart === cart).length;
  /** No room at that cart for one more: one there (or with a fan, as many as it takes at once). */
  const taken = (cart: number): boolean => atCart(cart) >= (deps.num().fan?.most ?? 1);
  /** Before each funnel, where this sheep stands to have its coat taken. */
  const drops = (id: number): DropSpot[] => {
    const n = deps.num();
    const may = takes(id);
    const far = n.stand * (deps.sim().get(id)?.scale ?? 1);
    return vacuumMouths(n).map((m, k) => ({ x: m.x + m.nx * far, z: m.z + m.nz * far, open: may && !taken(k) }));
  };
  /** Where a sheep that hangs at these points would go: before a funnel, or a cart with no room for it; null: neither. */
  const dropOver = (id: number, points: [number, number][]): { k: number; d: number } | null => {
    const n = deps.num();
    return overThing(drops(id), vacuum.boxes(), DROP_SLACK, (n.drop ?? DROP).reach, n.long + n.stand + DROP_FAR, points);
  };

  const station: Station = {
    name: 'vacuum',
    takes,
    free: () => deps.num().carts.filter((_, k) => !taken(k)).length,
    door: () => null,
    over(id, x, z, seeX, seeZ) {
      const at = dropOver(id, [[x, z], [seeX, seeZ]]);
      under = at ? at.k : -1;
      return at ? at.d : null;
    },
    cue(hand) {
      if (!hand.over) under = -1;
    },
    enter(id, entry) {
      const sim = deps.sim();
      const n = deps.num();
      const list = drops(id);
      const cart = under >= 0 && list[under]?.open ? under : (dropOver(id, [[entry.x, entry.z]])?.k ?? -1);
      under = -1;
      if (cart < 0) {
        // (no cart for it here: off to the floor beside it)
        deps.stations.letOut(id, { x: entry.x, z: entry.z });
        return;
      }
      const at = list[cart];
      const heading = sim.get(id)?.heading ?? 0;
      const scale = sim.get(id)?.scale ?? 1;
      const d = n.drop ?? DROP;
      coming.push({ id, cart });
      deps.stations.pose(id, { grab: true });
      deps.stations.hop(id, {
        x: at.x,
        z: at.z,
        height: d.hop,
        time: d.hopTime,
        heading,
        // (down on the spot: at the funnel from now on, standing where it is)
        then: () => {
          if (!coming.some((c) => c.id === id)) return;
          coming = coming.filter((c) => c.id !== id);
          if (cart >= deps.num().carts.length) deps.stations.letOut(id, { x: at.x, z: at.z, height: 0, time: 0.05, heading });
          else {
            // (with a fan: drawn to its place on the arc round the lip, as one that walked in is)
            const fan = deps.num().fan;
            if (fan) caught.push(fanCaught(id, cart, at.x, at.z, heading, scale, fan));
            else caught.push({ id, cart, t: 0, time: deps.num().time, fromX: at.x, fromZ: at.z, x: at.x, z: at.z, heading, scale });
          }
        },
      });
    },
    // (one it has no cart for hops off from where it hangs: the host lands it on the nearest floor it may stand on)
    off(id) {
      const s = deps.sim().get(id);
      return s ? { x: s.x, z: s.z } : { x: 0, z: 0 };
    },
    lost(id, why) {
      coming = coming.filter((c) => c.id !== id);
      const k = caught.findIndex((c) => c.id === id);
      if (k < 0) return;
      const c = caught[k];
      caught.splice(k, 1);
      // (in the hand with its coat already going: the wool is off, and counted)
      if (why === 'hand' && c.t >= OFF_FROM * c.time) off(c);
    },
  };

  /** One a fan catches at (x, z): drawn to its place on the arc round the lip (or, with none free, where it is), turning to face the lip. */
  const fanCaught = (id: number, cart: number, x: number, z: number, heading: number, scale: number, fan: Fan, along: readonly { id: number; x: number; z: number; scale: number }[] = []): Caught => {
    const n = deps.num();
    const m = vacuumMouths(n)[cart];
    // (those caught at this funnel, and those caught with it this moment that have no place yet: where they are)
    const here = [...caught.filter((c) => c.cart === cart), ...along.filter((o) => o.id !== id).map((o) => ({ id: o.id, cart, t: 0, time: 1, fromX: o.x, fromZ: o.z, x: o.x, z: o.z, heading: 0, scale: o.scale }))];
    const others = here.map((c) => ({ x: c.x, z: c.z, scale: c.scale }));
    // (everyone else near: the flock where it is, and those at this funnel where they are now)
    const sim = deps.sim();
    const near = n.reach + fan.ring + RINGS * fan.step;
    const about = sim.sheep.filter((s) => s.id !== id && !here.some((c) => c.id === s.id) && m && Math.hypot(s.x - m.x, s.z - m.z) < near).map((s) => ({ x: s.x, z: s.z, scale: s.scale }));
    const drawn = here.map((c) => ({ ...caughtAt(c), scale: c.scale }));
    const to = m ? arcSpot(m, x, z, fan, others, scale, about, drawn) : null;
    // (no room on any arc: it is drawn where it stands, as it faces)
    if (!to) return { id, cart, t: 0, time: n.time, fromX: x, fromZ: z, x, z, heading, scale, skid: fan.pull };
    return { id, cart, t: 0, time: n.time, fromX: x, fromZ: z, x: to.x, z: to.z, heading, scale, skid: fan.pull, face: facingLip(m!, to.x, to.z) };
  };

  /** Down where it stands, with a small hop; the meadow's again. */
  const letGo = (c: Caught, n: VacuumNumbers): void => {
    if (!deps.stations.has(c.id)) return;
    deps.stations.letOut(c.id, { x: c.x, z: c.z, height: n.hop, time: n.hopTime, heading: c.face ?? c.heading });
  };

  const vacuum: Vacuum = {
    station,
    get counted() {
      return counted;
    },
    get inside() {
      return caught.map((c) => c.id);
    },
    get caught() {
      return caught;
    },
    mouths: () => vacuumMouths(deps.num()),
    bag(cart) {
      const pipe = deps.num().pipe;
      return wads.reduce((x, w) => x + (w.cart === cart && w.t >= pipe ? w.puffs : 0), 0);
    },
    leaves(cart) {
      const n = deps.num();
      return wads.reduce((x, w) => (w.cart === cart && w.t >= n.pipe ? Math.min(x, n.pipe + n.hold - w.t) : x), Infinity);
    },
    boxes(): Box[] {
      const n = deps.num();
      return n.carts.map((c) => {
        const ax = Math.abs(c.nx);
        const az = Math.abs(c.nz);
        // (one that stands askew: a box turned as the cart is, its own +z the way its funnel points)
        if (ax > 1e-6 && az > 1e-6) return { x: c.x, z: c.z, hx: n.wide / 2, hz: n.long / 2, turn: Math.atan2(c.nx, c.nz) };
        return { x: c.x, z: c.z, hx: (ax * n.long + az * n.wide) / 2, hz: (az * n.long + ax * n.wide) / 2, turn: 0 };
      });
    },
    drops,
    get dropAt() {
      return under;
    },
    step(dt) {
      const sim = deps.sim();
      if (lastSim && sim !== lastSim) {
        caught.length = 0;
        coming = [];
        wads = [];
      }
      lastSim = sim;
      const n = deps.num();

      // The wool in the carts: on to the bag, and off from there as a ball.
      for (const w of wads) w.t += dt;
      wads = wads.filter((w) => {
        if (w.t < n.pipe + n.hold) return true;
        deps.launch?.(w.puffs, w.cart);
        return false;
      });

      const mouths = vacuumMouths(n);
      // (one the hand let go here and something else has taken on its way down: the cart is free)
      coming = coming.filter((c) => deps.stations.ownerOf(c.id) === station);

      // At a funnel: drawn nearer, then standing; its time up, the coat is off and it is let go.
      // (Its cart gone meanwhile: down where it is, with its wool.)
      for (const c of [...caught]) {
        if (!deps.stations.has(c.id)) {
          caught.splice(caught.indexOf(c), 1);
          continue;
        }
        c.t += dt;
        if (c.t >= c.time || c.cart >= mouths.length) {
          caught.splice(caught.indexOf(c), 1);
          if (c.cart < mouths.length) off(c);
          letGo(c, n);
          continue;
        }
        const at = caughtAt(c);
        const lip = mouths[c.cart];
        const facing = caughtHeading(c);
        deps.stations.pose(c.id, { ...suckPose(c.t, c.time, towardOf(at.x, at.z, facing, lip.x, lip.z), c.id, layersOf(sim.get(c.id) ?? { fleece: 0, mass: 1 }), c.skid), x: at.x, z: at.z, y: 0, heading: facing, grab: true });
      }

      if (!deps.passing || mouths.length === 0) return;
      let may: readonly PassingSheep[] | null = null;
      const fan = n.fan;
      if (fan) {
        // A cart with a fan takes every one in it, nearest first, while it has room.
        mouths.forEach((m, k) => {
          if (taken(k)) return;
          may ??= deps.passing!();
          const inside = allInFan(m, may.filter((o) => !caught.some((c) => c.id === o.id)), n.reach, fan.angle);
          // (all it takes this moment first, then each its place: those taken with it count as being drawn, not as the flock about)
          const got: { id: number; x: number; z: number; scale: number; heading: number }[] = [];
          for (const s of inside) {
            if (atCart(k) + got.length >= fan.most) break;
            const scale = sim.get(s.id)?.scale ?? 1;
            const heading = sim.get(s.id)?.heading ?? 0;
            sim.trip(s.id, null);
            if (!deps.stations.seize(s.id, station)) continue;
            got.push({ id: s.id, x: s.x, z: s.z, scale, heading });
          }
          got.forEach((g, i) => {
            caught.push(fanCaught(g.id, k, g.x, g.z, g.heading, g.scale, fan, got.slice(i + 1)));
            deps.stations.pose(g.id, { x: g.x, z: g.z, y: 0, heading: g.heading, grab: true });
          });
        });
        return;
      }
      // A cart with nobody at its funnel takes the nearest that walks by before it.
      mouths.forEach((m, k) => {
        if (taken(k)) return;
        may ??= deps.passing!();
        const s = nearestBefore(m, may.filter((o) => !caught.some((c) => c.id === o.id)), n.reach);
        if (!s) return;
        const scale = sim.get(s.id)?.scale ?? 1;
        const heading = sim.get(s.id)?.heading ?? 0;
        sim.trip(s.id, null);
        if (!deps.stations.seize(s.id, station)) return;
        const at = standSpot(m, s.x, s.z, n, scale);
        caught.push({ id: s.id, cart: k, t: 0, time: n.time, fromX: s.x, fromZ: s.z, x: at.x, z: at.z, heading, scale });
        deps.stations.pose(s.id, { x: s.x, z: s.z, y: 0, heading, grab: true });
      });
    },
  };
  return vacuum;
}

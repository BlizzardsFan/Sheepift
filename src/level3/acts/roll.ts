// The wool coming off a sheep in the rollers and onto the roller, as plain numbers (no three.js):
// the rollers take it in a few goes; in each go a ring of cotton balls is wound up from the
// sheep's wool round the roller, one ball after another from where the roller meets the wool,
// until it closes; then that ring of wool is off the sheep. The newest ring sits right over the
// sheep; as each go starts the ones before move one place on towards the collar at the roller's near
// end, where the roller goes into the press; the one that gets there is squeezed in and is a layer
// of wool in the press. Once the sheep is bare the rings left are fed in one by one. In the press
// the layers are pressed into a block by its lid, pushed out sideways and slid down to the belt.

/** The roller in its machine: its axle `high` up (at x, along z from `from` to `to`), `round` its radius. */
export interface RollSpot {
  x?: number;
  high: number;
  round: number;
  from: number;
  to: number;
}

/** What share of a go a ring takes to wind once round the roller. */
export interface WindTimes {
  share: number;
}

/** Where the rollers are with a sheep's wool, `u` of the way through their work. */
export interface RollGo {
  /** The go it is in (0 .. goes - 1), or -1 before the first / `goes` after the last. */
  go: number;
  /** Seconds into that go. */
  t: number;
  /** Seconds a ring takes to wind round in this go (shorter when the line is faster). */
  wind: number;
  /** How many goes have parted from the sheep so far (each a layer of its wool off). */
  parted: number;
  /** Seconds since the last of them parted (Infinity: none yet). */
  since: number;
}

/**
 * The rollers `u` (0 .. 1) of the way through their work on a sheep, taking its wool in `goes`
 * equal goes from `from` to `to` (u), `secs` seconds the whole work: which go, how far into it, and
 * how many have parted. A go parts from the sheep as its ring has wound round, `share` of the go
 * after it starts.
 */
export function rollGo(u: number, from: number, to: number, goes: number, secs: number, times: WindTimes): RollGo {
  const k = Math.max(1, Math.round(goes));
  const goSecs = (Math.max(1e-6, to - from) / k) * Math.max(1e-3, secs);
  const wind = goSecs * Math.max(0.05, Math.min(1, times.share));
  if (!(u >= from)) return { go: -1, t: 0, wind, parted: 0, since: Infinity };
  const x = ((u - from) / Math.max(1e-6, to - from)) * k;
  const go = Math.min(k, Math.floor(x));
  const t = (x - go) * goSecs;
  // (the goes before this one have all parted; this one once its ring has closed)
  const before = Math.min(go, k);
  if (go >= k) {
    const since = (x - (k - 1)) * goSecs - wind;
    return { go: k, t, wind, parted: k, since: Math.max(0, since) };
  }
  if (t >= wind) return { go, t, wind, parted: before + 1, since: t - wind };
  const since = before > 0 ? t + goSecs - wind : Infinity;
  return { go, t, wind, parted: before, since };
}

/** A ring of wool round the roller: its middle along the axle, its radius round it, half its width. */
export interface Ring {
  z: number;
  r: number;
  half: number;
}

/**
 * The rings of wool on the roller with `parted` goes of a sheep's wool on it (of `goes`), the last
 * one `since` seconds ago: the newest right over the sheep (at z `over`), the ones before it one
 * place further each towards the near end (`roll.to`), moving there over `slide` s as a new one comes
 * (quick, then slow); the newest growing from the roller's face to its size over `grow` s. All
 * `thick` m thick at their size, and `swell` more (the roller's wool swelling as one comes).
 */
export function rollerRings(roll: RollSpot, goes: number, parted: number, since: number, over: number, o: { thick: number; grow: number; slide: number; swell: number }): Ring[] {
  const k = Math.max(1, Math.round(goes));
  const n = Math.max(0, Math.min(k, Math.round(parted)));
  if (n === 0) return [];
  const z0 = Math.max(roll.from, Math.min(roll.to, over));
  // (k rings from over the sheep to the near end, side by side, a little apart)
  const room = Math.max(0.2, roll.to - z0);
  const half = Math.min(0.4, (room / k) * 0.42);
  const step = k > 1 ? Math.max(0, room - half) / (k - 1) : 0;
  const slid = since >= o.slide ? 1 : 1 - (1 - Math.max(0, since) / Math.max(1e-3, o.slide)) ** 2;
  const grown = since >= o.grow ? 1 : Math.max(0, since) / Math.max(1e-3, o.grow);
  const out: Ring[] = [];
  for (let i = 0; i < n; i++) {
    const places = n - 1 - i;
    // (the newest is where it is from the start; the others are still on their way one place on)
    const at = i === n - 1 ? 0 : places - (1 - slid);
    const g = i === n - 1 ? grown : 1;
    out.push({ z: z0 + at * step, r: roll.round + o.thick * g * (1 + o.swell), half: half * (0.55 + 0.45 * g) });
  }
  return out;
}

/** How a ring's cotton balls look: how many, how big and how uneven, and their shades. */
export interface PuffLook {
  /** Balls in a ring; their size (radius) `thick` times 1 +- `sizeBy`. */
  many: number;
  thick: number;
  sizeBy: number;
  /** Up to so far off the ring's middle along the roller, and in or out from the roller (m). */
  along: number;
  outBy: number;
  /** Up to this share of the room between two off their even places round the roller. */
  turnBy: number;
  /** A ball grows to its size over this share of the ring's winding. */
  grow: number;
  /** About this share of the balls in the wool's middle shade, and this in its dark one (the rest light). */
  mid: number;
  dark: number;
}

/** One cotton ball of a ring round the roller. */
export interface Puff {
  /** Radians round from the roller's bottom, the way it turns (in the machine, not on the roller). */
  turn: number;
  /** Off the ring's middle along the roller (m). */
  dz: number;
  /** Its middle out from the roller's axle (m): a little over its face, so it sits on it. */
  out: number;
  /** Its size (radius, m). */
  size: number;
  /** 0 light, 1 middle, 2 dark. */
  shade: 0 | 1 | 2;
}

/** A number 0 .. 1 of its own for ring `ring`, ball `k`, `what` (the same every frame). */
function fixed(ring: number, k: number, what: number): number {
  let h = Math.imul(ring + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca77) ^ Math.imul(what + 13, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Ring `ring`'s cotton balls, `wound` of the way through winding round a roller of radius `round`
 * (1: closed; on past 1 the last of them finish growing), and `turned` radians on with the roller
 * since it closed: the balls come one after another at `from` (radians round from the roller's
 * bottom, where it meets the wool on the side its face goes up), each growing from nothing to its
 * size, and are carried up round the roller, so the first is back where it set off as the ring
 * closes. Only the balls already there.
 */
export function ringPuffs(ring: number, round: number, wound: number, turned: number, from: number, look: PuffLook): Puff[] {
  const n = Math.max(1, Math.round(look.many));
  const w = Math.max(0, wound);
  const round1 = Math.min(1, w);
  const out: Puff[] = [];
  if (!(wound > 0)) return out;
  const room = (2 * Math.PI) / n;
  for (let k = 0; k < n; k++) {
    const at = k / n;
    if (w < at) break;
    const grown = Math.min(1, (w - at) / Math.max(1e-4, look.grow));
    if (!(grown > 0)) continue;
    const size = look.thick * (1 + look.sizeBy * (2 * fixed(ring, k, 0) - 1)) * grown;
    const r = fixed(ring, k, 4);
    out.push({
      turn: from + 2 * Math.PI * (round1 - at) + turned + look.turnBy * room * (2 * fixed(ring, k, 1) - 1),
      dz: look.along * (2 * fixed(ring, k, 2) - 1),
      out: round + 0.3 * size + look.outBy * (2 * fixed(ring, k, 3) - 1) * grown,
      size,
      shade: r < look.dark ? 2 : r < look.dark + look.mid ? 1 : 0,
    });
  }
  return out;
}

/** A ring on the roller as it goes on towards the collar: where it is (0 over the sheep .. `places` in the collar), and how far squeezed in (0 .. 1). */
export interface RingPlace {
  ring: number;
  place: number;
  squeezed: number;
}

/**
 * The rings on the roller `t` s into the work: ring i begins at `births[i]` (its go's start; not
 * there before); at each of `moves` (s, in order: the later goes' starts, then the feeding ones) every
 * ring there already goes one place on, over `slide` s (quick, then slow); one that comes to place
 * `places` is squeezed in over that slide and is gone after it. Also when each ring was all in (s;
 * Infinity: not yet), oldest first.
 */
export function ringPlaces(t: number, births: readonly number[], moves: readonly number[], places: number, slide: number): { rings: RingPlace[]; inAt: number[] } {
  const rings: RingPlace[] = [];
  const inAt: number[] = [];
  const last = Math.max(1, Math.round(places));
  births.forEach((born, ring) => {
    const after = moves.filter((m) => m > born + 1e-9);
    const done = after.length >= last ? after[last - 1] + slide : Infinity;
    inAt.push(done);
    if (!(t >= born) || t >= done) return;
    let place = 0;
    for (const m of after) {
      if (t >= m + slide) place += 1;
      else if (t >= m) {
        const k = (t - m) / Math.max(1e-6, slide);
        place += 1 - (1 - k) * (1 - k);
        break;
      } else break;
    }
    rings.push({ ring, place, squeezed: Math.max(0, Math.min(1, place - (last - 1))) });
  });
  return { rings, inAt };
}

/** How the heap of wool in the press is laid out: balls in a layer, their size, the rows and how high the layers go (m, in the machine). */
export interface HeapLook {
  balls: number;
  size: number;
  sizeBy: number;
  x0: number;
  gap: number;
  rows: number;
  jitter: number;
  floor: number;
  up: number;
  step: number;
  /** The press's middle along z, and where the wool comes out of the roller's end (z, y). */
  middle: number;
  fromZ: number;
  fromY: number;
  /** Seconds a layer falls into its place, and how flat it is as it lands. */
  fall: number;
  squash: number;
}

/** One ball of the heap in the press: its middle, its radius, how tall and wide it is drawn (of its radius), and its shade. */
export interface HeapBall {
  x: number;
  y: number;
  z: number;
  size: number;
  tall: number;
  wide: number;
  shade: 0 | 1 | 2;
}

/**
 * The heap of wool in the press: a layer for each ring in (`inAt`, s; layer k the k-th), each
 * falling from the roller's end into its place over `fall` s (faster and faster), squashed as it
 * lands and back on `landed` (0 .. 1 of the way back, from the seconds since it landed); all of it
 * pressed down by the lid, whose underside is at `lid` (m): each ball as far down as the heap is
 * (its height over the floor in the same share), flatter and as much wider. `t` s into the work.
 */
export function heapBalls(t: number, inAt: readonly number[], lid: number, look: HeapLook, landed: (s: number) => number): HeapBall[] {
  const out: HeapBall[] = [];
  const n = Math.max(1, Math.round(look.balls));
  const top = look.floor + look.up + look.step * (inAt.length - 1) + look.size;
  const squeeze = lid < top ? Math.max(0.05, (lid - look.floor) / Math.max(1e-3, top - look.floor)) : 1;
  inAt.forEach((at, k) => {
    if (!(t >= at)) return;
    const s = t - at;
    const fell = Math.min(1, s / Math.max(1e-3, look.fall));
    const drop = fell * fell;
    const flat = s < look.fall ? 1 : 1 - (1 - look.squash) * (1 - landed(s - look.fall));
    for (let b = 0; b < n; b++) {
      const col = b % 3;
      const row = Math.floor(b / 3) % 2;
      const x = look.x0 + col * look.gap + look.jitter * (2 * fixed(k, b, 5) - 1);
      const z = look.middle + (row === 0 ? -1 : 1) * look.rows + look.jitter * (2 * fixed(k, b, 6) - 1);
      const y = look.floor + look.up + look.step * k;
      const fromY = look.fromY + 0.3 * (2 * fixed(k, b, 7) - 1);
      const size = look.size + look.sizeBy * (2 * fixed(k, b, 8) - 1);
      const tall = flat * squeeze;
      const r = fixed(k, b, 9);
      out.push({
        x: x * drop,
        y: fromY + (look.floor + (y - look.floor) * squeeze - fromY) * drop,
        z: look.fromZ + (z - look.fromZ) * drop,
        size,
        tall,
        wide: 1 / Math.sqrt(Math.max(0.05, tall)),
        shade: r < 0.1 ? 2 : r < 0.4 ? 1 : 0,
      });
    }
  });
  return out;
}

/** How the pusher goes out over its beat: fastest at `peak` of it, and going `end` (share of its way a share of its beat) as it ends. */
export interface PushShape {
  peak: number;
  end: number;
}

/**
 * The pusher's speed at its fastest (share of its way a share of its beat): faster and faster (evenly)
 * up to `peak` of its beat, then slowing by the same share every step of it (never stopping) to `end`
 * as it ends, all its way in its beat.
 */
function pushTop(sh: PushShape): { top: number; a: number; e: number; fall: number } {
  const a = Math.max(0.05, Math.min(0.95, sh.peak));
  const e = Math.max(1e-3, sh.end);
  // (the way it goes: top * a / 2 speeding up, (top - e) / fall slowing; all of it 1)
  const way = (top: number): number => {
    const fall = Math.log(top / e) / (1 - a);
    return (top * a) / 2 + (fall > 1e-9 ? (top - e) / fall : top * (1 - a));
  };
  let lo = e;
  let hi = 2 / a + e;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (way(mid) < 1) lo = mid;
    else hi = mid;
  }
  const top = (lo + hi) / 2;
  return { top, a, e, fall: Math.log(top / e) / (1 - a) };
}

/** The pusher's way out (0 .. 1 of it) at `u` of its beat (see pushTop). */
export function pushOut(u: number, sh: PushShape): number {
  const k = Math.max(0, Math.min(1, u));
  const { top, a, fall } = pushTop(sh);
  if (k < a) return (top * k * k) / (2 * a);
  const t = k - a;
  return Math.min(1, (top * a) / 2 + (fall > 1e-9 ? (top * (1 - Math.exp(-fall * t))) / fall : top * t));
}

/** How fast the pusher goes (share of its way a share of its beat) at `u` of its beat: pushOut's slope. */
export function pushOutRate(u: number, sh: PushShape): number {
  const k = Math.max(0, Math.min(1, u));
  const { top, a, fall } = pushTop(sh);
  return k < a ? (top * k) / a : top * Math.exp(-fall * (k - a));
}

/** How far before the slide's top edge the block is lifted onto it (m). */
const LIP = 0.15;

/** The press's floor and its right wall (folded down, a slide), and the block (m, in the machine). */
export interface SlideShape {
  /** The press's floor; the wall's hinge (the middle of its foot), half its thickness, its length. */
  floor: number;
  hingeX: number;
  hingeY: number;
  hingeHalf: number;
  long: number;
  /** How far the wall is folded down (radians from standing). */
  open: number;
  /** Half the block's width; how far past the slide's top edge its middle is once it has tipped onto the slide. */
  half: number;
  tip: number;
}

/** Where the block is on its way out: its bottom's middle (x, y) and how far it leans down to the right (radians). */
export interface BlockOut {
  x: number;
  y: number;
  lean: number;
}

/** The slide's top face: where its top edge is (x, y), the way down it (dx, dy: a unit step), the block's lean lying on it, and where it lies with its lower edge at the slide's foot (m along it). */
export function slideTop(sh: SlideShape): { px: number; py: number; dx: number; dy: number; lean: number; rest: number } {
  const dx = Math.sin(sh.open);
  const dy = Math.cos(sh.open);
  // (its foot's middle plus half its thickness, out of the face)
  return { px: sh.hingeX - dy * sh.hingeHalf, py: sh.hingeY + dx * sh.hingeHalf, dx, dy, lean: Math.max(0, sh.open - Math.PI / 2), rest: Math.max(sh.tip, sh.long - sh.half) };
}

/** The block lying on the slide, its bottom's middle `q` m down it from its top edge. */
export function onSlide(q: number, sh: SlideShape): BlockOut {
  const s = slideTop(sh);
  return { x: s.px + q * s.dx, y: s.py + q * s.dy, lean: s.lean };
}

/** How fast the block tips over the slide's top edge against how fast the pusher would take it, as it starts to and as it ends (1, 1: with the pusher all the way). */
export interface TipPace {
  in: number;
  out: number;
}

/**
 * The block of wool on its way out of the press, never in the air and never into the slide: on
 * the floor against the pusher's face (`face`, x) until its middle is over the slide's top edge;
 * then, as the pusher goes on to `faceTo`, tipping over that edge till it lies on the slide (`tip`
 * m down it). `pace` has it tip `in` times as fast as the pusher would take it as it starts to (so it
 * goes on at the speed it was pushed at) and `out` times as it ends (so it comes onto the slide at
 * the speed it goes on down it with); one smooth curve between, never behind the pusher (never into
 * it) as long as `in` >= 1 >= `out`. All in the machine's metres.
 */
export function blockOut(face: number, faceTo: number, sh: SlideShape, pace: TipPace = { in: 1, out: 1 }): BlockOut {
  const s = slideTop(sh);
  const mid = face + sh.half;
  // (the slide's top edge stands a little over the floor, the wall's thickness: the block is
  // lifted onto it over its last `LIP` m before its front gets there)
  if (mid <= s.px) return { x: mid, y: sh.floor + (s.py - sh.floor) * Math.max(0, Math.min(1, (mid + sh.half - s.px + LIP) / LIP)), lean: 0 };
  const k0 = Math.max(0, Math.min(1, (mid - s.px) / Math.max(1e-6, faceTo + sh.half - s.px)));
  // (k0 + h10 (in - 1) + h11 (out - 1): ahead of k0 all the way, for in >= 1 >= out; at most 3 each, so never back)
  const a = Math.max(1, Math.min(3, pace.in)) - 1;
  const b = Math.max(0, Math.min(1, pace.out)) - 1;
  const k = k0 + a * (k0 ** 3 - 2 * k0 * k0 + k0) + b * (k0 ** 3 - k0 * k0);
  const q = sh.tip * k;
  return { x: s.px + q * s.dx, y: s.py + q * s.dy, lean: s.lean * k };
}

/**
 * How big the block is (of its size) `t` s after any of it first shows out of the press's mouth: it
 * swells out past its size and back as much as a can does as it shows (the can springs up from `from`
 * of its size on the lift `k`: the part of that past its size, here), and is just its size again from
 * `secs` on. Never smaller than its size: in the press, before it shows, it is just its size.
 */
export function showSwell(t: number, from: number, secs: number, k: (t: number) => number): number {
  if (!(t > 0) || t >= secs) return 1;
  return 1 + Math.max(0, (1 - from) * (k(t) - 1));
}

/**
 * Whether the block (its bottom's middle at x, y, leaning `lean` down to the right; `sh.half` half
 * its width, `high` tall) is out of the way of the slide shutting: the right wall swinging up about
 * its hinge sweeps everything on that side of it within its length and thickness (`margin` more).
 */
export function clearOfWall(b: BlockOut, sh: SlideShape, high: number, margin: number): boolean {
  const r = sh.long + sh.hingeHalf + margin;
  const c = Math.cos(b.lean);
  const s = Math.sin(b.lean);
  const corners = [
    [-sh.half, 0],
    [sh.half, 0],
    [sh.half, high],
    [-sh.half, high],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i];
    const [bx, by] = corners[(i + 1) % 4];
    for (let k = 0; k < 8; k++) {
      const lx = ax + ((bx - ax) * k) / 8;
      const ly = ay + ((by - ay) * k) / 8;
      const x = b.x + lx * c + ly * s;
      const y = b.y - lx * s + ly * c;
      if (x > sh.hingeX - margin && Math.hypot(x - sh.hingeX, y - sh.hingeY) < r) return false;
    }
  }
  return true;
}

/** How the block runs down the slide once it lies on it (m along it from its top edge; s from then). */
export interface SlideRun {
  /** Where it lies on the slide as it starts down it, and how fast it goes on (m/s). */
  from: number;
  vIn: number;
  /** Where it is, and how fast it goes, `secs` s later: as it is due to hop off the slide's foot. */
  off: number;
  vOff: number;
  secs: number;
  /** Where it stops if it has to wait for room on the belt: its lower edge at the slide's foot. */
  rest: number;
}

/**
 * Where the block is down the slide `t` s after it starts down it, and how fast it goes (m, m/s):
 * from `from` at vIn to `off` at vOff over `secs` (one smooth curve, never back), then on, slowing
 * evenly, to `rest`, where it lies still (held by the slide) till it may hop off.
 */
export function slideRun(t: number, r: SlideRun): { q: number; v: number } {
  if (!(t > 0)) return { q: r.from, v: r.vIn };
  const T = Math.max(1e-6, r.secs);
  if (t < T) {
    const k = t / T;
    const h00 = 2 * k ** 3 - 3 * k * k + 1;
    const h10 = k ** 3 - 2 * k * k + k;
    const h01 = -2 * k ** 3 + 3 * k * k;
    const h11 = k ** 3 - k * k;
    const d00 = 6 * k * k - 6 * k;
    const d10 = 3 * k * k - 4 * k + 1;
    const d01 = -6 * k * k + 6 * k;
    const d11 = 3 * k * k - 2 * k;
    return {
      q: h00 * r.from + h10 * T * r.vIn + h01 * r.off + h11 * T * r.vOff,
      v: (d00 * r.from + d10 * T * r.vIn + d01 * r.off + d11 * T * r.vOff) / T,
    };
  }
  const left = Math.max(0, r.rest - r.off);
  if (!(left > 1e-6) || !(r.vOff > 1e-6)) return { q: Math.max(r.off, r.rest), v: 0 };
  // (slowing evenly to a stop just where it rests)
  const stop = (2 * left) / r.vOff;
  const s = Math.min(stop, t - T);
  const a = r.vOff / stop;
  return { q: r.off + r.vOff * s - 0.5 * a * s * s, v: Math.max(0, r.vOff - a * s) };
}

/** The block's hop off the slide's foot onto the belt (the machine's metres, s). */
export interface HopOff {
  /** Where its bottom's middle is as it sets off, how fast it goes (m/s, along the slide), its lean. */
  x0: number;
  y0: number;
  vx0: number;
  vy0: number;
  lean0: number;
  /** Where it lands (on the belt's top, where the rules put it), how fast it goes as it does. */
  x1: number;
  y1: number;
  vx1: number;
  vy1: number;
  /** Seconds it is in the air (the rules' hop). */
  secs: number;
}

/**
 * Where the block is `t` s into its hop off the slide: one smooth curve from where it was on the
 * slide, at the speed it slid, to where it lands on the belt, at the speed it lands; straightening
 * as it goes (straight by the time it is down).
 */
export function hopOff(t: number, h: HopOff): BlockOut {
  const T = Math.max(1e-6, h.secs);
  const k = Math.max(0, Math.min(1, t / T));
  const h00 = 2 * k ** 3 - 3 * k * k + 1;
  const h10 = k ** 3 - 2 * k * k + k;
  const h01 = -2 * k ** 3 + 3 * k * k;
  const h11 = k ** 3 - k * k;
  return {
    x: h00 * h.x0 + h10 * T * h.vx0 + h01 * h.x1 + h11 * T * h.vx1,
    y: h00 * h.y0 + h10 * T * h.vy0 + h01 * h.y1 + h11 * T * h.vy1,
    // (slowly at first, as it goes off the slide's foot, and slowly into straight as it comes down)
    lean: h.lean0 * (1 - k * k * (3 - 2 * k)),
  };
}

// The second level's way out, the super wool cart: who goes when (plain numbers, no three.js;
// tests/level2-out-plan.test.ts). Everything is worked out once, the moment the last card is
// bought, from where each sheep stands then:
//   - the wool first: those with wool on them, the nearest the funnel first, one after the other
//     over `woolSpread` s from `woolAt`, each bare `woolEach` s after its turn began;
//   - then the sheep themselves, one by one: the small ones first, then the middle-sized, then the
//     big ones, the nearest of each kind first. They are spread, by when each is in the funnel,
//     from the first that can be in (caught no sooner than `sheepAt`) to `lastIn`, a kind with more
//     sheep getting more of that time; within a kind they come quicker and quicker (`quicken`):
//     the first few can be counted, the last come in a string, as the power goes up; between two
//     kinds the cart takes a breath (`shift` s at least: the first of a kind leaves the ground
//     only as the last of the kind before goes in). Each is caught and
//     skids over the ground (`skid`), holds on with its hind end in the air (`cling`), and then
//     flies (`fly`) into the funnel;
//   - the cart's third gear comes in just before the first sheep of the second kind there is
//     leaves the ground (with one kind only: the middle one of them);
//   - the last of the biggest kind (the one furthest off) sticks in the funnel's lip from `stuckAt`
//     and goes in at `popAt`. With only small ones there is no sticking.
export type Kind = 'small' | 'mid' | 'big';

export interface OutSheep {
  id: number;
  x: number;
  z: number;
  kind: Kind;
  /** Wool on it now (whole layers). */
  layers: number;
}

export interface OutNumbers {
  /** The funnel's lip, on the floor's plan and its height (m). */
  mouth: { x: number; y: number; z: number };
  woolAt: number;
  woolSpread: number;
  woolEach: number;
  /** No sheep is caught before sheepAt (the second gear); all but the one that sticks are in by lastIn (s). */
  sheepAt: number;
  lastIn: number;
  stuckAt: number;
  popAt: number;
  /** The breath between two kinds (s), and how much they quicken within a kind (0: evenly; the first gap is 1 + 2 quicken of an even one, the last 1 - quicken). */
  shift: number;
  quicken: number;
  /** A kind's share of the time, for each of its sheep. */
  room: Readonly<Record<Kind, number>>;
  /** Caught, it skids so far (m) over so long (s); then holds on so long (s), by kind. */
  skid: Readonly<Record<Kind, { far: number; time: number }>>;
  cling: Readonly<Record<Kind, number>>;
  /** The flight: flyBase + flyPer per metre, at most flyMost (s). */
  flyBase: number;
  flyPer: number;
  flyMost: number;
}

export interface OutTurn {
  id: number;
  kind: Kind;
  /** Its wool comes off from woolFrom for woolEach s (null: it has none). */
  woolFrom: number | null;
  /** Caught at caughtAt (skidding slideFar m), holding on from clingAt, flying from flyFrom, in at inAt (s). */
  caughtAt: number;
  slideFar: number;
  clingAt: number;
  flyFrom: number;
  inAt: number;
  /** It sticks in the lip from inAt till popAt (the last one only). */
  stuck: boolean;
  popAt: number;
}

export interface OutPlan {
  turns: OutTurn[];
  /** When the second and the third gear come in (s). */
  gear2: number;
  gear3: number;
}

const ORDER: readonly Kind[] = ['small', 'mid', 'big'];
/** The first of a kind leaves the ground this long before the last of the kind before it is in (s). */
const LIFT_BEFORE = 0.15;
/** Of a kind with few sheep each comes at least this long after the one before, as far as there is time (s). */
const GAP_LEAST = 0.11;
/** A kind quickens in full from this many gaps on (fewer: less, evenly with one). */
const QUICKEN_FROM = 8;

const flat = (s: OutSheep, m: OutNumbers['mouth']): number => Math.hypot(s.x - m.x, s.z - m.z);

/** How long one flies from where it leaves the ground (s). */
export function flyTime(n: Pick<OutNumbers, 'flyBase' | 'flyPer' | 'flyMost'>, far: number): number {
  return Math.min(n.flyMost, n.flyBase + Math.max(0, far) * n.flyPer);
}

/** 0 .. 1 over 0 .. 1, quicker and quicker: the first steps 1 + 2 `by` times an even one, the last 1 - `by` of one (0: evenly). */
const quickening = (u: number, by: number): number => (1 - by) * u + by * (1 - (1 - u) ** 3);

/** Every sheep's turn, and the gears (pure). */
export function planOut(sheep: readonly OutSheep[], n: OutNumbers): OutPlan {
  const m = n.mouth;
  const near = (a: OutSheep, b: OutSheep): number => flat(a, m) - flat(b, m) || a.id - b.id;
  // the wool: the nearest first
  const woolly = sheep.filter((s) => s.layers >= 1).sort(near);
  const woolFrom = new Map<number, number>();
  woolly.forEach((s, i) => woolFrom.set(s.id, n.woolAt + (woolly.length > 1 ? n.woolSpread * quickening(i / (woolly.length - 1), n.quicken) : 0)));

  const kinds = ORDER.filter((k) => sheep.some((s) => s.kind === k));
  // the last one: the one furthest off of the biggest kind there is (none with only small ones)
  const biggest = kinds[kinds.length - 1];
  const last = biggest && biggest !== 'small' ? sheep.filter((s) => s.kind === biggest).sort(near).pop() : undefined;
  const groups = kinds.map((kind) => ({ kind, these: sheep.filter((s) => s.kind === kind && s !== last).sort(near) })).filter((g) => g.these.length > 0);

  /** From caught to in the funnel, as it would like it (s). */
  const lead = (s: OutSheep): { skid: number; cling: number; fly: number } => ({ skid: n.skid[s.kind].time, cling: n.cling[s.kind], fly: flyTime(n, flat(s, m) - n.skid[s.kind].far) });
  const whole = (s: OutSheep): number => {
    const l = lead(s);
    return l.skid + l.cling + l.fly;
  };

  const turns: OutTurn[] = [];
  const turnOf = (s: OutSheep, inAt: number, stuck: boolean): OutTurn => {
    // (caught no sooner than sheepAt: one with less time than it would like does it all quicker)
    const l = lead(s);
    const k = Math.min(1, Math.max(0.1, inAt - n.sheepAt - 0.02) / (l.skid + l.cling + l.fly));
    return {
      id: s.id,
      kind: s.kind,
      woolFrom: woolFrom.get(s.id) ?? null,
      caughtAt: inAt - (l.skid + l.cling + l.fly) * k,
      slideFar: n.skid[s.kind].far,
      clingAt: inAt - (l.cling + l.fly) * k,
      flyFrom: inAt - l.fly * k,
      inAt,
      stuck,
      popAt: stuck ? n.popAt : inAt,
    };
  };

  // by when each is in: from the first that can be to `end`; between two kinds a breath, and
  // long enough for the first of the next kind to leave the ground only as the last of the kind
  // before goes in (LIFT_BEFORE s before it): the kinds are seen to go one after the other
  const end = last ? Math.min(n.lastIn, n.stuckAt - 0.05) : n.lastIn;
  let gear3 = Number.NaN;
  if (groups.length > 0) {
    const first = Math.min(end, n.sheepAt + 0.02 + whole(groups[0].these[0]));
    const rooms = groups.map((g) => n.room[g.kind] * (g.these.length - 1));
    const all = rooms.reduce((a, b) => a + b, 0);
    const breaths = groups.map((g, w) => (w === 0 ? 0 : Math.max(n.shift, lead(g.these[0]).fly - LIFT_BEFORE)));
    // (with no time for all of that the breaths are the shorter)
    const most = Math.max(0, end - first) * 0.5;
    const sum = breaths.reduce((a, b) => a + b, 0);
    const short = sum > most && sum > 0 ? most / sum : 1;
    const span = Math.max(0, end - first - sum * short);
    // each kind's time: its share, but for a few sheep no less than GAP_LEAST each (they can be
    // counted), taken from the others' as far as there is that much
    const times = rooms.map((r) => (all > 0 ? (span * r) / all : 0));
    const least = groups.map((g) => Math.min(span * 0.4, GAP_LEAST * (g.these.length - 1)));
    const owed = times.reduce((a, time, w) => a + Math.max(0, least[w] - time), 0);
    const spare = times.reduce((a, time, w) => a + Math.max(0, time - least[w]), 0);
    if (owed > 0 && spare > 0) {
      const give = Math.min(1, owed / spare);
      times.forEach((time, w) => (times[w] = time < least[w] ? time + (least[w] - time) * Math.min(1, spare / owed) : time - (time - least[w]) * give));
    }
    let from = first;
    groups.forEach((g, w) => {
      from += breaths[w] * short;
      // (a few are not made to come quicker and quicker: the last two of three would come as one)
      const by = n.quicken * Math.min(1, (g.these.length - 1) / QUICKEN_FROM);
      g.these.forEach((s, i) => turns.push(turnOf(s, from + (g.these.length > 1 ? times[w] * quickening(i / (g.these.length - 1), by) : 0), false)));
      from += times[w];
    });
  }
  if (last) turns.push(turnOf(last, n.stuckAt, true));

  // the third gear: just before the first of the second kind there is leaves the ground
  const second = kinds[1];
  const lifts = turns.filter((r) => (second ? r.kind !== kinds[0] : true)).map((r) => r.flyFrom).sort((a, b) => a - b);
  if (lifts.length > 0) gear3 = (second ? lifts[0] : lifts[Math.floor(lifts.length / 2)]) - 0.08;
  if (!(gear3 > n.sheepAt + 0.1)) gear3 = Math.max(n.sheepAt + 0.1, (n.sheepAt + end) / 2);
  return { turns, gear2: n.sheepAt, gear3 };
}

/** A lamb is small, a teen middle-sized, a grown sheep big. */
export function kindOf(stage: 'lamb' | 'teen' | 'adult'): Kind {
  return stage === 'lamb' ? 'small' : stage === 'teen' ? 'mid' : 'big';
}

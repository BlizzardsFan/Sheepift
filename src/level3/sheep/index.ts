// The third level's sheep on the page (only with ?dev=level3; ../index.ts calls this): every sheep
// the line has (../api.ts) is one of the first level's own sheep, as big as it is there: the lambs
// heaped in the trough, the one each claw holds, and those in the trays, looking as the machines
// have made them (./looks.ts). Each wears a yellow strap over its middle and, from the needle on, a
// plaster on its rump (./straps.ts).
//
// The sheep are held in the sim (they do not walk, graze or think) and drawn where they are put, as
// the first level's stations put theirs (SheepAnim.placed); the one on a claw is held as the hand
// holds one (its legs hang, it swings). A sheep that is done with (canned) is kept, hidden, for the
// next one: the flock does not change size every beat.
import type { Ctx } from '../../main';
import type { StationPose } from '../../host/api';
import { sizeOf } from '../../level1/stages';
import { stageStyles } from './styles';
import { arcAt, restPose } from '../../host/index';
import { pickUp, putDown, sheepShape } from '../../sheep/anim';
import { TRAY_HIT, TRAY_LANDED, landSquash, trayKey, trayPress } from '../acts/land';
import { shiftAhead } from '../acts/shift';
import { doorAlong } from '../acts/along';
import { coatThick, coatUnder, readCoatLaw } from '../../sheep/fleece2';
import type { SheepHandle } from '../../sheep/index';
import type { Sheep, SheepSim } from '../../sheep/sim';
import { level3State } from '../api';
import type { Level3Sheep, Level3State, Level3TroughLamb, SheepForm } from '../api';
import { NEEDLE_AIM, rumpOf } from '../acts/aim';
import { CLAW_CYCLES, CLAW_READY, clawTimesOf } from '../acts/claw-cycle';
import type { ClawCycle } from '../acts/claw-cycle';
import { ACT_OF, eased } from '../acts/timeline';
import type { ActName } from '../acts/timeline';
import { level3Fx } from '../acts/fx';
import { clawNumbers, clawPick, turnToward } from '../claw-path';
import type { ClawPose } from '../claw-path';
import { CLAW_AIM, CLAW_RIGS } from '../claw-rig';
import { LAYOUT, routeAt } from '../layout';
import { FLOOR, linesBought, troughSpan } from '../scene/floor';
import { lookOf, pileSpots, sheepNumbers, sprayed } from './looks';
import type { PileSpot, SheepNumbers } from './looks';
import type { MomentKit } from './moments';
import { doorHeld } from './canner';
import { needleMoments } from './needle';
import { rollerMoments } from './rollers';
import { sprayMoments } from './spray';
import { buildStraps, bumpsOut, middleOf } from './straps';
import { bounce } from '../../stations/curves';
import { handTip, waitingSway } from './swing';
import { spitAt, spitNumbers, spitPipe } from './spit';
import { restIn, restSpot, troughQueue } from './trough-wait';
import type { QueueLamb, RestNumbers } from './trough-wait';
import { fidget, fidgetClock, fidgetNumbers } from './trough-fidget';
import type { FidgetClock } from './trough-fidget';
import { idlePose } from './idle';
import type { IdleNumbers } from './idle';
import type { StrapRow } from './straps';
import { drawnSound } from '../../audio/ui';

/** Spare sheep kept ready (born, drawn once, out of sight) for the next ones to come. */
const SPARE = 3;
/** Where the spare ones wait: far off the floor, out of the picture. */
const AWAY = { x: 0, z: -600 };

type Mode = 'spare' | 'pile' | 'taken' | 'hang' | 'drop' | 'tray';

interface Rider {
  /** Its sheep in the sim. */
  sim: number;
  /** The line's sheep it is (null: a lamb in the trough no claw has taken yet, or a spare). */
  of: number | null;
  mode: Mode;
  pose: StationPose;
  /** Where it is now (its feet), for the moves between places. */
  x: number;
  y: number;
  z: number;
  /** An arc it is on (out of the pipe, or from the claw into its tray). */
  arc: { t: number; time: number; fromX: number; fromY: number; fromZ: number; high: number } | null;
  /** In the trough: its place (an index into the trough's places); taken: where it was when the claw took it. */
  spot: number;
  takenX: number;
  takenZ: number;
  /** What it was last seen as, and seconds since that changed. */
  form: SheepForm | null;
  since: number;
  grown: boolean | null;
  tint: string | null;
  plaster: boolean;
  scraps: boolean;
  /** The spray's water has got to it and it has puffed out (in the spray, before the rules have it a ball of wool). */
  puffed: boolean;
  /** Its size against its own as it is to stay (not in the middle of a swell). */
  steady: number;
  /** It grew in the needle as the needle made it (so it does not grow again when the rules have it big). */
  grew: boolean;
  /** Its strap coming down on it (0 .. 1), its plaster going on (0 .. 1); where it hung from the claw. */
  buckle: number;
  stuck: number;
  hungY: number;
  /** In the needle of this line now (-1: not). */
  needleLine: number;
  /** Its speed while it hangs from a claw (it follows the fingertips on a spring). */
  v: { x: number; y: number; z: number };
  /** How it lay in the trough as a claw took it (to turn and rise from into hanging). */
  fromHeading: number;
  fromY: number;
  /** When it landed on its tray out of the claw (-Infinity: long ago). */
  landAt: number;
  /** When its plaster landed on its rump (Infinity: not yet). */
  stuckAt: number;
  /** Let go over its tray: how fast it is falling, and down on it yet. */
  fallV: number;
  landed: boolean;
  /** How much of its lag behind a claw's fingertips was let be last frame (the claw's pose.steady). */
  lagKept: number;
  /** Hanging from a claw: its legs and ears left behind as it is lifted and stopped (a spring on how it speeds up and down: how far and how fast), and how fast it went up last frame. */
  dangle: number;
  dangleV: number;
  upV: number;
  /** Let go off the middle of its tray (still swinging, or its tray moving on): how far off, metres, sliding to none as it falls (dropSlide). */
  offX: number;
  offZ: number;
  /** The machine it was in last frame and how far that was with it (for the moments, the first frame they come). */
  lastIn: string | null;
  lastDone: number;
}

const smooth = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

export interface Level3Riders {
  /** The sheep drawn now, for tests: the line's sheep it is (null: a lamb in the trough), where and how. */
  rows(): { sim: number; of: number | null; mode: Mode; x: number; y: number; z: number; heading: number; size: number; layers: number; tint: string | null; box: { length: number; width: number; height: number } | null; pose: Record<string, number | boolean> }[];
}

export function installLevel3Sheep(ctx: Ctx, sheep?: SheepHandle): Level3Riders | null {
  if (!sheep) return null;
  const { tune, scene, time } = ctx;
  let n: SheepNumbers = sheepNumbers(tune);
  let claw = clawNumbers(tune);
  tune.onChange((path) => {
    if (path.startsWith('level3sheep.')) n = sheepNumbers(tune);
    if (path.startsWith('level3claw.') || path.startsWith('level3actClaw.')) claw = clawNumbers(tune);
  });
  const straps = buildStraps(scene, tune);
  // (one style object for each stage, kept: ./styles.ts)
  const styles = stageStyles(tune);
  /** The style objects handed to the sheep's picture so far (for tests: it keeps one per object). */
  const stylesGiven = new Set<object>();
  const fx = level3Fx(ctx);
  /** Where a sheep's star goes: over the top of its head (or coat), starOver m clear of it. */
  const starOver = (r: Rider): number => r.y + sheep.topOf(r.sim) + tune.get('level3actFx.starOver');

  let simOf: SheepSim | null = null;
  let riders: Rider[] = [];
  const byId = new Map<number, Rider>();
  let pile: Rider[] = [];
  let first = true;

  const anim = (r: Rider) => sheep.animOf(r.sim);
  /** A sheep for the next one: a spare that has been drawn already, or none this frame (one is born for the next). */
  const take = (): Rider | null => {
    const r = riders.find((o) => o.mode === 'spare' && anim(o) !== undefined) ?? null;
    // (drawn again from this frame on: it is put where it is to be before the frame is drawn)
    if (r) sheep.setHidden(r.sim, false);
    return r;
  };
  const spares = (): void => {
    const free = riders.filter((r) => r.mode === 'spare').length;
    for (let i = free; i < SPARE; i++) {
      const s = sheep.sim.birth(AWAY.x, AWAY.z);
      // (a spare is not drawn at all: it costs no triangles while it waits)
      sheep.setHidden(s.id, true);
      riders.push({ sim: s.id, of: null, mode: 'spare', pose: { ...restPose(AWAY.x, AWAY.z, 0), show: false, grab: false }, x: AWAY.x, y: 0, z: AWAY.z, arc: null, spot: -1, takenX: 0, takenZ: 0, form: null, since: Infinity, grown: null, tint: null, plaster: false, scraps: false, puffed: false, steady: 1, grew: false, buckle: 1, stuck: 1, hungY: 0, needleLine: -1, lastIn: null, lastDone: -1, v: { x: 0, y: 0, z: 0 }, fromHeading: 0, fromY: 0, fallV: 0, landed: true, lagKept: 1, dangle: 0, dangleV: 0, upV: 0, offX: 0, offZ: 0, stuckAt: Infinity, landAt: -Infinity });
    }
  };
  const letGo = (r: Rider): void => {
    if (r.of !== null) byId.delete(r.of);
    r.of = null;
    r.needleLine = -1;
    r.mode = 'spare';
    sheep.setHidden(r.sim, true);
    r.arc = null;
    r.spot = -1;
    r.pose.show = false;
    r.x = AWAY.x;
    r.z = AWAY.z;
    r.y = 0;
  };
  /**
   * The look of a lamb or a grown sheep, at once: its size in the sim is a grown sheep's from then
   * on, and the look (./looks.ts) has it grow from a lamb's size into it, once past and back.
   */
  const dress = (r: Rider, grown: boolean): void => {
    if (r.grown === grown) return;
    r.grown = grown;
    const s = sheep.sim.get(r.sim);
    if (!s) return;
    const stage = grown ? 'adult' : 'lamb';
    const style = styles.of(stage);
    stylesGiven.add(style);
    sheep.setStyle(r.sim, style);
    sheep.sim.setSize(r.sim, sizeOf(tune, stage, s.bodySeed));
    const a = anim(r);
    if (!a) return;
    a.grow.x = s.scale;
    a.grow.v = 0;
    a.growing = null;
  };
  const tint = (r: Rider, colour: string | null): void => {
    if (r.tint === colour) return;
    r.tint = colour;
    sheep.setTint(r.sim, colour);
  };
  /** A rider made ready for a new sheep: a lamb, nothing on it. */
  const fresh = (r: Rider): void => {
    dress(r, false);
    tint(r, null);
    const a = anim(r);
    if (a) {
      a.popT = Infinity;
      a.shiverT = Infinity;
      a.squash.x = 0;
      a.squash.v = 0;
    }
    r.form = null;
    r.since = Infinity;
    r.plaster = false;
    r.scraps = false;
    r.puffed = false;
    r.grew = false;
    r.buckle = 1;
    r.stuck = 1;
    r.stuckAt = Infinity;
    r.steady = 1;
    r.arc = null;
    Object.assign(r.pose, restPose(r.x, r.z, 0), { grab: false });
  };

  // ----- the trough
  let spotsKey = '';
  let spots: PileSpot[] = [];
  let mouth = { x: FLOOR.trough, z: 0 };
  const troughPlaces = (state: Level3State): void => {
    const built = state.lines.filter((l) => l.built).map((l) => l.index);
    const key = `${built.join(',')} ${state.stores.pile.cap} ${n.pileAcross} ${n.pileGap} ${n.pileRise}`;
    if (key === spotsKey) return;
    spotsKey = key;
    const t = troughSpan(FLOOR, linesBought(FLOOR, built.length), tune.get('level3scene.troughPast'));
    // (as the floor has the pipe: down to the trough's floor just past its far end, ./scene/lines.ts)
    const pipeFrom = FLOOR.clone.z + tune.get('level3scene.cloneDeep') / 2 - 0.3;
    mouth = { x: FLOOR.trough, z: Math.max(t.from + 1.2, pipeFrom + 1.2) };
    const inner = tune.get('level3scene.troughWide') / 2 - 0.5;
    spots = pileSpots(FLOOR.trough, t.from + 0.3, t.to - 0.3, built.map((i) => clawPick(LAYOUT, i).z), Math.max(1, state.stores.pile.cap) + 4, {
      across: Math.min(n.pileAcross, Math.max(1, Math.floor((2 * inner) / (n.pileGap * 0.85)) + 1)),
      gap: n.pileGap,
      rise: n.pileRise,
    });
  };
  /**
   * How a lamb lies in the trough: across it (they lie close, a metre apart, and a lamb is about 1.4 m
   * long), heads to one side or the other by turns, a little askew.
   */
  const across = (id: number): number => {
    const { from, to } = LAYOUT.trough;
    const along = Math.atan2(to.x - from.x, to.z - from.z);
    const skew = (((id * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.5;
    return along + (id % 2 === 0 ? Math.PI / 2 : -Math.PI / 2) + skew;
  };
  /** A point `s` metres along the trough from its far end (as state.trough has them). */
  const troughAt = (s: number): { x: number; z: number } => {
    const { from, to } = LAYOUT.trough;
    const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    return { x: from.x + ((to.x - from.x) * s) / len, z: from.z + ((to.z - from.z) * s) / len };
  };
  const freeSpot = (): number => {
    const used = new Set(pile.map((r) => r.spot));
    for (let i = 0; i < spots.length; i++) if (!used.has(i)) return i;
    return spots.length - 1;
  };
  const moveUp = (): void => {
    const used = new Set(pile.map((r) => r.spot));
    for (let i = 0; i < spots.length; i++) {
      if (used.has(i)) continue;
      const to = spots[i];
      let best: Rider | null = null;
      for (const r of pile) {
        if (r.arc || r.spot <= i || r.z > to.z + 1e-3) continue;
        if (!best || r.z > best.z) best = r;
      }
      if (!best) continue;
      used.delete(best.spot);
      best.spot = i;
      used.add(i);
    }
  };
  /** The lamb a claw takes: of those in the trough, the last to lie down near where it takes them (or the nearest of all). */
  const pileFor = (line: number): Rider | null => {
    if (pile.length === 0) return null;
    const p = clawPick(LAYOUT, line);
    const near = (r: Rider): number => Math.hypot(r.x - p.x, r.z - p.z);
    const close = pile.filter((r) => near(r) < n.pileGap * 2.5);
    const r = close.length > 0 ? close.reduce((a, b) => (b.spot > a.spot ? b : a)) : pile.reduce((a, b) => (near(b) < near(a) ? b : a));
    pile = pile.filter((o) => o !== r);
    return r;
  };

  /** Into the sim and the picture: where it is now and how. */
  const show = (r: Rider, heading: number, placed: boolean): void => {
    const sim = sheep.sim;
    sim.carry(r.sim, r.x, r.z);
    sim.face(r.sim, heading);
    const a = anim(r);
    if (!a) return;
    a.placed = placed ? r.pose : null;
    a.lift = r.y;
    // (held by a claw: as the hand holds one, but no bigger than it is)
    a.holdFade = 1;
    r.pose.x = r.x;
    r.pose.z = r.z;
    r.pose.y = r.y;
    r.pose.heading = heading;
  };

  const lying = (r: Rider): void => {
    Object.assign(r.pose, { show: true, squash: n.pileSquash, tuck: 1, shut: true, headDown: 0.35, pitch: 0, roll: 0, sway: 0, layers: n.lambLayers, swell: 0, size: 1 });
  };

  const step = (dt: number): void => {
    const state = level3State();
    // (when the belts last set off and stopped, for the sheep on them)
    if (state.beat.phase !== phaseWas) {
      if (state.beat.phase === 'move') beltStartAt = time.now;
      else if (phaseWas !== null) beltStopAt = time.now;
      phaseWas = state.beat.phase;
    }
    if (sheep.sim !== simOf) {
      // a new flock (the sim was made anew): ours are gone with the old one
      simOf = sheep.sim;
      riders = [];
      byId.clear();
      pile = [];
      first = true;
    }
    spares();
    if (state.lines.length === 0) return;
    troughPlaces(state);
    // the claws, where they are in their rounds (../acts/claw-cycle.ts: the same as the claws are drawn)
    const cycles = CLAW_CYCLES.of(state, claw.acts, clawTimesOf(tune));
    const rigs = CLAW_RIGS.of(state, cycles, LAYOUT, claw, tune);
    const claws = new Map<number, { pose: ClawPose; cycle: ClawCycle }>();
    for (const l of state.lines) {
      const cycle = cycles[l.index];
      const pose = rigs[l.index];
      if (l.built && cycle && pose) claws.set(l.index, { pose, cycle });
    }
    // (where the lamb each claw is to take is drawn, said again below for the claws next frame: the
    // one it has started on first, else one coming for it along the trough)
    CLAW_AIM.clear();
    const aimRank = new Map<number, number>();
    const aimAt = (line: number, x: number, z: number, rank: number, heading?: number): void => {
      if ((aimRank.get(line) ?? Infinity) <= rank) return;
      aimRank.set(line, rank);
      // (and which way it lies: the claw turns its hand to lie the same way before it goes down)
      CLAW_AIM.set(line, heading === undefined ? { x, z } : { x, z, heading });
    };
    const rn: RestNumbers = {
      alongMin: tune.get('level3actClaw.restAlongMin'),
      alongMax: tune.get('level3actClaw.restAlongMax'),
      acrossMin: tune.get('level3actClaw.restAcrossMin'),
      acrossMax: tune.get('level3actClaw.restAcrossMax'),
      turn: tune.get('level3actClaw.restTurn'),
      within: tune.get('level3actClaw.restIn'),
    };
    /** Lamb `id`, `s` metres along the trough on its way to line `line`'s pick: where it is drawn (its rest spot eased in near the pick) and how much it is turned. */
    const restAt = (id: number, line: number, s: number): { x: number; z: number; turn: number } => {
      const pick = state.trough.picks[line] ?? s;
      const k = restIn(s, pick, rn.within);
      const o = restSpot(id, rn);
      return restPlaced(id, line, s + o.along * k, k);
    };
    /** Lamb `id` drawn `along` metres along the trough (its own spot near line `line`'s pick already in that), `k` of the way into that spot: where, and how much it is turned. */
    const restPlaced = (id: number, line: number, along: number, k: number): { x: number; z: number; turn: number } => {
      const o = restSpot(id, rn);
      const at = troughAt(along);
      // (across: towards the line's claw post)
      const { from, to } = LAYOUT.trough;
      const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      let ax = -(to.z - from.z) / len;
      let az = (to.x - from.x) / len;
      const post = LAYOUT.lines[line]?.claw ?? at;
      if ((post.x - at.x) * ax + (post.z - at.z) * az < 0) {
        ax = -ax;
        az = -az;
      }
      return { x: at.x + ax * o.across * k, z: at.z + az * o.across * k, turn: o.turn * k };
    };
    // (said again below by each lamb a claw has taken and not yet got hold of)
    CLAW_READY.clear();

    // the trough as the rules have it, lamb by lamb (state.trough; tune level3sheep.troughFromState):
    // a rider for each, by its id, which it keeps on the claw and in the trays
    const fromState = tune.get('level3sheep.troughFromState');
    const inTrough = new Map<number, Level3TroughLamb>();
    const live = new Set<number>();
    if (fromState) {
      for (const l of state.trough.lambs) {
        inTrough.set(l.id, l);
        live.add(l.id);
        if (byId.has(l.id)) continue;
        const r = take();
        if (!r) continue;
        const at = troughAt(l.s);
        r.x = at.x;
        r.z = at.z;
        r.y = n.floorUp;
        fresh(r);
        r.of = l.id;
        r.mode = 'pile';
        // (one just out of the pipe drops into the trough)
        r.arc = first || Math.abs(l.s - state.trough.drop) > 1 ? null : { t: 0, time: n.spitTime, fromX: at.x, fromY: n.floorUp, fromZ: at.z, high: 0 };
        lying(r);
        byId.set(l.id, r);
      }
      pile = [];
    }

    // the line's sheep: a rider each (a lamb a claw has just taken is one of those in the trough)
    for (const s of state.sheep) {
      live.add(s.id);
      if (byId.has(s.id)) continue;
      const r = s.on === 'claw' && !first && !fromState ? pileFor(s.line) ?? take() : take();
      if (!r) continue;
      if (r.mode === 'spare') {
        const p = s.on === 'claw' ? clawPick(LAYOUT, s.line) : routeAt(LAYOUT.lines[s.line].belt, s.s);
        r.x = p.x;
        r.z = p.z;
        r.y = n.floorUp;
        fresh(r);
        if (s.on === 'claw') lying(r);
      }
      r.of = s.id;
      r.mode = s.on === 'claw' ? 'taken' : 'tray';
      r.takenX = r.x;
      r.takenZ = r.z;
      byId.set(s.id, r);
    }
    for (const r of riders) if (r.of !== null && !live.has(r.of)) letGo(r);

    // the trough: as many lambs as it has (those just out of the pipe drop into it); with the
    // trough from the state, none of this: they are where the state has them
    const want = fromState ? 0 : state.stores.pile.count;
    while (pile.length > want) {
      const last = pile.reduce((a, b) => (b.spot > a.spot ? b : a));
      pile = pile.filter((o) => o !== last);
      letGo(last);
    }
    while (pile.length < want) {
      const r = take();
      if (!r) break;
      r.spot = freeSpot();
      const at = first ? spots[r.spot] : { x: mouth.x, z: mouth.z, up: 0 };
      r.x = at.x;
      r.z = at.z;
      r.y = n.floorUp + at.up;
      fresh(r);
      r.mode = 'pile';
      if (!first) r.arc = { t: 0, time: n.spitTime, fromX: mouth.x, fromY: n.floorUp, fromZ: mouth.z, high: 0 };
      lying(r);
      pile.push(r);
    }
    // the trough's floor carries them on: a place nearer a claw that has come free goes to the
    // nearest lamb behind it (towards the pipe), which slides up into it; the new ones stay at the back
    if (!first && !fromState) moveUp();

    const sheepOf = new Map(state.sheep.map((s) => [s.id, s]));
    const top = tune.get('level3.trayTop') - n.trayDip;
    // the trough's queue as drawn (./trough-wait.ts troughQueue): every lamb in it, and every one the
    // rules have taken out of it that the claw has not lifted yet (it lies on, going to where it lies
    // for the claw). Each goes towards where the rules have it (its own spot near its pick in that),
    // but only ever on, a lamb's room behind the one drawn in front, starting and stopping gently:
    // the rules take a lamb out a little before the claw's hand is on it and close up behind it at
    // once, and the one behind went back up to 0.59 m in a frame, two stood on one spot, and they
    // went from standing to 2 m/s in a frame.
    const queueWant = new Map<number, { want: number; line: number }>();
    if (fromState) {
      for (const l of state.trough.lambs) {
        const pick = state.trough.picks[l.line] ?? l.s;
        queueWant.set(l.id, { want: l.line >= 0 ? l.s + restSpot(l.id, rn).along * restIn(l.s, pick, rn.within) : l.s, line: l.line });
      }
      for (const s of state.sheep) {
        const cl = claws.get(s.line);
        const r = byId.get(s.id);
        if (!cl || !r || (r.mode !== 'taken' && r.mode !== 'pile') || inTrough.has(s.id) || cl.cycle.hand === s.id) continue;
        if (s.on === 'claw' || cl.cycle.letting === s.id) queueWant.set(s.id, { want: (state.trough.picks[s.line] ?? 0) + restSpot(s.id, rn).along, line: s.line });
      }
    }
    const queued = troughQueue(
      [...queueWant].map(([id, w]) => ({ id, want: w.want, was: first ? null : (troughDrawnAt.get(id) ?? null) })),
      [],
      dt,
      { room: state.trough.room, most: tune.get('level3troughQueue.most'), accel: tune.get('level3troughQueue.accel') },
    );
    troughDrawnAt.clear();
    for (const [id, q] of queued) troughDrawnAt.set(id, q);
    /** Lamb `id` where the drawn queue has it: where, how much it is turned, and whether it has come to where it lies for its claw. */
    const queueAt = (id: number): { x: number; z: number; turn: number; there: boolean } | null => {
      const q = queued.get(id);
      const w = queueWant.get(id);
      if (!q || !w) return null;
      const there = Math.abs(w.want - q.at) < 0.05 && q.v < 0.1;
      // (no line for it now: out of its own spot by the last one it had, eased, not in a frame)
      if (w.line >= 0) restLines.set(id, w.line);
      const line = restLines.get(id) ?? -1;
      if (line < 0) return { ...troughAt(q.at), turn: 0, there };
      // (how far into its own spot: as far as the rules' place it is drawn for is, near enough)
      const pick = state.trough.picks[line] ?? q.at;
      const along = restSpot(id, rn).along;
      const kWant = w.line < 0 ? 0 : restIn(q.at - along * restIn(q.at, pick, rn.within), pick, rn.within);
      // (eased: the rules give a lamb on its way to another line's pick now and then, and its own
      // spot by the old one went in a frame, 0.1 m across and half a radian round)
      const kWas = restKs.get(id) ?? kWant;
      const most = tune.get('level3troughQueue.restRate') * dt;
      const k = kWas + Math.max(-most, Math.min(most, kWant - kWas));
      restKs.set(id, k);
      return { ...restPlaced(id, line, q.at, k), there: there && Math.abs(k - kWant) < 0.02 };
    };
    // a lamb in the trough is not still (./trough-fidget.ts): it looks about, flicks its ears,
    // blinks, sways, lifts a foot, shuffles half a step, each its own way; it holds still, looking
    // up, once a claw is coming for it, so the claw goes down on it where it is
    const fn = fidgetNumbers(tune);
    for (const id of fidgetClocks.keys()) if (!queued.has(id)) fidgetClocks.delete(id);
    for (const id of restKs.keys()) if (!queued.has(id)) restKs.delete(id);
    for (const id of restLines.keys()) if (!queued.has(id)) restLines.delete(id);
    /** Lamb `id` (rider `r`, lying in the trough as lying() has it) alive this frame: its pose so, and how far it is off where it lies and how much turned. */
    const alive = (r: Rider, id: number, coming: boolean): { dx: number; dz: number; turn: number; still: boolean } => {
      const c = fidgetClock(fidgetClocks.get(id) ?? { t: 0, hush: 0 }, dt, coming, fn.still);
      fidgetClocks.set(id, c);
      const f = fidget(id, c.t, c.hush, fn);
      Object.assign(r.pose, { headTurn: f.headTurn, headDown: r.pose.headDown + f.headDown, ears: f.ears, roll: f.roll, tuck: Math.max(0, r.pose.tuck - f.tuck), shut: f.shut });
      // (its half steps across the trough only: along it, it goes only as the queue does, only on
      // and a lamb's room from the next)
      const { from, to } = LAYOUT.trough;
      const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const ux = (to.x - from.x) / len;
      const uz = (to.z - from.z) / len;
      const along = f.dx * ux + f.dz * uz;
      return { dx: f.dx - along * ux, dz: f.dz - along * uz, turn: f.turn, still: c.hush >= 1 };
    };
    for (const r of riders) {
      r.since += dt;
      if (r.mode === 'spare') {
        show(r, 0, true);
        continue;
      }
      const lamb = r.of === null ? undefined : inTrough.get(r.of);
      // (out of the trough's list, or a claw has started on it: the claw's to draw, in the trough until it shuts on it)
      if (fromState && r.mode === 'pile' && (!lamb || sheepOf.get(r.of ?? -1)?.on === 'claw')) {
        if (r.of !== null && sheepOf.has(r.of)) r.mode = 'taken';
        else continue;
      }
      if (r.mode === 'pile' && lamb) {
        // where the drawn queue has it (dropping in from the pipe first); one coming for a claw:
        // towards where it lies for it, and the claw goes along over it
        const at = queueAt(lamb.id) ?? (lamb.line >= 0 ? restAt(lamb.id, lamb.line, lamb.s) : { ...troughAt(lamb.s), turn: 0 });
        lying(r);
        // (not yet taken: still its own self, standing at its pick too, for there it waits only on a
        // claw still busy with the one before, seconds at times; it holds still once taken, below,
        // and that claw has its last lamb to let down first, longer than the lamb takes to settle)
        const fid = alive(r, lamb.id, false);
        r.x = at.x + fid.dx;
        r.z = at.z + fid.dz;
        const heading = across(lamb.id) + at.turn + fid.turn;
        if (lamb.line >= 0) aimAt(lamb.line, r.x, r.z, 1, heading);
        if (r.arc) {
          // out of the pipe's mouth and down to where the trough's floor has carried it by then (./spit.ts)
          const f = r.arc;
          f.t += dt;
          const u = Math.min(1, f.t / f.time);
          const p = spitAt(u, spitPipe(tune, FLOOR.trough, FLOOR.clone.z), { x: r.x, y: n.floorUp, z: r.z }, (sheep.sizeOf(r.sim)?.height ?? 0.9) / 2, spitNumbers(tune));
          r.x = p.x;
          r.z = p.z;
          r.y = p.y;
          r.pose.size = p.size;
          r.pose.squash += p.stretch;
          if (u >= 1) {
            r.arc = null;
            const a = anim(r);
            if (a) putDown(a, sheep.look);
          }
        } else r.y = n.floorUp;
        show(r, heading, true);
        continue;
      }
      if (r.mode === 'pile') {
        const spot = spots[Math.min(r.spot, spots.length - 1)];
        if (r.arc) {
          // out of the pipe: onto the trough's floor in front of it
          const f = r.arc;
          f.t += dt;
          const u = Math.min(1, f.t / f.time);
          const p = spitAt(u, spitPipe(tune, FLOOR.trough, FLOOR.clone.z), { x: mouth.x, y: n.floorUp, z: mouth.z + 1.4 * u }, (sheep.sizeOf(r.sim)?.height ?? 0.9) / 2, spitNumbers(tune));
          r.x = p.x;
          r.z = p.z;
          r.y = p.y;
          if (u >= 1) {
            r.arc = null;
            const a = anim(r);
            if (a) putDown(a, sheep.look);
          }
        } else {
          // the trough's floor carries it to its place, and it climbs onto the heap there
          const dx = spot.x - r.x;
          const dz = spot.z - r.z;
          const far = Math.hypot(dx, dz);
          const go = Math.min(far, n.slide * dt);
          if (far > 1e-6) {
            r.x += (dx / far) * go;
            r.z += (dz / far) * go;
          }
          const left = Math.hypot(spot.x - r.x, spot.z - r.z);
          r.y = n.floorUp + spot.up * (1 - smooth(left / 1.2));
        }
        // pressed in where a claw's hand goes down into the heap
        let dent = 0;
        for (const [, c] of claws) {
          if (c.pose.dent <= 0) continue;
          const p = c.pose.tip;
          dent = Math.max(dent, c.pose.dent * Math.max(0, 1 - Math.hypot(r.x - p.x, r.z - p.z) / (n.pileGap * 1.6)));
        }
        const yHere = r.y;
        r.y -= dent * tune.get('level3actClaw.dentDeep');
        lying(r);
        show(r, (r.sim * 2.39996) % (2 * Math.PI), true);
        r.y = yHere;
        continue;
      }
      const s = r.of === null ? undefined : sheepOf.get(r.of);
      if (!s) continue;
      if (s.on === 'claw') {
        const cl = claws.get(s.line);
        if (!cl) continue;
        const c = cl.pose;
        const still = inTrough.get(s.id);
        // (the claw still letting the one before down onto its tray: this one is not in its hand yet,
        // it waits where it is; else the two hung from the same fingertips)
        const held = cl.cycle.hand === s.id;
        if (!held && still) {
          // taken, still in the trough where the drawn queue has it: the claw comes down once it
          // waits at the pick, drawn there too
          const q = queueAt(still.id);
          const at = q ?? restAt(still.id, s.line, still.s);
          lying(r);
          // (holding still where it is now, looking up at the claw: the claw goes down once it is still)
          const fid = alive(r, still.id, true);
          r.x = at.x + fid.dx;
          r.z = at.z + fid.dz;
          r.y = n.floorUp;
          const heading = across(still.id) + at.turn + fid.turn;
          CLAW_READY.set(s.line, still.waiting && (q?.there ?? true) && fid.still);
          aimAt(s.line, r.x, r.z, 0, heading);
          r.mode = 'taken';
          show(r, heading, true);
          continue;
        }
        const q = held ? null : queueAt(s.id);
        if (q) {
          // taken out of the trough by the rules, the claw not on it yet: it lies on in the drawn
          // queue, going on to where the claw comes down (the claw waits over the trough until it is
          // there: ../acts/claw-cycle.ts)
          lying(r);
          const fid = alive(r, s.id, true);
          r.x = q.x + fid.dx;
          r.z = q.z + fid.dz;
          // (lying as it lay in the trough: not turned in a jump as it leaves the rules' trough)
          const heading = across(s.id) + q.turn + fid.turn;
          CLAW_READY.set(s.line, q.there && fid.still);
          aimAt(s.line, r.x, r.z, 0, heading);
          r.y = r.y + (n.floorUp - r.y) * Math.min(1, dt * 8);
          r.mode = 'taken';
          show(r, heading, true);
          continue;
        }
        if (!held) {
          // taken: the trough's floor brings it to where the claw comes down, no faster than it goes
          // (the claw waits over the trough until it is there: ../acts/claw-cycle.ts)
          const p = restAt(s.id, s.line, state.trough.picks[s.line] ?? 0);
          const dx = p.x - r.x;
          const dz = p.z - r.z;
          const far = Math.hypot(dx, dz);
          const go = Math.min(far, n.slide * dt);
          if (far > 1e-6) {
            r.x += (dx / far) * go;
            r.z += (dz / far) * go;
          }
          CLAW_READY.set(s.line, far - go < 0.05);
          aimAt(s.line, r.x, r.z, 0);
          r.y = r.y + (n.floorUp - r.y) * Math.min(1, dt * 8);
          r.mode = 'taken';
          lying(r);
          show(r, (r.sim * 2.39996) % (2 * Math.PI), true);
          continue;
        }
        hang(r, c, cl.cycle, dt);
        continue;
      }
      // in a tray (as far on as its tray is drawn: easing off and in between stops, ../acts/shift.ts)
      const at = routeAt(LAYOUT.lines[s.line].belt, s.s + shiftAhead(state.beat.move, state.pitch, tune.get('level3tray.ease')));
      const cl = claws.get(s.line);
      r.buckle = 1;
      if (cl && cl.cycle.letting === s.id && (r.mode === 'hang' || r.mode === 'taken' || r.mode === 'tray')) {
        if (cl.cycle.hand === s.id) {
          // put in the tray by the rules, still in the claw's hand: let down onto it
          hang(r, cl.pose, cl.cycle, dt);
          continue;
        }
        if (r.mode === 'taken') {
          // put in the tray by the rules before the claw (behind them) has even shut on it: it lies
          // where it was until the claw comes and takes it, as for any other
          r.mode = 'taken';
          aimAt(s.line, r.x, r.z, 0);
          lying(r);
          show(r, (r.sim * 2.39996) % (2 * Math.PI), true);
          continue;
        }
        // let go: it falls the last bit onto the tray (as the first level's hand lets one fall:
        // grab.gravity), and lands pressed, springing back (landed()); its strap comes down on it
        if (r.mode !== 'tray') {
          r.fallV = 0;
          r.landed = false;
          // (let go where it was drawn: it slides the rest of the way onto its tray as it falls, never in a jump)
          r.offX = r.x - at.x;
          r.offZ = r.z - at.z;
        }
        r.mode = 'tray';
        r.arc = null;
        slideOn(r, at, dt);
        if (!r.landed) {
          r.fallV += tune.get('grab.gravity') * dt;
          r.hungY -= r.fallV * dt;
          if (r.hungY <= top) {
            r.hungY = top;
            r.landed = true;
            // (landed: pressed and springing back, the tray under it pressed too, and bits of wool at
            // its feet: what is seen of a fall at the game's own size)
            r.landAt = time.now;
            TRAY_LANDED.set(s.line, time.now);
            drawnSound('l3-claw-put');
            fx.bits(s.line, r.x, top + 0.15, r.z, 0.9, r.sim * 7 + 5, Math.round(tune.get('level3actClaw.landBits')));
          }
        }
        r.y = r.hungY;
        r.pose.tuck = 0;
        r.buckle = Math.max(0, cl.pose.strap);
        // (the frame it is on, the strap bounces)
        if (r.buckle < 1) strapOn.delete(r);
        else if (!strapOn.has(r)) strapOn.set(r, time.now);
        tray(r, s, first);
        // (falling, its legs out: drawn a little taller)
        if (!r.landed) r.pose.squash += tune.get('level3actClaw.fallStretch');
        landed(r, s);
        if (r.landed) idle(r, s, dt);
        else r.pose.headTurn = 0;
        // (let go before it was all the way round, the claw hurried: it finishes turning on its tray, at the same pace)
        r.fromHeading = turnToward(r.fromHeading, at.turn, tune.get('level3actClaw.turnMost') * dt);
        show(r, r.fromHeading, true);
        continue;
      }
      if (r.mode === 'hang' || r.mode === 'taken') {
        // let go: it hops into its tray
        r.mode = 'drop';
        r.arc = { t: 0, time: n.dropTime, fromX: r.x, fromY: r.y, fromZ: r.z, high: n.dropHigh };
      }
      // (hopping in, it turns from how it was held to the way the belt goes as it goes: not in a jump)
      let face = at.turn;
      if (r.mode === 'drop' && r.arc) {
        const f = r.arc;
        f.t += dt;
        const u = Math.min(1, f.t / f.time);
        face = turnTo(r.fromHeading, at.turn, eased('inOut', u));
        r.x = f.fromX + (at.x - f.fromX) * u;
        r.z = f.fromZ + (at.z - f.fromZ) * u;
        r.y = arcAt(u, f.fromY, top, f.high);
        r.pose.tuck = Math.sin(Math.PI * u);
        if (u >= 1) {
          r.arc = null;
          r.mode = 'tray';
          const a = anim(r);
          if (a) putDown(a, sheep.look);
        }
      } else {
        r.mode = 'tray';
        slideOn(r, at, dt);
        r.y = top;
        r.pose.tuck = 0;
      }
      tray(r, s, first);
      landed(r, s);
      idle(r, s, dt);
      show(r, face, true);
    }
    first = false;
  };

  /** On its tray, drawn as far off its middle as it is still let go off it (r.offX / offZ), that sliding to none at dropSlide m a second. */
  const slideOn = (r: Rider, at: { x: number; z: number }, dt: number): void => {
    const off = Math.hypot(r.offX, r.offZ);
    if (off > 0) {
      const k = Math.max(0, off - tune.get('level3actClaw.dropSlide') * dt) / off;
      r.offX *= k;
      r.offZ *= k;
    }
    r.x = at.x + r.offX;
    r.z = at.z + r.offZ;
  };
  /** From heading a to b the short way round, `k` of the way. */
  const turnTo = (a: number, b: number, k: number): number => {
    let d = (b - a) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return a + d * k;
  };
  /** On the claw: it hangs from the fingertips by its back, pressed as they shut on it. */
  const hang = (r: Rider, c: ClawPose, cycle: ClawCycle, dt: number): void => {
    const u = cycle.u;
    // (the frame the fingers shut on it: pulled long, kicking, as the first level's hand takes one)
    const a = anim(r);
    const tx = c.tip.x;
    const ty = c.tip.y + n.grip - sheep.topOf(r.sim);
    const tz = c.tip.z;
    const fresh = r.mode !== 'hang';
    if (r.mode !== 'hang') {
      if (a && r.mode === 'taken') {
        pickUp(a, sheep.look);
        // (where it lay, to turn and stretch from it into hanging: not all in one frame)
        r.fromHeading = sheep.sim.get(r.sim)?.heading ?? 0;
      }
      // (taken up from wherever it was; not from where the last lamb this rider drew was)
      r.fromY = r.mode === 'taken' || r.mode === 'pile' ? r.y : ty;
      r.x = tx;
      r.y = ty;
      r.z = tz;
      r.v.x = r.v.y = r.v.z = 0;
      r.lagKept = c.steady;
      r.offX = r.offZ = 0;
    } else {
      // it follows the fingertips on a spring, a little behind and past them, as the first level's
      // hand-held sheep follows the hand (tune grab.follow / followDamping)
      const w = tune.get('grab.follow');
      const zeta = tune.get('grab.followDamping');
      const h = Math.min(dt, 1 / 30);
      for (const [k, t] of [['x', tx], ['y', ty], ['z', tz]] as const) {
        r.v[k] += (w * w * (t - r[k]) - 2 * zeta * w * r.v[k]) * h;
        r[k] += r.v[k] * h;
      }
      // (never more than hangLag m from where it hangs: the arm swings far quicker than a hand)
      const most = tune.get('level3actClaw.hangLag');
      const dx = r.x - tx;
      const dy = r.y - ty;
      const dz = r.z - tz;
      const far = Math.hypot(dx, dy, dz);
      if (far > most) {
        const k = most / far;
        r.x = tx + dx * k;
        r.y = ty + dy * k;
        r.z = tz + dz * k;
      }
      // (let down over the tray, its lag dies away with the hand's swing: let go under the fingertips)
      const keep = r.lagKept > 1e-9 ? c.steady / r.lagKept : c.steady > 1e-9 ? 1 : 0;
      if (keep < 1) {
        r.x = tx + (r.x - tx) * keep;
        r.y = ty + (r.y - ty) * keep;
        r.z = tz + (r.z - tz) * keep;
        r.v.x *= keep;
        r.v.y *= keep;
        r.v.z *= keep;
      }
      r.lagKept = c.steady;
    }
    r.mode = 'hang';
    // its legs and ears left behind as it speeds up and slows down going up and down (a spring on
    // how it speeds up: lifted, they hang down and its ears flop; stopped at the top, they swing up
    // and settle). Only once it has been in the hand a frame.
    const upV = fresh || !(dt > 0) ? 0 : (r.y - r.hungY) / dt;
    const upA = fresh || !(dt > 0) ? 0 : (upV - r.upV) / dt;
    if (fresh) r.dangle = r.dangleV = 0;
    r.upV = upV;
    {
      const w = 2 * Math.PI * tune.get('level3actClaw.dangleHz');
      const zeta = tune.get('level3actClaw.dangleDamping');
      const want = Math.max(-1, Math.min(1, -upA * tune.get('level3actClaw.dangleGain')));
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        r.dangleV += (w * w * (want - r.dangle) - 2 * zeta * w * r.dangleV) * h;
        r.dangle = Math.max(-1.5, Math.min(1.5, r.dangle + r.dangleV * h));
      }
    }
    const dangleEars = tune.get('level3actClaw.dangleEars') * r.dangle;
    const dangleLegs = tune.get('level3actClaw.dangleLegs') * r.dangle;
    r.hungY = r.y;
    // just taken: from lying in the trough (pressed, legs tucked, eyes shut, across it) into
    // hanging, over a few frames (from the fingers shutting to taketurn of the round later)
    const pinch = claw.acts.get('claw').beats.pinch;
    const hangTuck = tune.get('level3actClaw.hangTuck');
    // (only after the fingers shut on it, late in the round: the round goes on from 0 with it in hand)
    const k = u < pinch.from ? 1 : eased('inOut', Math.max(0, Math.min(1, (u - pinch.from) / Math.max(1e-3, tune.get('level3actClaw.takeTurn')))));
    if (k < 1) {
      const mix = (a0: number, a1: number): number => a0 + (a1 - a0) * k;
      Object.assign(r.pose, { squash: mix(n.pileSquash, 0), tuck: Math.max(0, Math.min(1, mix(1, hangTuck) + dangleLegs)), shut: k < 0.5, headDown: mix(0.35, 0), headTurn: mix(r.pose.headTurn ?? 0, 0), ears: dangleEars, pitch: 0, roll: 0, sway: 0, layers: n.lambLayers, swell: 0, size: 1 });
      // (drawn between where it lay and where it hangs; the spring keeps its own place)
      const held = r.y;
      // (never below where it lay: the fingertips are down in the heap as they shut, and it was drawn
      // sunk into the trough's floor for a few frames)
      r.y = Math.max(r.fromY, r.fromY + (held - r.fromY) * k);
      // (to lying as the hand has it: the hand turned to lie as the lamb did, ../claw-rig.ts, so it
      // hardly turns; then it turns round with the hand as it is lifted)
      show(r, turnTo(r.fromHeading, c.turn + Math.PI / 2 + c.handTurn, k), true);
      r.y = held;
      return;
    }
    // (the same lamb as in the trough and the tray, its thin coat and its size, all the while it is
    // carried: drawn as placed, not as the first level's hand holds one. What the hand gives its
    // sheep is done here: legs hanging limp (tuck), the body tipped as the hand swings from the
    // runner, held tight in it (the hand's own swing, ../claw-rig.ts, not one of its own); the
    // stretch and the kicks are pickUp's)
    // (waiting with it over the trough: a slow sway, a kick now and then)
    const waiting = cycle.waits === 'belts' && u <= 0;
    const idle = waiting ? waitingSway(time.now, r.sim, tune.get('level3actClaw.idleSwing'), tune.get('level3actClaw.idleSwingRate')) : { roll: 0, kick: 0 };
    // (turned in the hand, with it, from across the arm to the way the belt goes: ../claw-path.ts clawHeldTurn)
    const turn = c.handTurn;
    const tipped = handTip(c.swing, turn);
    Object.assign(r.pose, {
      squash: tune.get('level3actClaw.pinchSquash') * c.pinch,
      tuck: Math.max(0, Math.min(1, hangTuck * (1 - 0.6 * idle.kick) + dangleLegs)),
      ears: dangleEars,
      headTurn: 0,
      shut: false,
      headDown: 0,
      layers: n.lambLayers,
      swell: 0,
      size: 1,
      roll: tipped.roll + idle.roll,
      pitch: tipped.pitch,
    });
    // (let down still hanging, legs limp: they come out under it only once it is let go)
    const across = c.turn + Math.PI / 2;
    const heading = across + turn;
    r.fromHeading = heading;
    // (drawn never below where it lay in the trough: the spring it follows the fingertips on starts
    // from them down in the heap, and it dipped a tenth of a metre the frame after it was taken up)
    const held = r.y;
    r.y = Math.max(r.y, r.fromY);
    show(r, heading, true);
    r.y = held;
  };

  /** Where each lamb in the trough was drawn last frame (metres along it), by its id. */
  const troughDrawnAt = new Map<number, QueueLamb>();
  /** Each lamb in the trough's own clock for its little moves (./trough-fidget.ts), by its id. */
  const fidgetClocks = new Map<number, FidgetClock>();
  /** How far into its own spot by its pick each lamb in the trough is drawn (0 .. 1), by its id. */
  const restKs = new Map<number, number>();
  /** The line each lamb in the trough was last on its way to (for its own spot by that pick), by its id. */
  const restLines = new Map<number, number>();
  /** The beat's phase last frame, and when the belts last set off and stopped (game time). */
  let phaseWas: 'work' | 'move' | null = null;
  let beltStartAt = -Infinity;
  let beltStopAt = -Infinity;
  /** How much each sheep on a tray is in its idle moves (0 .. 1: none while a machine works on it). */
  const idleIn = new WeakMap<Rider, number>();
  let idleN: IdleNumbers = idleNumbers();
  tune.onChange((path) => {
    if (path.startsWith('level3idle.') || path.startsWith('level3curve.')) idleN = idleNumbers();
  });
  function idleNumbers(): IdleNumbers {
    const g = (k: string): number => tune.get(`level3idle.${k}` as 'level3idle.look');
    return {
      look: g('look'),
      lookUp: g('lookUp'),
      lookEvery: g('lookEvery'),
      lookMost: g('lookMost'),
      liftW: tune.get('level3curve.quickW'),
      liftZ: tune.get('level3curve.quickZ'),
      lean: g('lean'),
      startHz: g('startHz'),
      startDecay: g('startDecay'),
      nod: g('nod'),
      stopHz: g('stopHz'),
      stopDecay: g('stopDecay'),
      blinkEvery: g('blinkEvery'),
      blinkMost: g('blinkMost'),
      blinkFrames: g('blinkFrames'),
      breathe: g('breathe'),
      breatheRate: g('breatheRate'),
      flinch: g('flinch'),
      flinchFrames: g('flinchFrames'),
      step: g('step'),
      stepEvery: g('stepEvery'),
      stepMost: g('stepMost'),
    };
  }
  /**
   * A sheep on a tray no machine is working on now: its idle moves (./idle.ts) on top of how it
   * stands; a machine starting on it, they fade out in level3idle.fade s (and back in after).
   */
  const idle = (r: Rider, s: Readonly<Level3Sheep>, dt: number): void => {
    const free = s.in === null || s.done <= 0 || s.done >= 1;
    const was = idleIn.get(r) ?? (free ? 1 : 0);
    const fade = Math.max(0, Math.min(1, was + (free ? 1 : -1) * (dt / Math.max(1e-3, tune.get('level3idle.fade')))));
    idleIn.set(r, fade);
    // (and less as a bare sheep comes to the canning machine's door: it is taken up with that)
    const w = s.form === 'bare' && s.in === null ? fade * (1 - doorHeld(doorAlong(s.line, n.acts.num('canner', 'doorAt')) - s.s, n)) : fade;
    if (w <= 0) return;
    const p = idlePose(time.now, s.id, beltStartAt, beltStopAt, TRAY_HIT.get(trayKey(s.line, s.slot + 1)) ?? -Infinity, idleN);
    // (on top of how the machine has it turn its head: ./looks.ts, set each frame before this)
    r.pose.headTurn += p.headTurn * w;
    r.pose.headDown += p.headDown * w;
    r.pose.pitch += p.pitch * w;
    r.pose.squash += p.squash * w;
    r.pose.tuck += p.tuck * w;
    if (w > 0.5 && p.shut) r.pose.shut = true;
  };
  /** When each lamb's strap came all the way down on it (it bounces then). */
  const strapOn = new WeakMap<Rider, number>();
  /** Just landed out of the claw: pressed and springing back (in its pose, so its strap goes with it), and down with its tray as that is pressed. */
  const landed = (r: Rider, s: Readonly<Level3Sheep>): void => {
    const t = time.now - r.landAt;
    if (t >= 0 && t < 1) r.pose.squash += landSquash(t, tune.get('level3actClaw.landSquashBy'), tune.get('level3actClaw.landSpring'), tune.get('level3actClaw.landDamping'));
    if (s.slot === 0) r.y += trayPress(time.now - (TRAY_LANDED.get(s.line) ?? -Infinity), tune.get('level3actClaw.trayPress'));
  };
  /** A sheep in a tray: as the machines have made it so far. */
  const tray = (r: Rider, s: Readonly<Level3Sheep>, now: boolean): void => {
    if (r.form !== s.form) {
      const was = r.form;
      r.form = s.form;
      // (the swell of the change is the look's, from `since`; a ball of wool that puffed out in the
      // spray already does not puff again)
      r.since = now || was === null || (s.form === 'fluffy' && r.puffed) || (s.form === 'big' && r.grew) ? Infinity : 0;
      if (s.form !== 'big') r.puffed = s.form === 'fluffy';
      if (s.form !== 'lamb') r.grew = s.form === 'big';
    }
    // in the spray: it puffs out the moment the mist gets to it (./looks.ts)
    if (!r.puffed && sprayed(s, n) !== null) r.puffed = true;
    const look = lookOf(s, r.since, n, time.now);
    // (in the needle: it grows as the needle has it)
    if (s.form === 'lamb' && look.grown) r.grew = true;
    // (as it stays: the strap is never bigger round it than that)
    r.steady = lookOf(s, Infinity, n).size;
    dress(r, look.grown);
    tint(r, look.tint);
    r.plaster = look.plaster;
    r.scraps = look.scraps;
    // (the plaster flies on, then is 1.3 times as big the frame it lands and swings back to its size)
    if (look.stuck >= 1 && r.stuckAt === Infinity) r.stuckAt = time.now;
    if (look.stuck < 1) r.stuckAt = Infinity;
    const landed = time.now - r.stuckAt;
    r.stuck = look.stuck < 1 ? look.stuck : landed < 0.3 ? 1 + 0.3 * (1 - landed / 0.3) ** 2 * Math.cos(12 * landed) + 1e-6 : 1;
    r.y += look.lift;
    const a = anim(r);
    if (a && (look.ripe > 0 || s.in === 'needle')) a.ripe = look.ripe;
    // (its head held as far out as the look says: kept out in the rollers while its wool goes)
    if (a) a.headOut = look.headOut ?? null;
    // the big moments, the first frame they come (as the first level has them): grown in the
    // needle, the wool out in the spray, down again from the hop out of the rollers
    const was = r.lastIn === s.in ? r.lastDone : -1;
    r.lastIn = s.in;
    r.lastDone = s.done;
    const at = (act: ActName, beat: string): boolean => {
      const b = n.acts.get(act).beats[beat];
      return !!b && was >= 0 && was < b.from && s.done >= b.from;
    };
    // (the frame the machine hits it, its tray is pressed: ../scene/lines.ts)
    if (!now && s.in && s.slot >= 0) {
      const act = ACT_OF[s.in];
      const h = act ? n.acts.hit(act) : -1;
      if (act && was >= 0 && was < h && s.done >= h) TRAY_HIT.set(trayKey(s.line, s.slot), time.now);
    }
    if (a && !now) {
      needleMoments(moments, r, s, look, a, at);
      sprayMoments(moments, r, s, a, at);
      rollerMoments(moments, s, a, at);
    }
    r.needleLine = s.in === 'needle' && s.done < 1 ? s.line : -1;
    Object.assign(r.pose, { show: look.size > 0.02, size: Math.max(1e-3, look.size), layers: look.layers, swell: look.swell, squash: look.squash, shut: look.shut, headDown: look.headDown ?? 0, pitch: look.pitch ?? 0, headTurn: look.headTurn ?? 0, ears: look.ears ?? 0, tuck: look.tuck ?? 0, wide: look.wide ?? 0, roll: look.roll, sway: 0 });
  };

  sheep.beforeStep((dt) => step(dt));

  // the straps and the plasters, on the sheep as they were drawn this frame
  const rowsOut: StrapRow[] = [];
  /**
   * Round its middle, from the numbers it is built from (no measuring): its body (an ellipsoid, as
   * src/sheep draws it) and its coat on that as thick as the layers it wears (not a swell of the
   * moment), metres at its size in the sim (./straps.ts middleOf). The strap goes round the
   * outside of the coat as it is drawn now.
   */
  let law = readCoatLaw(tune);
  tune.onChange((path) => {
    if (path.startsWith('sheepLook2.')) law = readCoatLaw(tune);
  });
  const round = (r: Rider, s: Sheep): Omit<StrapRow, 'x' | 'y' | 'z' | 'heading' | 'squash' | 'plaster' | 'scraps' | 'scale'> | null => {
    const look = sheep.lookOf(r.sim);
    const v2 = look.v2;
    if (!v2) return null;
    const shape = sheepShape(s.bodySeed, look);
    const layers = Math.max(0, r.pose.layers ?? 0);
    // (the coat as thick as it is drawn now: with the swell of the moment, a ball of wool's extra layers)
    // (and only strapSwell of the swell: the wool as drawn reaches out less far than the whole of it)
    const thick = coatThick(law, layers, (r.pose.swell ?? 0) * tune.get('level3sheep.strapSwell'));
    return middleOf({
      bodyWidth: v2.bodyWidth,
      bodyHeight: v2.bodyHeight,
      bodyLength: v2.bodyLength,
      bodyDrop: v2.bodyDrop,
      clear: look.clear,
      halfHeight: shape.halfHeight,
      mx: shape.mx,
      my: shape.my,
      mz: shape.mz,
      scale: s.scale,
      thick,
      // (underneath only the under-coat, as src/sheep draws it: out by its least all round)
      below: layers >= 0.25 ? Math.max(0, coatUnder(law, thick, layers)) * Math.min(1, tune.get('sheepLook2.coatFront'), tune.get('sheepLook2.coatBack'), tune.get('sheepLook2.coatUnder')) : 0,
      // (out to the tops of the body's own biggest little bumps: none when it is drawn with none)
      nub: bumpsOut(tune),
      coatFront: tune.get('sheepLook2.coatFront'),
      coatBack: tune.get('sheepLook2.coatBack'),
    });
  };
  /**
   * How wide its coat is where the strap goes round it, as it is drawn: every ball of its wool
   * (src/sheep coatPointsOf) within a slice across its middle, as high as the strap goes round it,
   * the outermost on either side; metres at its size in the sim, and how far the
   * middle of those two is off its own (a ball of wool's balls do not lie the same on both sides).
   * A coat of so many layers and so much swell is the coat its strap was fitted to before (the
   * balls lie where the coat's own numbers put them), so it is worked out again only when those
   * change. Null: no balls there (the strap as its numbers give it).
   */
  const hugs = new WeakMap<Rider, { key: string; hug: { across: number; shift: number } | null }>();
  const hugOf = (r: Rider, s: Sheep, fit: { mid: number; half: number }): { across: number; shift: number } | null => {
    const key = `${(r.pose.layers ?? 0).toFixed(3)} ${(r.pose.swell ?? 0).toFixed(3)} ${s.scale.toFixed(3)} ${s.bodySeed}`;
    const was = hugs.get(r);
    if (was && was.key === key) return was.hug;
    const scale = Math.max(s.scale, 1e-3);
    const slice = tune.get('level3sheep.strapSlice');
    // (round its middle: as high as the strap goes round it, a slice up and down too)
    const mid = fit.mid / scale;
    const band = tune.get('level3sheep.strapBand') * (fit.half / scale);
    let lo = Infinity;
    let hi = -Infinity;
    const any = sheep.coatPointsOf(r.sim, (x, y, z) => {
      if (Math.abs(z) > slice || Math.abs(y - mid) > band) return;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    });
    const hug = any && hi > lo ? { across: ((hi - lo) / 2) * scale, shift: ((hi + lo) / 2) * scale } : null;
    hugs.set(r, { key, hug });
    return hug;
  };
  /** What a sheep's own moments in a machine need (./moments.ts). */
  const moments: MomentKit<Rider> = { tune, fx, sheep, starOver, round };
  time.onTick(() => {
    rowsOut.length = 0;
    NEEDLE_AIM.clear();
    for (const r of riders) {
      if (r.mode !== 'tray' && r.mode !== 'drop') continue;
      const s = sheep.sim.get(r.sim) as Sheep | undefined;
      const a = anim(r);
      if (!s || !a || !r.pose.show) continue;
      // (the strap goes with the sheep's size as it is drawn now, past its own as it grows and back,
      // so it stays round the coat, never in it; only with the pose's own squash)
      const k = (Math.max(a.grow.x, 1e-3) / Math.max(s.scale, 1e-3)) * r.pose.size;
      const fit = round(r, s);
      if (!fit) continue;
      // (the needle aims at its rump as it is drawn now, growing or not)
      if (r.needleLine >= 0) {
        const now = Math.max(a.grow.x, 1e-3) / Math.max(s.scale, 1e-3) * r.pose.size;
        NEEDLE_AIM.set(r.needleLine, rumpOf({ x: r.x, y: r.y, z: r.z, heading: s.heading, length: fit.length * now, mid: fit.mid * now, outside: fit.outside * now, squash: r.pose.squash }));
      }
      // (round the coat as its balls lie, not only as thick as its layers make it: across, the
      // outermost ball on either side within the strap's slice, its middle between those two)
      const hug = hugOf(r, s, fit);
      const across = (hug ? hug.across : fit.across) * k;
      const off = hug ? hug.shift * k : 0;
      rowsOut.push({ x: r.x + off * Math.cos(s.heading), y: r.y, z: r.z - off * Math.sin(s.heading), heading: s.heading, across, half: fit.half * k, mid: fit.mid * k, outside: fit.outside * k, length: fit.length * k, squash: r.pose.squash, plaster: r.plaster, scraps: r.scraps, scale: k, buckle: r.buckle, pop: bounce(time.now - (strapOn.get(r) ?? -Infinity), tune.get('level3actClaw.strapPopTime'), 0, tune.get('level3actClaw.strapPopSwell')).size, drop: tune.get('level3actClaw.strapDrop'), stuck: r.stuck });
    }
    straps.draw(rowsOut);
  });

  const out: Level3Riders = {
    rows: () =>
      riders
        .filter((r) => r.mode !== 'spare')
        .map((r) => ({
          sim: r.sim,
          of: r.of,
          mode: r.mode,
          x: r.x,
          y: r.y,
          z: r.z,
          heading: r.pose.heading ?? 0,
          size: r.pose.size,
          layers: r.pose.layers ?? 0,
          tint: r.tint,
          // (how big it is drawn, metres, as the sheep measure it; and how it holds itself, as the
          // machine and its idle have it: for tests)
          box: sheep.sizeOf(r.sim) ?? null,
          // (how it holds itself, as the machine and its idle have it: for tests)
          pose: { squash: r.pose.squash, pitch: r.pose.pitch, headDown: r.pose.headDown, headTurn: r.pose.headTurn ?? 0, ears: r.pose.ears ?? 0, tuck: r.pose.tuck, wide: r.pose.wide ?? 0, roll: r.pose.roll ?? 0, shut: r.pose.shut, swell: r.pose.swell ?? 0 },
        })),
  };
  let registered = false;
  time.onTick(() => {
    if (registered) return;
    registered = true;
    window.__game?._register({ state: () => ({ level3sheep: out.rows(), level3styles: stylesGiven.size }) });
  });
  return out;
}

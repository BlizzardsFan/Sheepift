// The canning machine on the page, each frame (./index.ts calls it). Its body never moves as it
// works (only as its upgrade is bought: a bounce): its two chimneys and the badge over its spout,
// each a node of its own in its model, do. A sheep goes in at the open end of the can the belt comes in
// by (the model's own mouth, dark inside); inside, the chimneys breathe faster and harder, jump at
// three knocks with a puff of steam each, squeeze down and hold; at its moment they jump up, dark
// smoke out of each, and the can comes out of the spout.
import { Box3, Matrix4, Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { bounce } from '../../stations/curves';
import { doorAlong } from '../acts/along';
import { lift, liftOf } from '../acts/curves';
import { dropOn, LAYOUT, routeAt } from '../layout';
import { cargoAt } from '../scene/cargo';
import { canHopAt, canHopOf } from '../acts/land';
import { canOnSpout, inChute } from './drive';
import { bigScale } from '../big-look';
import type { BodyPose, Frame, Machine, MachineKit, Turn } from './kit';
import { drawnSound } from '../../audio/ui';

/**
 * The canning machine model's chimneys (x), and their mouths (the smoke and the steam come out
 * there): as the model has them, until it is in and they are measured on it. Its spout (where a
 * can shows first, z before the line's middle; its tongue's top).
 */
export const CHIMNEYS = [-1.83, 1.83];
const CHIMNEY_MOUTH = { y: 5.14, z: -0.32 };
const SPOUT = { mouth: 1.8, y: 1.27 };
/** The face of the frame round the spout's opening (z, the model's number): a can waiting in the door has its face out past it. */
export const SPOUT_FACE = 2.27;
/**
 * The nodes of the canning machine's model that move on their own: each chimney (its origin its
 * foot, the middle of the pipe: it grows taller and leans about there), the badge over the spout
 * (its origin behind it on the body's skin, its own +z the way it faces: it swells out along that),
 * and the spout (./index.ts takes it out of the body: it does not move with it).
 */
export const CANNER_NODES = { chimneys: ['CANNER_CHIMNEY_0', 'CANNER_CHIMNEY_1'], badge: 'CANNER_BADGE', spout: 'PROP_l3-canner-spout' } as const;
/** Balls of steam out of one chimney (the old steam's mesh: ./index.ts makes it; nothing is drawn in it now). */
export const STEAM_BALLS = 7;

/** The canning machine's door on line `line`, metres along its belt (its wall is doorAt m before the machine's middle). */
export function cannerDoor(line: number, tune: Tune): number {
  return doorAlong(line, tune.get('level3actCanner.doorAt'));
}

/**
 * A chimney of one machine's model: its node, how it stands at rest, which side of the machine it
 * is on (-1 or 1), and its mouth: in the node's own frame, so where it is in the world is always
 * the node's (as the machine drops in, bounces, the chimney stretches and leans).
 */
interface Chimney {
  node: Object3D;
  lean: number;
  tall: number;
  side: number;
  mouth: Vector3;
}

/**
 * The mouth of a chimney, in its node's own frame: the middle of the top of its pipe (its points
 * within MOUTH_RIM of its highest, as the node stands). Null when it has no points.
 */
export function chimneyMouth(node: Object3D): Vector3 | null {
  node.updateWorldMatrix(true, true);
  const into = new Matrix4().copy(node.matrixWorld).invert();
  const pts: Vector3[] = [];
  const m = new Matrix4();
  node.traverse((o) => {
    const pos = (o as Mesh).isMesh ? (o as Mesh).geometry.getAttribute('position') : null;
    if (!pos) return;
    m.multiplyMatrices(into, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) pts.push(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m));
  });
  if (pts.length === 0) return null;
  // (the rim measured in the world's metres, the node's own frame scaled as it stands)
  const up = Math.max(1e-6, new Vector3().setFromMatrixColumn(node.matrixWorld, 1).length());
  const top = Math.max(...pts.map((p) => p.y));
  const rim = pts.filter((p) => p.y >= top - MOUTH_RIM / up);
  return rim.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / rim.length);
}

/** How far down from a chimney's highest point its mouth's rim is taken, metres. */
const MOUTH_RIM = 0.08;

/** What one machine keeps from frame to frame. */
interface Own {
  level: number;
  boughtAt: number;
  /** Its moment (the can out, the smoke), when it last came. */
  poppedAt: number;
  /** The parts that move (none until the model is in and they are found on it). */
  chimneys: Chimney[];
  badge: { node: Object3D; deep: number } | null;
  found: boolean;
  /** How far round the chimneys' breathing is. */
  breath: number;
  /** When its can on the spout first got to where it waits (its show starts then); null while none is. */
  outAt: number | null;
  /** The spout it has cut short (once: it is the machine's own copy). */
  spoutCut: Object3D | null;
}

export interface CannerMoves {
  step(mc: Machine, t: Turn, f: Frame): BodyPose;
  /**
   * Where its body stands: the canning machine stands over the belt, its walls from just over the
   * belt's top: it bounces (as its upgrade is bought) about the belt's top, not the floor under the
   * belt, and turns on the bottom edge it leans to, as a box tips; so it never goes down into the belt.
   */
  place(mc: Machine): void;
}

export function cannerMoves(kit: MachineKit): CannerMoves {
  const { tune, num, fx, cargo, cam, measured, scratch } = kit;
  const C = (k: string): number => tune.get(`level3actCanner.${k}` as 'level3actCanner.doorAt');
  const cannerEdge = new Vector3();
  const own = new WeakMap<Machine, Own>();

  /** The parts that move found on the model (by name; any it has not got stay still). */
  const findParts = (model: Object3D, o: Own): void => {
    o.found = true;
    model.updateMatrixWorld(true);
    // (which side each is on, in the model's own space: the frame the machine's numbers are in)
    const space = new Matrix4().copy(model.matrixWorld).invert();
    for (const name of CANNER_NODES.chimneys) {
      const node = model.getObjectByName(name);
      if (!node) continue;
      const foot = node.getWorldPosition(new Vector3()).applyMatrix4(space);
      const mouth = chimneyMouth(node) ?? new Vector3(0, CHIMNEY_MOUTH.y - foot.y, 0);
      o.chimneys.push({ node, lean: node.rotation.z, tall: node.scale.y, side: foot.x < 0 ? -1 : 1, mouth });
    }
    const badge = model.getObjectByName(CANNER_NODES.badge);
    if (badge) o.badge = { node: badge, deep: badge.scale.z };
  };

  const step = (mc: Machine, { w, wasDone }: Turn, { now, dt, state, v, pace, acts, workSeconds, counts }: Frame): BodyPose => {
    const { m4 } = scratch;
    let o = own.get(mc);
    if (!o) {
      o = { level: mc.level, boughtAt: -Infinity, poppedAt: -Infinity, chimneys: [], badge: null, found: false, outAt: null, spoutCut: null, breath: 0 };
      own.set(mc, o);
    }
    if (mc.model && !o.found) findParts(mc.model, o);
    // its body bounces only as its upgrade is bought (./index.ts puts it on)
    if (mc.level > o.level) o.boughtAt = now;
    o.level = mc.level;
    const pop = bounce(now - o.boughtAt, num('popTime'), num('popTurn'), num('popSwell'));
    const cb = acts.get('canner').beats;
    const u = w.busy ? w.done : -1;
    const secs = workSeconds('canner');
    const crossed = (from: number): boolean => w.busy && wasDone < from && w.done >= from;
    // its moment: dark smoke out of each chimney (once a sheep)
    // (out of the chimneys' mouths where they are in the world now: each its node's; where they
    // would be on the machine, until the model is in)
    const mouths = (): Vector3[] =>
      o.chimneys.length > 0
        ? o.chimneys.map((c) => {
            c.node.updateWorldMatrix(true, false);
            return c.mouth.clone().applyMatrix4(c.node.matrixWorld);
          })
        : CHIMNEYS.map((x) => new Vector3(mc.root.position.x + x, mc.root.position.y + CHIMNEY_MOUTH.y, mc.root.position.z + CHIMNEY_MOUTH.z));
    const popped = crossed(cb.pop.from);
    if (popped) o.poppedAt = now;
    // (for the sound: pressed down as its chimneys squeeze, the can out as they let go)
    if (cb.squeeze && crossed(cb.squeeze.from)) drawnSound('l3-canner');
    if (popped) drawnSound('l3-can-pop');
    const knocks = [cb.k1, cb.k2, cb.k3];
    // the chimneys: breathing (faster and harder as it fills; its phase goes on frame by frame, so
    // a rate that changes does not make them shake), squeezed down before its moment, and bouncing
    // at each knock and at its moment
    const b = w.busy ? Math.max(0, acts.at('canner', 'breathe', u)) : 0;
    const breathing = w.busy && u >= cb.breathe.from && u < cb.hold.from;
    const rate = Math.min(C('breatheMost'), C('breatheRate') * (1 + 2 * b));
    o.breath = breathing ? o.breath + dt * rate * pace : 0;
    const amp = breathing ? C('breatheBy') * (0.35 + 0.65 * b) : 0;
    const squeeze = w.busy ? acts.at('canner', 'squeeze', u) : 0;
    let size = 1;
    let turn = 0;
    let domeSize = 1;
    knocks.forEach((k, i) => {
      const t = w.busy ? (u - k.from) * secs : -1;
      const swell = C(`knock${i + 1}`);
      const kb = bounce(t, C('knockTime'), C('knockTurn'), swell);
      size *= kb.size;
      turn += kb.turn;
      domeSize *= bounce(t, C('knockTime'), 0, C('domeKnock')).size;
    });
    const pb = bounce(now - o.poppedAt, C('popTime'), C('popTurn'), C('popSwell'));
    size *= pb.size;
    turn += pb.turn;
    domeSize *= bounce(now - o.poppedAt, C('popTime'), 0, C('domePop')).size;
    // (taller and shorter only, not thinner: a chimney's foot is one with the collar round it, and
    // drawn in or out it would open a gap all round there)
    const tall = (1 + amp * Math.sin(2 * Math.PI * o.breath) + squeeze) * size;
    for (const c of o.chimneys) {
      c.node.scale.y = c.tall * tall;
      c.node.rotation.z = c.lean - c.side * turn;
    }
    // (both from the chimneys as they stand this frame)
    if (popped) mouths().forEach((m, i) => fx.smoke(mc.line, m.x, m.y + 0.1, m.z, mc.line * 31 + i * 7 + Math.floor(now * 10)));
    // the knocks inside: a little puff of its smoke out of each chimney, bigger each knock
    knocks.forEach((k, i) => {
      if (crossed(k.from)) for (const m of mouths()) fx.puff(mc.line, m.x, m.y + 0.15, m.z, C(`knockSmoke${i + 1}`));
    });
    // (out of the body only: its rim is one with the body's skin, and drawn wider it would part from it)
    if (o.badge) o.badge.node.scale.z = o.badge.deep * domeSize;
    // the can: out of the spout from the moment it is heard, down onto the goods belt just as the rules put theirs there
    // (down the spout to its tip over the goods belt, and it waits there for its turn: the belt
    // then has it, and it falls the rest with a hop (../scene/goods.ts); not onto the belt here,
    // on what is passing, nor back in the machine's mouth)
    const tip = C('spoutTip');
    // (its spout as long as spoutLong from the machine, not out over the goods belt: cut once)
    if (mc.spout && o.spoutCut !== mc.spout) {
      cutSpout(mc.spout, mc.root, C('spoutLong'));
      o.spoutCut = mc.spout;
    }
    let can = canOnSpout(w, acts, SPOUT.mouth, tip, SPOUT.y, SPOUT.y);
    // (and at the tip once it is there: on the sheep's last frame it is done to within a hair, so
    // no longer busy, while the rules have not yet put its cans out; then while they wait there)
    if (!can && !v.fake && !w.busy && w.done >= cb.out.from) can = { z: tip, y: SPOUT.y };
    // (in the door: waiting there for room on the belt, then hopping down onto it: ../acts/land.ts
    // canHopAt; the belt has it once it is down)
    let hopX = 0;
    let squash = 0;
    const atDoor = v.fake ? undefined : state.goods.find((g) => g.kind === 'cans' && g.line === mc.line && inChute(g, LAYOUT));
    if (atDoor) {
      const hop = atDoor.door?.hop ?? null;
      can = { z: tip, y: SPOUT.y };
      if (hop !== null) {
        const l = LAYOUT.lines[mc.line];
        const land = l ? routeAt(l.goods, dropOn(l, 'canner')) : { x: mc.root.position.x, z: mc.root.position.z + tip };
        const to = { z: land.z - mc.root.position.z, y: tune.get('level3scene.goodsTop') };
        const at = canHopAt(hop, can, to, canHopOf(tune)) ?? { z: to.z, y: to.y, squash: 0 };
        // (along the way across to where it lands, as far as it has come out)
        const k = Math.max(0, Math.min(1, (at.z - tip) / Math.max(1e-6, to.z - tip)));
        hopX = (land.x - mc.root.position.x) * k;
        can = { z: at.z, y: at.y };
        squash = at.squash;
      }
    }
    if (!can) o.outAt = null;
    if (can) {
      // (it shows itself as it comes: from the first frame it is seen, in the dark of the door, it
      // springs up from canShowFrom of its size on the quick lift, and is just its size as it gets to
      // where it waits; from then on not a hair bigger or smaller till it hops. Its size is the
      // goods' own, level3.stackScale, as the goods belt draws it from then on)
      const size = tune.get('level3.stackScale');
      if (o.outAt === null) o.outAt = now;
      const quick = liftOf(tune, 'quick');
      const sprung = C('canShowFrom') + (1 - C('canShowFrom')) * lift(now - o.outAt, quick.w, quick.z);
      const out = Math.max(0, Math.min(1, (can.z - SPOUT.mouth) / Math.max(1e-6, tip - SPOUT.mouth)));
      // (a big can, ../big-look.ts: bigger and tinted from the moment it shows)
      const isBig = atDoor ? atDoor.big === true : state.sheep.some((s) => s.line === mc.line && s.in === 'canner' && s.size > 0);
      const big = size * bigScale(tune, 'cans', isBig) * (atDoor || out >= 1 ? 1 : 1 + (sprung - 1) * (1 - out));
      const tall = 1 + squash;
      cargo.put('cans', counts.cans++, cargoAt(m4, 'cans', mc.root.position.x + hopX, can.y, mc.root.position.z + can.z, 0, big, cam, 1 / Math.sqrt(Math.max(0.2, tall)), tall), undefined, isBig);
    }
    return { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop };
  };

  const place = (mc: Machine): void => {
    const top = tune.get('level3scene.beltTop');
    const r = mc.body.rotation.z;
    const edge = cannerEdge.set(r === 0 ? 0 : -Math.sign(r) * measured.cannerHalf * mc.body.scale.x, top, 0);
    // scaled about (0, top, 0), then turned about the edge
    mc.body.position.set(0, top * (1 - mc.body.scale.y), 0).sub(edge).applyEuler(mc.body.rotation).add(edge);
  };

  return { step, place };
}

/**
 * Cuts a spout short along z (the way out of the machine), keeping its inner end where it is: `long`
 * m from there, measured on it in `root`'s frame (as the machine's numbers are).
 */
export function cutSpout(spout: Object3D, root: Object3D, long: number): void {
  const span = (): { lo: number; hi: number } => {
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(spout, true).applyMatrix4(new Matrix4().copy(root.matrixWorld).invert());
    return { lo: box.min.z, hi: box.max.z };
  };
  const was = span();
  if (!(was.hi - was.lo > long)) return;
  spout.scale.z *= long / (was.hi - was.lo);
  const now = span();
  spout.position.z += was.lo - now.lo;
  spout.updateMatrixWorld(true);
}

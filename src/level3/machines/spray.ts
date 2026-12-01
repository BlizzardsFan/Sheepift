// The spray on the page, each frame (./index.ts calls it): its top (bottle, tonic, cap, pipe,
// head) crouches and leans back, holds, springs over to the sheep stretching up and back, gives it
// its puffs of water (at each the whole top is pressed down, springs back and is kicked away from
// the sheep, harder each time; the head bounces; the tonic goes down a small step) and springs back
// up, bouncing once; the tonic fills up again.
// Only that top moves: its red base and its body stand still at its work (they bounce once as its
// upgrade is bought: ./bought.ts). The water: small puffs of pale water balls, as the first level's
// breath on a candle, leaving a few drops on the coat that go in as the sheep waits (A); or a jet
// at each puff, with a splash (B).
//
// The beats are written at the line's first speed; ../acts/paced.ts says where they really come
// at the line's pace, and the quick things go by the seconds since they began.
import { Euler, Quaternion, Vector3 } from 'three';
import type { Group, Mesh, Object3D } from 'three';
import { bounce, knock } from '../../stations/curves';
import { lift, liftOf } from '../acts/curves';
import { pacedOf } from '../acts/paced';
import { PUFF_BEATS, puffsAt, SPRAY_KNOTS } from '../acts/spray-tracks';
import { boughtBounce } from './bought';
import { nozzleOf } from './drive';
import { frac } from './kit';
import type { BodyPose, Frame, Machine, MachineKit, Nozzle, Turn } from './kit';
import { groupParts } from './parts';
import { drawnSound } from '../../audio/ui';

/** The spray model's top, that moves at its work (never the base), and where it turns and crouches about: the bottle's foot (the model's own numbers). */
export const TOP_PARTS = ['PROP_l3-spray-bottle-glass', 'SPRAY_TONIC', 'PROP_l3-spray-cap', 'PROP_l3-spray-pipe', 'PROP_l3-spray-head', 'SPRAY_NOZZLE'] as const;
export const SPRAY_FOOT = new Vector3(-3.07, 1.32, -3.38);
const UP = new Vector3(0, 1, 0);

/** Where a spray model's nozzle is and the way it sprays (see Nozzle in ./kit.ts), measured on the model as it stands. */
export function sprayNozzleOf(model: Object3D, aimHigh: number): Nozzle | null {
  const node = model.getObjectByName('SPRAY_NOZZLE');
  if (node) {
    const q = new Quaternion();
    node.getWorldQuaternion(q);
    return { at: node.getWorldPosition(new Vector3()), way: new Vector3(0, 0, 1).applyQuaternion(q).normalize() };
  }
  let head: Mesh | null = null;
  model.traverse((o) => {
    if (!head && (o as Mesh).isMesh && /head/.test(o.name)) head = o as Mesh;
  });
  if (!head) return null;
  const h = head as Mesh;
  const pos = h.geometry.getAttribute('position');
  const v = new Vector3();
  const pts: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(h.matrixWorld);
    pts.push({ x: v.x, y: v.y, z: v.z });
  }
  const at = nozzleOf(pts, { x: 0, y: aimHigh, z: 0 });
  return at ? { at: new Vector3(at.x, at.y, at.z), way: null } : null;
}

export interface SprayMoves {
  step(mc: Machine, t: Turn, f: Frame): BodyPose;
  /** Where its body stands: where it was put (it does not lean as a whole). */
  place(mc: Machine, pose: BodyPose): void;
}

/** The spray's top as it moves this frame: crouched (`tall`, its volume kept) and turned (Euler x / z) about SPRAY_FOOT. */
export interface SprayTop {
  tall: number;
  x: number;
  z: number;
}

export function sprayMoves(kit: MachineKit): SprayMoves {
  const { tune, num, measured, scratch } = kit;
  const { jetShapes, jetBits, breath, mistCloud } = kit.meshes;
  const g = (k: string): number => tune.get(`level3actSpray.${k}` as 'level3actSpray.crouchBy');
  // (the water is pale, as the little cloud of water was: not the tonic's own deep blue)
  breath.material = mistCloud.material;
  const MOST_BREATH = breath.instanceMatrix.count;
  // the spray's lean: about an axis across the way from its nozzle to the sheep, the angle that
  // brings the nozzle nearest the spot over the wool (as Euler x / z turns), worked out once a nozzle
  const leanEuler = new Euler();
  const aim = new Vector3();
  const leanCache = new Map<string, { x: number; z: number }>();
  const leanFor = (at: Vector3, high: number): { x: number; z: number } => {
    const key = `${at.x.toFixed(3)},${at.y.toFixed(3)},${at.z.toFixed(3)},${high.toFixed(3)}`;
    const had = leanCache.get(key);
    if (had) return had;
    const dx = -at.x;
    const dz = -at.z;
    const l = Math.hypot(dx, dz) || 1;
    const ax = dz / l;
    const az = -dx / l;
    const target = new Vector3(0, high, 0);
    let best = { x: 0, z: 0 };
    let near = Infinity;
    for (let k = 0; k <= 90; k++) {
      const a = (k / 90) * 0.9;
      const e = new Euler(ax * a, 0, az * a);
      const d = new Vector3().copy(at).sub(SPRAY_FOOT).applyEuler(e).add(SPRAY_FOOT).distanceTo(target);
      if (d < near) {
        near = d;
        best = { x: ax * a, z: az * a };
      }
    }
    leanCache.set(key, best);
    return best;
  };
  const tops = new WeakMap<Object3D, { top: Group; headSize: number }>();
  /** Each machine's puffs, how long since each the frame before (for the sound). */
  const puffsWas = new WeakMap<Machine, number[]>();
  const topOf = (model: Object3D): { top: Group; headSize: number } => {
    const had = tops.get(model);
    if (had) return had;
    const head = model.getObjectByName('PROP_l3-spray-head');
    const made = { top: groupParts(model, TOP_PARTS, SPRAY_FOOT, 'spray-top').group, headSize: head ? head.scale.x : 1 };
    tops.set(model, made);
    return made;
  };

  const step = (mc: Machine, { part, useModel, w }: Turn, { now, acts, trayTop, workSeconds, counts }: Frame): BodyPose => {
    const { m4, q, p, s3, v3, dir, side, lift: up } = scratch;
    const secs = workSeconds('spray');
    const pace = secs / Math.max(1e-3, tune.get('level3.sprayTime'));
    const clock = pacedOf(tune, acts, 'spray', SPRAY_KNOTS, pace, secs);
    // (idle: as it was left at the end of its last go)
    const done = w.busy ? w.done : 1;
    const u = clock.beats(done);
    const at = (ch: string): number => acts.at('spray', ch, u);
    const beats = acts.get('spray').beats;
    const since = (beat: string, edge: 'from' | 'to' = 'from'): number => (beats[beat] ? clock.since(clock.when(beats[beat][edge]), done) : -Infinity);
    const puffs = PUFF_BEATS.slice(0, puffsAt(tune, pace));
    const nozzle = (useModel ? measured.sprayNozzle : null) ?? measured.clayNozzle;
    const style = tune.get('level3actSpray.mistStyle');
    const lean = leanFor(nozzle.at, trayTop + g(style === 'jet' ? 'reachTopJet' : 'reachTop'));
    const most = Math.max(1e-6, Math.hypot(lean.x, lean.z));
    // its top: crouched and leant back first, held, then springing over to the sheep on the mid
    // lift (its crouch and lean back let go on the same spring, stretched up past its height and
    // back), and back up on it
    const mid = liftOf(tune, 'mid');
    const tReach = since('reach');
    const tBack = since('unreach');
    const low = 1 - g('crouchBy');
    let reach = 0;
    let back = 0;
    let tall = 1;
    if (tBack >= 0) {
      reach = 1 - lift(tBack, mid.w, mid.z);
    } else if (tReach >= 0) {
      const k = lift(tReach, mid.w, mid.z);
      reach = k;
      back = g('backBy') * (1 - k);
      // (up on the lift until its top, as tall as stretchTo there, then down to its own height on
      // the lift from there: both legs still at the top, so it does not jerk)
      const wd = mid.w * Math.sqrt(1 - mid.z * mid.z);
      const peak = Math.PI / wd;
      const over = lift(peak, mid.w, mid.z);
      const high = g('stretchTo');
      tall = tReach < peak ? low + ((high - low) * k) / over : high + (1 - high) * lift(tReach - peak, mid.w, mid.z);
    } else {
      const crouch = Math.max(0, Math.min(1, at('pump')));
      back = g('backBy') * crouch;
      tall = 1 - g('crouchBy') * crouch;
    }
    // at each puff the whole top is pressed down first, then springs back and is kicked away from
    // the sheep, a little harder each puff
    const hard = puffs.length >= PUFF_BEATS.length ? [g('puffHard1'), g('puffHard2'), g('puffHard3')] : [g('fastPuffHard1'), g('fastPuffHard2')];
    const pre = g('puffPress');
    let press = 0;
    let kick = 0;
    // (for the sound: each puff on the frame it is seen to go)
    const seen = puffsWas.get(mc);
    const heard = (seen ?? []).slice();
    puffs.forEach((b, k) => {
      const t = since(b);
      if (seen && w.busy && (heard[k] ?? -Infinity) < 0 && t >= 0) drawnSound('l3-spray');
      heard[k] = w.busy ? t : -Infinity;
      const m = hard[k] ?? 1;
      if (t < 0) {
        if (t >= -pre) press += g('puffSquash') * m * ((t + pre) / pre) ** 2;
        return;
      }
      press += knock(t, g('puffSquash') * m, g('puffHz'), g('puffDecay'));
      kick += knock(t, g('puffKick') * m, g('puffHz'), g('puffDecay'));
    });
    puffsWas.set(mc, heard);
    tall *= 1 - press;
    // (back up, it bounces once)
    const home = bounce(tBack - g('backPopAfter'), g('backPopTime'), g('backPopTurn'), g('backPopSwell'));
    const turned = reach - (back + kick - home.turn) / most;
    const top: SprayTop = { tall, x: lean.x * turned, z: lean.z * turned };
    const wide = (1 / Math.sqrt(Math.max(0.2, top.tall))) * home.size;
    const high = top.tall * home.size;
    leanEuler.set(top.x, 0, top.z);
    const tonic = Math.min(at('tonic'), puffs.length / PUFF_BEATS.length);
    if (useModel) {
      const { top: group, headSize } = topOf(part);
      group.rotation.copy(leanEuler);
      group.scale.set(wide, high, wide);
      // (its head bounces at each puff, harder each time)
      const head = part.getObjectByName('PROP_l3-spray-head');
      if (head) {
        let size = headSize;
        puffs.forEach((b, k) => {
          size *= bounce(since(b), g('headPopTime'), 0, g('headPopSwell') * (hard[k] ?? 1)).size;
        });
        head.scale.setScalar(size);
      }
    } else {
      const pump = part.getObjectByName('pump');
      if (pump) pump.scale.y = 1 - g('pumpBy') * Math.max(0, Math.min(1, at('pump')));
    }
    // (the tonic a small step down at each puff, filling up again as it waits; it does not sway)
    const inBottle = part.getObjectByName(useModel ? 'SPRAY_TONIC' : 'bottle-liquid');
    if (inBottle) inBottle.scale.y = (useModel ? 1 : 0.78) - g('tonicStep') * tonic;
    // the water: from the nozzle's mouth (where the top has it now) to the sheep
    const from = v3.copy(nozzle.at).sub(SPRAY_FOOT);
    if (useModel) from.set(from.x * wide, from.y * high, from.z * wide);
    from.applyEuler(leanEuler).add(SPRAY_FOOT);
    aim.set(0, trayTop + num('mistAim'), 0);
    // (along the nozzle's own way, as far as it gets nearest the sheep's middle)
    if (nozzle.way) {
      dir.copy(nozzle.way).applyEuler(leanEuler);
      const long = Math.max(0.3, side.copy(aim).sub(from).dot(dir));
      aim.copy(from).addScaledVector(dir, long);
    } else {
      dir.copy(aim).sub(from).normalize();
    }
    side.set(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.copy(dir).cross(side).normalize();
    const ox = mc.root.position.x;
    const oz = mc.root.position.z;
    if (style === 'puffs') {
      // (they land on the wool's top, not in the sheep's middle where the nozzle points: from close
      // by they would go into it and not be seen)
      aim.y = trayTop + g('puffLand');
      const fly = g('mistFly');
      const balls = Math.round(g('mistBalls'));
      const spread = g('puffSpread');
      // (the drops left on the coat go in once it waits)
      const tWait = since('unreach', 'to');
      const left = tWait > 0 ? 1 - Math.min(1, tWait / Math.max(0.02, g('dropsGone'))) : 1;
      puffs.forEach((b, k) => {
        const t = since(b);
        if (t < 0) return;
        // a puff: balls out of the nozzle, at the sheep's back in `fly` s, gone mistGone .. + mistGoneMore s after,
        // each 0.012 s after the one before (the first level's breath on a candle)
        for (let i = 0; i < balls && counts.breath < MOST_BREATH; i++) {
          const age = t - i * 0.012;
          const h1 = frac(Math.sin((k * 31 + i) * 12.9898 + mc.line * 3.1) * 43758.5453);
          const h2 = frac(Math.sin((k * 31 + i) * 78.233 + mc.line * 1.3) * 12543.871);
          const h3 = frac(Math.sin((k * 31 + i) * 39.425 + 7.7) * 24634.634);
          const life = g('mistGone') + g('mistGoneMore') * h2;
          if (age < 0 || age > fly + life) continue;
          const go = 1 - (1 - Math.min(1, age / fly)) ** 3;
          const gone = age > fly ? (age - fly) / life : 0;
          const a = h1 * Math.PI * 2;
          const r = spread * Math.sqrt(h2) * go;
          p.copy(from).lerp(aim, go).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
          p.x += ox;
          p.z += oz;
          const size = g('mistSmall') + (g('mistBig') - g('mistSmall')) * h3;
          s3.setScalar(Math.max(0.005, size * Math.min(1, age / 0.05) * (1 - gone * gone)));
          breath.setMatrixAt(counts.breath++, m4.compose(p, q.identity(), s3));
        }
        // a few drops left on the coat where it landed
        const on = t - fly;
        if (on < 0 || left <= 0) return;
        const drops = Math.max(0, Math.round(g('drops')) - (k % 2));
        for (let i = 0; i < drops && counts.breath < MOST_BREATH; i++) {
          const h1 = frac(Math.sin((k * 17 + i + 3) * 91.17 + mc.line * 2.3) * 31758.5453);
          const h2 = frac(Math.sin((k * 17 + i + 3) * 27.41 + mc.line * 5.1) * 17543.137);
          const a = h1 * Math.PI * 2;
          const r = spread * 0.8 * Math.sqrt(h2);
          p.set(ox + aim.x + Math.cos(a) * r, aim.y - 0.15 * h2, oz + aim.z + Math.sin(a) * r * 0.8);
          s3.setScalar(Math.max(0.005, g('dropSize') * Math.min(1, on / 0.05) * left));
          breath.setMatrixAt(counts.breath++, m4.compose(p, q.identity(), s3));
        }
      });
    } else {
      // B: a fat jet of water from the nozzle to the sheep at each puff, a slightly other shape each
      // few frames (as water in stop motion), and a small ring of splash where it gets to the sheep
      const show = g('jetTime');
      puffs.forEach((b, k) => {
        const age = since(b);
        if (age < 0) return;
        if (age < show) {
          const shape = Math.floor(age * g('jetFrames')) % 3;
          const mouth = g('jetFat');
          dir.copy(aim).sub(from);
          let len = dir.length();
          dir.divideScalar(Math.max(1e-6, len));
          // (in its last three frames it is drawn in from the nozzle's end, its tail on the sheep's back, not gone at once)
          const end = Math.max(0, Math.min(1, (age - (show - 3 / 60)) / (3 / 60)));
          p.copy(from).addScaledVector(dir, len * end);
          len *= 1 - end;
          q.setFromUnitVectors(UP, dir);
          p.x += ox;
          p.z += oz;
          s3.set(mouth, Math.max(0.001, len), mouth);
          const mesh = jetShapes[shape];
          if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, m4.compose(p, q, s3));
        }
        // (the splash: 7 balls as the first level's breath, out at 2.5 m/s slowed by 2.5, gone in 0.26 .. 0.38 s, each 0.012 s after the one before)
        for (let i = 0; i < 7 && counts.jetBits < jetBits.instanceMatrix.count; i++) {
          const h1 = frac(Math.sin((i + 1 + k * 7) * 12.9898 + mc.line * 3.1) * 43758.5453);
          const h2 = frac(Math.sin((i + 1 + k * 7) * 78.233 + mc.line * 1.3) * 12543.871);
          const t = age - i * 0.012;
          const life = 0.26 + 0.12 * h2;
          if (t < 0 || t >= life) continue;
          const a = ((i + h1 * 0.6) / 7) * Math.PI * 2;
          const out = 1 - Math.exp(-2.5 * t);
          const v = t / life;
          const rim = g('jetFat') * g('jetFlare');
          p.set(ox + aim.x + Math.cos(a) * (rim + out), aim.y + g('splashUp') + 0.6 * out - 2 * t * t, oz + aim.z + Math.sin(a) * (rim + out));
          s3.setScalar(Math.max(0.005, g('splashSize') * (0.6 + 0.6 * h2) * (1 - v * v)));
          jetBits.setMatrixAt(counts.jetBits++, m4.compose(p, q.identity(), s3));
        }
      });
    }
    return { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop: boughtBounce(mc, now, num) };
  };

  const place = (mc: Machine): void => {
    mc.body.position.set(0, 0, 0);
  };

  return { step, place };
}

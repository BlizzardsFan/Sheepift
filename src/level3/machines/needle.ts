// The needle on the page, each frame (./index.ts calls it): its syringe turned to the rump under
// it, drawn back, jabbed and pushed, its dose going out at the tip and coming back in from the jar,
// and the jar crouching for the jab. Only those small parts move: its red base and its body stand
// still at its work (they bounce once as its upgrade is bought: ./bought.ts).
//
// The beats are written at the line's first speed; ../acts/paced.ts says where they really come
// at the line's pace, and the quick things (a lift, a bounce) go by the seconds since they began.
import { Box3, Group, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Mesh, Object3D } from 'three';
import { bounce, knock } from '../../stations/curves';
import { NEEDLE_AIM } from '../acts/aim';
import { lift, liftOf } from '../acts/curves';
import { NEEDLE_KNOTS } from '../acts/needle-tracks';
import { snapPress, snapsAt, snapTimes } from '../acts/needle-snap';
import { pacedOf } from '../acts/paced';
import { boughtBounce } from './bought';
import { needlePose, syringeAim } from './drive';
import type { BodyPose, Frame, Machine, MachineKit, Turn } from './kit';
import { groupParts } from './parts';
import { drawnSound } from '../../audio/ui';

/** The needle model's syringe: where it turns (the jar's middle, up at the pipe), and its tip with the syringe up (the model's own numbers). */
const SYRINGE = { pivot: { x: -2.059, y: 2.958, z: -3.296 }, tip: { x: -0.5, y: 2.657, z: 0.062 } };
/** The parts of the jar that crouch for the jab (never the base), and where they crouch about: the jar's foot, in its middle. */
export const JAR_PARTS = ['PROP_l3-shot-lid', 'PROP_l3-shot-jar-glass', 'SHOT_POTION'] as const;
export const JAR_FOOT = { x: -2.06, y: 1.09, z: -3.3 };
/** The dose in the syringe, and the syringe's tip it goes out at. */
const DOSE = 'PROP_l3-shot-syringe-potion';
const TIP = 'PROP_l3-shot-syringe-part-1';

/**
 * Puts the dose of a syringe (`dose`, a child of `syringe`) in a group of its own whose z runs
 * along the syringe towards its tip (`tip`: from the dose's middle to the tip's), standing at the
 * dose's end at the tip: scaling the group's z then shortens the dose along the syringe, its end at
 * the tip staying where it is. Null without the parts.
 */
export function strokeOf(syringe: Object3D, dose: Object3D | undefined, tip: Object3D | undefined): Group | null {
  if (!dose || !tip || dose.parent !== syringe) return null;
  syringe.updateMatrixWorld(true);
  const inSyringe = (o: Object3D): Vector3 => syringe.worldToLocal(middleOf(o));
  const from = inSyringe(dose);
  const way = inSyringe(tip).sub(from);
  if (way.lengthSq() < 1e-9) return null;
  way.normalize();
  // (how far the dose reaches along the way, from its middle: its points as the syringe has them)
  let far = 0;
  const v = new Vector3();
  dose.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    const pos = g?.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      far = Math.max(far, syringe.worldToLocal(v).sub(from).dot(way));
    }
  });
  const group = new Group();
  group.name = 'needle-dose';
  group.position.copy(from).addScaledVector(way, far);
  group.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), way));
  syringe.add(group);
  group.updateMatrixWorld(true);
  group.attach(dose);
  return group;
}

/** The middle of a thing in the world (of the box round its points). */
function middleOf(o: Object3D): Vector3 {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o, true).getCenter(new Vector3());
}

/** What a needle model is given once it is in: the jar's group, and the dose's along the syringe. */
interface NeedleParts {
  jar: Group;
  dose: Group | null;
  lidSize: number;
}

export function needleStep(kit: MachineKit): (mc: Machine, t: Turn, f: Frame) => BodyPose {
  const { tune, num, sizes } = kit;
  const g = (k: string): number => tune.get(`level3actNeedle.${k}` as 'level3actNeedle.jarStep');
  const given = new WeakMap<Object3D, NeedleParts>();
  const partsOf = (model: Object3D): NeedleParts => {
    const had = given.get(model);
    if (had) return had;
    const syringe = model.getObjectByName('SHOT_SYRINGE');
    const lid = model.getObjectByName('PROP_l3-shot-lid');
    const made: NeedleParts = {
      jar: groupParts(model, JAR_PARTS, JAR_FOOT, 'needle-jar').group,
      dose: syringe ? strokeOf(syringe, model.getObjectByName(DOSE), model.getObjectByName(TIP)) : null,
      lidSize: lid ? lid.scale.y : 1,
    };
    given.set(model, made);
    return made;
  };
  /** (for the sound: how long since each machine's needle went in, the frame before) */
  const hitWas = new WeakMap<object, number>();
  return (mc, { part, useModel, w }, { now, dt, acts, workSeconds, state }) => {
    const secs = workSeconds('needle');
    const pace = secs / Math.max(1e-3, tune.get('level3.needleTime'));
    const clock = pacedOf(tune, acts, 'needle', NEEDLE_KNOTS, pace, secs);
    // (idle: as it was left at the end of its last go)
    const done = w.busy ? w.done : 1;
    const beats = acts.get('needle').beats;
    const since = (beat: string, edge: 'from' | 'to' = 'from'): number => (beats[beat] ? clock.since(clock.when(beats[beat][edge]), done) : -Infinity);
    const pose = needlePose({ busy: true, done: clock.beats(done) }, acts);
    // (at the faster speeds: the whole dose in in one quick push, out at once: ../acts/needle-snap.ts)
    const snap = snapsAt(tune, state?.speed?.level || 1) && beats.unpush ? snapTimes(tune, acts, clock, secs, state?.speed?.level || 1) : null;
    if (snap && clock.beats(done) < beats.unpush.from) pose.press = snapPress(snap, done);
    // the syringe: drawn back and jabbed by its beats; from the pull beat's start (or, faster, as
    // soon as the dose is in) out on the slow lift
    const tPull = snap ? clock.since(snap.pullFrom, done) : since('pull');
    let stab = pose.stab;
    if (tPull >= 0 && beats.jab && beats.pull) {
      const slow = liftOf(tune, 'slow');
      stab = beats.jab.value + (beats.pull.value - beats.jab.value) * lift(tPull, slow.w, slow.z);
    }
    // the jar: crouched with the draw back, up on the quick lift from the moment the needle is in
    const tHit = since('jab', 'to');
    const hitBefore = hitWas.get(mc);
    if (hitBefore !== undefined && w.busy && hitBefore < 0 && tHit >= 0) drawnSound('l3-needle');
    hitWas.set(mc, w.busy ? tHit : -Infinity);
    const quick = liftOf(tune, 'quick');
    const crouch = tHit >= 0 ? 1 - lift(tHit, quick.w, quick.z) : pose.crouch;
    if (useModel) {
      const { jar, dose, lidSize } = partsOf(part);
      const tall = 1 - g('crouchBy') * crouch;
      const wide = 1 / Math.sqrt(Math.max(0.2, tall));
      jar.scale.set(wide, tall, wide);
      const syringe = part.getObjectByName('SHOT_SYRINGE');
      // the tip comes down on the rump of the sheep under it (where its plaster went), wherever that is now
      const rump = NEEDLE_AIM.get(mc.line);
      const at = rump && w.busy ? syringeAim(SYRINGE.pivot, SYRINGE.tip, { x: rump.x - mc.root.position.x, y: rump.y - g('tipIn'), z: rump.z - mc.root.position.z }) : null;
      const turn = at ? at.yaw : 0;
      mc.yaw += (turn - mc.yaw) * Math.min(1, dt * 10);
      if (syringe) {
        syringe.rotation.y = mc.yaw;
        // (each push of the plunger knocks the syringe along its stroke, a bigger knock each time)
        let kick = 0;
        if (snap) kick = knock(clock.since(snap.pushFrom, done), g('syringeKnock') * 1.25, 5, 9);
        else
          ['go1', 'go2', 'go3'].forEach((name, k) => {
            kick += knock(since(name), g('syringeKnock') * [0.85, 1.05, 1.25][k], 5, 9);
          });
        syringe.rotation.x = (stab > 0 && at ? at.pitch : num('shotDown')) * (stab + kick);
        // (and it bounces as it gets in: the hit)
        const b = bounce(tHit, g('syringePopTime'), g('syringePopTurn'), g('syringePopSwell'));
        syringe.rotation.z = b.turn;
        syringe.scale.setScalar(b.size);
      }
      if (dose) {
        // (the dose goes out at the tip: shorter along the syringe, its end at the tip still; back in from the far end)
        const left = Math.max(0, 1 - g('plungerBy') * pose.press);
        dose.scale.z = Math.max(1e-4, left);
        dose.visible = left > 1e-3;
      }
      // (as the syringe is full again, the jar's lid bounces: ready for the next)
      const lid = part.getObjectByName('PROP_l3-shot-lid');
      if (lid) lid.scale.setScalar(lidSize * bounce(since('unpush', 'to'), g('lidPopTime'), 0, g('lidPopSwell')).size);
    } else {
      const syringe = part.getObjectByName('syringe');
      if (syringe) syringe.position.copy(syringe.userData.rest as Vector3).addScaledVector(syringe.userData.dir as Vector3, stab * sizes.needleStab);
      const dose = part.getObjectByName('dose');
      if (dose) dose.scale.y = Math.max(0.02, 1 - pose.press);
    }
    // (the liquid in the jar goes down a step as it fills the syringe, and fills up again; it does not sway)
    const inJar = part.getObjectByName(useModel ? 'SHOT_POTION' : 'jar-liquid');
    if (inJar) inJar.scale.y = (useModel ? 1 : 0.8) - g('jarStep') * pose.jar;
    return { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop: boughtBounce(mc, now, num) };
  };
}

// The claw at each line's head on the page (./index.ts loads it and calls it each frame): a crane.
// Its arm turns on the post (stretched up to it), the runner goes along the arm, the cord lets the
// hand down from it and the hand swings from it; the fingers open and shut, and it bounces as they
// shut on a lamb. Where all of it is: ../claw-rig.ts (and ../claw-path.ts; where in its round:
// ../acts/claw-cycle.ts). The cord is drawn thicker and dark.
//
// The model (CLAW_ARM > CLAW_TROLLEY > CLAW_HANG > CLAW_CORD, CLAW_HAND): the runner's place is
// CLAW_TROLLEY's x along the arm, the pendulum turns CLAW_HANG, the cord grows down from it 1 m to
// a scale.y of 1, and the hand hangs at its end. A model without the runner and the hang has
// them made here, the hand and cord put under them.
import { Box3, Group, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { buildPaints } from '../scene/paint';
import type { Tune } from '../../config/tune';
import { bounce, knock } from '../../stations/curves';
import { CLAW_CYCLES, clawTimesOf } from '../acts/claw-cycle';
import { partDrop } from '../appear';
import { CLAW_MODEL, clawNumbers, clawPose, clawPut } from '../claw-path';
import { CLAW_RIGS } from '../claw-rig';
import { LAYOUT } from '../layout';
import type { Frame } from './kit';
import { drawnSound } from '../../audio/ui';

export interface Claws {
  /** Its model is in: one on each line, added under `root`. */
  load(m: Object3D, root: Object3D, add: (parent: Object3D, o: Object3D) => void): void;
  step(f: Frame, since: (line: number) => number): void;
}

/** When each claw last did each of the things it bounces for (seconds of `now`). */
interface Pops {
  hand: number;
  trolley: number;
  touch: number;
}

export function createClaws(tune: Tune): Claws {
  const claws: (Object3D | null)[] = LAYOUT.lines.map(() => null);
  /** Each claw's place in its round last frame, and when it last bounced. */
  const clawWas: number[] = [];
  const pops: Pops[] = [];
  /** The claw model's post, how tall (measured on the model as the file has it, its foot at the origin). */
  let clawBaseTall = 1;
  /** The hand's palm (the hub's underside) under the hand's top, metres (measured on the model; what it is drawn short and long about). */
  let palmDrop = 0.72;
  const paints = buildPaints(tune);
  const num = (k: string): number => tune.get(`level3actClaw.${k}` as 'level3actClaw.bobBy');

  /** The model set right once, before it is copied for each line. */
  const setRight = (m: Object3D): void => {
    m.updateMatrixWorld(true);
    // the runner and the point the hand hangs from (a model without them: made here)
    const arm = m.getObjectByName('CLAW_ARM');
    const hand = m.getObjectByName('CLAW_HAND');
    const cord = m.getObjectByName('CLAW_CORD');
    if (arm && hand && !m.getObjectByName('CLAW_HANG')) {
      const trolley = new Group();
      trolley.name = 'CLAW_TROLLEY';
      trolley.position.set(hand.position.x, 0, 0);
      const hang = new Group();
      hang.name = 'CLAW_HANG';
      trolley.add(hang);
      arm.add(trolley);
      hang.add(hand);
      hand.position.set(0, 0, 0);
      if (cord) {
        hang.add(cord);
        cord.position.set(0, 0, 0);
        // (this cord grew up from the hand: turned over, it grows down from the runner)
        cord.rotation.x = Math.PI;
      }
      m.updateMatrixWorld(true);
    }
    // measured: the arm's underside over the ground, the fingertips under the hand's top
    const a = m.getObjectByName('CLAW_ARM');
    const h = m.getObjectByName('CLAW_HAND');
    if (a && h) {
      const handY = h.getWorldPosition(new Vector3()).y;
      let low = Infinity;
      for (let k = 0; k < 3; k++) {
        const f = m.getObjectByName(`PROP_l3-claw-finger-${k}`);
        if (f) low = Math.min(low, new Box3().setFromObject(f).min.y);
      }
      const hang = m.getObjectByName('CLAW_HANG');
      CLAW_MODEL.armY = (hang ?? a).getWorldPosition(new Vector3()).y;
      // (the hand's top as the model has it, the cord it hangs on as long as the file has it)
      if (Number.isFinite(low)) CLAW_MODEL.tipDrop = handY - low;
      const hub = m.getObjectByName('PROP_l3-claw-hub');
      if (hub) palmDrop = Math.max(0.05, handY - new Box3().setFromObject(hub).min.y);
    }
    // the cord thicker (the model's is 0.29 m) and dark, to be seen on the brick floor
    const cordProp = m.getObjectByName('PROP_l3-claw-cord');
    if (cord && cordProp) {
      const box = new Box3().setFromObject(cordProp);
      const had = Math.max(0.01, box.max.x - box.min.x);
      const fat = num('cordFat') / had;
      cord.scale.x *= fat;
      cord.scale.z *= fat;
      cordProp.traverse((o) => {
        if ((o as Mesh).isMesh) (o as Mesh).material = paints.of('grey');
      });
    }
  };

  const load = (m: Object3D, root: Object3D, add: (parent: Object3D, o: Object3D) => void): void => {
    m.updateMatrixWorld(true);
    const base = m.getObjectByName('PROP_l3-claw-base');
    if (base) {
      const box = new Box3().setFromObject(base);
      clawBaseTall = Math.max(0.1, box.max.y);
    }
    // (measured first: the post is measured as the file has it)
    setRight(m);
    LAYOUT.lines.forEach((line, li) => {
      const c = m.clone(true);
      c.name = `level3-claw-${li}`;
      c.position.set(line.claw.x, 0, line.claw.z);
      add(root, c);
      claws[li] = c;
    });
  };

  const step = ({ now, state, v, times }: Frame, since: (line: number) => number): void => {
    // the claws, as ../claw-rig.ts has them (the arm's turn, 0 towards +z; the model's arm lies
    // along +x). The whole claw stands postLift higher.
    const cn = clawNumbers(tune);
    const fingerShut = tune.get('level3actClaw.fingerShut');
    const fingerOpen = tune.get('level3actClaw.fingerOpen');
    const cycles = v.fake ? null : CLAW_CYCLES.of(state, cn.acts, clawTimesOf(tune));
    const rigs = cycles ? CLAW_RIGS.of(state, cycles, LAYOUT, cn, tune) : null;
    const beats = cn.acts.get('claw').beats;
    claws.forEach((c, li) => {
      if (!c) return;
      const drop = v.fake ? null : partDrop(since(li), 'claw', times);
      c.visible = v.built(li) && (!drop || drop.shown);
      if (!c.visible) return;
      c.position.y = drop ? drop.up : 0;
      // (the arm and all it carries stand postLift higher; the post under it is stretched up to it, its foot on the floor)
      const base = c.getObjectByName('PROP_l3-claw-base');
      const arm = c.getObjectByName('CLAW_ARM');
      if (base && arm) {
        // (a PROP_ node keeps a scale of its own from the file: stretched on top of it)
        base.userData.sy ??= base.scale.y;
        base.userData.py ??= base.position.y;
        arm.userData.y ??= arm.position.y;
        const tall = clawBaseTall;
        // (stretched about its own middle: raised as much, so its foot stays on the floor and its top meets the arm)
        const k = (tall + cn.postLift) / Math.max(0.1, tall);
        base.scale.y = (base.userData.sy as number) * k;
        base.position.y = (base.userData.py as number) * k;
        arm.position.y = (arm.userData.y as number) + cn.postLift;
      }
      const u = cycles ? cycles[li]?.u ?? 1 : v.claw(li).done * clawPut(cn.acts);
      const pose = rigs?.[li] ?? clawPose(LAYOUT, li, u, cn);
      const trolley = c.getObjectByName('CLAW_TROLLEY');
      const hang = c.getObjectByName('CLAW_HANG');
      const hand = c.getObjectByName('CLAW_HAND');
      const cord = c.getObjectByName('CLAW_CORD');
      // what it bounces for: the fingers shutting on a lamb (the whole hand, as a first level thing
      // that can take a sheep looks up: stations/thing.ts); the runner stopping out over the tray,
      // over the lamb and back in close; the hand coming down on the lamb's back
      const p = (pops[li] ??= { hand: -Infinity, trolley: -Infinity, touch: -Infinity });
      const was = clawWas[li] ?? u;
      const past = (at: number): boolean => was < at && u >= at;
      // (and as it lets go, lighter)
      if (past(beats.pinch.from) || past(beats.release.from)) p.hand = now;
      // (for the sound: the fingers shutting on its lamb)
      if (past(beats.pinch.from)) drawnSound('l3-claw-grab');
      if (past(beats.out.to) || past(beats.aim.to) || (was > u && was > beats.pull.from)) p.trolley = now;
      if (past(beats.down.to)) p.touch = now;
      clawWas[li] = u;
      if (arm) {
        arm.rotation.y = pose.turn - Math.PI / 2;
        // (lifting a lamb it nods about the post's top: the arm and what it carries, not the post)
        arm.rotation.z = pose.nod;
      }
      if (trolley) {
        trolley.position.x = pose.reach;
        const tb = bounce(now - p.trolley, num('trolleyPopTime'), 0, num('trolleyPopSwell'));
        trolley.userData.s ??= trolley.scale.x;
        trolley.scale.setScalar((trolley.userData.s as number) * tb.size);
      }
      if (hang) {
        // (the pendulum: along the arm turns about its z, across it about its x)
        hang.rotation.z = pose.swing.along;
        hang.rotation.x = -pose.swing.across;
      }
      const touch = now - p.touch;
      const touched = touch >= 0 && touch < num('touchTime');
      // (come down on the lamb's back: the hand knocks up and settles, the cord with it)
      const up = knock(touch, num('touchKnock'), num('touchHz'), num('touchDecay'));
      const hb = bounce(now - p.hand, tune.get('level3actClaw.handPopTime'), tune.get('level3actClaw.handPopTurn'), tune.get('level3actClaw.handPopSwell'));
      // (drawn short and wide or long and thin about its palm, keeping its volume: crouched as it gets
      // ready, long as it drops, flattened on the lamb's back; its top, where the cord meets it, is
      // lower by as much as the palm stays put, the cord drawn to it)
      const tall = Math.max(0.5, 1 + pose.stretch);
      const lower = palmDrop * (1 - tall);
      if (hand) {
        hand.userData.s ??= hand.scale.x;
        hand.position.set(0, -(pose.cord - up + lower), 0);
        const s = (hand.userData.s as number) * hb.size;
        hand.scale.set(s / Math.sqrt(tall), s * tall, s / Math.sqrt(tall));
        hand.rotation.z = hb.turn;
        // (turned on its cord, its lamb with it: from across the arm to the way the belt goes, ../claw-path.ts clawHeldTurn)
        hand.rotation.y = pose.handTurn;
      }
      if (cord) {
        cord.userData.sx ??= cord.scale.x;
        cord.userData.sz ??= cord.scale.z;
        // (slack the frames the hand comes down on the lamb: drawn a little thicker)
        const fat = touched ? 1 + num('touchFat') : 1;
        cord.scale.set((cord.userData.sx as number) * fat, Math.max(0.001, pose.cord - up + lower), (cord.userData.sz as number) * fat);
      }
      // (waiting open over the trough for its lamb, its fingers open and shut a little; coming down
      // on its back, they shake)
      const idle = cycles?.[li]?.waits === 'lamb' ? tune.get('level3actClaw.idleOpen') * Math.sin(2 * Math.PI * tune.get('level3actClaw.idleRate') * now + li) : 0;
      const shake = touched ? num('touchShake') * Math.sin((Math.PI * 2 * touch) / num('touchTime')) : 0;
      for (let k = 0; k < 3; k++) {
        const f = c.getObjectByName(`CLAW_FINGER_${k}`);
        if (f) f.rotation.z = fingerShut + (fingerOpen - fingerShut) * (pose.open + idle) + shake;
      }
    });
  };

  return { load, step };
}

// The gate where the wool and the cans part, on the page (./index.ts loads it and calls it each
// frame): a plate with one arm on it that swings to shut the way the next thing must not take
// (../scene/gate-view.ts draws it; ../sort-look.ts says what comes next). It stands where the
// turntable there once was, as big.
import type { Object3D } from 'three';
import { tune } from '../../config/tune';
import { bounce } from '../../stations/curves';
import { LAYOUT } from '../layout';
import { buildGateView } from '../scene/gate-view';
import type { GateView } from '../scene/gate-view';
import { buildPaints } from '../scene/paint';
import { sortLook } from '../sort-look';
import type { SortLook } from '../sort-look';
import type { Frame } from './kit';
import { sceneSound } from '../../audio/ui';

export interface Sorter {
  /** Builds the gate under `root` where the wool's way to its store starts (once). */
  load(root: Object3D): void;
  step(f: Frame): void;
}

export function createSorter(num: (k: string) => number): Sorter {
  let gate: GateView | null = null;
  let arm: Object3D | null = null;
  const part = LAYOUT.toStore.wool[1];
  // (the arm's swing as the gate has it, last frame; when it last got to a side, and which)
  let lastTurn = 0;
  let armed = false;
  let poppedAt = -Infinity;
  let popWay = 0;

  const load = (root: Object3D): void => {
    if (gate) return;
    // (as big as the turntable was: its model 4 m across, drawn sortScale as big)
    gate = buildGateView(root, tune, buildPaints(tune), part, 4 * num('sortScale'));
    arm = root.getObjectByName('level3-sorter-arm') ?? null;
    lastTurn = arm ? arm.rotation.y : 0;
  };

  /**
   * As the arm gets to the side it swings to, it bounces (on top of the gate's own swing): on a
   * little further that way and back, swelling a little (sortPop*, real seconds). Only the arm: its
   * plate and post are not touched, and where things go is the rules' as before.
   */
  const pop = (now: number): void => {
    if (!gate || !arm) return;
    const turn = arm.rotation.y;
    const swing = gate.plan.swing;
    if (Math.abs(turn) < swing * 0.5) armed = true;
    if (armed && Math.abs(lastTurn) < swing - 1e-6 && Math.abs(turn) >= swing - 1e-6) {
      armed = false;
      sceneSound('l3-sorter');
      poppedAt = now;
      popWay = Math.sign(turn);
    }
    lastTurn = turn;
    const b = bounce(now - poppedAt, num('sortPopTime'), num('sortPopTurn'), num('sortPopSwell'));
    arm.rotation.y = turn + popWay * b.turn;
    arm.scale.multiplyScalar(b.size);
  };

  const step = ({ now, state, v }: Frame): void => {
    if (!gate) return;
    const speed = tune.get('level3.storeSpeed');
    if (v.fake) {
      // (a made-up line: a thing of the other kind every second and a half)
      const side = Math.floor(now / 1.5) % 2 === 0 ? 1 : -1;
      const look: SortLook = { next: { id: Math.floor(now / 1.5), kind: side === 1 ? 'wool' : 'cans', side, at: -gate.plan.plate / 2 + ((now / 1.5) % 1) * gate.plan.plate, secs: 0, waiting: false }, last: null };
      gate.step(now, look, speed);
      pop(now);
      return;
    }
    gate.step(state.time, sortLook(state.goods, LAYOUT, { gather: tune.get('level3.gatherSpeed'), store: speed }, gate.mark), speed);
    pop(now);
  };

  return { load, step };
}

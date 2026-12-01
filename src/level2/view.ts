// What is drawn of the second level's things: their models (./props-view.ts: the fence round the
// field, the cloning machines), and the shapes made in code: the troughs
// with their grain (./trough-view.ts) and the milk bars (./milk-view.ts). With
// ?variant=props=code the shapes made in code are all of it, as before the models (the fence:
// ./pen-view.ts, the cloning machines: ./clone-view.ts).
import { Group } from 'three';
import type { Material, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Clone } from './clone';
import { buildCloneView } from './clone-view';
import type { Milk } from './milk';
import { buildMilkView } from './milk-view';
import type { MilkViewParts } from './milk-view';
import type { Pen } from './layout';
import { buildPenView } from './pen-view';
import { buildPropsView } from './props-view';
import type { PropsView, PropsParts } from './props-view';
import type { Trough } from './trough';
import { buildTroughView } from './trough-view';
import type { TroughView, TroughViewParts } from './trough-view';

export interface Level2View {
  step(dt: number, now: number): void;
  /** The cloning machine's bounce begins now. */
  pop(now: number): void;
  /** The things' models (./props-view.ts). */
  readonly props: PropsView;
  /** The troughs (./trough-view.ts), if there are any. */
  readonly troughs: TroughView | null;
}

export function buildLevel2View(tune: Tune, parent: Object3D, pen: () => Pen, clone: Clone, trough?: Trough, milk?: Milk, through?: PropsParts['through'], cloneOut?: PropsParts['cloneOut'], troughPuff?: TroughViewParts['puff'], milkGrown?: MilkViewParts['grown']): Level2View {
  const get = (k: string): string => tune.get(`level2.${k}` as 'level2.blockLight') as string;
  const material = (part: 'block' | 'lamp'): Material =>
    createToon(tune, { ...PLAIN_LOOK, light: get(`${part}Light`), mid: get(`${part}Mid`), dark: get(`${part}Dark`) }).material;
  const blockMat = material('block');
  const lampMat = material('lamp');

  const root = new Group();
  root.name = 'level2-things';
  addToScene(parent, root, { cast: true });

  // ----- the models (./props-view.ts); while they are shown, of the shapes below only the troughs and the milk bars are drawn
  const props = buildPropsView(tune, parent, { pen, clone, through, cloneOut });

  // ----- the fence without its model (./pen-view.ts)
  const things = buildPenView(tune, root, { pen, bare: () => props.on });

  // ----- the troughs (./trough-view.ts)
  const troughs = trough ? buildTroughView(tune, root, { rows: () => trough.rows(), feedAt: () => trough.feedAt, biteAt: () => trough.biteAt, puff: troughPuff }) : null;

  // ----- the cloning machine (./clone-view.ts)
  const machine = buildCloneView(tune, root, clone, { body: blockMat, lamp: lampMat }, () => props.on);

  // ----- the milk bars (./milk-view.ts)
  const bars = milk ? buildMilkView(tune, root, milk, { grown: milkGrown }) : null;

  return {
    props,
    troughs,
    pop(now) {
      machine.pop(now);
    },
    step(dt, now) {
      props.step(dt, now);
      things.step();
      troughs?.step(dt, now);
      machine.step(dt, now);
      bars?.step(dt);
    },
  };
}

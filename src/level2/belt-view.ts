// The belt as drawn (no rules here; ./belt.ts has them), plain shapes for now: a low, stout frame
// of warm light grey under a cream top, soft honey-gold slats across it that slide along with
// the sheep, and a big cream roller at its head that rolls in front as the belt runs in and turns
// as it runs. Its head lands with a small bounce. Nothing is drawn before it is bought.
import { CylinderGeometry, Group, Mesh } from 'three';
import type { Material, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { bounce } from '../stations/curves';
import type { Belt } from './belt';

export interface BeltView {
  step(dt: number): void;
}

/** How many slats there may be at most (the belt is never longer than SLATS * slat gap). */
const SLATS = 64;
/** The head's bounce when it lands: how long (s), how much it swells and turns. */
const LAND = 0.45;

export function buildBeltView(tune: Tune, parent: Object3D, belt: Belt): BeltView {
  const get = (k: string): number => tune.get(`level2Belt.${k}` as 'level2Belt.top');
  const col = (k: string): string => tune.get(`level2Belt.${k}` as 'level2Belt.frameLight');
  const tones = (part: string): { light: string; mid: string; dark: string } => ({ light: col(`${part}Light`), mid: col(`${part}Mid`), dark: col(`${part}Dark`) });
  const mat = (part: string): Material => {
    const toon = createToon(tune, { ...PLAIN_LOOK, ...tones(part) });
    tune.onChange((path) => {
      if (path.startsWith(`level2Belt.${part}`)) toon.set(tones(part));
    });
    return toon.material;
  };
  const frameMat = mat('frame');
  const topMat = mat('top');
  const slatMat = mat('slat');
  const rollMat = mat('roll');

  // (made at size 1 and scaled to the belt's length and height)
  const block = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
  const sheet = new RoundedBoxGeometry(1, 1, 1, 2, 0.04);
  const slatShape = new RoundedBoxGeometry(1, 1, 1, 2, 0.3);
  const drum = new CylinderGeometry(1, 1, 1, 20).rotateX(Math.PI / 2);

  const root = new Group();
  root.name = 'level2-belt';
  root.visible = false;
  addToScene(parent, root, { cast: true });
  const frame = new Mesh(block, frameMat);
  const top = new Mesh(sheet, topMat);
  const head = new Group();
  const roll = new Mesh(drum, rollMat);
  head.add(roll);
  root.add(frame, top, head);
  const slats = Array.from({ length: SLATS }, () => {
    const m = new Mesh(slatShape, slatMat);
    root.add(m);
    return m;
  });
  root.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });

  let landAt = -1;
  let wasPhase = belt.phase;
  let lastHead = 0;
  let spin = 0;

  return {
    step(dt) {
      root.visible = belt.active;
      if (!belt.active) return;
      if (wasPhase === 'lay' && belt.phase !== 'lay') landAt = belt.clock;
      wasPhase = belt.phase;
      const n = {
        z: belt.line().z,
        far: belt.line().endX,
        topY: get('top'),
        wide: get('wide'),
        r: get('roller'),
        gap: get('slatGap'),
      };
      const headX = belt.headNow;
      const far = n.far;
      const long = Math.max(0.01, far - headX);
      root.position.set(0, 0, n.z);
      const bodyH = n.topY - 0.08;
      frame.scale.set(long, bodyH, n.wide * 0.86);
      frame.position.set(headX + long / 2, bodyH / 2, 0);
      top.scale.set(long, 0.1, n.wide);
      top.position.set(headX + long / 2, n.topY - 0.05, 0);

      // The roller: in front, rolling as the belt runs in, turning as it runs; a bounce when it lands.
      spin += lastHead !== 0 ? (lastHead - headX) / n.r : 0;
      lastHead = headX;
      if (belt.phase === 'run' || belt.phase === 'empty') spin -= (get('speed') * dt) / n.r;
      const pop = bounce(belt.clock - landAt, LAND, 0.12, 0.22);
      head.position.set(headX, n.r, 0);
      head.scale.set(n.r * pop.size, n.r * pop.size, n.wide * 1.04);
      roll.rotation.z = spin;
      head.rotation.z = pop.turn;

      // The slats: one every `gap` metres, sliding to the right with the belt's top.
      const span = SLATS * n.gap;
      const shift = ((belt.moved % n.gap) + n.gap) % n.gap;
      slats.forEach((m, k) => {
        const x = far - k * n.gap + shift - n.gap;
        const on = x > headX + n.r * 0.6 && x < far && k * n.gap < span;
        m.visible = on;
        if (!on) return;
        m.position.set(x, n.topY + 0.02, 0);
        m.scale.set(0.34, 0.12, n.wide * 0.9);
      });
    },
  };
}

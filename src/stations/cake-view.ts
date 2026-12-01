// Draws one cake (./cake.ts): the plate with what is left of it, the candle and its flame.
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import type { Cake } from './cake';
import { byLook, onMap, spotsOf } from './common';
import { knock, springTo, track, wide } from './curves';
import type { Spring } from './curves';
import { buildPart, buildThing } from './thing';
import type { Thing } from './thing';

/**
 * Which way the bite of a clay cake looks (0 = the camera, - = the left): to the sheep, and to be
 * seen. So far round from the camera for a sheep that stands on the usual side (this far round),
 * and by as much less or more for one that stands somewhere else.
 */
const BITE_AT = -1.05;
const USUAL_AT = Math.atan2(-1, -0.4);
/** The same of the models' cake. */
const MODEL_BITE_AT = -0.5;

export interface CakeView {
  thing: Thing;
  step(dt: number, now: number): void;
  /** Where the candle's flame is on the map. */
  flameAt(): { x: number; y: number; z: number };
}

export function buildCakeView(tune: Tune, parent: Object3D, cake: Cake, key: string): CakeView {
  // (the plate stands through it all; the cake on it comes and goes)
  const thing = buildThing(tune, parent, key, [{ puff: 'plate-empty', model: 'l1-plate', piece: { of: 'l1-plate', which: 'bare' } }], { shaded: true });
  // (what is left on the clay one when the cake is eaten)
  const bits = buildPart(tune, thing.holder, { puff: null, model: null, piece: { of: 'l1-plate', which: 'left' } });
  const onPlate = new Group();
  thing.holder.add(onPlate);
  // whole, a bite out of it, half of it (the models: the last two are the same one, smaller)
  const full = buildPart(tune, onPlate, { puff: 'cake-whole', model: 'l1-cake-full' });
  const bitten = buildPart(tune, onPlate, { puff: 'cake-bitten', model: 'l1-cake-half' }, { shift: 0.16 });
  const half = buildPart(tune, onPlate, { puff: 'cake-half', model: 'l1-cake-half' }, { shift: 0.16 });
  const candle = new Group();
  onPlate.add(candle);
  buildPart(tune, candle, { puff: 'candle', model: 'candle', clay: 'candle' });
  const flame = new Group();
  candle.add(flame);
  buildPart(tune, flame, { puff: 'flame', model: null, clay: 'flame' }, { cast: false });
  // (the models': two plain balls)
  const balls = new Group();
  flame.add(balls);
  const stand = (): void => {
    const s = spotsOf(tune).cake;
    candle.position.set(s.candle.x, s.top - 0.02, s.candle.z);
    flame.position.y = s.candle.h + (tune.get('stations.look') === 'model' ? 0.02 : 0);
    balls.visible = tune.get('stations.look') === 'model';
  };
  stand();
  tune.onChange((path) => {
    if (path === 'stations.look') stand();
  });
  const part = (r: number, colour: string, tall: number, y: number, z = 0): void => {
    const m = new Mesh(new SphereGeometry(r, 12, 10).scale(1, tall, 1).translate(0, y, z), new MeshBasicMaterial({ color: colour }));
    addToScene(balls, m, { cast: false });
  };
  part(0.046, '#f6bd78', 1.9, 0.08);
  part(0.028, '#fff3cf', 1.7, 0.05, 0.035);

  const up = (): number => tune.get(byLook(tune, { puff: 'stations.cakePuffUp', model: 'stations.cakeUp', clay: 'stations.clayCakeUp' } as const));

  const press: Spring = { x: 0, v: 0 };
  const tipAxis = new Vector3();
  let cue = 0;
  let seenBit = -Infinity;
  let seenFresh = -Infinity;
  return {
    thing,
    flameAt() {
      const p = cake.place();
      const s = spotsOf(tune).cake;
      const m = onMap(p, s.candle.x, s.candle.z);
      return { x: m.x, y: up() + (s.top + s.candle.h + 0.04) * p.scale, z: m.z };
    },
    step(dt, now) {
      const t = cake.clock;
      const can = cake.on && cake.hand.can;
      cue += ((can ? 1 : 0) - cue) * (1 - Math.exp(-dt * 12));
      if (cake.bitAt !== seenBit) {
        seenBit = cake.bitAt;
        press.x = -0.22;
        press.v = 0;
      }
      if (cake.freshAt !== seenFresh) {
        seenFresh = cake.freshAt;
        press.x = 0.3;
        press.v = 0;
      }
      springTo(press, 0.05 * cue, 4.4, 0.22, dt);
      const tall = 1 + press.x;
      const lit = (cake.hand.over ? 1 : 0.6) * cue;
      thing.step(now, cake.place(), { tall: 1, hop: up(), cueAt: can ? now - (t - cake.cueAt) : -Infinity, lit, over: cake.hand.over, foot: cake.station.blocks?.()[0]?.r ?? 0.4 * cake.place().scale });
      for (const p of [full, bitten, half, bits]) p.light(lit);
      // coming up new: from nothing, past its size
      const born = t - cake.freshAt;
      const size = track(born, [[0, 0.2], [0.1, 1.18, 'out'], [0.24, 0.94, 'both'], [0.4, 1]]);
      const left = cake.bites;
      // (its shadow on the plate)
      const here = cake.place();
      const big = spotsOf(tune).cake.cake * here.scale * 0.9 * size * [1, 0.95, 0.75, 0][left];
      thing.shade(big > 0 ? [{ ax: here.x, ay: up(), az: here.z, bx: here.x, by: up() + spotsOf(tune).cake.top * here.scale * size - big * 0.6, bz: here.z, r: big }] : []);
      bits.group.visible = left === 3;
      full.group.visible = left === 0;
      bitten.group.visible = left === 1;
      half.group.visible = left === 2;
      // the second bite (of the models, which have one for both): less of it, pushed to the far side of the plate
      const look = tune.get('stations.look');
      const less = look !== 'puff' ? 0.68 : 1;
      const w = wide(tall) * size;
      onPlate.scale.set(w, tall * size, w);
      half.group.scale.setScalar(less);
      // (the bite towards the sheep, on whichever side of the plate it stands)
      const side = cake.side;
      const round = Math.atan2(side.x, side.z) / USUAL_AT;
      const bite = BITE_AT * round - here.turn;
      bitten.group.rotation.y = half.group.rotation.y = byLook(tune, { clay: bite, puff: 0, model: MODEL_BITE_AT * round });
      if (look === 'model') half.group.position.set(round < 0 ? -0.07 : 0.07, 0.012, -0.07);
      else if (look === 'clay') half.group.position.set(-Math.sin(bite) * 0.08, 0.018, -Math.cos(bite) * 0.08);
      else half.group.position.set(0, 0, 0);
      // a bite tips what is left away from the sheep, about its foot, and it springs back with the press
      const tip = left > 0 ? Math.max(0, -press.x) * tune.get('stations.cakeShove') : 0;
      const c = Math.cos(here.turn);
      const s = Math.sin(here.turn);
      // (the way from the sheep, as the plate is turned; up x that way is what it tips about)
      const awayX = -(side.x * c - side.z * s);
      const awayZ = -(side.x * s + side.z * c);
      onPlate.quaternion.setFromAxisAngle(tipAxis.set(awayZ, 0, -awayX).normalize(), tip);
      candle.visible = left === 0;
      flame.visible = cake.lit && left === 0 && born > 0.16;
      // flickers; leans away as it is breathed on, flares up when a sheep it would take is in the hand
      const flick = 1 + 0.12 * Math.sin(now * 21) + 0.07 * Math.sin(now * 37 + 1);
      const flare = 1 + 0.55 * cue + knock(born - 0.16, 0.9, 3, 6);
      flame.scale.set(1.15 * flare, flick * flare * 1.15, 1.15 * flare);
      flame.rotation.z = 0.1 * Math.sin(now * 13);
    },
  };
}

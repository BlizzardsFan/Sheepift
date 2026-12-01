// Draws the house (./house.ts): the model pressed, rocked and stretched about its foot, and the
// light in its heart window.
import { AdditiveBlending, BufferAttribute, CircleGeometry, Group, Mesh, MeshBasicMaterial, ShapeGeometry } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { readPop } from '../factory/staged';
import { addToScene } from '../props/add';
import { heartShape } from '../props/level1-models';
import type { GlowDoor } from '../props/level1-clay';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { knock, springTo, track } from './curves';
import { buildHouseHeart } from './house-heart';
import type { Spring } from './curves';
import type { House } from './house';
import { SPOTS } from './spots';
import { buildThing } from './thing';
import type { Thing } from './thing';

export interface HouseView {
  thing: Thing;
  step(dt: number, now: number): void;
}

/** A disc of radius 1 that fades out to its rim. */
function softDisc(): CircleGeometry {
  const g = new CircleGeometry(1, 36);
  const n = g.getAttribute('position').count;
  const rgba = new Float32Array(n * 4).fill(1);
  // (its middle is the first vertex; the rim is clear)
  for (let i = 1; i < n; i++) rgba[i * 4 + 3] = 0;
  g.setAttribute('color', new BufferAttribute(rgba, 4));
  return g;
}

/** How a house that is rocked three times is turned and how high it hops, `t` seconds into a rock of `time` s. */
export function rockAt(t: number, time: number, k: number): { tilt: number; hop: number; tall: number } {
  if (!(t >= 0) || t >= time) return { tilt: 0, hop: 0, tall: 0 };
  const u = t / time;
  const strong = [0.55, 0.8, 1.15][k] ?? 1;
  const side = k % 2 === 0 ? 1 : -1;
  // over to one side in a frame or two, through the middle to the other, and down with a thud
  const tilt = side * strong * track(u, [[0, 0.05], [0.12, 0.16, 'out'], [0.42, -0.15, 'both'], [0.72, 0.07, 'both'], [1, 0]]);
  const hop = strong * 0.42 * Math.max(0, Math.sin(Math.min(1, u / 0.45) * Math.PI));
  const tall = strong * track(u, [[0, -0.1], [0.14, 0.12, 'out'], [0.45, -0.14, 'in'], [0.7, 0.05], [1, 0]]);
  return { tilt, hop, tall };
}

export function buildHouseView(tune: Tune, parent: Object3D, house: House): HouseView {
  const doorOf = (i: number): GlowDoor => {
    const { door: d, window: w } = SPOTS.clay.house[i];
    return { x: d.x, z: d.z, w: d.w ?? 0.45, h: d.h ?? 0.42, heart: { x: w.x, y: w.y, z: w.z, w: w.w, lean: w.lean ?? 0 } };
  };
  const thing = buildThing(
    tune,
    parent,
    'house',
    [
      { puff: 'house-1', model: 'l1-hut-1', door: doorOf(0) },
      { puff: 'house-2', model: 'l1-hut-2', door: doorOf(1) },
      { puff: 'house-3', model: 'l1-hut-3', door: doorOf(2) },
    ],
    { sink: true },
  );
  // the heart over the door (a paper one on the house of lumps; the models have a window), its light and a glow round it
  const sign = new Group();
  thing.holder.add(sign);
  const paper = new Group();
  sign.add(paper);
  const rimToon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const rim = new Mesh(new ShapeGeometry(heartShape(), 12), rimToon.material);
  rim.scale.set(1.3, 1.28, 1);
  rim.position.set(0, -0.015, 0);
  addToScene(paper, rim, { cast: false });
  const fillToon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff' });
  const fill = new Mesh(new ShapeGeometry(heartShape(), 12), fillToon.material);
  fill.position.z = 0.03;
  addToScene(paper, fill, { cast: false });
  const glowMat = new MeshBasicMaterial({ color: '#ffe68a', transparent: true, opacity: 0 });
  const glow = new Mesh(new ShapeGeometry(heartShape(), 12), glowMat);
  addToScene(sign, glow, { cast: false });
  const haloMat = new MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  const halo = new Mesh(new ShapeGeometry(heartShape(), 12), haloMat);
  addToScene(sign, halo, { cast: false });
  // (the clay house's heart and door shine themselves: a soft light round the heart)
  const shineMat = new MeshBasicMaterial({ color: '#ffb48a', vertexColors: true, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  const shine = new Mesh(softDisc(), shineMat);
  addToScene(sign, shine, { cast: false });
  let flat = true;
  const dress = (): void => {
    const look = tune.get('stations.look');
    const puff = look === 'puff';
    paper.visible = puff;
    flat = look !== 'clay';
    const own = tune.get('paint.creamDark');
    rimToon.set({ light: tune.get('stations.heartRim'), mid: tune.get('stations.heartRim'), dark: own, rampShift: 0.15 });
    fillToon.set({ light: tune.get('stations.heart'), mid: tune.get('stations.heart'), dark: tune.get('stations.heartShade'), rampShift: 0.15 });
    glowMat.color.set(puff ? tune.get('stations.heartLit') : '#ffe68a');
  };
  dress();
  tune.onChange((path) => {
    if (path === 'stations.look' || path.startsWith('stations.heart') || path === 'paint.creamDark') dress();
  });
  // the heart on the door: how big it is drawn, how full
  const heart = buildHouseHeart(tune, thing.holder);
  const heartSize: Spring = { x: 0, v: 0 };
  let heartFill = 0;
  let heartKick = 0;
  let door = house.spots().door;
  const press: Spring = { x: 0, v: 0 };
  let cue = 0;
  let light = 0;
  let seenGulp = -Infinity;
  let seenBang = -Infinity;
  /** Where it is in its breathing while a lamb is under way (radians). */
  let breath = 0;
  /** How far it springs up at the bang (the lower houses go up as far as the old model does). */
  const long = (): number => tune.get(tune.get('stations.look') === 'model' ? 'stations.houseLong' : 'stations.housePuffLong');
  return {
    thing,
    step(dt, now) {
      const clock = house.clock;
      const can = house.hand.can;
      cue += ((can ? 1 : 0) - cue) * (1 - Math.exp(-dt * 12));
      const inside = house.guests.filter((g) => g.in).length;
      let tall = 0;
      let tilt = 0;
      let hop = 0;
      let want = inside > 0 ? 0.75 : 0.5 * cue;
      if (house.gulpAt !== seenGulp) {
        // Gulp: pressed flat at once.
        seenGulp = house.gulpAt;
        press.x = -0.3;
        press.v = 1.2;
      }
      if (house.bangAt !== seenBang) {
        seenBang = house.bangAt;
        press.x = long();
        press.v = 0;
      }
      let freq = 3.6;
      let damping = 0.3;
      let goal = 0.03 * cue;
      if (house.phase === 'idle' && inside > 0) {
        // It breathes round the one that waits.
        goal += 0.045 * Math.sin(clock * 3.4);
        want = 0.65 + 0.2 * Math.sin(clock * 3.4);
      }
      if (house.phase === 'run') {
        const T = house.times;
        const t = house.t;
        const u = house.fill;
        want = 0.75 + 0.25 * u;
        if (u < 1) {
          // It breathes and sways, the quicker and the further the fuller the heart is; a knock from inside now and then.
          breath += 2 * Math.PI * (tune.get('stations.houseSlow') + (tune.get('stations.houseFast') - tune.get('stations.houseSlow')) * u * u) * dt;
          goal += (0.035 + 0.045 * u) * Math.sin(breath);
          tilt += tune.get('stations.houseSway') * u * Math.sin(breath / 2);
          T.knocks.forEach((from, k) => {
            const r = rockAt(t - from, tune.get('stations.houseRock'), k);
            tall += tune.get('stations.houseKnock') * r.tall;
            tilt += tune.get('stations.houseKnock') * r.tilt;
            hop += tune.get('stations.houseKnock') * r.hop;
          });
        } else {
          // Full: pressed low and wide, and still.
          const v = (t - T.full) / Math.max(1e-3, T.bang - T.full);
          goal = track(v, [[0, -0.2], [0.3, -0.36, 'out'], [1, -0.42]]);
          freq = 8;
          damping = 0.8;
          want = 1.15;
        }
      } else breath = 0;
      if (house.phase === 'burst') {
        const since = clock - house.bangAt;
        // held long for a moment
        if (since < house.times.hold) {
          press.x = long();
          press.v = 0;
        }
        want = 1 - since;
      }
      springTo(press, goal, freq, damping, dt);
      light += (Math.max(0, want) - light) * (1 - Math.exp(-dt * 14));
      const lit = (house.hand.over ? 1 : 0.6) * cue;
      thing.step(now, house.place(), { tall: Math.max(0.4, 1 + press.x + tall), tilt: tilt + knock(clock - house.gulpAt, 0.03, 5, 8), hop, cueAt: can ? now - (clock - house.cueAt) : -Infinity, lit, over: house.hand.over, foot: Math.max(house.spots().halfWidth, house.spots().halfDepth) * house.place().scale });
      const w = house.spots().window;
      sign.position.set(w.x, w.y, w.z);
      sign.rotation.x = -(w.lean ?? 0);
      paper.scale.setScalar(w.w);
      glow.position.z = 0.012;
      halo.position.z = 0.02;
      const beat = 1 + 0.06 * Math.sin(clock * (house.phase === 'run' ? 22 : 6.8)) * light;
      glow.scale.setScalar(w.w * 1.06 * beat);
      halo.scale.setScalar(w.w * 1.75 * beat);
      glow.visible = halo.visible = flat && light > 0.01;
      shine.visible = !flat && light > 0.01;
      thing.glow(flat ? 0 : Math.min(1, light) * (0.92 + 0.08 * beat));
      // The heart on the door.
      const run = house.phase === 'run';
      if (run) heartFill = house.fill;
      else heartFill = Math.max(0, heartFill - dt / Math.max(0.02, tune.get('stations.doorHeartDrain')));
      if (house.phase === 'burst') {
        heartSize.x = heartSize.v = 0;
        heartFill = 0;
      }
      const there = inside > 0 && house.phase !== 'burst';
      springTo(heartSize, there ? 1 : 0, there ? 0.9 / Math.max(0.05, tune.get('stations.doorHeartIn')) : 5, there ? 0.42 : 1, dt);
      heart.group.visible = heartSize.x > 0.02;
      if (heart.group.visible) {
        // (as another house comes up in its place: on the door of the one that is still seen)
        if (now - thing.since >= readPop(tune).swapOut) door = house.spots().door;
        const d = door;
        const h = d.h ?? 0.46;
        // it beats with the house's breathing, quicker and harder; full, it swells and holds
        const beats = run && house.fill < 1 ? 1 + (0.03 + 0.06 * house.fill) * Math.max(0, Math.sin(breath)) : 1;
        heartKick += ((run && house.fill >= 1 ? 1 : 0) - heartKick) * (1 - Math.exp(-dt * 22));
        const k = tune.get('stations.doorHeartSize') * heartSize.x * beats * (1 + 0.16 * heartKick);
        heart.group.position.set(d.x, d.y - h / 2 + h * tune.get('stations.doorHeartUp'), d.z + tune.get('stations.doorHeartOut'));
        heart.group.rotation.x = -tune.get('stations.doorHeartLean');
        heart.group.scale.setScalar(Math.max(1e-3, k));
        heart.set(heartFill, heartKick, now);
      }
      shine.position.z = 0.06;
      shine.scale.setScalar(w.w * 1.9 * beat);
      shineMat.opacity = 0.2 * Math.min(1.3, light);
      glowMat.opacity = Math.min(1, light * 1.1);
      haloMat.opacity = 0.35 * Math.min(1.3, light);
    },
  };
}

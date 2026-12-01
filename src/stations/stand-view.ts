// Draws the stand (./stand.ts): the disc and its cushions, the turning pole, the strands of wool
// from the sheep's backs to the pole and the ball they wind into.
import { CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon } from '../props/toon';
import type { Caster } from '../props/casters';
import { puffGeometry } from '../props/puff';
import { woolLook } from '../wool/look';
import { woolPuffSpec } from '../wool/params';
import { onMap, spotsOf } from './common';
import { knock, springTo, track } from './curves';
import type { Spring } from './curves';
import type { SeatState, Stand } from './stand';
import { buildPart, buildThing } from './thing';
import type { Thing } from './thing';

/** Strands per sheep, and pieces per strand. */
const STRANDS = 5;
const PIECES = 12;

export interface StandView {
  thing: Thing;
  /** Something landed on it: pressed by this share. */
  knock(amount: number): void;
  step(dt: number, now: number): void;
}

export function buildStandView(tune: Tune, parent: Object3D, stand: Stand, deps: { topOf(id: number): number; scaleOf(id: number): number }): StandView {
  const thing = buildThing(tune, parent, 'stand', [
    { puff: 'stand-1', model: 'l1-barber-1' },
    { puff: 'stand-2', model: 'l1-barber-2' },
    { puff: 'stand-3', model: 'l1-barber-3' },
  ], { shaded: true });
  // the pole: turns by itself on the disc
  const pole = new Group();
  const poleTurn = new Group();
  thing.holder.add(pole);
  pole.add(poleTurn);
  const polePart = buildPart(tune, poleTurn, { puff: 'spindle', model: 'l1-pole' });

  const wool = createToon(tune, woolLook(tune));
  const strandToon = createToon(tune, { ...woolLook(tune), blend: 0, crease: 0, under: 0, inside: 0 });
  tune.onChange((path) => {
    if (!path.startsWith('sheepLook2.') && !path.startsWith('wool.')) return;
    wool.set(woolLook(tune));
    const l = woolLook(tune);
    strandToon.set({ light: l.light, mid: l.mid, dark: l.dark });
  });
  // the ball: a few lumps round a middle, so that it is bumpy however it turns
  const ball = new Group();
  ball.name = 'level1-wool-ball';
  const round = puffGeometry({ ...woolPuffSpec(tune, 0), count: 26, core: 0.86, lobeMin: 0.24, lobeMax: 0.36, bump: 0.45 });
  const box = round.boundingBox!.getSize(new Vector3());
  round.scale(2 / box.x, 2 / box.y, 2 / box.z);
  const lump = new Mesh(round, wool.material);
  ball.add(lump);
  ball.visible = false;
  addToScene(parent, ball, { cast: true });
  const strands = new InstancedMesh(new CylinderGeometry(1, 1, 1, 7, 1, true), strandToon.material, 4 * STRANDS * PIECES);
  const beads = new InstancedMesh(new SphereGeometry(1, 10, 8), strandToon.material, 4 * STRANDS * 2);
  for (const m of [strands, beads]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    addToScene(parent, m, { cast: true });
  }

  let spin = 0;
  // (it stands turned a little)
  let turn = 0.4;
  const press: Spring = { x: 0, v: 0 };
  const size: Spring = { x: 0, v: 0 };
  const swell: Spring = { x: 0, v: 0 };
  let seenPop = -Infinity;
  let seenBall = 0;
  let cue = 0;

  const casters: Caster[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const p0 = new Vector3();
  const p1 = new Vector3();
  const dir = new Vector3();
  const up = new Vector3(0, 1, 0);
  const q = new Quaternion();
  const scl = new Vector3();
  const m4 = new Matrix4();

  const ballRadius = (puffs: number): number => tune.get('stations.ballSize') * Math.cbrt(Math.max(0, puffs) / 6);

  return {
    thing,
    knock(amount) {
      press.v -= amount * 26;
    },
    step(dt, now) {
      const get = tune.get.bind(tune);
      const r = stand.run;
      const run = stand.phase === 'run' ? stand.t : -1;
      const total = r.wind + r.spin;
      const sat = stand.seats.filter((s) => s.id !== null && s.sat).length;

      // ----- the pole's speed (rad/s): a little with everyone who waits, wound back, then up to full
      cue += ((stand.hand.can ? 1 : 0) - cue) * (1 - Math.exp(-dt * 12));
      let want = 0.9 * sat + 2.2 * cue;
      if (run >= 0) {
        if (run < r.wind) want = -5;
        else if (run < total) want = get('stations.poleSpin') * track((run - r.wind) / r.spin, [[0, 0.25], [0.3, 0.6, 'out'], [1, 1]]);
        else want = 0;
      } else if (stand.phase === 'after') want = 1.2;
      const still = run >= total;
      spin = still ? 0 : spin + (want - spin) * (1 - Math.exp(-dt * (run >= 0 ? 14 : 3)));
      turn -= spin * dt;
      poleTurn.rotation.y = turn;

      // ----- the body: sinks as someone lands, ducks as it starts, shudders, springs up at the pop
      if (stand.poppedAt !== seenPop) {
        seenPop = stand.poppedAt;
        press.x = 0.12;
        press.v = 1.6;
      }
      let goal = 0.02 * cue;
      if (run >= 0) goal = run < r.wind ? -0.14 : run < total ? -0.05 + 0.018 * Math.sin(now * 47) : -0.16;
      springTo(press, goal, run >= 0 ? 6 : 4.2, run >= 0 ? 0.7 : 0.32, dt);
      const rumble = run >= r.wind && run < total ? 0.01 * ((run - r.wind) / r.spin) : 0;
      thing.step(now, stand.place(), { tall: 1 + press.x, tilt: rumble * Math.sin(now * 53), cueAt: stand.hand.can ? now - (stand.clock - stand.cueAt) : -Infinity, lit: (stand.hand.over ? 1 : 0.55) * cue, over: stand.hand.over, foot: stand.spots().radius * stand.place().scale, still: sat > 0 });
      polePart.light((stand.hand.over ? 1 : 0.55) * cue);
      const spots = stand.spots();
      pole.position.set(spots.pole.x, spots.floor, spots.pole.z);
      // (the pole is the same on every level's disc; it stretches up when a sheep could come)
      const tall = get('stations.poleSize') * (1 + 0.08 * cue + (run >= 0 && run < r.wind ? -0.1 : 0) + knock(stand.clock - stand.poppedAt, 0.22, 4, 6));
      const fat = get('stations.poleSize') * (spots.poleWide ?? 1);
      pole.scale.set(fat, tall, fat);

      // ----- the ball
      if (stand.ball > seenBall) swell.v = Math.max(swell.v, 5);
      seenBall = stand.ball;
      springTo(swell, 0, 5, 0.35, dt);
      const radius = ballRadius(stand.ball);
      if (stand.ball <= 0) size.x = size.v = 0;
      else springTo(size, radius, 3.2, 0.8, dt);
      const at = stand.ballAt();
      const R = Math.max(0, size.x);
      ball.visible = R > 0.02;
      const squat = run >= total ? track(run - total, [[0, 0], [0.06, 0.3, 'out']]) : 0;
      const by = at.y + R * spotsOf(tune).ballRise * (1 + press.x) - squat * R * 0.3;
      ball.position.set(at.x, by, at.z);
      ball.rotation.y = turn;
      const bulge = 1 + swell.x * 0.25;
      ball.scale.set(R * bulge * (1 + squat * 0.5), R * bulge * (1 - squat), R * bulge * (1 + squat * 0.5));

      // ----- the shadows on the cushion: the pole's, the sheep's, the ball's
      casters.length = 0;
      const foot = onMap(stand.place(), spots.pole.x, spots.pole.z);
      const unit = stand.place().scale;
      casters.push({ ax: foot.x, ay: spots.floor * unit, az: foot.z, bx: foot.x, by: (spots.floor + spotsOf(tune).pole - 0.12) * unit, bz: foot.z, r: spotsOf(tune).poleRadius * unit * (spots.poleWide ?? 1) });
      stand.seats.forEach((s, i) => {
        if (s.id === null || !s.sat) return;
        const seat = stand.seatAt(i);
        const k = deps.scaleOf(s.id);
        const wool = s.ran ? Math.max(0, Math.min(1, s.shown / Math.max(1, s.coat))) : 1;
        const high = seat.y + 1.05 * k;
        const long = 0.45 * k;
        casters.push({ ax: seat.x - Math.sin(seat.heading) * long, ay: high, az: seat.z - Math.cos(seat.heading) * long, bx: seat.x + Math.sin(seat.heading) * long, by: high, bz: seat.z + Math.cos(seat.heading) * long, r: (0.55 + 0.4 * wool) * k });
      });
      if (ball.visible) casters.push({ ax: at.x, ay: by, az: at.z, bx: at.x, by: by + 0.01, bz: at.z, r: R });
      thing.shade(casters);

      // ----- the strands
      let n = 0;
      let k = 0;
      if (run >= r.wind * 0.8 && run < total) {
        const u = (run - r.wind) / r.spin;
        stand.seats.forEach((s: SeatState, i) => {
          if (s.id === null || !s.sat || s.coat <= 0) return;
          const seat = stand.seatAt(i);
          const scale = deps.scaleOf(s.id);
          const top = deps.topOf(s.id);
          const thin = Math.max(0, Math.min(1, s.shown / Math.max(1, s.coat)));
          for (let j = 0; j < STRANDS; j++) {
            // (one after another at the start; they go thin and let go at the end)
            const from = j * 0.06 - 0.08;
            const grown = Math.min(1, Math.max(0, (u - from) / 0.12));
            const gone = Math.min(1, Math.max(0, (u - (0.9 + 0.02 * j)) / 0.06));
            if (grown <= 0 || gone >= 1) continue;
            const side = (j / (STRANDS - 1) - 0.5) * 2;
            const back = -0.55 + 0.75 * Math.abs(side);
            const sway = 0.12 * Math.sin(now * 23 + j * 1.7 + i);
            const coat = 0.35 * thin;
            const lx = side * (0.42 + coat) * scale;
            const lz = back * scale;
            a.set(seat.x + lx * Math.cos(seat.heading) + lz * Math.sin(seat.heading), seat.y + top * (0.58 + 0.14 * thin - 0.16 * Math.abs(side)), seat.z - lx * Math.sin(seat.heading) + lz * Math.cos(seat.heading));
            // onto the ball's rim, going round with it
            const w = turn * 1 + j * 1.256 + i * 2;
            b.set(at.x + Math.cos(w) * (R * 0.8 + 0.12), by + R * (0.25 * Math.sin(j * 2.1)), at.z + Math.sin(w) * (R * 0.8 + 0.12));
            c.copy(a).lerp(b, 0.5);
            c.y += 0.35 + sway;
            c.x += sway;
            const draw = grown;
            const thick = get('stations.strand') * scale * (0.55 + 0.45 * thin) * (1 - gone);
            for (let m = 0; m < PIECES; m++) {
              const t0 = gone * 1 + (1 - gone) * (m / PIECES) * draw;
              const t1 = gone * 1 + (1 - gone) * ((m + 1) / PIECES) * draw;
              const on = (t: number, out: Vector3): Vector3 => out.set((1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * c.y + t * t * b.y, (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * c.z + t * t * b.z);
              on(t0, p0);
              on(t1, p1);
              dir.subVectors(p1, p0);
              const len = dir.length();
              if (len < 1e-4) continue;
              q.setFromUnitVectors(up, dir.divideScalar(len));
              // (thick where it leaves the coat, thin in the middle)
              const f = (t0 + t1) / 2;
              const w2 = thick * (0.45 + 1.1 * (1 - f) ** 3 + 0.35 * f ** 4);
              p0.add(p1).multiplyScalar(0.5);
              strands.setMatrixAt(n++, m4.compose(p0, q, scl.set(w2, len * 1.12, w2)));
            }
            // tufts of wool running up it
            for (let m = 0; m < 2; m++) {
              const t = (now * 2.3 + j * 0.37 + i * 0.21 + m * 0.5) % 1;
              if (t > draw || gone > 0) continue;
              const x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * c.x + t * t * b.x;
              const y = (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * c.y + t * t * b.y;
              const z = (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * c.z + t * t * b.z;
              const s2 = get('stations.strand') * 2.1 * scale * (1 - 0.45 * t);
              beads.setMatrixAt(k++, m4.compose(p0.set(x, y, z), q.identity(), scl.setScalar(s2)));
            }
          }
        });
      }
      strands.count = n;
      beads.count = k;
      strands.instanceMatrix.needsUpdate = true;
      beads.instanceMatrix.needsUpdate = true;
    },
  };
}


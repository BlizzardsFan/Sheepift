// The machine: a squat box with a funnel and a red lid on top, a chute and a round window on
// the front, a chimney at the back. Stand-in shapes; the motion is the point.
//
// Hover a sheep over it: the lid flips open, a white ring lights round the funnel and the box
// leans towards the sheep (let go = it goes in). Let go: the sheep is pulled down into the funnel,
// stretching and shrinking ("poof"); the lid snaps shut; the box gulps (swells up, holds a beat,
// springs back) with a puff of wool and a star; it chews (rocks and hops a few times, a little
// red sloshes in the window, a puff from the chimney); it crouches and a can pops out of the
// chute ("pop"), the box springing up. More cans: one more crouch and pop each.
import { CircleGeometry, CylinderGeometry, BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, TorusGeometry, Vector3 } from 'three';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Toon } from '../props/toon';
import type { SheepHandle } from '../sheep/index';
import { kickFor } from '../sheep/anim';
import type { Moments } from '../sheep/moments';
import type { GrabFx } from '../sheep/fx';
import { backOut, chewAt, easeIn, gulpAt, gulpLength, popBodyAt, smooth } from './rules';
import type { GulpTiming } from './rules';

/** One sheep on its way in. */
interface Swallow {
  id: number;
  t: number;
  fromX: number;
  fromZ: number;
  fromLift: number;
  fromScale: number;
  cans: number;
}

export interface Machine {
  /** Where the funnel's middle is on the map, and the height of its rim. */
  mouth(): { x: number; z: number; rim: number };
  /** Would a sheep with its spot at (x, z) or seen over (seeX, seeZ) go in if let go? The distance, or null. */
  over(x: number, z: number, seeX: number, seeZ: number): number | null;
  /** A sheep hangs over it (or none): the lid opens, the ring lights. */
  hover(id: number | null): void;
  /** Take this sheep (still held in the sim): it makes `cans` cans. */
  swallow(id: number, x: number, z: number, lift: number, cans: number): void;
  /** Is this sheep on its way in? */
  has(id: number): boolean;
  /** Before the sheep sim steps: move the sheep going in. */
  beforeStep(dt: number): void;
  /** After: the box, the lid, the ring, the pops. */
  step(dt: number, now: number): void;
  /** For the tests: sheep going in, cans still to come out, and whether it is still moving. */
  readonly state: { swallowing: number; pending: number; busy: boolean; eaten: number };
}

/**
 * What the machine looks like and where its parts are. All spots are in the machine's own frame:
 * its foot's middle at the origin, its front towards +z (turned with it on the map).
 */
export interface MachineShape {
  /** Where it stands on the map and its turn (radians, three's rotation.y). */
  at(): { x: number; z: number; turn: number };
  /** Puts its meshes under `body` (the part that squashes, pivoted at the middle of the foot). Called once. */
  attach(body: Group, root: Group): void;
  /** The way in: its middle, the height of its rim, and its radius. */
  mouth(): { x: number; y: number; z: number; r: number };
  /** Where a can comes out, and the way it is thrown (a unit vector on the ground). */
  chute(): { x: number; y: number; z: number; dx: number; dz: number };
  /** Where a puff of smoke leaves it when it starts chewing. */
  chimney(): { x: number; y: number; z: number };
  /** The lid's opening angle (radians; 0 = shut). */
  lid(angle: number): void;
  /** The red in the window, thrown about (radians). */
  slosh(angle: number): void;
  /** Its size changed in tune (factory.*). */
  layout?(): void;
  /** How far a sheep may be from the middle of the way in and still go in (m). */
  reach?(): number;
}

export interface MachineDeps {
  sheep: SheepHandle;
  moments: Moments;
  fx: GrabFx;
  /** A can comes out at (x, y, z) with speed (vx, vy, vz), spinning `spin` rad/s. */
  popCan(x: number, y: number, z: number, vx: number, vy: number, vz: number, spin: number): void;
}

/** The stand-in box: a squat box with a funnel, a red lid, a chute, a round window and a chimney (tune factory.*). */
export function boxShape(ctx: Ctx): MachineShape {
  const { tune } = ctx;
  const get = tune.get.bind(tune);
  const look = (light: string, mid: string, dark: string): Toon => createToon(tune, { ...PLAIN_LOOK, light, mid, dark });
  const bodyToon = look(get('factory.bodyLight'), get('factory.bodyMid'), get('factory.bodyDark'));
  const trimToon = look(get('factory.trimLight'), get('factory.trimMid'), get('factory.trimDark'));
  const lidToon = look(get('factory.lid'), get('factory.lid'), get('factory.lidShade'));
  const glassMat = new MeshBasicMaterial({ color: '#dfeef0' });
  const redMat = new MeshBasicMaterial({ color: get('factory.windowRed') });
  const throatMat = new MeshBasicMaterial({ color: '#3a2a33' });

  const body = new Group();
  const add = (m: Mesh, on: Group = body): Mesh => {
    on.add(m);
    return m;
  };
  const box = add(new Mesh(new BoxGeometry(1, 1, 1), bodyToon.material));
  const funnel = add(new Mesh(new CylinderGeometry(1, 0.55, 1, 24, 1, true), trimToon.material));
  (funnel.material as { side: number }).side = DoubleSide;
  const throat = add(new Mesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), throatMat));
  const lidHinge = new Group();
  body.add(lidHinge);
  const lid = add(new Mesh(new CylinderGeometry(1, 1, 1, 24), lidToon.material), lidHinge);
  const chute = add(new Mesh(new BoxGeometry(1, 1, 1), trimToon.material));
  const chuteMouth = add(new Mesh(new CircleGeometry(1, 16), throatMat));
  const windowRim = add(new Mesh(new TorusGeometry(1, 0.16, 8, 24), trimToon.material));
  const glass = add(new Mesh(new CircleGeometry(1, 24), glassMat));
  const sloshPivot = new Group();
  body.add(sloshPivot);
  const red = add(new Mesh(new CircleGeometry(1, 24, Math.PI, Math.PI), redMat), sloshPivot);
  const chimney = add(new Mesh(new CylinderGeometry(1, 1.15, 1, 12), trimToon.material));

  // The sizes, from tune.
  const dims = { w: 0, d: 0, h: 0, mouth: 0, fh: 0, fx: 0 };
  const layout = (): void => {
    const w = (dims.w = get('factory.bodyW'));
    const d = (dims.d = get('factory.bodyD'));
    const h = (dims.h = get('factory.bodyH'));
    const r = (dims.mouth = get('factory.mouth'));
    const fh = (dims.fh = get('factory.funnelH'));
    const fx = (dims.fx = get('factory.funnelAt') * (w / 2));
    box.scale.set(w, h, d);
    box.position.set(0, h / 2, 0);
    funnel.scale.set(r, fh, r);
    funnel.position.set(fx, h + fh / 2 - 0.02, 0);
    throat.scale.setScalar(r * 0.55);
    throat.position.set(fx, h + 0.01, 0);
    // The lid lies on the rim, hinged at its back edge.
    lidHinge.position.set(fx, h + fh, -r);
    lid.scale.set(r * 1.05, 0.09, r * 1.05);
    lid.position.set(0, 0.045, r);
    // Chute: low on the front, on the right, sloping out.
    const cw = Math.min(0.75, w * 0.32);
    chute.scale.set(cw, 0.42, 0.55);
    chute.position.set(w * 0.26, 0.42, d / 2 + 0.2);
    chute.rotation.x = 0.35;
    chuteMouth.scale.set(cw * 0.42, 0.16, 1);
    chuteMouth.position.set(w * 0.26, 0.36, d / 2 + 0.48);
    // Round window on the front, on the left.
    const wr = Math.min(0.34, h * 0.24);
    windowRim.scale.setScalar(wr);
    windowRim.position.set(-w * 0.22, h * 0.55, d / 2 + 0.02);
    glass.scale.setScalar(wr);
    glass.position.set(-w * 0.22, h * 0.55, d / 2 + 0.025);
    sloshPivot.position.set(-w * 0.22, h * 0.55, d / 2 + 0.03);
    red.scale.setScalar(wr * 0.92);
    // Chimney at the back right.
    chimney.scale.set(0.16, 0.7, 0.16);
    chimney.position.set(w * 0.3, h + 0.35, -d * 0.25);
  };
  layout();

  const applyLook = (): void => {
    bodyToon.set({ light: get('factory.bodyLight'), mid: get('factory.bodyMid'), dark: get('factory.bodyDark') });
    trimToon.set({ light: get('factory.trimLight'), mid: get('factory.trimMid'), dark: get('factory.trimDark') });
    lidToon.set({ light: get('factory.lid'), mid: get('factory.lid'), dark: get('factory.lidShade') });
    redMat.color.set(get('factory.windowRed'));
  };
  tune.onChange((path) => {
    if (path.startsWith('factory.')) applyLook();
  });

  return {
    at: () => ({ x: get('factory.machineX'), z: get('factory.machineZ'), turn: 0 }),
    attach(on) {
      on.add(body);
      for (const m of [throat, chuteMouth, glass, red]) m.castShadow = false;
    },
    mouth: () => ({ x: dims.fx, y: dims.h + dims.fh, z: 0, r: dims.mouth }),
    chute: () => ({ x: dims.w * 0.26, y: 0.5, z: dims.d / 2 + 0.55, dx: 0, dz: 1 }),
    chimney: () => ({ x: dims.w * 0.3, y: dims.h + 0.8, z: -dims.d * 0.25 }),
    lid(angle) {
      lidHinge.rotation.x = -angle;
    },
    slosh(angle) {
      sloshPivot.rotation.z = angle;
    },
    layout,
  };
}

export function buildMachine(ctx: Ctx, deps: MachineDeps, shape: MachineShape = boxShape(ctx)): Machine {
  const { scene, tune } = ctx;
  const { sheep, moments, fx } = deps;
  const get = tune.get.bind(tune);
  const ringMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });

  // root: on the map. body: the part that squashes, pivoted at the middle of its foot.
  const root = new Group();
  root.name = 'can-machine';
  const body = new Group();
  root.add(body);
  const ring = new Mesh(new TorusGeometry(1, 0.06, 6, 40).rotateX(Math.PI / 2), ringMat);
  ring.renderOrder = 4;
  root.add(ring);
  shape.attach(body, root);
  addToScene(scene, root, { cast: true, receive: false });
  ring.castShadow = false;
  // (attach again: addToScene wrote cast shadows on every mesh, the shape may want some off)
  shape.attach(body, root);

  const place = (): void => {
    const at = shape.at();
    root.position.set(at.x, 0, at.z);
    root.rotation.y = at.turn;
  };
  place();
  tune.onChange((path) => {
    if (!path.startsWith('factory.') && !path.startsWith('stage.')) return;
    shape.layout?.();
    place();
  });

  /** A spot in the machine's own frame, on the map. */
  const toMap = (x: number, z: number): { x: number; z: number } => {
    const c = Math.cos(root.rotation.y);
    const s = Math.sin(root.rotation.y);
    return { x: root.position.x + x * c + z * s, z: root.position.z - x * s + z * c };
  };
  /** The way in's middle on the map. */
  const mouthAt = (): { x: number; z: number; rim: number } => {
    const m = shape.mouth();
    const p = root.rotation.y === 0 ? { x: root.position.x + m.x, z: root.position.z + m.z } : toMap(m.x, m.z);
    return { x: p.x, z: p.z, rim: m.y };
  };

  // ----- what is going on

  const swallows: Swallow[] = [];
  /** Hovering: a sheep is over it (wanted), and how far the lid's opening has got (0 .. 1). */
  let hoverId: number | null = null;
  let lidU = 0;
  let lidOpening = true;
  let hover = 0;
  /** Game time of each gulp, chew and crouch-then-pop going on (dropped once over). */
  const gulps: number[] = [];
  const chews: number[] = [];
  const pops: { at: number; done: boolean }[] = [];
  /** When the machine is free to start its next crouch (the last pop's crouch must be over). */
  let nextPop = -Infinity;
  let clock = 0;
  let eaten = 0;
  let popped = 0;
  let slosh = 0;
  let sloshV = 0;

  const gulpTiming = (): GulpTiming => ({ up: get('factory.gulpUp'), rise: get('factory.gulpIn'), hold: get('factory.gulpHold'), back: get('factory.gulpBack') });

  /** The sheep is gone in: the lid shuts, the box gulps, and the cans are lined up. */
  const swallowed = (s: Swallow): void => {
    eaten++;
    const m = mouthAt();
    const g = gulpTiming();
    gulps.push(clock);
    // A puff of wool and a star where the lid meets the rim.
    fx.burst(m.x, m.rim + 0.15, m.z, shape.mouth().r * 0.9, (s.id * 7919 + eaten * 131) | 0);
    moments.grow(m.x, m.rim + 0.25, m.z, 0.9, (s.id * 31 + eaten) | 0, { x: m.x + 0.2, y: m.rim + 0.55, z: m.z + 0.25 });
    const chew = clock + g.rise + g.hold + 0.35 * g.back;
    chews.push(chew);
    const crouch = get('factory.crouchTime');
    let at = Math.max(chew + get('factory.chewTime') + crouch, nextPop);
    for (let i = 0; i < s.cans; i++) {
      pops.push({ at, done: false });
      at += Math.max(get('factory.popGap'), crouch * 0.5);
    }
    nextPop = at;
  };

  const chuteOut = new Vector3();
  const popOne = (): void => {
    const c = shape.chute();
    const at = root.rotation.y === 0 ? { x: root.position.x + c.x, z: root.position.z + c.z } : toMap(c.x, c.z);
    chuteOut.set(at.x, c.y, at.z);
    // the way out on the map, and across it
    const turn = root.rotation.y;
    const outX = turn === 0 ? c.dx : c.dx * Math.cos(turn) + c.dz * Math.sin(turn);
    const outZ = turn === 0 ? c.dz : -c.dx * Math.sin(turn) + c.dz * Math.cos(turn);
    const spread = get('factory.canSpread');
    // One can after another fans out to the sides and a little further on (an even spread, never on top of the last one).
    popped++;
    const side = ((popped * 0.618034) % 1) * 2 - 1;
    const on = 1 + 0.25 * (((popped * 0.381966) % 1) - 0.5);
    const spin = get('factory.canSpin') * 2 * Math.PI * (side >= 0 ? 1 : -1);
    const across = spread * side;
    const along = get('factory.canOut') * on;
    deps.popCan(chuteOut.x, chuteOut.y, chuteOut.z, outX === 0 ? across : across * outZ + along * outX, get('factory.canUp'), outX === 0 ? along * outZ : -across * outX + along * outZ, spin);
  };

  return {
    mouth: mouthAt,
    over(x, z, seeX, seeZ) {
      const m = mouthAt();
      const d = Math.min(Math.hypot(x - m.x, z - m.z), Math.hypot(seeX - m.x, seeZ - m.z));
      return d <= (shape.reach?.() ?? get('factory.takeReach')) ? d : null;
    },
    hover(id) {
      hoverId = id;
    },
    swallow(id, x, z, lift, cans) {
      const a = sheep.animOf(id);
      swallows.push({ id, t: 0, fromX: x, fromZ: z, fromLift: lift, fromScale: a ? a.grow.x : 1, cans });
      // Pulled in: a sudden stretch.
      if (a) a.squash.v += kickFor(get('factory.suckStretch'), sheep.look.landSpring, sheep.look.landDamping);
    },
    has(id) {
      return swallows.some((s) => s.id === id);
    },
    beforeStep(dt) {
      const T = get('factory.suckTime');
      const m = mouthAt();
      for (const s of [...swallows]) {
        s.t += dt;
        const u = Math.min(1, s.t / Math.max(T, 1e-3));
        const e = easeIn(u, get('factory.suckEase'));
        const a = sheep.animOf(s.id);
        const top = sheep.topOf(s.id);
        // Over the funnel, then down through it: its top goes below the rim at the end.
        const x = s.fromX + (m.x - s.fromX) * smooth(Math.min(1, u * 1.6));
        const z = s.fromZ + (m.z - s.fromZ) * smooth(Math.min(1, u * 1.6));
        const end = m.rim - top * get('factory.suckShrink') - 0.15;
        const lift = s.fromLift + (end - s.fromLift) * e;
        sheep.sim.carry(s.id, x, z);
        if (a) {
          a.lift = lift;
          a.holdFade = Math.max(a.holdFade, e);
          // Shrinks as it goes through the rim (written each frame; the anim's spring moves it only a little).
          const k = 1 - (1 - get('factory.suckShrink')) * smooth((u - 0.35) / 0.65);
          a.grow.x = s.fromScale * k;
          a.grow.v = 0;
        }
        if (u >= 1) {
          swallows.splice(swallows.indexOf(s), 1);
          sheep.sim.remove(s.id);
          swallowed(s);
        }
      }
    },
    step(dt, now) {
      clock = now;
      // Hover: the lid opens with an overshoot, the ring lights; it shuts fast once a sheep is in.
      const wantOpen = hoverId !== null || swallows.some((s) => s.t < get('factory.suckTime') * 0.8);
      if (wantOpen) {
        if (!lidOpening) {
          lidOpening = true;
          lidU = 0;
        }
        lidU = Math.min(1, lidU + dt / Math.max(get('factory.lidOpenTime'), 1e-3));
      } else {
        if (lidOpening) {
          lidOpening = false;
          lidU = Math.min(1, lidU);
        }
        lidU = Math.max(0, lidU - dt / Math.max(get('factory.lidShut'), 1e-3));
      }
      const lidAngle = get('factory.lidOpen') * (lidOpening ? backOut(lidU, 2.2) : lidU);
      shape.lid(lidAngle);
      hover += ((hoverId !== null ? 1 : 0) - hover) * (1 - Math.exp(-dt * 18));

      // The body: gulps, chews and pops add up.
      const g = gulpTiming();
      let up = 0;
      for (let i = gulps.length - 1; i >= 0; i--) {
        const t = now - gulps[i];
        if (t > gulpLength(g)) gulps.splice(i, 1);
        else up += gulpAt(t, g);
      }
      let turn = 0;
      let hop = 0;
      const chewTime = get('factory.chewTime');
      for (let i = chews.length - 1; i >= 0; i--) {
        const t = now - chews[i];
        if (t > chewTime) {
          chews.splice(i, 1);
          continue;
        }
        if (t >= 0) {
          const c = chewAt(t, Math.round(get('factory.chews')), chewTime, get('factory.chewTurn'), get('factory.chewHop'));
          turn += c.turn;
          hop += c.hop;
          // The red in the window is thrown about by the rocking.
          sloshV += c.turn * 40 * dt * 60;
        }
        // A puff from the chimney as it starts.
        if (t >= 0 && t - dt < 0) {
          const ch = shape.chimney();
          const at = root.rotation.y === 0 ? { x: root.position.x + ch.x, z: root.position.z + ch.z } : toMap(ch.x, ch.z);
          moments.cloud(at.x, ch.y, at.z, 0.5, (now * 1000) | 0);
        }
      }
      const crouch = get('factory.crouchTime');
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        const t = now - (p.at - crouch);
        if (t < 0) continue;
        up += popBodyAt(t, get('factory.crouchDown'), crouch, get('factory.popUp'), get('factory.popBack'));
        if (!p.done && now >= p.at) {
          p.done = true;
          popOne();
        }
        if (p.done && t > crouch + get('factory.popBack')) pops.splice(i, 1);
      }
      if (pops.length === 0) nextPop = -Infinity;
      // Keeping its volume: taller is thinner.
      const sy = Math.max(0.3, 1 + up);
      const sxz = 1 / Math.sqrt(sy);
      body.scale.set(sxz, sy, sxz);
      body.position.y = hop;
      body.rotation.z = turn;
      // Leaning towards a sheep over it: a little forward (towards the camera) and up.
      body.rotation.x = get('factory.lean') * hover;
      // The red sloshes on a spring and settles.
      sloshV += -slosh * 160 * dt - sloshV * 6 * dt;
      slosh += sloshV * dt;
      shape.slosh(Math.max(-0.9, Math.min(0.9, slosh)));
      // The ring: on while a sheep is over it, breathing a little.
      ringMat.opacity = 0.9 * hover;
      ring.visible = hover > 0.01;
      const mouth = shape.mouth();
      ring.scale.setScalar((mouth.r + get('factory.ringPad')) * (1 + 0.05 * Math.sin(now * 9)) * sxz);
      ring.position.set(mouth.x, mouth.y * sy + 0.06 + hop, mouth.z);
    },
    get state() {
      return { swallowing: swallows.length, pending: pops.filter((p) => !p.done).length, busy: swallows.length + pops.length + gulps.length + chews.length > 0, eaten };
    },
  };
}

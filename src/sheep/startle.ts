// Sheep notice what the hand does to the grass round them, once each time:
// - the grass cut from under a sheep's feet (it stood on grass, now on soil): it hops out of the
//   hole, to land a little way onto the nearest grass (sim.startle with a distance); grass further
//   than sheep.startleFar, or no clear way there: half a step aside, to the side that still has
//   grass, and it walks out by itself;
// - a piece of grass carried over it: it looks up at it (anim glance), at most every
//   sheep.startleRest seconds.
// The piece in hand is taken as a disc of the cut's area round the ground point under the
// pointer, from the grass:cut event until grass:paste / grass:cancel.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Ctx } from '../main';
import { glance } from './anim';
import { bodyRadius } from './sim';
import type { SheepHandle } from './index';

/** Directions looked along for a way out of a hole, and the step (metres) the look takes. */
const WAYS = 24;
const MARCH = 0.05;

export function installStartle(ctx: Ctx, sheep: SheepHandle, busy: (id: number) => boolean): void {
  const { bus, tune, camera, renderer, time } = ctx;
  const canvas = renderer.domElement;
  /** Grass grade under each sheep at the last tick (0 = soil). */
  const under = new Map<number, number>();
  /** When each sheep last reacted (time.now seconds), and whether the piece was over it last tick. */
  const last = new Map<number, number>();
  const over = new Set<number>();
  let piece: { radius: number } | null = null;
  let now = 0;

  const on = (): boolean => tune.get('sheep.startleHeight') > 0 || tune.get('sheepLook.glanceTime') > 0;

  sheep.beforeStep(() => {
    if (!on()) return;
    for (const s of sheep.sim.sheep) if (!s.held) under.set(s.id, ctx.grass.gradeAt(s.x, s.z));
  });

  bus.on('grass:cut', (e) => {
    piece = { radius: Math.sqrt(Math.max(e.area, 0) / Math.PI) };
    if (!(tune.get('sheep.startleHeight') > 0)) return;
    const sim = sheep.sim;
    for (const s of sim.sheep) {
      if (s.held || busy(s.id) || !((under.get(s.id) ?? 0) > 0) || ctx.grass.gradeAt(s.x, s.z) > 0) continue;
      // Out of the hole onto the nearest grass, the first of those it has a clear way to.
      let out = false;
      for (const [dx, dz, far] of waysOut(s.x, s.z, s.scale, s.heading)) {
        if (sim.startle(s.id, dx, dz, far)) {
          out = true;
          break;
        }
      }
      if (out) {
        last.set(s.id, now);
        continue;
      }
      // Too far, or no clear way: a small hop to a side that still has grass, away from the middle of the cut first.
      let ax = s.x - e.x;
      let az = s.z - e.z;
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      const rx = Math.cos(s.heading);
      const rz = -Math.sin(s.heading);
      const sides: [number, number][] = rx * ax + rz * az >= 0 ? [[rx, rz], [-rx, -rz]] : [[-rx, -rz], [rx, rz]];
      const reach = tune.get('sheep.startleStep') * s.scale + 0.3;
      const pick = sides.find(([dx, dz]) => ctx.grass.gradeAt(s.x + dx * reach, s.z + dz * reach) > 0) ?? [ax, az];
      if (sim.startle(s.id, pick[0], pick[1])) last.set(s.id, now);
    }
  });
  /**
   * Ways out of a hole from (x, z): in each of WAYS directions, where the grass begins (no further
   * than sheep.startleFar) and a landing startleInto (times the size) past that, on grass.
   * Nearest landing first: [dx, dz, metres].
   */
  const waysOut = (x: number, z: number, scale: number, heading: number): [number, number, number][] => {
    const far = tune.get('sheep.startleFar');
    const into = tune.get('sheep.startleInto') * scale;
    const found: [number, number, number][] = [];
    for (let k = 0; k < WAYS; k++) {
      const a = (k / WAYS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      for (let r = MARCH; r <= far + 1e-9; r += MARCH) {
        if (!(ctx.grass.gradeAt(x + dx * r, z + dz * r) > 0)) continue;
        // The whole body past the edge (its radius that way), and startleInto more.
        const body = bodyRadius(sheep.params, scale, heading, dx, dz);
        const land = r + body + into;
        // the landing and the body's reach either side of it along the way are grass
        const onGrass = [-1, 0, 1].every((f) => ctx.grass.gradeAt(x + dx * (land + f * body), z + dz * (land + f * body)) > 0);
        if (onGrass) found.push([dx, dz, land]);
        break;
      }
    }
    return found.sort((p, q) => p[2] - q[2]);
  };

  const putDown = (): void => {
    piece = null;
    over.clear();
  };
  bus.on('grass:paste', putDown);
  bus.on('grass:cancel', putDown);

  // The ground point under the pointer.
  const ray = new Raycaster();
  const ndc = new Vector2();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  let pointer: { x: number; y: number } | null = null;
  window.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY };
  });
  const pointerOnGround = (): [number, number] | null => {
    if (!pointer) return null;
    const view = canvas.getBoundingClientRect();
    if (view.width <= 0 || view.height <= 0) return null;
    ndc.set(((pointer.x - view.left) / view.width) * 2 - 1, -((pointer.y - view.top) / view.height) * 2 + 1);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(ground, hit) ? [hit.x, hit.z] : null;
  };

  time.onTick((_dt, t) => {
    now = t;
    if (!piece || !(tune.get('sheepLook.glanceTime') > 0)) return;
    const q = pointerOnGround();
    if (!q) return;
    const rest = tune.get('sheep.startleRest');
    const p = sheep.params;
    for (const s of sheep.sim.sheep) {
      if (s.held || busy(s.id)) continue;
      const dx = q[0] - s.x;
      const dz = q[1] - s.z;
      const isOver = Math.hypot(dx, dz) < piece.radius + 0.25 * p.bodyLength * s.scale;
      const was = over.has(s.id);
      if (isOver) over.add(s.id);
      else over.delete(s.id);
      if (!isOver || was || now - (last.get(s.id) ?? -Infinity) < rest) continue;
      const a = sheep.animOf(s.id);
      if (!a) continue;
      // Towards the piece, relative to where its body faces.
      let yaw = Math.atan2(dx, dz) - s.heading;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      glance(a, sheep.look, yaw);
      last.set(s.id, now);
    }
  });
}

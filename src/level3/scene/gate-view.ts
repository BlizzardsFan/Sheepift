// The gate where the wool and the cans part, on the page: the plate, the hinge's knob, the lips
// in the two stores' colours at the two ways off, and the arm, which swings to shut the way the
// next thing must not take just before that thing meets it, shakes a little as it gets there and
// gives as the thing pushes past (./sorter-gate.ts has the shapes and the arm's beat; the rules
// say what comes next: ../sort-look.ts).
import { Group, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import type { SortLook } from '../sort-look';
import { kerb } from './belt-trim';
import type { Paints } from './paint';
import { alongWay, armShape, flipTime, GATE_BEAT, gateLips, gatePlanOf, gateSide, gateTurn, knobShape, plateShape, plateWay, wayLength } from './sorter-gate';
import type { GateKind, GatePlan } from './sorter-gate';
import { placed } from './shapes';

/**
 * Where on the rules' way (metres from the parting point, less than 0 before it) a thing meets
 * the arm and where it has slid off it: the rules take a thing straight to the parting point and
 * square off it, `plate` metres of way over the plate; the picture's way over the plate
 * (plateWay) is that stretch drawn as on, along the arm, and off.
 */
export function armMarks(g: GatePlan, half = 0.6): { meet: number; off: number } {
  const way = plateWay(g, 'wool', half);
  const total = wayLength(way);
  const on = Math.hypot(way[1].x - way[0].x, way[1].z - way[0].z);
  const slide = Math.hypot(way[2].x - way[1].x, way[2].z - way[1].z);
  return { meet: -g.plate / 2 + (on / total) * g.plate, off: -g.plate / 2 + ((on + slide) / total) * g.plate };
}

/**
 * Where a thing of `kind` is drawn, `at` metres along the rules' way from the parting point, and
 * which way it faces (as three.js rotation.y); null when it is not over the plate.
 */
export function onPlate(g: GatePlan, kind: GateKind, at: number, half = 0.6): { x: number; z: number; turn: number } | null {
  if (at < -g.plate / 2 || at > g.plate / 2) return null;
  const way = plateWay(g, kind, half);
  const u = (at + g.plate / 2) / g.plate;
  const here = alongWay(way, u);
  const on = alongWay(way, Math.min(1, u + 0.02));
  const back = alongWay(way, Math.max(0, u - 0.02));
  return { ...here, turn: Math.atan2(on.x - back.x, on.z - back.z) };
}

export interface GateView {
  readonly plan: GatePlan;
  /** How far past the parting point a thing has slid off the arm (the mark ../sort-look.ts sortLook wants). */
  readonly mark: number;
  /** `now`: the line's own clock, seconds; `look`: what comes to the arm next; the belts to the stores run at `speed` m/s. */
  step(now: number, look: SortLook | null, speed: number): void;
}

export function buildGateView(scene: Object3D, tune: Tune, paints: Paints, part: { x: number; z: number }, plate: number): GateView {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.goodsTop');
  const plan = gatePlanOf(part.x, part.z, plate, num('goodsTop'));
  const marks = armMarks(plan);
  const root = new Group();
  // (named as the turntable was: it stands in its place, and the page's checks look for it by that name)
  root.name = 'level3-sorter';
  scene.add(root);
  const add = (shape: ReturnType<typeof plateShape>, paint: Parameters<Paints['of']>[0], name: string, x: number, y: number, z: number): Mesh => {
    const mesh = new Mesh(shape.applyMatrix4(placed(x, y, z)), paints.of(paint));
    mesh.name = `level3-sorter-${name}`;
    addToScene(root, mesh, { cast: true, receive: true });
    return mesh;
  };
  add(plateShape(plan), 'cream', 'plate', plan.x, 0, plan.z);
  add(knobShape(), 'cream', 'knob', plan.hinge.x, plan.top, plan.hinge.z);
  const edge = { wide: num('kerbWide'), high: num('kerbHigh'), drop: 0.05 };
  gateLips(plan, num('goodsWide') + num('kerbWide')).forEach((lip, i) => add(kerb(lip.from[0], lip.from[1], lip.to[0], lip.to[1], plan.top, edge), lip.kind === 'wool' ? 'blue' : 'red', `lip-${i}`, 0, 0, 0));
  const arm = new Mesh(armShape(plan), paints.of('red'));
  arm.name = 'level3-sorter-arm';
  arm.position.set(plan.hinge.x, plan.top, plan.hinge.z);
  addToScene(root, arm, { cast: true, receive: true });

  // the arm's swing: from where it was to the side it shuts, begun `since`, taking `flip`; the last thing met it at `met`
  let from = gateSide(plan, 'wool');
  let to = from;
  let since = -Infinity;
  let flip = GATE_BEAT.flip;
  let met = -Infinity;
  let lastId = -1;
  let lastAt = -Infinity;
  let lastNow = -Infinity;

  return {
    plan,
    mark: marks.off,
    step(now, look, speed) {
      // (the line begun again, or moved on a long way at once: as it is now)
      if (now < lastNow || now - lastNow > 1) {
        since = -Infinity;
        met = -Infinity;
        lastId = -1;
        if (look?.next) from = to = look.next.side * plan.swing;
      }
      lastNow = now;
      const next = look?.next ?? null;
      if (next) {
        const want = next.side * plan.swing;
        if (want !== to) {
          // as late as it can: when the thing is a swing's time from meeting the arm (or is there already)
          const room = (marks.meet - next.at) / Math.max(0.1, speed);
          if (room <= GATE_BEAT.flip) {
            from = gateTurn(from, to, now - since, Infinity, flip).turn;
            to = want;
            since = now;
            flip = flipTime(room);
          }
        }
        if (next.id === lastId && lastAt < marks.meet && next.at >= marks.meet) met = now;
        lastId = next.id;
        lastAt = next.at;
      } else lastId = -1;
      const t = gateTurn(from, to, now - since, now - met, flip);
      arm.rotation.y = t.turn;
      arm.scale.set(1, t.fat, t.fat);
    },
  };
}

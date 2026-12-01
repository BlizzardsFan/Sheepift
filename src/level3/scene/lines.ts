// The lines themselves, as far as they are the floor's (./floor.ts says where): for each line its
// belt (one thick band on a few fat feet) with its trays going round (a shallow dish a sheep sits
// on, seen coming up over the last of the drum at the start, small, and growing to its size as it
// goes on; it is not drawn past the middle of the canning
// machine, so none is seen coming out of it, going over the end or back underneath), the goods belt
// before it, and a slab under each of its machines (the machines themselves, the claw at a line's
// head and the turntable where the goods part are drawn with the machines; the room kept for each
// machine can be shown as see-through boxes). A line not
// bought yet is a frame of yellow dashes on the floor. Down the left wall the lambs' trough, the cloning machine's pipe over its far end;
// across the lines' ends the belt that takes the goods to where
// the wool and the cans part.
//
// A line just bought grows out of its frame (../appear.ts): its belt rolls out from the start, the
// trays springing up as it passes, then its machines' slabs drop in one by one.
//
// Every belt has a low cream kerb along its edges and short fat feet under them, and the goods
// belts' slats are chevrons pointing the way they run (./belt-trim.ts), going as fast as the goods
// on them; their colour shows how fast the whole line goes (sand, yellow, red: tune level3scene
// chevron, chevron2, chevron3), and they swell as it is bought faster.
import { shownBankNow } from '../shown-bank';
import { BoxGeometry, BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MultiplyBlending, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import type { BufferGeometry, Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../../config/tune';
import { backOut } from '../../hud/juice';
import { addToScene } from '../../props/add';
import { popAt } from '../../factory/stage';
import { readPop } from '../../factory/staged';
import { bounce } from '../../stations/curves';
import { TRAY_HIT, TRAY_LANDED, trayKey, trayPress } from '../acts/land';
import { beltWatch, drawnShift, trayTip } from '../acts/shift';
import { level3State } from '../api';
import { appearTimes, beltOut, createAppearClock, partDrop } from '../appear';
import { acrossTrim, beltMarks, chevron, kerb, lineTrim, markMatrix, stubFoot } from './belt-trim';
import type { MarkEnd } from './belt-trim';
import { boxLoop } from './depot';
import { buildPlotTag } from './plot-tag';
import { acrossSpan, linesBought, MACHINES, trayX, troughSpan } from './floor';
import type { FloorPlan } from './floor';
import type { FloorPaints } from './paint';
import { band, block, createKit, dish, placed } from './shapes';

/** Where the trays on top of a belt `length` long are, one every `every` metres, the belt having gone `shift` metres: metres along it, from just under its start (`over`: how far a tray is seen round the drum as it comes up) to `last` (by itself: as far past the end as at the start). */
export function traySpots(length: number, every: number, shift: number, over: number, last = length + over): number[] {
  const step = Math.max(0.5, every);
  const first = ((shift % step) + step) % step;
  const out: number[] = [];
  for (let s = first - step; s <= last; s += step) if (s >= -over) out.push(s);
  return out;
}

/** How a tray comes up at the head of a belt: seen over the last `turn` rad round the drum (radius `drum`), `from` of its size till its middle is past the drum's axle, grown to its size `grow` m on from there (a little past it and back: backOut `pop`). */
export interface TrayHead {
  from: number;
  grow: number;
  pop: number;
  turn: number;
  drum: number;
}

/** How far round the drum at the head (metres, along the belt) a tray is first seen. */
export function trayHeadOver(h: TrayHead): number {
  return h.turn * h.drum;
}

/** How big a tray `s` metres along the belt is (1: its size): small as it comes up, growing once its middle is past the drum's axle (so it is not wide while still low by the claw's post), whole `grow` m on. */
export function trayHeadSize(s: number, h: TrayHead): number {
  const k = s / Math.max(1e-6, h.grow);
  if (k >= 1) return 1;
  return h.from + (1 - h.from) * backOut(Math.max(0, k), h.pop);
}

/** Where a tray `s` metres along a belt `length` long is, from the top of the belt's start (x along it, y up), and how far it is turned round the drum (radius `drum`; + forwards over the end, - backwards under the start). */
export function trayRound(s: number, length: number, drum: number): { x: number; y: number; turn: number } {
  const pastEnd = s > length ? s - length : s < 0 ? s : 0;
  if (pastEnd === 0) return { x: s, y: 0, turn: 0 };
  const a = pastEnd / drum;
  return { x: Math.max(0, Math.min(length, s)) + Math.sin(a) * drum, y: -drum + Math.cos(a) * drum, turn: a };
}

/** How far along a line's belt (starting at x `beltFrom`) a tray is last drawn: the middle of the canning machine, inside it. Its sheep gone into the machine, the tray is not seen coming out of it, over the end or back underneath: the next one is seen coming up at the start. */
export function trayLast(plan: FloorPlan, beltFrom: number): number {
  return trayX(plan, plan.machines.canner) + plan.outlets.canner - beltFrom;
}

/** Where along the trough the cloning machine's pipe turns down into it (z): just past the trough's far end, and never inside the machine (its pipe out of it at `pipeFrom`). */
export function pipeMouth(t: { from: number }, pipeFrom: number): number {
  return Math.max(t.from + 1.2, pipeFrom + 1.2);
}

/** What the floor shows now: how many lines are bought, how far each line's belt has gone (metres, by the line's place in the plan), how long (seconds) the goods belts have run (each at the speed the rules move the goods on it), how far the trough's floor has run (metres). */
export interface FloorNow {
  lines: number;
  shift: readonly number[];
  goods: number;
  trough: number;
}

export interface Lines {
  step(now: number, view: FloorNow): void;
  /** Trays drawn in the last step. */
  readonly trays: number;
}

/** Short fat dashes `wide` m wide round a rectangle on the floor (its middle at the origin, half `hw` by `hd`), as one shape. */
function dashes(hw: number, hd: number, every: number, wide: number): BufferGeometry {
  const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const parts: BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k];
    const [bx, bz] = corners[(k + 1) % 4];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / every));
    for (let i = 0; i < n; i++) {
      const from = (i + 0.2) / n;
      const to = (i + 0.72) / n;
      parts.push(band({ points: [[ax + (bx - ax) * from, az + (bz - az) * from], [ax + (bx - ax) * to, az + (bz - az) * to]], half: wide / 2, y0: 0, y1: 0.2, round: Math.min(0.08, wide / 3), ends: 'round' }));
    }
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/** Only the four corners of such a frame: a bent dash `arm` m along each side at every corner. */
function frameCorners(hw: number, hd: number, arm: number, wide: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.push(
        band({
          points: [
            [sx * hw, sz * (hd - arm)],
            [sx * hw, sz * hd],
            [sx * (hw - arm), sz * hd],
          ],
          half: wide / 2,
          y0: 0,
          y1: 0.2,
          round: Math.min(0.08, wide / 3),
          ends: 'round',
        }),
      );
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * How each line's place is marked (by the floor's lines, back to front): 'none' once it is bought,
 * 'full' for the next to buy (`bought` lines now, `next` once the next level is paid for: both, when
 * it brings two), 'corners' for the ones after that.
 */
export function frameKinds(order: readonly number[], bought: number, next: number): ('none' | 'full' | 'corners')[] {
  const out: ('none' | 'full' | 'corners')[] = order.map(() => 'corners');
  order.forEach((line, k) => {
    out[line] = k < bought ? 'none' : k < Math.max(bought, next) ? 'full' : 'corners';
  });
  return out;
}

/** The tune colour the chevrons take at a level of the line's speed (null: their own, the first level's). */
export function speedColour(level: number): string | null {
  return level >= 3 ? 'chevron3' : level === 2 ? 'chevron2' : null;
}

export function buildLines(scene: Scene, tune: Tune, plan: FloorPlan, paints: FloorPaints): Lines {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.beltWide');
  const top = num('beltTop');
  const thick = num('beltThick');
  const wide = num('beltWide');
  const past = num('beltPast');
  const deep = num('headDeep');
  const from = plan.first - past;
  const to = trayX(plan, plan.trays - 1) + past;
  const length = to - from;
  // where the belt is drawn to: its head (rounded over its drum, thick / 2 on) inside the canning
  // machine, short of its shut end; the trays are last drawn before that, in its middle
  const drawnTo = Math.min(to, trayX(plan, plan.machines.canner) + plan.outlets.canner + num('beltCannerEnd') - thick / 2);
  const goodsTop = num('goodsTop');
  const goodsWide = num('goodsWide');
  const goodsFrom = plan.goodsFrom;
  const goodsTo = plan.across.x - num('acrossWide') / 2 - 0.15;
  const root = new Group();
  root.name = 'level3-lines';
  scene.add(root);

  // ----- each line: what stands there once it is bought, and the frame that marks its place before
  const frameW = (to - from) / 2 + 0.4;
  const frameD = (deep + wide + plan.goodsAhead + goodsWide / 2 - wide / 2 + 0.6) / 2;
  const reserveShape = dashes(frameW, frameD, 1.9, num('frameDash'));
  const cornerShape = frameCorners(frameW, frameD, num('cornerArm'), num('frameDash'));
  const lineGroups: Group[] = [];
  const reserves: Mesh[] = [];
  const corners: Mesh[] = [];
  /** The middle of each line's frame (map x, z). */
  const frameMid: { x: number; z: number }[] = [];
  // the belts' trim: where a line's kerbs run and its feet stand (the same on every line)
  const kerbOf = { wide: num('kerbWide'), high: num('kerbHigh'), drop: num('kerbDrop') };
  const footR = num('beltFoot');
  const footOut = num('beltFootOut');
  const goodsUnder = goodsTop - num('goodsThick');
  const trimOf = { short: num('kerbShort'), footEvery: num('beltFootEvery') };
  const trim = lineTrim({
    from,
    to,
    goodsFrom,
    goodsTo,
    machines: MACHINES.map((m) => ({ x: trayX(plan, plan.machines[m]), wide: num(`${m}Wide`) })),
    rollersOut: { at: trayX(plan, plan.machines.rollers) + plan.outlets.rollers, half: num('kerbRollerGap') / 2 },
    cannerOver: { at: trayX(plan, plan.machines.canner) + plan.outlets.canner, half: num('kerbCannerGap') / 2 },
    // (feet under the belt's front edge from its start on)
    feetFrom: from + num('beltPast'),
    ...trimOf,
  });
  plan.lines.forEach((z, i) => {
    const group = new Group();
    group.name = `level3-line-${i}`;
    root.add(group);
    lineGroups.push(group);
    const kit = createKit(paints);
    kit.add('grey', band({ points: [[from, z], [drawnTo, z]], half: wide / 2, y0: top - thick, y1: top, round: 0.32, ends: 'drum' }));
    // (a foot under every other tray; where a head's slab is, it stands on the slab)
    for (let k = 0; k < plan.trays; k += 2) kit.add('cream', block(num('footWide'), top - thick + 0.15, wide * 0.78, 0.35), placed(trayX(plan, k), 0, z));
    // its goods belt, before it
    const gz = z + plan.goodsAhead;
    kit.add('grey', band({ points: [[goodsFrom, gz], [goodsTo, gz]], half: goodsWide / 2, y0: goodsTop - num('goodsThick'), y1: goodsTop, round: 0.25, ends: 'drum' }));
    for (let x = goodsFrom + 1.5; x < goodsTo; x += 6.5) kit.add('cream', block(1.1, goodsTop - num('goodsThick') + 0.12, goodsWide * 0.76, 0.3), placed(x, 0, gz));
    // the trim: a kerb along the belt's front and back edges and along the goods belt's front
    // edge (the belt's own side is its back), short fat feet standing out under the front edges
    const front = z + wide / 2;
    const goodsFront = gz + goodsWide / 2;
    for (const [a, b] of trim.front) kit.add('cream', kerb(a, front, b, front, top, kerbOf));
    for (const [a, b] of trim.back) kit.add('cream', kerb(a, z - wide / 2, b, z - wide / 2, top, kerbOf));
    for (const [a, b] of trim.goods) kit.add('cream', kerb(a, goodsFront, b, goodsFront, goodsTop, kerbOf));
    for (const x of trim.frontFeet) kit.add('cream', stubFoot(footR, top - thick + 0.12), placed(x, 0, front + footOut));
    for (const x of trim.goodsFeet) kit.add('cream', stubFoot(footR, goodsUnder + 0.12), placed(x, 0, goodsFront + footOut));
    kit.build(group, `level3-line-${i}`);
    const reserve = new Mesh(reserveShape, paints.of('frame'));
    reserve.name = `level3-reserved-${i}`;
    reserve.position.set((from + to) / 2, 0, z + (plan.goodsAhead + goodsWide / 2 - deep - wide / 2) / 2);
    addToScene(root, reserve, { cast: false, receive: true });
    reserves.push(reserve);
    const corner = new Mesh(cornerShape, paints.faded('frame', num('frameFaint')));
    corner.name = `level3-reserved-corners-${i}`;
    corner.position.copy(reserve.position);
    addToScene(root, corner, { cast: false, receive: true });
    corners.push(corner);
    frameMid.push({ x: reserve.position.x, z: reserve.position.z });
  });

  // ----- the machines' places: a slab each, from behind the belt to its front edge, as wide as the machine's back part may be
  const rooms = new Group();
  rooms.name = 'level3-room';
  root.add(rooms);
  const glass = (colour: string): MeshBasicMaterial => new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.3, depthWrite: false });
  const backGlass = glass('#8fb7e8');
  const overGlass = glass('#bcd6f4');
  const overHigh = Math.max(0.2, num('overHigh') - num('headHigh') - 0.4);
  const overBox = new BoxGeometry(num('headLong') - 0.3, overHigh, wide * 0.75);
  const places: { line: number; machine: (typeof MACHINES)[number]; slab: Mesh; room: Group }[] = [];
  for (const machine of MACHINES) {
    const across = num(`${machine}Wide`);
    const slabShape = block(across, num('baseHigh'), deep + wide, 0.22);
    const backBox = new BoxGeometry(across - 0.3, num('headHigh'), deep);
    plan.lines.forEach((z, line) => {
      const x = trayX(plan, plan.machines[machine]);
      const slab = new Mesh(slabShape, paints.of('cream'));
      slab.position.set(x, 0, z - deep / 2);
      addToScene(root, slab, { cast: true, receive: true });
      const room = new Group();
      const back = new Mesh(backBox, backGlass);
      back.position.set(x, num('baseHigh') + num('headHigh') / 2, z - wide / 2 - deep / 2);
      const over = new Mesh(overBox, overGlass);
      over.position.set(x, num('headHigh') + 0.4 + overHigh / 2, z - wide / 2 + (wide * 0.75) / 2);
      for (const m of [back, over]) m.renderOrder = 5;
      room.add(back, over);
      rooms.add(room);
      places.push({ line, machine, slab, room });
    });
  }

  // ----- what grows with the number of lines: the lambs' trough and the belt across the ends, one of each for every number of lines
  const levels: Group[] = [];
  const across = plan.across;
  const acrossWide = num('acrossWide');
  for (let n = 1; n <= plan.lines.length; n++) {
    const group = new Group();
    group.name = `level3-with-${n}`;
    root.add(group);
    levels.push(group);
    const lines = linesBought(plan, n);
    const kit = createKit(paints);
    const t = troughSpan(plan, lines, num('troughPast'));
    const tw = num('troughWide');
    const loop = boxLoop(plan.trough, (t.from + t.to) / 2, tw / 2 - 0.25, (t.to - t.from) / 2 - 0.25, 0, 0.9);
    kit.add('grey', band({ points: loop, half: 0.25, y0: 0, y1: num('troughHigh'), round: 0.2, closed: true }));
    kit.add('cream', band({ points: loop, half: 0.34, y0: num('troughHigh') - 0.08, y1: num('troughHigh') + 0.24, round: 0.16, closed: true }));
    kit.add('grey', block(tw - 0.5, 0.3, t.to - t.from - 0.5, 0.12), placed(plan.trough, 0, (t.from + t.to) / 2));
    // (the cloning machine's pipe over its far end is drawn with the machine: ./clone-pipe.ts)
    const a = acrossSpan(plan, lines);
    kit.add('grey', band({ points: [[across.x, a.from - 0.7], [across.x, a.to + 0.7]], half: acrossWide / 2, y0: goodsTop - num('goodsThick'), y1: goodsTop, round: 0.25, ends: 'drum' }));
    // its trim: kerbs open where the goods belts come on and where the goods leave for the stores;
    // feet where nothing stands beside it (the lines' own belts' ends on one side, the stores on the other)
    const near = across.x - acrossWide / 2;
    const far = across.x + acrossWide / 2;
    const beside = (store: { z: number; d: number }) => ({ at: store.z, half: store.d / 2 + 0.6 });
    const at = acrossTrim(
      {
        from: a.from - 0.7,
        to: a.to + 0.7,
        mouths: lines.map((i) => plan.lines[i] + plan.goodsAhead),
        mouth: goodsWide + 2 * kerbOf.wide + 0.2,
        leaves: across.meet,
        leave: acrossWide + kerbOf.wide + 0.2,
        nearBlocked: lines.map((i) => ({ at: plan.lines[i], half: wide / 2 + 0.3 })),
        farBlocked: [beside(plan.woolStore), beside(plan.canStore)],
      },
      trimOf,
    );
    for (const [z0, z1] of at.near) kit.add('cream', kerb(near, z0, near, z1, goodsTop, kerbOf));
    for (const [z0, z1] of at.far) kit.add('cream', kerb(far, z0, far, z1, goodsTop, kerbOf));
    for (const z of at.nearFeet) kit.add('cream', stubFoot(footR, goodsUnder + 0.12), placed(near - footOut, 0, z));
    for (const z of at.farFeet) kit.add('cream', stubFoot(footR, goodsUnder + 0.12), placed(far + footOut, 0, z));
    kit.build(group, `level3-with-${n}`);
  }

  // ----- always there: the way from the belt across to where the goods part (the turntable there is the machines')
  const fixed = new Group();
  fixed.name = 'level3-lines-fixed';
  root.add(fixed);
  const kit = createKit(paints);
  kit.add('grey', band({ points: [[across.x, across.meet], [across.part - 0.6, across.meet]], half: acrossWide / 2, y0: goodsTop - num('goodsThick'), y1: goodsTop - 0.02, round: 0.25, ends: 'flat' }));
  // (its kerbs, from the belt across to the edge of the plate where the goods part: the plate is 4 sortScale across)
  const stubFrom = across.x + acrossWide / 2 + kerbOf.wide;
  const stubTo = across.part - 2 * tune.get('level3machines.sortScale') - 0.13;
  if (stubTo - stubFrom > 0.5) for (const side of [-1, 1]) kit.add('cream', kerb(stubFrom, across.meet + (side * acrossWide) / 2, stubTo, across.meet + (side * acrossWide) / 2, goodsTop, kerbOf));
  kit.build(fixed, 'level3-lines-fixed');

  // ----- with the soft floor (tune level3scene.groundSoft) the floor darker towards the back: a
  // sheet laid just over it inside the wall, multiplied onto what is under it, white at the front
  const hx = tune.get('world.width') / 2 - num('wallInset');
  const hz = tune.get('world.depth') / 2 - num('wallInset');
  const shadeSheet = new PlaneGeometry(hx * 2, hz * 2, 1, 1).rotateX(-Math.PI / 2);
  shadeSheet.setAttribute('color', new BufferAttribute(new Float32Array(shadeSheet.attributes.position.count * 3).fill(1), 3));
  const farShade = new Mesh(shadeSheet, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: MultiplyBlending, premultipliedAlpha: true, depthWrite: false }));
  farShade.name = 'level3-floor-far';
  farShade.position.y = 0.02;
  farShade.renderOrder = -1;
  root.add(farShade);
  let farWas = -1;
  const shadeFar = (): void => {
    const far = tune.get('level3scene.groundSoft') ? tune.get('level3scene.softFar') : 0;
    farShade.visible = far > 0;
    if (far === farWas) return;
    farWas = far;
    const pos = shadeSheet.attributes.position;
    const col = shadeSheet.attributes.color as BufferAttribute;
    // (the colours are multiplied in linear light: 1 - far of the picture's own brightness is less than that)
    const back = new Color().setRGB(1 - far, 1 - far, 1 - far, SRGBColorSpace);
    for (let v = 0; v < pos.count; v++) col.setXYZ(v, pos.getZ(v) < 0 ? back.r : 1, pos.getZ(v) < 0 ? back.g : 1, pos.getZ(v) < 0 ? back.b : 1);
    col.needsUpdate = true;
  };

  // ----- what moves: the trays, and the bars on the goods belts that show them running
  const trayThick = num('trayThick');
  const MAX_TRAYS = plan.lines.length * (plan.trays + 3);
  /** When the belts last set off and stopped (for the trays' tip). */
  const trayWatch = beltWatch();
  const trays = new InstancedMesh(dish(num('trayWide') / 2, trayThick, trayThick * 0.35), paints.of('cream'), MAX_TRAYS);
  trays.name = 'level3-trays';
  trays.count = 0;
  trays.frustumCulled = false;
  addToScene(root, trays, { cast: true, receive: true });
  const MAX_BARS = 160;
  // (chevrons, their points the way the belt runs: a bar is turned to face along its belt)
  const bars = new InstancedMesh(chevron(num('chevronAcross'), num('chevronLong'), num('chevronFat'), num('chevronHigh')), paints.of('chevron'), MAX_BARS);
  bars.name = 'level3-goods-bars';
  bars.count = 0;
  bars.frustumCulled = false;
  addToScene(root, bars, { cast: false, receive: true });

  const m4 = new Matrix4();
  const q = new Quaternion();
  const turnQ = new Quaternion();
  const zAxis = new Vector3(0, 0, -1);
  const yAxis = new Vector3(0, 1, 0);
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  const sc = new Vector3();
  const drum = thick / 2;
  const last = trayLast(plan, from);
  const BAR_EVERY = 1.9;
  /** A goods belt's drum (half its thickness: ./shapes.ts band 'drum'), less how far the chevrons sit sunk in its top; how far one shrinks away or grows in where a belt goes under something. */
  const markDrum = num('goodsThick') / 2 - 0.04;
  const MARK_FADE = 0.9;
  const from3 = new Vector3();
  const along3 = new Vector3();
  let shown = 0;
  // when each line was bought (by the line's own clock); the speed level last seen and when it went up
  const clock = createAppearClock();
  /** The rules' line (by buying order) at each of the floor's lines (by z). */
  const ruleLine = plan.lines.map((_, i) => plan.order.indexOf(i));
  const pop = { ...readPop(tune), over: tune.get('level3feel.popOver') };
  let speedWas = -1;
  let speedAt = -Infinity;
  const tag = buildPlotTag(root, tune);
  /** When each line's frame last changed what it shows (a frame filling in springs up). */
  const kindWas: string[] = plan.lines.map(() => '');
  const kindAt: number[] = plan.lines.map(() => -Infinity);

  return {
    get trays() {
      return shown;
    },
    step(now, shown0) {
      let view = shown0;
      const bought = linesBought(plan, view.lines);
      shadeFar();
      const state = level3State();
      const fake = tune.get('level3scene.fake') || state.lines.length === 0;
      clock.see(state);
      const times = appearTimes(tune);
      /** Seconds since floor line i was bought (Infinity: there all along). */
      const since = (i: number): number => (fake ? Infinity : clock.since(ruleLine[i]));
      const out: number[] = [];
      // the frames: the next line to buy drawn whole, the ones after it only at their corners, faint
      const up = state.upgrades.lines;
      const level = fake ? Math.max(1, Math.min(plan.levels.length, Math.round(tune.get('level3scene.fakeLineLevel')))) : Math.max(1, up.level);
      const nextCount = level < plan.levels.length ? plan.levels[level] : view.lines;
      const kinds = frameKinds(plan.order, view.lines, nextCount);
      plan.lines.forEach((_, i) => {
        const here = bought.includes(i);
        const u = here ? beltOut(since(i), times) : 0;
        out[i] = u;
        lineGroups[i].visible = here && u > 0;
        // (the belt rolls out from its start: the line's things squeezed towards it)
        lineGroups[i].scale.set(Math.max(1e-3, u), 1, 1);
        lineGroups[i].position.x = from * (1 - u);
        // (a bought line's frame stays, whole, till the belt is out, then goes)
        const kind = here ? (u < 1 ? 'full' : 'none') : kinds[i];
        if (kind !== kindWas[i]) {
          if (kindWas[i] !== '') kindAt[i] = now;
          kindWas[i] = kind;
        }
        reserves[i].visible = kind === 'full';
        corners[i].visible = kind === 'corners';
        // (a frame filling in from its corners springs up a little)
        const k = kind === 'full' && !here ? bounce(now - kindAt[i], 0.5, 0, 0.5).size : 1;
        reserves[i].scale.set(k, 1, k);
      });
      paints.faded('frame', tune.get('level3scene.frameFaint'));
      // the price of the next line, in the middle of its frame (when two come at once, of the one nearer the camera: the other may be behind a bought line)
      const nextLine = plan.order.slice(view.lines, nextCount).reduce<number | undefined>((best, i) => (best === undefined || plan.lines[i] > plan.lines[best] ? i : best), undefined);
      const price = up.price;
      // (what the tags show: a truck's load once it is seen to drive out, ../shown-bank.ts)
      const have = shownBankNow() ?? state.bank;
      tag.step(now, nextLine !== undefined && price !== null && nextCount > view.lines ? { ...frameMid[nextLine], price, have } : null);
      // how fast the line goes: the chevrons' colour (all the belts' chevrons share the paint);
      // bought faster, they take the new colour and swell
      const speed = fake ? Math.round(tune.get('level3scene.fakeSpeed')) : state.speed.level;
      if (speedWas >= 0 && speed > speedWas) speedAt = now;
      speedWas = speed;
      paints.colourOf('chevron', speedColour(speed));
      const swell = bounce(now - speedAt, tune.get('level3feel.speedSwellTime'), 0, tune.get('level3feel.speedSwell')).size;
      levels.forEach((g, n) => {
        g.visible = n + 1 === bought.length;
      });
      const showRoom = tune.get('level3scene.room');
      for (const place of places) {
        const there = bought.includes(place.line);
        // (a slab springs up out of the floor as its machine starts to drop, so the machine lands on it)
        const d = partDrop(since(place.line), place.machine, times);
        place.slab.visible = there && d.shown;
        place.room.visible = there && showRoom;
        const k = popAt(d.landed + times.fall + pop.swapOut, pop).next ?? { xz: 1, y: 1, turn: 0 };
        place.slab.scale.set(k.xz, k.y, k.xz);
      }
      // the trays: on top a tray apart, moved on with the belt (easing off and in between stops,
      // tipping back as they set off and nodding as they stop: ../acts/shift.ts); up over the drum at the start, growing as they come, none past the canning machine's middle
      let n = 0;
      const ease = tune.get('level3tray.ease');
      trayWatch.see(view.shift[bought[0] ?? 0] ?? 0, plan.pitch, now);
      const tip = trayTip(now, trayWatch.startAt, trayWatch.stopAt, {
        startTip: tune.get('level3tray.startTip'),
        startHz: tune.get('level3tray.startHz'),
        startDecay: tune.get('level3tray.startDecay'),
        stopTip: tune.get('level3tray.stopTip'),
        stopHz: tune.get('level3tray.stopHz'),
        stopDecay: tune.get('level3tray.stopDecay'),
      });
      const hitPress = tune.get('level3tray.hitPress');
      const head: TrayHead = { from: tune.get('level3tray.headFrom'), grow: tune.get('level3tray.headGrow'), pop: tune.get('level3tray.headPop'), turn: tune.get('level3tray.headTurn'), drum };
      for (const i of bought) {
        const z = plan.lines[i];
        // (while the belt rolls out, a tray springs up as its front passes)
        const front = out[i] >= 1 ? Infinity : out[i] * length;
        for (const s of traySpots(length, plan.pitch, drawnShift(view.shift[i] ?? 0, plan.pitch, ease) + past, trayHeadOver(head), last)) {
          if (n >= MAX_TRAYS) break;
          if (s > front) continue;
          const grow = (front === Infinity ? 1 : backOut(Math.min(1, (front - s) / tune.get('level3feel.trayGrow')), 2.4)) * trayHeadSize(s, head);
          const r = trayRound(s, length, drum);
          q.identity();
          p.set(from + r.x, top + r.y, z);
          if (r.turn === 0) {
            q.setFromAxisAngle(zAxis, tip);
            // (pressed the frame a machine hits the sheep on it: ../acts/land.ts)
            const slot = Math.round((from + s - plan.first) / plan.pitch);
            p.y += trayPress(now - (TRAY_HIT.get(trayKey(i, slot)) ?? -Infinity), hitPress);
            // (the first tray pressed by a lamb the claw let fall on it, swinging back: ../acts/land.ts)
            if (Math.abs(s) < plan.pitch / 2) p.y += trayPress(now - (TRAY_LANDED.get(i) ?? -Infinity), tune.get('level3actClaw.trayPress'));
          } else q.setFromAxisAngle(zAxis, r.turn);
          sc.set(grow, grow, grow);
          trays.setMatrixAt(n++, m4.compose(p, q, grow === 1 ? one : sc));
        }
      }
      trays.count = n;
      trays.instanceMatrix.needsUpdate = true;
      shown = n;
      // the bars: along each goods belt to the right, along the belt across towards where its halves
      // meet, and on to where the goods part; each belt's as fast as the rules move the goods on it
      // (tune level3), going round its drum at an end out of sight, or shrinking away where it goes
      // under another belt or the block where the goods part, and coming in again the same way
      let b = 0;
      const marks = (x0: number, z0: number, x1: number, z1: number, y: number, speed: number, start: MarkEnd, end: MarkEnd): void => {
        const long = Math.hypot(x1 - x0, z1 - z0);
        if (long < 0.3) return;
        from3.set(x0, y, z0);
        along3.set((x1 - x0) / long, 0, (z1 - z0) / long);
        for (const pose of beltMarks(long, BAR_EVERY, view.goods * speed, { start, end }, markDrum, MARK_FADE)) {
          if (b >= MAX_BARS) break;
          bars.setMatrixAt(b++, markMatrix(m4, from3, along3, yAxis, swell === 1 ? pose : { ...pose, size: pose.size * swell }));
        }
      };
      const run = (x0: number, z0: number, x1: number, z1: number, y: number): void => {
        const long = Math.hypot(x1 - x0, z1 - z0);
        const dx = (x1 - x0) / (long || 1);
        const dz = (z1 - z0) / (long || 1);
        turnQ.setFromAxisAngle(yAxis, Math.atan2(-dz, dx));
        for (let s = ((view.goods % BAR_EVERY) + BAR_EVERY) % BAR_EVERY; s < long && b < MAX_BARS; s += BAR_EVERY) {
          p.set(x0 + dx * s, y, z0 + dz * s);
          bars.setMatrixAt(b++, m4.compose(p, turnQ, one));
        }
      };
      const goodsV = tune.get('level3.goodsSpeed');
      const gatherV = tune.get('level3.gatherSpeed');
      const storeV = tune.get('level3.storeSpeed');
      for (const i of bought) if (out[i] >= 1) marks(goodsFrom, plan.lines[i] + plan.goodsAhead, goodsTo, plan.lines[i] + plan.goodsAhead, goodsTop - 0.04, goodsV, 'drum', 'drum');
      const a = acrossSpan(plan, bought);
      // (its two halves' chevrons shrink away as they come to where they meet, so no two lie across one another there)
      const shy = acrossWide / 2;
      if (across.meet - (a.from - 0.7) > 1 + shy) marks(across.x, a.from - 0.7, across.x, across.meet - shy * 0.3, goodsTop - 0.04, gatherV, 'drum', 'fade');
      if (a.to + 0.7 - across.meet > 1 + shy) marks(across.x, a.to + 0.7, across.x, across.meet + shy * 0.3, goodsTop - 0.04, gatherV, 'drum', 'fade');
      marks(across.x + shy * 0.3, across.meet, across.part - 0.9, across.meet, goodsTop - 0.06, storeV, 'fade', 'fade');
      // the trough's floor, carrying the lambs forward from the pipe's end
      const t = troughSpan(plan, bought, num('troughPast'));
      const goodsWas = view.goods;
      const slow = { ...view, goods: view.trough };
      view = slow;
      run(plan.trough, t.from + 0.9, plan.trough, t.to - 0.6, 0.3);
      view = { ...slow, goods: goodsWas };
      bars.count = b;
      bars.instanceMatrix.needsUpdate = true;
    },
  };
}

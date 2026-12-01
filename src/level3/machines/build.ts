// The needle, the spray and the rollers in fat clay shapes, until their models come: each made
// once as a pattern (./index.ts copies it onto every line). Every pattern stands with the middle of
// its tray at the origin, the belt running along +x, the camera's side +z; the belt is
// level3scene.beltWide wide (so its back edge is at z = -beltWide / 2), and everything behind it
// keeps within the room the floor leaves there (level3scene.headDeep deep, headHigh over the slab),
// everything over it under level3scene.overHigh, and nothing stands before the belt.
//
// The parts that move are named, to be found on each copy: the needle's `syringe` (moved along
// its own length; `dose` in it and `jar-liquid` in the jar go down and up), the spray's `pump` (a
// press) and `bottle-liquid`, the rollers' `roller` (turned about z) and `wool` (wound on it).
import { Group, Mesh, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Material } from 'three';
import type { Tune } from '../../config/tune';
import type { Paints } from '../scene/paint';
import { block, createKit, placed, plate, turned } from '../scene/shapes';
import { jar, pipe, spiral } from './forms';

/** The materials the patterns are made of: the floor's paints, the glass, the two liquids. */
export interface MachineLooks {
  paints: Paints;
  glass: Material;
  dose: Material;
  spray: Material;
}

/** The numbers a pattern is built from (tune level3scene.* for the room, level3machines.* for the rest). */
export interface MachineSizes {
  /** The belt: half its width; the slab's top (where the back part stands); the tray's top. */
  half: number;
  slab: number;
  trayTop: number;
  /** The room: how deep behind the belt, how high over the slab, how high over the belt. */
  deep: number;
  high: number;
  over: number;
  needleAim: number;
  needleStab: number;
  /** The clay spray's nozzle: its middle so high, over the belt's back edge. */
  sprayHigh: number;
  rollerHigh: number;
  rollerRound: number;
}

export function machineSizes(tune: Tune): MachineSizes {
  const s = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.beltWide');
  const m = (k: string): number => tune.get(`level3machines.${k}` as 'level3machines.needleStab');
  return {
    half: s('beltWide') / 2,
    slab: s('baseHigh'),
    trayTop: s('beltTop') + s('trayThick'),
    deep: s('headDeep'),
    high: s('headHigh'),
    over: s('overHigh'),
    needleAim: m('needleAim'),
    needleStab: m('needleStab'),
    sprayHigh: m('sprayHigh'),
    rollerHigh: m('rollerHigh'),
    rollerRound: m('rollerRound'),
  };
}

const mesh = (g: BufferGeometry, m: Material, name?: string): Mesh => {
  const out = new Mesh(g, m);
  if (name) out.name = name;
  return out;
};

/** A see-through jar with the liquid in it (the liquid named, its foot at the jar's floor, to be scaled up and down). */
function jarWith(looks: MachineLooks, liquid: Material, radius: number, high: number, name: string): Group {
  const g = new Group();
  const glass = mesh(jar(radius, high, 0.3), looks.glass);
  glass.renderOrder = 2;
  const wet = mesh(jar(radius - 0.14, high - 0.32, 0.22), liquid, name);
  wet.position.y = 0.1;
  g.add(wet, glass);
  return g;
}

/**
 * The needle: a jar of green dose on a low red block behind the belt, a cream pipe from its lid
 * forward over the belt to a collar, and through the collar a see-through syringe pointing down
 * at the back end of the lamb in the tray (it goes in along itself and comes out again).
 */
export function needlePattern(looks: MachineLooks, z: MachineSizes): Group {
  const root = new Group();
  root.name = 'level3-needle';
  const back = -z.half - z.deep / 2;
  const kit = createKit(looks.paints);
  kit.add('red', block(3.6, 1.0, z.deep - 0.25, 0.35), placed(0.6, z.slab, back));
  // (the jar beside the syringe, not behind it as the camera sees them)
  const jarX = 1.5;
  const jarY = z.slab + 1.0;
  const jarHigh = 1.55;
  root.add(Object.assign(jarWith(looks, looks.dose, 0.95, jarHigh, 'jar-liquid'), { name: 'jar' }));
  root.getObjectByName('jar')!.position.set(jarX, jarY, back);
  kit.add('cream', plate(1.08, 0.36), placed(jarX, jarY + jarHigh - 0.05, back));
  // the syringe's line: from its collar, steeply down to where it goes in (the lamb's back end; it faces +x)
  const aim = new Vector3(-0.75, z.needleAim, 0.25);
  const dir = new Vector3(-0.12, -0.9, 0.42).normalize();
  const length = 2.4;
  const rest = aim.clone().addScaledVector(dir, -z.needleStab);
  const collar = rest.clone().addScaledVector(dir, -length);
  const lid = new Vector3(jarX, jarY + jarHigh + 0.2, back);
  const top = collar.clone().addScaledVector(dir, -0.35);
  kit.add('cream', pipe([[lid.x, lid.y, lid.z], [lid.x - 0.1, lid.y + 0.1, -z.half + 0.45], [(lid.x + top.x) / 2 + 0.2, (lid.y + top.y) / 2 + 0.45, (top.z - z.half) / 2 - 0.1], [top.x, top.y, top.z]], 0.3));
  // the collar the syringe slides in, and the syringe (pointing down its local -y)
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir);
  const collarShape = turned([[0.7, -0.45], [0.76, -0.35], [0.76, 0.25], [0.7, 0.35], [0.5, 0.35], [0.5, -0.45]], 24);
  const ring = mesh(collarShape, looks.paints.of('cream'));
  ring.position.copy(collar);
  ring.quaternion.copy(turn);
  root.add(ring);
  const syringe = new Group();
  syringe.name = 'syringe';
  syringe.position.copy(collar);
  syringe.quaternion.copy(turn);
  syringe.userData.rest = collar.clone();
  syringe.userData.dir = dir.clone();
  // (its barrel from y = -0.2 down to -1.75, a cream thumb on top, a yellow cone of a needle below)
  const barrel = mesh(jar(0.55, 1.5, 0.18), looks.glass);
  barrel.position.y = -1.7;
  barrel.renderOrder = 2;
  const dose = mesh(jar(0.42, 1.25, 0.14), looks.dose, 'dose');
  dose.position.y = -1.6;
  const thumb = mesh(plate(0.6, 0.34), looks.paints.of('cream'));
  thumb.position.y = -0.2;
  const point = mesh(turned([[0, -length], [0.15, -length + 0.25], [0.26, -length + 0.6], [0.55, -1.7], [0, -1.7]], 18), looks.paints.of('yellow'));
  syringe.add(dose, barrel, thumb, point);
  root.add(syringe);
  kit.build(root, 'level3-needle');
  root.traverse((o) => {
    if ((o as Mesh).isMesh) (o as Mesh).castShadow = (o as Mesh).material !== looks.glass;
  });
  return root;
}

/**
 * The spray: a see-through bottle of blue on a low red block behind the belt, a pump on its top,
 * a cream pipe from the pump's spout forward and up over the belt's back edge to a small red
 * nozzle there, its mouth turned forwards and down at the sheep (the mist: ./index.ts).
 */
export function sprayPattern(looks: MachineLooks, z: MachineSizes): Group {
  const root = new Group();
  root.name = 'level3-spray';
  const back = -z.half - z.deep / 2;
  const kit = createKit(looks.paints);
  kit.add('red', block(3.4, 0.75, z.deep - 0.25, 0.3), placed(-1.2, z.slab, back));
  const bx = -2.0;
  const by = z.slab + 0.75;
  const bh = 1.6;
  const bottle = jarWith(looks, looks.spray, 0.78, bh, 'bottle-liquid');
  bottle.position.set(bx, by, back);
  root.add(bottle);
  kit.add('cream', plate(0.6, 0.3), placed(bx, by + bh - 0.05, back));
  // the pump: a neck and a head that is pressed down, its spout towards the belt
  const pump = new Group();
  pump.name = 'pump';
  pump.position.set(bx, by + bh + 0.2, back);
  const pumpKit = createKit(looks.paints);
  pumpKit.add('cream', block(0.34 * 2, 0.45, 0.34 * 2, 0.3), placed(0, 0, 0));
  pumpKit.add('cream', block(0.95, 0.32, 1.25, 0.16), placed(0, 0.42, 0.2));
  pumpKit.build(pump, 'level3-spray-pump');
  root.add(pump);
  // the nozzle: a small red head over the tray's back edge, its mouth turned forwards and down at the sheep
  const nozzle = new Vector3(0, z.sprayHigh, -z.half + 0.85);
  const aimAt = new Vector3(0, z.trayTop + 1, 0);
  const way = aimAt.clone().sub(nozzle).normalize();
  // the pipe: from the spout forward over the belt's back edge, up, and into the nozzle's back
  const spout: [number, number, number] = [bx, by + bh + 0.85, back + 0.85];
  const tail = nozzle.clone().addScaledVector(way, -0.6);
  kit.add('cream', pipe([spout, [bx + 0.15, spout[1] + 0.1, -z.half + 0.45], [bx * 0.5, tail.y + 0.5, Math.max(tail.z, -z.half + 0.45)], [tail.x, tail.y, tail.z]], 0.3));
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), way);
  // (a fat bell, its mouth down its local -y, and a cream ring round the mouth; outlines from the bottom up, so they face out)
  const bell = mesh(turned([[0, -0.4], [0.66, -0.4], [0.62, -0.25], [0.5, 0.2], [0.38, 0.5], [0, 0.55]], 24), looks.paints.of('red'), 'spray-head');
  const lip = mesh(turned([[0.5, -0.58], [0.72, -0.5], [0.74, -0.36], [0.5, -0.3]], 24), looks.paints.of('cream'));
  for (const m of [bell, lip]) {
    m.position.copy(nozzle);
    m.quaternion.copy(turn);
    root.add(m);
  }
  kit.build(root, 'level3-spray');
  root.traverse((o) => {
    if ((o as Mesh).isMesh) (o as Mesh).castShadow = (o as Mesh).material !== looks.glass;
  });
  return root;
}

/**
 * The rollers: one fat roller across the belt over the tray, cream with a grey and a red stripe
 * wound round it (as it turns the stripes seem to run towards the front), held by a tall red box
 * behind the belt and a red press over the belt's front edge, from which the blocks of wool drop
 * on the goods belt. While it works the wool winds onto it (`wool`).
 */
export function rollersPattern(looks: MachineLooks, z: MachineSizes): Group {
  const root = new Group();
  root.name = 'level3-rollers';
  const back = -z.half - z.deep / 2;
  const y = z.rollerHigh;
  const r = z.rollerRound;
  const kit = createKit(looks.paints);
  // the box behind (where the wool is pressed), to the room's top
  kit.add('red', block(2.6, z.high - 0.15, z.deep - 0.2, 0.5), placed(0, z.slab, back));
  kit.add('cream', block(2.85, 0.3, z.deep - 0.1, 0.14), placed(0, z.slab + z.high - 0.35, back));
  kit.add('grey', turned([[0, 0], [r + 0.15, 0], [r + 0.15, 0.2], [0, 0.2]], 24), placed(0, y, -z.half).multiply(rotX(Math.PI / 2)));
  // the press at the belt's front edge, the roller's front end in it
  kit.add('red', block(1.2, y + r + 0.2 - 2.0, 1.0, 0.4), placed(0, 2.0, z.half - 0.55));
  kit.add('cream', block(1.35, 0.28, 1.1, 0.12), placed(0, y + r + 0.05, z.half - 0.55));
  kit.add('grey', block(0.8, 0.3, 0.7, 0.12), placed(0, 1.85, z.half - 0.55));
  kit.build(root, 'level3-rollers');
  // the roller: along z, turned about it
  const roller = new Group();
  roller.name = 'roller';
  roller.position.set(0, y, 0);
  const rk = createKit(looks.paints);
  const from = -z.half;
  const to = z.half - 0.55;
  rk.add('cream', turned([[0, from], [r * 0.8, from], [r, from + 0.2], [r, to - 0.2], [r * 0.8, to], [0, to]], 28).applyMatrix4(rotX(Math.PI / 2)));
  rk.add('grey', spiral(r + 0.02, from + 0.25, to - 0.25, 2.2, 0, 0.32));
  rk.add('red', spiral(r + 0.02, from + 0.25, to - 0.25, 2.2, Math.PI, 0.32));
  rk.build(roller, 'level3-roller');
  root.add(roller);
  root.traverse((o) => {
    if ((o as Mesh).isMesh) (o as Mesh).castShadow = true;
  });
  return root;
}

function rotX(a: number) {
  return placed(0, 0, 0).makeRotationX(a);
}

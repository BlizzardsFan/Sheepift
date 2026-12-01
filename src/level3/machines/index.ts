// The third level's machines on the page (only with ?dev=level3; ../index.ts calls this): on every
// line the needle, the spray, the rollers and the canning machine (one of each, where the layout
// puts them), a claw at its head, and the turntable where the wool and the cans part. They only
// read the line's state (../api.ts) and move to it each frame: which machine is working on a sheep
// and how far it is with it, how fast the line goes, where each claw is in its round.
//
// Here they are built and called in turn each frame; how each one moves is in its own file
// (./needle.ts, ./spray.ts, ./roller.ts, ./canner.ts, ./claw.ts, ./sorter.ts).
//
// The needle, the spray and the rollers are clay shapes for now (./build.ts); the canning
// machine, the claws and the turntable are models (./models.ts). With tune level3scene.fake the
// floor makes up its own beat and number of lines; the machines follow that.
import { Color, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector2, Vector3 } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import type { Ctx } from '../../main';
import { addToScene } from '../../props/add';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { bounce } from '../../stations/curves';
import { level3State } from '../api';
import type { Level3State } from '../api';
import { BELT_MACHINES, LAYOUT, standAt } from '../layout';
import type { BeltMachine } from '../layout';
import { FLOOR, linesAtLevel } from '../scene/floor';
import { buildPaints } from '../scene/paint';
import { drum, hoop, post } from '../scene/shapes';
import { level3Fx } from '../acts/fx';
import { appearTimes, createAppearClock, partDrop } from '../appear';
import { actsOf } from '../acts/timeline';
import { woolLook } from '../../wool/look';
import { buildCargo, cameraSpot } from '../scene/cargo';
import { machineSizes, needlePattern, rollersPattern, sprayPattern } from './build';
import type { MachineLooks } from './build';
import { fakeWork, hitNow, paceOf, workOf } from './drive';
import type { Work } from './drive';
import { machineModels, takeNode } from './models';
import { EXTRA_KINDS, EXTRA_OF, extraPieces, MOST_EXTRAS, RING_RADIUS } from './extras';
import type { ExtraKind } from './extras';
import type { BodyPose, Counts, Frame, Machine, MachineKit, Roll, Turn, View } from './kit';
import { needleStep } from './needle';
import { sprayMoves, sprayNozzleOf } from './spray';
import { MOST_BANDS, rollerOf, rollerStep } from './roller';
import { CANNER_NODES, cannerMoves, CHIMNEYS, STEAM_BALLS } from './canner';
import { createClaws } from './claw';
import { createSorter } from './sorter';
import { tintsOn, upgradeTints } from '../tint';
import type { Shades } from '../tint';

export interface Level3Machines {
  /** Models that could not be loaded. */
  failed(): string[];
}

export function installLevel3Machines(ctx: Ctx): Level3Machines {
  const { tune, scene, time } = ctx;
  const num = (k: string): number => tune.get(`level3machines.${k}` as 'level3machines.popTime');
  const root = new Group();
  root.name = 'level3-machines';
  scene.add(root);

  // ----- the looks: the floor's paints, the glass and the two liquids
  const glass = new MeshLambertMaterial({ color: new Color(tune.get('level3machines.glass')), transparent: true, opacity: num('glassSeen'), depthWrite: false });
  const plainLiquid = (k: 'dose' | 'spray'): Shades => ({ light: tune.get(`level3machines.${k}Light`), mid: tune.get(`level3machines.${k}Mid`), dark: tune.get(`level3machines.${k}Dark`) });
  const liquids = { dose: createToon(tune, { ...PLAIN_LOOK, ...plainLiquid('dose') }), spray: createToon(tune, { ...PLAIN_LOOK, ...plainLiquid('spray') }) };
  const looks: MachineLooks = { paints: buildPaints(tune), glass, dose: liquids.dose.material, spray: liquids.spray.material };
  const sizes = machineSizes(tune);

  // ----- the machines on each line: their models, and the clay ones until a model is in (or with level3machines.models off)
  const patterns: Partial<Record<BeltMachine, Group>> = {
    needle: needlePattern(looks, sizes),
    spray: sprayPattern(looks, sizes),
    rollers: rollersPattern(looks, sizes),
  };
  const machines: Machine[] = [];
  LAYOUT.lines.forEach((line, li) => {
    for (const name of BELT_MACHINES) {
      // (where it stands: the canning machine's model over its own tray and the next, its spout between)
      const at = standAt(line, name);
      const g = new Group();
      g.name = `level3-${name}-${li}`;
      g.position.set(at.x, 0, at.z);
      addToScene(root, g, { cast: true });
      const body = new Group();
      g.add(body);
      const pattern = patterns[name];
      const clay = pattern ? pattern.clone(true) : null;
      if (clay) body.add(clay);
      if (clay) clay.updateMatrixWorld(true);
      const clayRoll = clay && name === 'rollers' ? rollerOf(clay, 'roller') : null;
      machines.push({ line: li, name, root: g, body, clay, model: null, rolls: { clay: clayRoll, model: null }, was: 0, popAt: -Infinity, yaw: 0, level: 0, spout: null, steamAt: -Infinity, cloudAt: -Infinity, inBitsAt: -Infinity, breathPhase: 0, shear: 0, clumps: [], rings: [], swellX: 0, swellV: 0 });
    }
  });
  /** In the scene with its shadows: the glass throws none. */
  const add = (parent: Object3D, o: Object3D): void => {
    addToScene(parent, o, { cast: true });
    o.traverse((m) => {
      if ((m as Mesh).isMesh && (m as Mesh).material === glass) m.castShadow = false;
    });
  };

  const models = machineModels(tune, looks);
  patterns.spray!.updateMatrixWorld(true);
  const measured: MachineKit['measured'] = {
    sprayNozzle: null,
    clayNozzle: sprayNozzleOf(patterns.spray!, sizes.trayTop + num('mistAim')) ?? { at: new Vector3(0, sizes.sprayHigh, -sizes.half), way: null },
    /** Half the canning machine's length along the belt (from its model, once it is in). */
    cannerHalf: CANNER_HALF,
  };
  for (const name of BELT_MACHINES) {
    void models.get(name).then((m) => {
      if (!m) return;
      // (measured where the file has it: its foot at the origin)
      m.updateMatrixWorld(true);
      if (name === 'spray') measured.sprayNozzle = sprayNozzleOf(m, sizes.trayTop + num('mistAim'));
      const roll = name === 'rollers' ? rollerOf(m) : null;
      // the canning machine's spout is a node of its own; taken out, it stays as it is while the
      // machine is pressed and stretched (else it went down through the goods belt)
      const split = name === 'canner' ? takeNode(m, CANNER_NODES.spout) : null;
      // (the canning machine tips about the ends of its can, 4.05 m each side of its middle: its open
      // end runs on past that on the far side, so it is not measured off the model)
      if (name === 'canner') measured.cannerHalf = CANNER_HALF;
      for (const mc of machines) {
        if (mc.name !== name) continue;
        const copy = (split ? split.rest : m).clone(true);
        add(mc.body, copy);
        mc.model = copy;
        if (split) {
          const spout = split.part.clone(true);
          spout.name = 'level3-canner-spout';
          add(mc.root, spout);
          mc.spout = spout;
        }
        if (roll) {
          mc.rolls.model = roll;
        }
      }
    });
  }
  // ----- a claw at each line's head, the turntable
  const claws = createClaws(tune);
  void models.get('claw').then((m) => {
    if (!m) return;
    claws.load(m, root, add);
  });
  const sorter = createSorter(num);
  sorter.load(root);

  // ----- what flies: the spray's jet of water and its splash (B), the can on its spout
  const lines = LAYOUT.lines.length;
  // (the jet: round, 12 sides, 1 long and 1 round at the nozzle, rounder towards the sheep, in three
  // shapes swapped every few frames, as water is done in stop motion: a bulge at a quarter, half and
  // three quarters of the way; shaded as the tonic in the bottle)
  const jetShapes = [0.25, 0.5, 0.75].map((at, k) => {
    const pts: Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new Vector2((1 + (tune.get('level3actSpray.jetFlare') - 1) * t) * (1 + tune.get('level3actSpray.jetBulge') * Math.exp(-(((t - at) / 0.1) ** 2))), t));
    }
    const mesh = new InstancedMesh(new LatheGeometry(pts, 12), looks.spray, lines);
    mesh.name = `level3-spray-jet-${k}`;
    return mesh;
  });
  const jetBits = new InstancedMesh(new IcosahedronGeometry(1, 2), looks.spray, lines * 7);
  jetBits.name = 'level3-spray-splash';
  for (const m of [...jetShapes, jetBits]) {
    m.count = 0;
    m.frustumCulled = false;
    addToScene(root, m, { cast: false });
  }
  // (the can and the block of wool as the goods belt's own are drawn (../scene/cargo.ts), so they
  // are the same when they are handed over: one out of the press or the spout on its way to the
  // belt, and one waiting there, on every line)
  const cargo = buildCargo(root, tune, looks.paints, 'level3-machine-goods', lines * 2);
  const cans = cargo.meshes.cans;
  const cam = cameraSpot(tune);
  // the wool the rollers wind on: fat bands round the roller, as white and shaded as the sheep's
  // own wool; and the block of wool out of the press (as the goods belt's blocks are drawn)
  // the spray's breaths (A)
  const MOST_BREATH = lines * 3 * 24;
  // (shaded as the tonic: pale water blue, so they show on the white wool they land on)
  const breath = new InstancedMesh(new IcosahedronGeometry(1, 2), looks.spray, MOST_BREATH);
  breath.name = 'level3-spray-breath';
  breath.count = 0;
  breath.frustumCulled = false;
  addToScene(root, breath, { cast: false });
  // the clumps of wool jumping onto the rollers' roller
  const clumps = new InstancedMesh(new IcosahedronGeometry(1, 2), createToon(tune, woolLook(tune)).material, lines * 16);
  clumps.name = 'level3-roller-clumps';
  clumps.count = 0;
  clumps.frustumCulled = false;
  addToScene(root, clumps, { cast: true });
  const bands = new InstancedMesh(new SphereGeometry(1, 20, 12), createToon(tune, woolLook(tune)).material, lines * MOST_BANDS);
  bands.name = 'level3-roller-wool';
  bands.count = 0;
  bands.frustumCulled = false;
  addToScene(root, bands, { cast: true });
  const blocks = cargo.meshes.wool;
  // the spray's little cloud of water where its puffs get to the sheep (A): soft balls, pale water blue
  const cloudTone = new Color();
  const cloudShades = (hex: string): Shades => {
    cloudTone.set(hex);
    return { light: `#${cloudTone.getHexString()}`, mid: `#${cloudTone.clone().multiplyScalar(0.92).getHexString()}`, dark: `#${cloudTone.clone().multiplyScalar(0.8).getHexString()}` };
  };
  const mistLook = createToon(tune, { ...PLAIN_LOOK, ...cloudShades(tune.get('level3actSpray.cloudColour')) });
  const mistCloud = new InstancedMesh(new IcosahedronGeometry(1, 2), mistLook.material, lines * 7);
  mistCloud.name = 'level3-spray-cloud';
  mistCloud.count = 0;
  mistCloud.frustumCulled = false;
  addToScene(root, mistCloud, { cast: false });
  // the canning machines' steam: soft balls, lilac white
  const steamTone = new Color(tune.get('level3actCanner.steamColour'));
  const steamLook = createToon(tune, { ...PLAIN_LOOK, light: `#${steamTone.getHexString()}`, mid: `#${steamTone.clone().multiplyScalar(0.92).getHexString()}`, dark: `#${steamTone.clone().multiplyScalar(0.8).getHexString()}` });
  const steam = new InstancedMesh(new IcosahedronGeometry(1, 2), steamLook.material, lines * CHIMNEYS.length * STEAM_BALLS);
  steam.name = 'level3-canner-steam';
  steam.count = 0;
  steam.frustumCulled = false;
  addToScene(root, steam, { cast: false });
  // what the machines' own upgrades add to them: every piece of a kind, on every line, one instanced mesh
  const extraLooks: Record<ExtraKind, { geometry: BufferGeometry; material: Material; cast: boolean }> = {
    jar: { geometry: drum(0.42, 0.9), material: glass, cast: false },
    potion: { geometry: drum(0.36, 0.7), material: looks.dose, cast: true },
    bottle: { geometry: drum(0.45, 1.1), material: glass, cast: false },
    tonic: { geometry: drum(0.39, 0.85), material: looks.spray, cast: true },
    ring: { geometry: hoop(RING_RADIUS, 0.3, 0), material: bands.material as Material, cast: true },
    chimney: { geometry: post(0.32, 0.9), material: looks.paints.of('red'), cast: true },
  };
  const extraMeshes = {} as Record<ExtraKind, InstancedMesh>;
  for (const kind of EXTRA_KINDS) {
    const l = extraLooks[kind];
    const mesh = new InstancedMesh(l.geometry, l.material, lines * MOST_EXTRAS);
    mesh.name = `level3-extra-${kind}`;
    mesh.count = 0;
    mesh.frustumCulled = false;
    addToScene(root, mesh, { cast: l.cast });
    if (!l.cast) mesh.castShadow = false;
    extraMeshes[kind] = mesh;
  }
  /** Where the rollers' roller is (the model's when it is in and wanted, else the clay one's). */
  const useRoll = (mc: Machine): Roll | null => (mc.model && tune.get('level3machines.models') ? mc.rolls.model : mc.rolls.clay);
  const acts = actsOf(tune);
  const appear = createAppearClock();
  const fx = level3Fx(ctx);

  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s3 = new Vector3();
  const kit: MachineKit = {
    tune,
    num,
    sizes,
    fx,
    cargo,
    cam,
    scratch: { m4, q, p, s3, v3: new Vector3(), dir: new Vector3(), side: new Vector3(), lift: new Vector3() },
    meshes: { jetShapes, jetBits, breath, mistCloud, clumps, bands, steam },
    measured,
  };
  // how each machine moves (its own file): its parts, and how its whole body is pressed and leant
  const needle = needleStep(kit);
  const spray = sprayMoves(kit);
  const rollers = rollerStep(kit);
  const canner = cannerMoves(kit);
  let last = 0;
  // the two liquids and the spray's puffs as the machines' own upgrades have them (../tint.ts): the
  // plain ones at the first level, the upgraded set's from the second (all the lines' at once: an
  // upgrade is the whole floor's)
  let liquidsAs = '';
  tune.onChange((path) => {
    if (path.startsWith('level3tint.') || path.startsWith('level3machines.dose') || path.startsWith('level3machines.spray') || path === 'level3actSpray.cloudColour') liquidsAs = '';
  });
  const paintLiquids = (doseUp: boolean, sprayUp: boolean): void => {
    const as = `${doseUp}|${sprayUp}`;
    if (as === liquidsAs) return;
    liquidsAs = as;
    const tints = upgradeTints(tune);
    liquids.dose.set(doseUp ? tints.potion : plainLiquid('dose'));
    liquids.spray.set(sprayUp ? tints.tonic : plainLiquid('spray'));
    mistLook.set(cloudShades(sprayUp ? tints.mist : tune.get('level3actSpray.cloudColour')));
  };

  /** How many lines there are, how fast they go, and what a machine is doing: the rules', or the floor's made-up beat. */
  const view = (state: Level3State, now: number): View => {
    const fake = tune.get('level3scene.fake') || state.lines.length === 0;
    if (fake) {
      const w = fakeWork(now, tune.get('level3scene.beat'), tune.get('level3scene.beatMove'));
      const n = linesAtLevel(FLOOR, tune.get('level3scene.fakeLineLevel'));
      return { fake, built: (li: number) => li < n, speed: tune.get('level3scene.fakeSpeed'), work: () => w, claw: () => ({ holding: true, done: w.busy || w.done >= 1 ? w.done : 1 }) };
    }
    return {
      fake,
      built: (li: number) => !!state.lines[li]?.built,
      speed: state.speed.level,
      work: (li: number, name: BeltMachine): Work => workOf(state, li, name),
      claw: (li: number) => ({ holding: state.lines[li]?.claw.holding !== null, done: state.lines[li]?.claw.done ?? 0 }),
    };
  };

  const steps = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, now - last));
    last = now;
    const state = level3State();
    const v = view(state, now);
    const pace = paceOf(v.speed);
    const popTime = num('popTime');
    const counts: Counts = { breath: 0, mistCloud: 0, jetBits: 0, clumps: 0, bands: 0, blocks: 0, cans: 0, steam: 0 };
    cam.can = tune.get('level3scene.canSize');
    if (!v.fake) appear.see(state);
    const own = !v.fake && tintsOn(tune);
    paintLiquids(own && (state.upgrades.needleDose?.level ?? 1) > 1, own && (state.upgrades.sprayThick?.level ?? 1) > 1);
    for (const kind of EXTRA_KINDS) extraMeshes[kind].count = 0;
    for (const m of jetShapes) m.count = 0;
    const times = appearTimes(tune);
    const f: Frame = {
      now,
      dt,
      state,
      v,
      pace,
      acts,
      times,
      trayTop: sizes.trayTop,
      // (seconds a machine takes with a sheep now: its time at the line's first speed, times the line's pace)
      workSeconds: (m: BeltMachine): number => tune.get(`level3.${m}Time` as 'level3.sprayTime') * (state.speed.pace || 1),
      counts,
    };
    for (const mc of machines) {
      // a line just bought: its machines drop in one by one and land with a bounce (../appear.ts)
      const drop = v.fake ? null : partDrop(appear.since(mc.line), mc.name, times);
      const on = v.built(mc.line) && (!drop || drop.shown);
      mc.root.visible = on;
      if (!on) continue;
      mc.root.position.y = drop ? drop.up : 0;
      // what its own upgrade adds to it (./extras.ts); the moment one is bought it bounces
      const level = v.fake ? 1 : state.upgrades[EXTRA_OF[mc.name]]?.level ?? 1;
      if (mc.level > 0 && level > mc.level) mc.popAt = now;
      mc.level = level;
      for (const piece of extraPieces(mc.name, level, useRoll(mc))) {
        const mesh = extraMeshes[piece.kind];
        if (mesh.count >= mesh.instanceMatrix.count) continue;
        p.set(mc.root.position.x + piece.x, mc.root.position.y + piece.y, mc.root.position.z + piece.z);
        if (piece.along) q.setFromAxisAngle(X_AXIS, Math.PI / 2);
        else q.identity();
        mesh.setMatrixAt(mesh.count++, m4.compose(p, q, s3.setScalar(piece.size)));
      }
      const landed = drop && drop.landed >= 0 ? bounce(drop.landed, popTime * 1.3, num('popTurn') * 1.5, num('popSwell') * 1.5) : null;
      const w = v.work(mc.line, mc.name);
      // at its moment (drive.ts hitAt: the needle in, the mist out, the wool off, the can out) it bounces
      if (hitNow(acts, mc.name, mc.was, w.done)) mc.popAt = now;
      const wasDone = mc.was;
      // (the model when it is in and wanted, else the clay one)
      const useModel = !!mc.model && tune.get('level3machines.models');
      if (mc.model) mc.model.visible = useModel;
      if (mc.spout) mc.spout.visible = useModel;
      if (mc.clay) mc.clay.visible = !useModel;
      const part = useModel ? mc.model! : mc.clay;
      // (the canning machine has no clay one: it moves without a part; the others only with one)
      const turn: Turn | null = part || mc.name === 'canner' ? { part: part!, useModel, w, wasDone } : null;
      let pose: BodyPose = { tall: 1, rock: 0, tiltX: 0, tiltZ: 0, pop: { size: 1, turn: 0 } };
      if (turn) {
        if (mc.name === 'needle') pose = needle(mc, turn, f);
        else if (mc.name === 'spray') pose = spray.step(mc, turn, f);
        else if (mc.name === 'rollers') pose = rollers(mc, turn, f);
        else pose = canner.step(mc, turn, f);
      }
      const { tall, rock } = pose;
      mc.was = w.done;
      // its bounce (each machine's own), and the canning machine pressed and stretched (from its
      // foot, its volume kept; narrower only front to back, so the trays under its ends do not show)
      const bSize = pose.pop.size;
      const bTurn = pose.pop.turn;
      const wide = 1 / Math.sqrt(Math.max(0.2, tall));
      const land = landed ? landed.size : 1;
      const wideX = mc.name === 'canner' && tall > 1 ? 1 : wide;
      const wideZ = mc.name === 'canner' && tall > 1 ? 1 / tall : wide;
      mc.body.scale.set(bSize * land * wideX, (1 / (bSize * land)) * tall, bSize * land * wideZ);
      mc.body.rotation.set(pose.tiltX, 0, bTurn + rock + (landed ? landed.turn : 0) + pose.tiltZ);
      if (mc.name === 'canner') canner.place(mc);
      if (mc.name === 'spray') spray.place(mc, pose);
    }

    const { jetBits: nJetBits, breath: nBreath, bands: nBands, blocks: nBlocks, cans: nCans, steam: nSteam, mistCloud: nMistCloud, clumps: nClumps } = counts;
    jetBits.count = nJetBits;
    jetBits.instanceMatrix.needsUpdate = true;
    breath.count = nBreath;
    breath.instanceMatrix.needsUpdate = true;
    bands.count = nBands;
    bands.instanceMatrix.needsUpdate = true;
    cargo.show('wool', nBlocks);
    cargo.show('cans', nCans);
    // (nothing to draw: not drawn at all, so an idle one costs no draw call)
    steam.count = nSteam;
    mistCloud.count = nMistCloud;
    clumps.count = nClumps;
    for (const m of [...jetShapes, jetBits, breath, bands, ...blocks, steam, mistCloud, clumps, ...cans, ...EXTRA_KINDS.map((k) => extraMeshes[k])]) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }

    claws.step(f, (line) => appear.since(line));
    sorter.step(f);
  };

  time.onTick((_dt, now) => steps(now));
  return { failed: () => models.failed };
}

const X_AXIS = new Vector3(1, 0, 0);
/** Half the canning machine's can, end to end (m): where it tips about. */
const CANNER_HALF = 4.05;

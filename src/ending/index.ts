// The ending (the third level's last "?"): the whole line stops and the camera comes in; the
// straps pop one by one, ever faster, their halves left lying about; the sheep jump off, each at a
// moment of its own, and each goes about a thing of its own (./plan.ts): two bounce on the canning
// machine, which spits a can at every other landing; three kick a can about the front of the
// floor; some go up the chimneys and sit in them; four chew a belt through and go off through the
// gap; one calls the lambs out of their trough and walks them off; a few stroll out by the trucks'
// road; a few lie down and sleep; the rest roam. Nobody breaks out and nothing is knocked down:
// the camera turns slowly up into a cream sky where the clouds have been all along, and once it is
// still the player's numbers are stamped on paper tickets one after another. They stay. A click
// then brings up a button, "back to title"; only a click on that goes back to the title. How:
// ./out.ts (the tickets lift off and the picture fades to the bare paper, the sky's clouds staying,
// and the title is written onto it; or, as it was, a wind of clouds blows them away).
//
// installEnding (from the third level's own install) makes it ready; startEnding() begins it (the
// last upgrade calls it; ?dev=ending begins it on a full line by itself). Every time is in tune
// `ending.*` (./numbers.ts, ./timeline.ts); what each sheep does is worked out once as it begins
// (./plan.ts) and read off for every frame (./pose.ts), so a click only plays it faster. The line's
// own code is left as it is: it is stopped from outside (./hold.ts), its sheep are moved after it
// has moved them (the sheep's beforeStep runs in order), its straps are copied (./worn.ts).
import { Box3, Matrix4, Vector3 } from 'three';
import type { InstancedMesh, Mesh, Object3D } from 'three';
import { toTitleUnderCloud } from '../flow/title-cloud';
import { stats } from '../game/stats';
import type { Ctx } from '../main';
import type { StationPose } from '../host/api';
import type { SheepHandle } from '../sheep/index';
import { parseParams } from '../dev/params';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { level3Fx } from '../level3/acts/fx';
import { level3State } from '../level3/api';
import type { UpgradeName } from '../level3/api';
import { LAYOUT } from '../level3/layout';
import { FLOOR, linesAtLevel, linesBought, trayX, troughSpan } from '../level3/scene/floor';
import { level3Pose } from '../level3/scene/camera';
import { yardSpots } from '../level3/scene/yard';
import { stageStyles } from '../level3/sheep/styles';
import { sizeOf } from '../level1/stages';
import type { Level3Riders } from '../level3/sheep/index';
import { applyShot, endingShot } from './camera';
import type { Shot } from './camera';
import { buildCans, findBall } from './cans';
import type { Cans } from './cans';
import { buildTally, STAND_IN } from './tally';
import type { EndingTally, Tally } from './tally';
import { eventsBetween } from './events';
import type { Say } from './events';
import { groundAt } from './floor';
import type { Block, FloorBand } from './floor';
import { stopLine } from './hold';
import { buildLine, endLineVariant, lineNumbers } from './line';
import type { Line, LineNumbers } from './line';
import { endingNumbers } from './numbers';
import type { AllNumbers } from './numbers';
import { planEnding } from './plan';
import type { EndingPlan, EndingSheep, EndingWorld, SheepScript } from './plan';
import { poseAt } from './pose';
import { breakTheMachines } from './machines';
import { buildChew } from './chew';
import type { Chew } from './chew';
import type { Machines } from './machines';
import { askOnPress, beatTimes, BEATS, createEndingClock } from './timeline';
import type { BeatName, EndingClock } from './timeline';
import { endOutVariant, paperGoAfter, paperOutNumbers, skyClock, ticketLeave } from './out';
import type { PaperOutNumbers, TicketLeave } from './out';
import { buildPaperOut } from './paper-out';
import type { PaperOut } from './paper-out';
import { buildWind, CLOUD_TONES, SKY_SHARED, skyCloudAt } from './wind';
import type { SkyNumbers, Wind } from './wind';
import { takeWorn } from './worn';
import type { Carry, Worn } from './worn';
import { takeEndingJump } from '../flow/ending-jump';

export type { EndingTally } from './tally';

export interface StartEndingOptions {
  /** The player's numbers for the end (read when they come up); the game's own counts without. */
  numbers?: () => EndingTally;
  /** When it is over (the picture is all cloud). Default: the title, opened under this cloud, as it stands once its opening is over. */
  onDone?: () => void;
  /** What each sheep does is drawn from this (the same seed, the same ending). */
  seed?: number;
}

let starter: ((o: StartEndingOptions) => boolean) | null = null;
let running = false;

/** Begin the ending. False when there is no third level on this page, or it has begun already. */
export function startEnding(options: StartEndingOptions = {}): boolean {
  return starter ? starter(options) : false;
}

/** Is the ending on (from its start until the page changes)? */
export function endingRunning(): boolean {
  return running;
}

export interface EndingDeps {
  sheep?: SheepHandle;
  riders: Level3Riders | null;
  /** The line's own hands, for ?dev=ending (every upgrade at its top, run on a while). */
  line: { set(name: UpgradeName, level: number): void; run(seconds: number): void };
}

/** On window.__game.ending (tests). */
export interface EndingTools {
  start(options?: StartEndingOptions): boolean;
  skip(): void;
  /** The button "back to title" up now (as a click once the numbers are in brings it); and a click on it. */
  ask(): void;
  leave(): void;
  /** The button: can it be pressed, and its middle on the page (px). */
  button(): { up: boolean; x: number; y: number };
  /** How many of each event have been sent so far. */
  heard(): Record<string, number>;
  state(): { running: boolean; t: number; rushing: boolean; beats: BeatName[]; sheep: number; free: number; cans: number; done: boolean; asked: boolean; left: boolean; acts: Record<string, number>; out: string; paper: { fade: number; lifted: number; stored: boolean; cutMs: number } | null };
  /** Where the halves of the popped straps lie (their middles), and the sheep each strap was on. */
  straps(): { sheep: number; x: number; y: number; z: number }[];
  /** The words written under the tickets (./line.ts): when each sentence begins, what shows now, where the rows are (null: without them). */
  line(): ReturnType<Line['state']> | null;
  /** Every sheep of it: what it does, how long it is, where it stood. */
  cast(): { id: number; act: string; long: number; wool: number; swell: number; x: number; z: number }[];
  /** A sheep's way through it, piece by piece (what, from when to when, from where to where). */
  script(id: number): { kind: string; t0: number; t1: number; from: number[]; to: number[]; style?: string }[];
  /** Where the ending's things are (its floor's belts left out). */
  world(): Omit<EndingWorld, 'bands'> | null;
  /** How a sheep of it is drawn right now (null: not the ending's yet). */
  drawn(id: number): { x: number; y: number; z: number; heading: number; size: number; layers: number | null; swell: number } | null;
}

/** How far before the cloning machine's pipe mouth a lamb it spits out first shows, metres (a lamb is 0.9 long: its tail clear of the ring). */
const SPIT_OUT = 0.65;
/** How wide the gap is between the belt across the lines' ends and the trucks' bays beside it, metres (measured: 24.05 to 25.3). */
const BAY_GAP = 1.25;
/** How far a line's belt reaches past its band at each end (its drum), metres (measured: the line's model ends at x -28.9, the band at -28.7). */
const BELT_END = 0.3;
/** How far the rollers' parts swing out as they twist and lean in the ending, metres (measured off ./machines.ts: 11 degrees about a point off its middle, 0.17 rad over). */
const ROLL_SWAY = 0.8;
/** How high the cans and bales on the goods belts stand, metres (cans 0.9, bales 1: the hops over those belts clear them). */
const PARCEL_HIGH = 1;
/** How low a part of a claw, store or truck comes for a sheep on the floor to walk into it, metres (all higher than this is over its head). */
const FOOT_HIGH = 2.2;
/** The same for a machine on a line, which reaches over its belt: a sheep on the belt or hopping over it is a belt higher (the tray's top, 1.4) and hops. */
const OVER_HIGH = 5.5;

/** On the paper way back the title's page is opened once what goes over with it is ready; never later than this long after the picture is all paper, s. */
const PAPER_WAIT = 2;

/** The shop's cards (they go at once) and the tags (they go as the camera looks up). */
const CARDS = ['level3-cards', 'level3-full', 'level3-plot-tag'];
const TAGS = ['level3-bank-wool', 'level3-bank-cans', 'wool-counter'];

export function installEnding(ctx: Ctx, deps: EndingDeps): void {
  const { tune, scene, camera, renderer, time, bus } = ctx;
  let num: AllNumbers = endingNumbers(tune);
  tune.onChange((path) => {
    if (path.startsWith('ending.')) num = endingNumbers(tune);
  });
  /** For the sound: what the machines, the straps, the numbers and the cloning machine do, as it comes. */
  const say: Say = (e) => {
    bus.emit('ending:beat', e);
    run?.heard.push(e.beat);
  };

  interface Run {
    clock: EndingClock;
    plan: EndingPlan;
    scripts: SheepScript[];
    byId: Map<number, SheepScript>;
    start: Map<number, Carry & { size0: number; layers: number; swell: number }>;
    poses: Map<number, StationPose>;
    now: Map<number, Carry>;
    world: EndingWorld;
    worn: Worn;
    machines: Machines;
    chew: Chew | null;
    cans: Cans;
    wind: Wind;
    /** The way back on the bare paper (null: by the wind). */
    paper: PaperOut | null;
    going: TicketLeave | null;
    tally: Tally;
    /** The words under the tickets (null: ?variant=endline=off). */
    line: Line | null;
    base: Shot;
    baseKey: string;
    cards: Object3D[];
    tags: Object3D[];
    numbers: () => EndingTally;
    onDone: () => void;
    done: boolean;
    /** When the button "back to title" came up, and when it was pressed (null: not yet). */
    askAt: number | null;
    leftAt: number | null;
    filled: boolean;
    lastT: number;
    heard: string[];
    /** The cloning machine's lambs, hidden till they are spat out. */
    spat: { id: number; at: number }[];
    stopKeys: () => void;
  }
  let run: Run | null = null;
  // How it goes back to the title (./out.ts), and the paper way's own numbers.
  const out = endOutVariant(window.location.search);
  let outNum: PaperOutNumbers = paperOutNumbers(tune);
  tune.onChange((path) => {
    if (path.startsWith('endout.')) {
      outNum = paperOutNumbers(tune);
      effFor = null;
    }
  });
  // The words written under the tickets once the numbers are in (./line.ts), and their numbers;
  // with them the button "back to title" stands in the picture's bottom right-hand corner.
  const lineKind = endLineVariant(window.location.search);
  let lineNum: LineNumbers = lineNumbers(tune);
  tune.onChange((path) => {
    if (path.startsWith('endline.')) lineNum = lineNumbers(tune);
  });
  // The wind has no time of its own any more: it begins when the player presses "back to title".
  // Until then it is never; from then the numbers are as tune has them, moved to that moment.
  // (On the paper way `windAt` is the press all the same and `windCover` the latest the title's page
  // is opened; no wind is drawn for it.)
  let effFor: AllNumbers | null = null;
  let effAt: number | null = null;
  let effNum: AllNumbers = { ...num, windAt: Infinity, windCover: Infinity };
  const eff = (): AllNumbers => {
    const at = run?.leftAt ?? null;
    if (effFor !== num || effAt !== at) {
      effFor = num;
      effAt = at;
      effNum = at === null ? { ...num, windAt: Infinity, windCover: Infinity } : { ...num, windAt: at, windCover: at + (out === 'paper' ? paperGoAfter(outNum) + PAPER_WAIT : Math.max(0, num.windCover - num.windAt)) };
    }
    return effNum;
  };
  /** The second of their drift the sky's clouds are at (the paper way: ./out.ts skyClock; by the wind: the ending's own second). */
  const skyT = (t: number): number => (out === 'paper' ? skyClock(t, num.tallyAllIn, tune.get('endout.skyEase'), tune.get('endout.skySlow')) : t);
  /** The sky as ./wind.ts lays it, from tune. */
  const skyNumbers = (n: AllNumbers): SkyNumbers => ({ clouds: n.skyClouds, far: n.skyFar, titleFar: tune.get('title.cloudFar'), titleSize: tune.get('title.cloudSize'), titleSpeed: tune.get('title.cloudSpeed') });
  const fx = level3Fx(ctx);
  const cloudLook = createToon(tune, { ...PLAIN_LOOK, ...CLOUD_TONES });

  const baseShot = (): { shot: Shot; key: string } => {
    const w = renderer.domElement.clientWidth || 1;
    const h = renderer.domElement.clientHeight || 1;
    const p = level3Pose(tune, camera.aspect, w, h);
    return { shot: { position: p.position, target: p.target }, key: `${camera.aspect};${w};${h}` };
  };

  const bandsNow = (trayTop: number): { bands: FloorBand[]; lines: number[] } => {
    const state = level3State();
    const lines = linesBought(FLOOR, linesAtLevel(FLOOR, state.upgrades.lines?.level ?? 1)).map((i) => FLOOR.lines[i]);
    const wide = tune.get('level3scene.beltWide');
    const goodsWide = tune.get('level3scene.goodsWide');
    const goodsTop = tune.get('level3scene.goodsTop');
    // (the goods belts are hopped over with what stands on them: the cans and the bales)
    const over = goodsTop + PARCEL_HIGH;
    // (to the ends of the belts' drums: a little past the trays at either end)
    const x0 = FLOOR.first - 2.2 - BELT_END;
    const x1 = trayX(FLOOR, FLOOR.trays - 1) + 2.2 + BELT_END;
    const out: FloorBand[] = [];
    for (const z of lines) {
      out.push({ x0, x1, z0: z - wide / 2, z1: z + wide / 2, top: trayTop });
      const gz = z + FLOOR.goodsAhead;
      out.push({ x0: FLOOR.goodsFrom, x1: FLOOR.across.x, z0: gz - goodsWide / 2, z1: gz + goodsWide / 2, top: goodsTop, over });
    }
    if (lines.length > 0) {
      const zs = lines.map((z) => z + FLOOR.goodsAhead);
      out.push({ x0: FLOOR.across.x - goodsWide / 2, x1: FLOOR.across.x + goodsWide / 2, z0: Math.min(...zs, FLOOR.across.meet) - goodsWide / 2, z1: Math.max(...zs, FLOOR.across.meet) + goodsWide / 2, top: goodsTop, over });
    }
    // (the sorter and the two short belts into the stores, between the belt across and the trucks: hopped over as one low thing)
    if (lines.length > 0) out.push({ x0: FLOOR.across.x, x1: FLOOR.across.x + 5.6, z0: FLOOR.across.meet - 4.6, z1: FLOOR.across.meet + 4.6, top: goodsTop });
    return { bands: out, lines: [...lines].sort((a, b) => a - b) };
  };

  const shown = (o: Object3D): boolean => {
    for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  /**
   * The feet of the machines on the floor (the parts of them low enough to be walked into: their
   * bases, cabinets, jars and the canning machine's body; not what reaches over a belt up high),
   * each part's box laid flat. The sheep go round these.
   */
  const machineFeet = (): Block[] => {
    const out: Block[] = [];
    const box = new Box3();
    const m = new Matrix4();
    const add = (b: Box3, low: number, sway = 0): void => {
      if (b.min.y < low && b.max.y > 0.25 && b.max.x - b.min.x < 20 && b.max.z - b.min.z < 20) out.push({ x0: b.min.x - sway, x1: b.max.x + sway, z0: b.min.z - sway, z1: b.max.z + sway });
    };
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      // (a machine on a line reaches over its belt, where a sheep stands or hops higher up: all of it that is not
      // far over their heads; the claws, the stores and the trucks only as far up as a sheep on the floor)
      const onLine = /^level3-(needle|spray|rollers|canner)-\d+$/.test(o.name);
      if ((onLine || /^level3-claw-\d+$/.test(o.name) || /^level3-(store|load|truck)-/.test(o.name)) && shown(o))
        o.traverse((part) => {
          const mesh = part as Mesh;
          if (!mesh.isMesh || !shown(mesh)) return;
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          // (the rollers twist to and fro and lean over as they break: room for that round them)
          if (mesh.geometry.boundingBox) add(box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld), onLine ? OVER_HIGH : FOOT_HIGH, o.name.startsWith('level3-rollers-') ? ROLL_SWAY : 0);
        });
      // (what the upgrades add to them: jars, bottles ... one instanced mesh of each)
      if (o.name.startsWith('level3-extra-') && shown(o)) {
        const im = o as InstancedMesh;
        if (!im.isInstancedMesh) return;
        if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
        const own = im.geometry.boundingBox;
        if (!own) return;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          add(box.copy(own).applyMatrix4(m.premultiply(im.matrixWorld)), OVER_HIGH);
        }
      }
    });
    return out;
  };
  /** Of the machines of a kind that are in the picture, the one nearest what the camera looks at. */
  const machine = (kind: string, near: { x: number; z: number }, not: Object3D | null = null): Object3D | null => {
    let best: Object3D | null = null;
    let least = Infinity;
    const w = new Vector3();
    scene.traverse((o) => {
      if (!new RegExp(`^level3-${kind}-\\d+$`).test(o.name) || !shown(o) || o === not) return;
      o.getWorldPosition(w);
      const d = Math.hypot(w.x - near.x, w.z - near.z);
      if (d < least) {
        least = d;
        best = o;
      }
    });
    return best;
  };

  const begin = (o: StartEndingOptions): boolean => {
    if (running || !deps.sheep || !deps.riders) return false;
    running = true;
    stopLine(true);
    const n = num;
    // the sheep there are on the line (not the spare ones, nor one that is nearly in a can)
    const rows = deps.riders.rows().filter((r) => r.mode !== 'spare' && r.size > 0.3 && r.box);
    const lineOf = (z: number): number | null => {
      let best: number | null = null;
      for (const lz of FLOOR.lines) if (Math.abs(lz - z) < 2.5 && (best === null || Math.abs(lz - z) < Math.abs(best - z))) best = lz;
      return best;
    };
    const onLine = (mode: string): boolean => mode === 'tray' || mode === 'drop';
    const sheep: EndingSheep[] = rows.map((r) => ({ id: r.sim, x: r.x, y: r.y, z: r.z, heading: r.heading, size: r.box?.length ?? 1, wool: r.layers, strap: onLine(r.mode), lineZ: onLine(r.mode) ? lineOf(r.z) : null }));
    // the lambs the cloning machine spits out: new sheep, dressed as the line's lambs, hidden at its mouth till their moment
    const mouth = scene.getObjectByName('level3-clone-mouth')?.getWorldPosition(new Vector3()) ?? null;
    const spat: { id: number; at: number }[] = [];
    if (mouth && deps.sheep) {
      const styles = stageStyles(tune);
      for (let k = 0; k < Math.round(n.cloneLambs); k++) {
        const b = deps.sheep.sim.birth(mouth.x, mouth.z);
        deps.sheep.setStyle(b.id, styles.of('lamb'));
        deps.sheep.sim.setSize(b.id, sizeOf(tune, 'lamb', b.bodySeed));
        deps.sheep.setHidden(b.id, true);
        const at = n.cloneFrom + k * n.cloneEvery;
        // (flung over the back line's belt onto the bare floor behind it, in a row along it: not onto the belt's edge)
        const back = Math.min(...linesBought(FLOOR, linesAtLevel(FLOOR, level3State().upgrades.lines?.level ?? 1)).map((i) => FLOOR.lines[i]));
        const to = { x: mouth.x + 4 + k * 1.3 + ((k * 0.618) % 1) * 0.5, z: back + tune.get('level3scene.beltWide') / 2 + 1.3 + (((k * 0.382) % 1) - 0.5) * 0.6 };
        // (it comes out just before the mouth, in the puff: not half in the wall)
        sheep.push({ id: b.id, x: mouth.x, y: mouth.y, z: mouth.z + SPIT_OUT, heading: 0, size: 0.9, wool: 0, strap: false, lineZ: null, spitAt: at, spitTo: to });
        spat.push({ id: b.id, at });
      }
    }
    const trays = rows.filter((r) => r.mode === 'tray');
    const trayTop = trays.length > 0 ? trays.reduce((s, r) => s + r.y, 0) / trays.length : tune.get('level3scene.beltTop');
    const yard = yardSpots();
    const front = yard?.front ?? -16;
    const back = yard?.back ?? front - 6;
    const { bands, lines } = bandsNow(trayTop);
    const b = baseShot();
    const needleX = trayX(FLOOR, FLOOR.machines.needle);
    const sprayX = trayX(FLOOR, FLOOR.machines.spray);
    // (the belt that is chewed through: the third line's, in the middle of the picture; with no grown sheep
    // by that stretch of it, the line that has the most there, so that the chewers are beside what they chew)
    const byStretch = (z: number): number => sheep.filter((s) => s.lineZ === z && s.strap && s.size >= 2.2 && s.x > Math.min(needleX, sprayX) - 1 && s.x < Math.max(needleX, sprayX) + 1).length;
    const third = lines[2] ?? lines[lines.length - 1];
    const chewLine = third === undefined || byStretch(third) > 0 ? third : [...lines].sort((a, b) => byStretch(b) - byStretch(a) || Math.abs(a - third) - Math.abs(b - third))[0];
    const look = { x: b.shot.target[0] + n.pushAimX, z: b.shot.target[2] + n.pushAimZ };
    // the canning machine they bounce on (its tank's top) and the rollers one sits on
    const box = new Box3();
    const cannerObj = machine('canner', look);
    const tank = cannerObj?.getObjectByName('PROP_l3-canner') ?? cannerObj;
    const canner = cannerObj && tank ? { ...cannerObj.getWorldPosition(new Vector3()), top: box.setFromObject(tank).max.y } : null;
    // (the rollers on the canning machine's line: the two that bounce go up over their housing; the one that
    // sits on rollers sits on the next nearest)
    const viaObj = canner ? machine('rollers', canner) : null;
    const housing = viaObj?.getObjectByName('PROP_l3-roll-box') ?? null;
    const via = housing ? (() => {
      const b = box.setFromObject(housing);
      return { x: (b.min.x + b.max.x) / 2, y: b.max.y, z: (b.min.z + b.max.z) / 2 };
    })() : null;
    const rollersObj = machine('rollers', look, viaObj);
    // (it sits up on their housing, as the two that bounce step on theirs: not on air over the roller)
    const perchBox = rollersObj?.getObjectByName('PROP_l3-roll-box') ?? rollersObj;
    const perch = perchBox ? (() => {
      const b = box.setFromObject(perchBox);
      return { x: (b.min.x + b.max.x) / 2, y: b.max.y, z: (b.min.z + b.max.z) / 2 };
    })() : null;
    const ball = findBall(scene);
    // (and one of the cans waiting on the short belt into the store, for a sheep's head)
    const hat = findBall(scene, { x: FLOOR.across.x + 3.6, z: FLOOR.across.meet + 2.5 }, ball);
    const frontLine = lines[lines.length - 1] ?? 0;
    const pitchZ = frontLine + FLOOR.goodsAhead + tune.get('level3scene.goodsWide') / 2 + 0.9;
    const cansRoad = LAYOUT.routes.cans;
    const gate = cansRoad[cansRoad.length - 1];
    // the wall's inside (front and right), and the ways along the bare floor: in front of the front line, between the game's far side and the wall; up beside the belt across, in the middle of the gap between it and the trucks' bays
    const wallZ = tune.get('world.depth') / 2 - tune.get('level3scene.wallInset') - tune.get('level3scene.wallThick') / 2;
    const wallX = tune.get('world.width') / 2 - tune.get('level3scene.wallInset') - tune.get('level3scene.wallThick') / 2;
    const goodsHalf = tune.get('level3scene.goodsWide') / 2;
    const pitchEnd = pitchZ + n.pitchDeep;
    // (beside the trough: clear of its wall and rim by half a lamb)
    const lanes = { trough: FLOOR.trough + tune.get('level3scene.troughWide') / 2 + 1.05, front: Math.max(pitchEnd + 0.3, wallZ - 1.1), up: FLOOR.across.x + goodsHalf + BAY_GAP / 2, acrossEnd: frontLine + FLOOR.goodsAhead + goodsHalf };
    const world: EndingWorld = {
      bands,
      // (and the lambs' trough, wall and rim: walked beside, never through)
      blocks: [...machineFeet(), (() => {
        const t = troughSpan(FLOOR, linesBought(FLOOR, linesAtLevel(FLOOR, level3State().upgrades.lines?.level ?? 1)), tune.get('level3scene.troughPast'));
        const half = tune.get('level3scene.troughWide') / 2 + 0.1;
        return { x0: FLOOR.trough - half, x1: FLOOR.trough + half, z0: t.from, z1: t.to };
      })()],
      floor: { x0: -wallX + 1, x1: wallX - 1, z0: front + 1, z1: wallZ - 0.6 },
      // (to the wall at the front: the bare floor before the front line is theirs too)
      room: { x0: FLOOR.first - 1, x1: FLOOR.across.x - 2, z0: front + 2, z1: wallZ - 1.2 },
      lines,
      look,
      door: { x: yard?.doors[0]?.x ?? -7, z: front },
      chimneys: (yard?.chimneys ?? []).map(([x, y, z]) => ({ x, y, z })),
      row: { front, back, high: yard?.rowHigh ?? 5.2, step: tune.get('level3scene.plinthOut') },
      roofs: yard?.roofs ?? [],
      roofThings: yard?.roofThings ?? [],
      chew: chewLine === undefined ? null : { z: chewLine, x0: Math.min(needleX, sprayX) + 1, x1: Math.max(needleX, sprayX) - 1 },
      canner: canner ? { x: canner.x, z: canner.z, top: canner.top } : null,
      // (the canning machine at the end of the front line: the first of the can players leaps over it into the store)
      frontCanner: (() => {
        const o = machine('canner', { x: FLOOR.across.x, z: frontLine });
        const t = o?.getObjectByName('PROP_l3-canner') ?? o;
        if (!o || !t) return null;
        const b = box.setFromObject(t);
        return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, top: b.max.y, deep: b.max.z - b.min.z };
      })(),
      ball: ball?.at ?? null,
      // (the right-hand part of it, where the camera has got to by then)
      pitch: { x0: FLOOR.across.x - 3 - n.pitchWide, x1: FLOOR.across.x - 3, z0: pitchZ, z1: pitchZ + n.pitchDeep },
      // (the bare floor in the front right-hand corner, past the belt across's end and the narrow way up
      // beside it, in from the wall: where a few go to sit and watch)
      road: [],
      // (east of the narrow way the lambs go up by, from the trucks' bay down to the front wall)
      nook: { x0: lanes.up + 1.6, x1: wallX - 1.5, z0: lanes.acrossEnd - 3.5, z1: wallZ - 0.9 },
      // (beside the trough down to the bare floor in front of the front line (behind the game with the can),
      // right along it in a line, up the narrow way between the belt across and the trucks' bays, and out by
      // the road between them: the only way through that goes round every machine)
      lane: gate ? { x: lanes.trough, out: [{ x: lanes.trough, z: lanes.front }, { x: lanes.up, z: lanes.front }, { x: lanes.up, z: gate.z + 0.5 }, { x: FLOOR.across.x + 9, z: gate.z }, { x: gate.x + 8, z: gate.z }] } : null,
      sprays: lines.map((z) => ({ x: sprayX, z })),
      hat: hat && Math.abs(hat.at.z - (ball?.at.z ?? 1e9)) > 2 ? hat.at : null,
      perch,
      via,
    };
    const plan = planEnding(sheep, world, n, o.seed ?? 20261130);
    const scripts = plan.scripts;
    const start = new Map(rows.map((r) => [r.sim, { x: r.x, y: r.y, z: r.z, heading: r.heading, size: 1, show: true, layers: r.layers, swell: Number(r.pose.swell ?? 0), size0: r.size }]));
    for (const s of sheep) if (s.spitAt !== undefined) start.set(s.id, { x: s.x, y: s.y, z: s.z, heading: 0, size: 1, show: true, layers: 0, swell: 0, size0: 1 });
    const cards: Object3D[] = [];
    const tags: Object3D[] = [];
    scene.traverse((x) => {
      if (CARDS.includes(x.name)) cards.push(x);
      if (TAGS.includes(x.name)) tags.push(x);
    });
    const page = renderer.domElement.parentElement ?? document.body;
    // a click or a key never hurries the end (it plays at its own pace); once the numbers are all
    // in it brings up the button "back to title" (it is never gone back by itself, and not by this click)
    const tap = (): void => {
      const r = run;
      if (!r) return;
      if (askOnPress(r.clock.t, r.askAt, num)) r.askAt = r.clock.t;
    };
    const unpress = ctx.press.register({
      priority: 2000,
      claim() {
        tap();
        return { move: () => undefined, up: () => undefined, cancel: () => undefined };
      },
    });
    const key = (e: KeyboardEvent): void => {
      // (Escape is the menu's; with the button up, Enter or the space bar presses it)
      if (e.repeat || e.key === 'Escape') return;
      if (run && run.askAt !== null && run.clock.t > run.askAt + num.askGap && (e.key === 'Enter' || e.key === ' ')) leave();
      else tap();
    };
    window.addEventListener('keydown', key);
    run = {
      clock: createEndingClock(eff),
      plan,
      scripts,
      byId: new Map(scripts.map((s) => [s.id, s])),
      start,
      poses: new Map(),
      now: new Map(),
      world,
      worn: takeWorn(scene, sheep, tune.get('level3sheep.strapFat'), say),
      machines: breakTheMachines(scene, say),
      // (the belt's bites where the chewers stand, when each bites)
      chew: world.chew
        ? buildChew(
            scene,
            { ...world.chew, top: tune.get('level3scene.beltTop'), wide: tune.get('level3scene.beltWide') },
            scripts.flatMap((sc) => sc.legs.filter((l) => l.kind === 'chew').map((l) => ({ x: l.from.x, at: l.hits?.[0] ?? 0 }))),
            (scene.getObjectByName('level3-trays') as InstancedMesh | undefined) ?? null,
          )
        : null,
      cans: buildCans(scene, plan.cans, ball, world.hat ? hat : null),
      wind: buildWind(scene, cloudLook.material, page),
      paper: null,
      going: null,
      tally: buildTally(page, () => leave(), say, lineKind === 'off' ? null : () => ({ size: tune.get('endline.buttonSize'), right: tune.get('endline.buttonRight'), bottom: tune.get('endline.buttonBottom') })),
      line: lineKind === 'off' ? null : buildLine(page, () => num.tallyAllIn, () => lineNum),
      base: b.shot,
      baseKey: b.key,
      cards,
      tags,
      // (the player's own counts, src/game/stats.ts; ?dev=ending by itself: the stand-in ones, to look at)
      numbers: o.numbers ?? (onDev() ? () => STAND_IN : () => ({ ...stats() })),
      // (back to the title as the game does it: saved first; its page opens under this cloud, src/flow/title-cloud.ts)
      onDone: o.onDone ?? (() => toTitleUnderCloud()),
      done: false,
      askAt: null,
      leftAt: null,
      filled: false,
      lastT: 0,
      heard: ['stop'],
      spat,
      stopKeys: () => {
        unpress();
        window.removeEventListener('keydown', key);
      },
    };
    bus.emit('ending:beat', { beat: 'stop' });
    return true;
  };
  starter = begin;
  /** "Back to title" pressed: the wind from now. */
  const leave = (): void => {
    const r = run;
    if (!r || r.leftAt !== null || r.clock.t < num.tallyAllIn) return;
    r.askAt ??= r.clock.t;
    r.leftAt = r.clock.t;
    if (out === 'paper') {
      // (the sky's clouds the title has too, as many of them as both pages show)
      const shared = Array.from({ length: Math.min(SKY_SHARED, Math.round(num.skyClouds), Math.round(tune.get('title.clouds'))) }, (_, i) => i);
      const top = endingShot(r.base, num.riseAt + num.riseTime, num);
      r.going = ticketLeave(r.leftAt, outNum);
      r.paper = buildPaperOut({
        renderer,
        scene,
        camera,
        time,
        tune,
        sky: r.wind.sky,
        shared,
        lift: (which) => r.wind.lift(which),
        cloudAt: (i, t) => skyCloudAt(i, skyT(t), top, Math.tan((camera.fov * Math.PI) / 360), camera.aspect, skyNumbers(num)),
        driftAt: skyT,
      });
    }
    // (the wind's time is this very moment, which the steps' events have already passed: it is told here; on the paper way it is the same beat, with no wind to it)
    say({ beat: 'wind' });
  };

  // (or come here by the Ending button of the panel C + V + U brings up in the build players get: src/flow/ending-jump.ts)
  const jumped = takeEndingJump();
  const onDev = (): boolean => jumped || parseParams(window.location.search).dev.has('ending');

  const ground = (x: number, z: number): number => (run ? groundAt(run.world.bands, x, z) : 0);

  // ----- the sheep: after the line has put them where it has them, the free ones where they are now
  deps.sheep?.beforeStep((dt) => {
    const r = run;
    if (!r || !deps.sheep) return;
    r.clock.advance(dt);
    const t = r.clock.t;
    for (const sp of r.spat)
      if (t >= sp.at) {
        deps.sheep.setHidden(sp.id, false);
        fx.cloud(0, r.start.get(sp.id)?.x ?? 0, 3, r.start.get(sp.id)?.z ?? 0, 1.6, sp.id);
        say({ beat: 'spit', x: r.start.get(sp.id)?.x, z: r.start.get(sp.id)?.z });
      }
    r.spat = r.spat.filter((sp) => t < sp.at);
    const pn = { hopHigh: num.hopHigh, startleHop: num.startleHop, popSwell: num.popSwell, popGrow: num.popGrow };
    // (what a great ball of wool wears: the most of the line's own)
    let mostLayers = 0;
    let mostSwell = 0;
    for (const st of r.start.values()) {
      mostLayers = Math.max(mostLayers, st.layers);
      mostSwell = Math.max(mostSwell, st.swell);
    }
    for (const s of r.scripts) {
      const p = poseAt(s, t, pn, ground, r.plan.cans);
      if (!p) {
        r.now.delete(s.id);
        continue;
      }
      const from = r.start.get(s.id);
      const size0 = from?.size0 ?? 1;
      let pose = r.poses.get(s.id);
      if (!pose) {
        pose = { x: 0, y: 0, z: 0, heading: 0, squash: 0, size: 1, show: true, layers: from?.layers ?? null, pitch: 0, headDown: 0, headTurn: 0, ears: 0, tuck: 0, sway: 0, roll: 0, shut: false, swell: from?.swell ?? 0, wide: 0, grab: false };
        r.poses.set(s.id, pose);
      }
      Object.assign(pose, { x: p.x, y: p.y, z: p.z, heading: p.heading, squash: p.squash, size: Math.max(1e-3, p.size * size0), show: p.show, pitch: p.pitch, headDown: p.headDown, headTurn: p.headTurn, ears: p.ears, tuck: p.tuck, sway: p.sway, roll: p.roll, shut: p.shut, wide: p.wide });
      if (s.foam && from) {
        pose.layers = from.layers + (mostLayers - from.layers) * p.wool;
        pose.swell = from.swell + (mostSwell - from.swell) * p.wool;
      }
      deps.sheep.sim.carry(s.id, p.x, p.z);
      deps.sheep.sim.face(s.id, p.heading);
      const a = deps.sheep.animOf(s.id);
      if (a) {
        a.placed = pose;
        a.lift = p.y;
        a.holdFade = 1;
      }
      r.now.set(s.id, { x: p.x, y: p.y, z: p.z, heading: p.heading, size: p.size, show: p.show });
    }
  });

  const emit = (r: Run, from: number, to: number): void => {
    const c = r.world.canner;
    for (const e of eventsBetween(r.plan, eff(), (id) => r.start.get(id), from, to)) {
      if (e.beat === 'wind') continue;
      const { y, ...sent } = e;
      bus.emit('ending:beat', sent);
      r.heard.push(e.beat);
      // (and what is seen with it: a ring, stars and bits of wool off a strap that pops; smoke out of a chimney;
      // a white puff where a can comes out, where one lands, where one is kicked; fx.cloud is the white one, fx.puff and fx.smoke are dark)
      if (e.beat === 'pop' && e.x !== undefined && e.z !== undefined) fx.grow(0, e.x, (y ?? 1.4) + 0.5, e.z, 0.5, e.sheep ?? 0);
      if (e.beat === 'chimney' && e.x !== undefined && e.z !== undefined) for (let k = 0; k < 4; k++) fx.cloud(0, e.x + Math.sin(k * 2.1) * 1.2, (y ?? 0) + 0.6 + k * 0.6, e.z + Math.cos(k * 2.1) * 0.6, 2.4, (e.sheep ?? 0) + k);
      if (e.beat === 'can' && e.x !== undefined && e.z !== undefined) fx.cloud(0, e.x, (y ?? 0) + 0.6, e.z, e.act === 'pop' ? 0.9 : 0.7, Math.floor(to * 100));
      if (e.beat === 'land' && e.x !== undefined && e.z !== undefined) fx.cloud(0, e.x, (y ?? 0) + 0.3, e.z, 0.5, Math.floor(to * 100) + 7);
      if (e.beat === 'thump' && c) for (const side of [-1, 1]) fx.cloud(0, c.x + side * 4.2, c.top * 0.4, c.z + 1.6, 0.5, Math.floor(to * 100) + side);
    }
    // (the chewed belt gives)
    const ch = r.world.chew;
    if (ch && r.chew && eff().chewBreak > from && eff().chewBreak <= to) say({ beat: 'chewSnap', x: (ch.x0 + ch.x1) / 2, z: ch.z });
  };

  time.onTick(() => {
    const r = run;
    if (!r) return;
    const n = eff();
    const t = r.clock.t;
    const was = r.lastT;
    r.lastT = t;
    emit(r, was, t);
    const at = beatTimes(n);
    // the cards go at once, the tags as it looks up (taken out of the picture: they show themselves again every frame)
    if (t >= n.hudFade && r.cards.length > 0) for (const h of r.cards.splice(0)) h.removeFromParent();
    if (t >= n.riseAt && r.tags.length > 0) for (const h of r.tags.splice(0)) h.removeFromParent();
    // (the factory's grey cloud stays where it is, low over its roofs: the sky's own, white and lilac, are higher up)
    // (the chimneys stop smoking once the line has stopped)
    const smoke = scene.getObjectByName('level3-smoke');
    if (smoke) smoke.visible = t < n.stopTime;
    // the camera (the level puts its own back every tick: this comes after it)
    const b = baseShot();
    if (b.key !== r.baseKey) {
      r.base = b.shot;
      r.baseKey = b.key;
    }
    applyShot(camera, endingShot(r.base, t, n));
    // what they wear, the machines, the truck, the wall
    r.worn.draw(t, (id) => r.now.get(id) ?? null, (id) => r.start.get(id) ?? null, (id) => r.byId.get(id)?.popAt ?? null, n, ground);
    r.machines.draw(t, n, fx, camera, r.plan.thumps, r.world.canner, r.world.via ? { at: r.world.via, steps: r.plan.steps } : null);
    r.chew?.draw(t, n);
    r.cans.draw(t, (id) => {
      const now = r.now.get(id);
      const pose = r.poses.get(id);
      return now && pose ? { x: now.x, y: now.y, z: now.z, heading: now.heading, long: r.byId.get(id)?.long ?? 3, roll: pose.roll } : null;
    });
    // the sky, the numbers, the wind
    // (the paper way: the sky's clouds only, no wind)
    r.wind.draw(t, out === 'paper' ? { windAt: Infinity, windTime: n.windTime, windCover: Infinity, riseAt: n.riseAt, riseTime: n.riseTime } : n, camera, endingShot(r.base, n.riseAt + n.riseTime, n), skyNumbers(n), skyT(t));
    const paperReady = r.paper && r.leftAt !== null ? r.paper.step(t - r.leftAt, t, outNum) : false;
    if (t >= n.tallyAt && !r.filled) {
      r.filled = true;
      r.tally.fill(r.numbers());
    }
    // (nobody has clicked for a while: the button comes by itself, so no one is left not knowing; it still has to be pressed)
    if (r.askAt === null && n.askAfter > 0 && t >= n.tallyAllIn + n.askAfter) r.askAt = t;
    r.tally.draw(t, n, r.askAt, r.going);
    // (the words go with the tickets, once "back to title" is pressed)
    r.line?.draw(t, r.leftAt);
    // (the menu's ticket goes with the shop's cards as the line stops, and stays gone: it is not on the title the wind brings back)
    const ticket = document.querySelector<HTMLElement>('.menu-ticket');
    if (ticket) ticket.style.opacity = Math.max(0, 1 - t / Math.max(1e-3, n.hudFade)).toFixed(3);
    if (!r.done && (r.paper ? paperReady || t >= at.done : t >= at.done)) {
      r.done = true;
      r.stopKeys();
      r.paper?.commit();
      bus.emit('ending:beat', { beat: 'done' });
      r.heard.push('done');
      r.onDone();
    }
  });

  // ----- ?dev=ending: every upgrade at its top, the line run on until it is full, then it begins.
  // (The lines just bought come in on the page's own clock, five seconds of it: only after that are
  // their sheep on them. So: run on, wait `devLead` s, run on again, and begin.)
  const dev = jumped || parseParams(window.location.search).dev.has('ending');
  let devAt = -1;
  let filled = false;
  let again = false;
  time.onTick((_dt, now) => {
    if (dev && !filled) {
      filled = true;
      for (const [k, u] of Object.entries(level3State().upgrades)) deps.line.set(k as UpgradeName, u.top);
      deps.line.run(num.devWarm);
      devAt = now + num.devLead;
    }
    if (dev && devAt >= 0 && now >= devAt && !running) {
      // (run on, and begin half a second later: the line's sheep are put where the run left them
      // only in the frames after it)
      if (!again) {
        again = true;
        deps.line.run(num.devWarm / 2);
        devAt = now + 0.5;
      } else {
        devAt = -1;
        begin({});
      }
    }
    const g = window.__game as unknown as { ending?: EndingTools } | undefined;
    if (g && !g.ending) {
      g.ending = {
        start: (opts) => begin(opts ?? {}),
        skip: () => run?.clock.skip(),
        ask: () => {
          if (run && run.askAt === null && run.clock.t >= num.tallyAllIn) run.askAt = run.clock.t;
        },
        leave,
        button: () => run?.tally.button() ?? { up: false, x: 0, y: 0 },
        straps: () => run?.worn.halves() ?? [],
        line: () => run?.line?.state() ?? null,
        heard: () => {
          const out: Record<string, number> = {};
          for (const b of run?.heard ?? []) out[b] = (out[b] ?? 0) + 1;
          return out;
        },
        cast: () => (run?.scripts ?? []).map((sc) => ({ id: sc.id, act: sc.act, long: Math.round(sc.long * 100) / 100, wool: run?.start.get(sc.id)?.layers ?? 0, swell: run?.start.get(sc.id)?.swell ?? 0, x: Math.round(sc.legs[0]?.from.x ?? 0), z: Math.round(sc.legs[0]?.from.z ?? 0) })),
        script: (id) => {
          const r2 = (v: number): number => Math.round(v * 100) / 100;
          return (run?.byId.get(id)?.legs ?? []).map((l) => ({ kind: l.kind, t0: r2(l.t0), t1: r2(Math.min(l.t1, 99)), from: [r2(l.from.x), r2(l.from.y), r2(l.from.z)], to: [r2(l.to.x), r2(l.to.y), r2(l.to.z)], style: l.style }));
        },
        world: () => {
          if (!run) return null;
          const { bands: _bands, ...rest } = run.world;
          return rest;
        },
        drawn: (id) => {
          const p = run?.poses.get(id);
          return p ? { x: p.x, y: p.y, z: p.z, heading: p.heading, size: p.size, layers: p.layers, swell: p.swell } : null;
        },
        state: () => {
          const r = run;
          const t = r?.clock.t ?? 0;
          const acts: Record<string, number> = {};
          for (const s of r?.scripts ?? []) acts[s.act] = (acts[s.act] ?? 0) + 1;
          return {
            running,
            t,
            rushing: r?.clock.rushing ?? false,
            beats: r ? BEATS.filter((b) => beatTimes(eff())[b] <= t) : [],
            sheep: r?.scripts.length ?? 0,
            free: r ? r.scripts.filter((s) => t >= s.freeAt).length : 0,
            cans: r?.plan.cans.length ?? 0,
            done: r?.done ?? false,
            asked: (r?.askAt ?? null) !== null,
            left: (r?.leftAt ?? null) !== null,
            acts,
            out,
            paper: r?.paper?.state() ?? null,
          };
        },
      };
    }
  });
}

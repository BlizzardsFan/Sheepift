// First-minute hints, without words. Two things to learn: draw a loop on the grass and let go
// (it cuts), then pick up a sheep with wool and shake it from side to side. Each hint shows how,
// over and over, until the player has done it once; then it is gone for good.
//
// The hints only show: they take no press, block nothing and wait while the player is busy (a
// press is going on, or was a moment ago). That they were learned is heard on the bus
// (grass:cut, sheep:shear); nothing else is changed in the systems they point at, apart from a
// little pop of the wool of the sheep being shown, through the sheep's own pop.
//
// Three looks, tune guide.kind (?variant=guide=a|b|c|off):
//   a  a paper hand: the scissors draw a loop on a patch of grass; the hand takes hold of a
//      sheep and shakes it
//   b  a dashed loop lies on the grass to be traced (it lights up as the player's line comes
//      near); a paper arrow pointing both ways sways over a sheep
//   c  things beckon by themselves: the edge of a patch of grass swells and a dashed loop
//      blinks on it; the wool of a sheep pops on the same beat and a small hand waves over it
import { meadowObstacles } from '../props/meadow-things';
import { buildGroundLine } from '../cut/line';
import { shake as popOf } from '../hud/juice';
import type { Ctx } from '../main';
import { pop, woolShare } from '../sheep/anim';
import { rulesHere } from '../levels/rules';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { Vector3 } from 'three';
import { backOut, powerOut } from '../hud/juice';
import { buildBand, buildGhostPiece } from './band';
import { buildGhostPuffs } from './puffs';
import { carriedPicture, createGuide, createLoopRounds, LESSONS, LEVEL1_LESSONS, loopAt, loopPoints, pairEnough, pickLoopSpot, pickSheep, sheepInLoop, smooth, span } from './logic';
import type { CarriedPicture, GuideTiming, Lesson } from './logic';
import { keepLevel } from '../game/saving';
import { buildGhostSheep, dragPose, dragRound } from './drag';
import type { DragTiming } from './drag';
import { createDragWatch } from '../market/drags';
import { buildPaperLayer } from './paper';
import type { Look } from './paper';
import { guideKindFrom, guidePxVariant, guideUnit, guideVariant, tutAsked, tutVariant } from './variant';
import { installFirstSteps } from './first';
import type { CardSpot } from './first';
import { titleWanted } from '../title/on';
import type { FlyTarget } from '../wool/sim';

export interface GuideDeps {
  sheep: SheepHandle;
  grab: GrabHandle;
  /** Where wool goes (the counter); the first level's shop cards as they show now. */
  goal?: { target(out: FlyTarget): FlyTarget };
  cards?: () => readonly CardSpot[];
}

/**
 * The window height the hints' sizes in pixels (tune guide.*Px, tut.*Px, and the few steps written
 * here) are set for: the 1280 x 720 itch frame. In any other window they are drawn guideUnit times
 * as big (./variant.ts), so they keep their share of the picture as the meadow does.
 */
export const GUIDE_HEIGHT = 720;

/** A solid line: a dash longer than any loop. */
const SOLID = 1e4;
/** Share of the picture across from the right / down from the top kept clear for the counter. */
const CORNER_W = 0.3;
const CORNER_H = 0.24;

export function installGuide(ctx: Ctx, { sheep, grab, goal, cards }: GuideDeps): void {
  // (which hints this level has, if any: src/levels/rules.ts)
  const lessons = rulesHere().guide;
  if (!lessons) return;
  const { scene, camera, renderer, tune, time, bus, press } = ctx;
  // Read when the page starts (the address does not change while it runs); from then on the
  // tune value decides, so the panel can switch it. A test page that names none has no hints
  // without changing tune (test pages keep every tune value at its default) until the panel
  // sets one.
  const named = guideVariant(window.location.search);
  if (named) tune.set('guide.kind', named);
  let forcedOff = !named && guideKindFrom(window.location.search) === 'off';
  tune.onChange((path) => {
    if (path === 'guide.kind') forcedOff = false;
  });
  // (The first level has no cutting: the shake, and later carrying a sheep to the stand.)
  const level1 = lessons === 'level1';
  // The first level's first steps (./first.ts) are its hints, unless the address names one of the
  // older kinds (?variant=guide=): with a new game from the title, or where ?tut=on asks for them;
  // not on a page opened straight into the level, and not once a saved game was put back.
  const firstSteps = level1 && !named;
  const tutNamed = firstSteps ? tutVariant(window.location.search) : null;
  if (tutNamed) tune.set('tut.kind', tutNamed);
  const tutPage = firstSteps && (tutAsked(window.location.search) || titleWanted());
  let restored = false;
  const tutOn = (): boolean => tutPage && !restored && tune.get('tut.kind') !== 'off';
  const kindNow = (): string => (firstSteps ? (tutOn() ? 'a' : 'off') : forcedOff ? 'off' : tune.get('guide.kind'));

  // (with the first steps the shake is theirs: what is left here is carrying a sheep to the stand)
  // (the house first: it can only be shown while a sheep has a heart and the house a place)
  const guide = createGuide(firstSteps ? ['pair', 'drag', 'feed'] : level1 ? LEVEL1_LESSONS : LESSONS);
  bus.on('grass:cut', () => guide.learn('loop', time.now));
  bus.on('sheep:shear', (e) => {
    // id -1: wool made by the developer tools, not by a hand
    if (e.id >= 0) guide.learn('shake', time.now);
  });

  // Carried to the stand once: learned. It is only shown once something has been bought.
  let bought = false;
  if (level1) bus.on('market:buy', () => (bought = true));
  // (in the saved game: what was learned, or shown once, is not shown again after "continue", src/game/saving.ts)
  const shownOnce = new Set<Lesson>();
  time.onTick(() => {
    if (guide.showing && guide.lesson) shownOnce.add(guide.lesson);
  });
  keepLevel({
    read: () => {
      // (one that is up now has been shown: it is kept as such too)
      if (guide.showing && guide.lesson) shownOnce.add(guide.lesson);
      return { seen: [...new Set([...guide.learned, ...shownOnce])].map((l) => `guide:${l}`).concat(bought ? ['guide:bought'] : [], first?.marks() ?? []) };
    },
    apply(saved) {
      restored = true;
      for (const mark of saved.seen) {
        if (mark === 'guide:bought') bought = true;
        else if (mark.startsWith('guide:')) guide.learn(mark.slice('guide:'.length) as Lesson, time.now);
      }
    },
  });
  const drags = level1
    ? createDragWatch(
        {
          held: () => grab.held,
          busy: grab.busy,
          owner: (id) => ctx.level1.stations.ownerOf(id)?.name ?? null,
          spot: (id) => sheep.sim.get(id) ?? null,
        },
        (d) => {
          // (each thing its own: only a sheep put on the stand learns the stand's hint; one carried
          // to the house or a cake learns that one's, not this)
          if (d.to.startsWith('stand')) guide.learn('drag', time.now);
          if (d.to.startsWith('house')) toHouse += 1;
          // (a lamb put on a cake by the hand once: learned)
          if (firstSteps && d.to.startsWith('cake')) guide.learn('feed', time.now);
        },
      )
    : null;
  /** The middle of the stand on the map and how high its seats are, or null while there is none. */
  const standSpot = (): { x: number; z: number; y: number } | null => {
    const stand = ctx.level1.stations.all.find((s) => s.name.startsWith('stand'));
    const block = stand?.blocks?.()[0];
    return stand && block ? { x: block.x, z: block.z, y: stand.top?.() ?? 0 } : null;
  };
  // The house: two sheep with a heart each, carried to it, have a lamb. Shown on a sheep the house
  // takes while it has a place; learned once a pair is in it and at least one of the two was put
  // there by the hand.
  /** Sheep let go into the house by the hand so far. */
  let toHouse = 0;
  const house = (): (typeof ctx.level1.stations.all)[number] | null => ctx.level1.stations.all.find((s) => s.name.startsWith('house')) ?? null;
  /** Its door: on the wall of the house the sheep walk up to (where they come to is out in front of it), low. */
  let doorWay: [number, number] = [0, 1];
  const houseSpot = (id: number | null = null): { x: number; z: number; y: number } | null => {
    const h = house();
    const block = h?.blocks?.()[0];
    if (!h || !block) return null;
    const front = id === null ? null : h.door(id);
    if (front) {
      const d = Math.hypot(front.x - block.x, front.z - block.z) || 1;
      doorWay = [(front.x - block.x) / d, (front.z - block.z) / d];
    }
    return { x: block.x + doorWay[0] * block.r, z: block.z + doorWay[1] * block.r, y: -0.25 };
  };
  // The cake: a lamb carried to it grows up. Shown on a lamb a cake takes while that cake has a
  // place; learned once the hand has put one there.
  /** The lamb it is shown on, and the cake it is carried to. */
  let feedId: number | null = null;
  let feedAt: { x: number; z: number; y: number } | null = null;
  const cakeFor = (id: number): { x: number; z: number; y: number } | null => {
    const s = sheep.sim.get(id);
    if (!s) return null;
    let best: { x: number; z: number; y: number } | null = null;
    let near = Infinity;
    for (const st of ctx.level1.stations.all) {
      if (!st.name.startsWith('cake') || !st.takes(id) || st.free() <= 0) continue;
      const plate = st.blocks?.()[0];
      if (!plate) continue;
      const d = Math.hypot(plate.x - s.x, plate.z - s.z);
      if (d < near) {
        near = d;
        best = { x: plate.x, z: plate.z, y: -0.1 };
      }
    }
    return best;
  };
  if (firstSteps) {
    bus.on('station:go', ({ station }) => {
      if (station.startsWith('house') && toHouse > 0) guide.learn('pair', time.now);
    });
  }

  // Only listening: nothing is stopped or changed on the way to the game.
  const canvas = renderer.domElement;
  let drawing: [number, number] | null = null;
  const groundUnder = (e: PointerEvent): [number, number] | null => {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    camera.updateMatrixWorld();
    const p = camera.position;
    const d = rayDir.set(nx, ny, 0.5).unproject(camera).sub(p);
    if (d.y >= -1e-6) return null;
    const t = -p.y / d.y;
    return [p.x + d.x * t, p.z + d.z * t];
  };
  const rayDir = camera.position.clone();
  window.addEventListener('pointerdown', (e) => {
    guide.touch(time.now);
    drawing = (e.buttons & 1) !== 0 ? groundUnder(e) : null;
  }, { passive: true, capture: true });
  window.addEventListener('pointermove', (e) => {
    drawing = (e.buttons & 1) !== 0 ? groundUnder(e) : null;
  }, { passive: true, capture: true });
  window.addEventListener('pointerup', () => {
    guide.touch(time.now);
    drawing = null;
  }, { passive: true, capture: true });

  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const ghostSheep = level1 ? buildGhostSheep(ctx) : null;
  const layer = buildPaperLayer(scene, camera, renderer, redraw, () => ({
    outline: tune.get('guide.outline'),
    outlineWidth: tune.get('guide.outlineWidth'),
    shade: tune.get('guide.shadeColor'),
    shadeBlur: tune.get('guide.shadeBlur'),
    brick: tune.get('guide.brick'),
  }), !level1);
  const tool = layer.picture(level1 ? 'hand-open' : 'scissors-open');
  const hand = layer.picture('hand-open');
  const arrow = layer.arrow(tune.get('guide.arrowColor'), tune.get('guide.inkColor'));
  const marks = layer.marks(tune.get('guide.inkColor'));
  // (with the first steps: carried sheep are the shop's own pictures of one, inked as the hand is, and the hand is the bigger one)
  const paperFull = firstSteps ? layer.sticker('ui/shop/sheep-full.webp', 256) : null;
  const paperHeart = firstSteps ? layer.sticker('ui/shop/heart.webp', 256) : null;
  const paperLamb = firstSteps ? layer.sticker('ui/shop/lamb.webp', 256) : null;
  const line = buildGroundLine(scene, 'guide line');
  const band = buildBand(scene);
  const ghost = buildGhostPiece(scene);
  const puffs = buildGhostPuffs(scene, tune);
  /** Hint pixels to CSS pixels (1 at 1280 x 720, smaller in a smaller window; ?variant=guidescale=px: always 1). */
  const fixedPx = guidePxVariant(window.location.search);
  const unit = (): number => (fixedPx ? 1 : guideUnit(layer.width, layer.height));
  /** The paper hand and scissors: a share of the pointer's own 32 px (at 1280 x 720). */
  const handPx = (): number => 32 * tune.get('guide.handScale') * unit();
  const camRight = new Vector3();
  const camUp = new Vector3();
  const camBack = new Vector3();

  const timing = (): GuideTiming => ({
    first: tune.get('guide.first'),
    idle: tune.get('guide.idle'),
    next: tune.get('guide.next'),
    fadeIn: tune.get('guide.fadeIn'),
    fadeOut: tune.get('guide.fadeOut'),
    yield: tune.get('guide.yield'),
  });

  const look = (x: number, y: number, size: number, turn: number, opacity: number): Look => ({
    x,
    y,
    size,
    turn,
    opacity,
    shadowX: tune.get('guide.shadowX') * unit(),
    shadowY: tune.get('guide.shadowY') * unit(),
    shadow: tune.get('guide.shadowOpacity'),
  });

  /** The picture's share across / down; null off screen. */
  const screenShare = (x: number, y: number, z: number): [number, number] | null => {
    const p = layer.toScreen(x, y, z);
    return p ? [p[0] / layer.width, p[1] / layer.height] : null;
  };

  // --- the sheep to show: one with wool, free, and well inside the picture
  let sheepId: number | null = null;
  /** The sheep carrying to the house is shown on. */
  let pairId: number | null = null;
  const sheepOk = (id: number): boolean => {
    const s = sheep.sim.get(id);
    if (!s || s.held || grab.busy(id)) return false;
    return woolShare(s, sheep.look) >= tune.get('guide.sheepWool');
  };
  const sheepInView = (id: number): number => {
    const s = sheep.sim.get(id)!;
    const p = screenShare(s.x, s.y + sheep.topOf(id), s.z);
    if (!p) return -Infinity;
    const [x, y] = p;
    if (x < 0.08 || x > 0.92 || y < 0.12 || y > 1 - tune.get('guide.bottom') - 0.04) return -Infinity;
    if (x > 1 - CORNER_W && y < CORNER_H) return -Infinity;
    return -Math.hypot(x - 0.5, y - 0.5);
  };
  /** The sheep with the most wool that can be shown (the full ones first), nearest the middle. */
  const chooseSheep = (): number | null =>
    pickSheep(
      sheep.sim.sheep
        .filter((s) => !s.held && !grab.busy(s.id))
        .map((s) => ({ id: s.id, wool: woolShare(s, sheep.look), view: sheepInView(s.id) })),
      tune.get('guide.sheepWool'),
    );

  // --- the patch of grass to show the loop on: picked again for every round, and a round that
  // a sheep walks into fades out and starts over somewhere else
  let spot: [number, number] | null = null;
  const rounds = createLoopRounds();
  const bodies: { x: number; z: number; r: number }[] = [];
  const sheepInSpot = (): boolean => {
    if (!spot) return false;
    bodies.length = 0;
    for (const s of sheep.sim.sheep) bodies.push({ x: s.x, z: s.z, r: sheep.widthOf(s.id) / 2 });
    return sheepInLoop(spot[0], spot[1], tune.get('guide.loopRadius'), tune.get('guide.sheepInside'), bodies);
  };
  /** One round of the loop hint, seconds ('a': scissors in, draw, hold, rest; 'c': three beckons). */
  const roundTime = (kind: string): number =>
    // ('b' lies there until a sheep walks in)
    kind === 'b' ? Infinity : kind === 'c' ? tune.get('guide.beckon') * 3 : tune.get('guide.approach') + tune.get('guide.draw') + tune.get('guide.hold') + tune.get('guide.gap');
  const chooseSpot = (): [number, number] | null =>
    pickLoopSpot(
      {
        gradeAt: (x, z) => ctx.grass.gradeAt(x, z),
        fullnessAt: (x, z) => ctx.grass.fullnessAt(x, z),
        toScreen: (x, z) => screenShare(x, 0, z),
        sheep: sheep.sim.sheep,
        things: meadowObstacles(tune),
        halfW: tune.get('world.width') / 2,
        halfD: tune.get('world.depth') / 2,
      },
      {
        radius: tune.get('guide.loopRadius'),
        sheepClear: tune.get('guide.sheepClear'),
        bottom: tune.get('guide.bottom'),
        cornerW: CORNER_W,
        cornerH: CORNER_H,
        minFull: tune.get('guide.minFull'),
        thingGap: tune.get('guide.thingGap'),
      },
    );

  // --- drawing
  const loopPts: [number, number][] = [];
  const standing = (): boolean => tune.get('grass.kind') !== 'paint';
  /**
   * The player's own line, as the cutting draws it (cut.*): dashed while drawing, solid once
   * closed; over standing grass guide.demoWidth times as wide with guide.demoRim of ink edge, so
   * it reads on grass in full sun too.
   */
  const lineAsCut = (closed: boolean, opacity: number): void => {
    const width = tune.get('cut.lineWidth') * (standing() ? tune.get('cut.overWidth') * tune.get('guide.demoWidth') : 1);
    const ink = standing() ? tune.get('cut.overColor') : tune.get('cut.lineColor');
    if (closed) line.style(width * tune.get('cut.closedWidth'), ink, opacity, SOLID, 0);
    else line.style(width, ink, opacity * tune.get('cut.lineOpacity'), tune.get('cut.dash'), tune.get('cut.gap'));
    line.cutStyle(tune.get('cut.cutColor'), 0);
    line.overGrass(standing() ? tune.get('guide.demoRim') : 0, tune.get('cut.lineColor'));
  };
  /** The hint's own dashed loop. */
  const lineAsHint = (opacity: number, widthScale = 1): void => {
    line.style(tune.get('guide.lineWidth') * widthScale, tune.get('guide.lineColor'), opacity, tune.get('guide.dash'), tune.get('guide.dashGap'));
    line.cutStyle(tune.get('guide.lineColor'), 0);
    line.overGrass(tune.get('guide.lineRim'), tune.get('guide.inkColor'));
  };

  let lastHalf = -1; // the last swing end that popped the wool
  let lastBeat = -1;
  let lit = 0; // 'b': how lit the dashed loop is by the player's line
  let run = 0; // 'b': how far its dashes have crept
  let warm = true;
  let shown: string = 'none';

  const hideAll = (): void => {
    tool.hide();
    hand.hide();
    marks.hide();
    arrow.hide();
    line.clear();
    band.hide();
    ghost.hide();
    puffs.hideAll();
    ghostSheep?.hide();
    hidePaper();
  };

  /** All but what the first steps draw with too (the paper sheep, the puffs). */
  const hideOwn = (): void => {
    tool.hide();
    hand.hide();
    marks.hide();
    arrow.hide();
    line.clear();
    band.hide();
    ghost.hide();
    ghostSheep?.hide();
    hidePaper();
  };

  /** One beckon: up fast, back with a small dip. 0 at the start, about 1 at its height. */
  const bump = (t: number): number => (t < 0 ? 0 : 2.3 * Math.exp(-6 * t) * Math.sin(9 * t));

  /** 'a', the loop: the scissors come in, draw a loop, let go, the loop shows closed, all fades. */
  const drawLoopA = (age: number, alpha: number, appear: { turn: number; scale: number }): void => {
    if (!spot) return hideAll();
    const [cx, cz] = spot;
    const R = tune.get('guide.loopRadius');
    const W = tune.get('guide.loopWobble');
    const approach = tune.get('guide.approach');
    const draw = tune.get('guide.draw');
    const hold = tune.get('guide.hold');
    const gap = tune.get('guide.gap');
    const period = approach + draw + hold + gap;
    const t = Math.min(age, period - 1e-6);
    const tDraw = t - approach;
    const tLet = tDraw - draw;
    const share = smooth(span(tDraw, 0, draw) * 0.92 + 0.04) * (tDraw > 0 ? 1 : 0);
    const startP = loopAt(cx, cz, R, W, 0);
    const start = layer.toScreen(startP[0], 0, startP[1]);
    if (!start) return hideAll();
    // the scissors: in from above right, round the loop, then they wait open and fade
    let at: [number, number] = start;
    let picture: 'scissors-open' | 'scissors-shut' = 'scissors-open';
    let env = 1;
    let turn = appear.turn;
    if (tDraw < 0) {
      const u = smooth(t / approach);
      at = [start[0] + (1 - u) * 46 * unit(), start[1] - (1 - u) * 40 * unit()];
      env = smooth(t / (approach * 0.7));
      // pressed just before the line starts
      if (t > approach * 0.8) picture = 'scissors-shut';
    } else {
      const turnShare = tLet < 0 ? share : 1;
      const p = loopAt(cx, cz, R, W, turnShare * 1.08);
      at = layer.toScreen(p[0], 0, p[1]) ?? start;
      if (tLet < 0) picture = 'scissors-shut';
      else {
        // let go: a little pop of the scissors, then they fade with the loop
        turn += popOf(tLet, 0.35, 0.25, 0, { turn: 0, scale: 1 }).turn;
        env = 1 - smooth(span(tLet, hold, hold + gap * 0.6));
      }
    }
    tool.setPicture(picture);
    const size = handPx() * appear.scale;
    tool.show(look(at[0], at[1], size, turn, alpha * env * tune.get('guide.handOpacity')));
    // the line behind the scissors
    if (tDraw <= 0) line.clear();
    else if (tLet < 0) {
      loopPoints(cx, cz, R, W, share, 64, loopPts);
      lineAsCut(false, alpha);
      line.set(loopPts);
      line.setRun(0);
      line.setFade(1);
    } else {
      loopPoints(cx, cz, R, W, 1, 64, loopPts);
      // let go: the loop shows closed (solid), as a real one that is cut
      lineAsCut(true, alpha * env * tune.get('guide.handOpacity'));
      line.set(loopPts);
      line.setFade(1);
    }
    // let go: the grass inside washes pale and the wash swells once; then that piece comes up
    // off the ground with a bounce (our pop) and its shadow under it: "this piece is cut"
    if (tLet >= 0) {
      const from = tune.get('guide.liftAt');
      const up = backOut(span(tLet, from, from + tune.get('guide.liftTime')), 2.2);
      // the wash first; as the piece comes up the place it came from shows soil (a hole)
      const hole = smooth(span(tLet, from, from + tune.get('guide.liftTime') * 0.5));
      const wash = tune.get('guide.wash') * alpha * env * (1 - hole);
      if (hole <= 0) band.show(cx, cz, R * (1 + 0.06 * bump(tLet)), 0.12, 0, W, tune.get('cut.previewColor'), wash);
      else band.show(cx, cz, R, 0.06, 0, W, tune.get('soil.color'), alpha * env * tune.get('guide.holeOpacity') * hole);
      const wob = popOf(tLet - from, tune.get('guide.popTime'), tune.get('guide.liftTurn'), tune.get('guide.liftSwell'));
      ghost.setColors(tune.get('guide.pieceColor'), tune.get('soil.color'), tune.get('guide.shadowColor'));
      ghost.show(cx, cz, R, W, tune.get('guide.liftHeight') * up, wob.turn, wob.scale, alpha * env * tune.get('guide.pieceOpacity') * Math.min(1, up * 4));
    } else {
      band.hide();
      ghost.hide();
    }
    puffs.hideAll();
    hand.hide();
    arrow.hide();
    marks.hide();
  };

  /** 'a', the sheep: the hand comes down on it, takes hold, shakes it from side to side, lets go. */
  const drawShakeA = (id: number, age: number, alpha: number, appear: { turn: number; scale: number }): void => {
    const s = sheep.sim.get(id);
    const top = s ? layer.toScreen(s.x, s.y + sheep.topOf(id), s.z) : null;
    if (!s || !top) return hideAll();
    const reach = tune.get('guide.reach');
    const swings = Math.round(tune.get('guide.swings'));
    const swing = tune.get('guide.swing');
    const rest = tune.get('guide.rest');
    const grip = 0.16;
    const letGo = 0.25;
    const period = reach + grip + swings * swing + letGo + rest;
    const t = age % period;
    const tShake = t - reach - grip;
    const tLet = tShake - swings * swing;
    // held over its back, a little towards its tail: the head stays in sight
    const len = sheep.sizeOf(id)?.length ?? 1;
    const head = layer.toScreen(s.x + Math.sin(s.heading) * len * 0.5, s.y + sheep.topOf(id) * 0.6, s.z + Math.cos(s.heading) * len * 0.5);
    let x = top[0];
    let y = top[1] - 6 * unit();
    if (head) {
      const dx = top[0] - head[0];
      const dy = top[1] - head[1];
      const d = Math.hypot(dx, dy) || 1;
      const away = Math.min(handPx() * 0.3, d * 0.6);
      x += (dx / d) * away;
      y += (dy / d) * away;
    }
    let turn = appear.turn;
    let picture: 'hand-open' | 'hand-shut' = 'hand-open';
    let env = 1;
    let squash = 1;
    if (t < reach) {
      const u = smooth(t / reach);
      y -= (1 - u) * 44 * unit();
      env = smooth(t / (reach * 0.7));
    } else if (tShake < 0) {
      picture = 'hand-shut';
      squash = 1 - 0.1 * Math.sin(Math.PI * span(t - reach, 0, grip));
    } else if (tLet < 0) {
      picture = 'hand-shut';
      const u = tShake / swing;
      const side = Math.sin(u * Math.PI * 2);
      x += side * tune.get('guide.swingPx') * 0.5 * unit();
      y -= 8 * smooth(span(tShake, 0, swing * 0.5)) * unit();
      // leans into the way it moves
      turn -= Math.cos(u * Math.PI * 2) * tune.get('guide.swingTurn');
      // speed marks trail the hand, strongest in the middle of a swing
      const v = Math.cos(u * Math.PI * 2);
      const px = handPx();
      marks.show(look(x - Math.sign(v) * px * 0.75, y + px * 0.1, px * 0.42, 0, alpha * Math.abs(v) * 0.7 * tune.get('guide.handOpacity')));
      // the wool pops at each end of a swing
      const half = Math.floor(u * 2 + 0.5);
      if (half !== lastHalf && half >= 1) {
        lastHalf = half;
        const a = sheep.animOf(id);
        if (a) pop(a, sheep.look, tune.get('guide.woolPop'));
      }
    } else {
      lastHalf = -1;
      const u = smooth(span(tLet, 0, letGo));
      y -= (8 + u * 22) * unit();
      env = 1 - smooth(span(tLet, 0, letGo + rest * 0.5));
    }
    if (tShake < 0 || tLet >= 0) marks.hide();
    hand.setPicture(picture);
    hand.show(look(x, y, handPx() * appear.scale * squash, turn, alpha * env * tune.get('guide.handOpacity')));
    // wool comes off: at each end of a swing one or two puffs jump off the sheep and drift a
    // little way towards the counter, then fade (only drawn; nothing is counted)
    camera.matrixWorld.extractBasis(camRight, camUp, camBack);
    const life = tune.get('guide.puffLife');
    const dist = tune.get('guide.puffDistance');
    const r0 = tune.get('wool.radius') * tune.get('guide.puffSize');
    let n = 0;
    for (let k = 1; k <= swings * 2 && n < puffs.count; k++) {
      const age = tShake - swing * (0.25 + 0.5 * (k - 1));
      if (!(age >= 0 && age < life)) continue;
      for (let j = 0; j < 1 + (k % 2) && n < puffs.count; j++) {
        const seed = Math.sin(k * 12.9898 + j * 78.233) * 43758.5453;
        const rnd = seed - Math.floor(seed);
        const u = age / life;
        const go = powerOut(u, 2.5) * dist;
        const side = (rnd - 0.5) * 0.9 + (j - 0.5) * 0.5;
        // off the flank on the counter's side, clear of the hand on its back
        const off = len * 0.45 + 0.15 * j;
        const px = s.x + camRight.x * off + (camRight.x * (0.75 + side * 0.3) + camUp.x * (0.6 - side * 0.3)) * go;
        const py = s.y + sheep.topOf(id) * 0.55 + (camRight.y * 0.75 + camUp.y * 0.6) * go + 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.4));
        const pz = s.z + camRight.z * off + (camRight.z * (0.75 + side * 0.3) + camUp.z * (0.6 - side * 0.3)) * go;
        const grow = backOut(Math.min(1, age / 0.12), 2.5);
        const fade = 1 - smooth(span(u, 0.45, 1));
        puffs.set(n++, px, py, pz, r0 * (0.4 + 0.6 * grow) * (1 - 0.25 * u) * (0.8 + 0.4 * rnd), rnd * 6 + u * 2, alpha * tune.get('guide.puffOpacity') * fade);
      }
    }
    for (; n < puffs.count; n++) puffs.set(n, 0, 0, 0, 0, 0, 0);
    tool.hide();
    arrow.hide();
    line.clear();
    band.hide();
    ghost.hide();
  };

  /** 'b', the loop: a dashed loop lies on the grass to be traced, lit as the player's line nears it. */
  const drawLoopB = (dt: number, alpha: number, appear: { turn: number; scale: number }): void => {
    if (!spot) return hideAll();
    const [cx, cz] = spot;
    const R = tune.get('guide.loopRadius');
    const W = tune.get('guide.loopWobble');
    let near = 0;
    if (drawing) {
      const d = Math.abs(Math.hypot(drawing[0] - cx, drawing[1] - cz) - R);
      near = 1 - smooth(d / tune.get('guide.litNear'));
    }
    lit += (near - lit) * (1 - Math.exp(-12 * dt));
    run += dt * tune.get('guide.crawl');
    loopPoints(cx, cz, R * appear.scale, W, 1, 72, loopPts);
    const opacity = tune.get('guide.lineOpacity') + (tune.get('guide.litOpacity') - tune.get('guide.lineOpacity')) * lit;
    lineAsHint(alpha * opacity, 1 + 0.35 * lit);
    line.set(loopPts, true);
    line.setRun(run);
    line.setFade(1);
    tool.hide();
    hand.hide();
    marks.hide();
    arrow.hide();
    band.hide();
    ghost.hide();
    puffs.hideAll();
  };

  /** 'b', the sheep: a paper arrow pointing left and right sways over it. */
  const drawShakeB = (id: number, age: number, alpha: number, appear: { turn: number; scale: number }): void => {
    const s = sheep.sim.get(id);
    const top = s ? layer.toScreen(s.x, s.y + sheep.topOf(id), s.z) : null;
    if (!s || !top) return hideAll();
    const size = tune.get('guide.arrowPx') * unit() * appear.scale;
    const phase = age * tune.get('guide.arrowRate') * Math.PI * 2;
    const x = top[0] + Math.sin(phase) * tune.get('guide.arrowSway') * unit();
    const y = top[1] - 16 * unit() - size * 0.25;
    arrow.setColors(tune.get('guide.arrowColor'), tune.get('guide.inkColor'));
    arrow.show(look(x, y, size, appear.turn - Math.cos(phase) * 0.12, alpha));
    tool.hide();
    hand.hide();
    marks.hide();
    line.clear();
    band.hide();
    ghost.hide();
    puffs.hideAll();
  };

  /** 'c', the loop: the edge of the patch swells on a beat, and a dashed loop blinks on it. */
  const drawLoopC = (age: number, alpha: number, appear: { turn: number; scale: number }): void => {
    if (!spot) return hideAll();
    const [cx, cz] = spot;
    const R = tune.get('guide.loopRadius') * appear.scale;
    const W = tune.get('guide.loopWobble');
    const beat = tune.get('guide.beckon');
    const b = bump(age % beat);
    band.show(cx, cz, R + tune.get('guide.beckonSwell') * b, tune.get('guide.bandWidth'), alpha * tune.get('guide.bandOpacity') * (0.45 + 0.55 * Math.max(0, b)), W, tune.get('guide.lineColor'));
    const blink = 0.5 + 0.5 * Math.cos(((age % beat) / beat) * Math.PI * 2);
    loopPoints(cx, cz, R, W, 1, 72, loopPts);
    lineAsHint(alpha * tune.get('guide.lineOpacity') * (0.25 + 0.75 * blink));
    line.set(loopPts, true);
    line.setRun(0);
    line.setFade(1);
    tool.hide();
    hand.hide();
    marks.hide();
    arrow.hide();
    ghost.hide();
    puffs.hideAll();
  };

  /** 'c', the sheep: its wool pops on a beat and a small hand waves over it. */
  const drawShakeC = (id: number, age: number, alpha: number, appear: { turn: number; scale: number }): void => {
    const s = sheep.sim.get(id);
    const top = s ? layer.toScreen(s.x, s.y + sheep.topOf(id), s.z) : null;
    if (!s || !top) return hideAll();
    const beat = tune.get('guide.beckon');
    const n = Math.floor(age / beat);
    if (n !== lastBeat && alpha > 0.5) {
      lastBeat = n;
      const a = sheep.animOf(id);
      if (a) pop(a, sheep.look, tune.get('guide.woolPop') * 1.6);
    }
    const phase = age * 1.6 * Math.PI * 2;
    const size = tune.get('guide.smallPx') * unit() * appear.scale;
    hand.setPicture('hand-open');
    hand.show(look(top[0] + Math.sin(phase) * 9 * unit(), top[1] - 14 * unit() - size * 0.35, size, appear.turn - Math.sin(phase) * 0.3, alpha * tune.get('guide.handOpacity')));
    tool.hide();
    arrow.hide();
    marks.hide();
    line.clear();
    band.hide();
    ghost.hide();
    puffs.hideAll();
  };

  const dragTiming = (): DragTiming => ({
    reach: tune.get('guide.reach'),
    grip: tune.get('guide.dragGrip'),
    carry: tune.get('guide.dragCarry'),
    letGo: tune.get('guide.dragLetGo'),
    rest: tune.get('guide.rest'),
  });
  /**
   * The drag: the hand takes a sheep, carries it over to the stand (or, `what` 'house', one with a
   * heart to the house; 'cake', a lamb to a cake) in an arc and lets go.
   */
  let gripped = false;
  /** The picture of a sheep in the paper hand now, or null (for tests). */
  let carried: CarriedPicture | null = null;
  const hidePaper = (): void => {
    carried = null;
    paperFull?.hide();
    paperHeart?.hide();
    paperLamb?.hide();
  };
  const drawDrag = (id: number, age: number, alpha: number, appear: { turn: number; scale: number }, to: { x: number; z: number; y: number } | null, what: 'stand' | 'house' | 'cake' = 'stand'): void => {
    const toHouse = what === 'house';
    const s = sheep.sim.get(id);
    const a = s ? layer.toScreen(s.x, s.y + sheep.topOf(id) * 0.8, s.z) : null;
    const b = to ? layer.toScreen(to.x, to.y + 0.6, to.z) : null;
    if (!s || !a || !b || !ghostSheep) return hideAll();
    const d = dragTiming();
    const p = dragPose(age % dragRound(d), d);
    const px = firstSteps ? 32 * tune.get('tut.hand') * unit() : handPx();
    const arc = tune.get('guide.dragArc') * unit() + 0.12 * Math.hypot(b[0] - a[0], b[1] - a[1]);
    const x = a[0] + (b[0] - a[0]) * p.along;
    const y = a[1] + (b[1] - a[1]) * p.along - arc * p.up;
    const left = b[0] < a[0];
    const lean = p.shut ? (left ? 1 : -1) * tune.get('guide.swingTurn') * 0.5 * Math.sin(Math.PI * p.along) : 0;
    hand.setPicture(p.shut ? 'hand-shut' : 'hand-open');
    hand.show(look(x, y - 4 * unit(), px * appear.scale, appear.turn + lean, alpha * p.hand * tune.get('guide.handOpacity')));
    // (into the house it goes in at the door: smaller as it comes down)
    // (a lamb is a smaller one, but not so small that the hand hides it)
    const lamb = what === 'cake';
    const size = (firstSteps ? tune.get('tut.sheepPx') : tune.get('guide.dragSheep')) * unit() * (toHouse ? 1 - 0.5 * smooth(p.fall) : lamb ? 0.9 : 1);
    // it hangs from the hand by its back (a lamb lower, held by the back of its neck, its head out
    // in front of the hand); let go, it comes down on the seat and the hand stays up
    const hang = size * (lamb ? 0.42 : 0.3);
    const ahead = lamb ? (left ? -1 : 1) * size * 0.14 : 0;
    const sheepY = p.along >= 1 ? b[1] + hang + size * 0.12 * p.fall : y + hang;
    const shown = alpha * p.sheep * tune.get('guide.dragOpacity');
    // (always the one sheep in full wool, whatever wool the sheep it is shown on has left: the
    // picture is of what to do, and a bare one in the hand read as another animal)
    const paper = what === 'cake' ? paperLamb : paperFull;
    carried = paper ? carriedPicture(what) : null;
    if (paper) {
      (paper === paperFull ? paperLamb : paperFull)?.hide();
      const tall = 1 + p.squash;
      paper.shape((left ? -1 : 1) / Math.sqrt(tall), tall);
      paper.show(look(x + ahead, sheepY, size, -lean * 1.3, shown));
      // the heart it has, over its head
      if (toHouse && paperHeart) paperHeart.show(look(x + (left ? -1 : 1) * size * 0.3, sheepY - size * 0.5 - 3 * unit() * Math.sin(age * 5), size * 0.3, 0.1 * Math.sin(age * 5), shown));
      else paperHeart?.hide();
      ghostSheep.hide();
    } else ghostSheep.show(x, sheepY, size, p.squash, -lean * 1.3, shown, left);
    // the sheep it is shown on pops as it is taken
    if (p.gripped >= 0 && !gripped) {
      const an = sheep.animOf(id);
      if (an) pop(an, sheep.look, tune.get('guide.woolPop'));
    }
    gripped = p.gripped >= 0;
    tool.hide();
    marks.hide();
    arrow.hide();
    line.clear();
    band.hide();
    ghost.hide();
    puffs.hideAll();
  };

  const first =
    firstSteps
      ? installFirstSteps(ctx, { sheep, grab, goal: goal ?? null, cards: cards ?? (() => []) }, { layer, look, handPx, unit, puffs, chooseSheep, sheepOk }, () => tune.get('tut.kind'))
      : null;

  let wasAlpha = 0;
  time.onTick((dt, now) => {
    layer.follow();
    drags?.step(dt);
    if (warm) {
      // Draw every piece once, unseen, so its shader is ready before the first hint shows.
      warm = false;
      const unseen = look(-1000, -1000, 1, 0, 0);
      tool.show(unseen);
      hand.show(unseen);
      arrow.show(unseen);
      marks.show(unseen);
      ghost.show(0, 0, 1, 0, 0.1, 0, 1, 0.0001);
      puffs.set(0, 0, -5, 0, 0.1, 0, 0.0001);
      band.show(0, 0, 1, 0.1, 0.0001, 0, '#ffffff');
      first?.warm();
      return;
    }
    first?.tick(dt, now, tutOn());
    const kind = kindNow();
    // (while one of the first steps shows, this one waits)
    const busy = press.busy || grab.held !== null || (first?.showing ?? false);
    if (sheepId !== null && !sheepOk(sheepId)) sheepId = null;
    if (sheepId === null || guide.alpha <= 0) sheepId = chooseSheep();
    // the house: a sheep it takes (grown, with a heart), free and in the picture, while it has a place
    if (firstSteps && !guide.learned.has('pair')) {
      const h = house();
      const fits = (id: number): boolean => !!h && h.takes(id) && !grab.busy(id) && !sheep.sim.get(id)?.held && ctx.level1.stations.ownerOf(id) === null && sheepInView(id) > -Infinity;
      // (only with two to carry: those the house would take, wherever they are, and those in it already)
      let onMeadow = 0;
      let inHouse = 0;
      if (h)
        for (const s of sheep.sim.sheep) {
          const owner = ctx.level1.stations.ownerOf(s.id);
          if (owner === h) inHouse++;
          else if (owner === null && h.takes(s.id)) onMeadow++;
        }
      const enough = pairEnough(onMeadow, inHouse);
      if (pairId !== null && (!enough || !fits(pairId))) pairId = null;
      if (h && enough && h.free() > 0 && (pairId === null || guide.alpha <= 0)) {
        let best = -Infinity;
        pairId = null;
        for (const s of sheep.sim.sheep) {
          if (!fits(s.id)) continue;
          const view = sheepInView(s.id);
          if (view > best) {
            best = view;
            pairId = s.id;
          }
        }
      }
      if (!h || h.free() <= 0) pairId = null;
    } else pairId = null;
    // a cake: a lamb one of them takes, free and in the picture
    if (firstSteps && !guide.learned.has('feed')) {
      const fits = (id: number): boolean => !grab.busy(id) && !sheep.sim.get(id)?.held && ctx.level1.stations.ownerOf(id) === null && sheepInView(id) > -Infinity && cakeFor(id) !== null;
      if (feedId !== null && !fits(feedId)) feedId = null;
      if (feedId === null || guide.alpha <= 0) {
        let best = -Infinity;
        feedId = null;
        for (const s of sheep.sim.sheep) {
          if (!fits(s.id)) continue;
          const view = sheepInView(s.id);
          if (view > best) {
            best = view;
            feedId = s.id;
          }
        }
      }
      feedAt = feedId === null ? null : cakeFor(feedId);
    } else {
      feedId = null;
      feedAt = null;
    }
    guide.step(dt, { now, busy, canShake: sheepId !== null, canDrag: bought && sheepId !== null && standSpot() !== null, canPair: pairId !== null && houseSpot(pairId) !== null, canFeed: feedId !== null && feedAt !== null, on: kind !== 'off' }, timing());
    const alpha = guide.alpha;
    // a new appearance: where to show it is picked now, and it pops in
    if (wasAlpha <= 0 && alpha > 0) {
      if (guide.lesson === 'loop') rounds.restart();
      lastHalf = -1;
      lastBeat = -1;
    }
    wasAlpha = alpha;
    if (alpha <= 0 || guide.lesson === null) {
      // (the first steps have the puffs then)
      if (first) hideOwn();
      else hideAll();
      shown = 'none';
      return;
    }
    const appear = popOf(guide.age, tune.get('guide.popTime'), tune.get('guide.popTurn'), tune.get('guide.popSwell'));
    const fade = smooth(alpha);
    shown = `${kind}:${guide.lesson}`;
    if (guide.lesson === 'loop') {
      if (rounds.step(dt, roundTime(kind), tune.get('guide.fadeOut'), sheepInSpot())) spot = chooseSpot();
      const shownFade = fade * rounds.fade;
      if (kind === 'b') drawLoopB(dt, shownFade, appear);
      else if (kind === 'c') drawLoopC(rounds.t, shownFade, appear);
      else drawLoopA(rounds.t, shownFade, appear);
    } else if (guide.lesson === 'pair') {
      if (pairId !== null) drawDrag(pairId, guide.age, fade, appear, houseSpot(pairId), 'house');
      else hideAll();
    } else if (guide.lesson === 'feed') {
      if (feedId !== null && feedAt) drawDrag(feedId, guide.age, fade, appear, feedAt, 'cake');
      else hideAll();
    } else if (guide.lesson === 'drag') {
      if (sheepId !== null) drawDrag(sheepId, guide.age, fade, appear, standSpot());
      else hideAll();
    } else if (sheepId !== null) {
      ghostSheep?.hide();
      if (kind === 'b') drawShakeB(sheepId, guide.age, fade, appear);
      else if (kind === 'c') drawShakeC(sheepId, guide.age, fade, appear);
      else drawShakeA(sheepId, guide.age, fade, appear);
    } else hideAll();
  });

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      state: () => ({
        guide: {
          kind: kindNow(),
          lesson: guide.lesson,
          showing: guide.showing,
          alpha: guide.alpha,
          learned: [...guide.learned],
          drawn: shown,
          spot,
          sheep: sheepId,
          pair: pairId,
          feed: feedId,
          carried,
          cake: feedAt,
          house: firstSteps ? houseSpot() : null,
          first: first?.state() ?? null,
          firstOn: tutOn(),
        },
      }),
    });
  });
}

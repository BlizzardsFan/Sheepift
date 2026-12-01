// Cutting grass: draw a loop on the ground, the top layer of grass inside it comes off as a
// piece that follows the pointer, and a click lays it down somewhere else (one layer more
// there). Escape or the right button puts it back where it came from.
//
//   idle  --press, drag-->  drawing  --release-->  held  --click-->  drop  -->  idle
//                              |  (Escape, not closed, too small, no grass: nothing happened)
//                              +--> idle         held --Escape / right button--> back --> idle
//                                                held --press, drag on (heldDrag)--> drawing
//                    (the piece is carried along; it flies back on its own once the line holds a
//                     loop, or is laid down where the hand lets go if it never did)
//
// Two ways to cut (tune cut.mode, ?variant=cut=):
//   'loop'  the line is only a line until it really closes - it crosses itself or comes back to
//           where it started - and then only that loop is cut; what was drawn before or after it
//           is not. A line let go of after it went most of the way round (a loop drawn in a
//           hurry that falls short) is closed with a straight stretch; while the button is still
//           down that stretch is shown dashed and the grass it would take lit up. Anything else
//           let go of before it closed takes nothing.
//   'mow'   whatever the pointer passes over is cut at once, a band of mowWidth, and on release
//           all of it comes off as one piece (mowing goes straight to held, without the snip).
//
// What lies where is decided by src/world/levels.ts alone; everything in here is the hand that
// moves it and what that looks like. A press on the canvas reaches this file only through
// ctx.press: priority 0 while the hand is empty (a sheep under the pointer goes first), 20
// while it holds a piece (then a press is the paste, or with heldDrag a new loop if it is
// dragged on).
import { Color, Vector3 } from 'three';
import type { ShaderMaterial } from 'three';
import type { Ctx } from '../main';
import type { Ground } from '../world/ground';
import { mulberry32 } from '../world/layout';
import { cellAt, LEVEL_UNIT } from '../world/levels';
import type { Piece } from '../world/levels';
import { sunDirection } from '../world/lights';
import { rasterize } from '../world/raster';
import type { Point } from '../world/raster';
import { installCursor } from './cursor';
import { buildFlecks } from './flecks';
import { buildGroundLine } from './line';
import { buildLoopMask } from './loop-mask';
import { clamp01, easeIn, easeOut, stepSpring, wobble } from './motion';
import type { Spring } from './motion';
import { capsule, closeLoop, createLoopFinder, lineLength, smooth } from './path';
import type { LoopFinder } from './path';
import { buildPieceView } from './piece';
import { createPourLook } from './pour';
import type { PourLookParams } from './pour';
import { createStrokeLog, strokePoints } from './record';
import type { StrokeLog, StrokeReason, StrokeRecord } from './record';
import type { PressEnd } from '../input/press';
import { loopRules } from './rules';
import { createSeen, grassUnder } from './seen';
import type { Seen } from './seen';
import { createHarvest, createSwath } from './swath';

type Phase = 'idle' | 'drawing' | 'held' | 'drop' | 'back';

export function installCut(ctx: Ctx, ground: Ground): void {
  const { tune, time, camera, renderer, bus, press, scene } = ctx;
  const canvas = renderer.domElement;
  const view = buildPieceView(ctx, ground);
  ground.dressPiece?.(view);
  const line = buildGroundLine(scene, 'cut line');
  // (named 'closing' from when it closed the loop back to its start; now it shows the whole
  // line, faint, under a loop that has closed)
  const closing = buildGroundLine(scene, 'cut line closing');
  const ring = buildGroundLine(scene, 'cut line start');
  // the straight stretch that letting go would close the line with
  const bridge = buildGroundLine(scene, 'cut line bridge');
  const mask = buildLoopMask(ground);
  const cursor = installCursor(canvas);
  const flecks = buildFlecks(scene, mulberry32((Math.round(tune.get('world.seed')) ^ 0x5eed) >>> 0));
  const overlay = ground.overlay;
  // grass a paste could not fit, lighting its way out (src/world/levels.ts pours it)
  const pourLook = createPourLook();
  let pourClock = 0;
  let pourLevel = 1;
  const pourParams = (): PourLookParams => ({
    glow: tune.get('cut.pourGlow'),
    trail: tune.get('cut.pourTrail'),
    trailWidth: tune.get('cut.pourTrailWidth'),
    rise: tune.get('cut.pourRise'),
    fade: tune.get('cut.pourFade'),
    fill: tune.get('cut.pourFill'),
    fillTime: tune.get('cut.pourFillTime'),
    fillMin: tune.get('cut.pourFillMin'),
  });

  let phase: Phase = 'idle';
  /** Seconds in the current phase. */
  let clock = 0;
  let stroke: Point[] = [];
  /** How the current stroke cuts (read when it starts). */
  let mode: 'loop' | 'mow' = 'loop';
  /** 'loop': finds the loop in the line as it is drawn. */
  let finder: LoopFinder | null = null;
  /** 'loop': the pointer itself, the end of the line between the points it keeps. */
  let tip: Point | null = null;
  /** 'loop': seconds since the loop washed is one that closed, or -1. */
  let closedFor = -1;
  /** 'loop': seconds since the loop washed is one letting go would close with a straight stretch, or -1. */
  let gapFor = -1;
  /** 'loop': the loop washed (what letting go cuts) and when it was on screen; see src/cut/seen.ts. */
  let seen: Seen | null = null;
  /** 'loop': seconds since the stroke started (the game's clock). */
  let strokeClock = 0;
  /** 'loop': the loop the wash is drawn for now. */
  let maskLoop: unknown = null;
  // 'mow': the band swept so far and the grass it took.
  let swath = createSwath(ground.grass.levels);
  let harvest = createHarvest(ground.grass.levels);
  let fleckDebt = 0;
  let held: Piece | null = null;
  /** The loop the piece in hand was cut along. */
  let heldLoop: readonly Point[] = [];

  // Where the pointer is, in page pixels; `seen` once it has moved over the page at all.
  const pointer = { x: 0, y: 0, seen: false };
  const track = (e: PointerEvent): void => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.seen = true;
  };
  window.addEventListener('pointermove', track);
  window.addEventListener('pointerdown', track, true);

  const near = new Vector3();
  /** The point at `height` above the ground that lies under a page position, or null (looking at the sky). */
  const under = (clientX: number, clientY: number, height = 0): Point | null => {
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    near.set(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2, 0.5).unproject(camera);
    const dx = near.x - camera.position.x;
    const dy = near.y - camera.position.y;
    const dz = near.z - camera.position.z;
    if (dy >= -1e-6) return null;
    const t = (height - camera.position.y) / dy;
    return [camera.position.x + dx * t, camera.position.z + dz * t];
  };

  // ------------------------------------------------------------------------------------------
  // The line

  let lineFade = 0; // seconds left of the line fading out after a cut
  let snipping = -1; // seconds the scissors have run round the loop just cut, or -1
  let fadeTotal = 1; // ...out of this many
  let deny = -1; // seconds since a loop was refused, or -1
  let lineLen = 0;

  // Over grass that stands up (any grass.kind but the painted one) the line is drawn over the
  // blades, wider, light with a dark edge; on painted grass it lies on the ground as before.
  const standing = tune.get('grass.kind') !== 'paint';
  const lineWidth = (): number => tune.get('cut.lineWidth') * (standing ? tune.get('cut.overWidth') : 1);
  const lineInk = (): string => (standing ? tune.get('cut.overColor') : tune.get('cut.lineColor'));
  /** A dash so long that the line is solid. */
  const SOLID = 1e4;
  /** The line as it looks: 'open' while drawing, 'closed' once it holds a loop, 'mow' the path of the band. */
  const lineLook = (look: 'open' | 'closed' | 'mow'): void => {
    const width = lineWidth();
    if (look === 'open') line.style(width, lineInk(), tune.get('cut.lineOpacity'), tune.get('cut.dash'), tune.get('cut.gap'));
    else if (look === 'closed') line.style(width * tune.get('cut.closedWidth'), lineInk(), 1, SOLID, 0);
    else line.style(tune.get('cut.mowWidth') * tune.get('cut.mowLine'), lineInk(), tune.get('cut.mowLineOpacity'), SOLID, 0);
  };
  const styleLines = (): void => {
    const width = lineWidth();
    const ink = lineInk();
    const rim = standing ? tune.get('cut.overRim') : 0;
    lineLook(mode === 'mow' ? 'mow' : seen?.shown && seen.shown.loop.how !== 'gap' ? 'closed' : 'open');
    line.cutStyle(tune.get('cut.cutColor'), 1);
    // under a closed loop: the whole line as drawn, faint
    closing.style(width * 0.8, ink, tune.get('cut.tailOpacity'), tune.get('cut.dash') * 0.6, tune.get('cut.gap'));
    closing.cutStyle(tune.get('cut.cutColor'), 0);
    ring.style(tune.get('cut.startRing') * (standing ? tune.get('cut.overWidth') : 1), ink, 1, SOLID, 0);
    ring.cutStyle(tune.get('cut.cutColor'), 0);
    bridge.style(width * tune.get('cut.gapWidth'), ink, tune.get('cut.gapOpacity'), tune.get('cut.gapDash'), tune.get('cut.gapDash'));
    bridge.cutStyle(tune.get('cut.cutColor'), 0);
    bridge.overGrass(rim, tune.get('cut.lineColor'));
    line.overGrass(rim, tune.get('cut.lineColor'));
    closing.overGrass(rim, tune.get('cut.lineColor'));
    ring.overGrass(rim, tune.get('cut.lineColor'));
    // the faint line goes under the loop
    closing.mesh.renderOrder = line.mesh.renderOrder - 0.5;
    const tint = new Color(tune.get('cut.previewColor'));
    overlay.uLoopTint.value.set(tint.r, tint.g, tint.b, overlay.uLoopTint.value.w);
    const flash = new Color(tune.get('cut.glowColor'));
    overlay.uFlash.value.set(flash.r, flash.g, flash.b, overlay.uFlash.value.w);
  };
  styleLines();
  tune.onChange((path) => {
    if (path.startsWith('cut.')) styleLines();
  });

  const clearLine = (): void => {
    snipping = -1;
    line.clear();
    closing.clear();
    ring.clear();
    bridge.clear();
    mask.set(null);
    maskLoop = null;
    lineFade = 0;
    deny = -1;
    overlay.uLoopTint.value.w = 0;
  };

  /** The points of the line as drawn, ending at the pointer itself. */
  const drawn = (): Point[] => {
    const pts = finder ? finder.line.slice() : stroke.slice();
    const last = pts[pts.length - 1];
    if (tip && last && Math.hypot(tip[0] - last[0], tip[1] - last[1]) > 1e-4) pts.push(tip);
    return pts;
  };

  /** A ring round where the line started: `radius` metres. */
  const RING_POINTS = 40;
  const ringAt = (c: Point, radius: number): Point[] =>
    Array.from({ length: RING_POINTS }, (_, i) => {
      const a = (i / RING_POINTS) * Math.PI * 2;
      return [c[0] + radius * Math.cos(a), c[1] + radius * Math.sin(a)] as const;
    });

  /**
   * 'loop': the line as drawn so far. Until it holds a loop: just the line, and a ring at its
   * start that grows bolder as the pointer comes back to it. Once it holds one: the loop solid
   * (or, one letting go would close, the straight stretch that closes it dashed), the rest of the
   * line faint, and the grass it takes washed - the loop washed is what letting go cuts (seen.ts).
   */
  const drawStroke = (): void => {
    if (!finder || !seen) return;
    line.setCut(-1);
    line.setFade(1);
    line.setShake(0, 1, 0);
    const pts = drawn();
    seen.offer(finder.release(), strokeClock);
    const shown = seen.shown;
    // The line now holds a loop that letting go cuts: a piece carried along goes home.
    if (shown && held) flyBack();
    // the loop washed, or one that holds no grass worth taking (drawn, not washed)
    const loop = shown?.loop ?? seen.bare;
    const washing = shown?.loop ?? null;
    if (washing !== maskLoop) {
      mask.set(shown ? shown.outline : null);
      maskLoop = washing;
    }
    if (!shown) {
      closedFor = -1;
      gapFor = -1;
    } else if (shown.loop.how === 'gap') {
      closedFor = -1;
      if (gapFor < 0) gapFor = 0;
    } else {
      gapFor = -1;
      if (closedFor < 0) closedFor = 0;
    }
    if (loop?.how === 'gap') {
      // Not closed, but letting go now would close it: the line as drawn, and the straight
      // stretch that would close it dashed.
      lineLook('open');
      lineLen = line.set(smooth(pts, false, 1));
      closing.clear();
      ring.clear();
      bridge.setFade(1);
      bridge.set([loop.outline[loop.outline.length - 1], loop.outline[0]]);
      return;
    }
    bridge.clear();
    if (!loop) {
      lineLook('open');
      lineLen = line.set(smooth(pts, false, 1));
      closing.clear();
      const start = finder.line[0];
      const end = pts[pts.length - 1];
      const radius = finder.snapRadius;
      if (start && end && lineLength(pts) > radius) {
        const d = Math.hypot(end[0] - start[0], end[1] - start[1]);
        const hint = tune.get('cut.snapHint');
        const near = finder.away ? clamp01((hint * radius - d) / Math.max((hint - 1) * radius, 1e-3)) : 0;
        const small = tune.get('cut.startSize') / 2;
        ring.set(ringAt(start, small + Math.max(0, radius - small) * easeOut(near)), true);
        ring.setFade(tune.get('cut.startOpacity') + (1 - tune.get('cut.startOpacity')) * near);
      } else ring.clear();
      return;
    }
    ring.clear();
    lineLook('closed');
    lineLen = line.set(shown && shown.loop === loop ? shown.outline : closeLoop(loop.outline), true);
    closing.setCut(-1);
    closing.setFade(1);
    closing.set(smooth(pts, false, 1));
  };

  /** 'mow': the path of the band so far. */
  const drawPath = (): void => {
    line.setCut(-1);
    line.setFade(1);
    line.setShake(0, 1, 0);
    lineLook('mow');
    lineLen = line.set(smooth(stroke, false, 1));
  };

  /** Let the line go quietly over `seconds` (a stroke that took nothing it was not meant to). */
  const fadeLine = (seconds: number): void => {
    closing.clear();
    bridge.clear();
    mask.set(null);
    maskLoop = null;
    overlay.uLoopTint.value.w = 0;
    deny = -1;
    ring.clear();
    fadeTotal = Math.max(seconds, 1e-3);
    lineFade = fadeTotal;
  };

  // ------------------------------------------------------------------------------------------
  // The piece in hand

  const px: Spring = { x: 0, v: 0 };
  const pz: Spring = { x: 0, v: 0 };
  const py: Spring = { x: 0, v: 0 };
  let poke = 99; // seconds since the piece was last poked (lifted, refused, laid down)
  let pokeSize = 0;
  let pokeTurn = 0;
  let from = { x: 0, y: 0, z: 0 };
  let to = { x: 0, z: 0, dcol: 0, drow: 0 };
  let settle = -1; // seconds since the piece was laid down, or -1
  let flash = -1;

  const nudge = (size: number, turn: number): void => {
    poke = 0;
    pokeSize = size;
    pokeTurn = turn;
  };

  /** Where the piece shown, with its middle at (x, z) on the ground, throws its shadow when it is `y` up. */
  const shadeAt = (x: number, y: number, z: number, size: number): void => {
    const shown = held ?? flying?.piece ?? null;
    if (!shown || y <= 0) {
      overlay.uHeldShade.value = 0;
      return;
    }
    // (bigger the higher it is: a soft shadow spreads)
    size *= 1 + tune.get('cut.shadowGrow') * clamp01(y / Math.max(tune.get('cut.carryHeight'), 1e-3));
    const sun = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    const sx = x - (sun[0] / sun[1]) * y;
    const sz = z - (sun[2] / sun[1]) * y;
    const r = view.softRect;
    // ground -> the piece as it lay when cut -> uv of its blurred copy
    overlay.uHeldAt.value.set(
      1 / (size * r.z), 0, (-sx / size + shown.x - r.x) / r.z,
      0, 1 / (size * r.w), (-sz / size + shown.z - r.y) / r.w,
      0, 0, 1,
    );
    overlay.uHeldSoft.value = view.soft;
    overlay.uHeldShade.value = tune.get('cut.shadow') * clamp01(y / 0.25);
  };

  const place = (x: number, y: number, z: number, sizeX: number, sizeZ: number, tiltX: number, tiltZ: number, turn: number, tall = 1): void => {
    view.pivot.position.set(x, y + 0.02, z);
    view.pivot.rotation.set(tiltX, turn, tiltZ);
    view.pivot.scale.set(sizeX, tall, sizeZ);
    shadeAt(x, y, z, 0.5 * (sizeX + sizeZ));
    // its edge shows as soon as it is off the ground (at its own size however big the piece is shown)
    view.setEdge(clamp01(y / 0.08), Math.max(0.5 * (sizeX + sizeZ), 1e-3));
  };

  const drop = (): void => {
    held = null;
    view.hide();
    view.setEdge(0);
    overlay.uHeldShade.value = 0;
  };

  /** About how far the hole the piece in hand left reaches from its middle (m). */
  let heldRadius = 0;
  /** About how far a piece reaches from its middle: the radius of a disc spread as much (a sliver reaches further than its area says). */
  const reachOf = (piece: Piece): number => {
    const { cell } = ground.grass.levels;
    let sum = 0;
    let n = 0;
    for (let r = 0; r < piece.rows; r++) {
      for (let c = 0; c < piece.cols; c++) {
        if (piece.data[r * piece.cols + c] < LEVEL_UNIT / 2) continue;
        const dx = (piece.col + c + 0.5) * cell + ground.grass.levels.x0 - piece.x;
        const dz = (piece.row + r + 0.5) * cell + ground.grass.levels.z0 - piece.z;
        sum += dx * dx + dz * dz;
        n++;
      }
    }
    return n > 0 ? Math.max(Math.sqrt((2 * sum) / n), Math.sqrt(piece.area / Math.PI)) : Math.sqrt(piece.area / Math.PI);
  };
  /** How much bigger than itself the piece in hand is shown (a small one: see cut.minShow). */
  let heldShow = 1;
  const forward = new Vector3();
  /** Up the screen, along the ground (away from the camera). */
  const upScreen = (): Point => {
    camera.getWorldDirection(forward);
    const f = Math.hypot(forward.x, forward.z) || 1;
    return [forward.x / f, forward.z / f];
  };
  /**
   * A piece smaller than the hand that holds it is held by its near edge: its middle this far up
   * the screen from the pointer (ground metres), so the hand does not hide it. It lands there too.
   */
  const holdFrom = (): Point => {
    if (!held) return [0, 0];
    const hand = tune.get('cut.dodgeHand');
    const shown = heldRadius * heldShow * (1 + tune.get('cut.carrySize'));
    if (hand <= 0 || shown >= hand) return [0, 0];
    const k = (shown + 0.1 * hand) * clamp01((hand - shown) / (0.3 * hand));
    const [ux, uz] = upScreen();
    return [ux * k, uz * k];
  };
  const onScreen = new Vector3();
  const rimOnScreen = new Vector3();
  /**
   * Where the piece in hand is held relative to the pointer at `q` on the ground: off to the
   * side, and up the screen, while the pointer is near the hole it left, so that the hole shows.
   */
  const dodgeFrom = (q: Point): Point => {
    if (!held) return [0, 0];
    const dx = q[0] - held.x;
    const dz = q[1] - held.z;
    const d = Math.hypot(dx, dz);
    const shown = heldRadius * heldShow * (1 + tune.get('cut.carrySize'));
    const clear = tune.get('cut.dodge') * (heldRadius + shown);
    if (d >= clear) return [0, 0];
    const most = tune.get('cut.dodgeMax') * shown;
    // up the screen: away from the camera, along the ground
    const [fx, fz] = upScreen();
    // (near the middle of the hole the side is not clear yet: mostly up)
    const side = clamp01(d / Math.max(0.3 * heldRadius, 1e-3)) / Math.max(d, 1e-6);
    const offset = (up: number): [number, number, number] => {
      let ox = dx * side + fx * up;
      let oz = dz * side + fz * up;
      const o = Math.hypot(ox, oz) || 1;
      ox /= o;
      oz /= o;
      // how far along that way it has to be for the two to be clear (on a circle round the hole)
      const along = dx * ox + dz * oz;
      const across = dx * oz - dz * ox;
      const reach = Math.min(most, Math.max(0, Math.sqrt(Math.max(0, clear * clear - across * across)) - along));
      // how far past the edge of the screen it would be (0: inside), its own size included
      const height = tune.get('cut.carryHeight');
      onScreen.set(q[0] + ox * reach, height, q[1] + oz * reach).project(camera);
      rimOnScreen.set(q[0] + ox * reach + shown, height, q[1] + oz * reach).project(camera);
      const margin = 1 - Math.hypot(rimOnScreen.x - onScreen.x, rimOnScreen.y - onScreen.y) * 1.2;
      const out = Math.max(0, Math.abs(onScreen.x) - margin) + Math.max(0, Math.abs(onScreen.y) - margin);
      return [ox * reach, oz * reach, out];
    };
    const up = offset(tune.get('cut.dodgeUp'));
    if (up[2] <= 0) return [up[0], up[1]];
    const down = offset(-tune.get('cut.dodgeUp'));
    return down[2] < up[2] ? [down[0], down[1]] : [up[0], up[1]];
  };

  /** Snippets of grass jump up along a loop: in the colour of that level of grass, some paler. */
  const LEVELS = ['grass.level1', 'grass.level2', 'grass.level3', 'grass.level4'] as const;
  const snippetColors = (level: number): Color[] => {
    const base = new Color(tune.get(LEVELS[Math.min(LEVELS.length, Math.max(1, level)) - 1]));
    const pale = base.clone().lerp(new Color(tune.get('cut.glowColor')), 0.55);
    const deep = base.clone().multiplyScalar(0.62);
    return [base, pale, pale, deep];
  };
  const snippets = (loop: readonly Point[], cx: number, cz: number, level: number, share: number): void => {
    flecks.burst({
      from: loop,
      cx,
      cz,
      count: Math.round(tune.get('cut.snippets') * share),
      colors: snippetColors(level),
      out: tune.get('cut.snippetOut'),
      up: tune.get('cut.snippetUp'),
      size: tune.get('cut.snippetSize'),
      life: tune.get('cut.snippetLife'),
    });
  };

  // ------------------------------------------------------------------------------------------
  // What happens

  /** Why the last cut() took nothing. */
  let cutFailed: StrokeReason = 'no-grass';
  /** Take the grass inside the outline off the ground. False (nothing changed) if there is too little of it. */
  const cut = (outline: readonly Point[], minArea = tune.get('cut.minGrass')): boolean => {
    if (held) return false;
    landFlight();
    const levels = ground.grass.levels;
    const cover = rasterize(levels, outline);
    const piece = cover ? levels.cut(cover, minArea) : null;
    if (!piece) {
      cutFailed = cover && cover.data.some((v, i) => v >= LEVEL_UNIT / 2 && levels.valueAt(cover.col + (i % cover.cols), cover.row + Math.floor(i / cover.cols)) > 0) ? 'little-grass' : 'no-grass';
      return false;
    }
    takeUp(piece, outline);
    return true;
  };

  /** The ground colour under the grass of each level, as the grass that is drawn has it. */
  const UNDER = {
    cards: ['grassCards.base1', 'grassCards.base2', 'grassCards.base3', 'grassCards.base4'],
    tufts: ['grassTufts.under1', 'grassTufts.under2', 'grassTufts.under3', 'grassTufts.under4'],
    blades: ['grassBlades.base1', 'grassBlades.base2', 'grassBlades.base3', 'grassBlades.base4'],
  } as const;
  const underOf = (level: number): string => {
    const i = Math.min(4, Math.max(1, level)) - 1;
    const kind = tune.get('grass.kind');
    if (kind === 'blades') return tune.get(UNDER.blades[i]);
    return kind === 'cards' ? tune.get(UNDER.cards[i]) : kind === 'tufts' ? tune.get(UNDER.tufts[i]) : tune.get(LEVELS[i]);
  };
  /** The highest level of grass a piece holds. */
  const topOf = (piece: Piece): number => {
    let top = 0;
    for (let i = 0; i < piece.data.length; i++) if (piece.data[i] >= LEVEL_UNIT / 2) top = Math.max(top, piece.before[i]);
    return Math.round(top / LEVEL_UNIT);
  };

  /** A piece that has come off the ground is the one in hand (`outline`: the line it was cut along). */
  const takeUp = (piece: Piece, outline: readonly Point[]): void => {
    const levels = ground.grass.levels;
    view.setInner(underOf(topOf(piece)));
    held = piece;
    heldLoop = outline;
    heldRadius = reachOf(piece);
    heldShow = piece.area > 0 && piece.area < tune.get('cut.minShow') ? Math.min(tune.get('cut.minShowMax'), Math.sqrt(tune.get('cut.minShow') / piece.area)) : 1;
    settle = -1;
    flash = -1;
    pourLook.stop();
    overlay.uFlash.value.w = 0;
    view.show(piece, levels);
    px.x = piece.x;
    pz.x = piece.z;
    px.v = pz.v = py.x = py.v = 0;
    place(piece.x, 0, piece.z, 1, 1, 0, 0, 0);
    bus.emit('grass:cut', { x: piece.x, z: piece.z, area: piece.area });
  };

  /**
   * 'mow': the band runs on from the end of the path to `q`; whatever grass it passes over that
   * it has not taken yet comes off now, and snippets jump up to either side.
   */
  const mowTo = (q: Point): void => {
    const levels = ground.grass.levels;
    const from = stroke[stroke.length - 1];
    stroke.push(q);
    const half = tune.get('cut.mowWidth') / 2;
    const cover = rasterize(levels, capsule(from, q, half), 1);
    const fresh = cover ? swath.sweep(cover) : null;
    if (!fresh) return;
    const level = levels.levelAt(q[0], q[1]);
    const piece = levels.cut(fresh, 0);
    if (!piece) return;
    harvest.add(piece);
    fleckDebt += piece.area * tune.get('cut.mowSnippets');
    const count = Math.floor(fleckDebt);
    if (count <= 0) return;
    fleckDebt -= count;
    const dx = q[0] - from[0];
    const dz = q[1] - from[1];
    const d = Math.hypot(dx, dz) || 1;
    const sx = (-dz / d) * half;
    const sz = (dx / d) * half;
    // thrown out to both sides of the band, as a mower throws its clippings
    flecks.burst({
      from: [
        [q[0] + sx, q[1] + sz],
        [q[0] - sx, q[1] - sz],
      ],
      cx: q[0],
      cz: q[1],
      count,
      colors: snippetColors(Math.max(1, level)),
      out: tune.get('cut.snippetOut') * 0.6,
      up: tune.get('cut.snippetUp') * 0.7,
      size: tune.get('cut.snippetSize') * 0.85,
      life: tune.get('cut.snippetLife'),
    });
  };

  /** 'mow': the grass this stroke took goes back where it was (cancelled, or too little of it). */
  const unmow = (): boolean => {
    const piece = harvest.gather();
    harvest.clear();
    swath.clear();
    if (piece) ground.grass.levels.restore(piece);
    return piece !== null;
  };

  /** The scissors are through: the line fades. */
  const endSnip = (): void => {
    snipping = -1;
    line.setCut(lineLen + 0.01);
    fadeTotal = Math.max(tune.get('cut.lineFade'), 1e-3);
    lineFade = fadeTotal;
  };

  const lift = (): void => {
    phase = 'held';
    clock = 0;
    // Off the ground at once: the first frame already shows it moved - up, and aside, off the
    // hole it leaves.
    py.v = tune.get('cut.liftKick');
    if (held) {
      const q = pointer.seen ? under(pointer.x, pointer.y) : null;
      const [dx, dz] = dodgeFrom(q ?? [held.x, held.z]);
      const [hx, hz] = holdFrom();
      px.v = (dx + hx) * tune.get('cut.dodgeKick');
      pz.v = (dz + hz) * tune.get('cut.dodgeKick');
    }
    nudge(tune.get('cut.pop'), tune.get('cut.popTurn'));
    cursor.set('hold');
    if (held) snippets(heldLoop, held.x, held.z, topOf(held), 1);
  };

  /** How many cells the piece in hand has to move for its middle to lie at (x, z). */
  const cellsTo = (x: number, z: number): [number, number] => {
    const levels = ground.grass.levels;
    const [c0, r0] = cellAt(levels, held!.x, held!.z);
    const [c1, r1] = cellAt(levels, x, z);
    return [c1 - c0, r1 - r0];
  };

  /** The piece touches the ground (dcol, drow) cells from where it was cut: from now on it is part of it. */
  const land = (dcol: number, drow: number): boolean => {
    const piece = held;
    if (!piece) return false;
    const levels = ground.grass.levels;
    const done = levels.paste(piece, dcol, drow);
    if (!done) return false;
    const x = piece.x + dcol * levels.cell;
    const z = piece.z + drow * levels.cell;
    // The sheet stays for a moment, showing what the ground now shows, to be pressed flat and spring back.
    view.relook(piece, levels, dcol, drow);
    if (done.pour) {
      // What did not fit pours out: the piece is lit in the same mask as the grass reaching out of it.
      pourLook.start(levels, done.pour, piece, dcol, drow, pourParams());
      pourClock = 0;
      pourLevel = done.level;
      overlay.uFlashMask.value = pourLook.texture;
      overlay.uFlashGrid.value.copy(pourLook.grid);
    } else {
      pourLook.stop();
      overlay.uFlashMask.value = view.map;
      overlay.uFlashGrid.value.set(view.rect.x + dcol * levels.cell, view.rect.y + drow * levels.cell, 1 / view.rect.z, 1 / view.rect.w);
    }
    held = null;
    overlay.uHeldShade.value = 0;
    px.x = x;
    pz.x = z;
    settle = 0;
    flash = 0;
    phase = 'idle';
    clock = 0;
    cursor.set('open');
    const dx = dcol * levels.cell;
    const dz = drow * levels.cell;
    snippets(heldLoop.map(([lx, lz]) => [lx + dx, lz + dz] as const), x, z, done.level, tune.get('cut.snippetsPaste'));
    // the flash is the grass's own colour, paler
    const lit = new Color(tune.get(LEVELS[Math.min(LEVELS.length, Math.max(1, done.level)) - 1])).lerp(new Color('#ffffff'), tune.get('cut.flashLift'));
    overlay.uFlash.value.set(lit.r, lit.g, lit.b, 0);
    bus.emit('grass:paste', { x, z, level: done.level });
    return true;
  };

  /** The piece goes back where it was cut, as if nothing had happened. */
  const putBack = (): void => {
    if (!held) return;
    ground.grass.levels.restore(held);
    drop();
    phase = 'idle';
    clock = 0;
    cursor.set('open');
    bus.emit('grass:cancel', {});
  };

  /**
   * The piece in hand flies back where it was cut on its own, while the hand goes on drawing
   * (heldDrag). It is part of the ground again once it is there, or at once if a cut comes first.
   */
  /** How big the piece in hand is drawn while a line is drawn with it (cut.drawCarry), eased. */
  let shrink = 1;
  /**
   * The line over the piece in hand (on painted grass it lies on the ground, under it) while it
   * is carried along a line; styleLines() puts it back.
   */
  const linesOver = (on: boolean): void => {
    if (standing || !on) return;
    for (const l of [line, closing, ring, bridge]) {
      l.mesh.renderOrder = 22;
      (l.mesh.material as ShaderMaterial).depthTest = false;
    }
  };
  let flying: { piece: Piece; loop: readonly Point[]; from: { x: number; y: number; z: number; size: number }; t: number } | null = null;
  const flyBack = (): void => {
    if (!held) return;
    flying = { piece: held, loop: heldLoop, from: { x: px.x, y: py.x, z: pz.x, size: view.pivot.scale.x }, t: 0 };
    held = null;
    overlay.uHeldShade.value = 0;
    cursor.set('open');
  };
  const landFlight = (): void => {
    if (!flying) return;
    const { piece, loop } = flying;
    ground.grass.levels.restore(piece);
    flying = null;
    if (!held) {
      view.hide();
      view.setEdge(0);
      overlay.uHeldShade.value = 0;
    }
    // back in its hole: a puff along the loop, as when it came off
    snippets(loop, piece.x, piece.z, topOf(piece), tune.get('cut.flySnippets'));
    bus.emit('grass:cancel', {});
  };

  const cancelHeld = (): void => {
    if (phase !== 'held') return;
    clearLine();
    from = { x: px.x, y: py.x, z: pz.x };
    phase = 'back';
    clock = 0;
  };

  /** A loop that takes nothing: the line shakes its head and fades. */
  const refuse = (): void => {
    closing.clear();
    mask.set(null);
    maskLoop = null;
    overlay.uLoopTint.value.w = 0;
    deny = 0;
    bus.emit('grass:cancel', {});
  };

  const finishMow = (): void => {
    const path = stroke;
    stroke = [];
    phase = 'idle';
    clock = 0;
    cursor.set('open');
    const piece = harvest.gather();
    harvest.clear();
    swath.clear();
    fadeLine(tune.get('cut.mowLineFade'));
    const length = lineLength(path);
    if (!piece) {
      logged()?.settle('none', { reason: length < tune.get('cut.minStroke') ? 'short' : 'no-grass', length, kept: path.length });
      return;
    }
    if (piece.area < tune.get('cut.mowMinArea') || held) {
      // A scrape too small to hold: it goes back, quietly.
      ground.grass.levels.restore(piece);
      logged()?.settle('none', { reason: 'mow-little', length, kept: path.length });
      return;
    }
    takeUp(piece, path.length >= 2 ? path : [[piece.x, piece.z]]);
    lift();
    logged()?.settle('cut', { area: round3(piece.area), length, kept: path.length });
  };

  /** `at`: where the hand let go, on the ground (null: off it). */
  const finishStroke = (at: Point | null): void => {
    // What was washed is what is cut; a stroke that never showed a wash is judged as it stands.
    const judged = finder?.release() ?? null;
    const pick = seen?.release(judged, strokeClock) ?? null;
    // A piece carried along while this line was drawn (heldDrag): if the line cuts, it goes home
    // now; if not, the press was the paste after all - where the hand lets go.
    if (held && pick) flyBack();
    const sight = seen?.ever ? { seen: true, seenAgo: Math.round((strokeClock - seen.seenAt) * 1000) } : { seen: false };
    seen = null;
    maskLoop = null;
    const length = finder ? round3(lineLength(finder.line)) : 0;
    tip = null;
    closedFor = -1;
    gapFor = -1;
    stroke = [];
    phase = 'idle';
    clock = 0;
    cursor.set('open');
    const kept = finder ? finder.line.length : 0;
    finder = null;
    if (held && !pick) {
      fadeLine(tune.get('cut.looseFade'));
      phase = 'held';
      cursor.set('hold');
      logged()?.settle('paste', { during: 'held', length, kept, ...sight });
      if (at) layDown(at);
      return;
    }
    // A press that never went anywhere is not a loop: no line, no fuss.
    if (length < tune.get('cut.minStroke') && !pick) {
      clearLine();
      logged()?.settle('none', { reason: 'short', length, kept, ...sight });
      return;
    }
    // A line that never closed takes nothing: it just fades away.
    if (!pick) {
      fadeLine(tune.get('cut.looseFade'));
      logged()?.settle('none', { reason: 'open', length, kept, ...sight });
      return;
    }
    const { loop, outline, took } = pick;
    // (a washed loop held minGrass when it was washed: it is cut whatever it holds now)
    if (!cut(outline, took === 'seen' ? 0 : tune.get('cut.minGrass'))) {
      refuse();
      logged()?.settle('none', { reason: cutFailed, how: loop.how, length, kept, took, ...sight });
      return;
    }
    logged()?.settle('cut', { how: loop.how, area: round3(held!.area), length, kept, took, ...sight });
    // The piece comes off at once; the scissors run round the loop meanwhile, only to be looked
    // at (under the piece: it is on the ground, the piece is up in the hand).
    closing.clear();
    bridge.clear();
    mask.set(null);
    overlay.uLoopTint.value.w = 0;
    lineLen = line.set(outline, true);
    line.setCut(0);
    line.mesh.renderOrder = Math.min(line.mesh.renderOrder, 19);
    snipping = 0;
    lift();
  };

  // ------------------------------------------------------------------------------------------
  // Presses

  /** Most points one line keeps; past that it stops growing (a minute of scribbling without letting go). */
  const MAX_STROKE = 3000;
  /** Every position the pointer reported since the last move event (the browser may bundle several). */
  const samples = (ev: PointerEvent): PointerEvent[] => {
    const all = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    return all.length > 0 ? all : [ev];
  };
  const snipCursor = (metres: number): void => {
    // The scissors open and shut as they go.
    cursor.set(Math.floor(metres / tune.get('cut.snipEvery')) % 2 === 0 ? 'open' : 'shut');
  };
  const round3 = (v: number): number => Math.round(v * 1000) / 1000;
  /** Where the press went (dev server and ?test=1 pages only; see src/cut/record.ts). */
  const logOn = (): boolean => import.meta.env.DEV || window.__game?.params.test === true;
  const strokeLog = createStrokeLog();
  /** The log, when it is on (checked when asked: window.__game comes after this file). */
  const logged = (): StrokeLog | null => (logOn() ? strokeLog : null);

  /** A stroke starts at `p` on the ground. */
  const startStroke = (p: Point): void => {
    clearLine();
    mode = tune.get('cut.mode');
    // (the line of the last cut was put under the piece in hand)
    styleLines();
    stroke = [p];
    phase = 'drawing';
    // (a piece carried along keeps its own time: its bob, its glow)
    if (!held) clock = 0;
    closedFor = -1;
    gapFor = -1;
    strokeClock = 0;
    maskLoop = null;
    if (mode === 'loop') {
      finder = createLoopFinder(loopRules(tune));
      finder.add(p);
      tip = p;
      const levels = ground.grass.levels;
      seen = createSeen(
        { minGrass: tune.get('cut.minGrass'), grow: tune.get('cut.seenGrow'), grace: tune.get('cut.seenGrace') },
        (outline) => grassUnder(levels, outline),
      );
    } else {
      finder = null;
      seen = null;
      tip = null;
      swath.clear();
      harvest.clear();
      fleckDebt = 0;
    }
  };

  /** 'loop': the line takes in `q` if it is far enough from its last point (or `always`). True if that closed a loop. */
  const addPoint = (q: Point, always = false): boolean => {
    if (!finder || finder.line.length >= MAX_STROKE) return false;
    const last = finder.line[finder.line.length - 1];
    const d = Math.hypot(q[0] - last[0], q[1] - last[1]);
    if (d < (always ? 1e-4 : tune.get('cut.minStep'))) return false;
    const had = finder.best !== null;
    if (!finder.add(q)) return false;
    // It has just closed: the scissors snap once.
    if (!had && finder.best && !held) cursor.set('shut');
    return true;
  };

  /** The pointer has moved on through these points of the ground. */
  const strokeTo = (points: readonly Point[]): void => {
    if (phase !== 'drawing' || points.length === 0) return;
    if (mode === 'mow') {
      const step = tune.get('cut.minStep');
      let moved = false;
      for (const q of points) {
        const last = stroke[stroke.length - 1];
        if (stroke.length >= MAX_STROKE || Math.hypot(q[0] - last[0], q[1] - last[1]) < step) continue;
        mowTo(q);
        moved = true;
      }
      if (moved) {
        drawPath();
        snipCursor(lineLength(stroke));
      }
      return;
    }
    if (!finder) return;
    for (const q of points) {
      tip = q;
      addPoint(q);
    }
    drawStroke();
    if (!finder.best && !held) snipCursor(lineLength(finder.line));
  };

  /** The button is let go of with the pointer at `q` (null: off the ground). */
  const endStroke = (q: Point | null): void => {
    if (phase !== 'drawing') return;
    if (mode === 'mow') {
      if (q) strokeTo([q]);
      finishMow();
      return;
    }
    // The line runs right up to where the hand let go: the last stretch counts however short
    // (it is drawn: the line ends at the pointer).
    const at = q ?? tip;
    if (tip) addPoint(tip, true);
    if (q) addPoint(q, true);
    finishStroke(at);
  };

  const cancelStroke = (why?: PressEnd): void => {
    if (phase !== 'drawing') return;
    if (mode === 'mow') unmow();
    stroke = [];
    finder = null;
    seen = null;
    tip = null;
    closedFor = -1;
    gapFor = -1;
    // (a piece carried along stays in hand)
    phase = held ? 'held' : 'idle';
    clearLine();
    cursor.set(held ? 'hold' : 'open');
    bus.emit('grass:cancel', {});
    logged()?.settle('none', { reason: 'cancel', ...(why ? { cancelBy: why.by, cancelEvent: { type: why.type, button: why.button, buttons: why.buttons, ms: why.ms } } : {}) });
  };

  /** Every position this move event stands for, on the ground. */
  const groundOf = (ev: PointerEvent): Point[] => {
    const out: Point[] = [];
    for (const e of samples(ev)) {
      const q = under(e.clientX, e.clientY);
      if (q) out.push(q);
    }
    return out;
  };

  press.register({
    priority: 0,
    claim(e) {
      if (phase !== 'idle') return null;
      const p = under(e.clientX, e.clientY);
      if (!p) return null;
      claimed = true;
      startStroke(p);
      logged()?.settle('none', { mode });
      return {
        move(ev) {
          strokeTo(groundOf(ev));
        },
        up(ev) {
          const q = under(ev.clientX, ev.clientY);
          // (a release read off a move with the button no longer held: the pointerup never came)
          const late = ev.type === 'pointermove' ? logged() : null;
          late?.up(ev, q);
          endStroke(ev.type === 'pointermove' ? null : q);
          late?.end();
        },
        note(what) {
          logged()?.ignore(what);
        },
        cancel(why) {
          cancelStroke(why);
        },
      };
    },
  });

  // The log: every press on the canvas, seen before the claimers (capture) and after (bubble).
  /** The ground (this file) took the press being logged. */
  let claimed = false;
  /** The phase when the press being logged went down. */
  let downPhase: Phase = 'idle';
  {
    const log = strokeLog;
    const mine = (e: PointerEvent): boolean => logOn() && e.target === canvas && e.isPrimary;
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!mine(e) || e.button !== 0) return;
        if (log.open) log.end();
        claimed = false;
        downPhase = phase;
        log.begin(e, under(e.clientX, e.clientY));
      },
      true,
    );
    window.addEventListener('pointerdown', (e) => {
      if (!mine(e) || e.button !== 0 || !log.open || claimed) return;
      // Not ours: a paste, swallowed while something ran, a sheep, or nobody.
      if (downPhase === 'held') log.settle('paste');
      else if (downPhase !== 'idle') log.settle('none', { reason: 'busy' });
      else log.settle('none', { reason: press.busy ? 'sheep' : 'missed' });
    });
    window.addEventListener(
      'pointermove',
      (e) => {
        if (log.open && e.isPrimary && logOn()) log.move(e, samples(e), under);
      },
      true,
    );
    window.addEventListener(
      'pointerup',
      (e) => {
        if (log.open && e.isPrimary) log.up(e, under(e.clientX, e.clientY));
      },
      true,
    );
    // after the press router: the stroke has been judged
    const file = (e: PointerEvent): void => {
      if (log.open && e.isPrimary) log.end('missed');
    };
    window.addEventListener('pointerup', file);
    window.addEventListener('keydown', (e) => {
      if (!logOn() || e.key.toLowerCase() !== 'l' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      const text = JSON.stringify(log.list());
      const fallback = (): void => {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback);
      else fallback();
      console.info(`copied the last ${log.list().length} strokes (${text.length} characters)`);
    });
  }

  /**
   * Draw a logged stroke (or a list of ground points) again, as if the pointer went that way and
   * let go at its last point; returns what came of it (as the log has it), or null if the hand
   * was busy. Needs the log (dev server, ?test=1).
   */
  const replay = (strokeOrPoints: StrokeRecord | readonly (readonly [number, number])[]): StrokeRecord | null => {
    const points = strokePoints(strokeOrPoints);
    const log = logged();
    if (!log || phase !== 'idle' || points.length === 0) return null;
    if (log.open) log.end();
    log.begin(new PointerEvent('pointerdown'), points[0]);
    startStroke(points[0]);
    log.settle('none', { mode });
    strokeTo(points.slice(1, -1));
    endStroke(points[points.length - 1]);
    log.end();
    return log.list().at(-1) ?? null;
  };


  /**
   * The piece in hand comes down where the pointer is at `p` on the ground: its middle there, or
   * where a piece held by its edge hangs (holdFrom). Nowhere to stick there: it shakes its head.
   */
  const layDown = (p: Point): void => {
    if (!held) return;
    const [hx, hz] = holdFrom();
    const [dcol, drow] = cellsTo(p[0] + hx, p[1] + hz);
    const levels = ground.grass.levels;
    if (levels.room(held, dcol, drow) <= 0) {
      // Nowhere to stick: the piece shakes its head and stays in hand.
      nudge(tune.get('cut.denySize'), tune.get('cut.denyTurn'));
      return;
    }
    from = { x: px.x, y: py.x, z: pz.x };
    to = { x: held.x + dcol * levels.cell, z: held.z + drow * levels.cell, dcol, drow };
    phase = 'drop';
    clock = 0;
  };

  // With a piece in hand every press is the paste, also on a sheep.
  const nothing = { move(): void {}, up(): void {}, cancel(): void {} };
  press.register({
    priority: 20,
    claim(e) {
      // A press while a piece is still coming down or flying back is not lost: that finishes at
      // once and the press goes on to whoever takes it (a new stroke, a sheep).
      if (phase === 'drop' && held) {
        if (!land(to.dcol, to.drow)) return nothing;
        return null;
      }
      if (phase === 'back' && held) {
        putBack();
        return null;
      }
      if (phase === 'drop' || phase === 'back') return nothing;
      if (phase !== 'held' || !held) return null;
      const p = under(e.clientX, e.clientY);
      if (!p) return nothing;
      if (!tune.get('cut.heldDrag')) {
        layDown(p);
        return nothing;
      }
      // heldDrag: let go where it went down, it is the paste there; dragged on far enough, it is a
      // new line from there (the whole way the pointer went, also before it was far enough), with
      // the piece carried along: once the line holds a loop it flies back where it was cut, and if
      // it never does, it is laid down where the hand lets go.
      let drawing = false;
      const trail: Point[] = [];
      const stillHeld = (): boolean => phase === 'held' && held !== null;
      return {
        move(ev) {
          if (drawing) {
            strokeTo(groundOf(ev));
            return;
          }
          if (!stillHeld()) return;
          const points = groundOf(ev);
          if (trail.length < MAX_STROKE) trail.push(...points);
          const dist = tune.get('cut.heldDragDist');
          if (!points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= dist)) return;
          drawing = true;
          startStroke(p);
          // (mowing takes grass at once: the piece goes home at once)
          if (mode === 'mow') flyBack();
          else linesOver(true);
          logged()?.settle('none', { mode, during: 'held' });
          strokeTo(trail);
        },
        up(ev) {
          if (drawing) endStroke(under(ev.clientX, ev.clientY));
          else if (stillHeld()) layDown(p);
        },
        note(what) {
          logged()?.ignore(what);
        },
        cancel(why) {
          if (drawing) cancelStroke(why);
        },
      };
    },
  });

  // (looked at before the key goes on: an Esc that puts the piece back says so, and is not for the menu too)
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || phase !== 'held') return;
      e.preventDefault();
      cancelHeld();
    },
    true,
  );
  canvas.addEventListener('contextmenu', (e) => {
    // The right button is "never mind" here, not the browser's menu.
    e.preventDefault();
    cancelHeld();
  });

  // ------------------------------------------------------------------------------------------
  // Every tick

  time.onTick((dt) => {
    logged()?.tick();
    clock += dt;
    poke += dt;
    flecks.step(dt, tune.get('cut.snippetFall'));

    // --- the line
    if (phase === 'drawing') {
      strokeClock += dt;
      if (closedFor >= 0) {
        // Closed: the grass inside lights up at once, a little more for a moment, then settles.
        closedFor += dt;
        const t = clamp01(closedFor / Math.max(tune.get('cut.closePulseTime'), 1e-3));
        overlay.uLoopTint.value.w = tune.get('cut.closedWash') + tune.get('cut.closePulse') * (1 - t) * (1 - t);
      } else if (gapFor >= 0) {
        // Would close on letting go: the grass inside lights up a little less, quickly.
        gapFor += dt;
        const t = clamp01(gapFor / Math.max(tune.get('cut.closePulseTime'), 1e-3));
        overlay.uLoopTint.value.w = tune.get('cut.closedWash') * tune.get('cut.gapWash') * easeOut(t);
      } else overlay.uLoopTint.value.w = 0;
      // the wash is on screen this frame
      if (overlay.uLoopTint.value.w > 0) seen?.frame(strokeClock);
    } else if (snipping >= 0) {
      snipping += dt;
      const t = clamp01(snipping / Math.max(tune.get('cut.snipTime'), 1e-3));
      line.setCut(lineLen * t + 0.01);
      if (t >= 1) endSnip();
    } else if (lineFade > 0) {
      lineFade -= dt;
      if (lineFade <= 0) clearLine();
      else line.setFade(easeOut(clamp01(lineFade / fadeTotal)));
    }
    if (deny >= 0) {
      deny += dt;
      const t = deny / Math.max(tune.get('cut.denyTime'), 1e-3);
      if (t >= 1) clearLine();
      else {
        line.setShake(tune.get('cut.denyShake') * (1 - t) * (1 - t), 0.9, deny * 46);
        line.setFade(1 - t * t);
      }
    }

    // --- the piece
    const w = wobble(poke, tune.get('cut.popTime'));
    const swell = 1 + pokeSize * w.swell;
    const turn = pokeTurn * w.turn;
    // (drawing with a piece in hand it is smaller, out of the way of the line)
    shrink += ((phase === 'drawing' ? tune.get('cut.drawCarry') : 1) - shrink) * Math.min(1, dt * 14);
    if ((phase === 'held' || phase === 'drawing') && held) {
      const height = tune.get('cut.carryHeight');
      stepSpring(py, height, tune.get('cut.liftFreq'), tune.get('cut.liftDamping'), dt);
      const bob = tune.get('cut.bob') * Math.sin(clock * tune.get('cut.bobRate') * Math.PI * 2) * clamp01(clock);
      // Under the pointer, at the height it is at now; with no pointer yet, over where it was cut.
      // Either way off to the side while the pointer is over the hole it left.
      const aim = pointer.seen ? under(pointer.x, pointer.y, Math.max(py.x, 0)) : null;
      const onGround = pointer.seen ? under(pointer.x, pointer.y) : null;
      const [dx, dz] = dodgeFrom(onGround ?? [held.x, held.z]);
      const [hx, hz] = holdFrom();
      const ox = dx + hx;
      const oz = dz + hz;
      stepSpring(px, (aim ? aim[0] : held.x) + ox, tune.get('cut.followFreq'), tune.get('cut.followDamping'), dt);
      stepSpring(pz, (aim ? aim[1] : held.z) + oz, tune.get('cut.followFreq'), tune.get('cut.followDamping'), dt);
      // It leans into the way it is carried, and swings a little.
      const lean = tune.get('cut.lean');
      const most = tune.get('cut.leanMax');
      const tiltZ = Math.max(-most, Math.min(most, px.v * lean));
      // (half as much towards and away from the camera: seen from above at a slant, that lean flattens the sheet)
      const tiltX = 0.5 * Math.max(-most, Math.min(most, -pz.v * lean));
      // Up in the hand it is a little bigger and a little lighter than the grass it floats over.
      const up = clamp01(py.x / Math.max(height, 1e-3));
      // (a small piece shown bigger, from the first frame: it is never smaller than it was)
      const show = 1 + (heldShow - 1) * clamp01(0.3 + up);
      const size = swell * show * shrink * (1 + tune.get('cut.carrySize') * up);
      view.setGlow(tune.get('cut.carryLight') * up + tune.get('cut.liftGlow') * (1 - clamp01(clock / 0.25)));
      place(px.x, Math.max(py.x, 0) + bob, pz.x, size, size, tiltX, tiltZ, turn - px.v * tune.get('cut.swing'), show);
    } else if (phase === 'drop' && held) {
      const t = clamp01(clock / Math.max(tune.get('cut.dropTime'), 1e-3));
      const k = easeIn(t);
      // Down along the line of sight: where it is over the ground and how high it is go together,
      // so on the screen it comes straight down onto the spot (moving over the ground first while
      // still high would throw it up the screen for a frame).
      px.x = from.x + (to.x - from.x) * k;
      pz.x = from.z + (to.z - from.z) * k;
      py.x = from.y * (1 - k);
      const show = 1 + (heldShow - 1) * (1 - k);
      // (shrink: laid down straight from drawing a line it was carried along, it grows back on the way)
      const size = show * shrink * (1 + tune.get('cut.carrySize') * (1 - k));
      view.setGlow(tune.get('cut.carryLight') * (1 - k));
      place(px.x, py.x, pz.x, size, size, 0, 0, 0, show);
      if (t >= 1) land(to.dcol, to.drow);
    } else if (phase === 'back' && held) {
      const t = clamp01(clock / Math.max(tune.get('cut.backTime'), 1e-3));
      const k = easeOut(t);
      px.x = from.x + (held.x - from.x) * k;
      pz.x = from.z + (held.z - from.z) * k;
      py.x = from.y * (1 - easeIn(t));
      const show = 1 + (heldShow - 1) * (1 - k);
      place(px.x, py.x, pz.x, show, show, 0, 0, 0, show);
      if (t >= 1) putBack();
    }

    if (flying) {
      // (as 'back', but on its own while the hand is drawing, slower and over an arc, so it is
      // seen going home)
      flying.t += dt;
      const t = clamp01(flying.t / Math.max(tune.get('cut.flyTime'), 1e-3));
      const k = easeOut(t);
      const f = flying.from;
      const size = f.size + (1 - f.size) * k;
      place(
        f.x + (flying.piece.x - f.x) * k,
        f.y * (1 - easeIn(t)) + tune.get('cut.flyArc') * Math.sin(Math.PI * t) * (1 - t),
        f.z + (flying.piece.z - f.z) * k,
        size,
        size,
        0,
        0,
        0,
        size,
      );
      if (t >= 1) landFlight();
    }

    // how lit the piece just laid down is
    let lit = 0;
    if (flash >= 0) {
      flash += dt;
      const t = flash / Math.max(tune.get('cut.flashTime'), 1e-3);
      // up quickly, then back down: the grass lights up, it is not painted over
      const rise = tune.get('cut.flashRise');
      const k = t < rise ? easeOut(t / Math.max(rise, 1e-3)) : (1 - (t - rise) / Math.max(1 - rise, 1e-3)) ** 2;
      lit = t >= 1 ? 0 : tune.get('cut.flash') * k;
      overlay.uFlash.value.w = lit;
      if (t >= 1) flash = -1;
    }
    if (pourLook.active) {
      // The mask carries how lit each spot is, the piece too.
      pourClock += dt;
      for (const patch of pourLook.frame(pourClock, lit)) {
        snippets(patch.outline, patch.x, patch.z, pourLevel, tune.get('cut.pourSnippets') * Math.min(1, Math.sqrt(patch.area)));
      }
      overlay.uFlash.value.w = pourLook.active ? 1 : 0;
    }
    // --- just laid down: pressed flat, springs back, lights up
    if (settle >= 0 && !held) {
      settle += dt;
      const total = tune.get('cut.settleTime');
      if (settle >= total) {
        settle = -1;
        view.hide();
      } else {
        const s = wobble(settle, total);
        const press = tune.get('cut.squash');
        // Wide and flat on the first frame, then it rings out.
        const size = 1 + press * (1 - settle / total) ** 3 * Math.cos(settle * 38);
        // The sheet lies over the ground's own flash for now, so it lights up the same way.
        view.setGlow(lit * tune.get('cut.settleGlow'));
        view.setAlpha(1 - clamp01((settle - 0.75 * total) / (0.25 * total)));
        view.setEdge(0);
        view.pivot.position.set(px.x, 0.02, pz.x);
        view.pivot.rotation.set(0, tune.get('cut.settleTurn') * s.turn, 0);
        view.pivot.scale.set(size, 1, size);
      }
    }
  });

  // The map was rebuilt under us (seed or size changed): whatever was in hand is gone with it.
  ground.grass.onReset(() => {
    flying = null;
    stroke = [];
    finder = null;
    seen = null;
    tip = null;
    closedFor = -1;
    gapFor = -1;
    swath = createSwath(ground.grass.levels);
    harvest = createHarvest(ground.grass.levels);
    drop();
    clearLine();
    phase = 'idle';
    settle = -1;
    flash = -1;
    pourLook.stop();
    overlay.uFlash.value.w = 0;
    cursor.set('open');
  });

  // ------------------------------------------------------------------------------------------
  // Tests and presets

  /** A loose round outline, for the presets. */
  const blob = (cx: number, cz: number, r: number, lobes: number): Point[] =>
    Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2;
      const rr = r * (1 + lobes * Math.sin(3 * a + cx) + 0.5 * lobes * Math.sin(7 * a + cz));
      return [cx + rr * Math.cos(a), cz + rr * Math.sin(a)];
    });

  /** Cut at once, no scissors: the piece is in hand when this returns. */
  const cutNow = (outline: readonly Point[]): boolean => {
    if (phase !== 'idle' || !cut(outline)) return false;
    clearLine();
    lift();
    return true;
  };

  /** Lay the piece in hand down at once with its middle at (x, z). */
  const pasteNow = (x: number, z: number): boolean => {
    if (!held || phase !== 'held') return false;
    clearLine();
    const [dcol, drow] = cellsTo(x, z);
    return land(dcol, drow);
  };

  /** ?dev=stack: three pieces cut from the meadow and laid on one spot, each smaller than the last. */
  const presetStack = (): void => {
    const at: [number, number] = [5, 0];
    for (const [x, z, r] of [
      [-5, 2, 2.3],
      [-2, -4, 1.6],
      [0, 4.5, 1.1],
    ]) {
      if (cutNow(blob(x, z, r, 0.18))) pasteNow(at[0], at[1]);
      at[0] += 0.45;
      at[1] += 0.25;
    }
    settle = -1;
    flash = -1;
    pourLook.stop();
    overlay.uFlash.value.w = 0;
    view.hide();
  };

  // The first frame draws the sheet and the lines once, empty: their shaders are built while the
  // page starts, not in the middle of the first cut (that was a third of a second's stall).
  view.pivot.visible = true;
  view.setAlpha(0);
  view.setEdge(1e-4);
  line.set([[0, 0], [0.01, 0]]);
  closing.set([[0, 0], [0.01, 0]]);
  ring.set([[0, 0], [0.01, 0]]);
  line.setFade(0);
  closing.setFade(0);
  ring.setFade(0);
  let warm = 2;
  time.onTick(() => {
    if (warm <= 0 || --warm > 0) return;
    if (!held) {
      view.hide();
      view.setEdge(0);
    }
    if (phase === 'idle') clearLine();
  });

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      cutAt: (points) => cutNow(points),
      pasteAt: (x, z) => pasteNow(x, z),
      ...(logOn() ? { strokes: () => strokeLog.list(), replayStroke: replay } : {}),
      state: () => ({
        grass: {
          areas: ground.grass.levels.areas(),
          holding: held !== null,
          phase,
          mode: tune.get('cut.mode'),
          closed: finder?.best != null,
          // letting go now cuts: the grass it takes is washed
          closes: seen?.shown != null,
          // what letting go now would cut along (ground points), and the line as it is drawn
          judged: seen?.shown ? seen.shown.outline : null,
          drawn: finder ? smooth(drawn(), false, 1) : null,
        },
      }),
    });
    const { dev } = window.__game.params;
    if (dev.has('stack')) presetStack();
    if (dev.has('piece')) cutNow(blob(-3, 1, 1.8, 0.15));
  });
}

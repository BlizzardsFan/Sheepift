// Grass as a painted ground plus sparse pictures of tufts (grass.kind 'cards').
//
// The ground shader paints the grass itself (./glsl.ts cardsGroundMain): colour by grade in big
// slow patches, grazed grass lighter, flat and stubbly with a soft rim, and an edge that thins
// out into the soil. On it stand tufts, each one quad facing the camera with a picture from
// public/grass/tufts.png. Where each tuft stands and what kind it is is fixed when it is planted
// (./logic.ts plant); the vertex shader reads the grass at its root once and decides whether it
// shows and how tall.
//
// What is kept up to date, and how much of it:
//   - a soft copy of where grass is (the field: blurred presence, near-a-cut, just-laid-down,
//     on-the-paper), worked out again only over the blocks that changed (a cut or a paste at
//     once, grass that spread by itself a few blocks a frame) and sent to the GPU as just those
//     rectangles;
//   - the list of tufts handed to the GPU: only those in blocks with grass in or next to them.
//     It is put together again only when a block gains its first grass or loses its last;
//     growing taller, grazing and spreading inside drawn blocks change nothing on the CPU.
import {
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RedFormat,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  UnsignedByteType,
  Vector2,
  Vector4,
} from 'three';
import type { Material, Texture } from 'three';
import type { Ctx } from '../../main';
import type { PieceView } from '../../cut/piece';
import type { Ground } from '../../world/ground';
import { uploadRects } from '../../world/grass';
import { BLOCK } from '../../world/levels';
import type { Piece, Rect } from '../../world/levels';
import { roundRectSdf } from '../../world/layout';
import { frontReach, readMapShape } from '../../world/params';
import { softLook } from '../../world/palette';
import { clearFresh, createSoftField, updateSoftField, updateSoftRegion } from '../tufts/field';
import { liftSmall } from './edge';
import type { FieldRect, SoftField } from '../tufts/field';
import { earthUniforms } from '../earth';
import { cardFragment, cardsGroundMain, cardsGroundPars, cardVertex, pieceBaseFragment, pieceBaseVertex } from './glsl';
import { createCardBlocks, plant, plantedIn, smoothstep } from './logic';
import { applyCarpet, carpetDefine } from './carpet';
import { applyBank, bankUniforms, standsOnBank } from '../bank';
import { applyGreenSoil, greenSoilUniforms } from './green-soil';
import type { CardBlocks, Planting } from './logic';

/** Where the picture of the tufts is: 4 columns (grades 1 .. 4) by 3 rows (small, middle, large), 256 px a cell. */
export const ATLAS_URL = 'grass/tufts.png';
/** Blocks of grass that spread by itself read into the field each frame. */
const GROWN_PER_FRAME = 3;
/** ... and while the meadow gets bigger all round (tune meadow.sized). */
const RING_PER_FRAME = 4;

export interface CardStats {
  /** Tufts planted on the paper. */
  planted: number;
  /** Tufts handed to the GPU now (in blocks with grass in or next to them). */
  drawn: number;
  /** How often that list was put together. */
  gathers: number;
  /** Field rectangles worked out again since the start, and their cells. */
  fieldUpdates: number;
  fieldCells: number;
}

export interface CardsOptions {
  /** false: the painted ground and the piece's ground only, no pictures of tufts (another grass stands on it). */
  tufts?: boolean;
}

/** What another grass drawn on the cards' ground shares with it. */
export interface CardsShared {
  stats: CardStats;
  /** The uniforms of the ground colour and the field (cardsCommon). */
  common: Record<string, { value: unknown }>;
  /** x = seconds since grass was last laid down (uFresh). */
  fresh: { value: Vector4 };
  /** What grazed grass on the ground is multiplied by at stubble (uCardStubbleLight, 1 = as painted). */
  stubbleLight: { value: number };
}

export function installCards(ctx: Ctx, ground: Ground, options: CardsOptions = {}): CardsShared {
  const tufts = options.tufts ?? true;
  const { scene, tune, time } = ctx;
  const g = (key: string): number => tune.get(`grassCards.${key}` as never) as number;
  const c = (key: string): string => tune.get(`grassCards.${key}` as never) as string;
  const stats: CardStats = { planted: 0, drawn: 0, gathers: 0, fieldUpdates: 0, fieldCells: 0 };

  // ------------------------------------------------------------------------------------------
  // Uniforms

  const fieldTex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  fieldTex.minFilter = LinearFilter;
  fieldTex.magFilter = LinearFilter;
  fieldTex.generateMipmaps = false;
  const fieldSource = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  const cutEdgeOff = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  cutEdgeOff.needsUpdate = true;

  const common = {
    uField: { value: fieldTex },
    uFieldGrid: { value: new Vector4() },
    uCardBase: { value: Array.from({ length: 5 }, () => new Color()) },
    uCardPatch: { value: new Vector4(1, 0, 1, 0) },
    uCardWarm: { value: new Color() },
    uCardMottle: { value: new Vector4(1, 0, 1, 0) },
    uCardStubble: { value: new Color() },
    uCardShort: { value: new Vector4(0, 0, 0, 1) },
    uCardGrazed: { value: new Vector4(0, 0, 1, 0) },
    uCardWobbleFull: { value: 1 },
    uCardRim: { value: new Vector4(0, 1, 0, 0) },
    uCardSoil: { value: new Color() },
    uCardEdge: { value: new Vector4() },
    uCardHole: { value: 1 },
    uCardBand: { value: new Vector2(0.03, 0) },
    uCardClump: { value: new Vector4(1, 0.5, 0, 0) },
    uCardWobble: { value: 0 },
    uCardBare: { value: new Vector4(0, 1, 0, 1) },
    uCardTint: { value: new Vector4(1, 0, 0, 0.2) },
    uCardTintHue: { value: new Vector4(0, 0, 1, 1) },
    uCardTintLight: { value: new Vector2(1, 1) },
    // The soft edge along a cut: off here (x = 0); the blade grass fills these in.
    uCutEdge: { value: cutEdgeOff as DataTexture },
    uCutEdgeGrid: { value: new Vector4(0, 0, 1, 1) },
    uCutEdgeOn: { value: new Vector4() },
    uCutEdgeShape: { value: new Vector4(0, 1, 1, 0) },
    uSeedShift: ground.seedShift,
  };
  const greenSoil = greenSoilUniforms();
  const groundUniforms = {
    ...common,
    uCardSpeck: { value: new Vector4(1, 0.3, 0, 0) },
    uCardStroke: { value: new Vector4(1, 0.1, 0.01, 0) },
    uCardStrokeTone: { value: new Vector2(1, 1) },
    uCardStub: { value: new Vector4(1, 0.1, 0.01, 0) },
    uCardStubTone: { value: new Vector2(1, 1) },
    uCardStubbleLight: { value: 1 },
    uLookSoil: { value: new Vector4() },
    uLookNear: { value: new Color(1, 1, 1) },
    uLookLift: { value: new Color(1, 1, 1) },
    ...greenSoil,
    ...earthUniforms,
    ...bankUniforms,
  };
  standsOnBank(ground.mesh.material as Material);
  ground.useSurface(cardsGroundPars, cardsGroundMain, groundUniforms, 'cards');

  const atlas: { value: Texture | null } = { value: null };
  const uniforms = {
    ...common,
    ...ground.grass.uniforms,
    ...ground.shade,
    ...ground.overlay,
    uCardSize: { value: [new Vector2(), new Vector2(), new Vector2()] },
    uCardTall: { value: new Vector4(1, 1, 1, 1) },
    uCardDensity: { value: [0, 0, 0, 0, 0] },
    uCardRule: { value: new Vector4() },
    uCardRule2: { value: new Vector4() },
    uCardLean: { value: new Vector4() },
    uCardWind: { value: new Vector4() },
    uFresh: { value: new Vector4(99, 1, 1, 0) },
    uCardOver: { value: new Vector4(1, 1, 0, 0) },
    uCardGather: { value: new Vector4(1, 1, 1, 0) },
    uCardArtLuma: { value: new Vector4(0.3, 0.3, 0.3, 0.3) },
    uCardTuftReach: { value: 1 },
    uTuftVary: { value: new Vector4() },
    uTuftTall: { value: new Vector4(0, 1, 3, 0) },
    uCardHue: { value: new Vector4(0, 1, 0, 0.5) },
    uAtlas: atlas,
    uCardRoot: { value: new Vector4(0.3, 0.5, 0, 0) },
    uShadowColor: { value: new Vector4(1, 1, 1, 0) },
  };
  const pieceFull = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat, UnsignedByteType);
  pieceFull.minFilter = LinearFilter;
  pieceFull.magFilter = LinearFilter;
  pieceFull.generateMipmaps = false;
  pieceFull.needsUpdate = true;
  const pieceUniforms = {
    ...uniforms,
    uPieceMap: { value: fieldTex as DataTexture },
    uPieceGrid: { value: new Vector4(0, 0, 1, 1) },
    uPieceMiddle: { value: new Vector2() },
    uPieceRect: { value: new Vector4(0, 0, 1, 1) },
    uPieceFull: { value: pieceFull },
    uPieceBlur: { value: 0.1 },
    uPieceRim: { value: 0 },
  };

  const lin = new Color();
  const applyTune = (): void => {
    common.uCardBase.value[0].set(c('base1'));
    for (let i = 1; i <= 4; i++) common.uCardBase.value[i].set(c(`base${i}`));
    common.uCardPatch.value.set(g('patchSize'), g('patch'), g('warmSize'), g('warm'));
    common.uCardWarm.value.set(c('warmColor'));
    common.uCardMottle.value.set(g('mottleSize'), g('mottle'), g('fineSize'), g('fine'));
    common.uCardStubble.value.set(c('stubbleColor'));
    common.uCardShort.value.set(g('stubble'), g('shortLight'), g('soilShow'), g('soilSpot'));
    common.uCardGrazed.value.set(g('grazedReach'), g('grazedGain'), g('grazedCurve'), g('grazedFlat'));
    common.uCardWobbleFull.value = g('grazedWobble');
    common.uCardRim.value.set(g('grazedRim'), g('grazedRimFreq'), g('stubbleDry'), g('stubbleGrade'));
    uniforms.uCardTuftReach.value = g('grazedTuftReach');
    groundUniforms.uCardStub.value.set(g('stubCell'), g('stubLength'), g('stubWidth') / 2, g('stubShare'));
    groundUniforms.uCardStubTone.value.set(g('stubDark'), g('stubLight'));
    common.uCardSoil.value.set(tune.get('soil.color'));
    common.uCardEdge.value.set(g('edgeCoarse'), g('edgeCoarseFreq'), g('edgeFine'), g('edgeFineFreq'));
    common.uCardHole.value = g('hole');
    common.uCardBand.value.set(g('edgeSoft'), g('edgeDry'));
    common.uCardWobble.value = g('wobble');
    common.uCardBare.value.set(tune.get('growth.bareBelow'), tune.get('growth.bareSoft'), tune.get('growth.bareRagged'), tune.get('growth.bareFreq'));
    common.uCardClump.value.set(g('clumpSize'), g('clumpShare'), g('clumpShade'), g('clumpWarm'));
    applyCarpet(tune, common, uniforms);
    groundUniforms.uCardStroke.value.set(g('strokeCell'), g('strokeLength'), g('strokeWidth') / 2, g('strokeShare'));
    groundUniforms.uCardStrokeTone.value.set(g('strokeDark'), g('strokeLight'));
    uniforms.uCardGather.value.set(g('clumpDensity'), g('clumpBig'), g('gapDensity'), g('gapSize'));
    uniforms.uCardHue.value.set(g('toGround'), g('toGroundLight'), g('contact'), g('contactWidth'));
    groundUniforms.uCardSpeck.value.set(g('speckCell'), g('speckSize'), g('speckJitter'), g('speckShare'));
    uniforms.uCardSize.value[0].set(g('smallSize'), g('smallSize'));
    uniforms.uCardSize.value[1].set(g('middleSize'), g('middleSize'));
    uniforms.uCardSize.value[2].set(g('largeSize'), g('largeSize'));
    uniforms.uCardTall.value.set(g('tall1'), g('tall2'), g('tall3'), g('tall4'));
    uniforms.uCardDensity.value = [0, g('density1'), g('density2'), g('density3'), g('density4')];
    uniforms.uCardRule.value.set(g('thinFrom'), g('thinTo'), g('shortFrom'), g('shortTo'));
    uniforms.uCardRule2.value.set(g('band'), g('smallest'), g('grazedKeep'), g('stubbleGrowth'));
    uniforms.uCardLean.value.set(g('lean'), g('leanJitter'), g('colorJitter'), 0);
    uniforms.uCardWind.value.x = g('wind');
    uniforms.uCardWind.value.y = g('windWaves');
    uniforms.uCardWind.value.z = g('windSpeed');
    uniforms.uFresh.value.y = g('growTime');
    uniforms.uFresh.value.z = g('growFrom');
    uniforms.uFresh.value.w = g('growSpread');
    uniforms.uCardOver.value.set(g('flash'), g('loopLift'), g('grazedBloom'), 0);
    uniforms.uCardRoot.value.set(g('rootReach'), g('cutoff'), g('saturation'), g('brightness'));
    lin.set(tune.get('shadow.color'));
    uniforms.uShadowColor.value.set(lin.r, lin.g, lin.b, tune.get('shadow.strength'));
    pieceUniforms.uPieceBlur.value = g('pieceBlur');
    pieceUniforms.uPieceRim.value = g('pieceRim');
    // the soft grade's extras (all off in the grade the game has now)
    const soft = softLook(tune);
    groundUniforms.uLookSoil.value.set(
      soft ? tune.get('look.nearGrassStrength') : 0,
      soft ? tune.get('look.edgeLiftStrength') : 0,
      tune.get('look.edgeWidth'),
      soft ? tune.get('look.grassBlend') : 0,
    );
    groundUniforms.uLookNear.value.set(tune.get('look.nearGrass'));
    groundUniforms.uLookLift.value.set(tune.get('look.edgeLift'));
    applyGreenSoil(tune, greenSoil, ground.mesh.material as Material);
    applyBank(tune);
  };

  // ------------------------------------------------------------------------------------------
  // The field and the blocks

  let field!: SoftField;
  let present = new Uint8Array(0);
  let blocks!: CardBlocks;
  let whole = true;
  let seenEdit = -1;
  let seenGrade = -1;
  let pending: number[] = [];
  let pendingMark = new Uint8Array(0);

  const buildField = (): void => {
    const levels = ground.grass.levels;
    const shape = readMapShape(tune);
    // No tufts on the paper's ragged edge: they are gone before the specks begin.
    const outer = -tune.get('deckle.inner');
    const inner = outer - frontReach(tune);
    field = createSoftField(levels, 2, (x, z) => 1 - smoothstep(inner, outer, roundRectSdf(x, z, shape)));
    fieldTex.dispose();
    fieldTex.image = { data: field.bytes, width: field.cols, height: field.rows };
    fieldSource.image = { data: field.bytes, width: field.cols, height: field.rows };
    fieldTex.needsUpdate = true;
    common.uFieldGrid.value.set(field.x0, field.z0, 1 / (field.cols * field.cell), 1 / (field.rows * field.cell));
    present = new Uint8Array(levels.cols * levels.rows);
    blocks = createCardBlocks(levels.cols, levels.rows, BLOCK);
    pending = [];
    pendingMark = new Uint8Array(levels.blockCols * levels.blockRows);
    whole = true;
  };

  const toField = (r: Rect): FieldRect => {
    const k = field.factor;
    const col = Math.floor(r.col / k);
    const row = Math.floor(r.row / k);
    return { col, row, cols: Math.ceil((r.col + r.cols) / k) - col, rows: Math.ceil((r.row + r.rows) / k) - row };
  };

  /** Where grass is, from the grades, over some rectangles of cells. */
  const readPresence = (rects: readonly Rect[]): void => {
    const { grade, cols } = ground.grass.levels;
    for (const r of rects) {
      for (let y = r.row; y < r.row + r.rows; y++) {
        const o = y * cols;
        for (let x = r.col; x < r.col + r.cols; x++) present[o + x] = grade[o + x] > 0 ? 1 : 0;
      }
    }
  };

  /** The blocks in some rectangles where there is grass as there was when it was last read. */
  const sameBlocks = (rects: readonly Rect[]): Set<number> => {
    const { grade, cols, blockCols } = ground.grass.levels;
    const out = new Set<number>();
    for (const r of rects) {
      for (let row = r.row; row < r.row + r.rows; row += BLOCK) {
        for (let col = r.col; col < r.col + r.cols; col += BLOCK) {
          let same = true;
          for (let y = row; same && y < Math.min(r.row + r.rows, row + BLOCK); y++) {
            for (let x = col; x < Math.min(r.col + r.cols, col + BLOCK); x++) {
              if ((grade[y * cols + x] > 0 ? 1 : 0) === present[y * cols + x]) continue;
              same = false;
              break;
            }
          }
          if (same) out.add(Math.floor(row / BLOCK) * blockCols + Math.floor(col / BLOCK));
        }
      }
    }
    return out;
  };

  /** A small patch's blurred edge, narrowed to its size (edge.ts); the rectangle it rewrote. */
  const lift = (r: FieldRect | null): FieldRect | null =>
    r && g('edgeLift') > 0 ? liftSmall(field, r, {
          reach: g('edgeLiftReach') / field.cell,
          floor: g('edgeLiftFloor'),
          strength: g('edgeLift'),
          narrow: g('edgeLiftSoft') / field.cell,
          narrowFrom: g('edgeLiftFrom'),
          narrowTo: g('edgeLiftTo'),
          sharp: g('edgeLiftSharp'),
          top: g('edgeLiftTop'),
          at: g('edgeLiftAt'),
        }) : r;

  const counted = (out: FieldRect | null, sent: FieldRect[]): void => {
    if (!out) return;
    sent.push(out);
    stats.fieldUpdates += 1;
    stats.fieldCells += out.cols * out.rows;
  };

  /** The ring the field was last kept for (the version of ground.grass.uniforms.uGrowWhen). */
  let ringSeen = -1;
  /** A bigger meadow begins to grow out softly: keep the field as it is now, for what is seen of it meanwhile (world/glsl/turf.ts grFieldGrown). */
  const keepField = (): void => {
    const { uGrowWhen, uGrowIn, uFieldWas } = ground.grass.uniforms;
    if (uGrowWhen.value.version === ringSeen) return;
    ringSeen = uGrowWhen.value.version;
    if (!(uGrowIn.value.x > 0)) return;
    const n = field.cols * field.rows;
    const was = new Uint8Array(n);
    for (let i = 0; i < n; i++) was[i] = field.bytes[4 * i];
    const tex = uFieldWas.value;
    tex.dispose();
    tex.image = { data: was, width: field.cols, height: field.rows };
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
  };

  /** Bring the field and the drawn blocks up to date with the grades. */
  const readField = (): void => {
    const levels = ground.grass.levels;
    keepField();
    const blur = g('edgeBlur') / field.cell;
    const cutBlur = g('cutBlur') / field.cell;
    let regather = false;
    if (whole) {
      whole = false;
      seenEdit = levels.editRevision;
      seenGrade = levels.gradeRevision;
      const all = { col: 0, row: 0, cols: levels.cols, rows: levels.rows };
      readPresence([all]);
      updateSoftField(field, present, levels.cols, levels.rows, 1, blur, cutBlur);
      lift({ col: 0, row: 0, cols: field.cols, rows: field.rows });
      fieldTex.needsUpdate = true;
      blocks.recount(present, [all]);
      gather();
      return;
    }
    const sent: FieldRect[] = [];
    if (levels.editRevision !== seenEdit) {
      const rects = levels.changed(seenEdit, 'edit');
      seenEdit = levels.editRevision;
      readPresence(rects);
      if (blocks.recount(present, rects).changed) regather = true;
      const old = clearFresh(field);
      if (old) sent.push(old);
      for (const r of rects) counted(lift(updateSoftRegion(field, present, levels.cols, levels.rows, 1, blur, cutBlur, toField(r), true)), sent);
      let fresh = false;
      for (let i = 0; i < field.fresh.length && !fresh; i++) fresh = field.fresh[i] > 0;
      if (fresh) uniforms.uFresh.value.x = 0;
    }
    if (levels.gradeRevision !== seenGrade) {
      const rects = levels.changed(seenGrade, 'grade');
      seenGrade = levels.gradeRevision;
      const sized = tune.get('meadow.sized');
      // (better grass swept over the meadow changes every block of it, but not where there is grass)
      const same = sized ? sameBlocks(rects) : null;
      readPresence(rects);
      if (blocks.recount(present, rects).changed) regather = true;
      for (const r of rects) {
        for (let col = r.col; col < r.col + r.cols; col += BLOCK) {
          const b = Math.floor(r.row / BLOCK) * levels.blockCols + Math.floor(col / BLOCK);
          if (pendingMark[b] || same?.has(b)) continue;
          pendingMark[b] = 1;
          pending.push(b);
        }
      }
    }
    const most = tune.get('meadow.sized') ? RING_PER_FRAME : GROWN_PER_FRAME;
    for (let n = 0; n < most && pending.length > 0; n++) {
      const b = pending.shift()!;
      pendingMark[b] = 0;
      const bc = b % levels.blockCols;
      const br = (b - bc) / levels.blockCols;
      const r = { col: bc * BLOCK, row: br * BLOCK, cols: Math.min(BLOCK, levels.cols - bc * BLOCK), rows: Math.min(BLOCK, levels.rows - br * BLOCK) };
      counted(lift(updateSoftRegion(field, present, levels.cols, levels.rows, 1, blur, cutBlur, toField(r), false)), sent);
    }
    uploadRects(ctx.renderer, fieldSource, fieldTex, sent);
    if (regather) gather();
  };

  // ------------------------------------------------------------------------------------------
  // Meshes

  const quad = new BufferGeometry();
  // The bottom reaches a little below the root: the tuft's contact shade on the ground is drawn there.
quad.setAttribute('position', new Float32BufferAttribute([-0.5, -0.05, 0, 0.5, -0.05, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);

  const cardMaterial = (piece: boolean): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      uniforms: piece ? pieceUniforms : uniforms,
      defines: piece ? { CARD_PIECE: '' } : {},
      // No blending: the picture's edge is cut by its cover and smoothed by the multisampling.
      alphaToCoverage: true,
      // On the piece: drawn after the ground and the sheep, still in depth order.
      transparent: piece,
    });

  const instanced = (roots: Float32Array, looks: Float32Array, count: number): InstancedBufferGeometry => {
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('aRoot', new InstancedBufferAttribute(roots, 4));
    geo.setAttribute('aLook', new InstancedBufferAttribute(looks, 4));
    geo.instanceCount = count;
    return geo;
  };

  const mesh = (name: string, mat: ShaderMaterial): Mesh => {
    const m = new Mesh(undefined, mat);
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  };

  const groundCards = mesh('grass cards', cardMaterial(false));
  groundCards.visible = false;
  groundCards.onBeforeRender = () => {
    ground.grass.sync();
    readField();
  };
  scene.add(groundCards);

  const pieceCards = mesh('grass cards in hand', cardMaterial(true));
  pieceCards.renderOrder = 21;
  pieceCards.visible = false;
  const pieceBase = new Mesh(
    (() => {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3));
      geo.setIndex([0, 2, 1, 0, 3, 2]);
      return geo;
    })(),
    new ShaderMaterial({
      vertexShader: pieceBaseVertex,
      fragmentShader: pieceBaseFragment,
      uniforms: pieceUniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  pieceBase.name = 'grass ground in hand';
  pieceBase.frustumCulled = false;
  pieceBase.renderOrder = 20.5;
  pieceBase.visible = false;

  let planting!: Planting;
  let drawnRoots = new Float32Array(4);
  let drawnLooks = new Float32Array(4);
  let pieceRoots = new Float32Array(4);
  let pieceLooks = new Float32Array(4);

  /** The drawn tufts, from the blocks that have grass in or next to them. */
  const gather = (): void => {
    const geo = groundCards.geometry as InstancedBufferGeometry;
    const n = blocks.gather(planting, drawnRoots, drawnLooks);
    geo.instanceCount = n;
    const roots = geo.getAttribute('aRoot') as InstancedBufferAttribute;
    const looks = geo.getAttribute('aLook') as InstancedBufferAttribute;
    roots.clearUpdateRanges();
    looks.clearUpdateRanges();
    roots.addUpdateRange(0, 4 * n);
    looks.addUpdateRange(0, 4 * n);
    roots.needsUpdate = true;
    looks.needsUpdate = true;
    stats.drawn = n;
    stats.gathers += 1;
  };

  /** Place every tuft on the paper: on a change of map, seed or spacing. */
  const plantAll = (): void => {
    const levels = ground.grass.levels;
    const onPaper = (x: number, z: number): boolean => {
      const col = Math.floor((x - levels.x0) / levels.cell);
      const row = Math.floor((z - levels.z0) / levels.cell);
      return col >= 0 && row >= 0 && col < levels.cols && row < levels.rows && levels.inside[row * levels.cols + col] === 1;
    };
    const seed = Math.round(tune.get('world.seed'));
    planting = plant(
      { x0: levels.x0, z0: levels.z0, block: BLOCK * levels.cell, blockCols: levels.blockCols, blockRows: levels.blockRows },
      g('spacing'),
      g('jitter'),
      g('smallShare'),
      g('middleShare'),
      3041 + seed,
      onPaper,
    );
    stats.planted = planting.count;
    drawnRoots = new Float32Array(4 * planting.count);
    drawnLooks = new Float32Array(4 * planting.count);
    pieceRoots = new Float32Array(4 * planting.count);
    pieceLooks = new Float32Array(4 * planting.count);
    groundCards.geometry.dispose();
    groundCards.geometry = instanced(drawnRoots, drawnLooks, 0);
    pieceCards.geometry.dispose();
    pieceCards.geometry = instanced(pieceRoots, pieceLooks, 0);
    whole = true;
  };

  // The picture of the tufts. Until it is in, no tufts are drawn (the ground alone is grass).
  if (tufts) new TextureLoader().load(`${import.meta.env.BASE_URL}${ATLAS_URL}`, (tex) => {
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    atlas.value = tex;
    const lumas = artLuma(tex.image as CanvasImageSource & { width: number; height: number });
    if (lumas) uniforms.uCardArtLuma.value.set(...lumas);
    groundCards.visible = true;
  });

  // the carpet look (flowers.on) is compiled in, or not, in all three
  const carpet = (): void =>
    carpetDefine([ground.mesh.material as Material, groundCards.material as Material, pieceCards.material as Material, pieceBase.material as Material], tune.get('flowers.on'));
  carpet();

  buildField();
  plantAll();
  applyTune();
  // The ground paints its grass from the field: fill it now, not when the tufts are first drawn
  // (they wait for their picture, and the ground would show bare soil until then).
  readField();

  let replant = false;
  ground.grass.onReset(() => {
    buildField();
    replant = true;
  });
  tune.onChange((path) => {
    if (/^grassCards\.(spacing|jitter|smallShare|middleShare)$/.test(path)) replant = true;
    if (/^grassCards\.(edgeBlur|cutBlur|edgeLift\w*)$/.test(path)) whole = true;
    if (path === 'flowers.on') carpet();
    applyTune();
  });
  time.onTick((dt, now) => {
    if (replant) {
      replant = false;
      plantAll();
    }
    // While the tufts are not drawn (their picture still loading), keep the field up to date here.
    if (!groundCards.visible) {
      ground.grass.sync();
      readField();
    }
    uniforms.uFresh.value.x += dt;
    uniforms.uCardWind.value.w = now;
  });

  // ------------------------------------------------------------------------------------------
  // The piece in hand carries the tufts that stood on it

  const dress = (view: PieceView, piece: Piece): void => {
    const r = view.rect;
    pieceUniforms.uPieceMap.value = view.map;
    pieceUniforms.uPieceGrid.value.set(r.x, r.y, 1 / r.z, 1 / r.w);
    pieceUniforms.uPieceRect.value.copy(r);
    pieceUniforms.uPieceMiddle.value.set(piece.x, piece.z);
    // Cells without grass read as full: a tuft that strays over the piece's edge keeps its height.
    const bytes = new Uint8Array(piece.cols * piece.rows);
    for (let i = 0; i < bytes.length; i++) bytes[i] = piece.grade[i] > 0 ? Math.round(255 * piece.full[i]) : 255;
    pieceFull.dispose();
    pieceFull.image = { data: bytes, width: piece.cols, height: piece.rows };
    pieceFull.unpackAlignment = 1;
    pieceFull.needsUpdate = true;
    const geo = pieceCards.geometry as InstancedBufferGeometry;
    geo.instanceCount = plantedIn(planting, r.x, r.y, r.z, r.w, pieceRoots, pieceLooks);
    (geo.getAttribute('aRoot') as InstancedBufferAttribute).needsUpdate = true;
    (geo.getAttribute('aLook') as InstancedBufferAttribute).needsUpdate = true;
  };

  ground.dressPiece = (view) => {
    view.pivot.add(pieceBase, pieceCards);
    // The piece in hand is the same grass as on the ground: its ground colour with an edge that
    // breaks up, and the tufts that stood on it. The cutting tool's flat sheet stays out of sight.
    const { show, relook, setAlpha } = view;
    const carry = (on: boolean): void => {
      pieceBase.visible = on;
      pieceCards.visible = on && atlas.value !== null;
    };
    view.show = (piece, levels) => {
      show(piece, levels);
      // show() lights the flat sheet up again; it stays out of sight
      setAlpha(0);
      dress(view, piece);
      carry(true);
    };
    view.relook = (piece, levels, dcol, drow) => {
      relook(piece, levels, dcol, drow);
      carry(false);
    };
    view.setAlpha = () => setAlpha(0);
    setAlpha(0);
  };

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    // fill(grade): every spot of the paper that grade at once, full (the most tufts that can ever show).
    const fill = (grade: number): void => {
      const levels = ground.grass.levels;
      levels.plant({ col: 0, row: 0, cols: levels.cols, rows: levels.rows, data: new Uint16Array(levels.cols * levels.rows).fill(256) }, Math.min(4, Math.max(1, Math.round(grade))), 1);
    };
    window.__game._register({ state: () => ({ grassLook: { kind: 'cards', ...stats, atlas: atlas.value !== null, fill } }) });
  });

  return { stats, common, fresh: uniforms.uFresh, stubbleLight: groundUniforms.uCardStubbleLight };
}

/**
 * The mean brightness (linear light) of the green parts of each column of the picture: what the
 * shader scales by when it gives a tuft the ground's colour, so whatever picture is put in, a
 * tuft's middle tone is the ground's and only its light parts are lighter. Null where there is no
 * canvas (tests).
 */
export function artLuma(image: CanvasImageSource & { width: number; height: number }): [number, number, number, number] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width / 4));
  canvas.height = Math.max(1, Math.round(image.height / 4));
  const g2 = canvas.getContext('2d', { willReadFrequently: true });
  if (!g2) return null;
  g2.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = g2.getImageData(0, 0, canvas.width, canvas.height);
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const sum = [0, 0, 0, 0];
  const count = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (data[i + 3] < 128) continue;
      const [r, g, b] = [lin(data[i]), lin(data[i + 1]), lin(data[i + 2])];
      if (g - Math.max(r, b) < 0.05) continue;
      const col = Math.min(3, Math.floor((4 * x) / width));
      sum[col] += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count[col] += 1;
    }
  }
  return sum.map((s, i) => (count[i] ? s / count[i] : 0.3)) as [number, number, number, number];
}

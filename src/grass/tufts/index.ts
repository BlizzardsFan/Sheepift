// Grass that grows: tufts of broad blades standing on the ground, and flowers, clover heads and
// ears among them where the grass is good. One InstancedMesh holds a tuft for every spot of the
// map (./field.ts scatter); the vertex shader (./glsl.ts) reads the grade and fullness at each
// root and decides whether that tuft shows, how tall (fullness), what colour (grade). Cutting,
// pasting, grazing and growing only change textures, and only the blocks that changed. The ground under the tufts is painted the colour of the grass's shade (the painted
// strokes and flowers of the flat look are turned off), so the gaps between tufts read as deep
// grass, not as soil.
import {
  BufferGeometry as BufferGeometryClass,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  RedFormat,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { BufferGeometry } from 'three';
import type { Ctx } from '../../main';
import type { PieceView } from '../../cut/piece';
import type { Ground } from '../../world/ground';
import { uploadRects } from '../../world/grass';
import { BLOCK } from '../../world/levels';
import type { Piece, Rect } from '../../world/levels';
import { roundRectSdf } from '../../world/layout';
import { sunDirection } from '../../world/lights';
import { frontReach, readMapShape } from '../../world/params';
import { clearFresh, createSoftField, scatter, scatterIn, smoothstep, updateSoftField, updateSoftRegion } from './field';
import type { Curve, FieldRect, Scatter, SoftField } from './field';
import { pieceBaseFragment, pieceBaseVertex, tuftFragment, tuftVertex } from './glsl';
import { accentGeometry, tuftGeometry, tuftVertexCount } from './shape';

/** What one scatter of tufts costs: for the frame-time notes and the tests. */
export interface TuftStats {
  tufts: number;
  tuftVertices: number;
  accents: number;
  accentVertices: number;
}

const LEVELS = [0, 1, 2, 3, 4] as const;
/** Blocks of grass that spread by itself read into the soft field each frame (each one well under a millisecond). */
const GROWN_PER_FRAME = 3;

/** The tufts on the ground and on the piece in hand. */
export function installTufts(ctx: Ctx, ground: Ground): TuftStats {
  const { scene, tune, time } = ctx;
  const g = (key: string): number => tune.get(`grassTufts.${key}` as never) as number;
  const c = (key: string): string => tune.get(`grassTufts.${key}` as never) as string;
  const curve = (name: string): Curve => LEVELS.map((i) => g(`${name}${i}`)) as unknown as Curve;

  // ------------------------------------------------------------------------------------------
  // The soft field the tufts read

  const fieldTex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  fieldTex.minFilter = LinearFilter;
  fieldTex.magFilter = LinearFilter;
  fieldTex.generateMipmaps = false;
  /** The same bytes, never drawn: what the partial uploads are sent from. */
  const fieldSource = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  let field!: SoftField;
  /** Read everything again on the next frame (a new map, a new blur). */
  let whole = true;
  let seenEdit = -1;
  let seenGrade = -1;
  /** Blocks of the grade grid where grass spread by itself, still to be read into the field: a few each frame. */
  let pending: number[] = [];
  let pendingMark = new Uint8Array(0);

  const buildField = (): void => {
    const levels = ground.grass.levels;
    const shape = readMapShape(tune);
    // No tufts on the paper's ragged edge: they fade out before the specks begin.
    const outer = -tune.get('deckle.inner');
    const inner = outer - frontReach(tune);
    field = createSoftField(levels, 2, (x, z) => 1 - smoothstep(inner, outer, roundRectSdf(x, z, shape)));
    fieldTex.dispose();
    fieldTex.image = { data: field.bytes, width: field.cols, height: field.rows };
    fieldSource.image = { data: field.bytes, width: field.cols, height: field.rows };
    fieldTex.needsUpdate = true;
    uniforms.uFieldGrid.value.set(field.x0, field.z0, 1 / (field.cols * field.cell), 1 / (field.rows * field.cell));
    pending = [];
    pendingMark = new Uint8Array(levels.blockCols * levels.blockRows);
    whole = true;
  };

  /** A rectangle of the grade grid as the rectangle of the (coarser) field that covers it. */
  const toField = (r: Rect): FieldRect => {
    const k = field.factor;
    const col = Math.floor(r.col / k);
    const row = Math.floor(r.row / k);
    return { col, row, cols: Math.ceil((r.col + r.cols) / k) - col, rows: Math.ceil((r.row + r.rows) / k) - row };
  };

  /** Bring the field up to date with the grades: a cut or a paste at once, grass that spread by itself a few blocks a frame. */
  const readField = (): void => {
    const levels = ground.grass.levels;
    const blur = g('edgeBlur') / field.cell;
    const cutBlur = g('cutBlur') / field.cell;
    if (whole) {
      whole = false;
      seenEdit = levels.editRevision;
      seenGrade = levels.gradeRevision;
      updateSoftField(field, levels.grade, levels.cols, levels.rows, 1, blur, cutBlur);
      fieldTex.needsUpdate = true;
      return;
    }
    const sent: FieldRect[] = [];
    if (levels.editRevision !== seenEdit) {
      const rects = levels.changed(seenEdit, 'edit');
      seenEdit = levels.editRevision;
      // A new paste: the last one's grass has stood up long ago.
      const old = clearFresh(field);
      if (old) sent.push(old);
      let fresh = false;
      for (const r of rects) {
        const out = updateSoftRegion(field, levels.grade, levels.cols, levels.rows, 1, blur, cutBlur, toField(r), true);
        if (out) sent.push(out);
      }
      for (let i = 0; i < field.fresh.length && !fresh; i++) fresh = field.fresh[i] > 0;
      if (fresh) uniforms.uFresh.value.x = 0;
    }
    if (levels.gradeRevision !== seenGrade) {
      for (const r of levels.changed(seenGrade, 'grade')) {
        for (let c = r.col; c < r.col + r.cols; c += BLOCK) {
          const b = Math.floor(r.row / BLOCK) * levels.blockCols + Math.floor(c / BLOCK);
          if (pendingMark[b]) continue;
          pendingMark[b] = 1;
          pending.push(b);
        }
      }
      seenGrade = levels.gradeRevision;
    }
    for (let n = 0; n < GROWN_PER_FRAME && pending.length > 0; n++) {
      const b = pending.shift()!;
      pendingMark[b] = 0;
      const bc = b % levels.blockCols;
      const br = (b - bc) / levels.blockCols;
      const r = { col: bc * BLOCK, row: br * BLOCK, cols: Math.min(BLOCK, levels.cols - bc * BLOCK), rows: Math.min(BLOCK, levels.rows - br * BLOCK) };
      const out = updateSoftRegion(field, levels.grade, levels.cols, levels.rows, 1, blur, cutBlur, toField(r), false);
      if (out) sent.push(out);
    }
    uploadRects(ctx.renderer, fieldSource, fieldTex, sent);
  };

  // ------------------------------------------------------------------------------------------
  // Uniforms, shared by all four materials

  const shade = ground.shade;
  const overlay = ground.overlay;
  const uniforms = {
    uField: { value: fieldTex },
    uFieldGrid: { value: new Vector4() },
    uDensity: { value: [0, 0, 0, 0, 0] },
    uHeight: { value: [0, 0, 0, 0, 0] },
    uReach: { value: [0, 0, 0, 0, 0] },
    uTip: { value: LEVELS.map(() => new Color()) },
    uRoot: { value: LEVELS.map(() => new Color()) },
    uShow: { value: new Vector4() },
    uStubs: { value: new Vector4() },
    uStubTip: { value: new Color() },
    uJitter: { value: new Vector4() },
    uBlade: { value: new Vector4(0.1, 0.1, 1, 0) },
    uPatch: { value: new Vector4(1, 0, 1, 0) },
    uWarm: { value: new Color() },
    uSun: { value: new Vector3(0, 1, 0) },
    uToonRamp: { value: new Vector4() },
    uToonWrap: { value: new Vector2() },
    uRound: { value: new Vector4() },
    uWind: { value: new Vector4() },
    uFresh: { value: new Vector4(99, 1, 1, 0) },
    uSeedShift: ground.seedShift,
    uAccentAt: { value: new Vector4() },
    uAccentShare: { value: new Vector4() },
    uFlowerShape: { value: new Vector4() },
    uCloverShape: { value: new Vector4() },
    uEarShape: { value: new Vector4() },
    uFlowerColor: { value: new Color() },
    uFlowerEye: { value: new Color() },
    uCloverColor: { value: new Color() },
    uEarColor: { value: new Color() },
    uStemColor: { value: new Color() },
    uShadeTint: { value: new Color() },
    uLightTint: { value: new Vector4() },
    uRootDark: { value: new Vector4() },
    uCastColor: { value: new Color() },
    uGrazed: { value: new Vector4() },
    ...ground.grass.uniforms,
    ...shade,
    ...overlay,
  };
  // How full the grass on the piece in hand is, cell by cell (over the piece's rectangle).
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
    uUnder: { value: LEVELS.map(() => new Color()) },
    uBaseEdge: { value: new Vector4() },
    uPieceFull: { value: pieceFull },
  };

  const lin = new Color();
  const applyTune = (): void => {
    uniforms.uDensity.value = [...curve('density')];
    uniforms.uHeight.value = [...curve('height')];
    uniforms.uReach.value = [...curve('reach')];
    LEVELS.forEach((i) => {
      uniforms.uTip.value[i].set(c(`tip${i}`));
      uniforms.uRoot.value[i].set(c(`root${i}`));
    });
    uniforms.uShow.value.set(g('band'), g('smallest'), g('flash'), g('loopLift'));
    uniforms.uStubs.value.set(g('stubs'), g('stubHeight'), g('stubReach'), 0);
    uniforms.uStubTip.value.set(c('stubTip'));
    uniforms.uJitter.value.set(g('heightJitter'), g('reachJitter'), g('colorJitter'), 0);
    uniforms.uBlade.value.set(g('bladeWidth0'), g('bladeWidth4'), g('clumpSize'), g('clump'));
    uniforms.uPatch.value.set(g('patchSize'), g('patch'), g('warmSize'), g('warm'));
    uniforms.uWarm.value.set(c('warmColor'));
    const sun = sunDirection(tune.get('light.azimuth'), tune.get('light.elevation'));
    uniforms.uSun.value.set(sun[0], sun[1], sun[2]);
    uniforms.uToonRamp.value.set(tune.get('toon.cut1'), tune.get('toon.cut2'), tune.get('toon.soft'), tune.get('toon.shadowLight'));
    uniforms.uToonWrap.value.set(tune.get('toon.wrapScale'), tune.get('toon.wrapBias'));
    uniforms.uRound.value.set(g('round'), g('roundDepth'), g('rampShift'), g('heldShadow'));
    uniforms.uWind.value.x = g('wind');
    uniforms.uWind.value.y = g('windWaves');
    uniforms.uWind.value.z = g('windSpeed');
    uniforms.uFresh.value.y = g('growTime');
    uniforms.uFresh.value.z = g('growFrom');
    uniforms.uFresh.value.w = g('growSpread');
    uniforms.uAccentAt.value.set(g('flowerFrom'), g('flowerTo'), g('cloverFrom'), g('cloverTo'));
    uniforms.uAccentShare.value.set(g('flowerShare'), g('cloverShare'), g('earShare'), 0);
    uniforms.uFlowerShape.value.set(g('flowerSize'), g('flowerFlat'), g('flowerAbove'), g('stemWidth'));
    uniforms.uCloverShape.value.set(g('cloverSize'), 1, g('cloverAbove'), g('stemWidth'));
    uniforms.uEarShape.value.set(g('earSize'), g('earLength'), g('earAbove'), g('stemWidth'));
    uniforms.uFlowerColor.value.set(c('flowerColor'));
    uniforms.uFlowerEye.value.set(c('flowerEye'));
    uniforms.uCloverColor.value.set(c('cloverColor'));
    uniforms.uEarColor.value.set(c('earColor'));
    uniforms.uStemColor.value.set(c('stemColor'));
    uniforms.uShadeTint.value.set(c('shadeTint'));
    lin.set(c('lightTint'));
    uniforms.uLightTint.value.set(lin.r, lin.g, lin.b, g('light'));
    uniforms.uRootDark.value.set(g('rootReach'), g('castTint'), 0, 0);
    uniforms.uCastColor.value.set(tune.get('shadow.color'));
    uniforms.uGrazed.value.set(g('grazedHeight'), g('grazedThin'), g('accentFull'), g('grazedTint'));
    lookOfGround();
  };

  /** The ground under the tufts: the shade of the grass where it grows, no painted strokes, flowers or clover. */
  const lookOfGround = (): void => {
    const t = ground.turf as unknown as {
      uTurfBase: { value: Color[] };
      uTurfLay: { value: Vector4[] };
      uFlower: { value: Vector4 };
      uClover: { value: Vector4 };
      uEdgeSoft: { value: number };
    };
    pieceUniforms.uBaseEdge.value.set(g('pieceEdgeBlur'), g('pieceEdgeBreak'), g('pieceEdgeSize'), 0);
    for (let i = 1; i < 5; i++) pieceUniforms.uUnder.value[i].set(c(`under${i}`));
    pieceUniforms.uUnder.value[0].copy(pieceUniforms.uUnder.value[1]);
    for (let i = 1; i < t.uTurfBase.value.length; i++) {
      t.uTurfBase.value[i].set(c(`under${Math.min(4, i)}`));
      t.uTurfLay.value[i].z = 0;
      t.uTurfLay.value[i].w = 0;
    }
    t.uFlower.value.w = 0;
    t.uClover.value.w = 0;
    t.uEdgeSoft.value = g('underSoft');
    lin.set(c('grazedGround'));
    ground.grazedGround.value.set(lin.r, lin.g, lin.b, g('grazedGroundShow'));
  };

  // ------------------------------------------------------------------------------------------
  // Materials and meshes

  const material = (accent: boolean, piece: boolean): ShaderMaterial => {
    const m = new ShaderMaterial({
      vertexShader: tuftVertex,
      fragmentShader: tuftFragment,
      uniforms: piece ? pieceUniforms : uniforms,
      defines: { ...(accent ? { TUFT_ACCENT: '' } : {}), ...(piece ? { TUFT_PIECE: '' } : {}) },
      side: DoubleSide,
      // On the piece: drawn after the sheet (which is drawn over everything), still in depth order among themselves.
      transparent: piece,
    });
    return m;
  };

  let stats: TuftStats = { tufts: 0, tuftVertices: 0, accents: 0, accentVertices: 0 };
  let tuftShape!: BufferGeometry;
  let accentShape!: BufferGeometry;
  let tuftScatter!: Scatter;
  let accentScatter!: Scatter;

  const instanced = (shape: BufferGeometry, roots: Float32Array, looks: Float32Array, count: number): InstancedBufferGeometry => {
    const geo = new InstancedBufferGeometry();
    geo.index = shape.index;
    for (const [name, attr] of Object.entries(shape.attributes)) geo.setAttribute(name, attr);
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

  const groundTufts = mesh('grass tufts', material(false, false));
  const groundAccents = mesh('grass flowers', material(true, false));
  // Whatever changed the grass this tick is in the textures before the tufts are drawn.
  groundTufts.onBeforeRender = () => {
    ground.grass.sync();
    readField();
  };
  scene.add(groundTufts, groundAccents);

  const pieceTufts = mesh('grass tufts in hand', material(false, true));
  const pieceAccents = mesh('grass flowers in hand', material(true, true));
  pieceTufts.renderOrder = 21;
  pieceAccents.renderOrder = 21;
  // The ground the tufts in hand stand on, in place of the cutting tool's flat sheet.
  const baseGeometry = new BufferGeometryClass();
  baseGeometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3));
  baseGeometry.setIndex([0, 2, 1, 0, 3, 2]);
  const pieceBase = new Mesh(
    baseGeometry,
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
  pieceTufts.visible = false;
  pieceAccents.visible = false;
  pieceBase.visible = false;
  let pieceRoots = new Float32Array(4);
  let pieceLooks = new Float32Array(4);
  let accentRoots = new Float32Array(4);
  let accentLooks = new Float32Array(4);

  /** Place every tuft (and every flower spot) on the map: on a change of map, seed or spacing. */
  const plant = (): void => {
    const levels = ground.grass.levels;
    const x1 = levels.x0 + levels.cols * levels.cell;
    const z1 = levels.z0 + levels.rows * levels.cell;
    const onPaper = (x: number, z: number): boolean => {
      const [col, row] = [Math.floor((x - levels.x0) / levels.cell), Math.floor((z - levels.z0) / levels.cell)];
      return levels.inside[row * levels.cols + col] === 1;
    };
    const seed = Math.round(tune.get('world.seed'));
    tuftShape?.dispose();
    accentShape?.dispose();
    tuftShape = tuftGeometry({ blades: Math.round(g('blades')), width: 1, seed: 7 });
    accentShape = accentGeometry();
    tuftScatter = scatter(levels.x0, levels.z0, x1, z1, g('spacing'), g('jitter'), 1013 + seed, onPaper);
    accentScatter = scatter(levels.x0, levels.z0, x1, z1, g('accentSpacing'), 0.95, 2027 + seed, onPaper);
    groundTufts.geometry.dispose();
    groundAccents.geometry.dispose();
    groundTufts.geometry = instanced(tuftShape, tuftScatter.roots, tuftScatter.looks, tuftScatter.count);
    groundAccents.geometry = instanced(accentShape, accentScatter.roots, accentScatter.looks, accentScatter.count);
    pieceRoots = new Float32Array(tuftScatter.roots.length);
    pieceLooks = new Float32Array(tuftScatter.looks.length);
    accentRoots = new Float32Array(accentScatter.roots.length);
    accentLooks = new Float32Array(accentScatter.looks.length);
    pieceTufts.geometry.dispose();
    pieceAccents.geometry.dispose();
    pieceTufts.geometry = instanced(tuftShape, pieceRoots, pieceLooks, 0);
    pieceAccents.geometry = instanced(accentShape, accentRoots, accentLooks, 0);
    stats = {
      tufts: tuftScatter.count,
      tuftVertices: tuftVertexCount(Math.round(g('blades'))),
      accents: accentScatter.count,
      accentVertices: accentShape.getAttribute('position').count,
    };
  };

  buildField();
  plant();
  applyTune();
  readField();

  let replant = false;
  ground.grass.onReset(() => {
    buildField();
    replant = true;
  });
  tune.onChange((path) => {
    if (path.startsWith('grassTufts.') && /\.(spacing|jitter|blades|accentSpacing)$/.test(path)) replant = true;
    if (path.startsWith('grassTufts.edgeBlur') || path.startsWith('grassTufts.cutBlur')) whole = true;
    applyTune();
  });
  time.onTick((dt, now) => {
    if (replant) {
      replant = false;
      plant();
    }
    uniforms.uFresh.value.x += dt;
    uniforms.uWind.value.w = now;
  });

  // ------------------------------------------------------------------------------------------
  // The piece in hand carries the tufts that stood on it

  /** The tufts of a scatter on the piece's rectangle, into the piece meshes. */
  const dress = (view: PieceView, piece: Piece): void => {
    const r = view.rect;
    pieceUniforms.uPieceMap.value = view.map;
    pieceUniforms.uPieceGrid.value.set(r.x, r.y, 1 / r.z, 1 / r.w);
    pieceUniforms.uPieceRect.value.copy(r);
    pieceUniforms.uPieceMiddle.value.set(piece.x, piece.z);
    // Cells without grass read as full: the tufts that stray over the piece's edge keep their height.
    const bytes = new Uint8Array(piece.cols * piece.rows);
    for (let i = 0; i < bytes.length; i++) bytes[i] = piece.grade[i] > 0 ? Math.round(255 * piece.full[i]) : 255;
    pieceFull.dispose();
    pieceFull.image = { data: bytes, width: piece.cols, height: piece.rows };
    pieceFull.unpackAlignment = 1;
    pieceFull.needsUpdate = true;
    const tg = pieceTufts.geometry as InstancedBufferGeometry;
    tg.instanceCount = scatterIn(tuftScatter, r.x, r.y, r.z, r.w, pieceRoots, pieceLooks);
    (tg.getAttribute('aRoot') as InstancedBufferAttribute).needsUpdate = true;
    (tg.getAttribute('aLook') as InstancedBufferAttribute).needsUpdate = true;
    const ag = pieceAccents.geometry as InstancedBufferGeometry;
    ag.instanceCount = scatterIn(accentScatter, r.x, r.y, r.z, r.w, accentRoots, accentLooks);
    (ag.getAttribute('aRoot') as InstancedBufferAttribute).needsUpdate = true;
    (ag.getAttribute('aLook') as InstancedBufferAttribute).needsUpdate = true;
  };

  ground.dressPiece = (view) => {
    view.pivot.add(pieceBase, pieceTufts, pieceAccents);
    // The piece in hand is grass like the grass on the ground: the same tufts on the same
    // ground colour, with an edge that frays out. The cutting tool's flat sheet stays out of
    // sight. Laid down, the piece is part of the ground at once: its tufts are the ground's,
    // which shoot up there.
    const { show, relook, setAlpha } = view;
    const carry = (on: boolean): void => {
      pieceBase.visible = on;
      pieceTufts.visible = on;
      pieceAccents.visible = on;
    };
    view.show = (piece, levels) => {
      show(piece, levels);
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
    // fill(grade): every spot of the paper that grade at once, full (the most tufts that can
    // ever show, for frame-time measurements).
    const fill = (grade: number): void => {
      const levels = ground.grass.levels;
      levels.plant({ col: 0, row: 0, cols: levels.cols, rows: levels.rows, data: new Uint16Array(levels.cols * levels.rows).fill(256) }, Math.min(4, Math.max(1, Math.round(grade))), 1);
    };
    window.__game._register({ state: () => ({ grassLook: { kind: 'tufts', ...stats, fill } }) });
  });

  return stats;
}

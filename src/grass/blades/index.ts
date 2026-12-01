// Grass as thin pointed blades (grass.kind 'blades', ?variant=grass=blades): a soft fur in the
// ground's own colour, not tufts.
//
// The ground under it is the cards' painted ground (../cards, without its pictures of tufts): the
// grade colours, the big patches, grazed stubble, the edge breaking up into the soil, the piece
// in hand's ground. On it stand blades, a few to a clump (./clump.ts), the clumps on a jittered
// grid over the whole paper; each blade is one triangle that takes the ground's colour at its root
// and is only a step lighter at its tip.
//
// The vertex shader would have to read the grass at every root a dozen times (the grazed blur);
// instead that is worked out once a cell into a small texture each frame (the state, ./glsl.ts
// stateFragment) and every corner reads it once. So cutting, laying down, grazing and growing
// cost nothing more here. As with the cards, only the clumps in blocks with grass in or next to
// them are handed to the GPU, put together again when a block gains its first grass or loses its last.
import {
  BufferGeometry,
  Color,
  DataTexture,
  Float32BufferAttribute,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { Material } from 'three';
import { blastDefines, blastUniforms } from '../blast';
import type { Ctx } from '../../main';
import type { PieceView } from '../../cut/piece';
import type { Ground } from '../../world/ground';
import { BLOCK } from '../../world/levels';
import type { Piece } from '../../world/levels';
import { installCards } from '../cards/index';
import { carpetDefine } from '../cards/carpet';
import { createCardBlocks, plant, plantedIn } from '../cards/logic';
import type { CardBlocks, Planting } from '../cards/logic';
import { uploadRects } from '../../world/grass';
import { bladesPerSquareMetre, makeClump } from './clump';
import { createCutEdge, loosened, newestReach, refreshCutEdge, updateCutEdge } from './cut-edge';
import type { CutEdge } from './cut-edge';
import type { FieldRect } from '../tufts/field';
import { applyBank, bankUniforms, standsOnBank } from '../bank';
import { wearsThrough } from '../earth';
import { growsRound } from '../under';
import { bladeFragment, bladeVertex, lookFragment, stateFragment, stateVertex } from './glsl';

export interface BladeStats {
  /** Clumps planted on the paper. */
  planted: number;
  /** Clumps handed to the GPU now. */
  drawn: number;
  /** Blades in a clump. */
  perClump: number;
  /** Blades per square metre where all of them show. */
  perSquareMetre: number;
  /** How often the list of clumps was put together. */
  gathers: number;
  /** State texture size, and how often it was drawn. */
  stateCols: number;
  stateRows: number;
  stateDraws: number;
  /** Cells drawn again in all those draws. */
  stateCells: number;
  /** Cuts seen, and how far the newest one's edge has loosened (0 = as cut .. 1). */
  cuts: number;
  cutLoose: number;
}

export function installBlades(ctx: Ctx, ground: Ground): BladeStats {
  const { scene, tune, time, renderer } = ctx;
  const b = (key: string): number => tune.get(`grassBlades.${key}` as never) as number;
  const s = (key: string): string => tune.get(`grassBlades.${key}` as never) as string;
  const cards = installCards(ctx, ground, { tufts: false });
  const common = cards.common as Record<string, { value: unknown }> & { uCardBase: { value: Color[] } };
  const stats: BladeStats = { planted: 0, drawn: 0, perClump: 0, perSquareMetre: 0, gathers: 0, stateCols: 0, stateRows: 0, stateDraws: 0, stateCells: 0, cuts: 0, cutLoose: 1 };

  // ------------------------------------------------------------------------------------------
  // The soft edge along a cut (./cut-edge.ts): the grass blurred a short way, and the newest cut

  const cutCommon = common as unknown as { uCutEdge: { value: DataTexture }; uCutEdgeGrid: { value: Vector4 }; uCutEdgeOn: { value: Vector4 }; uCutEdgeShape: { value: Vector4 } };
  let cutEdge!: CutEdge;
  const cutTex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  cutTex.minFilter = LinearFilter;
  cutTex.magFilter = LinearFilter;
  cutTex.generateMipmaps = false;
  const cutSource = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  let cutWhole = true;
  let sinceCut = 99;
  const cutRadius = (): number => b('cutWidth') / cutEdge.cell;
  const buildCutEdge = (): void => {
    const levels = ground.grass.levels;
    cutEdge = createCutEdge(levels, 2);
    cutTex.dispose();
    cutTex.image = { data: cutEdge.bytes, width: cutEdge.cols, height: cutEdge.rows };
    cutSource.image = { data: cutEdge.bytes, width: cutEdge.cols, height: cutEdge.rows };
    cutCommon.uCutEdge.value = cutTex;
    cutCommon.uCutEdgeGrid.value.set(cutEdge.x0, cutEdge.z0, 1 / (cutEdge.cols * cutEdge.cell), 1 / (cutEdge.rows * cutEdge.cell));
    cutWhole = true;
    sinceCut = 99;
  };
  buildCutEdge();

  // ------------------------------------------------------------------------------------------
  // The state: what each cell of the grass looks like to a blade

  const stateGrid = { value: new Vector4() };
  const stateTarget = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: false });
  stateTarget.texture.minFilter = LinearFilter;
  stateTarget.texture.magFilter = LinearFilter;
  stateTarget.texture.generateMipmaps = false;
  const stateUniforms = {
    ...common,
    ...ground.grass.uniforms,
    uSeedShift: ground.seedShift,
    uBladeStateGrid: stateGrid,
    uBladeReach: { value: 1 },
    ...bankUniforms,
  };
  const stateMaterial = new ShaderMaterial({ vertexShader: stateVertex, fragmentShader: stateFragment, uniforms: stateUniforms, depthTest: false, depthWrite: false });
  // ... and from it the ground colour and the height patches (half floats: dark greens keep their steps)
  const lookTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false });
  lookTarget.texture.minFilter = LinearFilter;
  lookTarget.texture.magFilter = LinearFilter;
  lookTarget.texture.generateMipmaps = false;
  const lookUniforms = {
    ...common,
    uSeedShift: ground.seedShift,
    uBladeState: { value: stateTarget.texture },
    uBladeStateGrid: stateGrid,
    uBladePatch: { value: new Vector4(1, 0, 0, 1) },
    ...bankUniforms,
  };
  const lookMaterial = new ShaderMaterial({ vertexShader: stateVertex, fragmentShader: lookFragment, uniforms: lookUniforms, depthTest: false, depthWrite: false });
  const pass = (material: ShaderMaterial): Scene => {
    const scene = new Scene();
    const quad = new Mesh(new PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    scene.add(quad);
    return scene;
  };
  standsOnBank(stateMaterial);
  standsOnBank(lookMaterial);
  const stateScene = pass(stateMaterial);
  const lookScene = pass(lookMaterial);
  const stateCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const sizeState = (): void => {
    const levels = ground.grass.levels;
    stateTarget.setSize(levels.cols, levels.rows);
    lookTarget.setSize(levels.cols, levels.rows);
    dirty = 'all';
    stats.stateCols = levels.cols;
    stats.stateRows = levels.rows;
    const w = levels.cols * levels.cell;
    const d = levels.rows * levels.cell;
    // texel centres on cell centres
    stateGrid.value.set(levels.x0, levels.z0, w, d);
  };

  // Only what changed is drawn again: the cells the grass changed in (padded by how far a cell's
  // look reaches: the wobble, the grazed blur, the edge noise), or all of it when the field changed
  // (the cards' blurred field: it lags the grades by a few frames), on a change of tune or map.
  let dirty: 'all' | { col: number; row: number; cols: number; rows: number } | null = 'all';
  let cutLoosening = false;
  let seenRevision = -1;
  let seenField = -1;
  const PAD_METRES = 2.5;
  const pad = (): number => Math.max(PAD_METRES, 1.8 * b('cutWidth') * 1.5 + 0.2);
  const findDirty = (): void => {
    const levels = ground.grass.levels;
    if (cards.stats.fieldUpdates !== seenField) {
      seenField = cards.stats.fieldUpdates;
      dirty = 'all';
    }
    if (levels.revision !== seenRevision) {
      const rects = seenRevision < 0 ? [] : levels.changed(seenRevision);
      // the first time, or a change that names no cells: all of it
      if (seenRevision < 0 || rects.length === 0) dirty = 'all';
      seenRevision = levels.revision;
      if (dirty === 'all') return;
      const padCells = Math.ceil(pad() / levels.cell);
      let c0 = dirty ? dirty.col : Infinity;
      let r0 = dirty ? dirty.row : Infinity;
      let c1 = dirty ? dirty.col + dirty.cols : -Infinity;
      let r1 = dirty ? dirty.row + dirty.rows : -Infinity;
      for (const r of rects) {
        c0 = Math.min(c0, r.col - padCells);
        r0 = Math.min(r0, r.row - padCells);
        c1 = Math.max(c1, r.col + r.cols + padCells);
        r1 = Math.max(r1, r.row + r.rows + padCells);
      }
      if (c1 > c0) {
        c0 = Math.max(0, c0);
        r0 = Math.max(0, r0);
        dirty = { col: c0, row: r0, cols: Math.min(levels.cols, c1) - c0, rows: Math.min(levels.rows, r1) - r0 };
      }
    }
  };

  /** Add a rectangle of cells to what is drawn again. */
  const addDirty = (r: FieldRect | null): void => {
    if (!r || dirty === 'all') return;
    if (!dirty) {
      dirty = { ...r };
      return;
    }
    const c0 = Math.min(dirty.col, r.col);
    const r0 = Math.min(dirty.row, r.row);
    const levels = ground.grass.levels;
    dirty = { col: c0, row: r0, cols: Math.min(levels.cols, Math.max(dirty.col + dirty.cols, r.col + r.cols)) - c0, rows: Math.min(levels.rows, Math.max(dirty.row + dirty.rows, r.row + r.rows)) - r0 };
  };

  /** Better grass was coming in on the last frame (ground.grass.uniforms.uLevelFade). */
  let fading = false;
  const drawState = (): void => {
    findDirty();
    // better grass coming in softly: what is seen of the grades moves every frame, and once more when it is done
    const fadingNow = ground.grass.uniforms.uLevelFade.value.x > 0 || ground.grass.uniforms.uGrowIn.value.x > 0;
    if (fadingNow || fading) dirty = 'all';
    fading = fadingNow;
    // the newest cut loosening: its band is drawn again each frame until it is as soft as the rest
    if (cutLoosening) addDirty(newestReach(cutEdge, cutRadius()));
    if (!renderer || dirty === null) return;
    const before = renderer.getRenderTarget();
    for (const [target, scene] of [[stateTarget, stateScene], [lookTarget, lookScene]] as const) {
      if (dirty === 'all') target.scissorTest = false;
      else {
        target.scissor.set(dirty.col, dirty.row, dirty.cols, dirty.rows);
        target.scissorTest = true;
      }
      renderer.setRenderTarget(target);
      renderer.render(scene, stateCamera);
    }
    renderer.setRenderTarget(before);
    stats.stateDraws += 1;
    stats.stateCells += dirty === 'all' ? stats.stateCols * stats.stateRows : dirty.cols * dirty.rows;
    dirty = null;
  };

  // ------------------------------------------------------------------------------------------
  // Uniforms of the blades

  const view = { value: new Vector4(716, 1, 1, 1) };
  const bladeCommon = {
    ...common,
    uSeedShift: ground.seedShift,
    uBladeDensity: { value: [0, 0, 0, 0, 0] },
    uBladeTall: { value: [0, 0, 0, 0, 0] },
    uBladeRule: { value: new Vector4() },
    uBladeRule2: { value: new Vector4() },
    uBladeShape: { value: new Vector4() },
    uBladeLean: { value: new Vector4() },
    uBladeWind: { value: new Vector4() },
    uBladeGust: { value: new Vector4() },
    uBladeSheen: { value: 0 },
    uBladeWindWay: { value: new Vector4(1, 0, 0, 0) },
    uBladePatch: { value: new Vector4(1, 0, 0, 1) },
    uBladeTuft: { value: new Vector4(0, 1, 0, 0) },
    uBladeEar: { value: new Vector4() },
    uBladeTone: { value: new Vector4(1, 1, 0, 0) },
    uBladeStubbleLight: { value: 1 },
    uBladeTipColor: { value: new Color() },
    uBladeEarColor: { value: new Color() },
    uBladeView: view,
    uBladeTipCurve: { value: 1 },
    uFresh: cards.fresh,
    uShadowColor: { value: new Vector4(1, 1, 1, 0) },
  };
  const uniforms = {
    ...bladeCommon,
    ...ground.shade,
    ...ground.overlay,
    uBladeState: { value: stateTarget.texture },
    uBladeLook: { value: lookTarget.texture },
    uBladeStateGrid: { value: new Vector4() },
    uBladeFreshOn: { value: 1 },
    ...blastUniforms,
  };
  ground.grassSeen = { uBladeState: uniforms.uBladeState, uBladeStateGrid: uniforms.uBladeStateGrid };
  const pieceFull = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat, UnsignedByteType);
  pieceFull.minFilter = LinearFilter;
  pieceFull.magFilter = LinearFilter;
  pieceFull.needsUpdate = true;
  const pieceUniforms = {
    ...bladeCommon,
    ...ground.shade,
    uPieceMap: { value: pieceFull as DataTexture },
    uPieceGrid: { value: new Vector4(0, 0, 1, 1) },
    uPieceMiddle: { value: new Vector2() },
    uPieceFull: { value: pieceFull },
  };

  const lin = new Color();
  const applyTune = (): void => {
    // the ground and the blades share the grade colours: the blades' own
    for (let i = 1; i <= 4; i++) common.uCardBase.value[i].set(s(`base${i}`));
    common.uCardBase.value[0].copy(common.uCardBase.value[1]);
    stateUniforms.uBladeReach.value = b('grazedReach');
    bladeCommon.uBladeDensity.value = [0, b('density1'), b('density2'), b('density3'), b('density4')];
    bladeCommon.uBladeTall.value = [0, b('tall1'), b('tall2'), b('tall3'), b('tall4')];
    bladeCommon.uBladeRule.value.set(b('thinFrom'), b('thinTo'), b('shortFrom'), b('shortTo'));
    bladeCommon.uBladeRule2.value.set(b('band'), b('smallest'), b('grazedKeep'), b('stubble'));
    bladeCommon.uBladeShape.value.set(b('spread') * b('spacing'), b('width'), b('widthPx'), b('heightJitter'));
    const rad = Math.PI / 180;
    bladeCommon.uBladeLean.value.set(b('lean'), b('leanJitter'), b('leanAngle') * rad, b('leanSpread') * rad);
    bladeCommon.uBladeWind.value.x = b('wind');
    bladeCommon.uBladeWind.value.y = b('windWaves');
    bladeCommon.uBladeWind.value.z = b('windSpeed');
    bladeCommon.uBladeSheen.value = b('windSheen');
    bladeCommon.uBladeGust.value.set(b('flutter'), b('flutterSpeed'), b('gustSize'), b('gust'));
    bladeCommon.uBladeWindWay.value.set(Math.cos(b('windAngle') * rad), Math.sin(b('windAngle') * rad), b('patchShade'), b('lawnLight'));
    bladeCommon.uBladePatch.value.set(b('patchSize'), b('patch'), b('lawnShare'), b('lawnHeight'));
    lookUniforms.uBladePatch.value.copy(bladeCommon.uBladePatch.value);
    applyBank(tune);
    dirty = 'all';
    bladeCommon.uBladeTuft.value.set(b('patchDensity'), b('tipPatchSize'), b('tipPatch'), b('tipDark'));
    bladeCommon.uBladeEar.value.set(b('earShare'), b('earTall'), b('earFrom'), b('earFull'));
    bladeCommon.uBladeTone.value.set(b('footLight'), b('tipLight'), b('tipWarm'), b('toneJitter'));
    bladeCommon.uBladeStubbleLight.value = b('stubbleLight');
    cards.stubbleLight.value = b('stubbleLight');
    bladeCommon.uBladeTipColor.value.set(s('tipColor'));
    bladeCommon.uBladeEarColor.value.set(s('earColor'));
    bladeCommon.uBladeTipCurve.value = b('tipCurve');
    cutCommon.uCutEdgeOn.value.set(b('cutSoft'), b('cutNoise'), b('cutSpecks'), loosened(sinceCut, b('cutLoose')));
    cutCommon.uCutEdgeShape.value.set(b('cutBite'), b('cutGrain'), b('cutCoarse'), b('patchSoft'));
    view.value.z = b('loopLight');
    view.value.w = b('flash');
    lin.set(tune.get('shadow.color'));
    bladeCommon.uShadowColor.value.set(lin.r, lin.g, lin.b, tune.get('shadow.strength'));
    uniforms.uBladeStateGrid.value.set(stateGrid.value.x, stateGrid.value.y, 1 / stateGrid.value.z, 1 / stateGrid.value.w);
  };

  // ------------------------------------------------------------------------------------------
  // Meshes

  let clumpGeo = new BufferGeometry();
  const buildClump = (): void => {
    const c = makeClump(b('perClump'), b('clumpJitter'), 7717);
    clumpGeo.dispose();
    clumpGeo = new BufferGeometry();
    clumpGeo.setAttribute('position', new Float32BufferAttribute(c.position, 3));
    clumpGeo.setAttribute('aBlade', new Float32BufferAttribute(c.blade, 4));
    stats.perClump = c.blades;
  };

  const material = (piece: boolean): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: bladeVertex,
      fragmentShader: bladeFragment,
      uniforms: piece ? pieceUniforms : uniforms,
      defines: piece ? { BLADE_PIECE: '' } : blastDefines(),
      // On the piece: drawn after the ground and the sheep, still in depth order.
      transparent: piece,
    });

  const instanced = (roots: Float32Array, looks: Float32Array, count: number): InstancedBufferGeometry => {
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', clumpGeo.getAttribute('position'));
    geo.setAttribute('aBlade', clumpGeo.getAttribute('aBlade'));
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

  const blades = mesh('grass blades', material(false));
  growsRound(blades.material as ShaderMaterial);
  wearsThrough(blades.material as ShaderMaterial);
  scene.add(blades);
  const pieceBlades = mesh('grass blades in hand', material(true));
  pieceBlades.renderOrder = 21;
  pieceBlades.visible = false;

  // the carpet look (flowers.on) is compiled in, or not
  const carpet = (): void => carpetDefine([blades.material as Material, pieceBlades.material as Material, lookMaterial], tune.get('flowers.on'));
  carpet();

  // ------------------------------------------------------------------------------------------
  // Which clumps are drawn

  let planting!: Planting;
  let blocks!: CardBlocks;
  let present = new Uint8Array(0);
  let drawnRoots = new Float32Array(4);
  let drawnLooks = new Float32Array(4);
  let pieceRoots = new Float32Array(4);
  let pieceLooks = new Float32Array(4);
  let whole = true;
  let seenEdit = -1;
  let seenGrade = -1;

  const gather = (): void => {
    const geo = blades.geometry as InstancedBufferGeometry;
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

  const readPresence = (rects: readonly { col: number; row: number; cols: number; rows: number }[]): void => {
    const { grade, cols } = ground.grass.levels;
    for (const r of rects) {
      for (let y = r.row; y < r.row + r.rows; y++) {
        const o = y * cols;
        for (let x = r.col; x < r.col + r.cols; x++) present[o + x] = grade[o + x] > 0 ? 1 : 0;
      }
    }
  };

  /** The soft edge along a cut, over the cells that changed (all of it after a new map or reach). */
  const readCutEdge = (rects: readonly FieldRect[], edit = false): void => {
    const levels = ground.grass.levels;
    if (cutWhole) {
      cutWhole = false;
      refreshCutEdge(cutEdge, present, levels.cols, levels.rows, cutRadius());
      cutTex.needsUpdate = true;
      dirty = 'all';
      return;
    }
    const sent: FieldRect[] = [];
    cutEdge.batch += 1;
    for (const r of rects) {
      const ch = updateCutEdge(cutEdge, present, levels.cols, levels.rows, cutRadius(), r, edit);
      if (ch.out) sent.push(ch.out);
      if (ch.cut) {
        if (sinceCut > 0) stats.cuts += 1;
        sinceCut = 0;
      }
    }
    uploadRects(renderer, cutSource, cutTex, sent);
  };

  const readBlocks = (): void => {
    const levels = ground.grass.levels;
    if (whole) {
      whole = false;
      seenEdit = levels.editRevision;
      seenGrade = levels.gradeRevision;
      const all = { col: 0, row: 0, cols: levels.cols, rows: levels.rows };
      readPresence([all]);
      blocks.recount(present, [all]);
      gather();
      cutWhole = true;
      readCutEdge([]);
      return;
    }
    let regather = false;
    for (const kind of ['edit', 'grade'] as const) {
      const rev = kind === 'edit' ? levels.editRevision : levels.gradeRevision;
      const seen = kind === 'edit' ? seenEdit : seenGrade;
      if (rev === seen) continue;
      const rects = levels.changed(seen, kind);
      if (kind === 'edit') seenEdit = rev;
      else seenGrade = rev;
      readPresence(rects);
      if (blocks.recount(present, rects).changed) regather = true;
      readCutEdge(rects, kind === 'edit');
    }
    if (regather) gather();
  };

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
      b('spacing'),
      b('jitter'),
      0.34,
      0.33,
      6151 + seed,
      onPaper,
    );
    stats.planted = planting.count;
    stats.perSquareMetre = bladesPerSquareMetre(b('spacing'), b('perClump'));
    drawnRoots = new Float32Array(Math.max(4, 4 * planting.count));
    drawnLooks = new Float32Array(Math.max(4, 4 * planting.count));
    pieceRoots = new Float32Array(Math.max(4, 4 * planting.count));
    pieceLooks = new Float32Array(Math.max(4, 4 * planting.count));
    blades.geometry.dispose();
    blades.geometry = instanced(drawnRoots, drawnLooks, 0);
    pieceBlades.geometry.dispose();
    pieceBlades.geometry = instanced(pieceRoots, pieceLooks, 0);
    present = new Uint8Array(levels.cols * levels.rows);
    blocks = createCardBlocks(levels.cols, levels.rows, BLOCK);
    whole = true;
  };

  buildClump();
  sizeState();
  plantAll();
  applyTune();

  let replant = false;
  ground.grass.onReset(() => {
    sizeState();
    buildCutEdge();
    replant = true;
  });
  tune.onChange((path) => {
    if (/^grassBlades\.(spacing|jitter)$/.test(path)) replant = true;
    if (/^grassBlades\.(perClump|clumpJitter)$/.test(path)) {
      buildClump();
      replant = true;
    }
    if (path === 'flowers.on') carpet();
    if (path === 'grassBlades.cutWidth') cutWhole = true;
    applyTune();
  });
  const buffer = new Vector2();
  // After the cards' own tick (installed first): the field is up to date for this frame.
  time.onTick((dt, now) => {
    if (replant) {
      replant = false;
      plantAll();
      applyTune();
    }
    readBlocks();
    if (cutWhole) readCutEdge([]);
    // the newest cut loosens; once it is as soft as the rest its band is drawn once more, then left
    const loose = loosened(sinceCut, b('cutLoose'));
    cutLoosening = cutCommon.uCutEdgeOn.value.w < 1 || loose < 1;
    cutCommon.uCutEdgeOn.value.w = loose;
    stats.cutLoose = loose;
    sinceCut = Math.min(99, sinceCut + dt);
    drawState();
    if (renderer) {
      renderer.getDrawingBufferSize(buffer);
      view.value.x = buffer.y;
      view.value.y = renderer.getPixelRatio();
    }
    bladeCommon.uBladeWind.value.w = now;
  });

  // ------------------------------------------------------------------------------------------
  // The piece in hand carries the blades that stood on it

  const dress = (pv: PieceView, piece: Piece): void => {
    const r = pv.rect;
    pieceUniforms.uPieceMap.value = pv.map;
    pieceUniforms.uPieceGrid.value.set(r.x, r.y, 1 / r.z, 1 / r.w);
    pieceUniforms.uPieceMiddle.value.set(piece.x, piece.z);
    // Cells without grass read as full: a blade that strays over the piece's edge keeps its height.
    const bytes = new Uint8Array(piece.cols * piece.rows);
    for (let i = 0; i < bytes.length; i++) bytes[i] = piece.grade[i] > 0 ? Math.round(255 * piece.full[i]) : 255;
    pieceFull.dispose();
    pieceFull.image = { data: bytes, width: piece.cols, height: piece.rows };
    pieceFull.unpackAlignment = 1;
    pieceFull.needsUpdate = true;
    // clumps whose middle is up to a clump radius outside still have blades on the piece
    const pad = b('spread') * b('spacing');
    const geo = pieceBlades.geometry as InstancedBufferGeometry;
    geo.instanceCount = plantedIn(planting, r.x - pad, r.y - pad, r.z + 2 * pad, r.w + 2 * pad, pieceRoots, pieceLooks);
    (geo.getAttribute('aRoot') as InstancedBufferAttribute).needsUpdate = true;
    (geo.getAttribute('aLook') as InstancedBufferAttribute).needsUpdate = true;
  };

  const before = ground.dressPiece;
  ground.dressPiece = (pv) => {
    before?.(pv);
    pv.pivot.add(pieceBlades);
    const { show, relook } = pv;
    pv.show = (piece, levels) => {
      show(piece, levels);
      dress(pv, piece);
      pieceBlades.visible = true;
    };
    pv.relook = (piece, levels, dcol, drow) => {
      relook(piece, levels, dcol, drow);
      pieceBlades.visible = false;
    };
  };

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({ state: () => ({ grassLook: { kind: 'blades', blades: { ...stats } } }) });
  });

  return stats;
}

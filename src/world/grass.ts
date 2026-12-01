import { Box2, DataTexture, LinearFilter, RedFormat, RGBAFormat, UnsignedByteType, Vector2, Vector4 } from 'three';
import type { WebGLRenderer } from 'three';
import type { Ctx } from '../main';
import { wornAt, wornNear } from '../grass/earth';
import { biteThinning, grazeSpread } from './bite';
import { createLevels, GRADE_MAX } from './levels';
import type { Levels, Rect } from './levels';
import { mulberry32 } from './layout';
import { blobOutline, greenMeadow, meadowReach, meadowSpots, seedMeadow } from './meadow';
import type { MeadowParams } from './meadow';
import { growOut } from './grow-out';
import type { GrowOut } from './grow-out';
import { frontReach, readMapShape } from './params';
import { rasterize } from './raster';
import { tilesOf } from './tiles';
import { parseVariants } from './variant';
import { balanceVariant } from './variant-balance';
import { yardOf } from './yard';
import { sowable, sowPatch } from '../shop/sow';

/** A byte of the texture's red channel per grade: 0, 51, 102, 153, 204 (the shader multiplies by 5). */
export const GRADE_TEXEL = 51;
/** A spot of a ring that grows out begins to show this long after its cell comes up: by then everything that draws it has it (seconds). */
const SEEN_AFTER = 0.15;
/** The growing is spread over this many frames: each frame grows one slice of the blocks. */
const SLICES = 15;

export interface Grass {
  /** What grass grows where (levels.ts). Replaced when the map changes size or the seed changes. */
  readonly levels: Levels;
  /** For the ground material (names as in glsl/turf.ts levelsPars). */
  uniforms: {
    uLevels: { value: DataTexture };
    uLevelGrid: { value: Vector4 };
    /** Better grass coming in softly (glsl/turf.ts grFaded); x above 0 while it does. */
    uLevelFade: { value: Vector4 };
    /** The meadow growing out over the soil, softly (glsl/turf.ts grGrown); uGrowIn.x above 0 while it does. */
    uGrowWhen: { value: DataTexture };
    uGrowIn: { value: Vector4 };
    /** The grass cards' field as it was when that growing began (src/grass/cards fills it; one texel until then). */
    uFieldWas: { value: DataTexture };
    /** Paving laid over the grass (./tiles.ts). */
    uTiles: { value: Vector4 };
    uTileFrom: { value: Vector4 };
  };
  /** Send what changed in the levels to the texture. Everyone who draws with it calls this first. */
  sync(): void;
  /** Bare soil and the opening meadow again. */
  reset(): void;
  /** Called with the new levels after a reset or a change of map. */
  onReset(fn: () => void): void;
  /** Let this many seconds of growing pass at once (tests and screenshots). */
  growFor(seconds: number): void;
}

/**
 * Upload part of a data texture: copyTextureToTexture from a second texture over the same bytes
 * that is never drawn with, which makes three.js send just that rectangle from memory.
 */
export function uploadRects(renderer: WebGLRenderer | undefined, cpu: DataTexture, gpu: DataTexture, rects: readonly Rect[]): void {
  if (!renderer || rects.length === 0) return;
  const box = new Box2();
  const at = new Vector2();
  for (const r of rects) {
    if (r.cols <= 0 || r.rows <= 0) continue;
    box.min.set(r.col, r.row);
    box.max.set(r.col + r.cols, r.row + r.rows);
    at.set(r.col, r.row);
    renderer.copyTextureToTexture(cpu, gpu, box, at);
  }
}

/** The rectangles grown by `pad` cells on every side, kept on a grid of cols x rows. */
function padRects(rects: readonly Rect[], pad: number, cols: number, rows: number): Rect[] {
  return rects.map((r) => {
    const col = Math.max(0, r.col - pad);
    const row = Math.max(0, r.row - pad);
    return { col, row, cols: Math.min(cols, r.col + r.cols + pad) - col, rows: Math.min(rows, r.row + r.rows + pad) - row };
  });
}

/**
 * The grass on the ground: the grid of grades and fullness, the texture the shaders read it
 * through (one RGBA byte texel a cell, linear filtering: r = grade softened over a few cells so
 * an edge can be drawn anywhere inside a cell, g = fullness, 1 on soil), the clock that lets it grow, and
 * ctx.grass for everyone who only wants to know what grows at a point or wants to graze it.
 */
export function buildGrass(ctx: Ctx): Grass {
  const { tune, time } = ctx;
  let levels!: Levels;
  let bytes!: Uint8Array;
  const texture = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  /** The same bytes, never drawn: the source of the partial uploads. */
  const source = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  /** When the edge of a meadow that grows out gets to each cell (a byte a cell; one texel until the first time). */
  const growWhen = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  growWhen.needsUpdate = true;
  const fieldWas = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  fieldWas.needsUpdate = true;
  const uniforms = {
    uLevels: { value: texture },
    uLevelGrid: { value: new Vector4() },
    uLevelFade: { value: new Vector4() },
    uGrowWhen: { value: growWhen },
    uGrowIn: { value: new Vector4() },
    uFieldWas: { value: fieldWas },
    ...tilesOf(tune).field,
    ...yardOf(tune).field,
  };
  /** ?variant=grassin=pop|crisp. pop: better grass and the bigger meadow come as they did (a hard front over the grade below, the ring in lots of cells). */
  const grassIn = typeof window !== 'undefined' ? parseVariants(window.location.search).grassin : '';
  const pop = grassIn === 'pop';
  /** ?variant=grassin=crisp: the ring grows out smoothly, its edge cut clean all the way (no soft band). */
  const crisp = grassIn === 'crisp';
  /**
   * The first level's one grass card (balance=new) buys the best grass, but it looks like grade 2:
   * the grades the sheep eat stay as bought, only what is drawn of grade 3 is grade 2's.
   * ?variant=grasslook=3: drawn as grade 3, as it was.
   */
  const asked = typeof window !== 'undefined' ? parseVariants(window.location.search) : {};
  const lookTwo = typeof window !== 'undefined' && balanceVariant(window.location.search) === 'new' && asked.grasslook !== '3';
  /** Set once that card's grass is bought (a sweep to grade 3 with lookTwo): grade 3 is drawn as 2 from then on. */
  let capped = false;
  const looks = (g: number): number => (capped && g === 3 ? 2 : g);
  /** ... and its ring only as big as grade 2's (tune meadow.lookSize 2; ?variant=grassring=2|3 wins). */
  const ringTwo = (): boolean => (asked.grassring === '2' ? true : asked.grassring === '3' ? false : tune.get('meadow.lookSize') === 2);
  const listeners: (() => void)[] = [];
  let uploaded = 0;
  let rowBuf = new Float32Array(1);
  /** With meadow.sized: the grade from which each cell is grass (0: never), and the ring that is growing now. */
  let reach: Uint8Array | null = null;
  let out: GrowOut | null = null;
  /** What is seen of that ring: seconds since it began, and when the last of it is all there (growStart below). */
  let grown: { t: number; end: number } | null = null;
  /** The grade the meadow had before the sweep that is going (1 as it opens). */
  let had = 1;

  /** Work out the texels of a rectangle from the levels: the grade softened with a 1 4 6 4 1 kernel each way, and the fullness. */
  const fill = (rect: Rect): void => {
    const { cols, rows, grade, full } = levels;
    const r0 = Math.max(0, rect.row - 2);
    const r1 = Math.min(rows, rect.row + rect.rows + 2);
    const w = rect.cols;
    if (rowBuf.length < (r1 - r0) * w) rowBuf = new Float32Array((r1 - r0) * w);
    for (let r = r0; r < r1; r++) {
      const o = r * cols;
      for (let c = rect.col; c < rect.col + w; c++) {
        const m2 = looks(grade[o + Math.max(0, c - 2)]);
        const m1 = looks(grade[o + Math.max(0, c - 1)]);
        const p1 = looks(grade[o + Math.min(cols - 1, c + 1)]);
        const p2 = looks(grade[o + Math.min(cols - 1, c + 2)]);
        rowBuf[(r - r0) * w + c - rect.col] = (m2 + 4 * m1 + 6 * looks(grade[o + c]) + 4 * p1 + p2) / 16;
      }
    }
    for (let r = rect.row; r < rect.row + rect.rows; r++) {
      const at = (k: number): number => (Math.min(r1 - 1, Math.max(r0, r + k)) - r0) * w;
      const [m2, m1, z, p1, p2] = [at(-2), at(-1), at(0), at(1), at(2)];
      for (let c = rect.col; c < rect.col + w; c++) {
        const x = c - rect.col;
        const soft = (rowBuf[m2 + x] + 4 * rowBuf[m1 + x] + 6 * rowBuf[z + x] + 4 * rowBuf[p1 + x] + rowBuf[p2 + x]) / 16;
        const i = r * cols + c;
        bytes[4 * i] = Math.round(soft * GRADE_TEXEL);
        // Soil reads as full: grass that strays over an edge keeps its height.
        bytes[4 * i + 1] = grade[i] > 0 ? Math.round(full[i] * 255) : 255;
        bytes[4 * i + 2] = 0;
        bytes[4 * i + 3] = 255;
      }
    }
  };

  const upload = (): void => {
    if (levels.revision === uploaded) return;
    const rects = padRects(levels.changed(uploaded), 2, levels.cols, levels.rows);
    uploaded = levels.revision;
    for (const r of rects) fill(r);
    uploadRects(ctx.renderer, source, texture, rects);
  };

  const applyRules = (): void => {
    if (!levels) return;
    const r = levels.rules;
    r.regrow = tune.get('growth.regrow');
    r.spread = tune.get('growth.spread') / 60;
    r.sproutFull = tune.get('growth.sproutFull');
    r.sproutTime = tune.get('growth.sproutTime');
    r.ragged = tune.get('growth.ragged');
    r.shortAt = tune.get('growth.shortAt');
    r.shortBites = tune.get('growth.shortBites');
    r.shortFood = tune.get('growth.shortFood');
    r.wearUneven = tune.get('growth.wearUneven');
    r.regrowBare = tune.get('growth.regrowBare');
    r.biteRagged = tune.get('growth.biteRagged');
    r.pourTime = tune.get('growth.pourTime');
    r.pourStart = tune.get('growth.pourStart');
    r.pourThrough = tune.get('growth.pourThrough');
    r.pourReach = tune.get('growth.pourReach');
    r.food = [0, tune.get('growth.food1'), tune.get('growth.food2'), tune.get('growth.food3'), tune.get('growth.food4')];
  };

  const meadowParams = (): MeadowParams => ({
    seed: tune.get('world.seed'),
    spread: tune.get('meadow.spread'),
    wobble: tune.get('meadow.wobble'),
    seedX: tune.get('meadow.seedX'),
    seedZ: tune.get('meadow.seedZ'),
    seedRadius: tune.get('meadow.seedRadius'),
    shortRadius: tune.get('meadow.shortRadius'),
    shortFull: tune.get('meadow.shortFull'),
    green: greenMeadow(tune),
  });

  const rebuild = (): void => {
    const shape = readMapShape(tune);
    levels = createLevels(shape, undefined, frontReach(tune), Math.round(tune.get('world.seed')));
    applyRules();
    out = null;
    had = 1;
    capped = false;
    grown = null;
    uniforms.uGrowIn.value.set(0, 0, 0, 0);
    reach = tune.get('meadow.sized')
      ? meadowReach(levels, shape, {
          seed: tune.get('world.seed'),
          shares: [tune.get('meadow.size1'), tune.get('meadow.size2'), tune.get('meadow.size3')],
          rim: tune.get('meadow.sizeRim'),
          bays: tune.get('meadow.sizeBays'),
          nooks: tune.get('meadow.sizeNooks'),
          tufts: tune.get('meadow.sizeTufts'),
          tuftFar: tune.get('meadow.sizeTuftFar'),
          tuftSize: tune.get('meadow.sizeTuftSize'),
        })
      : null;
    seedMeadow(levels, shape, meadowParams(), reach ?? undefined);
    bytes = new Uint8Array(4 * levels.cols * levels.rows);
    fill({ col: 0, row: 0, cols: levels.cols, rows: levels.rows });
    uploaded = levels.revision;
    texture.dispose();
    texture.image = { data: bytes, width: levels.cols, height: levels.rows };
    source.image = { data: bytes, width: levels.cols, height: levels.rows };
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    uniforms.uLevelGrid.value.set(
      levels.x0,
      levels.z0,
      1 / (levels.cols * levels.cell),
      1 / (levels.rows * levels.cell),
    );
    for (const fn of listeners) fn();
  };

  rebuild();
  let stale = false;
  tune.onChange((path) => {
    if (path.startsWith('world.') || path.startsWith('meadow.') || path === 'green.on' || path.startsWith('deckle.front')) stale = true;
    if (path.startsWith('growth.')) applyRules();
  });
  let slice = 0;
  time.onTick((dt) => {
    if (stale) {
      stale = false;
      rebuild();
    }
    // Grass a paste could not fit flows out on the game clock, whatever the growth speed.
    if (levels.pouring) levels.pour(dt);
    const speed = tune.get('growth.speed');
    if (speed > 0 && dt > 0) levels.grow(dt * speed * SLICES, SLICES, slice);
    slice = (slice + 1) % SLICES;
    sweepOn(dt);
    fadeOn(dt);
    growOn(dt);
    if (out && dt > 0 && out.step(dt, (cells, grade) => levels.sprout(cells, grade))) out = null;
  });

  /** The whole meadow a grade better, swept over from the right (ctx.grass.sweep). */
  let sweep: { grade: number; t: number; x: number } | null = null;
  const sweepReach = (): number => tune.get('world.width') / 2 + frontReach(tune) + tune.get('market.sweepRagged');
  const sweepOn = (dt: number): void => {
    if (!sweep || !(dt > 0)) return;
    sweep.t += dt;
    const reach = sweepReach();
    const u = Math.min(1, sweep.t / Math.max(0.05, tune.get('market.sweepTime')));
    // (on past the far side by the length of the wave behind the front)
    const x = reach - (2 * reach + tune.get('market.sweepWave')) * u;
    levels.raise(sweep.grade, u >= 1 ? -Infinity : x, sweep.x, tune.get('market.sweepRagged'));
    sweep.x = x;
    if (u >= 1) sweep = null;
  };

  // What is seen of a sweep: the cells take their grade at the front, as they always did, and the
  // better grass shows behind it little by little (glsl/turf.ts grFaded): at any spot over
  // market.sweepFade seconds, so a soft band and no edge goes over the meadow. It goes on at the
  // sweep's speed after the sweep is done, until the last of the band is off the far side.
  let fade: { prev: number; t: number } | null = null;
  const fadeOn = (dt: number): void => {
    const u = uniforms.uLevelFade.value;
    if (!fade) {
      if (u.x !== 0) u.set(0, 0, 0, 0);
      return;
    }
    if (dt > 0) fade.t += dt;
    const reach = sweepReach();
    const speed = (2 * reach + tune.get('market.sweepWave')) / Math.max(0.05, tune.get('market.sweepTime'));
    const wide = Math.max(0.5, speed * tune.get('market.sweepFade'));
    const wander = tune.get('market.sweepWander');
    // (it begins where the furthest cell the ragged front has reached is)
    const from = reach - speed * fade.t - tune.get('market.sweepRagged');
    if (!(tune.get('market.sweepFade') > 0) || from + wander + wide < -reach - 1) {
      fade = null;
      u.set(0, 0, 0, 0);
      return;
    }
    u.set(fade.prev, from, wide, wander);
  };

  // What is seen of the ring a bigger meadow grows by: the cells come up in lots (growOut), and each
  // spot shows from nothing to all of it in meadow.growIn seconds from when the edge gets to it
  // (glsl/turf.ts grGrown), so the edge runs out over the soil and nothing is there all at once.
  const growStart = (ring: GrowOut): void => {
    const takes = pop ? 0 : tune.get('meadow.growIn');
    if (!(takes > 0) || !(ring.last > 0)) {
      grown = null;
      uniforms.uGrowIn.value.set(0, 0, 0, 0);
      return;
    }
    const n = levels.cols * levels.rows;
    const bytes = new Uint8Array(n);
    // A byte is so many seconds; 0 = there already (and what lies within the softening of the
    // grades round the grass there is: that shows before anything grows, and stays as it is).
    const unit = (ring.last + SEEN_AFTER + takes) / 254;
    const near = 3 * levels.cell;
    for (let i = 0; i < n; i++) {
      if (ring.far[i] <= near) continue;
      bytes[i] = Math.min(255, Math.max(1, Math.ceil((ring.when[i] + SEEN_AFTER + takes) / unit)));
    }
    growWhen.dispose();
    growWhen.image = { data: bytes, width: levels.cols, height: levels.rows };
    growWhen.minFilter = LinearFilter;
    growWhen.magFilter = LinearFilter;
    growWhen.generateMipmaps = false;
    growWhen.needsUpdate = true;
    // (the edge is soft for a little longer than a spot takes: glsl/turf.ts grGrowSoft)
    grown = { t: 0, end: ring.last + SEEN_AFTER + 1.7 * takes + 0.1 };
    uniforms.uGrowIn.value.set(1e-4, takes, 255 * unit, crisp ? 0 : Math.max(0, tune.get('meadow.growSoft')));
  };
  const growOn = (dt: number): void => {
    if (!grown) return;
    if (dt > 0) grown.t += dt;
    if (grown.t >= grown.end) {
      grown = null;
      uniforms.uGrowIn.value.set(0, 0, 0, 0);
      return;
    }
    uniforms.uGrowIn.value.x = Math.max(1e-4, grown.t);
  };

  const growFor = (seconds: number): void => {
    // One second at a time: well inside how fast anything grows (a sprout takes growth.sproutTime).
    const step = Math.min(1, Math.max(0.05, tune.get('growth.sproutTime') / 2));
    let left = seconds;
    while (left > 1e-9) {
      const dt = Math.min(step, left);
      levels.grow(dt);
      left -= dt;
    }
  };

  let sown = 1;
  ctx.grass = {
    // (trodden earth under the first level's things is soil to everyone)
    gradeAt: (x, z) => (wornAt(x, z) ? 0 : levels.gradeAt(x, z)),
    fullnessAt: (x, z) => (wornAt(x, z) ? 0 : levels.fullnessAt(x, z)),
    // A mouth wider than growth.biteRadius spreads the same bite thinner over more grass: the
    // food a bite brings is the same, the grazed patch is larger and goes down slower.
    graze: (x, z, radius, amount) => {
      const worn = wornNear(x, z, radius * (1 + tune.get('growth.biteRagged'))) ? wornAt : null;
      return grazeSpread(levels, x, z, radius, amount, biteThinning(tune.get('growth.biteRadius'), tune.get('sheep.grazeRadius')), worn);
    },
    clear: (x, z, radius) => void levels.graze(x, z, radius, 1e4),
    levelAt: (x, z) => (wornAt(x, z) ? 0 : levels.gradeAt(x, z)),
    sow: (x, z, grade, radius) => {
      if (!sowable(levels, x, z)) return false;
      const p = { radius, wobble: tune.get('shop.sowWobble'), full: tune.get('shop.sowFull'), edge: tune.get('shop.sowEdge') };
      sowPatch(levels, x, z, Math.min(GRADE_MAX, Math.max(1, Math.round(grade))), p, mulberry32((sown++ * 0x9e3779b1) ^ 0x5eed));
      return true;
    },
    sweep: (grade) => {
      // (one still going is finished first)
      if (sweep) levels.raise(sweep.grade, -Infinity, Infinity);
      if (out) out.step(Infinity, (cells, g) => levels.sprout(cells, g));
      const g = Math.min(GRADE_MAX, Math.max(1, Math.round(grade)));
      if (lookTwo && g === 3) capped = true;
      // (and the meadow is bigger by a ring, which grows out of its edge behind the front)
      out = reach
        ? growOut(levels, reach, Math.round(grade), {
            from: sweepReach(),
            speed: (2 * sweepReach() + tune.get('market.sweepWave')) / Math.max(0.05, tune.get('market.sweepTime')),
            pace: tune.get('meadow.growOutPace'),
            ragged: tune.get('meadow.growOutRagged'),
            seed: Math.round(tune.get('world.seed')),
          },
          // (drawn as grade 2, the meadow may stop where grade 2's would)
          capped && g === 3 && ringTwo() ? 2 : Math.round(grade),
        )
        : null;
      if (out) growStart(out);
      sweep = { grade: g, t: 0, x: Infinity };
      // (what is seen of it, in the grades as drawn: over the grade the meadow had, which is more
      // than one below when the best grass is bought at once)
      // (nothing to see when what is drawn stays as it was: grade 2 bought over with grade 3 drawn as 2)
      const seen = looks(g);
      const was = looks(had);
      const prev = pop ? seen - 1 : Math.max(1, Math.min(was, seen - 1));
      had = g;
      fade = seen > 1 && (!capped || seen > was) && tune.get('market.sweepFade') > 0 ? { prev, t: 0 } : null;
      fadeOn(0);
    },
    // (the grade as drawn: the petals thrown up along its front are that grade's)
    swept: () => (sweep ? { x: sweep.x === Infinity ? sweepReach() : sweep.x, share: Math.min(1, sweep.t / Math.max(0.05, tune.get('market.sweepTime'))), grade: looks(sweep.grade) } : null),
  };

  // Test hooks: grazing and the clock by hand, and how much of each grade there is.
  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      grazeAt: (x, z, r, amount) => levels.crop(x, z, r, amount),
      growFor,
      fullnessAt: (x, z) => levels.fullnessAt(x, z),
      // fill(grade): every spot of the paper that grade at once, full (frame-time measurements of the worst case).
      state: () => ({ grass: { grades: levels.areas(), fullness: levels.fullness(), amounts: levels.amounts(), lost: levels.lost, pouring: levels.pouring, fill: fillAll, meadow: meadowAt, fading: uniforms.uLevelFade.value.x, growing: uniforms.uGrowIn.value.x, drawn3: looks(3) } }),
    });
    if (window.__game.params.dev.has('grades')) plantGrades();
  });

  /** The meadow as it opens (1), or better grass swept over it (the panel). */
  const meadowAt = (grade: number): void => {
    sweep = null;
    fade = null;
    fadeOn(0);
    if (grade <= 1) rebuild();
    else ctx.grass.sweep(grade);
  };

  const fillAll = (grade: number): void => {
    const all = { col: 0, row: 0, cols: levels.cols, rows: levels.rows, data: new Uint16Array(levels.cols * levels.rows).fill(256) };
    levels.plant(all, Math.min(GRADE_MAX, Math.max(1, Math.round(grade))), 1);
  };

  /** ?dev=grades: a patch of grade 3 and one of grade 4 on the big meadow, beside the grade-2 seed. */
  const plantGrades = (): void => {
    const spots = meadowSpots(readMapShape(tune), meadowParams());
    const base = spots.seed ?? { x: 0, z: 0, r: 1.3 };
    const rnd = mulberry32(0x3a4);
    for (const [g, dx] of [
      [3, 3.2],
      [4, 6.2],
    ] as const) {
      const cover = rasterize(levels, blobOutline(rnd, base.x + dx, base.z - 0.4, 1.2, 1.2, 0.14, 48));
      if (cover) levels.plant(cover, Math.min(GRADE_MAX, g), 1);
    }
  };

  return {
    get levels() {
      return levels;
    },
    uniforms,
    sync: upload,
    reset: rebuild,
    onReset(fn) {
      listeners.push(fn);
    },
    growFor,
  };
}

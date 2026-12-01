// The milk bars as drawn (no rules here; ./milk.ts has them), shapes made in code: a stand (two
// boards with a round top and a thin golden line, each on a grey foot, a fat rail between them
// low at the front and a thin one behind) and on it a row of glass bottles hung teat down, leaning
// back on the rails: a golden collar, a teat, and the milk seen through the glass.
//   - The milk stands as high in a bottle as there are sips left in it: a step lower at every sip
//     (past it and back; the bottle rocks on its rail and gives a shake, and two bubbles go up
//     through the milk), none in an empty one, which is only glass all the wait
//     (level2.milkRefill).
//   - Full again, the milk comes up from the teat's end in three gulps, the bottle swelling at
//     each and a bubble going up, and then springs once (our bounce).
//   - A new stand comes with a small bounce, its bottles with it.
//   - Bought again, the stand grows: its two ends slide apart, a little past where they stop and
//     back, the rails drawn out between them; the bottles that were there hang where they hung. Then the new bottles come out on the rail,
//     one after the other, from nothing to their size and a little past it, full; and all of it
//     gives the small bounce a new stand comes with.
// The colours are the models' (tune level2Models: standShell for the stand, fence for its
// feet, accent for the gold, glass* for the glass), seen through their three tones (light, mid,
// dark); the milk is its own cream (`milk`, as it is set, in the sun and in half light; in the
// shade a little towards the gold). The sizes tune level2Models.milk*, the places the rules'
// (level2.milk*).
import { Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, Path, Shape, SphereGeometry, Vector2 } from 'three';
import type { BufferGeometry, Material } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { bounce, springTo, swing, track } from '../stations/curves';
import type { Spring } from '../stations/curves';
import { milkCount, milkEnds, milkNumbers } from './milk';
import type { Milk } from './milk';

export interface MilkView {
  step(dt: number): void;
  /** For tests: stands and bottles drawn now, how high the milk is drawn in each bottle out (0 .. 1), and how long the stand is drawn (m; 0: none). */
  state(): { bars: number; bottles: number; levels: number[]; long: number };
}

/** Along a bottle from its teat's tip, for a bottle 1 across (shares of its width): the teat, the collar, the neck up to the shoulder. */
const TEAT = 0.46;
const COLLAR = 0.22;
const NECK = 0.44;
/** The collar and the neck are this share of the bottle across. */
const COLLAR_WIDE = 0.74;
const NECK_WIDE = 0.6;
/** The milk is this share of the glass across; a full bottle has this much air at its end (a share of its width). */
const MILK_WIDE = 0.9;
const AIR = 0.3;
/** In the shade the milk is this much of the way to the gold. */
const MILK_SHADE = 0.2;
/** The milk follows what is left on a spring (so many swings a second, so damped: past it and back); a sip's shake lasts so long (s) and is so much; the bottle rocks by so many rad. */
const FOLLOW = 3.2;
const FOLLOW_DAMP = 0.5;
const SHAKE = 0.3;
const SHAKE_BY = 0.08;
const ROCK = 0.13;
/** Full again: the milk is up in so many seconds, in gulps that begin at these shares of it (the bottle swells at each, so long, so much), and then the bottle springs so long, so much. */
const FILL = 0.9;
const GULPS = [0, 0.42, 0.76] as const;
const GULP = 0.24;
const GULP_BY = 0.09;
const SPRING = 0.5;
const SPRING_BY = 0.16;
/** A bubble goes up through the milk in so many seconds, the second one so much later; they are so big (shares of the bottle's width). */
const BUBBLE = 0.5;
const BUBBLE_LATER = 0.11;
const BUBBLES = [0.085, 0.055] as const;
/** The rail the collars lie on is this fat (m); the one behind 0.6 of it. */
const RAIL = 0.46;
/** A new stand's bounce: so long, so much. */
const COME = 0.5;
const COME_BY = 0.16;

/** A shape turned round its length, which runs along +y from 0: `points` are [how far along, how far out]. */
function turned(points: readonly (readonly [number, number])[], segments = 20): BufferGeometry {
  return new LatheGeometry(
    points.map(([along, out]) => new Vector2(out, along)),
    segments,
  );
}

/** A board with a round top, `wide` across (z) and `high` to its top, `thick` through (x), standing on y = 0. */
function board(wide: number, high: number, thick: number, edge: number): BufferGeometry {
  const r = wide / 2 - edge;
  const s = new Shape();
  s.moveTo(-r, edge);
  s.lineTo(r, edge);
  s.lineTo(r, high - wide / 2);
  s.absarc(0, high - wide / 2, r, 0, Math.PI, false);
  s.lineTo(-r, edge);
  const g = new ExtrudeGeometry(s, { depth: thick - 2 * edge, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 3, curveSegments: 14 });
  g.translate(0, 0, -(thick - 2 * edge) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** The thin line on a board's face: the board's outline `inset` in, `line` wide, lying on x = 0 and `raised` thick towards +x. */
function line(wide: number, high: number, inset: number, width: number, raised: number): BufferGeometry {
  const arch = (r: number, foot: number): Vector2[] => {
    const pts: Vector2[] = [new Vector2(-r, foot)];
    for (let k = 0; k <= 16; k++) {
      const a = Math.PI - (k / 16) * Math.PI;
      pts.push(new Vector2(Math.cos(a) * r, high - wide / 2 + Math.sin(a) * r));
    }
    pts.push(new Vector2(r, foot));
    return pts;
  };
  const outer = wide / 2 - inset;
  const s = new Shape(arch(outer, inset));
  s.holes.push(new Path(arch(outer - width, inset + width).reverse()));
  const g = new ExtrudeGeometry(s, { depth: raised, bevelEnabled: false, curveSegments: 4 });
  g.rotateY(Math.PI / 2);
  return g;
}

/** The stand grows to its new length in so long (s); then a new bottle comes out every so long, each in so long. */
const GROW = 0.35;
const OUT_EVERY = 0.12;
const OUT = 0.3;

export interface MilkViewParts {
  /** The stand has grown and comes down with its bounce now: dust round its foot. */
  grown?: () => void;
}

export function buildMilkView(tune: Tune, parent: Group, milk: Milk, parts: MilkViewParts = {}): MilkView {
  const size = (k: string): number => tune.get(`level2Models.${k}` as 'level2Models.milkHigh');
  const rules = (k: string): number => tune.get(`level2.${k}` as 'level2.milkTeat');
  const paint = (k: string): string => tune.get(`level2Models.${k}` as 'level2Models.accent') as string;
  /** A thing's colour through the models' three tones. */
  const tones = (colour: Color): { light: string; mid: string; dark: string } => {
    const tone = (k: 'light' | 'mid' | 'dark'): string => `#${colour.clone().multiply(new Color(paint(k))).getHexString()}`;
    return { light: tone('light'), mid: tone('mid'), dark: tone('dark') };
  };
  // (the teat: the gold, paler)
  const colours = {
    stand: () => new Color(paint('standShell')),
    foot: () => new Color(paint('fence')),
    gold: () => new Color(paint('accent')),
    teat: () => new Color(paint('accent')).lerp(new Color(paint('standShell')), 0.5),
  };
  // (the milk: a light cream, as light in half light as in the sun; in the shade warmer, with more of the gold in it, not greyer)
  const milkTones = (): { light: string; mid: string; dark: string } => {
    const cream = new Color(paint('milk'));
    return { light: `#${cream.getHexString()}`, mid: `#${cream.getHexString()}`, dark: `#${cream.clone().lerp(new Color(paint('accent')), MILK_SHADE).getHexString()}` };
  };
  const milkToon = createToon(tune, { ...PLAIN_LOOK, ...milkTones() });
  const toons = Object.fromEntries((Object.keys(colours) as (keyof typeof colours)[]).map((k) => [k, createToon(tune, { ...PLAIN_LOOK, ...tones(colours[k]()) })])) as Record<keyof typeof colours, ReturnType<typeof createToon>>;
  // the glass and its bright streaks: unlit and see-through, as the cloning machine's jar
  const glassMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const shineMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const bubbleMat = new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.9 });
  const looks = (): void => {
    for (const k of Object.keys(colours) as (keyof typeof colours)[]) toons[k].set(tones(colours[k]()));
    milkToon.set(milkTones());
    glassMat.color.set(paint('glass'));
    glassMat.opacity = size('milkGlass');
    shineMat.color.set(paint('glassShineColor'));
    shineMat.opacity = size('glassShine');
    bubbleMat.color.set(paint('glassShineColor'));
  };
  looks();
  let shapesKey = '';
  tune.onChange((path) => {
    if (path.startsWith('level2Models.')) looks();
  });

  const root = new Group();
  root.name = 'level2-milk';
  addToScene(parent, root, { cast: true });

  // ----- the shapes, made again when a size is changed
  interface Shapes {
    board: BufferGeometry;
    line: BufferGeometry;
    foot: BufferGeometry;
    teat: BufferGeometry;
    collar: BufferGeometry;
    glass: BufferGeometry;
    edge: BufferGeometry;
    shine: BufferGeometry;
    neck: BufferGeometry;
    body: BufferGeometry;
    bubble: BufferGeometry;
    /** The milk's body is this long in a full bottle (m), and begins this far along the bottle. */
    bodyLong: number;
    bodyFrom: number;
  }
  let shapes: Shapes | null = null;
  /**
   * The stand: its two ends and its rails (each 1 long, drawn out to the length there is); the
   * bottles it was last drawn with, its ends along the bar from its
   * middle as drawn (m), when it came (or last bounced), and its growing: since when, from which
   * ends.
   */
  interface Stand {
    group: Group;
    ends: [Group, Group];
    rails: Mesh[];
    count: number;
    from: number;
    to: number;
    born: number;
    grew: { at: number; from: number; to: number } | null;
    dust: boolean;
  }
  let stand: Stand | null = null;
  /** `out`: when it comes out on the rail of a stand that grew (left out: it came with the stand). */
  const bottles: { group: Group; tilted: Group; neck: Mesh; body: Mesh; bubbles: Mesh[]; level: Spring; shown: number; out?: number }[] = [];
  const mesh = (g: BufferGeometry, m: Material, cast = true): Mesh => {
    const out = new Mesh(g, m);
    out.castShadow = cast;
    return out;
  };

  const makeShapes = (): Shapes => {
    const wide = size('milkBottleWide');
    const long = size('milkBottleLong');
    const r = wide / 2;
    const deep = rules('milkDeep');
    const boardWide = deep * 0.84;
    const from = (TEAT + COLLAR) * wide;
    const shoulder = from + NECK * wide;
    const end = from + long;
    const bodyLong = end - AIR * wide - shoulder;
    const body = new CylinderGeometry(r * MILK_WIDE, r * MILK_WIDE, 1, 20);
    body.translate(0, 0.5, 0);
    // (a wide streak and a thin one beside it, along the glass)
    const streak = (from: number, width: number, a: number, b: number): BufferGeometry => {
      const g = new CylinderGeometry(r * 1.012, r * 1.012, b - a, 4, 1, true, from, width);
      g.translate(0, (a + b) / 2, 0);
      return g;
    };
    const shine = mergeGeometries([streak(-0.13, 0.26, shoulder + 0.06 * wide, end - 0.22 * wide), streak(0.3, 0.1, shoulder + 0.2 * wide, end - 0.5 * wide)])!;
    return {
      board: board(boardWide, size('milkHigh'), size('milkBoard'), 0.05),
      line: line(boardWide, size('milkHigh'), 0.16, 0.05, 0.02),
      foot: new RoundedBoxGeometry(size('milkBoard') * 1.9, 0.34, deep, 3, 0.1),
      teat: turned([
        [0, 0],
        [0.015 * wide, 0.06 * wide],
        [0.06 * wide, 0.1 * wide],
        [0.18 * wide, 0.105 * wide],
        [0.26 * wide, 0.14 * wide],
        [0.35 * wide, 0.23 * wide],
        [0.42 * wide, 0.28 * wide],
        [TEAT * wide, 0.29 * wide],
      ]),
      collar: turned([
        [(TEAT - 0.03) * wide, 0],
        [(TEAT - 0.03) * wide, r * COLLAR_WIDE * 0.92],
        [TEAT * wide, r * COLLAR_WIDE],
        [(TEAT + COLLAR - 0.03) * wide, r * COLLAR_WIDE],
        [(TEAT + COLLAR) * wide, r * COLLAR_WIDE * 0.92],
        [(TEAT + COLLAR) * wide, 0],
      ]),
      // (the glass twice over at its end and at its shoulder: its edge is seen)
      edge: mergeGeometries([
        turned([
          [end - 0.14 * wide, r * 1.004],
          [end - 0.03 * wide, r * 0.934],
          [end, r * 0.784],
        ]),
        turned([
          [from + 0.26 * wide, r * 0.88],
          [shoulder + 0.03 * wide, r * 1.004],
        ]),
      ])!,
      glass: turned([
        [from, r * NECK_WIDE],
        [from + 0.08 * wide, r * NECK_WIDE],
        [from + 0.3 * wide, r * 0.92],
        [shoulder, r],
        [end - 0.12 * wide, r],
        [end - 0.03 * wide, r * 0.93],
        [end, r * 0.78],
        [end, 0],
      ]),
      shine,
      neck: turned([
        [from, 0],
        [from, r * NECK_WIDE * MILK_WIDE],
        [from + 0.08 * wide, r * NECK_WIDE * MILK_WIDE],
        [from + 0.3 * wide, r * 0.92 * MILK_WIDE],
        [shoulder, r * MILK_WIDE],
      ]),
      body,
      bubble: new SphereGeometry(1, 10, 8),
      bodyLong,
      bodyFrom: shoulder,
    };
  };
  const clearAll = (): void => {
    if (stand) {
      root.remove(stand.group);
      for (const r of stand.rails) r.geometry.dispose();
    }
    for (const b of bottles) root.remove(b.group);
    stand = null;
    bottles.length = 0;
    if (shapes) for (const g of Object.values(shapes)) if (typeof g !== 'number') g.dispose();
    shapes = null;
  };

  /** The stand: its middle on the group's, its length along x, its front towards +z. */
  const makeStand = (s: Shapes): Stand => {
    const group = new Group();
    const thick = size('milkBoard');
    /** A board on its foot, the golden line on both its faces. */
    const board = (): Group => {
      const g = new Group();
      const foot = mesh(s.foot, toons.foot.material);
      foot.position.set(0, 0.17, 0);
      const b = mesh(s.board, toons.stand.material);
      b.position.set(0, 0.2, 0);
      g.add(foot, b);
      for (const face of [-1, 1]) {
        const l = mesh(s.line, toons.gold.material, false);
        l.position.set(face * (thick / 2 - 0.004), 0.2, 0);
        l.scale.x = face;
        g.add(l);
      }
      group.add(g);
      return g;
    };
    const ends: [Group, Group] = [board(), board()];
    // the rails: a fat one low at the front the collars lie on, a thin one behind under the bottles, and a golden line along the fat one
    const wide = size('milkBottleWide');
    const tilt = size('milkTilt');
    const at = (along: number, under: number): [number, number] => [
      size('milkTeatHigh') + along * Math.cos(tilt) - under * Math.sin(tilt),
      rules('milkTeat') - along * Math.sin(tilt) - under * Math.cos(tilt),
    ];
    const rails: Mesh[] = [];
    const rail = (y: number, z: number, fat: number, m: Material, cast = true): void => {
      const r = mesh(new RoundedBoxGeometry(1, fat, fat, 3, fat * 0.45), m, cast);
      r.position.set(0, y, z);
      rails.push(r);
      group.add(r);
    };
    const [lowY, lowZ] = at((TEAT + COLLAR * 0.5) * wide, (wide / 2) * COLLAR_WIDE + RAIL / 2);
    rail(lowY, lowZ, RAIL, toons.stand.material);
    const [backY, backZ] = at((TEAT + COLLAR + NECK) * wide + s.bodyLong * 0.55, wide / 2 + RAIL * 0.3);
    rail(backY, backZ, RAIL * 0.6, toons.stand.material);
    rail(lowY + RAIL * 0.12, lowZ + RAIL / 2, 0.06, toons.gold.material, false);
    root.add(group);
    return { group, ends, rails, count: 0, from: 0, to: 0, born: -Infinity, grew: null, dust: false };
  };

  const makeBottle = (s: Shapes): (typeof bottles)[number] => {
    const group = new Group();
    const tilted = new Group();
    const neck = mesh(s.neck, milkToon.material, false);
    const body = mesh(s.body, milkToon.material, false);
    body.position.y = s.bodyFrom;
    const glass = mesh(s.glass, glassMat, false);
    glass.renderOrder = 2;
    const edge = mesh(s.edge, glassMat, false);
    edge.renderOrder = 2;
    const shine = mesh(s.shine, shineMat, false);
    shine.renderOrder = 3;
    shine.rotation.y = size('milkShineAt');
    // (the bubbles between the milk and the glass, where the bright streak is)
    const bubbles = BUBBLES.map(() => {
      const b = mesh(s.bubble, bubbleMat, false);
      b.renderOrder = 1;
      b.visible = false;
      return b;
    });
    tilted.add(mesh(s.teat, toons.teat.material), mesh(s.collar, toons.gold.material), neck, body, ...bubbles, glass, edge, shine);
    group.add(tilted);
    root.add(group);
    return { group, tilted, neck, body, bubbles, level: { x: 0, v: 0 }, shown: 0 };
  };

  return {
    state: () => ({ bars: stand?.group.visible ? 1 : 0, bottles: bottles.filter((b) => b.group.visible).length, levels: bottles.filter((b) => b.group.visible).map((b) => b.shown), long: stand?.group.visible ? stand.to - stand.from : 0 }),
    step(dt) {
      const now = milk.clock;
      const n = milkNumbers(rules);
      const key = [n.perLevel, n.space, n.end, n.deep, n.teat, ...['milkHigh', 'milkBoard', 'milkBottleWide', 'milkBottleLong', 'milkTilt', 'milkTeatHigh', 'milkShineAt'].map(size)].join();
      if (key !== shapesKey) {
        shapesKey = key;
        clearAll();
      }
      shapes ??= makeShapes();
      const s = shapes;
      const list = milk.bottles;
      const row = milk.row();
      // (the stand's own +z to the side the sheep drink from, its length along its x: the bar runs along its -x)
      const turn = Math.atan2(row.ox, row.oz);

      // the stand, as long as its bottles out ask
      const count = milkCount({ ...n, count: list.filter((b) => b.on).length });
      stand ??= makeStand(s);
      const st = stand;
      st.group.visible = count > 0;
      while (bottles.length < list.length) bottles.push(makeBottle(s));
      if (count > 0) {
        const ends = milkEnds(n, count);
        if (st.count === 0) {
          // (it comes whole, with its bounce; what stands there as the level starts is just there)
          st.born = now < COME ? -Infinity : now;
          st.grew = null;
          for (const b of bottles) b.out = undefined;
        } else if (count > st.count) {
          st.grew = { at: now, from: st.from, to: st.to };
          for (let k = st.count; k < count; k++) if (bottles[k]) bottles[k].out = now + GROW + (k - st.count) * OUT_EVERY;
          st.born = now + GROW + (count - st.count - 1) * OUT_EVERY + OUT;
          st.dust = true;
        } else if (count < st.count) st.grew = null;
        const u = st.grew ? track(now - st.grew.at, [[0, 0], [GROW, 1, 'back']]) : 1;
        st.from = st.grew ? st.grew.from + (ends.from - st.grew.from) * u : ends.from;
        st.to = st.grew ? st.grew.to + (ends.to - st.grew.to) * u : ends.to;
        if (st.grew && now - st.grew.at >= GROW) st.grew = null;
        if (st.dust && now >= st.born) {
          st.dust = false;
          parts.grown?.();
        }
        const thick = size('milkBoard');
        st.group.position.set(row.x, 0, row.z);
        st.group.rotation.y = turn;
        const swell = bounce(now - st.born, COME, 0, COME_BY).size;
        st.group.scale.set(swell, 1 / swell, swell);
        st.ends[0].position.x = -(st.from + thick / 2);
        st.ends[1].position.x = -(st.to - thick / 2);
        const middle = -(st.from + st.to) / 2;
        for (const r of st.rails) {
          r.position.x = middle;
          r.scale.x = Math.max(0.01, st.to - st.from - 2 * thick + 0.1);
        }
      }
      st.count = count;

      // the bottles
      while (bottles.length < list.length) bottles.push(makeBottle(s));
      list.forEach((b, k) => {
        const p = bottles[k];
        p.group.visible = b.on;
        if (!b.on) return;
        const come = bounce(now - st.born, COME, 0, COME_BY).size;
        // (one that comes out on a stand that grew: from nothing to its size, a little past it and back)
        const out = p.out === undefined ? 1 : track(now - p.out, [[0, 0], [OUT, 1, 'back']]);
        const fresh0 = p.out !== undefined && now - p.out < OUT + FILL + SPRING;
        p.group.visible = out > 1e-3;
        if (!p.group.visible) return;
        p.group.position.set(b.x, 0, b.z);
        p.group.rotation.y = turn;
        p.group.scale.set(come * out, out / come, come * out);
        p.tilted.position.set(0, size('milkTeatHigh'), n.teat);
        p.tilted.rotation.x = -size('milkTilt');
        // The milk follows what is left, past it and back; full again, it comes up in three gulps.
        const want = b.full > 0 ? b.left / b.full : 0;
        const fresh = now - b.freshAt;
        // (one that comes out new is full as it comes: no gulps, no spring)
        const filling = !fresh0 && fresh >= 0 && fresh < FILL && b.left === b.full;
        if (fresh0 && b.left === b.full) Object.assign(p.level, { x: 1, v: 0 });
        if (filling) {
          p.level.x = track(fresh, [
            [0, 0],
            [FILL * 0.3, 0.4, 'back'],
            [FILL * GULPS[1], 0.4],
            [FILL * 0.66, 0.75, 'back'],
            [FILL * GULPS[2], 0.75],
            [FILL, 1, 'back'],
          ]);
          p.level.v = 0;
        } else springTo(p.level, want, FOLLOW, FOLLOW_DAMP, dt);
        if (want === 0 && p.level.x < 0.01) Object.assign(p.level, { x: 0, v: 0 });
        p.shown = Math.min(1.06, Math.max(0, p.level.x));
        p.neck.visible = p.body.visible = p.shown > 0;
        // (the last of it goes down the neck)
        const least = 0.02;
        p.body.scale.set(1, Math.max(least, p.shown) * s.bodyLong, 1);
        // a sip: the bottle rocks on its rail and gives a shake; filling, it swells at every gulp; full, one spring
        const since = now - b.bitAt;
        const shake = since >= 0 && since < SHAKE ? Math.sin((since / SHAKE) * Math.PI * 3) * (1 - since / SHAKE) * SHAKE_BY : 0;
        let swell = fresh0 ? 1 : bounce(fresh - FILL, SPRING, 0, SPRING_BY).size;
        if (filling) for (const g of GULPS) swell *= bounce(fresh - FILL * g, GULP, 0, GULP_BY).size;
        p.tilted.scale.set(swell * (1 + shake * 0.5), (1 - shake) / swell, swell * (1 + shake * 0.5));
        p.tilted.rotation.z = swing(since, ROCK, 4.5, 7);
        // the bubbles: up through the milk from the neck after a sip, and at every gulp
        let last = since >= 0 ? since : Infinity;
        if (fresh >= 0) for (const g of GULPS) if (fresh >= FILL * g) last = Math.min(last, fresh - FILL * g);
        const wide = size('milkBottleWide');
        const top = s.bodyFrom + p.shown * s.bodyLong;
        p.bubbles.forEach((m, i) => {
          const u = (last - i * BUBBLE_LATER) / BUBBLE;
          m.visible = u > 0 && u < 1 && p.shown > 0.03;
          if (!m.visible) return;
          // (bigger on its way, gone as it comes to the top)
          const big = track(u, [
            [0, 0],
            [0.25, 1, 'back'],
            [0.8, 1.15],
            [1, 0, 'in'],
          ]);
          const along = s.bodyFrom - 0.2 * wide + (top - s.bodyFrom + 0.2 * wide) * (1 - (1 - u) ** 2);
          const round = size('milkShineAt') + (i === 0 ? -0.35 : 0.3) + 0.25 * Math.sin(u * 9 + i);
          const off = (wide / 2) * 0.93;
          m.position.set(Math.sin(round) * off, along, Math.cos(round) * off);
          m.scale.setScalar(Math.max(1e-3, big * BUBBLES[i] * wide));
        });
      });
    },
  };
}

// What a sheep in a tray wears (../scene paints, one InstancedMesh each, all sheep at once): a
// strap of a toned-down yellow round its middle, over its back and under its belly, tight round its coat as it is
// now (a ball of wool's is the widest, a bare sheep's the narrowest); and,
// once the needle has had it, a plaster on its rump (a cream patch with a pink cross); on a bare
// sheep the rollers did not get it all off, a few tufts of wool on its back (shaded as its wool, on
// top of its coat).
import { BoxGeometry, Color, IcosahedronGeometry, InstancedMesh, Matrix4, Object3D, Quaternion, TorusGeometry, Vector3 } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { woolLook } from '../../wool/look';

/**
 * One sheep: its feet (and the way it faces); round its middle, where the strap goes (half as wide,
 * half as high, its middle so high over the feet), and its coat's outside there (half as high), and
 * how long it is (all as drawn, before it is pressed); how it is pressed; what it has on it.
 */
export interface StrapRow {
  x: number;
  y: number;
  z: number;
  heading: number;
  across: number;
  half: number;
  mid: number;
  outside: number;
  length: number;
  squash: number;
  plaster: boolean;
  scraps: boolean;
  /** How big it is drawn against its size in the sim (the plaster and the tufts go with it). */
  scale: number;
  /** The strap coming down onto it (0: `drop` m over it and a little wider .. 1: on); the plaster flying on (0 .. 1), and past 1 there and that many times as big. Both 1 when left out. */
  buckle?: number;
  drop?: number;
  /** How much bigger the strap is drawn this frame (its bounce the frame it is on); 1 when left out. */
  pop?: number;
  stuck?: number;
}

/** As many sheep as there are at most at once (four lines of trays, and some to spare). */
const MOST = 64;

export interface Straps {
  draw(rows: readonly StrapRow[]): void;
}

/**
 * How big the strap is round a sheep (`out` further out than where it goes): half as wide, half as
 * high, and how high its middle is over the feet, metres, as the sheep is pressed or stretched.
 */
/** What a sheep's middle is built from (src/sheep: its body, an ellipsoid, and its coat on it), at its size in the sim. */
export interface MiddleOf {
  bodyWidth: number;
  bodyHeight: number;
  bodyLength: number;
  bodyDrop: number;
  /** Room under its body (legs), and its half height as drawn. */
  clear: number;
  halfHeight: number;
  mx: number;
  my: number;
  mz: number;
  scale: number;
  /** How far its coat reaches out of the body on its back (src/sheep/fleece2.ts coatThick, with the swell of the moment), and underneath (only the under-coat there: no balls stand that low). */
  thick: number;
  below: number;
  /** The tops of the body's own little bumps over it. */
  nub: number;
  coatFront: number;
  coatBack: number;
}

/**
 * How far the body's own little bumps stand out of it at the most (src/sheep/fleece2.ts: a bump is
 * up to nubVary bigger than nubSize, its middle sunk nubSink of itself into the body, shown nubShow
 * of the way): none when it is drawn with none. The biggest, not the mean (src/sheep measures 0.75
 * of nubSize): round the mean, the biggest went over a strap.
 */
export function bumpsOut(tune: Tune): number {
  if (!(tune.get('sheepLook2.nubs') > 0)) return 0;
  return tune.get('sheepLook2.nubSize') * (1 + tune.get('sheepLook2.nubVary')) * (1 - tune.get('sheepLook2.nubSink')) * tune.get('sheepLook2.nubShow');
}

/**
 * Round a sheep's middle, from the numbers it is built from: across, half its height, how high its
 * middle is over its feet, how far out the coat's top is, how long it is (metres at its size in the
 * sim). The strap goes round the outside of the coat, as thick as it is drawn now.
 */
export function middleOf(b: MiddleOf): { across: number; half: number; mid: number; outside: number; length: number } {
  const mid = b.clear + b.halfHeight - b.bodyDrop * b.my;
  // (the coat's balls stand on the body among its bumps: out to the higher of the two, not both)
  const over = Math.max(b.nub, b.thick);
  const top = (b.bodyHeight / 2 + over) * b.my;
  const low = (b.bodyHeight / 2 + Math.max(b.nub, b.below)) * b.my;
  return {
    across: (b.bodyWidth / 2 + over) * b.mx * b.scale,
    half: ((top + low) / 2) * b.scale,
    mid: (mid + (top - low) / 2) * b.scale,
    outside: (b.bodyHeight / 2 + over) * b.my * b.scale,
    length: (b.bodyLength + (b.coatFront + b.coatBack) * b.thick) * b.mz * b.scale,
  };
}

/**
 * The strap's ring (a torus of tube `fat`, stretched across and up): how big it is drawn so that
 * its inside goes `out` metres round the sheep's middle (`across`, `half`, already pressed or
 * stretched), never into it.
 */
export function strapRing(across: number, half: number, out: number, fat: number): { across: number; high: number } {
  const k = 1 / Math.max(0.2, 1 - fat);
  return { across: (across + out) * k, high: (half + out) * k };
}

export function strapSize(row: Pick<StrapRow, 'across' | 'half' | 'mid' | 'squash'>, out: number): { across: number; half: number; mid: number } {
  const sy = 1 + row.squash;
  // (pressed it is no wider: the strap is never thicker than round the sheep as it stays)
  const sxz = Math.min(1, 1 / Math.sqrt(Math.max(0.2, sy)));
  return { across: row.across * sxz + out, half: row.half * sy + out, mid: row.mid * sy };
}

export function buildStraps(parent: Object3D, tune: Tune): Straps {
  const group = new Object3D();
  group.name = 'level3-straps';
  parent.add(group);
  // (a ring round its middle: x across, y up; a sheep faces +z)
  // (cut coarse: a sheep here is 13-57 px long, the strap round it a few pixels; 128 triangles)
  const ring = new TorusGeometry(1, tune.get('level3sheep.strapFat'), 4, 16);
  // (the floor's yellow, toned down: it is not to stand out more than the sheep)
  const base = new Color();
  const ramp = new Color();
  const tone = (step: 'clayLight' | 'clayMid' | 'clayDark'): string =>
    `#${base.set(tune.get('level3scene.yellow')).multiply(ramp.set(tune.get(`stations.${step}`))).multiplyScalar(tune.get('level3sheep.strapTone')).getHexString()}`;
  const strapLook = () => ({ ...PLAIN_LOOK, light: tone('clayLight'), mid: tone('clayMid'), dark: tone('clayDark') });
  const yellow = createToon(tune, strapLook());
  tune.onChange((path) => {
    if (path === 'level3sheep.strapTone' || path === 'level3scene.yellow' || path.startsWith('stations.clay')) yellow.set(strapLook());
  });
  const strap = new InstancedMesh(ring, yellow.material, MOST);
  strap.name = 'level3-strap-rings';
  // the plaster: a cream patch, and on it a pink cross (two short bars)
  const shade = (hex: string) => {
    const c = new Color(hex);
    return { ...PLAIN_LOOK, light: `#${c.getHexString()}`, mid: `#${c.clone().multiplyScalar(0.9).getHexString()}`, dark: `#${c.clone().multiplyScalar(0.74).getHexString()}` };
  };
  const long = tune.get('level3sheep.plasterLong');
  const wide = tune.get('level3sheep.plasterWide');
  // (plain boxes: rounded corners on a patch a few pixels across are not seen, and cost 972 triangles each)
  const patch = new InstancedMesh(new BoxGeometry(long, 0.06, wide).translate(0, 0.03, 0), createToon(tune, shade(tune.get('level3sheep.plasterBase'))).material, MOST);
  const bar = new BoxGeometry(wide * 0.9, 0.05, wide * 0.3).translate(0, 0.025, 0);
  const plaster = new InstancedMesh(bar, createToon(tune, shade(tune.get('level3sheep.plasterCross'))).material, MOST * 2);
  // (a tuft: a few balls shaded as the sheep's wool, white with lilac shadow, as the first level's loose wool)
  const tuft = new InstancedMesh(new IcosahedronGeometry(0.5, 1), createToon(tune, woolLook(tune)).material, MOST * 18);
  for (const m of [strap, patch, plaster, tuft]) {
    m.count = 0;
    m.frustumCulled = false;
    addToScene(group, m, { cast: true, receive: true });
  }
  const m = new Matrix4();
  const q = new Quaternion();
  const q2 = new Quaternion();
  const cross = new Quaternion();
  const q3 = new Quaternion();
  const proud = new Vector3();
  const p = new Vector3();
  const sc = new Vector3();
  const up = new Vector3(0, 1, 0);
  const side = new Vector3(1, 0, 0);
  return {
    draw(rows) {
      const out = tune.get('level3sheep.strapOut');
      // (the ring's tube is round: stretched along the sheep into a flat band)
      const wide = tune.get('level3sheep.strapWide') / (2 * tune.get('level3sheep.strapFat'));
      let a = 0;
      let b = 0;
      let c = 0;
      let d = 0;
      const tufts = Math.round(tune.get('level3sheep.scrapCount'));
      const tuftSize = tune.get('level3sheep.scrapSize');
      for (const r of rows) {
        if (a >= MOST) break;
        const { across: round, half: whole, mid } = strapSize(r, 0);
        // (its inside out round the coat: the tube is stretched with the ring)
        const { across, high } = strapRing(round, whole, out, tune.get('level3sheep.strapFat'));
        const outside = r.outside * (1 + r.squash);
        const small = Math.min(1, r.scale);
        // the ring is round: stretched to the coat across and up (its tube a little with it)
        // (not there at all until it starts to come down on it)
        if ((r.buckle ?? 1) > 0.02) {
          const open = 1 - Math.max(0, Math.min(1.2, r.buckle ?? 1));
          const loose = 1 + 0.35 * Math.max(0, open);
          q.setFromAxisAngle(up, r.heading);
          m.compose(p.set(r.x, r.y + mid + (r.drop ?? 0) * open, r.z), q, sc.set(across * loose * (r.pop ?? 1), high * loose * (r.pop ?? 1), wide));
          strap.setMatrixAt(a++, m);
        }
        // bits of wool on its back, here and there along it
        // (each a little clump of three balls sitting on the coat, not in it: the bit of wool the rollers left)
        for (let i = 0; r.scraps && i < tufts && c + 3 <= MOST * 18; i++) {
          const along = (i / Math.max(1, tufts - 1) - 0.5) * r.length * 0.55;
          const off = (i % 2 === 0 ? 1 : -1) * 0.35;
          const ux = Math.sin(r.heading);
          const uz = Math.cos(r.heading);
          const size = small * tuftSize * (1 - 0.15 * (i % 3));
          // (the coat's top there: an ellipse across the sheep)
          const top = r.y + mid + outside * Math.sqrt(1 - off * off);
          for (const [dx, dz, k] of [[0, 0, 1], [0.32, 0.2, 0.7], [-0.28, -0.22, 0.65]] as const) {
            const rr = 0.5 * size * k;
            m.compose(p.set(r.x + ux * (along + dz * size) + uz * (off * across + dx * size), top + rr * 0.8, r.z + uz * (along + dz * size) - ux * (off * across + dx * size)), q.identity(), sc.setScalar(size * k));
            tuft.setMatrixAt(c++, m);
          }
        }
        // (`stuck` 0 .. 1: how far it has flown from the needle to the rump; past 1: there, and as big
        // as it is from then on times `pop`)
        const fly = Math.max(0, Math.min(1, r.stuck ?? 1));
        const big = r.stuck !== undefined && r.stuck > 1 ? r.stuck : 1;
        if (!r.plaster || fly < 1e-3 || b + 2 > MOST * 2 || d >= MOST) continue;
        // on its rump: on the coat (taken as an ellipsoid round its middle), up from its middle by
        // 0.7 of its half height, facing more up than back (so the camera above sees it); the cross a
        // little proud of the patch
        const back = (r.length / 2) * Math.sqrt(1 - 0.7 * 0.7) + 0.02;
        const y = r.y + mid + outside * 0.7;
        q.setFromAxisAngle(up, r.heading).multiply(q2.setFromAxisAngle(side, -0.62));
        p.set(r.x - Math.sin(r.heading) * back, y, r.z - Math.cos(r.heading) * back);
        // (on its way from the needle's tip, up over the rump and back: flies down onto it)
        if (fly < 1) {
          const f = 1 - (1 - fly) ** 2;
          p.x -= Math.sin(r.heading) * 0.6 * (1 - f);
          p.y += 1.2 * (1 - f);
          p.z -= Math.cos(r.heading) * 0.6 * (1 - f);
        }
        sc.setScalar(small * big * (fly < 1 ? 0.7 + 0.3 * fly : 1));
        patch.setMatrixAt(d++, m.compose(p, q, sc));
        proud.set(0, 0.05 * small * big, 0).applyQuaternion(q);
        p.add(proud);
        for (const turn of [0, Math.PI / 2]) {
          q3.copy(q).multiply(cross.setFromAxisAngle(up, turn));
          plaster.setMatrixAt(b++, m.compose(p, q3, sc));
        }
      }
      strap.count = a;
      plaster.count = b;
      patch.count = d;
      tuft.count = c;
      for (const mesh of [strap, patch, plaster, tuft]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

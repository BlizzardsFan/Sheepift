// The cloning machines as drawn (no rules here; ./clone.ts has them), one for each bought, each a
// slim lab instrument in light grey. An octagonal base with fine seams and a small screen with a
// sheep on it, a tall octagonal glass chamber open at the top under a grey rim, tick marks on the
// glass, a thin scanning ring round it, three lamps on the rim (the middle one lit: ready) and a
// block at each side with a doorway and a flap. While a sheep is inside, the ring sweeps the glass
// and all three lamps pulse; as the two come out the flaps swing open and the machine gives a small
// pop. Their sizes and colours are tune level2Clone.*; where they stand and their outer size are
// level2.clone*.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { bounce } from '../stations/curves';
import type { Clone } from './clone';

export interface CloneView {
  step(dt: number, now: number): void;
  /** Its pop begins now (two came out). */
  pop(now: number): void;
}

const EIGHTH = Math.PI / 8;

/** The corners of an octagon `wide` from its middle to each flat; its flats face +x, -z, -x, +z after laying it down. */
function octagon(wide: number): Vector2[] {
  const r = wide / Math.cos(EIGHTH);
  return Array.from({ length: 8 }, (_, k) => new Vector2(r * Math.cos(EIGHTH + (k * Math.PI) / 4), r * Math.sin(EIGHTH + (k * Math.PI) / 4)));
}

/** An octagonal prism (or tube, with `hole`) standing from y = 0 to `high`, flat faces each with their own normals. */
function prism(wide: number, high: number, hole = 0): BufferGeometry {
  const shape = new Shape(octagon(wide));
  if (hole > 0) shape.holes.push(new Shape(octagon(hole).reverse()));
  const g = new ExtrudeGeometry(shape, { depth: high, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** The picture on the screen: a dark field and a plain white sheep, side on. */
function drawScreen(screen: string, sheep: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 150;
  const x = c.getContext('2d')!;
  x.fillStyle = screen;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = sheep;
  // the legs, then the woolly body over them as a row of round puffs, then the head
  for (const lx of [100, 118, 146, 164]) x.fillRect(lx, 84, 9, 30);
  const puffs: [number, number, number][] = [
    [104, 74, 20],
    [128, 64, 24],
    [154, 70, 22],
    [170, 82, 16],
    [126, 86, 22],
    [150, 88, 18],
    [94, 88, 15],
  ];
  for (const [px, py, pr] of puffs) {
    x.beginPath();
    x.arc(px, py, pr, 0, Math.PI * 2);
    x.fill();
  }
  x.beginPath();
  x.ellipse(80, 72, 13, 10, -0.35, 0, Math.PI * 2);
  x.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** `hidden`: while this is true nothing is drawn (the machines' models are shown instead, ./props-view.ts). */
export function buildCloneView(tune: Tune, parent: Object3D, clone: Clone, _mats?: { body: Material; lamp: Material }, hidden?: () => boolean): CloneView {
  const rule = (k: string): number => tune.get(`level2.${k}` as 'level2.top');
  const num = (k: string): number => tune.get(`level2Clone.${k}` as 'level2Clone.baseWide');
  const col = (k: string): string => tune.get(`level2Clone.${k}` as 'level2Clone.top') as string;

  const machine = new Group();
  machine.name = 'level2-clone';
  parent.add(machine);

  // One machine each, as many as are bought (up to three): what moves on it, and how.
  interface Unit {
    group: Group;
    ring: Object3D;
    lamps: { lamp: Mesh; glow: Object3D }[];
    flaps: Object3D[];
    ringU: number;
    sweep: number;
    popAt: number;
    /** The sheep that was in it last frame. */
    had: number | null;
    /** Its lamps show work (true) or ready (false); null before the first frame. */
    lit: boolean | null;
  }
  let units: Unit[] = [];
  let lampOn: Material | null = null;
  let lampOff: Material | null = null;
  let low = 0;
  let high = 1;
  let dirty = true;
  const freeing: { dispose(): void }[] = [];

  const build = (): void => {
    for (const f of freeing.splice(0)) f.dispose();
    for (const child of [...machine.children]) machine.remove(child);
    const body = new Group();
    body.name = 'level2-clone-machine';
    const toon = (light: string, mid: string, dark: string): Material => {
      const t = createToon(tune, { ...PLAIN_LOOK, light, mid, dark });
      freeing.push(t);
      return t.material;
    };
    const basic = (color: string, opacity = 1, glow = false): MeshBasicMaterial => {
      const m = new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
      if (opacity < 1) m.side = DoubleSide;
      if (glow) m.blending = AdditiveBlending;
      freeing.push(m);
      return m;
    };
    const mesh = (g: BufferGeometry, m: Material, into: Object3D = body): Mesh => {
      freeing.push(g);
      const it = new Mesh(g, m);
      into.add(it);
      return it;
    };
    const grey = toon(col('top'), col('side'), col('shade'));
    const seam = toon(col('side'), col('seam'), col('shade'));
    const dark = basic(col('door'));
    const flapMat = toon(col('flapTop'), col('flap'), col('side'));

    const halfW = rule('cloneHalfW');
    const halfD = rule('cloneHalfD');
    const tall = rule('cloneHeight');
    const bw = Math.min(num('baseWide'), halfW, halfD);
    const bh = Math.min(num('baseHigh'), tall * 0.6);
    const gap = num('seamGap');
    const sin = num('seamIn');

    // The base: a foot, a seam, the body, a seam, the lip.
    const foot = num('footHigh');
    const lip = num('lipHigh');
    const bodyHigh = Math.max(0.02, bh - foot - lip - 2 * gap);
    mesh(prism(bw, foot), grey);
    mesh(prism(bw - sin, gap), seam).position.y = foot;
    mesh(prism(bw, bodyHigh), grey).position.y = foot + gap;
    mesh(prism(bw - sin, gap), seam).position.y = foot + gap + bodyHigh;
    mesh(prism(bw, lip), grey).position.y = bh - lip;

    // The screen on the front flat, and a thin slot under it.
    const tex = drawScreen(col('screen'), col('screenSheep'));
    freeing.push(tex);
    const screenMat = new MeshBasicMaterial({ map: tex });
    freeing.push(screenMat);
    const sw = Math.min(num('screenWide'), bw * 0.8);
    const sh = num('screenHigh');
    const screen = mesh(new PlaneGeometry(sw, sh), screenMat);
    screen.position.set(0, num('screenY'), bw + 0.004);
    const slot = mesh(new BoxGeometry(sw * 0.7, gap, 0.01), dark);
    slot.position.set(0, foot + gap + Math.max(0.02, (num('screenY') - sh / 2 - foot - gap) / 2), bw + 0.002);

    // The glass chamber, open at the top, its corner posts, and the grey rim over it.
    const rimHigh = num('rimHigh');
    low = bh;
    high = Math.max(bh + 0.1, tall - rimHigh);
    const gw = Math.min(num('glassWide'), bw - 0.02);
    const glassMat = basic(col('glass'), num('glassOpacity'));
    const glass = mesh(prism(gw, high - low, gw - num('glassWall')), glassMat);
    glass.position.y = low;
    glass.renderOrder = 2;
    const edgeMat = basic(col('glassEdge'), num('glassEdgeOpacity'));
    const post = num('glassPost');
    const corners = octagon(gw - post / 2);
    const posts = new InstancedMesh(new BoxGeometry(post, high - low, post), edgeMat, 8);
    freeing.push(posts.geometry, posts);
    const m4 = new Matrix4();
    corners.forEach((c, k) => {
      m4.makeRotationY(EIGHTH + (k * Math.PI) / 4).setPosition(c.x, (low + high) / 2, -c.y);
      posts.setMatrixAt(k, m4);
    });
    posts.renderOrder = 3;
    body.add(posts);
    const rim = mesh(prism(gw + num('rimOut'), rimHigh, gw - num('rimIn')), grey);
    rim.position.y = high;

    // Tick marks: a column on each front corner flat and each side flat, a long one every few.
    const n = Math.max(2, Math.round(num('ticks')));
    const every = Math.max(1, Math.round(num('tickEvery')));
    const thick = num('tickThick');
    const tickMat = basic(col('tick'), num('tickOpacity'));
    const faces = [0, 4, 5, 7];
    const ticks = new InstancedMesh(new BoxGeometry(1, thick, thick), tickMat, faces.length * n);
    freeing.push(ticks.geometry, ticks);
    const flat = 2 * gw * Math.tan(EIGHTH);
    let i = 0;
    for (const k of faces) {
      // this flat faces (nx, nz); (tx, tz) runs along it
      const a = (k * Math.PI) / 4;
      const nx = Math.cos(a);
      const nz = -Math.sin(a);
      let tx = nz;
      let tz = -nx;
      // the column sits towards the front on the side flats and towards the sides on the corner ones
      const flip = k === 0 || k === 4 ? tz < 0 : tx * nx < 0;
      if (flip) {
        tx = -tx;
        tz = -tz;
      }
      const across = num('tickAcross') * flat;
      for (let j = 0; j < n; j++) {
        const len = j % every === 0 ? num('tickLong') : num('tickShort');
        const y = low + ((high - low) * (j + 1)) / (n + 1);
        const out = gw + thick;
        // long and short ones line up at their outer end, like a ruler
        const along = across - (len - num('tickShort')) / 2;
        m4.makeRotationY(Math.atan2(-tz, tx))
          .scale(new Vector3(len, 1, 1))
          .setPosition(nx * out + tx * along, y, nz * out + tz * along);
        ticks.setMatrixAt(i++, m4);
      }
    }
    ticks.renderOrder = 3;
    body.add(ticks);

    // The scanning ring.
    const rg = gw + num('ringGap');
    mesh(prism(rg + num('ringThick'), num('ringHigh'), rg), toon(col('top'), col('side'), col('shade'))).name = 'ring';

    // The lamps, flush on the rim's front flat, with a soft glow each.
    lampOn = basic(col('lampOn'));
    lampOff = basic(col('lampOff'));
    const glowMat = basic(col('lampGlow'), num('lampGlowOpacity'), true);
    const ls = num('lampSize');
    const front = gw + num('rimOut');
    [-1, 0, 1].forEach((u, i) => {
      const lamp = mesh(new BoxGeometry(ls, ls, 0.012), lampOff!);
      lamp.name = `lamp${i}`;
      lamp.position.set(u * num('lampGap'), high + rimHigh / 2, front + 0.004);
      const glow = mesh(new PlaneGeometry(ls * num('lampGlowSize'), ls * num('lampGlowSize')), glowMat);
      glow.position.set(lamp.position.x, lamp.position.y, front + 0.014);
      glow.renderOrder = 4;
      glow.name = `glow${i}`;
    });

    // The side blocks out to cloneHalfW, a doorway on the outer face of each and a flap hung over it.
    const inner = bw * 0.9;
    const blockW = Math.max(0.1, halfW - inner);
    const sideHigh = Math.min(num('sideHigh'), high);
    const sideDeep = Math.min(num('sideDeep'), 2 * halfD);
    const capHigh = lip;
    const dw = Math.min(num('doorWide'), sideDeep - 0.1);
    const dh = Math.min(num('doorHigh'), sideHigh - capHigh - foot - 0.06);
    [-1, 1].forEach((s, i) => {
      const cx = s * (inner + blockW / 2);
      const lower = mesh(new BoxGeometry(blockW, sideHigh - capHigh - gap, sideDeep), grey);
      lower.position.set(cx, (sideHigh - capHigh - gap) / 2, 0);
      const groove = mesh(new BoxGeometry(blockW - 2 * sin, gap, sideDeep - 2 * sin), seam);
      groove.position.set(cx - s * sin, sideHigh - capHigh - gap / 2, 0);
      const cap = mesh(new BoxGeometry(blockW, capHigh, sideDeep), grey);
      cap.position.set(cx, sideHigh - capHigh / 2, 0);
      const doorTop = foot + dh;
      const door = mesh(new BoxGeometry(0.01, dh, dw), dark);
      door.position.set(s * (halfW + 0.003), foot + dh / 2, 0);
      // the flap hangs from a hinge along the top of the doorway
      const hinge = new Group();
      hinge.name = `flap${i}`;
      hinge.position.set(s * (halfW + 0.02), doorTop, 0);
      body.add(hinge);
      const flap = mesh(new BoxGeometry(0.03, dh * 0.96, dw * 0.94), flapMat, hinge);
      flap.position.y = (-dh * 0.96) / 2;
    });

    // see-through and glowing parts throw no shadow
    addToScene(machine, body, { cast: true });
    for (const m of [glass, posts, ticks]) m.castShadow = false;
    body.traverse((o) => {
      if (o.name.startsWith('glow')) o.castShadow = false;
    });
    // the other two share its shapes and colours
    const groups = [body, body.clone(), body.clone()];
    for (const g of groups.slice(1)) machine.add(g);
    units = groups.map((group) => ({
      group,
      ring: group.getObjectByName('ring')!,
      lamps: [0, 1, 2].map((i) => ({ lamp: group.getObjectByName(`lamp${i}`) as Mesh, glow: group.getObjectByName(`glow${i}`)! })),
      flaps: [0, 1].map((i) => group.getObjectByName(`flap${i}`)!),
      ringU: num('ringRest'),
      sweep: 0,
      popAt: -Infinity,
      had: null,
      lit: null,
    }));
  };

  // a change to its look or a machine's size builds them again on the next frame
  tune.onChange((path) => {
    if (path.startsWith('level2Clone.') || path === 'level2.cloneHalfW' || path === 'level2.cloneHalfD' || path === 'level2.cloneHeight') dirty = true;
  });

  return {
    // (each machine sees its own two come out: see step)
    pop() {},
    step(dt, now) {
      const on = clone.level >= 1 && !hidden?.();
      machine.visible = on;
      if (!on) return;
      if (dirty) {
        dirty = false;
        build();
      }
      const spots = clone.spots();
      const inside = clone.inside;
      units.forEach((u, k) => {
        const at = spots[k];
        u.group.visible = at !== undefined;
        if (!at) {
          u.had = null;
          return;
        }
        u.group.position.set(at.x, 0, at.z);
        const id = inside[k] ?? null;
        // its sheep is gone: the two came out
        if (u.had !== null && id !== u.had) u.popAt = now;
        u.had = id;
        const busy = id !== null;

        // a small, calm pop as the two come out
        const b = bounce(now - u.popAt, num('popTime'), 0, num('popSwell'));
        const big = rule('propScale');
        u.group.scale.set(big * b.size, big / b.size, big * b.size);

        // the ring sweeps the glass while a sheep is in it, and settles back to rest after
        const top = Math.max(0, high - low - num('ringHigh'));
        if (busy) {
          u.sweep += dt * 2 * Math.PI * num('ringSweep');
          // (from where it rests, so it does not jump)
          u.ringU = 0.5 - 0.5 * Math.cos(u.sweep + Math.acos(1 - 2 * Math.min(1, Math.max(0, num('ringRest')))));
        } else {
          u.sweep = 0;
          u.ringU += (num('ringRest') - u.ringU) * (1 - Math.exp(-dt * num('ringSettle')));
        }
        u.ring.position.y = low + top * u.ringU;

        // ready: the middle lamp lit; working: all three, pulsing one after another
        if (u.lit !== busy) {
          u.lit = busy;
          u.lamps.forEach((l, i) => {
            const lit = busy || i === 1;
            l.lamp.material = lit ? lampOn! : lampOff!;
            l.glow.visible = lit;
          });
        }
        u.lamps.forEach((l, i) => {
          const beat = busy ? Math.max(0, Math.sin(2 * Math.PI * (now * num('lampPulseRate') - i / 3))) : 0;
          const s = 1 + num('lampPulse') * beat * beat;
          l.glow.scale.set(s, s, 1);
        });

        // the flaps swing out at once as the two come out, then fall shut
        const t = now - u.popAt;
        const fall = Math.max(0.2, num('flapTime'));
        const open = t < 0 ? 0 : t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / (fall - 0.12)) ** 2;
        u.flaps.forEach((h, i) => {
          h.rotation.z = (i === 0 ? -1 : 1) * num('flapOpen') * open;
        });
      });
    },
  };
}

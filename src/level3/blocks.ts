// What is drawn of the third level's lines for now: plain blocks in the toon shading, until the
// factory and its machines come (all of it in this one file, so it can be taken out in one go).
// It only reads the state (./api.ts) each frame and the `level3:*` events. With level3.blocksAll
// off (the factory scene is there and draws the belts, trays, stores, the trough, the cloning
// machine and the trucks) only the machines' heads, the claws, the sheep, the wool and the cans
// and the marker are drawn here.
//
// Each line is a flat strip with its trays on it (a line not bought yet: a thin strip on the
// floor); each machine is a box behind the belt with an arm out over the tray (its lid
// and the arm's tip turn warm while it works, the tip dips, and it bounces when it is done with a
// sheep); the cloning machine is the second level's block with a
// lamp for each level; the trough, the stores and the trucks are open frames and boxes in which
// what they hold can be counted; a sheep is a ball (a lamb is small, a big sheep bigger, a ball of
// wool biggest and cream, a bare one pink, with bits of wool on it while the rollers leave some; a
// bigger dose makes them bigger, a thicker spray fatter); cans and blocks of wool are small discs
// and boxes on the goods belts; over what holds the lines up (a full store, or the machine the
// others wait for) a marker bobs.
import { BoxGeometry, CylinderGeometry, ConeGeometry, Group, Mesh, SphereGeometry } from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import type { Tune } from '../config/tune';
import type { Bus } from '../game/bus';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { bounce } from '../stations/curves';
import type { Level3State, SheepForm, StationName } from './api';
import { BELT_MACHINES, machineAt, routeAt } from './layout';
import type { Level3Layout, Pose, Pt, StorePlace } from './layout';

export interface Level3Blocks {
  step(state: Level3State, now: number): void;
  /** Everything it drew, to be taken out. */
  root: Group;
}

type Colour = 'block' | 'busy' | 'belt' | 'tray' | 'mark' | 'sheep' | 'fluffy' | 'bare' | 'can' | 'truck';

/** Sizes of the stand-ins, metres (by eye, against a grown sheep of about 2.1 m). */
const BELT_Y = 0.8;
const BELT_W = 2.2;
const GOODS_Y = 0.5;
const GOODS_W = 1.1;
/**
 * A head: a low box behind the belt (the side away from the camera: local +x for a belt that goes
 * to the right), deep and high as the room the floor plan leaves (2.2 m, at most 3.6 m), and a thin
 * arm from its top out over the tray, high enough to clear the biggest ball of wool, with a tip that
 * dips while the head works.
 */
const HEAD = { deep: 2.2, high: 3.0, lid: 0.35, gap: 0.25, armY: 4.6, arm: 0.28, tip: 0.6 };
const RADIUS: Record<SheepForm, number> = { lamb: 0.45, big: 0.8, fluffy: 1.15, bare: 0.75 };
/** How much bigger a sheep is for each size of the dose, and a ball of wool for each layer more. */
const SIZE_UP = 0.2;
const LAYER_UP = 0.18;
/** Where the bits of wool sit on a bare sheep the rollers did not get it all off (times its radius). */
const SCRAPS = [
  [0.7, 0.5, 0.2],
  [-0.5, 0.7, -0.4],
  [0.1, 0.95, 0.5],
] as const;
const TRUCKS = [
  { long: 3.2, wide: 1.7, high: 1.5 },
  { long: 4.4, wide: 2.1, high: 2.3 },
  { long: 6.4, wide: 2.5, high: 2.9 },
];

export function buildLevel3Blocks(tune: Tune, bus: Bus, parent: Object3D, layout: Level3Layout): Level3Blocks {
  const colour = (c: Colour): string => tune.get(`level3.${c}Light` as 'level3.blockLight');
  const mats = new Map<Colour, Material>();
  const mat = (c: Colour): Material => {
    let m = mats.get(c);
    if (!m) {
      m = createToon(tune, {
        ...PLAIN_LOOK,
        light: colour(c),
        mid: tune.get(`level3.${c}Mid` as 'level3.blockMid'),
        dark: tune.get(`level3.${c}Dark` as 'level3.blockDark'),
      }).material;
      mats.set(c, m);
    }
    return m;
  };
  const box = new BoxGeometry(1, 1, 1);
  const ball = new SphereGeometry(1, 18, 12);
  const disc = new CylinderGeometry(1, 1, 1, 20);
  const cone = new ConeGeometry(0.6, 1.2, 14);

  const root = new Group();
  root.name = 'level3-blocks';
  addToScene(parent, root, { cast: true });
  // what the factory scene draws once it is there (level3.blocksAll off): the belts, the trays,
  // the stores and what is in them, the trough, the cloning machine and the trucks
  const stage = new Group();
  stage.name = 'level3-blocks-stage';
  root.add(stage);
  const mesh = (g: BufferGeometry, c: Colour, into: Object3D = root): Mesh => {
    const m = new Mesh(g, mat(c));
    addToScene(into, m, { cast: true });
    return m;
  };
  /** Meshes made as they are wanted and hidden when not. */
  const pool = (g: BufferGeometry, c: Colour, into: Object3D = root) => {
    const list: Mesh[] = [];
    let used = 0;
    return {
      begin() {
        used = 0;
      },
      next(): Mesh {
        if (used >= list.length) list.push(mesh(g, c, into));
        const m = list[used++];
        m.visible = true;
        return m;
      },
      end() {
        for (let i = used; i < list.length; i++) list[i].visible = false;
      },
    };
  };
  const place = (m: Object3D, at: Pt, y: number, turn = 0): void => {
    m.position.set(at.x, y, at.z);
    m.rotation.set(0, turn, 0);
  };

  // ----- the belts: a slab along each piece of a route (a belt's width longer, so the corners close)
  const strip = (route: readonly Pt[], y: number, w: number, c: Colour, into: Object3D = stage): Mesh[] => {
    const out: Mesh[] = [];
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1];
      const b = route[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const m = mesh(box, c, into);
      place(m, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, y / 2, Math.atan2(b.x - a.x, b.z - a.z));
      m.scale.set(w, y, len + w);
      out.push(m);
    }
    return out;
  };
  const lineBelts = layout.lines.map((l) => strip(l.belt, BELT_Y, BELT_W, 'belt'));
  // (a line not bought yet: only a thin strip where it will go)
  const lineMarks = layout.lines.map((l) => strip(l.belt, 0.06, BELT_W + 0.6, 'block'));
  const goodsBelts = layout.lines.map((l) => strip(l.goods, GOODS_Y, GOODS_W, 'belt'));
  for (const piece of layout.gather) strip(piece, GOODS_Y, GOODS_W, 'belt');
  strip(layout.toStore.wool, GOODS_Y, GOODS_W, 'belt');
  strip(layout.toStore.cans, GOODS_Y, GOODS_W, 'belt');

  // ----- the machines: a box behind the belt and an arm over it, one of each on every line
  const along = Math.max(1, tune.get('level3.pitch') * 0.8);
  const arches = layout.lines.flatMap((line, li) =>
    BELT_MACHINES.map((name) => {
        const pose = machineAt(line, name);
        const g = new Group();
        place(g, pose, 0, pose.turn);
        addToScene(root, g, { cast: true });
        const back = BELT_W / 2 + HEAD.gap;
        const body = mesh(box, 'block', g);
        body.position.set(back + HEAD.deep / 2, HEAD.high / 2, 0);
        body.scale.set(HEAD.deep, HEAD.high, along);
        const roof = mesh(box, 'block', g);
        roof.position.set(back + HEAD.deep / 2, HEAD.high + HEAD.lid / 2, 0);
        roof.scale.set(HEAD.deep, HEAD.lid, along);
        // the arm: up from the back of the box, then out over the tray
        const post = mesh(box, 'block', g);
        post.position.set(back + HEAD.deep * 0.75, (HEAD.high + HEAD.armY) / 2, 0);
        post.scale.set(HEAD.arm, HEAD.armY - HEAD.high, HEAD.arm);
        const arm = mesh(box, 'block', g);
        arm.position.set((back + HEAD.deep * 0.75) / 2, HEAD.armY, 0);
        arm.scale.set(back + HEAD.deep * 0.75 + HEAD.arm, HEAD.arm, HEAD.arm);
        const tip = mesh(box, 'block', g);
        return { line: li, name, pose, g, roof, tip, popAt: -Infinity };
      }),
  );

  // ----- the cloning machine (as the second level's: a block, a lamp on top for each level)
  const cloneBody = mesh(box, 'block', stage);
  const lamps = [0, 1, 2, 3, 4].map(() => mesh(ball, 'busy', stage));
  let cloneAt = -Infinity;

  // ----- a low open frame (the trough, the stores)
  const frame = (at: Pose, w: number, d: number, high: number): void => {
    for (const [dx, dz, sx, sz] of [
      [-w / 2, 0, 0.25, d],
      [w / 2, 0, 0.25, d],
      [0, -d / 2, w, 0.25],
      [0, d / 2, w, 0.25],
    ] as const) {
      const m = mesh(box, 'block', stage);
      const c = Math.cos(at.turn);
      const s = Math.sin(at.turn);
      place(m, { x: at.x + dx * c + dz * s, z: at.z - dx * s + dz * c }, high / 2, at.turn);
      m.scale.set(sx, high, sz);
    }
  };
  const trough = layout.trough;
  const troughLong = Math.hypot(trough.to.x - trough.from.x, trough.to.z - trough.from.z);
  const troughTurn = Math.atan2(trough.to.x - trough.from.x, trough.to.z - trough.from.z);
  frame({ x: (trough.from.x + trough.to.x) / 2, z: (trough.from.z + trough.to.z) / 2, turn: troughTurn }, trough.wide, troughLong, 0.8);
  const lambs = pool(ball, 'sheep', stage);

  // ----- the claws: a post at each line's start, a hook that goes from over the trough to over the first tray
  const claws = layout.lines.map((line) => {
    const post = mesh(box, 'block');
    place(post, line.claw, 2.6);
    post.scale.set(0.4, 5.2, 0.4);
    const hook = mesh(box, 'block');
    const held = mesh(ball, 'sheep');
    const start = routeAt(line.belt, 0);
    const k = troughLong > 0 ? Math.max(0, Math.min(1, ((start.x - trough.from.x) * (trough.to.x - trough.from.x) + (start.z - trough.from.z) * (trough.to.z - trough.from.z)) / (troughLong * troughLong))) : 0;
    const over: Pt = { x: trough.from.x + (trough.to.x - trough.from.x) * k, z: trough.from.z + (trough.to.z - trough.from.z) * k };
    return { post, hook, held, start, over };
  });

  // ----- the stores
  frame(layout.woolStore, layout.woolStore.w, layout.woolStore.d, 1.2);
  frame(layout.canStore, layout.canStore.w, layout.canStore.d, 1.2);
  const woolGoods = pool(box, 'fluffy', stage);
  const canGoods = pool(disc, 'can', stage);

  // ----- on the belts
  const trays = pool(disc, 'tray', stage);
  const sheep = pool(ball, 'sheep');
  const fluffy = pool(ball, 'fluffy');
  const bare = pool(ball, 'bare');
  const scraps = pool(ball, 'fluffy');
  const cans = pool(disc, 'can');
  const wool = pool(box, 'fluffy');

  // ----- the trucks' routes and bays, and the trucks: a box and a cab, and what they carry on top
  for (const kind of ['wool', 'cans'] as const) {
    strip(layout.routes[kind], 0.08, 3.4, 'block');
    const bay = routeAt(layout.routes[kind], layout.bays[kind]);
    frame({ ...bay, turn: bay.turn }, 3.6, 10, 0.3);
  }
  const truckPool: { g: Group; body: Mesh; cab: Mesh; wool: Mesh; cans: Mesh }[] = [];
  const truckMesh = (i: number) => {
    while (truckPool.length <= i) {
      const g = new Group();
      addToScene(stage, g, { cast: true });
      truckPool.push({ g, body: mesh(box, 'truck', g), cab: mesh(box, 'truck', g), wool: mesh(box, 'fluffy', g), cans: mesh(box, 'can', g) });
    }
    return truckPool[i];
  };

  // ----- the marker
  const marker = mesh(cone, 'mark');
  marker.rotation.x = Math.PI;

  let lastNow = 0;
  let lastState: Level3State | null = null;
  bus.on('level3:made', () => {
    cloneAt = lastNow;
  });
  bus.on('level3:out', (e) => {
    const s = lastState?.sheep.find((x) => x.id === e.id);
    const a = s ? arches.find((x) => x.line === s.line && x.name === e.station) : undefined;
    if (a) a.popAt = lastNow;
  });

  /** A grid heap of things in a store: rows across, then layers. */
  const heap = (p: ReturnType<typeof pool>, at: StorePlace, count: number, size: number, flat: boolean): void => {
    const across = Math.max(1, Math.floor((at.w - 0.4) / (size * 1.15)));
    const deep = Math.max(1, Math.floor((at.d - 0.4) / (size * 1.15)));
    const c = Math.cos(at.turn);
    const s = Math.sin(at.turn);
    for (let i = 0; i < count; i++) {
      const layer = Math.floor(i / (across * deep));
      const k = i % (across * deep);
      const dx = ((k % across) - (across - 1) / 2) * size * 1.15;
      const dz = (Math.floor(k / across) - (deep - 1) / 2) * size * 1.15;
      const m = p.next();
      place(m, { x: at.x + dx * c + dz * s, z: at.z - dx * s + dz * c }, size / 2 + layer * size, at.turn);
      if (flat) m.scale.set(size * 0.45, size, size * 0.45);
      else m.scale.set(size, size, size);
    }
  };

  /** Where a thing on its way to a store is. */
  const goodAt = (g: Level3State['goods'][number]): Pose => {
    if (g.on === 'goods') return routeAt(layout.lines[g.line].goods, g.s);
    if (g.on === 'gather') return routeAt(layout.gather[g.seg] ?? [], g.s);
    return routeAt(layout.toStore[g.kind], g.s);
  };

  return {
    root,
    step(state, now) {
      lastNow = now;
      lastState = state;
      const pitch = state.pitch;
      // (where a tray's top is, and whether the factory's own things are drawn here or by the scene)
      const top = tune.get('level3.trayTop');
      const all = tune.get('level3.blocksAll');
      stage.visible = all;

      // the lines: bought ones a belt with trays on it, moving with the beat
      trays.begin();
      const shift = state.beltShift % Math.max(1e-6, pitch);
      for (const l of state.lines) {
        for (const m of lineBelts[l.index]) m.visible = l.built;
        for (const m of goodsBelts[l.index]) m.visible = l.built;
        for (const m of lineMarks[l.index]) m.visible = !l.built;
        if (!l.built) continue;
        const route = layout.lines[l.index].belt;
        for (let s = shift; s <= l.length + 1e-6 && pitch > 0; s += pitch) {
          const at = routeAt(route, s);
          const m = trays.next();
          place(m, at, top - 0.05, at.turn);
          m.scale.set(1.05, 0.1, 1.05);
        }
      }
      trays.end();

      // the sheep (on the belts, and the ones on the claws)
      for (const p of [sheep, fluffy, bare, scraps]) p.begin();
      const onClaw = new Map<number, SheepForm>();
      // (level3.blocksSheep off: the sheep are drawn by ./sheep/**)
      const drawSheep = tune.get('level3.blocksSheep');
      for (const s of drawSheep ? state.sheep : []) {
        if (s.on === 'claw') {
          onClaw.set(s.line, s.form);
          continue;
        }
        const p = s.form === 'fluffy' ? fluffy : s.form === 'bare' ? bare : sheep;
        const m = p.next();
        // a size bigger for each the dose gave it; a ball of wool fatter for each layer
        const r = RADIUS[s.form] * (1 + SIZE_UP * s.size) * (s.form === 'fluffy' ? 1 + LAYER_UP * (s.layers - 1) : 1);
        const at = routeAt(layout.lines[s.line].belt, s.s);
        place(m, at, top + r, at.turn);
        // squeezed a little while a machine works on it
        const grow = 1;
        const squeeze = s.in ? 1 - 0.12 * Math.sin(Math.PI * s.done) : 1;
        m.scale.set((r * grow) / squeeze, r * grow * squeeze, (r * grow) / squeeze);
        // bits of wool left on a bare sheep
        if (s.scraps) {
          for (const [dx, dy, dz] of SCRAPS) {
            const bit = scraps.next();
            place(bit, { x: at.x + dx * r, z: at.z + dz * r }, top + r + dy * r);
            bit.scale.setScalar(r * 0.32);
          }
        }
      }
      for (const p of [sheep, fluffy, bare, scraps]) p.end();

      // the wool and the cans on the goods belts, the gather belt and the belts to the stores
      cans.begin();
      wool.begin();
      const goodsTop = tune.get('level3.woolTop');
      for (const g of tune.get('level3.blocksGoods') ? state.goods : []) {
        const at = goodAt(g);
        if (g.kind === 'cans') {
          const m = cans.next();
          place(m, at, goodsTop + 0.3, at.turn);
          m.scale.set(0.38, 0.6, 0.38);
        } else {
          const m = wool.next();
          place(m, at, goodsTop + 0.35, at.turn);
          m.scale.set(0.7, 0.7, 0.7);
        }
      }
      cans.end();
      wool.end();

      // the machines
      const machinesOn = tune.get('level3.blocksMachines');
      for (const a of arches) {
        const line = state.lines[a.line];
        a.g.visible = machinesOn && !!line?.built;
        if (!a.g.visible) continue;
        const under = state.sheep.find((s) => s.line === a.line && s.in === a.name);
        const busy = !!under && state.beat.phase === 'work' && under.done < 1 - 1e-6;
        a.roof.material = mat(busy ? 'busy' : 'block');
        a.tip.material = mat(busy ? 'busy' : 'block');
        const b = bounce(now - a.popAt, 0.45, 0.06, 0.12);
        // the tip dips over the sheep while it works, and the head bounces when it is done with one
        const press = busy ? Math.sin(Math.PI * under!.done) : 0;
        a.tip.position.set(0, HEAD.armY - HEAD.tip / 2 - 0.4 * press, 0);
        a.tip.scale.set(0.5 * b.size, HEAD.tip / b.size, 0.5 * b.size);
        a.roof.scale.set(HEAD.deep * b.size, HEAD.lid / b.size, along * b.size);
        a.g.rotation.z = b.turn;
      }

      // the cloning machine
      const cl = layout.clone;
      const cb = bounce(now - cloneAt, 0.6, 0.12, 0.14);
      const clone = state.stations.clone;
      const w = tune.get('level2.cloneHalfW') * 2;
      const d = tune.get('level2.cloneHalfD') * 2;
      const h = tune.get('level2.cloneHeight');
      cloneBody.material = mat(clone.blocked ? 'block' : 'busy');
      place(cloneBody, cl, (h / cb.size) / 2, cl.turn);
      cloneBody.scale.set(w * cb.size, h / cb.size, d * cb.size);
      cloneBody.rotation.z = cb.turn;
      lamps.forEach((l, i) => {
        l.visible = i < clone.level;
        const spin = now * (1 + clone.level) * (clone.blocked ? 0.6 : 3);
        const sideways = (i - (clone.level - 1) / 2) * 0.6;
        place(l, { x: cl.x + Math.sin(cl.turn + Math.PI / 2) * sideways, z: cl.z + Math.cos(cl.turn + Math.PI / 2) * sideways }, h / cb.size + 0.25 + 0.08 * Math.sin(spin + i * 2.1));
        l.scale.setScalar(0.22);
      });

      // the trough: the lambs in a row from its far end
      lambs.begin();
      const cap = Math.max(1, state.stores.pile.cap);
      for (let i = 0; i < (drawSheep ? state.stores.pile.count : 0); i++) {
        const k = (i + 0.5) / cap;
        const m = lambs.next();
        place(m, { x: trough.from.x + (trough.to.x - trough.from.x) * k, z: trough.from.z + (trough.to.z - trough.from.z) * k }, RADIUS.lamb);
        m.scale.setScalar(RADIUS.lamb);
      }
      lambs.end();

      // the claws: over the trough, up, over to the line's start, down
      state.lines.forEach((l, i) => {
        const c = claws[i];
        const on = l.built;
        c.post.visible = on && machinesOn;
        c.hook.visible = on && machinesOn;
        c.held.visible = on && onClaw.has(i);
        if (!on) return;
        const k = l.claw.holding !== null ? l.claw.done : 0;
        const hx = c.over.x + (c.start.x - c.over.x) * k;
        const hz = c.over.z + (c.start.z - c.over.z) * k;
        const lift = Math.sin(Math.PI * Math.min(1, k * 1.2)) * 1.5;
        place(c.hook, { x: hx, z: hz }, 3.2 + lift);
        c.hook.scale.set(0.5, 0.3, 0.5);
        if (c.held.visible) {
          place(c.held, { x: hx, z: hz }, 3.2 + lift - 0.6 - RADIUS.lamb);
          // it hangs long and soft from the claw
          c.held.scale.set(RADIUS.lamb * 0.8, RADIUS.lamb * 1.35, RADIUS.lamb * 0.8);
        }
      });

      // the stores
      woolGoods.begin();
      heap(woolGoods, layout.woolStore, state.stores.wool.count, 0.8, false);
      woolGoods.end();
      canGoods.begin();
      heap(canGoods, layout.canStore, state.stores.cans.count, 0.7, true);
      canGoods.end();

      // the trucks: on the road, or standing in their bay
      state.trucks.forEach((st, i) => {
        const t = truckMesh(i);
        t.g.visible = true;
        const pose = routeAt(layout.routes[st.kind], st.s);
        const size = { ...TRUCKS[Math.max(0, Math.min(2, st.size - 1))], long: st.long };
        place(t.g, pose, 0, pose.turn);
        t.cab.position.set(0, size.high * 0.45, size.long * 0.5 - 0.6);
        t.cab.scale.set(size.wide, size.high * 0.9, 1.2);
        t.body.position.set(0, 0.45, -0.6);
        t.body.scale.set(size.wide, 0.5, size.long);
        const full = st.cap > 0 ? st.load / st.cap : 0;
        const load = st.kind === 'wool' ? t.wool : t.cans;
        (st.kind === 'wool' ? t.cans : t.wool).visible = false;
        load.visible = full > 0;
        load.position.set(0, 0.7 + (size.high * 0.8 * full) / 2, -0.6 - 0.2);
        load.scale.set(size.wide * 0.85, Math.max(0.01, size.high * 0.8 * full), size.long - 1.6);
      });
      for (let i = state.trucks.length; i < truckPool.length; i++) truckPool[i].g.visible = false;

      // the marker over what holds the lines up (a machine: over its last head on the first line)
      let over: Pt | null = null;
      let high = 0;
      if (state.stop?.at === 'cans') [over, high] = [layout.canStore, 3];
      else if (state.stop?.at === 'wool') [over, high] = [layout.woolStore, 3];
      else {
        const slow: StationName | null = state.beat.phase === 'work' ? state.beat.slowest : null;
        const first = layout.lines[0];
        if (slow === 'claw') [over, high] = [first.claw, 6.4];
        else if (slow && slow !== 'clone') [over, high] = [machineAt(first, slow), HEAD.armY + 1];
      }
      // (level3.blocksMarker off: the page shows what holds the lines up its own way)
      marker.visible = over !== null && tune.get('level3.blocksMarker');
      if (over) place(marker, over, high + 0.8 + 0.25 * Math.sin(now * 5), 0);
      marker.rotation.x = Math.PI;
    },
  };
}

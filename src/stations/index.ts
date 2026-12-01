// The first level's three things on the meadow (only with ?dev=level1): the house, the cakes and
// the cotton-candy stand. Their rules are ./house.ts, ./cake.ts and ./stand.ts (no three.js), what
// is drawn of them ./*-view.ts. Which level of each stands is tune stations.<thing>Level (0 = none).
//
// window.__game.stations (tests, tools, the panel):
//   level(thing, n)    'house' | 'cake' | 'stand'; returns what it is
//   enter(thing, id)   the sheep goes to it at once, as if let go over it; false if it cannot
//   add(stage)         one more sheep, standing in the middle; its id, or null when there is no room
//   full() / hearts()  every sheep's wool full / a heart for every grown sheep
// and __game.state().stations.
import type { Ctx } from '../main';
import type { Stage } from '../level1/api';
import { STAGES } from '../level1/api';
import { STAGE_OF, offerQuick } from '../flow/quick';
import { drawEarth, setWorn, wearsThrough } from '../grass/earth';
import type { EarthShape } from '../grass/earth';
import { keepClear } from '../grass/under';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { putDown } from '../sheep/anim';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import { buildMoments } from '../sheep/moments';
import { Group } from 'three';
import type { Material, Mesh, Object3D } from 'three';
import { buildBits } from './bits';
import { onMap, spotsOf } from './common';
import type { Beat, Place, StationDeps } from './common';
import { createCake } from './cake';
import type { Cake } from './cake';
import { buildCakeView } from './cake-view';
import type { CakeView } from './cake-view';
import { buildHats } from './hats';
import { createEarth, houseEarth, roundEarth } from './ground';
import { createHouse } from './house';
import { buildHouseView } from './house-view';
import { cakePlace, PLATES, standPlace } from './places';
import { meadowRoom } from './room';
import { PLACES } from './spots';
import { createStand } from './stand';
import { buildStandView } from './stand-view';

export type ThingName = 'house' | 'cake' | 'stand';
export const THING_NAMES: readonly ThingName[] = ['house', 'cake', 'stand'];

export interface StationsApi {
  level(thing: ThingName, n?: number): number;
  enter(thing: ThingName, id: number): boolean;
  add(stage: Stage): number | null;
  full(): void;
  hearts(): void;
  /** Every thing there is, whether it stands on the meadow now or not (putting them down by hand: src/dev/place.ts). */
  readonly things: readonly ThingOnMap[];
}

/** One of the things (each plate is one) as it stands on the map. */
export interface ThingOnMap {
  /** 'house', 'stand', 'cake 1' ... */
  readonly name: string;
  readonly thing: ThingName;
  /** What is drawn of it. */
  readonly group: Object3D;
  readonly on: boolean;
  place(): Place;
  /** The ground it covers. */
  foot(): EarthShape;
  /** Where sheep may not walk round it, and the spots they walk to (it can be got to by one of them). */
  blocks(): readonly { x: number; z: number; r: number }[];
  doors(): readonly { x: number; z: number }[];
  /** Whoever is in it or on it hops out. */
  letOut(): void;
  /** One of those in it or on it comes out, as they always do; false when nobody is. */
  outOne(): boolean;
}

/** A sheep hopping out from under a thing that came in where it stood. */
interface Hop {
  id: number;
  t: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}
const HOP_TIME = 0.4;

/** Where the things stand. */
const MOVES = /^stations\.(house|stand|cake\d)(X|Z|Turn)$/;
/** So long after one was put somewhere else, seconds: sheep in the air at the time are down again. */
const MAKE_ROOM = 2;

export function installStations(ctx: Ctx, { sheep, grab }: { sheep: SheepHandle; grab: GrabHandle }): void {
  if (!ctx.level1.on) return;
  const { tune, time, bus, scene, camera } = ctx;
  const { life, stations } = ctx.level1;
  const get = tune.get.bind(tune);

  const root = new Group();
  root.name = 'level1-things';
  addToScene(scene, root, { cast: true });
  const bits = buildBits(root, camera, () => createToon(tune, { ...PLAIN_LOOK, light: get('sheepLook2.woolLight'), mid: get('sheepLook2.woolMid'), dark: get('sheepLook2.woolDark') }).material);
  const moments = buildMoments(scene, tune);
  const scaleOf = (id: number): number => sheep.sim.get(id)?.scale ?? 1;

  const deps = (beat: StationDeps['beat']): StationDeps => ({ tune, life, stations, scaleOf, spotOf: (id) => sheep.sim.get(id) ?? null, beat });
  const say = (station: string, what: Beat, at: { x: number; z: number }): void => bus.emit(`station:${what}`, { station, x: at.x, z: at.z });

  // ----- the stand
  /** Sheep whose wool has begun to come off in this run. */
  const tickled = new Set<number>();
  const stand = createStand(
    deps((what, at) => {
      say('stand', what, at);
      if (what === 'go') tickled.clear();
      if (what === 'tick' && at.id !== undefined && !tickled.has(at.id)) {
        tickled.add(at.id);
        bus.emit('sheep:tickle', { id: at.id, x: at.x, z: at.z });
      }
      if (what === 'in') standView.knock(0.16);
      if (what === 'tick' && at.id !== undefined) standView.knock(0.02);
      if (what === 'pop') {
        const size = get('stations.ballSize') * Math.cbrt((at.worth ?? 0) / 6);
        const y = at.y + size * spotsOf(tune).ballRise;
        if ((at.worth ?? 0) > 0) bus.emit('wool:launch', { x: at.x, y, z: at.z, worth: at.worth!, size });
        // a ring where it was, tufts of wool thrown out all round
        bits.wool(at.x, y, at.z, 14 + Math.round(6 * size), 11 + 3 * size, 0.17 + 0.06 * size, (time.now * 1013) | 0);
        moments.grow(at.x, y, at.z, 1.1 + size * 0.7, (time.now * 1000) | 0, { x: at.x + 0.3, y: y + size, z: at.z });
      }
    }),
    () => standPlace(tune),
  );
  const standView = buildStandView(tune, root, stand, { topOf: sheep.topOf, scaleOf });
  stations.add(stand.station);

  // ----- the cakes: one station each
  const hats = buildHats(tune, root, sheep);
  const cakes: { cake: Cake; view: CakeView }[] = Array.from({ length: PLATES }, (_, i) => {
    const cake: Cake = createCake(
      `cake ${i + 1}`,
      deps((what, at) => {
        say(cake.station.name, what, at);
        const seed = ((time.now * 1000) | 0) + i * 7919;
        const p = cake.place();
        if (what === 'blow' && at.id !== undefined) {
          const f = view.flameAt();
          const s = sheep.sim.get(at.id);
          const k = scaleOf(at.id);
          const h = s?.heading ?? 0;
          if (s) bits.breath(s.x + Math.sin(h) * 0.95 * k, sheep.topOf(at.id) * 0.62, s.z + Math.cos(h) * 0.95 * k, f.x, f.y, f.z, 0.13, seed);
          bits.smoke(f.x, f.y, f.z, 0.12, seed + 1);
        }
        if (what === 'tick') bits.crumbs(p.x + 0.27 * cake.side.x, at.y * 0.8, p.z + 0.27 * cake.side.z + 0.2, 8 + 4 * (at.n ?? 0), 0.09, seed);
        if (what === 'fresh') moments.grow(p.x, 0.4, p.z, 0.8, seed, { x: p.x + 0.4, y: 1.3, z: p.z });
        if (what === 'pop' && at.id !== undefined) {
          const k = scaleOf(at.id);
          hats.put(at.id);
// (the ring and the star of growing are its own: ../level1)
          bits.confetti(at.x, sheep.topOf(at.id) * 0.8, at.z, 72, 1.05 + 0.4 * k, seed);
        }
      }),
      () => cakePlace(tune, i),
      () => ({ x: get('stations.cakeSideX'), z: get('stations.cakeSideZ') }),
      meadowRoom(tune),
    );
    const view: CakeView = buildCakeView(tune, root, cake, `cake${i + 1}`);
    stations.add(cake.station);
    return { cake, view };
  });

  // ----- the house
  const housePlace = (): Place => ({ x: get('stations.houseX'), z: get('stations.houseZ'), turn: get('stations.houseTurn') * (Math.PI / 180), scale: get('stage.unit') * get('stations.houseSize') });
  const house = createHouse(
    deps((what, at) => {
      say('house', what, at);
      const seed = (time.now * 1000) | 0;
      const p = house.place();
      if (what === 'in') {
        moments.cloud(at.x, 0.2, at.z + 0.5, 0.6, seed);
        bits.hearts(at.x, at.y + 1, at.z + 0.3, 2, 0.1, 0.5, seed + 5);
      }
      // one heart out of a chimney; a knock from inside raises a little dust at its foot
      if (what === 'blow') bits.hearts(at.x, at.y + 0.15, at.z, 1, 0, 0.8, seed + (at.n ?? 0) * 331);
      if (what === 'tick') {
        const f = onMap(p, 0, house.spots().door.z + 0.1);
        const side = house.fill < 0.6 ? -1 : house.fill < 0.8 ? 1 : 0;
        moments.cloud(f.x + side * house.spots().halfWidth * p.scale * 0.8, 0.1, f.z, 0.45, seed);
      }
      if (what === 'pop') {
        const d = house.spots().door;
        const front = onMap(p, d.x, d.z + 0.15);
        bits.hearts(front.x - 1.4, d.y * p.scale + 0.3, front.z, 4, 0.05, 0.5, seed + 17);
        bits.hearts(at.x + 0.5, at.y, at.z, 8, 0.35, 0.7, seed + (at.n ?? 0));
        moments.grow(at.x, at.y + 0.4, at.z, 1.6, seed, { x: at.x + 0.4, y: at.y + 1.6, z: at.z });
        const f = onMap(p, 0, house.spots().door.z + 0.25);
        for (const side of [-1, 1]) moments.cloud(f.x + side * 1.2, 0.2, f.z, 0.7, seed + side);
      }
    }),
    housePlace,
  );
  const houseView = buildHouseView(tune, root, house);
  stations.add(house.station);

  // ----- levels
  const levelOf = (thing: ThingName): number => Math.round(get(`stations.${thing}Level` as 'stations.standLevel'));
  let roomDue = false;
  const setLevels = (): void => {
    const s = levelOf('stand');
    if (s !== stand.level) {
      stand.set(s);
      standView.thing.set(s, time.now);
      roomDue = true;
      if (s > 0) bounceIn(standPlace(tune), 3);
    }
    const n = PLACES[levelOf('cake')];
    cakes.forEach(({ cake, view }, i) => {
      if (cake.on === i < n) return;
      cake.set(i < n);
      view.thing.set(i < n ? 1 : 0, time.now);
      roomDue = true;
      if (i < n) bounceIn(cake.place(), 1.2);
    });
    const h = levelOf('house');
    if (h !== house.level) {
      house.set(h);
      houseView.thing.set(h, time.now);
      roomDue = true;
      if (h > 0) bounceIn(housePlace(), 2 * house.spots().halfWidth);
    }
  };
  /** A star, a ring and dust where a thing springs up. */
  const bounceIn = (p: Place, width: number): void => {
    const seed = (time.now * 1000) | 0;
    moments.grow(p.x, 0.3, p.z, width * 0.9, seed, { x: p.x + width * 0.3, y: 2.2, z: p.z + 0.4 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      moments.cloud(p.x + Math.cos(a) * width * 0.6, 0.2, p.z + Math.sin(a) * width * 0.5, width * 0.35, seed + i * 31);
    }
  };
  // (the new things are low and stand down in the grass: none of it comes up through them)
  let clearDue = true;
  const clear = (): void => {
    clearDue = false;
    if (get('stations.look') === 'model') return keepClear([]);
    const things: { x: number; z: number; r: number; soft: number }[] = [];
    if (stand.level > 0) {
      const p = standPlace(tune);
      things.push({ x: p.x, z: p.z, r: stand.spots().radius * p.scale * 0.95, soft: 0.3 });
    }
    for (const { cake } of cakes) {
      if (!cake.on) continue;
      const p = cake.place();
      things.push({ x: p.x, z: p.z, r: spotsOf(tune).cake.plate * p.scale * 0.95, soft: 0.25 });
    }
    keepClear(things);
  };
  // ----- the earth round their feet
  const earth = createEarth();
  const soil = scene.getObjectByName('ground') as Mesh | undefined;
  if (soil) wearsThrough(soil.material as Material);
  let earthDue = true;
  /** A thing was put somewhere else (its earth does not spread there, it is there). */
  let carried = false;
  /** Seconds sheep still get out of the way of one that was. */
  let movedFor = 0;
  const layEarth = (): void => {
    earthDue = false;
    const on = get('stations.groundOn');
    const size = { around: get('stations.groundAround'), plate: get('stations.groundPlate'), door: get('stations.groundDoor'), doorSide: get('stations.groundDoorSide') };
    const of = (there: boolean, shapes: () => EarthShape[]): EarthShape[] => (on && there ? shapes() : []);
    const at = carried;
    carried = false;
    earth.want('house', of(house.level > 0, () => houseEarth(housePlace(), house.spots(), size)), at);
    earth.want('stand', of(stand.level > 0, () => roundEarth(standPlace(tune), stand.spots().radius, size.around)), at);
    cakes.forEach(({ cake }, i) => earth.want(`cake ${i}`, of(cake.on, () => roundEarth(cake.place(), spotsOf(tune).cake.plate, size.plate)), at));
    setWorn(earth.wanted());
    drawEarth(earth.drawn(), get('stations.groundSoft'));
  };
  tune.onChange((path) => {
    if (!path.startsWith('stations.')) return;
    clearDue = true;
    earthDue = true;
    if (MOVES.test(path)) {
      // (put somewhere else: what is round it goes with it, at once)
      carried = true;
      movedFor = MAKE_ROOM;
    } else stations.moved();
  });

  // ----- making room: a sheep where a thing springs up hops out from under it
  const hops: Hop[] = [];
  const makeRoom = (): void => {
    const blocks = stations.all.flatMap((s) => s.blocks?.() ?? []);
    for (const s of sheep.sim.sheep) {
      if (s.held || grab.busy(s.id) || stations.ownerOf(s.id)) continue;
      for (const b of blocks) {
        const d = Math.hypot(s.x - b.x, s.z - b.z);
        if (d >= b.r + 0.2) continue;
        // (towards the camera when it stands in the middle of it)
        const a = d > 0.1 ? Math.atan2(s.z - b.z, s.x - b.x) : Math.PI / 2;
        const [x, z] = sheep.sim.landingSpot(b.x + Math.cos(a) * (b.r + 1.2), b.z + Math.sin(a) * (b.r + 1.2));
        sheep.sim.hold(s.id);
        hops.push({ id: s.id, t: 0, fromX: s.x, fromZ: s.z, toX: x, toZ: z });
        break;
      }
    }
  };
  // (picked up on the way: it is the hand's)
  bus.on('sheep:grab', ({ id }) => {
    const i = hops.findIndex((h) => h.id === id);
    if (i >= 0) hops.splice(i, 1);
  });
  const stepHops = (dt: number): void => {
    for (const h of [...hops]) {
      h.t += dt;
      const u = Math.min(1, h.t / HOP_TIME);
      const e = u * u * (3 - 2 * u);
      if (!sheep.sim.get(h.id)) {
        hops.splice(hops.indexOf(h), 1);
        continue;
      }
      sheep.sim.carry(h.id, h.fromX + (h.toX - h.fromX) * e, h.fromZ + (h.toZ - h.fromZ) * e);
      const a = sheep.animOf(h.id);
      if (a) a.lift = 4 * 0.9 * u * (1 - u);
      if (u >= 1) {
        hops.splice(hops.indexOf(h), 1);
        sheep.sim.release(h.id, h.toX, h.toZ);
        if (a) putDown(a, sheep.look);
      }
    }
  };

  // ----- the level is done (the last card bought: src/trans1/leave.ts): whoever is in a thing or on
  // it comes out with the wool it has, one after another (trans1.outEvery s apart), so the way on
  // to the second level does not wait for a run to end
  let outIn = -1;
  bus.on('level1:done', () => {
    if (outIn < 0) outIn = 0;
  });
  const stepOut = (dt: number): void => {
    if (outIn < 0) return;
    outIn -= dt;
    if (outIn > 0) return;
    for (const t of things) {
      if (t.on && t.outOne()) {
        outIn = tune.get('trans1.outEvery');
        return;
      }
    }
    outIn = 0;
  };

  // ----- every tick (after the sheep a station has have made their hops: ../level1/index.ts)
  let seenSim = sheep.sim;
  sheep.beforeStep((dt) => {
    if (sheep.sim !== seenSim) {
      seenSim = sheep.sim;
      hops.length = 0;
    }
    setLevels();
    if (roomDue) {
      // (once the sheep's map has the new blocks on it)
      roomDue = false;
      clearDue = true;
      earthDue = true;
      stations.moved();
      makeRoom();
    }
    if (movedFor > 0) {
      movedFor -= dt;
      stations.moved();
      makeRoom();
      // (whoever was on its way to where it stood thinks again)
      for (const s of sheep.sim.sheep) if (sheep.sim.tripOf(s.id)) sheep.sim.trip(s.id, null);
    }
    stepHops(dt);
    stepOut(dt);
    stand.step(dt);
    for (const { cake } of cakes) cake.step(dt);
    house.step(dt);
  });
  let registered = false;
  time.onTick((dt, now) => {
    if (!registered) {
      registered = true;
      register();
    }
    if (clearDue) clear();
    if (earthDue) layEarth();
    if (earth.step(dt, get('stations.groundTime'))) drawEarth(earth.drawn(), get('stations.groundSoft'));
    standView.step(dt, now);
    for (const { view } of cakes) view.step(dt, now);
    houseView.step(dt, now);
    hats.step(dt);
    bits.step(dt);
    moments.step(dt);
  });

  // ----- each of them as it stands there
  /** The spots `far` from a round thing's rim, all round it. */
  const rim = (p: Place, radius: number, far: number): { x: number; z: number }[] =>
    Array.from({ length: 8 }, (_, k) => ({ x: p.x + Math.sin((k * Math.PI) / 4) * (radius * p.scale + far), z: p.z + Math.cos((k * Math.PI) / 4) * (radius * p.scale + far) }));
  const things: ThingOnMap[] = [
    {
      name: 'house',
      thing: 'house',
      group: houseView.thing.group,
      get on() {
        return house.level > 0;
      },
      place: housePlace,
      foot: () => houseEarth(housePlace(), house.spots(), { around: 0, plate: 0, door: 0, doorSide: 0 })[0],
      blocks: () => house.station.blocks?.() ?? [],
      doors: () => [onMap(housePlace(), house.spots().door.x, house.spots().door.z + 1.6 / housePlace().scale)],
      letOut() {
        const n = house.level;
        if (house.guests.length === 0) return;
        house.set(0);
        house.set(n);
      },
      outOne: () => house.outOne(),
    },
    {
      name: 'stand',
      thing: 'stand',
      group: standView.thing.group,
      get on() {
        return stand.level > 0;
      },
      place: () => standPlace(tune),
      foot: () => roundEarth(standPlace(tune), stand.spots().radius, 0)[0],
      blocks: () => stand.station.blocks?.() ?? [],
      doors: () => rim(standPlace(tune), stand.spots().radius, 1.35),
      letOut() {
        const n = stand.level;
        if (!stand.seats.some((s) => s.id !== null)) return;
        stand.set(0);
        stand.set(n);
      },
      outOne: () => stand.outOne(),
    },
    ...cakes.map(({ cake, view }, i): ThingOnMap => ({
      name: `cake ${i + 1}`,
      thing: 'cake',
      group: view.thing.group,
      get on() {
        return cake.on;
      },
      place: () => cake.place(),
      foot: () => roundEarth(cake.place(), spotsOf(tune).cake.plate, 0)[0],
      blocks: () => cake.station.blocks?.() ?? [],
      doors() {
        const d = cake.station.door(-1);
        return d ? [d] : [];
      },
      letOut() {
        if (cake.id === null) return;
        cake.set(false);
        cake.set(true);
      },
      outOne() {
        if (cake.id === null) return false;
        cake.set(false);
        cake.set(true);
        return true;
      },
    })),
  ];

  // ----- window.__game
  let added = 0;
  const api: StationsApi = {
    things,
    level(thing, n) {
      if (n !== undefined) tune.set(`stations.${thing}Level` as 'stations.standLevel', n);
      return levelOf(thing);
    },
    enter(thing, id) {
      const s = sheep.sim.get(id);
      if (!s || s.held) return false;
      const st = stations.all.find((o) => o.name.startsWith(thing) && o.takes(id) && o.free() > 0);
      if (!st || !grab.grab(id)) return false;
      const p = thing === 'stand' ? standPlace(tune) : thing === 'house' ? housePlace() : cakes.find(({ cake }) => cake.station === st)!.cake.place();
      return grab.dropAt(p.x, p.z);
    },
    add(stage) {
      added++;
      const a = added * 2.4;
      const id = life.birth({ x: Math.cos(a) * 1.2, z: 1 + Math.sin(a), y: 0.6 });
      if (id === null) return null;
      for (let i = 0; i < STAGES.indexOf(stage); i++) life.growUp(id);
      return id;
    },
    full() {
      for (const s of sheep.sim.sheep) sheep.sim.setFleece(s.id, 1000);
    },
    hearts() {
      for (const s of sheep.sim.sheep) life.giveHeart(s.id);
    },
  };
  // (C + V + U's shortcuts, src/flow/quick.ts: the panel's "+ sheep", and its "quick through"'s flock,
  // ../level1/panel.ts END: up to 8 grown, 4 teens, 3 lambs)
  offerQuick({
    sheep: (size) => void api.add(STAGE_OF[size]),
    buyThen() {
      for (const [stage, n] of [['adult', 8], ['teen', 4], ['lamb', 3]] as const)
        for (let k = sheep.sim.sheep.filter((s) => life.stageOf(s.id) === stage).length; k < n; k++) if (api.add(stage) === null) break;
    },
  });
  function register(): void {
    const g = window.__game;
    if (!g) return;
    (g as unknown as { stations: StationsApi }).stations = api;
    g._register({
      state: () => ({
        stations: {
          stand: { level: stand.level, can: stand.hand.can, over: stand.hand.over, x: standPlace(tune).x, z: standPlace(tune).z, at: stand.seats.map((_, i) => stand.seatAt(i)), phase: stand.phase, t: stand.t, ball: stand.ball, runs: stand.runs, seats: stand.seats.map((s) => s.id) },
          cakes: cakes.map(({ cake }) => ({ on: cake.on, can: cake.hand.can, over: cake.hand.over, x: cake.place().x, z: cake.place().z, phase: cake.phase, bites: cake.bites, lit: cake.lit, id: cake.id })),
          house: { level: house.level, can: house.hand.can, over: house.hand.over, x: housePlace().x, z: housePlace().z, phase: house.phase, t: house.t, bangs: house.bangs, guests: house.guests.map((g) => g.id) },
          owners: sheep.sim.sheep.map((s) => [s.id, stations.ownerOf(s.id)?.name ?? null]),
        },
      }),
    });
  }
}

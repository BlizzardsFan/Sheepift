// The super wool cart as drawn (./super-vac.ts moves it): the wool cart's own model
// (../vacuum-view.ts VACUUM_FILE) made `size` times a wool cart, in the same stuff and colours, and
// a few things on it made here: three grey hoops round its funnel, a round power gauge on its top
// that always faces the camera (green, yellow and berry-red thirds over its upper half, an ink
// needle, a stop pin at the red end), two grey chimney caps behind, the wool heaped up in its box,
// and the white wind winding into its funnel. Also its shadow on the ground and the tufts of wool
// flying into the funnel. All of it plain transforms each frame.
import {
  CanvasTexture,
  CircleGeometry,
  RingGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry, Camera, Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { addToScene } from '../../props/add';
import { loadModelFile } from '../../props/factory-models';
import { clayGeometry } from '../../props/level1-clay';
import { puffGeometry } from '../../props/puff';
import { createToon, PLAIN_LOOK } from '../../props/toon';
import { woolLook } from '../../wool/look';
import { woolPuffSpec } from '../../wool/params';
import { CREAM_SHIFT, modelMaterial } from '../props-models';
import { CART, VACUUM_FILE, windShape } from '../vacuum-view';

/** How it is to be drawn this frame. */
export interface SuperVacPose {
  /** Its middle on the floor, and how long it is (m). */
  x: number;
  z: number;
  long: number;
  /** Hum and shudder: its body up and down, and to and fro (m); tipped back so far (rad, nose up). */
  buzzY: number;
  buzzX: number;
  tip: number;
  /** Swollen (1: as it is); its lip opened (1: as it is). */
  swell: number;
  lip: number;
  /** Each hoop's size (1: as it is). */
  hoops: readonly number[];
  /** The gauge's needle, radians from straight up, to the right above 0 (-pi/2: nothing). */
  needle: number;
  /** The wool in its box, 0 .. 1 (1: heaped up over the rim). */
  heap: number;
  /** The chimney caps hop this high (m). */
  caps: number;
  /** The wind into its funnel, a fan of strands over the field: how strong (0: none .. 1), each arm's way (rad round from straight ahead, towards +z above 0) and how far it reaches (m), turned so far (rad). */
  wind: number;
  fan: readonly { yaw: number; reach: number }[];
  turned: number;
  /** The gauge's rim lit in the gear's colour (0: none, 1 green, 2 yellow, 3 red), and how bright (0 .. 1). */
  gear: number;
  glow: number;
  /** Its shadow on the ground, 0 .. 1 of tune trans2.shadow, and where its middle is along x. */
  shadow: number;
  shadowX: number;
}

/** A white streak: behind a flying sheep (where its head is, the way back along its way, how long), or a gust of the wind on its way from a sheep to the funnel (`wide`: how thick against a sheep's streak, 1 left out). */
export interface Trail {
  wide?: number;
  x: number;
  y: number;
  z: number;
  bx: number;
  by: number;
  bz: number;
  long: number;
}

/** A puff of the sneeze, out of the funnel: which way (unit, on the floor's plan, and up), how far out (m), how big (m). */
export interface Puff {
  dx: number;
  dy: number;
  dz: number;
  far: number;
  size: number;
}

/** One tuft of wool on its way into the funnel: from, how far along 0 .. 1, how big (m). */
/** A track a sheep's feet have left on the floor as it was dragged: from, to, how wide (m). */
export interface Rut {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  wide: number;
}

export interface Tuft {
  x: number;
  y: number;
  z: number;
  u: number;
  size: number;
  arc: number;
}

export interface SuperVacView {
  /** Is the model there yet? */
  readonly ready: boolean;
  draw(pose: SuperVacPose, tufts: readonly Tuft[], camera: Camera, trails?: readonly Trail[], puffs?: readonly Puff[], ruts?: readonly Rut[]): void;
  /** The middle of its funnel's lip on the map, and its radius (m), as last drawn. */
  lip(): { x: number; y: number; z: number; r: number };
  /** The top middle of the wool in its box (where the sheep in it look out), as last drawn. */
  heapTop(): { x: number; y: number; z: number };
  /** The tops of its chimney caps, as last drawn. */
  capTops(): { x: number; y: number; z: number }[];
  hide(): void;
}

/** In the model's own frame (1 long; x towards the funnel): the hoops (along x, how far round), the gauge (its middle, its radius), the chimney caps. */
const HOOPS = [
  { x: 0.345, r: 0.17 },
  { x: 0.39, r: 0.185 },
  { x: 0.435, r: 0.2 },
];
const HOOP_THICK = 0.024;
const GAUGE = { x: 0.12, y: 0.66, z: 0.1, r: 0.16 };
const CAPS = { x: [0.02, 0.21], y: 0.6, z: -0.12, r: 0.04, high: 0.06 };
/** The colours the parts made here have (the cart's own grey and cream; the gauge's thirds and needle). */
const GREY = { light: '#c3bcb6', mid: '#a59d99', dark: '#7d757a' };
const DIAL = { face: '#fbf5e8', rim: '#a59d99', green: '#7cc444', yellow: '#f0c058', red: '#c9486a', ink: '#3a2a33' };

/** The gauge's face: a cream round in a grey rim, its upper half in three coloured thirds, the stop pin at the red end. */
function dialTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const m = 128;
  g.fillStyle = DIAL.rim;
  g.beginPath();
  g.arc(m, m, 126, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = DIAL.face;
  g.beginPath();
  g.arc(m, m, 108, 0, Math.PI * 2);
  g.fill();
  // (the thirds: from the left, over the top, to the right; canvas angles run clockwise from +x)
  const third = (from: number, color: string): void => {
    g.strokeStyle = color;
    g.lineWidth = 30;
    g.beginPath();
    g.arc(m, m, 84, Math.PI + from, Math.PI + from + Math.PI / 3);
    g.stroke();
  };
  third(0, DIAL.green);
  third(Math.PI / 3, DIAL.yellow);
  third((2 * Math.PI) / 3, DIAL.red);
  g.fillStyle = DIAL.rim;
  g.beginPath();
  g.arc(m + 104, m + 8, 9, 0, Math.PI * 2);
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A soft round dark patch, for its shadow. */
function shadowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, 'rgba(58,42,51,1)');
  grad.addColorStop(0.6, 'rgba(58,42,51,0.8)');
  grad.addColorStop(1, 'rgba(58,42,51,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

const MOST_TUFTS = 700;
const MOST_TRAILS = 700;
const MOST_RUTS = 440;
const MOST_ARMS = 6;

export function buildSuperVacView(tune: Tune, parent: Object3D): SuperVacView {
  const root = new Group();
  root.name = 'level2-super-vac';
  parent.add(root);
  root.visible = false;

  // the cart, in its own frame (1 long, funnel to +x), turned so that the funnel faces the field (-x)
  const cart = new Group();
  root.add(cart);
  const body = new Group();
  cart.add(body);
  let ready = false;
  void loadModelFile(VACUUM_FILE)
    .then((model) => {
      const whole = clayGeometry(model, tune.get('stations.claySmooth'));
      const g = (whole.index ? whole.toNonIndexed() : whole.clone()) as BufferGeometry;
      g.rotateY(Math.PI / 2);
      whole.dispose();
      const paint = modelMaterial(tune, model.map, ['fence'], 'own');
      paint.set({ rampShift: CREAM_SHIFT });
      addToScene(body, new Mesh(g, paint.material), { cast: true, receive: true });
      ready = true;
    })
    .catch((error: unknown) => console.warn(`level2: ${VACUUM_FILE}: ${String(error)}`));

  const grey = createToon(tune, { ...PLAIN_LOOK, ...GREY });
  const hoops = HOOPS.map((h) => {
    const m = new Mesh(new TorusGeometry(h.r, HOOP_THICK, 8, 32), grey.material);
    m.rotation.y = Math.PI / 2;
    m.position.set(h.x, CART.lip.y, 0);
    addToScene(body, m, { cast: true });
    return m;
  });
  const caps = CAPS.x.map((x) => {
    const m = new Mesh(new CylinderGeometry(CAPS.r, CAPS.r * 1.1, CAPS.high, 16), grey.material);
    m.position.set(x, CAPS.y, CAPS.z);
    addToScene(body, m, { cast: true });
    return m;
  });
  // the wool in its box
  const white = createToon(tune, woolLook(tune));
  const heapGeo = puffGeometry({ ...woolPuffSpec(tune, 0), count: 30, core: 0.8, lobeMin: 0.3, lobeMax: 0.42, bump: 0.5 });
  heapGeo.computeBoundingBox();
  const hb = heapGeo.boundingBox!.getSize(new Vector3());
  heapGeo.scale(1 / hb.x, 1 / hb.y, 1 / hb.z);
  const heap = new Mesh(heapGeo, white.material);
  addToScene(body, heap, { cast: true });
  const hollow = CART.box.hollow;
  const heapAt = { x: (hollow.back + hollow.fore) / 2, y: CART.box.wool.y, z: 0 };

  // the gauge: in the scene itself, always facing the camera
  const gauge = new Group();
  root.add(gauge);
  const face = new Mesh(new CircleGeometry(1, 40), new MeshBasicMaterial({ map: dialTexture(), toneMapped: false }));
  gauge.add(face);
  const needle = new Group();
  needle.position.z = 0.02;
  gauge.add(needle);
  const ink = new MeshBasicMaterial({ color: DIAL.ink, toneMapped: false });
  const stick = new Mesh(new PlaneGeometry(0.09, 0.72), ink);
  stick.position.y = 0.3;
  needle.add(stick);
  // (its rim, lit in the gear's colour, just behind the face)
  const glowMat = new MeshBasicMaterial({ color: DIAL.green, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const glow = new Mesh(new RingGeometry(0.98, 1.22, 48), glowMat);
  glow.position.z = -0.01;
  gauge.add(glow);
  const hub = new Mesh(new CircleGeometry(0.12, 20), ink);
  hub.position.z = 0.01;
  gauge.add(hub);

  // the wind into the funnel: a fan of arms out of the lip over the field, each a few strands
  // winding in (the wool cart's own wind, drawn out long)
  const windWhite = new MeshBasicMaterial({ color: '#fffdf6', transparent: true, opacity: 0.22, depthWrite: false });
  const windGeo = windShape(3);
  const arms = Array.from({ length: MOST_ARMS }, () => {
    const holder = new Group();
    const tilt = new Group();
    const m = new Mesh(windGeo, windWhite);
    m.frustumCulled = false;
    tilt.add(m);
    holder.add(tilt);
    holder.visible = false;
    root.add(holder);
    return { holder, tilt, m };
  });
  // the tracks dragged feet leave on the floor
  const rutGeo = new PlaneGeometry(1, 1);
  rutGeo.rotateX(-Math.PI / 2);
  const rutMesh = new InstancedMesh(rutGeo, new MeshBasicMaterial({ color: '#70420f', transparent: true, opacity: 0.7, depthWrite: false }), MOST_RUTS);
  rutMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  rutMesh.frustumCulled = false;
  rutMesh.count = 0;
  rutMesh.renderOrder = 1;
  root.add(rutMesh);

  // its shadow
  const shadowMat = new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0 });
  const shadow = new Mesh(new PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  root.add(shadow);

  // the tufts in the air
  const tuftGeo = puffGeometry({ ...woolPuffSpec(tune, 1), count: 10, core: 0.8, lobeMin: 0.3, lobeMax: 0.45, bump: 0.5 });
  tuftGeo.computeBoundingSphere();
  const tuftR = tuftGeo.boundingSphere!.radius || 1;
  const tufts = new InstancedMesh(tuftGeo, white.material, MOST_TUFTS);
  tufts.instanceMatrix.setUsage(DynamicDrawUsage);
  tufts.frustumCulled = false;
  tufts.count = 0;
  root.add(tufts);

  // the streaks behind the flying sheep, and the gusts
  const trailGeo = new CylinderGeometry(0.3, 0.03, 1, 8, 1, true);
  trailGeo.translate(0, -0.5, 0);
  trailGeo.rotateX(-Math.PI / 2);
  const trailMesh = new InstancedMesh(trailGeo, new MeshBasicMaterial({ color: '#fffdf6', transparent: true, opacity: 0.55, depthWrite: false }), MOST_TRAILS);
  trailMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  trailMesh.frustumCulled = false;
  trailMesh.count = 0;
  root.add(trailMesh);

  // the sneeze's puffs
  const puffMesh = new InstancedMesh(heapGeo, white.material, 24);
  puffMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  puffMesh.frustumCulled = false;
  puffMesh.count = 0;
  root.add(puffMesh);
  const GEAR_COLORS = [DIAL.green, DIAL.green, DIAL.yellow, DIAL.red];

  const m4 = new Matrix4();
  const q = new Quaternion();
  const v = new Vector3();
  const s = new Vector3();
  const lipNow = { x: 0, y: 0, z: 0, r: 1 };
  const heapNow = { x: 0, y: 0, z: 0 };
  const AHEAD = new Vector3(0, 0, 1);
  const UP = new Vector3(0, 1, 0);
  const dir = new Vector3();

  return {
    get ready() {
      return ready;
    },
    draw(p, flying, camera, trails = [], puffs = [], ruts = []) {
      root.visible = true;
      const L = p.long;
      // the cart: its middle at (x, z), funnel towards -x, its body swollen and shuddering
      cart.position.set(p.x + p.buzzX, p.buzzY, p.z);
      cart.rotation.set(0, Math.PI, p.tip);
      cart.scale.set(L * p.swell, L * p.swell, L * p.swell);
      cart.updateMatrixWorld(true);
      hoops.forEach((h, i) => h.scale.setScalar(p.hoops[i] ?? 1));
      hoops[2].scale.multiplyScalar(p.lip);
      for (const [i, c] of caps.entries()) c.position.y = CAPS.y + CAPS.high / 2 + (p.caps / L) * (i === 0 ? 1 : 0.7);
      // the heap: from the box's floor up over its rim
      const full = Math.max(0, Math.min(1, p.heap));
      heap.visible = full > 0.01;
      const wide = 2 * Math.min(hollow.half, (hollow.fore - hollow.back) / 2) * (0.6 + 0.45 * full);
      heap.scale.set(wide * 1.1, (0.1 + 0.25 * full) * 1, wide);
      heap.position.set(heapAt.x, hollow.floor + (heapAt.y - hollow.floor) * full + 0.06 * full, 0);
      heapNow.x = heapAt.x;
      heapNow.y = heap.position.y + heap.scale.y * 0.45;
      heapNow.z = 0;
      v.set(heapNow.x, heapNow.y, heapNow.z).applyMatrix4(cart.matrixWorld);
      Object.assign(heapNow, { x: v.x, y: v.y, z: v.z });
      // the lip, as drawn
      v.set(0.5, CART.lip.y, 0).applyMatrix4(cart.matrixWorld);
      Object.assign(lipNow, { x: v.x, y: v.y, z: v.z, r: CART.lip.r * L * p.swell * p.lip });
      // the gauge: over its top, a little forward, facing the camera
      v.set(GAUGE.x, GAUGE.y + GAUGE.r, GAUGE.z).applyMatrix4(cart.matrixWorld);
      gauge.position.copy(v);
      gauge.quaternion.copy(camera.quaternion);
      gauge.scale.setScalar(GAUGE.r * L * p.swell);
      needle.rotation.z = -p.needle;
      glowMat.color.set(GEAR_COLORS[Math.max(0, Math.min(3, p.gear))]);
      glowMat.opacity = p.gear > 0 ? Math.max(0, Math.min(1, p.glow)) : 0;
      // the wind
      arms.forEach((arm, k) => {
        const way = p.fan[k];
        arm.holder.visible = p.wind > 0 && way !== undefined;
        if (!arm.holder.visible || !way) return;
        arm.holder.position.set(lipNow.x, lipNow.y, lipNow.z);
        arm.holder.rotation.y = way.yaw;
        // (down to the floor where it ends)
        arm.tilt.rotation.z = Math.atan2(lipNow.y - 0.6, Math.max(1, way.reach));
        arm.m.rotation.set(-p.turned * (k % 2 ? 1 : -1) + 1.3 * k, Math.PI, 0, 'YXZ');
        const r = lipNow.r * (0.22 + 0.16 * p.wind);
        arm.m.scale.set(Math.max(lipNow.r, way.reach / 1.6), r, r);
      });
      // the tracks on the floor
      const nr = Math.min(MOST_RUTS, ruts.length);
      for (let i = 0; i < nr; i++) {
        const rt = ruts[i];
        const dx = rt.x1 - rt.x0;
        const dz = rt.z1 - rt.z0;
        v.set((rt.x0 + rt.x1) / 2, 0.07, (rt.z0 + rt.z1) / 2);
        q.setFromAxisAngle(UP, Math.atan2(dx, dz));
        rutMesh.setMatrixAt(i, m4.compose(v, q, s.set(rt.wide, 1, Math.max(0.01, Math.hypot(dx, dz)))));
      }
      rutMesh.count = nr;
      rutMesh.instanceMatrix.needsUpdate = true;
      // the shadow
      shadowMat.opacity = tune.get('trans2.shadow') * Math.max(0, Math.min(1, p.shadow));
      shadow.visible = shadowMat.opacity > 0.003;
      shadow.position.set(p.shadowX, 0.03, p.z);
      shadow.scale.set(L * 1.25, L * 0.9, 1);
      // the tufts: from where they came off, by way of an arch, into the lip, thinner as they go
      const n = Math.min(MOST_TUFTS, flying.length);
      for (let i = 0; i < n; i++) {
        const t = flying[i];
        const u = t.u * t.u * (3 - 2 * t.u) * 0.4 + t.u * t.u * 0.6;
        const y = t.y + (lipNow.y - t.y) * u + t.arc * 4 * u * (1 - u);
        v.set(t.x + (lipNow.x - t.x) * u, y, t.z + (lipNow.z - t.z) * u);
        dir.set(lipNow.x - v.x, lipNow.y - v.y, lipNow.z - v.z);
        if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
        q.setFromUnitVectors(AHEAD, dir.normalize());
        const r = (t.size / tuftR) * (1 - 0.5 * u);
        s.set(r * (1 - 0.4 * u), r * (1 - 0.4 * u), r * (1 + 1.6 * u));
        tufts.setMatrixAt(i, m4.compose(v, q, s));
      }
      tufts.count = n;
      tufts.instanceMatrix.needsUpdate = true;
      // the streaks: from the sheep back along its way
      const nt = Math.min(MOST_TRAILS, trails.length);
      for (let i = 0; i < nt; i++) {
        const tr = trails[i];
        v.set(tr.x, tr.y, tr.z);
        q.setFromUnitVectors(AHEAD, dir.set(tr.bx, tr.by, tr.bz).normalize());
        trailMesh.setMatrixAt(i, m4.compose(v, q, s.set(tr.wide ?? 1, tr.wide ?? 1, tr.long)));
      }
      trailMesh.count = nt;
      trailMesh.instanceMatrix.needsUpdate = true;
      // the sneeze: puffs thrown out of the lip, growing as they go
      const np = Math.min(24, puffs.length);
      for (let i = 0; i < np; i++) {
        const pf = puffs[i];
        v.set(lipNow.x + pf.dx * pf.far, lipNow.y + pf.dy * pf.far, lipNow.z + pf.dz * pf.far);
        q.identity();
        puffMesh.setMatrixAt(i, m4.compose(v, q, s.set(pf.size * 1.3, pf.size, pf.size * 1.1)));
      }
      puffMesh.count = np;
      puffMesh.instanceMatrix.needsUpdate = true;
    },
    lip: () => ({ ...lipNow }),
    capTops: () =>
      caps.map((c) => {
        const at = new Vector3(c.position.x, c.position.y + CAPS.high / 2, c.position.z).applyMatrix4(cart.matrixWorld);
        return { x: at.x, y: at.y, z: at.z };
      }),
    heapTop: () => ({ ...heapNow }),
    hide() {
      root.visible = false;
    },
  };
}

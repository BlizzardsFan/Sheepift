// The middle of the way from the first level to the second (./arrive.ts): how the first level's
// picture (./picture.ts) gives way to the second level, what the sheep do meanwhile and how the
// camera draws back. One per ?variant=trans1= (./carry.ts). Every number is in tune trans1
// (first values, nobody has set them).
import { Euler, Matrix4, CustomBlending, Mesh, MeshBasicMaterial, OneFactor, Shape, ShapeGeometry, SrcColorFactor, ZeroFactor, Color } from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import type { Tune } from '../config/tune';
import { backOut, powerOut } from '../hud/juice';
import { smoothstep } from '../render/grade';
import type { SheepHandle } from '../sheep/index';
import type { Moments } from '../sheep/moments';
import type { Trans1Options, Trans1Way } from './carry';
import { trans1Wait } from './carry';
import type { Laid } from './picture';
import { Vector3 } from 'three';

export interface MiddleDeps {
  tune: Tune;
  laid: Laid | null;
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  sheep: SheepHandle;
  sheepRoot(): Object3D | undefined;
  beat(what: string, at?: { x: number; z: number }): void;
  marks: Moments;
  /** The second level's ground, half its size (m). */
  newGround(): { halfX: number; halfZ: number };
  scene: Object3D;
}

export interface Middle {
  /** The new page is all there (s): the things are put down from here on. */
  readonly ready: number;
  /** The barn and the trees behind the field are put down too (they were under the picture, not brought by the line). */
  readonly backdrop: boolean;
  /** How far the camera has drawn back at t, 0 .. 1. */
  cam(t: number): number;
  step(t: number, dt: number): void;
  /** Done: everything as it is to stay. */
  end(): void;
}

/** The line's way across, 0 .. 1 over u in 0 .. 1: eased in and out over `a` of it at each end, straight between (pure). */
export function easedRun(u: number, a: number): number {
  const c = Math.min(1, Math.max(0, u));
  const e = Math.min(0.5, Math.max(0, a));
  if (e <= 0) return c;
  // speed rises over e, stays, falls over e; area 1
  const v = 1 / (1 - e);
  if (c < e) return (0.5 * v * c * c) / e;
  if (c > 1 - e) return 1 - (0.5 * v * (1 - c) * (1 - c)) / e;
  return 0.5 * v * e + v * (c - e);
}

export function buildMiddle(way: Exclude<Trans1Way, 'off'>, opt: Trans1Options, deps: MiddleDeps): Middle {
  if (way === 'a') return buildCloth(deps);
  if (way === 'c') return buildCut(deps);
  return buildSweep(opt, deps);
}

const DEG = Math.PI / 180;

/** d: a line across from the right to the left. */
function buildSweep(opt: Trans1Options, deps: MiddleDeps): Middle {
  const { tune, laid, camera, canvas } = deps;
  // (?variant=trans1wait=short, the default: the line sets off lineInShort s after the page is up)
  const short = typeof window !== 'undefined' && trans1Wait(window.location.search) === 'short';
  const get = (k: string): number => tune.get(`trans1.${k === 'lineIn' && short ? 'lineInShort' : k}` as 'trans1.lineIn');
  const lineIn = (): number => get('lineIn');
  const lineEnd = (): number => get('lineIn') + get('lineTime');
  // (for the sound: the line sets off, and it is across)
  const said = { line: false, swept: false };
  return {
    get ready() {
      return lineEnd();
    },
    backdrop: false,
    cam: (t) => (t < lineIn() ? 0 : smoothstep(0, 1, (t - lineIn()) / Math.max(1e-3, get('lineTime')))),
    step(t) {
      if (t >= lineIn() && !said.line && (said.line = true)) deps.beat('line');
      if (t >= lineEnd() && !said.swept && (said.swept = true)) deps.beat('swept');
      if (!laid) return;
      const w = canvas.clientWidth || 1;
      const px = 2 / w;
      const lw = get('lineWidth');
      let edge: number;
      if (t < lineIn()) edge = 1 + (lw + 2) * px - smoothstep(0, 1, t / Math.max(1e-3, lineIn())) * (lw + 8) * px;
      else {
        const u = (t - lineIn()) / Math.max(1e-3, get('lineTime'));
        const run = easedRun(u, get('lineEase') / Math.max(1e-3, get('lineTime')));
        const a = 1 - 6 * px;
        const b = -1 - (30 + lw) * px;
        edge = a + (b - a) * run;
      }
      const s = laid.state;
      s.edge = t >= lineEnd() ? -3 : edge;
      s.torn = opt.line === 'torn' ? 1 : 0;
      s.lineWidth = opt.line === 'torn' ? lw : 3;
      s.jag = get('lineJag');
      s.jagStep = get('lineJagStep');
      const flick = get('lineFlicker');
      s.seed = flick > 0 ? Math.floor(t / flick) : 0;
      laid.update(camera, w, canvas.clientHeight || 1);
      // (the sheep it passes under go on as they were: nobody is bumped)
    },
    end() {},
  };
}

/** a: the first level is a cloth pulled away to the left; the flock stays where it stood, as things on a table do when the cloth is pulled from under them. */
function buildCloth(deps: MiddleDeps): Middle {
  const { tune, laid, camera, canvas } = deps;
  const get = (k: string): number => tune.get(`trans1.${k}` as 'trans1.clothReady');
  return {
    get ready() {
      return get('clothReady');
    },
    backdrop: true,
    cam: (t) => {
      const at = get('clothPull');
      return t < at ? 0 : powerOut(Math.min(1, (t - at) / Math.max(1e-3, get('clothCam'))), 3);
    },
    step(t) {
      const prep = get('clothPrep');
      const pull = get('clothPull');
      const out = get('clothOut');
      const ready = (k: number): number => Math.min(1, Math.max(0, k));
      // the cloth: a little to the right, still; then off to the left, faster and faster, stretched
      let shift = 0;
      let stretch = 1;
      if (t < prep) shift = get('clothReach') * powerOut(t / prep, 2);
      else if (t < pull) shift = get('clothReach');
      else {
        const u = (t - pull) / Math.max(1e-3, out);
        shift = get('clothReach') - get('clothFar') * u * u;
        stretch = 1 + (get('clothStretch') - 1) * ready(u);
      }
      // the new ground spreads out from under it: as big as the first level's at first
      const g = deps.newGround();
      const from = { x: get('oldHalfX'), z: get('oldHalfZ') };
      const s0 = get('spreadAt');
      const k = ready((t - s0) / Math.max(1e-3, get('spreadTime')));
      const grow = k <= 0 ? 0 : backOut(k, 1.2);
      const pad = get('newPad');
      if (laid) {
        laid.state.edge = 2;
        laid.state.torn = 0;
        laid.state.cloth = 1;
        laid.state.shiftX = t < pull + out + 0.1 ? shift : -1e4;
        laid.state.stretchX = stretch;
        laid.state.spread.set(from.x + (g.halfX + pad - from.x) * grow, from.z + (g.halfZ + pad - from.z) * grow);
        laid.update(camera, canvas.clientWidth || 1, canvas.clientHeight || 1);
        laid.mesh.visible = t < s0 + get('spreadTime') + 0.05;
      }
      if (t >= pull && t < pull + 0.02) deps.beat('pull');
    },
    end() {},
  };
}

/** The rounded box's outline at share u of the way round (clockwise on the screen from the top right corner), as the picture's shader goes round it (pure). */
export function rectPoint(rect: { x: number; z: number; hx: number; hz: number; r: number }, u: number): { x: number; z: number } {
  const a0 = Math.atan2(-rect.hz, rect.hx);
  const a = a0 + u * Math.PI * 2;
  const dx = Math.cos(a);
  const dz = Math.sin(a);
  // along the ray from the middle, the first point on the rounded box (halving)
  const dist = (k: number): number => {
    const qx = Math.abs(dx * k) - (rect.hx - rect.r);
    const qz = Math.abs(dz * k) - (rect.hz - rect.r);
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rect.r;
  };
  let lo = 0;
  let hi = Math.hypot(rect.hx, rect.hz) + 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (dist(mid) < 0) lo = mid;
    else hi = mid;
  }
  return { x: rect.x + dx * lo, z: rect.z + dz * lo };
}

/** The scissors' two pictures: where the pin is, and which way the blades point (degrees, on the picture, y down). */
const SCISSORS = {
  open: { src: 'ui/scissors-big-open.webp', w: 500, h: 508, pinX: 240.2, pinY: 249.5, blades: -125 },
  shut: { src: 'ui/scissors-big-shut.webp', w: 412, h: 447, pinX: 175.6, pinY: 201.6, blades: -120 },
} as const;

/** c: cut out round the flock, lifted, the rest of the page pulled away, put down on the new one. */
function buildCut(deps: MiddleDeps): Middle {
  const { tune, laid, camera, canvas, sheep } = deps;
  const get = (k: string): number => tune.get(`trans1.${k}` as 'trans1.cutDraw');
  // the box: as the plan has it, or bigger to take every sheep in with room round it
  const room = get('cutRoom');
  const far = sheep.sim.sheep.reduce((m, q) => ({ x: Math.max(m.x, Math.abs(q.x) + room), z: Math.max(m.z, Math.abs(q.z) + room) }), { x: get('cutHalfX'), z: get('cutHalfZ') });
  const rect = { x: 0, z: 0, hx: far.x, hz: far.z, r: get('cutCorner') };
  const flock = sheep.sim.sheep.map((s) => s.id);

  // ----- the scissors, drawn over the picture
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:5;display:none;will-change:transform;filter:drop-shadow(6px 8px 3px rgba(58,42,51,0.25));';
  document.body.appendChild(img);
  let shown: 'open' | 'shut' | null = null;
  const v = new Vector3();
  const onScreen = (x: number, z: number, y = 0): { x: number; y: number } => {
    v.set(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };
  const drawScissors = (at: { x: number; y: number } | null, angle: number, which: 'open' | 'shut', squeeze: number): void => {
    if (!at) {
      img.style.display = 'none';
      return;
    }
    const p = SCISSORS[which];
    if (shown !== which) {
      img.src = `${import.meta.env.BASE_URL}${p.src}`;
      shown = which;
    }
    const k = (get('scissorsHigh') / SCISSORS.open.h) * ((canvas.clientHeight || 900) / 900) * squeeze;
    img.style.display = 'block';
    img.style.width = `${p.w * k}px`;
    img.style.height = `${p.h * k}px`;
    img.style.transformOrigin = `${p.pinX * k}px ${p.pinY * k}px`;
    img.style.transform = `translate(${at.x - p.pinX * k}px, ${at.y - p.pinY * k}px) rotate(${angle - p.blades}deg)`;
  };
  /** Where the cut has got to (share of the way round), at t. */
  const cutShare = (t: number): number => {
    const t0 = get('cutDraw') + get('cutIn');
    const n = Math.max(1, Math.round(get('cutSnips')));
    const each = get('cutSnip');
    if (t < t0) return 0;
    const k = Math.min(n - 1, Math.floor((t - t0) / each));
    const shut = get('cutShut');
    const within = Math.min(1, (t - t0 - k * each) / shut);
    return Math.min(1, (k + powerOut(within, 2)) / n);
  };
  const cutEnd = (): number => get('cutDraw') + get('cutIn') + Math.round(get('cutSnips')) * get('cutSnip');

  // ----- the piece's shadow over the hole (the picture draws it over the page round it)
  const shape = new Shape();
  {
    const { hx, hz, r } = rect;
    shape.moveTo(-hx + r, -hz);
    shape.lineTo(hx - r, -hz);
    shape.quadraticCurveTo(hx, -hz, hx, -hz + r);
    shape.lineTo(hx, hz - r);
    shape.quadraticCurveTo(hx, hz, hx - r, hz);
    shape.lineTo(-hx + r, hz);
    shape.quadraticCurveTo(-hx, hz, -hx, hz - r);
    shape.lineTo(-hx, -hz + r);
    shape.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  }
  const ink = new Color('#3a2a33');
  const shadow = new Mesh(
    new ShapeGeometry(shape, 8),
    new MeshBasicMaterial({ color: new Color(1, 1, 1).lerp(ink, 0.28), blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, depthWrite: false }),
  );
  shadow.rotation.x = Math.PI / 2;
  shadow.renderOrder = 4;
  shadow.visible = false;
  deps.scene.add(shadow);

  let landed = false;
  const reacted = new Set<string>();
  const once = (key: string): boolean => {
    if (reacted.has(key)) return false;
    reacted.add(key);
    return true;
  };
  const baseY = { y: null as number | null };
  const tilt = new Matrix4();
  const euler = new Euler();
  /** The flock up with the piece and tilted with it, about the piece's middle. */
  const liftFlock = (h: number, rx = 0, rz = 0): void => {
    const root = deps.sheepRoot();
    if (!root) return;
    baseY.y ??= root.position.y;
    root.rotation.set(rx, 0, rz);
    // (the root turns about its own origin: put that at the piece's middle, at its height)
    const mid = new Vector3(rect.x, 0, rect.z);
    const turned = mid.clone().applyEuler(root.rotation);
    root.position.set(mid.x - turned.x, baseY.y + h + mid.y - turned.y, mid.z - turned.z);
  };
  return {
    get ready() {
      return get('cutEatAt');
    },
    backdrop: true,
    cam: (t) => (t < get('cutPageAt') ? 0 : smoothstep(0, 1, (t - get('cutPageAt')) / Math.max(1e-3, get('cutCam')))),
    step(t) {
      const drawT = get('cutDraw');
      const end = cutEnd();
      const liftAt = end + get('cutLast');
      const liftT = get('cutLift');
      const high = get('cutHigh');
      const downAt = get('cutDownAt');
      const downT = get('cutDownTime');
      // the piece's height: a little sunk at the last snip, up past it and back, a slow sway, then down faster and faster
      let h = 0;
      if (t >= end && t < liftAt) h = -0.05 * Math.sin(((t - end) / get('cutLast')) * Math.PI);
      else if (t >= liftAt && t < liftAt + liftT) h = high * backOut((t - liftAt) / liftT, 1.4);
      else if (t >= liftAt + liftT && t < downAt) {
        const k = t - liftAt - liftT;
        h = high + 0.12 * Math.sin(k * (Math.PI * 2) / 1.1) * Math.exp(-k * 0.8);
      } else if (t >= downAt && t < downAt + downT) {
        const u = (t - downAt) / downT;
        h = (high + 0.12 * Math.sin((downAt - liftAt - liftT) * (Math.PI * 2) / 1.1) * Math.exp(-(downAt - liftAt - liftT) * 0.8)) * (1 - u * u);
      }
      // swaying as a tray does while it hangs: a little left and right, a little to and fro, slow, less and less
      let rx = 0;
      let rz = 0;
      if (t >= liftAt + liftT * 0.5 && t < downAt + downT) {
        const k = t - liftAt - liftT * 0.5;
        const left = Math.exp(-k * 0.7) * (t < downAt ? 1 : 1 - (t - downAt) / downT);
        rz = get('cutSway') * DEG * Math.sin((k * Math.PI * 2) / 1.1) * left;
        rx = get('cutSway') * 0.75 * DEG * Math.sin((k * Math.PI * 2) / 1.1 + 1.3) * left;
      }
      tilt.makeRotationFromEuler(euler.set(rx, 0, rz));
      liftFlock(Math.max(0, h), rx, rz);
      // the rest of the page goes off to the left, the new ground spreads out under it all
      const pageAt = get('cutPageAt');
      const pu = Math.max(0, (t - pageAt) / Math.max(1e-3, get('cutPageOut')));
      const pageX = pu <= 0 ? 0 : pu >= 1 ? -1e4 : -get('clothFar') * pu * pu;
      const g = deps.newGround();
      const sk = Math.min(1, Math.max(0, (t - get('cutSpreadAt')) / Math.max(1e-3, get('spreadTime'))));
      const grow = sk <= 0 ? 0 : backOut(sk, 1.2);
      const pad = get('newPad');
      // the straw eats in from the edge once it is down
      const eatAt = get('cutEatAt');
      const eatK = (t - eatAt) / Math.max(1e-3, get('cutEatTime'));
      const deep = Math.min(rect.hx, rect.hz) + 1;
      const eaten = t < eatAt ? -1 : smoothstep(0, 1, eatK) * deep;
      if (laid) {
        const s = laid.state;
        s.cut = 1;
        s.rect.set(rect.x, rect.z, rect.hx, rect.hz);
        s.rectR = rect.r;
        s.wander = get('cutWander');
        s.drawn = Math.min(1, t / Math.max(1e-3, drawT));
        s.cutDone = cutShare(t);
        s.lift = Math.max(0, h);
        s.wall = get('cutWall');
        s.eaten = eaten;
        s.pageX = pageX;
        s.inkLine = t >= downAt + downT ? 1 : 0;
        s.tilt.setFromMatrix4(tilt);
        s.spread.set(get('oldHalfX') + (g.halfX + pad - get('oldHalfX')) * grow, get('oldHalfZ') + (g.halfZ + pad - get('oldHalfZ')) * grow);
        laid.update(camera, canvas.clientWidth || 1, canvas.clientHeight || 1);
        laid.mesh.visible = !(eatK > 1.02);
      }
      // the piece's shadow over the hole
      shadow.visible = h > 0.001;
      shadow.position.set(0.9 * Math.min(1, h / high), 0.02, 0.9 * Math.min(1, h / high));
      // the scissors: in from the top right, along the line a snip at a time, off to the top right
      const inAt = drawT;
      const outAt = liftAt;
      const corner = { x: (canvas.getBoundingClientRect().right || 1600) + 200, y: -200 };
      if (t < inAt || t > outAt + 0.4) drawScissors(null, 0, 'open', 1);
      else {
        const u = cutShare(t);
        const p = rectPoint(rect, u);
        const q = rectPoint(rect, Math.min(1, u + 0.01));
        const a = onScreen(p.x, p.z);
        const b = onScreen(q.x, q.z);
        const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        const t0 = inAt + get('cutIn');
        if (t < t0) {
          const k = backOut((t - inAt) / get('cutIn'), 1.2);
          drawScissors({ x: corner.x + (a.x - corner.x) * k, y: corner.y + (a.y - corner.y) * k }, angle, 'open', 1);
        } else if (t > outAt) {
          const k = Math.pow((t - outAt) / 0.4, 2);
          drawScissors({ x: a.x + (corner.x - a.x) * k, y: a.y + (corner.y - a.y) * k }, angle, 'shut', 1);
        } else {
          const each = get('cutSnip');
          const within = t >= end ? 0 : ((t - t0) % each);
          const shutNow = t >= end || within < get('cutShut');
          const squeeze = within < 0.1 ? 0.92 + 0.08 * (within / 0.1) : 1;
          drawScissors(a, angle, shutNow ? 'shut' : 'open', shutNow ? squeeze : 1);
          const k = Math.floor((t - t0) / each);
          if (t < end && once(`snip${k}`)) {
            deps.beat('snip', p);
            for (let i = 0; i < 3; i++) deps.marks.cloud(p.x + (i - 1) * 0.3, 0.2, p.z + (i % 2) * 0.3, 0.35, 777 + k * 5 + i);
          }
        }
      }
      // the sheep ride the piece as it goes up, sways and comes down, each standing where it was
      // (none of them hops or leans: they only go with the paper under them); once it is down they
      // go on as they were
      if (t >= liftAt && once('lift')) deps.beat('lift');
      if (t < downAt + downT) for (const id of flock) sheep.sim.stand(id, 0.25);
      if (t >= downAt + downT && !landed) {
        landed = true;
        deps.beat('paste', rect);
        for (let i = 0; i < 14; i++) {
          const p = rectPoint(rect, i / 14);
          deps.marks.cloud(p.x, 0.15, p.z, 1, 900 + i);
        }
      }
    },
    end() {
      liftFlock(0);
      img.remove();
      deps.scene.remove(shadow);
      shadow.geometry.dispose();
    },
  };
}

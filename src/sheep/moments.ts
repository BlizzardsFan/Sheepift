// The small things that fly off the second sheep at its moments (tune sheepMotion): a star, a ring
// and a few bits of wool when a cluster pops out, a star now and then on a full fleece, a cloud of
// wool when the last of it comes off, a little heart or note over a pleased sheep. Each is over in
// well under two seconds and nothing here goes on by itself. Also the z over one that sleeps.
//
// Two instanced meshes, made the first time something is thrown (so the first sheep's page has
// none of this): balls in the wool's toon shading, and flat marks that always face the camera,
// drawn by a small shader (a four-pointed star, a ring, a heart, a note), each with a fill and an
// edge colour so they show on bright grass and on white wool alike.
import {
  Color,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import type { Toon } from '../props/toon';
import { mulberry32 } from '../world/layout';

const MARKS = 96;
const BALLS = 192;
/** After a sheep in the hand drawn on top (src/hud/held.ts, 19), before the things in the hand (20 ..). */
const MARK_ORDER = 19.5;
/** Marks are drawn this many metres nearer the camera than where they are: in front of the sheep they belong to. */
const MARK_PULL = 1.6;

export const STAR = 0;
export const RING = 1;
export const HEART = 2;
export const NOTE = 3;
export const ZED = 4;

// GLSL: ASCII only.
const markVertex = /* glsl */ `
attribute vec4 aMark;   // which mark, how strong, turned by (rad), a number of its own
attribute vec3 aFill;
attribute vec3 aEdge;
uniform float uPull;
varying vec2 vAt;
varying vec4 vMark;
varying vec3 vFill;
varying vec3 vEdge;
void main() {
  vec4 mid = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = length(instanceMatrix[0].xyz);
  float c = cos(aMark.z);
  float s = sin(aMark.z);
  mid.xyz *= max(0.0, 1.0 - uPull / max(length(mid.xyz), 1e-3));
  mid.xy += vec2(position.x * c - position.y * s, position.x * s + position.y * c) * size;
  gl_Position = projectionMatrix * mid;
  vAt = position.xy * 2.0;
  vMark = aMark;
  vFill = aFill;
  vEdge = aEdge;
}
`;

// Each shape is a number that is below 0 inside it; mmCover turns that into coverage of the pixel.
const markFragment = /* glsl */ `
varying vec2 vAt;
varying vec4 vMark;
varying vec3 vFill;
varying vec3 vEdge;
float mmStar(vec2 p) {
  vec2 a = abs(p);
  return pow(a.x, 0.62) + pow(a.y, 0.62) - 0.95;
}
float mmHeart(vec2 p) {
  vec2 q = vec2(p.x * 1.2, p.y * 1.2 + 0.2);
  float a = q.x * q.x + q.y * q.y - 1.0;
  return a * a * a - q.x * q.x * q.y * q.y * q.y;
}
float mmNote(vec2 p) {
  // A fat quaver: a round head low on the left, a thick stem up its right side, a thick flag.
  vec2 h = p - vec2(-0.18, -0.46);
  h = vec2(h.x * 0.94 + h.y * 0.34, h.y * 0.94 - h.x * 0.34);
  float head = length(h * vec2(1.0, 1.2)) - 0.5;
  float stem = max(abs(p.x - 0.22) - 0.19, abs(p.y - 0.08) - 0.74);
  vec2 q = p - vec2(0.52, 0.5);
  float flag = max(abs(q.x) - 0.4, abs(q.y + q.x * 0.55) - 0.3);
  return min(head, min(stem, flag));
}
float mmZed(vec2 p) {
  // A z: two bars and the stroke between their far ends.
  float bars = max(abs(p.x) - 0.52, abs(abs(p.y) - 0.5) - 0.16);
  vec2 a = vec2(0.36, 0.5);
  vec2 ba = vec2(-0.72, -1.0);
  vec2 pa = p - a;
  float along = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return min(bars, length(pa - ba * along) - 0.16);
}
float mmCover(float f) {
  float w = max(fwidth(f), 1e-5);
  return 1.0 - smoothstep(-w, w, f);
}
void main() {
  float fill = 0.0;
  float edge = 0.0;
  if (vMark.x < 0.5) {
    edge = mmCover(mmStar(vAt));
    fill = mmCover(mmStar(vAt * 1.4));
  } else if (vMark.x < 1.5) {
    edge = mmCover(abs(length(vAt) - 0.8) - vMark.w);
    fill = edge;
  } else if (vMark.x < 2.5) {
    edge = mmCover(mmHeart(vAt));
    fill = mmCover(mmHeart(vAt * 1.32));
  } else if (vMark.x < 3.5) {
    float f = mmNote(vAt);
    edge = mmCover(f);
    fill = mmCover(f + 0.1);
  } else {
    float f = mmZed(vAt);
    edge = mmCover(f);
    fill = mmCover(f + 0.09);
  }
  float a = vMark.y * edge;
  if (a <= 0.003) discard;
  gl_FragColor = vec4(mix(vEdge, vFill, fill), a);
}
`;

interface Mark {
  kind: number;
  x: number;
  y: number;
  z: number;
  /** Rising, m/s. */
  rise: number;
  size: number;
  age: number;
  life: number;
  delay: number;
  turn: number;
  spin: number;
  fill: Color;
  edge: Color;
  /** Whose it is, when only one of its kind may be there for each (Moments.icon). */
  owner?: number;
}

interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  age: number;
  life: number;
  delay: number;
  /** A ball of the cloud: big at once, then it breaks away and shrinks. Otherwise a bit of wool thrown out. */
  cloud: boolean;
}

export interface Moments {
  /** A layer of wool grew on the sheep of size `size` whose middle is (x, y, z): a ring round it, bits of wool off its coat, a star at `top` (on its coat). */
  grow(x: number, y: number, z: number, size: number, seed: number, top?: { x: number; y: number; z: number } | null): void;
  /** A star on a full fleece, for this frame only: `phase` 0 .. 1 .. 0 over its wink. */
  twinkle(x: number, y: number, z: number, size: number, phase: number, turn: number): void;
  /** A mark for this frame only (it is asked for again every frame it is there). */
  hold(kind: number, x: number, y: number, z: number, size: number, turn: number, fill: Color, edge: Color): void;
  /** The last wool came off a sheep `width` metres across at (x, y, z): a cloud of it, quickly gone. */
  cloud(x: number, y: number, z: number, width: number, seed: number): void;
  /**
   * A heart, a note or a z (HEART, NOTE, ZED) pops up at (x, y, z) and floats for `life` s. With
   * `owner` (a sheep's id) there is only ever one for each owner: the one it still has shrinks
   * away at once (quickly, not cut off) as the new one comes.
   */
  icon(kind: number, x: number, y: number, z: number, size: number, life: number, owner?: number): void;
  /** Move everything on and write it out. */
  step(dt: number): void;
  /** Things in the air now (for tests). */
  readonly count: number;
}

/** A heart, a note or a z keeps its size for this share of its life, then shrinks to nothing. */
const ICON_HOLD = 0.78;
/** One that makes way for its owner's next is gone in this long, seconds. */
const ICON_GONE = 0.12;

/** A mark's size (share of its own) and strength at u = age / life. */
export function markAt(kind: number, age: number, life: number): { size: number; alpha: number; band: number } {
  const u = Math.min(1, Math.max(0, age / Math.max(life, 1e-3)));
  // (It opens from about the sheep's own outline outwards, a thin band: it is round the sheep, not over it.)
  if (kind === RING) return { size: 0.55 + 0.45 * (1 - (1 - u) * (1 - u)), alpha: 0.9 * (1 - u) ** 1.5, band: 0.12 * (1 - 0.65 * u) };
  // Nearly at its biggest on the first frame, back a little, held, then small and gone.
  const pop = 1 + 0.45 * Math.exp(-age / 0.05);
  const hold = kind === STAR ? 0.5 : ICON_HOLD;
  const out = u < hold ? 1 : 1 - ((u - hold) / (1 - hold)) ** 2;
  return { size: pop * out, alpha: 1, band: 0 };
}

export function buildMoments(parent: Object3D, tune: Tune): Moments {
  const get = <K extends string>(key: K): number => tune.get(`sheepMotion.${key}` as 'sheepMotion.growMotes');
  const hex = <K extends string>(key: K): string => tune.get(`sheepMotion.${key}` as 'sheepMotion.starFill');

  const marks: Mark[] = [];
  const held: { kind: number; x: number; y: number; z: number; size: number; turn: number; fill: Color; edge: Color }[] = [];
  const winks: { x: number; y: number; z: number; size: number; turn: number }[] = [];
  const balls: Ball[] = [];

  let group: Group | null = null;
  let markMesh: InstancedMesh | null = null;
  let ballMesh: InstancedMesh | null = null;
  let wool: Toon | null = null;
  let aMark: InstancedBufferAttribute | null = null;
  let aFill: InstancedBufferAttribute | null = null;
  let aEdge: InstancedBufferAttribute | null = null;

  const woolColours = (): { light: string; mid: string; dark: string } => ({
    light: tune.get('sheepLook2.woolLight'),
    mid: tune.get('sheepLook2.woolMid'),
    dark: tune.get('sheepLook2.woolDark'),
  });
  tune.onChange((path) => {
    if (wool && /^sheepLook2\.wool(Light|Mid|Dark)$/.test(path)) wool.set(woolColours());
  });

  const build = (): void => {
    if (group) return;
    group = new Group();
    group.name = 'sheep-moments';
    addToScene(parent, group, { cast: false });
    const plane = new PlaneGeometry(1, 1);
    aMark = new InstancedBufferAttribute(new Float32Array(MARKS * 4), 4);
    aFill = new InstancedBufferAttribute(new Float32Array(MARKS * 3), 3);
    aEdge = new InstancedBufferAttribute(new Float32Array(MARKS * 3), 3);
    for (const a of [aMark, aFill, aEdge]) a.setUsage(DynamicDrawUsage);
    plane.setAttribute('aMark', aMark);
    plane.setAttribute('aFill', aFill);
    plane.setAttribute('aEdge', aEdge);
    const material = new ShaderMaterial({
      vertexShader: markVertex,
      fragmentShader: markFragment,
      uniforms: { uPull: { value: MARK_PULL } },
      transparent: true,
      depthWrite: false,
    });
    markMesh = new InstancedMesh(plane, material, MARKS);
    markMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    markMesh.count = 0;
    markMesh.frustumCulled = false;
    markMesh.renderOrder = MARK_ORDER;
    addToScene(group, markMesh, { cast: false });
    wool = createToon(tune, { ...PLAIN_LOOK, ...woolColours() });
    ballMesh = new InstancedMesh(new IcosahedronGeometry(1, 2), wool.material, BALLS);
    ballMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    ballMesh.count = 0;
    ballMesh.frustumCulled = false;
    addToScene(group, ballMesh, { cast: false });
  };

  const mark = (m: Mark): void => {
    if (marks.length >= MARKS - 8) marks.shift();
    marks.push(m);
  };
  const ball = (b: Ball): void => {
    if (balls.length >= BALLS) balls.shift();
    balls.push(b);
  };

  const m4 = new Matrix4();
  const pos = new Vector3();
  const scl = new Vector3();
  const q = new Quaternion();
  const starFill = new Color();
  const starEdge = new Color();

  return {
    get count() {
      return marks.length + balls.length;
    },
    grow(x, y, z, size, seed, top = null) {
      build();
      const rand = mulberry32(seed >>> 0);
      const fill = new Color(hex('starFill'));
      const edge = new Color(hex('starEdge'));
      const ring = new Color(hex('ringColor'));
      if (get('ringSize') > 0) mark({ kind: RING, x, y, z, rise: 0, size: get('ringSize') * size, age: 0, life: get('ringTime'), delay: 0, turn: 0, spin: 0, fill: ring, edge: ring });
      if (get('starSize') > 0) {
        const on = top ?? { x, y: y + 0.42 * size, z };
        mark({ kind: STAR, x: on.x, y: on.y + 0.3 * size, z: on.z, rise: 0.5 * size, size: get('starSize') * size, age: 0, life: get('starTime'), delay: 0.03, turn: (rand() - 0.5) * 0.5, spin: (rand() - 0.5) * 3, fill, edge });
      }
      const n = Math.round(get('growMotes'));
      const speed = get('moteSpeed') * size;
      for (let i = 0; i < n; i++) {
        // Out all round the sheep and up, off the outside of its coat.
        const a = ((i + rand() * 0.8) / n) * Math.PI * 2;
        const up = 0.45 + rand() * 0.45;
        const out = Math.sqrt(1 - up * up);
        const v = speed * (0.7 + rand() * 0.5);
        const from = get('moteFrom') * size;
        ball({
          x: x + Math.cos(a) * from,
          y: y + 0.15 * size,
          z: z + Math.sin(a) * from,
          vx: Math.cos(a) * out * v,
          vy: up * v,
          vz: Math.sin(a) * out * v,
          size: get('moteSize') * size * (0.75 + rand() * 0.5),
          age: 0,
          life: get('moteLife') * (0.8 + rand() * 0.4),
          delay: i * 0.012,
          cloud: false,
        });
      }
    },
    twinkle(x, y, z, size, phase, turn) {
      if (!(phase > 0) || !(size > 0)) return;
      build();
      winks.push({ x, y, z, size: size * phase, turn });
    },
    hold(kind, x, y, z, size, turn, fill, edge) {
      if (!(size > 1e-3)) return;
      build();
      held.push({ kind, x, y, z, size, turn, fill, edge });
    },
    cloud(x, y, z, width, seed) {
      build();
      const rand = mulberry32(seed >>> 0);
      const n = Math.round(get('cloudBalls'));
      const r = (width / 2) * get('cloudSize');
      for (let i = 0; i < n; i++) {
        // One in the middle, the rest round it: together one cloud about twice the sheep.
        const a = (i / Math.max(1, n - 1)) * Math.PI * 2 + rand() * 0.5;
        const ring = i === 0 ? 0 : 0.62 + rand() * 0.2;
        const up = i === 0 ? 0.25 : (rand() - 0.35) * 0.7;
        const v = get('cloudSpeed') * (0.7 + rand() * 0.6);
        ball({
          x: x + Math.cos(a) * ring * r,
          y: y + up * r,
          z: z + Math.sin(a) * ring * r * 0.8,
          vx: Math.cos(a) * ring * v,
          vy: (0.3 + up) * v,
          vz: Math.sin(a) * ring * v,
          size: r * (i === 0 ? 0.95 : 0.62 + rand() * 0.22),
          age: 0,
          life: get('cloudTime') * (0.85 + rand() * 0.3),
          delay: i === 0 ? 0 : 0.01 + rand() * 0.03,
          cloud: true,
        });
      }
    },
    icon(kind, x, y, z, size, life, owner) {
      build();
      if (owner !== undefined) {
        for (const m of marks) {
          if (m.owner !== owner) continue;
          // Straight to the end of its life: the part in which it shrinks to nothing, ICON_GONE s long.
          const rest = ICON_GONE / (1 - ICON_HOLD);
          if (m.delay + m.life - m.age > ICON_GONE) {
            m.life = rest;
            m.age = m.delay + ICON_HOLD * rest;
          }
          m.owner = undefined;
        }
      }
      const fill = new Color(hex(kind === HEART ? 'heartFill' : kind === NOTE ? 'noteFill' : 'zedFill'));
      const edge = new Color(hex(kind === HEART ? 'heartEdge' : kind === NOTE ? 'noteEdge' : 'zedEdge'));
      // (the note is a thinner shape than the heart: drawn a little bigger, it reads the same size;
      // a z drifts up further)
      mark({ kind, x, y, z, rise: (kind === ZED ? 0.9 : 0.22) * size, size: kind === HEART || kind === ZED ? size : size * 1.3, age: 0, life, delay: 0, turn: kind === HEART ? -0.12 : kind === ZED ? -0.15 : 0.1, spin: 0, fill, edge, owner });
    },
    step(dt) {
      if (!group || !markMesh || !ballMesh || !aMark || !aFill || !aEdge) return;
      if (dt > 0) {
        for (let i = marks.length - 1; i >= 0; i--) {
          const m = marks[i];
          m.age += dt;
          if (m.age >= m.delay + m.life) marks.splice(i, 1);
          else if (m.age > m.delay) {
            // It rises fast at first and hangs there.
            m.y += m.rise * dt * Math.exp(-(m.age - m.delay) * 3);
            m.turn += m.spin * dt;
          }
        }
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          b.age += dt;
          if (b.age >= b.delay + b.life) {
            balls.splice(i, 1);
            continue;
          }
          if (b.age <= b.delay) continue;
          const drag = Math.exp(-dt * (b.cloud ? 3.2 : 4.5));
          b.vx *= drag;
          b.vz *= drag;
          b.vy = b.vy * drag - (b.cloud ? 0.4 : 5) * dt;
          b.x += b.vx * dt;
          b.y = Math.max(0.04, b.y + b.vy * dt);
          b.z += b.vz * dt;
        }
      }
      let n = 0;
      const put = (kind: number, x: number, y: number, z: number, size: number, alpha: number, turn: number, band: number, fill: Color, edge: Color): void => {
        if (n >= MARKS || !(size > 1e-4) || !(alpha > 0.003)) return;
        m4.compose(pos.set(x, y, z), q.identity(), scl.setScalar(size));
        markMesh!.setMatrixAt(n, m4);
        aMark!.setXYZW(n, kind, alpha, turn, band);
        aFill!.setXYZ(n, fill.r, fill.g, fill.b);
        aEdge!.setXYZ(n, edge.r, edge.g, edge.b);
        n++;
      };
      for (const h of held) put(h.kind, h.x, h.y, h.z, h.size, 1, h.turn, 0, h.fill, h.edge);
      held.length = 0;
      for (const m of marks) {
        if (m.age < m.delay) continue;
        const at = markAt(m.kind, m.age - m.delay, m.life);
        put(m.kind, m.x, m.y, m.z, m.size * at.size, at.alpha, m.turn, at.band, m.fill, m.edge);
      }
      if (winks.length > 0) {
        starFill.set(hex('starFill'));
        starEdge.set(hex('starEdge'));
        for (const w of winks) put(STAR, w.x, w.y, w.z, w.size, 1, w.turn, 0, starFill, starEdge);
        winks.length = 0;
      }
      markMesh.count = n;
      markMesh.instanceMatrix.needsUpdate = true;
      aMark.needsUpdate = aFill.needsUpdate = aEdge.needsUpdate = true;

      let k = 0;
      for (const b of balls) {
        const t = b.age - b.delay;
        if (t < 0) continue;
        const u = t / b.life;
        // A bit of wool pops in and shrinks away. A ball of the cloud is big at once, swells a
        // little more, and from the middle of its life shrinks to nothing as it drifts off.
        const s = b.cloud ? b.size * Math.min(1, 0.45 + t / 0.07) * (1 + 0.18 * Math.min(1, u / 0.4)) * (u < 0.4 ? 1 : 1 - ((u - 0.4) / 0.6) ** 1.6) : b.size * Math.min(1, t * 14) * (1 - u * u);
        m4.compose(pos.set(b.x, b.y, b.z), q.identity(), scl.setScalar(Math.max(s, 1e-4)));
        ballMesh.setMatrixAt(k++, m4);
      }
      ballMesh.count = k;
      ballMesh.instanceMatrix.needsUpdate = true;
      ballMesh.boundingSphere = null;
    },
  };
}

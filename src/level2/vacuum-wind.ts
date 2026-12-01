// The wind before a wool cart's funnel while it draws (./vacuum-view.ts has the cart): light and
// thin, only enough to see that the air goes into the cart. Two ways to draw it, to look at side
// by side (?variant=l2wind=arcs|lines; arcs unless asked):
//   - arcs: two or three thin arcs lying on the floor round the lip, in pieces (the dashes the
//     marks on this floor are drawn with), each drawing in from far out to the lip and fading as
//     it gets there (windArc);
//   - lines: a few thin strokes of pale paper in the fan before the lip, each on its own way
//     straight in to the lip: it comes thin, is drawn out longer as it goes faster, lifts off
//     the floor at the end and is gone thin again (windLine).
// Nothing reaches further than the fan the rules have (./vacuum.ts: as wide and as long), and
// nothing is drawn while no cart draws.
import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { parseVariants } from '../world/variant';
import type { Mouth } from './vacuum';

export type WindKind = 'lines' | 'arcs';

/** What the page's address asks for: arcs unless lines. */
export function vacuumWindVariant(search: string): WindKind {
  return parseVariants(search).l2wind === 'lines' ? 'lines' : 'arcs';
}

/** Where the wind is: the fan before a lip (how long, m; how wide, rad, all of it), and the lip itself (its middle's height and its radius, m). */
export interface WindFan {
  reach: number;
  angle: number;
  lipY: number;
  lipR: number;
}

/** How the lines go: so many to a cart, each `time` s on its way; they start between `from` and `far` of the fan's length out and no further round than `spread` of its half width, `low` m over the floor, and end `lift` of the lip's height up; the longest is `long` m, the shortest `short`. */
export const LINES = { time: 0.9, from: 0.55, far: 1, spread: 0.86, low: 0.3, lift: 0.45, long: 2.4, short: 1 };
/** How the arcs go: so many at once, each `time` s on its way in from `far` of the fan's length to `near` of it; in pieces `piece` rad long with `gap` of each left out; they keep `edge` rad clear of the fan's sides. */
export const ARCS = { count: 3, time: 1.5, far: 0.9, near: 0.16, piece: 0.62, gap: 0.34, edge: 0.1 };

/** A number in 0 .. 1 for a pair of whole numbers, the same every time. */
function chance(a: number, b: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
  return v - Math.floor(v);
}

/** A line of the wind as it is now. */
export interface WindLine {
  /** The way out from the lip it lies on (rad from straight ahead), and how far out its middle is (m). */
  off: number;
  r: number;
  /** Its middle's height (m), how long it is (m), and how fat against its fattest (0 .. 1). */
  y: number;
  long: number;
  fat: number;
}

/**
 * Line `k` of `count` before a cart at `now` s: on a way of its own (another each time it sets
 * out), in from far out to just before the lip, faster as it goes. It is thin as it sets out and
 * as it gets there, drawn out longer the faster it goes, and it lifts from the floor to the lip.
 */
export function windLine(k: number, count: number, now: number, fan: WindFan): WindLine {
  const turn = now / LINES.time + k / Math.max(1, count) + 0.37 * chance(k, 7);
  const go = Math.floor(turn);
  const u = turn - go;
  // (each time on another way, all of them together spread evenly over the fan)
  const n = Math.max(1, count);
  const way = (((k % n) * 5 + go * 3) % n + n) % n;
  const off = ((way + chance(k, go)) / n - 0.5) * fan.angle * LINES.spread;
  const from = fan.reach * (LINES.from + (LINES.far - LINES.from) * chance(go, k + 31));
  const to = Math.min(from, fan.lipR * 1.1);
  // (slow at first, then quicker and quicker in)
  const in01 = u ** 1.9;
  const long = Math.min(LINES.short + (LINES.long - LINES.short) * u, Math.max(0.05, (from - to) * 0.9));
  return {
    off,
    r: from + (to - from) * in01,
    // (it lifts only as it gets there, and not all the way up: it is gone before the lip)
    y: LINES.low + (fan.lipY * LINES.lift - LINES.low) * u ** 3,
    long,
    fat: Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7,
  };
}

/** Arc `i` of the wind at `now` s: how far out it is (a share of the fan's length), how strong (0 .. 1), and how far round its pieces are turned (rad). */
export function windArc(i: number, now: number): { r: number; strong: number; turn: number } {
  const turn = now / ARCS.time + i / ARCS.count;
  const go = Math.floor(turn);
  const u = turn - go;
  const fadeIn = Math.min(1, u / 0.22);
  const fadeOut = Math.min(1, (1 - u) / 0.3);
  return { r: ARCS.far + (ARCS.near - ARCS.far) * u ** 1.6, strong: fadeIn * fadeIn * (3 - 2 * fadeIn) * fadeOut, turn: chance(i, go) * ARCS.piece };
}

/** A stroke 1 long along x and 1 wide at its middle, lying flat, pointed at both ends. */
function strokeShape(): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 8, 1).rotateX(-Math.PI / 2);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) * Math.sin(Math.PI * (at.getX(i) + 0.5)) ** 0.5);
  return g;
}

// Both are drawn uPull metres nearer the camera along the line of sight, as the marks on the floor
// are (./drop-spots-view.ts): on the same pixels, but in front of the straw that lies there.
const lineVertex = /* glsl */ `
uniform float uPull;
varying float vAlong;
void main() {
  vAlong = uv.x;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  mv.xyz *= max(0.0, 1.0 - uPull / max(length(mv.xyz), 1e-3));
  gl_Position = projectionMatrix * mv;
}
`;

// (fainter to its tail)
const lineFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vAlong;
void main() {
  gl_FragColor = vec4(uColor, uAlpha * mix(0.45, 1.0, smoothstep(0.0, 0.6, vAlong)));
  #include <colorspace_fragment>
}
`;

const arcVertex = /* glsl */ `
uniform float uPull;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz *= max(0.0, 1.0 - uPull / max(length(mv.xyz), 1e-3));
  gl_Position = projectionMatrix * mv;
}
`;

// Arcs round the quad's middle, the fan straight ahead along +x and uHalf rad to each side, the
// quad's half width its length: arc i at uArcs[i].x of that out, uArcs[i].y strong, its pieces
// turned uArcs[i].z rad; uWide thick, in pieces uPiece rad long with uGap of each left out.
const arcFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uHalf;
uniform float uWide;
uniform float uPiece;
uniform float uGap;
uniform float uEdge;
uniform vec4 uShade;   // rgb, how strong
uniform vec2 uShadeAt; // where the shade lies off the paper, shares of the fan's length
uniform vec3 uArcs[${ARCS.count}];
varying vec2 vUv;
float arcsAt(vec2 p, float px) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float inFan = 1.0 - smoothstep(uHalf - uEdge - 0.08, uHalf - uEdge, abs(a));
  float all = 0.0;
  for (int i = 0; i < ${ARCS.count}; i++) {
    vec3 arc = uArcs[i];
    float band = 1.0 - smoothstep(0.5 * uWide - px, 0.5 * uWide + px, abs(r - arc.x));
    // (in pieces, each fainter to its ends)
    float t = fract((a + arc.z) / uPiece);
    float on = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(1.0 - uGap - 0.12, 1.0 - uGap, t));
    all = max(all, band * on * arc.y);
  }
  return all * inFan;
}
void main() {
  float px = max(length(fwidth(vUv)), 1e-4);
  float paper = arcsAt(vUv, px);
  float shade = uShade.a * arcsAt(vUv - uShadeAt, px * 2.5) * (1.0 - paper);
  float alpha = uAlpha * max(paper, shade);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(mix(uShade.rgb, uColor, paper / max(paper + shade, 1e-4)), alpha);
  #include <colorspace_fragment>
}
`;

/** A cart's wind this frame: its lip, and how hard it draws (0: not at all). */
export interface WindCart {
  mouth: Mouth;
  draw: number;
}

export interface VacuumWind {
  step(now: number, carts: readonly WindCart[], fan: WindFan): void;
  /** For tests: which way it is drawn, and how many lines and arcs are seen now. */
  state(): { kind: WindKind; lines: number; arcs: number };
}

/** The most carts there are, and the most lines to one. */
const CARTS = 3;
const MOST = 16;

export function buildVacuumWind(tune: Tune, parent: Object3D, kind: WindKind): VacuumWind {
  const group = new Group();
  group.name = 'level2-vacuum-wind';
  addToScene(parent, group, { cast: false });
  const num = (k: string): number => tune.get(`level2.${k}` as 'level2.vacuumWindOpacity');
  const pale = (): string => tune.get('level2.vacuumWindColor');

  // the lines: all carts' in one mesh
  const lineStuff = new ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms: { uColor: { value: new Color() }, uAlpha: { value: 0 }, uPull: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const lines = new InstancedMesh(strokeShape(), lineStuff, CARTS * MOST);
  lines.instanceMatrix.setUsage(DynamicDrawUsage);
  lines.frustumCulled = false;
  lines.count = 0;
  lines.renderOrder = 3;
  lines.visible = kind === 'lines';
  // (each line's shade on the floor under it: the same strokes, a little off to the side, drawn first)
  const shadeStuff = lineStuff.clone();
  const shades = new InstancedMesh(lines.geometry, shadeStuff, CARTS * MOST);
  shades.instanceMatrix.setUsage(DynamicDrawUsage);
  shades.frustumCulled = false;
  shades.count = 0;
  shades.renderOrder = 2.9;
  shades.visible = kind === 'lines';
  group.add(shades);
  group.add(lines);
  const shadeColor = new Color();

  // the arcs: a sheet on the floor before each cart
  const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const sheets: Mesh[] = [];
  const sheetOf = (k: number): Mesh => {
    if (sheets[k]) return sheets[k];
    const stuff = new ShaderMaterial({
      vertexShader: arcVertex,
      fragmentShader: arcFragment,
      uniforms: {
        uColor: { value: new Color() },
        uAlpha: { value: 0 },
        uPull: { value: 0 },
        uHalf: { value: 1 },
        uWide: { value: 0.02 },
        uPiece: { value: ARCS.piece },
        uGap: { value: ARCS.gap },
        uEdge: { value: ARCS.edge },
        uShade: { value: new Vector4() },
        uShadeAt: { value: new Vector2() },
        uArcs: { value: Array.from({ length: ARCS.count }, () => new Vector3()) },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(flat, stuff);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1.6;
    mesh.visible = false;
    group.add(mesh);
    return (sheets[k] = mesh);
  };
  // (one from the first frame, not seen: its program is built then, not as the first sheep is caught)
  if (kind === 'arcs') sheetOf(0);

  const m = new Matrix4();
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const at = new Vector3();
  const size = new Vector3();
  let seenLines = 0;
  let seenArcs = 0;

  return {
    state: () => ({ kind, lines: seenLines, arcs: seenArcs }),
    step(now, carts, fan) {
      seenLines = seenArcs = 0;
      if (kind === 'lines') {
        const count = Math.max(1, Math.min(MOST, Math.round(num('vacuumWindLines'))));
        const wide = num('vacuumWindWide');
        (lineStuff.uniforms.uColor.value as Color).set(pale());
        lineStuff.uniforms.uAlpha.value = num('vacuumWindOpacity');
        lineStuff.uniforms.uPull.value = tune.get('grab.shadowPull');
        (shadeStuff.uniforms.uColor.value as Color).set(tune.get('grab.shadowColor'));
        shadeStuff.uniforms.uAlpha.value = num('vacuumWindOpacity') * num('vacuumWindShade');
        shadeStuff.uniforms.uPull.value = tune.get('grab.shadowPull');
        const off = tune.get('grab.spotShadeOff');
        let used = 0;
        carts.slice(0, CARTS).forEach(({ mouth, draw }, c) => {
          if (!(draw > 0.02)) return;
          for (let k = 0; k < count; k++) {
            // (each cart's lines on their own ways)
            const line = windLine(k + c * MOST, count, now + c * 0.31, fan);
            // (thinner while the cart draws less hard, but never a hair)
            const fat = line.fat * (0.55 + 0.45 * Math.min(1, draw)) * Math.min(1, draw / 0.15);
            if (fat < 0.04) continue;
            const ox = mouth.nx * Math.cos(line.off) - mouth.nz * Math.sin(line.off);
            const oz = mouth.nx * Math.sin(line.off) + mouth.nz * Math.cos(line.off);
            // (along its way in, and up as it lifts; flat across)
            const next = windLine(k + c * MOST, count, now + c * 0.31 + 0.02, fan);
            x.set(-ox * (line.r - next.r), next.y - line.y, -oz * (line.r - next.r));
            if (x.lengthSq() < 1e-10 || next.r > line.r) x.set(-ox, 0, -oz);
            x.normalize();
            z.set(-oz, 0, ox);
            y.crossVectors(z, x).normalize();
            z.crossVectors(x, y).normalize();
            at.set(mouth.x + ox * line.r, line.y, mouth.z + oz * line.r);
            m.makeBasis(x, y, z).setPosition(at).scale(size.set(line.long, 1, wide * fat));
            lines.setMatrixAt(used, m);
            // (its shade: on the floor's side of it, a little towards the camera)
            m.setPosition(at.x + off * 0.6, Math.max(0.02, at.y - 0.05), at.z + off);
            shades.setMatrixAt(used++, m);
          }
        });
        lines.count = shades.count = used;
        lines.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
        seenLines = used;
        return;
      }
      for (let k = carts.length; k < sheets.length; k++) sheets[k].visible = false;
      carts.slice(0, CARTS).forEach(({ mouth, draw }, c) => {
        const sheet = sheetOf(c);
        sheet.visible = draw > 0.02;
        if (!sheet.visible) return;
        const u = (sheet.material as ShaderMaterial).uniforms;
        (u.uColor.value as Color).set(pale());
        u.uAlpha.value = num('vacuumWindOpacity') * Math.min(1, draw / 0.3);
        u.uPull.value = tune.get('grab.shadowPull');
        u.uHalf.value = Math.min(Math.PI, fan.angle / 2);
        u.uWide.value = num('vacuumWindWide') / Math.max(fan.reach, 1e-3);
        shadeColor.set(tune.get('grab.shadowColor'));
        (u.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, num('vacuumWindShade'));
        // (towards the camera on the map, whichever way the cart stands: the sheet's own x is the way its funnel points)
        const off = tune.get('grab.spotShadeOff') / Math.max(fan.reach, 1e-3);
        (u.uShadeAt.value as Vector2).set(mouth.nx * off * 0.6 + mouth.nz * off, mouth.nz * off * 0.6 - mouth.nx * off);
        (u.uArcs.value as Vector3[]).forEach((v, i) => {
          const arc = windArc(i, now + c * 0.31);
          v.set(arc.r, arc.strong, arc.turn);
          if (arc.strong > 0.05) seenArcs++;
        });
        sheet.position.set(mouth.x, 0.03, mouth.z);
        sheet.rotation.y = Math.atan2(-mouth.nz, mouth.nx);
        sheet.scale.set(fan.reach, 1, fan.reach);
      });
    },
  };
}

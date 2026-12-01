// The marks of where the hand may put a sheep (./drop-spots.ts). With nothing in the hand there is
// nothing on the floor. While a sheep is in the hand:
//   - every spot of a trough or a milk bar it may use now has a ring of paper dashes round it and
//     a mat of pale paper inside: dashes in this level's own colour with an ink edge, the
//     pen the first level's things are marked with for a sheep in the hand. A thing's rings are
//     all the same size, whatever the size of the sheep (level2.dropRadius, or as big as fits
//     between two of its spots: ringSize). The dashes creep slowly round, and the ring swells a
//     little on a beat. The one the sheep hangs over, where it goes when let go, closes up into
//     a whole band, wider, is filled in stronger and is a little bigger; the hand's own ring is
//     not drawn then (../sheep/grab.ts), so there is one mark for where it will come down.
//   - every wool cart that takes it has the whole floor it draws from marked: the fan before its
//     lip as the rules have it (./vacuum.ts: as wide and as long), a mat of the same pale paper
//     hatched in the dashes' colour inside an edge of the same dashes; the mat is a little
//     stronger on the beat. With
//     the sheep over it (let go, it is caught there) the fan is filled in stronger and its edge
//     closes up.
// A mark comes with a small swell and goes by fading.
//
// As it is now (wholeOf, DropSpotsDeps.wholes): a trough or a milk bar has not a ring round each
// spot but one ring round the whole of it, the thing and the floor its sheep stand on: a band
// with round corners in the same pen (the same dashes as long, as wide, creeping as fast,
// swelling on the same beat by a share of its size), closed up and filled in stronger with the sheep over it. Let go
// anywhere in it, the sheep goes to the nearest spot it may use. The rings round each spot are
// drawn with ?variant=l2ring=slots.
import { Color, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { springTo } from '../stations/curves';
import type { Spring } from '../stations/curves';
import type { DropSpot } from './drop-spots';
import { parseVariants } from '../world/variant';

/** How a trough's and a milk bar's spots are marked: one ring round the whole thing, or one round each spot (?variant=l2ring=slots). */
export type RingKind = 'whole' | 'slots';
export function ringVariant(search: string): RingKind {
  return parseVariants(search).l2ring === 'slots' ? 'slots' : 'whole';
}

/** A little above the ground, as the hand's marks are. */
const GROUND_Y = 0.025;
/** A mark comes on a spring this quick and this loose (it swells past its size once), and its fill follows at this rate (1/s). */
const SHOW_FREQ = 4.2;
const SHOW_DAMPING = 0.5;
const FILL_RATE = 16;
/** A ring that is coming is drawn from this share of its size; a fan from this share (it is as big as the rules have it once it is there). */
const FROM = 0.55;
const FAN_FROM = 0.9;
/** A mark's quad is this many times its size across each way: room for its pale edge and its shade. */
const RING_ROOM = 1.3;
const FAN_ROOM = 1.12;

// Drawn uPull metres nearer the camera along the line of sight: on the same pixels, but in front
// of the straw round the spot, still behind a sheep in the air (as the hand's ring).
const vertex = /* glsl */ `
uniform float uPull;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz *= max(0.0, 1.0 - uPull / max(length(mv.xyz), 1e-3));
  gl_Position = projectionMatrix * mv;
}
`;

// A ring of dashes with round ends (uInner .. 1 of the radius, uDashes of them, uGap of each step
// left out, turned uTurn rad) in uColor with an edge of uRim (uRimW of the radius wide) and a soft
// shade a little off to the side (uShade: rgb, strength; uShadeAt: offset in radii, softness in
// radii), and the disc inside it a mat of pale paper (uWash), uFill strong.
const ringFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uWash;
uniform vec3 uRim;
uniform float uRimW;
uniform float uAlpha;
uniform float uInner;
uniform float uDashes;
uniform float uGap;
uniform float uTurn;
uniform float uFill;
uniform vec4 uShade;
uniform vec3 uShadeAt;
varying vec2 vUv;

float dsDash(vec2 p, float halfW) {
  float r = length(p);
  float mid = 0.5 * (uInner + 1.0);
  float a = atan(p.y, p.x) + uTurn;
  float stepLen = 6.2831853 * mid / uDashes;
  float t = fract(a / 6.2831853 * uDashes + 0.5) - 0.5;
  float along = t * stepLen;
  float halfLen = 0.5 * stepLen * (1.0 - uGap);
  vec2 q = vec2(max(abs(along) - max(halfLen - halfW, 0.0), 0.0), r - mid);
  return length(q) - halfW;
}

void main() {
  vec2 p = vUv * ${RING_ROOM.toFixed(2)};
  float halfW = 0.5 * (1.0 - uInner);
  float px = max(length(fwidth(p)), 1e-4);
  float d = dsDash(p, halfW);
  float paper = 1.0 - smoothstep(-px, px, d);
  float rim = 1.0 - smoothstep(uRimW - px, uRimW + px, d);
  float shade = 1.0 - smoothstep(-uShadeAt.z, uShadeAt.z, dsDash(p - uShadeAt.xy, halfW) - uRimW);
  float sa = uShade.a * shade * (1.0 - rim);
  float inside = uFill * (1.0 - smoothstep(uInner - px, uInner + px, length(p))) * (1.0 - rim);
  float a = uAlpha * max(rim, max(sa, inside));
  if (a <= 0.002) discard;
  vec3 c = mix(uShade.rgb, uWash, clamp(inside / max(max(sa, inside), 1e-4), 0.0, 1.0));
  c = mix(c, uRim, rim);
  c = mix(c, uColor, paper);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`;

// A band with round corners round a whole thing, in metres: the quad is uQuad (m) to each side of
// its middle; the band's outer edge is a box uBox (m, half its sizes) with corners uCorner m
// round. Dashes uStep m to a step with uGap of each left out, moved on uMarch m, uBand m wide, in
// uColor with an edge of uRim; a soft shade off to the side and a mat of pale paper inside, as a
// ring's.
const wholeFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uWash;
uniform vec3 uRim;
uniform float uRimW;
uniform float uAlpha;
uniform vec2 uQuad;
uniform vec2 uBox;
uniform float uCorner;
uniform float uBand;
uniform float uStep;
uniform float uGap;
uniform float uMarch;
uniform float uFill;
uniform vec4 uShade;
uniform vec3 uShadeAt;
varying vec2 vUv;

// (how far outside the box with round corners: below 0 inside it)
float boxDist(vec2 p) {
  vec2 q = abs(p) - (uBox - vec2(uCorner));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner;
}

// (how far along the middle line of the band the nearest point of it is, m, all the way round)
float along(vec2 p) {
  float rr = max(uCorner - 0.5 * uBand, 1e-3);
  vec2 core = uBox - vec2(uCorner);
  vec2 q = abs(p);
  float quarter = core.x + core.y + 1.5707963 * rr;
  float s;
  if (q.x > core.x && q.y > core.y) s = core.x + rr * atan(q.x - core.x, q.y - core.y);
  else if (q.y - core.y > q.x - core.x) s = min(q.x, core.x);
  else s = core.x + 1.5707963 * rr + (core.y - min(q.y, core.y));
  if (p.x >= 0.0 && p.y < 0.0) s = 2.0 * quarter - s;
  else if (p.x < 0.0 && p.y < 0.0) s = 2.0 * quarter + s;
  else if (p.x < 0.0) s = 4.0 * quarter - s;
  return s;
}

// (below 0 on a dash)
float wholeDash(vec2 p) {
  float halfW = 0.5 * uBand;
  float d = boxDist(p);
  float rr = max(uCorner - halfW, 1e-3);
  vec2 core = uBox - vec2(uCorner);
  float round4 = 4.0 * (core.x + core.y + 1.5707963 * rr);
  // (a whole number of steps all the way round, as near uStep m each as that allows)
  float steps = max(3.0, floor(round4 / max(uStep, 1e-3) + 0.5));
  float stepLen = round4 / steps;
  float t = fract((along(p) + uMarch) / stepLen) - 0.5;
  float halfLen = 0.5 * stepLen * (1.0 - uGap);
  return length(vec2(max(abs(t) * stepLen - max(halfLen - halfW, 0.0), 0.0), d + halfW)) - halfW;
}

void main() {
  vec2 p = vUv * uQuad;
  float px = max(length(fwidth(p)), 1e-4);
  float e = wholeDash(p);
  float paper = 1.0 - smoothstep(-px, px, e);
  float rim = 1.0 - smoothstep(uRimW - px, uRimW + px, e);
  float shade = 1.0 - smoothstep(-uShadeAt.z, uShadeAt.z, wholeDash(p - uShadeAt.xy) - uRimW);
  float sa = uShade.a * shade * (1.0 - rim);
  float inside = uFill * (1.0 - smoothstep(-px, px, boxDist(p) + uBand)) * (1.0 - rim);
  float a = uAlpha * max(rim, max(sa, inside));
  if (a <= 0.002) discard;
  vec3 c = mix(uShade.rgb, uWash, clamp(inside / max(max(sa, inside), 1e-4), 0.0, 1.0));
  c = mix(c, uRim, rim);
  c = mix(c, uColor, paper);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`;

/** A thing's body on the floor: its middle, half its sizes along its own two ways, and how it is turned (rad about y). */
export interface Body {
  x: number;
  z: number;
  hx: number;
  hz: number;
  turn: number;
}

/** The ring round a whole thing: its middle, half its sizes along the thing's own two ways (m), how it is turned, and how round its corners are (m). */
export interface WholeRing {
  x: number;
  z: number;
  hx: number;
  hz: number;
  turn: number;
  corner: number;
}

/**
 * The ring round a whole thing: square with the thing (`body`; with none, with the line its spots
 * stand in), round its body and round every spot of it with `pad` m about each (open or not: it
 * does not change as they are taken and left), `margin` m more all round; its corners `round` of
 * the shorter half round (1: its ends are half circles). Null with neither a body nor a spot.
 */
export function wholeOf(spots: readonly { x: number; z: number }[], body: Body | null, pad: number, margin: number, round: number): WholeRing | null {
  if (!body && spots.length === 0) return null;
  const turn = body ? body.turn : spots.length > 1 ? Math.atan2(-(spots[spots.length - 1].z - spots[0].z), spots[spots.length - 1].x - spots[0].x) : 0;
  const ux = Math.cos(turn);
  const uz = -Math.sin(turn);
  const ox = body ? body.x : spots[0].x;
  const oz = body ? body.z : spots[0].z;
  let u0 = body ? -body.hx : Infinity;
  let u1 = body ? body.hx : -Infinity;
  let v0 = body ? -body.hz : Infinity;
  let v1 = body ? body.hz : -Infinity;
  for (const s of spots) {
    const u = (s.x - ox) * ux + (s.z - oz) * uz;
    const v = -(s.x - ox) * uz + (s.z - oz) * ux;
    u0 = Math.min(u0, u - pad);
    u1 = Math.max(u1, u + pad);
    v0 = Math.min(v0, v - pad);
    v1 = Math.max(v1, v + pad);
  }
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  const hx = (u1 - u0) / 2 + margin;
  const hz = (v1 - v0) / 2 + margin;
  return { x: ox + cu * ux - cv * uz, z: oz + cu * uz + cv * ux, hx, hz, turn, corner: Math.min(hx, hz) * Math.min(1, Math.max(0, round)) };
}

/** Is (x, z) inside the ring? */
export function inWhole(w: WholeRing, x: number, z: number): boolean {
  const ux = Math.cos(w.turn);
  const uz = -Math.sin(w.turn);
  const u = Math.abs((x - w.x) * ux + (z - w.z) * uz) - (w.hx - w.corner);
  const v = Math.abs(-(x - w.x) * uz + (z - w.z) * ux) - (w.hz - w.corner);
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - w.corner <= 0;
}

// A fan on the floor: its point in the quad's middle, straight ahead along +x, uHalf rad to each
// side, 1 / FAN_ROOM of the quad long. Inside it a mat of pale paper (uWash, uFill strong) with
// slanting strokes of uColor over it (uHatch strong, uStrokes of them across); along its edge, just inside it, a
// band of dashes (uBand wide, uDash long each with uGap of it left out, moved on by uMarch) in
// uColor with an edge of uRim, and a soft shade off to the side as a ring's.
const fanFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uWash;
uniform vec3 uRim;
uniform float uRimW;
uniform float uAlpha;
uniform float uHalf;
uniform float uBand;
uniform float uDash;
uniform float uGap;
uniform float uMarch;
uniform float uFill;
uniform float uHatch;
uniform float uStrokes;
uniform vec4 uShade;
uniform vec3 uShadeAt;
varying vec2 vUv;

// (how far outside the fan: below 0 inside it)
float fanDist(vec2 p, vec2 c) {
  p.y = abs(p.y);
  float l = length(p) - 1.0;
  float m = length(p - c * clamp(dot(p, c), 0.0, 1.0));
  return max(l, m * sign(c.x * p.y - c.y * p.x));
}

// (the band of dashes just inside the edge: below 0 on a dash)
float edgeDash(vec2 p, vec2 c) {
  float d = fanDist(p, c);
  float halfW = 0.5 * uBand;
  // along the edge: round the arc (nearer to it than to a side), or out along a side
  float r = length(p);
  vec2 pa = vec2(p.x, abs(p.y));
  float side = length(pa - c * clamp(dot(pa, c), 0.0, 1.0));
  float onArc = step(abs(r - 1.0), side);
  float s = mix(r * (p.y < 0.0 ? -1.0 : 1.0), atan(p.y, p.x), onArc);
  float t = fract(s / uDash + uMarch) - 0.5;
  float halfLen = 0.5 * uDash * (1.0 - uGap);
  float along = abs(t) * uDash - max(halfLen - halfW, 0.0);
  return length(vec2(max(along, 0.0), abs(d + halfW))) - halfW;
}

void main() {
  vec2 p = vUv * ${FAN_ROOM.toFixed(2)};
  vec2 c = vec2(cos(uHalf), sin(uHalf));
  float px = max(length(fwidth(p)), 1e-4);
  float d = fanDist(p, c);
  float e = edgeDash(p, c);
  float paper = 1.0 - smoothstep(-px, px, e);
  float rim = 1.0 - smoothstep(uRimW - px, uRimW + px, e);
  float shade = 1.0 - smoothstep(-uShadeAt.z, uShadeAt.z, edgeDash(p - uShadeAt.xy, c) - uRimW);
  float sa = uShade.a * shade * (1.0 - rim);
  // the mat and the strokes over it, slanting
  float in01 = 1.0 - smoothstep(-px, px, d);
  float q = (p.x + p.y) * uStrokes;
  float stroke = uHatch * (1.0 - smoothstep(0.16, 0.3, abs(fract(q) - 0.5)));
  float inside = in01 * (uFill + (1.0 - uFill) * stroke) * (1.0 - rim);
  float a = uAlpha * max(rim, max(sa, inside));
  if (a <= 0.002) discard;
  vec3 mat = mix(uWash, uColor, stroke / max(uFill + (1.0 - uFill) * stroke, 1e-4));
  vec3 col = mix(uShade.rgb, mat, clamp(inside / max(max(sa, inside), 1e-4), 0.0, 1.0));
  col = mix(col, uRim, rim);
  col = mix(col, uColor, paper);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

/**
 * How big (m) the rings round a thing's spots are: `radius`, or where two of its spots are nearer
 * to each other than that leaves room for, `fit` of the way between the nearest two (all of its
 * spots count, open or not: the size does not change as they are taken and left).
 */
export function ringSize(spots: readonly { x: number; z: number }[], radius: number, fit: number): number {
  let nearest = Infinity;
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) nearest = Math.min(nearest, Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z));
  return Math.min(radius, fit * nearest);
}

/** One thing's spots for the sheep in the hand, and the one it hangs over (-1: none). */
export interface DropThing {
  name: string;
  spots: readonly DropSpot[];
  under: number;
}

/** A wool cart's fan for the sheep in the hand: its point and the way it opens, how wide (rad, all of it) and how long (m); may the sheep be let go into it now, and does it hang over it? */
export interface DropFan {
  x: number;
  z: number;
  nx: number;
  nz: number;
  angle: number;
  reach: number;
  open: boolean;
  under: boolean;
}

/** One whole thing (a trough, a milk bar) for the sheep in the hand: its spots, its body, and whether the sheep hangs over a spot of it. */
export interface DropWhole {
  name: string;
  spots: readonly DropSpot[];
  body: Body | null;
  under: boolean;
}

export interface DropSpotsDeps {
  /** The sheep in the hand, or null. */
  held: () => number | null;
  /** Each thing's spots for that sheep: a ring round each (kind 'slots'), and what tests read. */
  things: (id: number) => DropThing[];
  /** Each whole thing for that sheep: one ring round it (kind 'whole'). Left out: none. */
  wholes?: (id: number) => DropWhole[];
  /** Left out: 'slots'. */
  kind?: RingKind;
  /** Each wool cart's fan for that sheep. */
  fans: (id: number) => DropFan[];
}

export interface DropSpotsView {
  step(dt: number): void;
  /** What is marked now (for tests): each spot the sheep in the hand may use, how big its ring is (m) and whether it hangs over it; each fan it may be let go into, as drawn (m, rad); how many marks are seen. */
  state(): {
    held: number | null;
    spots: { thing: string; k: number; x: number; z: number; r: number; under: boolean }[];
    fans: { k: number; x: number; z: number; angle: number; reach: number; under: boolean }[];
    /** The rings round whole things it may use (kind 'whole': the spots above are then not drawn each), as drawn. */
    wholes: ({ thing: string; under: boolean } & WholeRing)[];
    kind: RingKind;
    drawn: number;
  };
}

interface Mark {
  mesh: Mesh;
  mat: ShaderMaterial;
  show: Spring;
  fill: number;
  /** Seen this frame. */
  on: boolean;
  under: boolean;
  /** A ring: how big (m). A fan: how long, and how wide (rad, all of it). */
  reach: number;
  angle: number;
}

export function buildDropSpotsView(tune: Tune, parent: Object3D, deps: DropSpotsDeps): DropSpotsView {
  const group = new Group();
  group.name = 'level2-drop-spots';
  addToScene(parent, group, { cast: false });
  const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const rings = new Map<string, Mark>();
  const fans = new Map<string, Mark>();
  const wholes = new Map<string, Mark & { ring: WholeRing }>();
  const kind: RingKind = deps.kind ?? 'slots';
  let wholed: ({ thing: string; under: boolean } & WholeRing)[] = [];
  const shadeColor = new Color();
  let marked: { thing: string; k: number; x: number; z: number; r: number; under: boolean }[] = [];
  let fanned: { k: number; x: number; z: number; angle: number; reach: number; under: boolean }[] = [];
  let heldNow: number | null = null;
  /** The dashes have crept this far along (m), and seconds since a sheep came into the hand (the beat counts from there). */
  let crept = 0;
  let since = 0;
  /** The swell on the beat now, 0 .. 1: up quickly, then down. */
  const breath = (): number => {
    const beat = Math.max(0.1, num('dropBeat'));
    const phase = (since % beat) / beat;
    return Math.exp(-5 * phase) * Math.sin(Math.PI * Math.min(1, phase * 3));
  };
  const num = (k: string): number => tune.get(`level2.${k}` as 'level2.dropRadius');

  const make = (fragmentShader: string, uniforms: Record<string, { value: unknown }>): Mark => {
    const mat = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader,
      uniforms: {
        uColor: { value: new Color() },
        uWash: { value: new Color() },
        uRim: { value: new Color() },
        uRimW: { value: 0 },
        uAlpha: { value: 0 },
        uPull: { value: 0 },
        uGap: { value: 0.4 },
        uFill: { value: 0 },
        uShade: { value: new Vector4() },
        uShadeAt: { value: new Vector3() },
        ...uniforms,
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(flat, mat);
    mesh.frustumCulled = false;
    mesh.scale.setScalar(1e-3);
    addToScene(group, mesh, { cast: false });
    return { mesh, mat, show: { x: 0, v: 0 }, fill: 0, on: false, under: false, reach: 1, angle: Math.PI };
  };
  const makeRing = (): Mark => {
    const m = make(ringFragment, { uInner: { value: 0.8 }, uDashes: { value: 9 }, uTurn: { value: 0 } });
    m.mesh.renderOrder = 2;
    return m;
  };
  const makeFan = (): Mark => {
    const m = make(fanFragment, { uHalf: { value: 1 }, uBand: { value: 0.03 }, uDash: { value: 0.2 }, uMarch: { value: 0 }, uHatch: { value: 0 }, uStrokes: { value: 8 } });
    // (under the rings and the hand's own mark)
    m.mesh.renderOrder = 1.5;
    return m;
  };
  const makeWhole = (): Mark & { ring: WholeRing } => {
    const m = make(wholeFragment, { uQuad: { value: new Vector2(1, 1) }, uBox: { value: new Vector2(1, 1) }, uCorner: { value: 0.5 }, uBand: { value: 0.2 }, uStep: { value: 0.5 }, uMarch: { value: 0 } });
    m.mesh.renderOrder = 2;
    return Object.assign(m, { ring: { x: 0, z: 0, hx: 1, hz: 1, turn: 0, corner: 0.5 } });
  };
  // (one of each is there from the first frame, not seen: its program is built then, not in the middle of the first pick up)
  rings.set('first', makeRing());
  fans.set('first', makeFan());
  if (kind === 'whole') wholes.set('first', makeWhole());

  /** What all marks are painted with; `r`: the mark's size (m), which the widths are shares of. */
  const paint = (m: Mark, r: number, alpha: number): void => {
    const u = m.mat.uniforms;
    (u.uColor.value as Color).set(tune.get('level2.dropColor'));
    (u.uWash.value as Color).set(tune.get('level2.dropWashColor'));
    (u.uRim.value as Color).set(tune.get('level2.dropRim'));
    u.uRimW.value = num('dropRimWidth') / Math.max(r, 1e-3);
    u.uAlpha.value = alpha;
    u.uPull.value = tune.get('grab.shadowPull');
    shadeColor.set(tune.get('grab.shadowColor'));
    (u.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, tune.get('grab.spotShade'));
    const off = tune.get('grab.spotShadeOff') / Math.max(r, 1e-3);
    (u.uShadeAt.value as Vector3).set(off * 0.6, off, tune.get('grab.spotShadeSoft') / Math.max(r, 1e-3));
  };

  const drawRing = (m: Mark): void => {
    const u = m.mat.uniforms;
    const show = m.show.x;
    if (!(show > 0.01)) {
      u.uAlpha.value = 0;
      m.mesh.scale.setScalar(1e-3);
      return;
    }
    // (the swell on the beat: as much smaller as a ring that had to be made smaller is; none on the one it hangs over)
    const swell = num('dropSwell') * (m.reach / Math.max(num('dropRadius'), 1e-3)) * breath() * (1 - m.fill);
    const r = (m.reach + swell) * (FROM + (1 - FROM) * show) * (1 + (num('dropGrow') - 1) * m.fill);
    paint(m, r, num('dropDark') * Math.min(1, show));
    u.uInner.value = Math.max(0, 1 - (num('dropWidth') * (1 + (num('dropOverWide') - 1) * m.fill)) / Math.max(r, 1e-3));
    u.uDashes.value = Math.max(3, Math.round(num('dropDashes')));
    // (the one it hangs over: its dashes close up into a whole band)
    u.uGap.value = num('dropGap') * (1 - m.fill);
    u.uTurn.value = crept / Math.max(m.reach, 1e-3);
    u.uFill.value = num('dropWash') + (num('dropFill') - num('dropWash')) * m.fill;
    const quad = r * RING_ROOM;
    m.mesh.scale.set(quad, 1, quad);
  };

  const drawFan = (m: Mark): void => {
    const u = m.mat.uniforms;
    const show = m.show.x;
    if (!(show > 0.01)) {
      u.uAlpha.value = 0;
      m.mesh.scale.setScalar(1e-3);
      return;
    }
    // (as long as the rules have it once it is there: it does not swell past that, nor grow with the sheep over it)
    const r = m.reach * Math.min(1, FAN_FROM + (1 - FAN_FROM) * show);
    paint(m, r, num('dropDark') * Math.min(1, show));
    u.uHalf.value = Math.min(Math.PI, Math.max(0.05, m.angle / 2));
    u.uBand.value = (num('dropWidth') * (1 + (num('dropOverWide') - 1) * m.fill)) / Math.max(r, 1e-3);
    u.uDash.value = num('dropFanDash') / Math.max(r, 1e-3);
    u.uGap.value = num('dropGap') * (1 - m.fill);
    u.uMarch.value = crept / Math.max(0.05, num('dropFanDash'));
    u.uFill.value = num('dropFanWash') * (1 + num('dropFanBeat') * breath()) * (1 - m.fill) + num('dropFanFill') * m.fill;
    u.uHatch.value = num('dropFanHatch');
    u.uStrokes.value = r / Math.max(0.05, num('dropFanStroke'));
    const quad = r * FAN_ROOM;
    m.mesh.scale.set(quad, 1, quad);
  };

  const drawWhole = (m: Mark & { ring: WholeRing }): void => {
    const u = m.mat.uniforms;
    const show = m.show.x;
    if (!(show > 0.01)) {
      u.uAlpha.value = 0;
      m.mesh.scale.setScalar(1e-3);
      return;
    }
    // (in metres all through: the pen is a ring's own; it comes a little smaller, as a ring does)
    const w = m.ring;
    // (the swell on the beat: a share of its shorter half, so that a big ring is seen to beckon as a small one is)
    const grow = num('dropWholeSwell') * Math.min(w.hx, w.hz) * breath() * (1 - m.fill) - num('dropRadius') * (1 - FROM) * (1 - Math.min(1.2, show));
    const hx = Math.max(0.1, w.hx + grow);
    const hz = Math.max(0.1, w.hz + grow);
    paint(m, 1, num('dropDark') * Math.min(1, show));
    (u.uBox.value as Vector2).set(hx, hz);
    u.uCorner.value = Math.min(hx, hz, Math.max(0.01, w.corner + grow));
    u.uBand.value = num('dropWidth') * (1 + (num('dropOverWide') - 1) * m.fill);
    // (a step as long as a ring's own)
    u.uStep.value = (2 * Math.PI * (num('dropRadius') - num('dropWidth') / 2)) / Math.max(3, Math.round(num('dropDashes')));
    u.uGap.value = num('dropGap') * (1 - m.fill);
    u.uMarch.value = crept;
    u.uFill.value = num('dropWholeWash') + (num('dropWholeFill') - num('dropWholeWash')) * m.fill;
    const room = num('dropRimWidth') + tune.get('grab.spotShadeOff') + 2 * tune.get('grab.spotShadeSoft') + 0.05;
    (u.uQuad.value as Vector2).set(hx + room, hz + room);
    m.mesh.scale.set(hx + room, 1, hz + room);
  };

  const settle = (m: Mark, dt: number): void => {
    if (m.on) springTo(m.show, 1, SHOW_FREQ, SHOW_DAMPING, dt);
    else {
      // (gone by fading, no swing back)
      m.show.v = 0;
      m.show.x = Math.max(0, m.show.x - dt * 8);
    }
    m.fill += ((m.under ? 1 : 0) - m.fill) * (1 - Math.exp(-dt * FILL_RATE));
  };

  return {
    step(dt) {
      for (const m of rings.values()) m.on = m.under = false;
      for (const m of fans.values()) m.on = m.under = false;
      for (const m of wholes.values()) m.on = m.under = false;
      wholed = [];
      marked = [];
      fanned = [];
      heldNow = deps.held();
      crept = (crept + dt * num('dropCrawl')) % 4096;
      since = heldNow === null ? 0 : since + dt;
      if (heldNow !== null) {
        for (const thing of deps.things(heldNow)) {
          const r = ringSize(thing.spots, num('dropRadius'), num('dropFit'));
          thing.spots.forEach((s, k) => {
            if (!s.open) return;
            marked.push({ thing: thing.name, k, x: s.x, z: s.z, r, under: k === thing.under });
            if (kind !== 'slots') return;
            const key = `${thing.name} ${k}`;
            let m = rings.get(key);
            if (!m) rings.set(key, (m = makeRing()));
            m.on = true;
            m.under = k === thing.under;
            m.reach = r;
            m.mesh.position.set(s.x, GROUND_Y, s.z);
          });
        }
        if (kind === 'whole')
          for (const thing of deps.wholes?.(heldNow) ?? []) {
            // (a ring only round a thing with a spot the sheep may use now)
            if (!thing.spots.some((s) => s.open)) continue;
            const ring = wholeOf(thing.spots, thing.body, num('dropWholePad'), num('dropWholeMargin'), num('dropWholeRound'));
            if (!ring) continue;
            let m = wholes.get(thing.name);
            if (!m) wholes.set(thing.name, (m = makeWhole()));
            m.on = true;
            m.under = thing.under;
            m.ring = ring;
            m.mesh.position.set(ring.x, GROUND_Y, ring.z);
            m.mesh.rotation.y = ring.turn;
            wholed.push({ thing: thing.name, under: thing.under, ...ring });
          }
        deps.fans(heldNow).forEach((f, k) => {
          if (!f.open) return;
          const key = `fan ${k}`;
          let m = fans.get(key);
          if (!m) fans.set(key, (m = makeFan()));
          m.on = true;
          m.under = f.under;
          m.reach = f.reach;
          m.angle = f.angle;
          m.mesh.position.set(f.x, GROUND_Y, f.z);
          // (the quad's own +x the way the fan opens)
          m.mesh.rotation.y = Math.atan2(-f.nz, f.nx);
          fanned.push({ k, x: f.x, z: f.z, angle: f.angle, reach: f.reach, under: f.under });
        });
      }
      for (const m of rings.values()) {
        settle(m, dt);
        drawRing(m);
      }
      for (const m of fans.values()) {
        settle(m, dt);
        drawFan(m);
      }
      for (const m of wholes.values()) {
        settle(m, dt);
        drawWhole(m);
      }
    },
    state: () => ({
      held: heldNow,
      spots: marked.map((s) => ({ ...s })),
      fans: fanned.map((f) => ({ ...f })),
      wholes: wholed.map((w) => ({ ...w })),
      kind,
      drawn: [...rings.values(), ...fans.values(), ...wholes.values()].filter((m) => m.show.x > 0.01).length,
    }),
  };
}

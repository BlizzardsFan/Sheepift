// "Here": what a thing on the meadow shows while a sheep it would take is in the hand. A ring of
// dashes in the level's own colour, each with an edge of paper, lies round its foot on a mat of the
// same colour, creeping slowly round and swelling a little on a beat; with the sheep held over it
// the dashes grow into one whole band, wider and edged with ink: let go, and it goes in. A thing
// that would not take the sheep shows nothing.
//
// Only drawn: nothing here knows or changes what a thing takes (the host says so: HandCue).
import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';

export interface Beckon {
  /** `can`: a sheep it would take is in the hand; `over`: and hangs over it now. `radius`: of its foot, metres. */
  step(now: number, at: { x: number; z: number }, radius: number, can: boolean, over: boolean): void;
  /** How much of it shows, 0 .. 1 (for whoever moves along with it). */
  readonly shown: number;
}

// Flat on the ground, drawn uPull metres nearer the camera along the line of sight (as the shade
// and the landing ring of a held sheep, src/sheep/fx.ts): over the grass that stands on it.
const vertex = /* glsl */ `
uniform float uPull;
uniform float uSize;
varying vec2 vP;
void main() {
  vP = vec2(position.x, -position.z) * uSize;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz *= max(0.0, 1.0 - uPull / max(length(mv.xyz), 1e-3));
  gl_Position = projectionMatrix * mv;
}
`;

// Dashes in uFill with an edge of paper round a slightly uneven circle; uGo.y (0 .. 1) grows them
// into one band with an edge of ink. Metres. ASCII only.
const fragment = /* glsl */ `
uniform vec4 uRing;   // radius, half width of a dash, ink width, how many dashes
uniform vec4 uGo;     // opacity, over (0 .. 1), turned (radians), share of its way a dash covers
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uFill;
uniform vec3 uWash;   // how strongly the ground between its foot and the ring is washed pale, times this with the sheep over it, the foot's radius
varying vec2 vP;
void main() {
  float r = length(vP);
  float a = atan(vP.x, vP.y);
  float w = uRing.x * (1.0 + 0.02 * sin(3.0 * a + 0.7) + 0.012 * sin(5.0 * a + 2.1));
  float d = abs(r - w);
  float n = uRing.w;
  float hw = uRing.y * mix(1.0, 1.5, uGo.y);
  float seg = 6.2831853 * w / n;
  float along = abs(fract((a + uGo.z) / 6.2831853 * n) - 0.5) * seg;
  float len = max(hw, 0.5 * seg * mix(uGo.w, 1.1, uGo.y));
  float dash = length(vec2(max(along - (len - hw), 0.0), d)) - hw;
  float aa = max(fwidth(dash), 1e-4);
  float cover = (1.0 - smoothstep(uRing.z - aa, uRing.z + aa, dash)) * uGo.x;
  // the ground inside the ring, out from its foot: a wash of the level's colour, as a mat laid under it
  float wash = uWash.x * mix(1.0, uWash.y, uGo.y) * uGo.x * smoothstep(uWash.z - 0.2, uWash.z + 0.1, r) * (1.0 - smoothstep(w - 0.06, w, r));
  float alpha = cover + (1.0 - cover) * wash;
  if (alpha < 0.004) discard;
  // a dash: the level's colour, with an edge of paper (as a sticker's); over it, an edge of ink
  vec3 c = mix(mix(uPaper, uInk, uGo.y), uFill, 1.0 - smoothstep(-aa, aa, dash));
  gl_FragColor = vec4(mix(uFill, c, cover / alpha), alpha);
  #include <colorspace_fragment>
}
`;

const unit = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** `fill`: the colour the ring is with the sheep over it (left out: the first level's). */
export function buildBeckon(tune: Tune, parent: Object3D, fill: () => string = () => tune.get('tut.ringFill')): Beckon {
  const material = new ShaderMaterial({
    name: 'beckon-ring',
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uPull: { value: 0 },
      uSize: { value: 1 },
      uRing: { value: new Vector4(1, 0.08, 0.03, 12) },
      uGo: { value: new Vector4(0, 0, 0, 0.55) },
      uPaper: { value: new Color() },
      uInk: { value: new Color() },
      uFill: { value: new Color() },
      uWash: { value: new Vector3() },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(unit, material);
  mesh.name = 'beckon ring';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  parent.add(mesh);

  let shown = 0;
  let over = 0;
  let turned = 0;
  let last = -Infinity;
  /** When it began to show (the beat counts from there). */
  let since = 0;
  return {
    get shown() {
      return shown;
    },
    step(now, at, radius, can, isOver) {
      const dt = Math.min(0.1, Math.max(0, now - last));
      last = now;
      const on = can && tune.get('beckon.on') > 0;
      if (on && shown <= 0) since = now;
      shown += ((on ? 1 : 0) - shown) * (1 - Math.exp(-dt * (on ? 14 : 9)));
      if (!on && shown < 0.01) shown = 0;
      over += ((on && isOver ? 1 : 0) - over) * (1 - Math.exp(-dt * 16));
      mesh.visible = shown > 0;
      if (!mesh.visible) return;
      // the ring: round its foot, out by a margin; it swells once a beat and is bigger with the sheep over it
      const beat = tune.get('beckon.beat');
      const phase = ((now - since) % beat) / beat;
      const breath = Math.exp(-5 * phase) * Math.sin(Math.PI * Math.min(1, phase * 3));
      const R = radius + tune.get('beckon.margin') + tune.get('beckon.swell') * breath * (1 - over) + tune.get('beckon.overSwell') * over;
      const half = tune.get('beckon.band');
      const ink = tune.get('beckon.ink');
      // (it comes in from a little wider, and goes the same way)
      const ring = R * (1 + 0.18 * (1 - shown));
      const n = Math.max(6, Math.round((2 * Math.PI * ring) / tune.get('beckon.dash')));
      turned += (dt * tune.get('beckon.crawl')) / Math.max(ring, 0.1);
      const u = material.uniforms;
      (u.uRing.value as Vector4).set(ring, half, ink, n);
      (u.uGo.value as Vector4).set(shown * tune.get('beckon.opacity'), over, turned, tune.get('beckon.duty'));
      (u.uPaper.value as Color).set(tune.get('tut.ringPaper'));
      (u.uInk.value as Color).set(tune.get('guide.inkColor'));
      (u.uFill.value as Color).set(fill());
      (u.uWash.value as Vector3).set(tune.get('beckon.wash'), tune.get('beckon.overWash'), radius);
      u.uPull.value = tune.get('grab.shadowPull');
      const across = 2 * (ring + half * 1.4 + ink + 0.1);
      u.uSize.value = across;
      mesh.position.set(at.x, 0.03, at.z);
      mesh.scale.set(across, 1, across);
    },
  };
}

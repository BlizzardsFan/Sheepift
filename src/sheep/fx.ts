// What the hand draws besides the sheep: a soft shadow on the ground under a sheep in the air and
// a ring of paper dashes where it will land, a ring round the sheep it would merge with, and the puff of
// wool when two become one. Numbers from tune `grab`.
import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { mulberry32 } from '../world/layout';

/** A little above the ground, so they never fight with it. */
const GROUND_Y = 0.025;
/** Puffs in flight at most. */
const BURST_POOL = 64;

const flatVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// The same, drawn uPull metres nearer the camera along the line of sight: on the same pixels, but
// in front of the grass tufts round the spot (they would hide most of it), still behind a sheep in the air.
const pulledVertex = /* glsl */ `
uniform float uPull;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz *= max(0.0, 1.0 - uPull / max(length(mv.xyz), 1e-3));
  gl_Position = projectionMatrix * mv;
}
`;

// A soft round shadow: full strength in the middle, fading to nothing at the rim.
const shadowFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float r = length(vUv);
  float a = uAlpha * (1.0 - smoothstep(0.35, 1.0, r));
  if (a <= 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

// A ring with soft edges: uInner .. 1 of the radius, brightest in the middle of the band.
const ringFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uInner;
varying vec2 vUv;
void main() {
  float r = length(vUv);
  float mid = 0.5 * (uInner + 1.0);
  float half_ = 0.5 * (1.0 - uInner);
  float band = 1.0 - smoothstep(half_ * 0.55, half_, abs(r - mid));
  float a = uAlpha * band;
  if (a <= 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

// Where a held sheep would land: a ring of paper dashes with round ends (uInner .. 1 of the
// radius, uDashes of them, uGap of each step left out), in uColor, with its own soft shade a
// little off to the side (uShade: rgb, strength; uShadeAt: offset in radii, softness in radii).
const spotFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uInner;
uniform float uDashes;
uniform float uGap;
uniform vec4 uShade;
uniform vec3 uShadeAt;
varying vec2 vUv;

float spDash(vec2 p, float halfW, float px) {
  float r = length(p);
  float mid = 0.5 * (uInner + 1.0);
  float a = atan(p.y, p.x);
  float stepLen = 6.2831853 * mid / uDashes;
  float t = fract(a / 6.2831853 * uDashes + 0.5) - 0.5;
  float along = t * stepLen;
  float halfLen = 0.5 * stepLen * (1.0 - uGap);
  vec2 q = vec2(max(abs(along) - max(halfLen - halfW, 0.0), 0.0), r - mid);
  return length(q) - halfW;
}

void main() {
  float halfW = 0.5 * (1.0 - uInner);
  float px = max(length(fwidth(vUv)), 1e-4);
  float paper = 1.0 - smoothstep(-px, px, spDash(vUv, halfW, px));
  float shade = 1.0 - smoothstep(-uShadeAt.z, uShadeAt.z, spDash(vUv - uShadeAt.xy, halfW, px));
  float sa = uShade.a * shade * (1.0 - paper);
  float a = uAlpha * (paper + sa);
  if (a <= 0.002) discard;
  vec3 c = mix(uShade.rgb, uColor, paper / max(paper + sa, 1e-4));
  gl_FragColor = vec4(c, a);
}
`;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  age: number;
  life: number;
}

export interface GrabFx {
  /** Shadow `slot` (0 or 1) at (x, z), `width` metres across, `height` metres up (fades with it). width 0 hides it. */
  shadow(slot: number, x: number, z: number, width: number, depth: number, yaw: number, height: number): void;
  /** The ring round where a held sheep would land, `radius` metres; strength 0 hides it. */
  spot(x: number, z: number, radius: number, strength: number): void;
  /** The merge ring round a sheep, `radius` metres; strength 0 hides it. */
  ring(x: number, z: number, radius: number, strength: number, time: number): void;
  /** Wool puffs fly out from (x, y, z), `spread` metres round. */
  burst(x: number, y: number, z: number, spread: number, seed: number, few?: { count: number; speed: number; size: number }): void;
  /** Move the puffs on. */
  step(dt: number): void;
  /** Puffs in the air now (for tests). */
  readonly puffs: number;
}

export function buildGrabFx(parent: Object3D, tune: Tune): GrabFx {
  const group = new Group();
  group.name = 'grab-fx';
  addToScene(parent, group, { cast: false });

  const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const shadowMat = (): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: pulledVertex,
      fragmentShader: shadowFragment,
      uniforms: { uColor: { value: new Color() }, uAlpha: { value: 0 }, uPull: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
  const shadows = [new Mesh(flat, shadowMat()), new Mesh(flat, shadowMat())];
  // Hidden by strength 0 rather than `visible`, so their programs are built with the first frame
  // instead of in the middle of the first pick up.
  for (const m of shadows) {
    m.renderOrder = 2;
    addToScene(group, m, { cast: false });
  }
  const ringMat = new ShaderMaterial({
    vertexShader: flatVertex,
    fragmentShader: ringFragment,
    uniforms: { uColor: { value: new Color() }, uAlpha: { value: 0 }, uInner: { value: 0.8 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const ringMesh = new Mesh(flat, ringMat);
  ringMesh.renderOrder = 3;
  addToScene(group, ringMesh, { cast: false });
  // Where a held sheep would land: a ring of paper dashes with a soft shade, pulled forward like the shadow.
  const spotMat = new ShaderMaterial({
    vertexShader: pulledVertex,
    fragmentShader: spotFragment,
    uniforms: {
      uColor: { value: new Color() },
      uAlpha: { value: 0 },
      uInner: { value: 0.8 },
      uPull: { value: 0 },
      uDashes: { value: 12 },
      uGap: { value: 0.4 },
      uShade: { value: new Vector4() },
      uShadeAt: { value: new Vector3() },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const shadeColor = new Color();
  const spotMesh = new Mesh(flat, spotMat);
  spotMesh.renderOrder = 2;
  addToScene(group, spotMesh, { cast: false });

  // The puffs: little wool balls in the sheep's own shading.
  // (The second sheep, tune sheepLook2.on, has its own wool colours.)
  const woolColours = (): { light: string; mid: string; dark: string } => {
    const from = tune.get('sheepLook2.on') ? 'sheepLook2' : 'sheepLook';
    return { light: tune.get(`${from}.woolLight`), mid: tune.get(`${from}.woolMid`), dark: tune.get(`${from}.woolDark`) };
  };
  const wool = createToon(tune, { ...PLAIN_LOOK, ...woolColours() });
  tune.onChange((path) => {
    if (/^sheepLook2?\.wool(Light|Mid|Dark)$/.test(path) || path === 'sheepLook2.on') wool.set(woolColours());
  });
  const ball = new IcosahedronGeometry(1, 2);
  const balls = new InstancedMesh(ball, wool.material, BURST_POOL);
  balls.instanceMatrix.setUsage(DynamicDrawUsage);
  balls.count = 0;
  balls.frustumCulled = false;
  addToScene(group, balls, { cast: true });
  const puffs: Puff[] = [];

  const m = new Matrix4();
  const pos = new Vector3();
  const scl = new Vector3();
  const q = new Quaternion();

  const colour = (mat: ShaderMaterial): void => {
    (mat.uniforms.uColor.value as Color).set(tune.get('grab.shadowColor'));
  };

  return {
    get puffs() {
      return puffs.length;
    },
    shadow(slot, x, z, width, depth, yaw, height) {
      const mesh = shadows[slot];
      if (!mesh) return;
      const mat = mesh.material as ShaderMaterial;
      if (!(width > 0)) {
        mat.uniforms.uAlpha.value = 0;
        mesh.scale.setScalar(1e-3);
        return;
      }
      colour(mat);
      // Higher up: fainter and a little wider (half as strong at shadowFade metres).
      const fade = 1 / (1 + Math.max(0, height) / Math.max(tune.get('grab.shadowFade'), 1e-3));
      mat.uniforms.uAlpha.value = tune.get('grab.shadowDark') * fade;
      mat.uniforms.uPull.value = tune.get('grab.shadowPull');
      const grow = 1 + 0.25 * (1 - fade);
      mesh.position.set(x, GROUND_Y, z);
      mesh.rotation.set(0, yaw, 0);
      mesh.scale.set((width / 2) * grow, 1, (depth / 2) * grow);
    },
    spot(x, z, radius, strength) {
      if (!(strength > 0.01) || !(radius > 0)) {
        spotMat.uniforms.uAlpha.value = 0;
        spotMesh.scale.setScalar(1e-3);
        return;
      }
      const u = spotMat.uniforms;
      (u.uColor.value as Color).set(tune.get('grab.spotColor'));
      u.uAlpha.value = tune.get('grab.spotDark') * strength;
      u.uInner.value = Math.max(0, 1 - tune.get('grab.spotWidth') / Math.max(radius, 1e-3));
      u.uPull.value = tune.get('grab.shadowPull');
      u.uDashes.value = Math.max(3, Math.round(tune.get('grab.spotDashes')));
      u.uGap.value = tune.get('grab.spotGap');
      shadeColor.set(tune.get('grab.shadowColor'));
      (u.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, tune.get('grab.spotShade'));
      // the shade falls towards the camera and to the right, as the sun's shadows do on screen
      const off = tune.get('grab.spotShadeOff') / Math.max(radius, 1e-3);
      (u.uShadeAt.value as Vector3).set(off * 0.6, off, tune.get('grab.spotShadeSoft') / Math.max(radius, 1e-3));
      spotMesh.position.set(x, GROUND_Y, z);
      spotMesh.scale.set(radius, 1, radius);
    },
    ring(x, z, radius, strength, time) {
      if (!(strength > 0.01) || !(radius > 0)) {
        ringMat.uniforms.uAlpha.value = 0;
        ringMesh.scale.setScalar(1e-3);
        return;
      }
      (ringMat.uniforms.uColor.value as Color).set(tune.get('grab.ring'));
      // A slow breath, so it reads as "here" rather than as a mark on the paper.
      const breathe = 1 + 0.04 * Math.sin(time * 7);
      const r = radius * breathe * (0.85 + 0.15 * strength);
      ringMat.uniforms.uAlpha.value = 0.9 * strength;
      ringMat.uniforms.uInner.value = Math.max(0, 1 - tune.get('grab.ringWidth') / Math.max(r, 1e-3));
      ringMesh.position.set(x, GROUND_Y + 0.005, z);
      ringMesh.scale.set(r, 1, r);
    },
    burst(x, y, z, spread, seed, few) {
      const rand = mulberry32(seed >>> 0);
      // (`few`: a small puff of it, so many, this fast and this big against the merge's burst)
      const n = few ? Math.max(1, Math.round(few.count)) : Math.round(tune.get('grab.burst'));
      const speed = tune.get('grab.burstSpeed') * (few ? few.speed : 1);
      const size = tune.get('grab.burstSize') * (few ? few.size : 1);
      const life = tune.get('grab.burstLife');
      for (let i = 0; i < n; i++) {
        if (puffs.length >= BURST_POOL) puffs.shift();
        // Out round the middle and a little up, like a puff of air with wool in it.
        const a = ((i + rand() * 0.6) / n) * Math.PI * 2;
        const up = 0.25 + rand() * 0.6;
        const v = speed * (0.6 + rand() * 0.6);
        const out = Math.sqrt(1 - up * up);
        puffs.push({
          x: x + Math.cos(a) * spread * 0.5,
          y: y + (rand() - 0.5) * spread * 0.3,
          z: z + Math.sin(a) * spread * 0.5,
          vx: Math.cos(a) * out * v,
          vy: up * v,
          vz: Math.sin(a) * out * v,
          size: size * (0.6 + rand() * 0.7),
          age: 0,
          life: life * (0.7 + rand() * 0.5),
        });
      }
    },
    step(dt) {
      if (dt > 0) {
        for (let i = puffs.length - 1; i >= 0; i--) {
          const p = puffs[i];
          p.age += dt;
          if (p.age >= p.life) {
            puffs.splice(i, 1);
            continue;
          }
          // Air drag, a little fall.
          const drag = Math.exp(-dt * 4.5);
          p.vx *= drag;
          p.vz *= drag;
          p.vy = p.vy * drag - 3 * dt;
          p.x += p.vx * dt;
          p.y = Math.max(0.05, p.y + p.vy * dt);
          p.z += p.vz * dt;
        }
      }
      puffs.forEach((p, i) => {
        // Pops in, then shrinks away.
        const t = p.age / p.life;
        const s = p.size * Math.min(1, t * 8) * (1 - t * t);
        m.compose(pos.set(p.x, p.y, p.z), q.identity(), scl.setScalar(Math.max(s, 1e-4)));
        balls.setMatrixAt(i, m);
      });
      balls.count = puffs.length;
      balls.instanceMatrix.needsUpdate = true;
      balls.boundingSphere = null;
    },
  };
}

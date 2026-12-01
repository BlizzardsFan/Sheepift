// The machines' smoke and the late models' red lamps. The smoke is paper puffs, a few round lumps
// each, shaded with the toon ramp like the clouds (never a realistic smoke), white steam early on
// and black smoke late (sooty); each rises, drifts, swells and then shrinks away. A lamp is a small red ball
// whose brightness breathes, with a soft glow round it.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { createToon, PLAIN_LOOK } from '../props/toon';
import { mulberry32 } from '../world/layout';

/** Most lumps of smoke in the air at once. */
const LUMPS = 320;
/** Lumps to a puff. */
const PER_PUFF = 4;

interface Lump {
  x: number;
  y: number;
  z: number;
  /** Offset from the puff's middle (grows as it spreads). */
  ox: number;
  oy: number;
  oz: number;
  size: number;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface LateFx {
  /** Smoke from these spots on the map this frame on (an empty list: no new smoke). */
  /** Where the smoke leaves (chimney tops): x, y, z and, if given, how big its puffs are (1 = tune stage.smokeSize; they rise as much faster). */
  smokeFrom(spots: readonly (readonly [number, number, number, number?])[]): void;
  /** How sooty the smoke is: 0 = white steam .. 1 = black smoke (every lump in the air at once). */
  sooty(u: number): void;
  /** Lamps at these spots on the map (an empty list: none). */
  lampsAt(spots: readonly (readonly [number, number, number])[]): void;
  step(dt: number, now: number): void;
  /** Have one lump and one lamp drawn, out of sight, until the next step (so their shaders are made ahead of need). */
  showAll(): void;
  /** Lumps of smoke in the air (tests). */
  readonly smoke: number;
}

function glowPicture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

export function buildLateFx(parent: Group, tune: Tune): LateFx {
  const get = tune.get.bind(tune);
  const group = new Group();
  group.name = 'factory-late-fx';
  addToScene(parent, group, { cast: false });

  // --- smoke
  const toon = createToon(tune, { ...PLAIN_LOOK, light: get('stage.steamLight'), mid: get('stage.steamMid'), dark: get('stage.steamDark'), blend: 0.7 });
  // from white steam (0) to black smoke (1)
  let soot = -1;
  const ca = new Color();
  const cb = new Color();
  const shade = (u: number): void => {
    toon.set({
      light: `#${ca.set(get('stage.steamLight')).lerp(cb.set(get('stage.smokeLight')), u).getHexString()}`,
      mid: `#${ca.set(get('stage.steamMid')).lerp(cb.set(get('stage.smokeMid')), u).getHexString()}`,
      dark: `#${ca.set(get('stage.steamDark')).lerp(cb.set(get('stage.smokeDark')), u).getHexString()}`,
    });
  };
  tune.onChange((path) => {
    if (path.startsWith('stage.smoke') || path.startsWith('stage.steam')) soot = -1;
  });
  const lumpsMesh = new InstancedMesh(new IcosahedronGeometry(1, 2), toon.material, LUMPS);
  lumpsMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  lumpsMesh.count = 0;
  lumpsMesh.frustumCulled = false;
  lumpsMesh.name = 'factory-smoke';
  addToScene(group, lumpsMesh, { cast: false });
  const lumps: Lump[] = [];
  let from: readonly (readonly [number, number, number, number?])[] = [];
  let next = 0;
  let seed = 1;

  // --- lamps
  const lampGeometry = new SphereGeometry(1, 16, 12);
  const glowMap = glowPicture();
  const lamps: { ball: Mesh; glow: Sprite; ballMat: MeshBasicMaterial; glowMat: SpriteMaterial }[] = [];
  let lampSpots: readonly (readonly [number, number, number])[] = [];
  const lampColour = new Color();
  const dim = new Color();

  // lamps: as many as spots
  const makeLamps = (): void => {
    while (lamps.length < lampSpots.length) {
      const ballMat = new MeshBasicMaterial({ color: '#ff3a2c' });
      const ball = new Mesh(lampGeometry, ballMat);
      const glowMat = new SpriteMaterial({ map: glowMap, color: '#ff3a2c', transparent: true, depthWrite: false, blending: AdditiveBlending });
      const glow = new Sprite(glowMat);
      glow.renderOrder = 3;
      addToScene(group, ball, { cast: false });
      group.add(glow);
      lamps.push({ ball, glow, ballMat, glowMat });
    }
  };

  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();

  return {
    get smoke() {
      return lumps.length;
    },
    smokeFrom(spots) {
      from = spots;
    },
    lampsAt(spots) {
      lampSpots = spots;
    },
    sooty(u) {
      const k = Math.round(Math.min(1, Math.max(0, u)) * 100) / 100;
      if (k === soot) return;
      soot = k;
      shade(k);
    },
    showAll() {
      lumpsMesh.count = Math.max(1, lumpsMesh.count);
      lampSpots = [[400, 0, 0]];
      makeLamps();
      for (const l of lamps) {
        l.ball.visible = l.glow.visible = true;
        // (out of sight, so not left out of the draw as off screen)
        l.ball.frustumCulled = l.glow.frustumCulled = false;
        l.ball.position.set(400, 0, 0);
        l.glow.position.set(400, 0, 0);
      }
    },
    step(dt, now) {
      // new puffs, one from each chimney in turn
      if (from.length > 0) {
        if (next <= 0) next = now;
        while (now >= next) {
          const rand = mulberry32(seed++);
          for (const [x, y, z, big = 1] of from) {
            const r = get('stage.smokeSize') * 0.35 * big;
            for (let i = 0; i < PER_PUFF; i++) {
              if (lumps.length >= LUMPS) lumps.shift();
              const a = (i / PER_PUFF) * Math.PI * 2 + rand() * 0.8;
              lumps.push({
                x,
                y,
                z,
                ox: i === 0 ? 0 : Math.cos(a) * r * 0.7,
                oy: i === 0 ? r * 0.2 : (rand() - 0.4) * r * 0.6,
                oz: i === 0 ? 0 : Math.sin(a) * r * 0.5,
                size: r * (i === 0 ? 1 : 0.6 + rand() * 0.3),
                age: -rand() * 0.06,
                life: get('stage.smokeLife') * (0.85 + rand() * 0.3),
                vx: get('stage.smokeDrift') * (0.8 + rand() * 0.4),
                vy: get('stage.smokeRise') * big * (0.85 + rand() * 0.3),
                vz: -0.1 * rand(),
              });
            }
          }
          next += get('stage.smokeEvery');
        }
      } else next = 0;
      for (let i = lumps.length - 1; i >= 0; i--) {
        const l = lumps[i];
        l.age += dt;
        if (l.age >= l.life) lumps.splice(i, 1);
        else if (l.age > 0) {
          // slows as it rises; spreads out
          const slow = 1 - 0.55 * (l.age / l.life);
          l.x += l.vx * dt;
          l.y += l.vy * slow * dt;
          l.z += l.vz * dt;
        }
      }
      let n = 0;
      for (const l of lumps) {
        if (l.age <= 0) continue;
        const u = l.age / l.life;
        // swells fast at the start, holds, then shrinks away (no see-through: paper)
        const grow = Math.min(1, u / 0.18);
        const size = l.size * (0.35 + 0.65 * (1 - (1 - grow) ** 2)) * (1 + 0.9 * u) * (u > 0.7 ? 1 - ((u - 0.7) / 0.3) ** 2 : 1);
        const spread = 1 + 1.4 * u;
        p.set(l.x + l.ox * spread, l.y + l.oy * spread, l.z + l.oz * spread);
        s.setScalar(Math.max(1e-4, size));
        m4.compose(p, q, s);
        lumpsMesh.setMatrixAt(n++, m4);
      }
      lumpsMesh.count = n;
      lumpsMesh.instanceMatrix.needsUpdate = true;

      makeLamps();
      const period = Math.max(0.2, get('stage.lampTime'));
      // on for most of a breath: up quick, a long glow, down soft
      const ph = (now % period) / period;
      const on = ph < 0.12 ? ph / 0.12 : ph < 0.6 ? 1 : ph < 0.85 ? 1 - (ph - 0.6) / 0.25 : 0;
      const k = on * on * (3 - 2 * on);
      lampColour.set(get('stage.lampColor'));
      dim.copy(lampColour).multiplyScalar(0.32);
      const size = get('stage.lampSize');
      lamps.forEach((lamp, i) => {
        const at = lampSpots[i];
        lamp.ball.visible = !!at;
        lamp.glow.visible = !!at && k > 0.01;
        if (!at) return;
        lamp.ball.position.set(at[0], at[1], at[2]);
        lamp.ball.scale.setScalar(size * (1 + 0.15 * k));
        lamp.ballMat.color.copy(dim).lerp(lampColour, k);
        lamp.glow.position.set(at[0], at[1], at[2]);
        lamp.glow.scale.setScalar(size * get('stage.lampGlow') * 2 * (0.7 + 0.3 * k));
        lamp.glowMat.color.copy(lampColour);
        lamp.glowMat.opacity = 0.75 * k;
      });
    },
  };
}

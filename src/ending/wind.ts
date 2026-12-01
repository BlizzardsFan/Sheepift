// The sky at the end, and the wind back to the title. The sky over the works has clouds in it as
// the title's sky has (the same cloud, as big in the picture, at the same places round its edge,
// drifting as slowly): they are up there from the start, far beyond the back row, out of the
// picture over its top, and come into it as the camera looks up; nothing is made in front of it.
// As it looks up the paper turns from the factory's beige to the title's cream. When the player
// asks for the title six big ones are blown across in front of the camera from the left, a screen
// and a tenth a second, in three rows, with streaks of wind ahead of them; the picture is all
// cloud for a moment (then the title).
import { Color, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import type { Material, PerspectiveCamera, Scene } from 'three';

/** How the sky's clouds are laid (tune `ending.sky*` and the title's own `title.cloud*`). */
export interface SkyNumbers {
  /** How many (of SKY_SPOTS). */
  clouds: number;
  /** How far beyond the camera as it looks up, metres. */
  far: number;
  /** The title's: its clouds' distance, their size against the meadow's cloud, their drift (m/s at that distance). */
  titleFar: number;
  titleSize: number;
  titleSpeed: number;
}

/** Where the camera is and what it looks at once it has looked up (the clouds are laid in that picture). */
export interface SkyShot {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export interface Wind {
  /** Second t of the ending (`windAt` .. `windAt + windTime`: the bank going over; `cover`: when it is all cloud). `top`: the camera once it has looked up. `skyT`: the second of their drift the sky's clouds are at (t without it). */
  draw(t: number, n: { windAt: number; windTime: number; windCover: number; riseAt: number; riseTime: number }, camera: PerspectiveCamera, top: SkyShot, sky: SkyNumbers, skyT?: number): void;
  /** The sky's clouds, one for each of SKY_SPOTS. */
  readonly sky: readonly Mesh[];
  /** These of the sky's clouds are not drawn here from now on (./paper-out.ts has them over the page as pictures). */
  lift(which: readonly number[]): void;
  remove(): void;
}

/**
 * Where each cloud is in the picture once the camera has looked up (x, y in -1 .. 1), how big, how
 * far it is turned (rad): the title's own places (src/title/index.ts), without the one that would
 * be down behind the works.
 */
export const SKY_SPOTS: readonly (readonly [number, number, number, number])[] = [
  [-0.93, 0.8, 1.25, 0.4],
  [0.72, 0.93, 0.7, 2.1],
  [0.93, -0.03, 1.05, 3.6],
  [-0.8, -0.43, 0.75, 5.0],
  [-0.35, 0.97, 0.6, 4.2],
  [-0.97, 0.1, 0.65, 0.9],
];

/**
 * The first so many of SKY_SPOTS are the title's own first clouds (the same place in the picture,
 * the same pace, as far off for their size): on the way back to the title on the bare paper
 * (./paper-out.ts) those stay, and the title's own take their place.
 */
export const SKY_SHARED = 4;

/**
 * Where cloud `i` is in the world at second `t` (pure): `far` m (and a little more each) straight
 * ahead of the camera as it stands once it has looked up, at its place in that picture, drifting
 * to the right and round again as the title's do. `tan`: of half the camera's angle of view.
 */
export function skyCloudAt(i: number, t: number, top: SkyShot, tan: number, aspect: number, sky: SkyNumbers): { x: number; y: number; z: number; size: number; turn: number } {
  const spot = SKY_SPOTS[i % SKY_SPOTS.length];
  const k = sky.far / Math.max(1e-6, sky.titleFar);
  const f = new Vector3(top.target[0] - top.position[0], top.target[1] - top.position[1], top.target[2] - top.position[2]).normalize();
  const r = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
  const u = new Vector3().crossVectors(r, f);
  const halfH = tan * sky.far;
  const halfW = halfH * aspect;
  const span = 2 * halfW + 8 * k;
  const drift = ((((spot[0] * halfW + t * sky.titleSpeed * k * (0.7 + 0.1 * i) + span / 2) % span) + span) % span) - span / 2;
  const at = new Vector3(...top.position).addScaledVector(f, sky.far + i * 0.8 * k).addScaledVector(u, spot[1] * halfH + 0.12 * k * Math.sin(t * 0.4 + i)).addScaledVector(r, drift);
  return { x: at.x, y: at.y, z: at.z, size: sky.titleSize * spot[2] * k, turn: spot[3] };
}

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

/** Where a cloud of the bank is across the picture at second `s` of the wind (share of its width from its left edge, 0 .. 1 on screen), and when the picture is all cloud. */
export function bankX(s: number, lag: number): number {
  return -0.75 + 1.1 * (s - lag);
}

export function buildWind(scene: Scene, look: Material, parent: HTMLElement): Wind {
  const group = new Group();
  group.name = 'ending-wind';
  scene.add(group);
  // (the meadow's cloud, as the title has it; soft balls without one)
  const source = scene.getObjectByName('clouds')?.children[0] as Mesh | undefined;
  const cloud = (): Mesh => {
    const m = source ? new Mesh(source.geometry, look) : new Mesh(new IcosahedronGeometry(1, 2), look);
    m.castShadow = false;
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  // the bank: three rows, two each, the middle row a little ahead
  const bank = Array.from({ length: 6 }, (_, i) => ({ m: cloud(), row: (i % 3) - 1, lag: [0.12, 0, 0.18, 0.42, 0.3, 0.5][i], size: [0.45, 0.5, 0.4, 0.48, 0.42, 0.5][i] }));
  // those of the sky, in the world (not on the camera)
  const high = SKY_SPOTS.map(() => cloud());
  const lifted = new Set<number>();
  // the streaks of wind ahead of it
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1600 900');
  svg.setAttribute('preserveAspectRatio', 'none');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '6' });
  parent.appendChild(svg);
  const streaks = Array.from({ length: 8 }, (_, i) => {
    const p = document.createElementNS(NS, 'path');
    const long = 200 + ((i * 53) % 200);
    p.setAttribute('d', `M 0 0 q ${long / 2} ${-18 - (i % 3) * 8} ${long} 0`);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', '#fbf7ee');
    p.setAttribute('stroke-width', '3');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('opacity', '0');
    svg.appendChild(p);
    return { p, y: 120 + i * 90 + ((i * 37) % 40), lead: 0.05 + (i % 4) * 0.04 };
  });
  const fwd = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const at = new Vector3();
  const bg = scene.background instanceof Color ? scene.background : null;
  const from = bg ? bg.clone() : new Color();
  const to = new Color('#efe9db');
  return {
    draw(t, n, camera, top, skyN, skyT = t) {
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, fwd);
      fwd.negate();
      // far enough past the near plane, near enough to fill the picture
      const far = camera.near * 1.6;
      const halfH = Math.tan((camera.fov * Math.PI) / 360) * far;
      const halfW = halfH * camera.aspect;
      const put = (m: Mesh, x: number, y: number, size: number, depth = 0): void => {
        at.copy(camera.position).addScaledVector(fwd, far + depth).addScaledVector(right, x * halfW).addScaledVector(up, y * halfH);
        m.position.copy(at);
        m.scale.setScalar(size * halfH * 2 * 0.5);
      };
      // the sky: the paper to the title's cream as it looks up; its clouds where they are, up there all along
      const rise = ease((t - n.riseAt) / n.riseTime);
      if (bg) bg.copy(from).lerp(to, rise);
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      high.forEach((m, i) => {
        m.visible = i < Math.round(skyN.clouds) && !lifted.has(i);
        if (!m.visible) return;
        const c = skyCloudAt(i, skyT, top, tan, camera.aspect, skyN);
        m.position.set(c.x, c.y, c.z);
        m.rotation.set(0, c.turn, 0);
        m.scale.setScalar(c.size);
      });
      // the bank, from the left, a screen and a tenth a second (not before it is sent: windAt is never till then)
      const s = Number.isFinite(n.windAt) ? t - n.windAt : -1;
      for (const c of bank) {
        const x = bankX(s, c.lag);
        c.m.visible = s > 0 && x < 1.8;
        put(c.m, x * 2 - 1, c.row * 0.62 + 0.04 * Math.sin(t * 2 + c.lag * 9), c.size * 2.2, c.row * 0.2);
      }
      // the streaks just ahead of it
      for (const st of streaks) {
        const x = (bankX(s, -st.lead) + 0.25) * 1600;
        const shown = s > 0 && x > -400 && x < 1700;
        st.p.setAttribute('opacity', shown ? '0.7' : '0');
        st.p.setAttribute('transform', `translate(${x} ${st.y + 6 * Math.sin(t * 6 + st.y)})`);
      }
    },
    sky: high,
    lift(which) {
      for (const i of which) {
        lifted.add(i);
        if (high[i]) high[i].visible = false;
      }
    },
    remove() {
      group.removeFromParent();
      svg.remove();
    },
  };
}

/** The look of the end's clouds: white tops, lilac undersides (the title's). */
export const CLOUD_TONES = { light: '#ffffff', mid: '#f8f5fb', dark: '#c4b9d8' } as const;


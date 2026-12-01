// The heart on the door of the house while sheep are in it: a plump one, pale until a lamb is under
// way, then filling from its tip up as that comes on (./house.ts fill). It pops out of the door with
// the first sheep in, and is gone with the bang. Drawn with the same ramp as the house.
import { BufferAttribute, BufferGeometry, Color, ExtrudeGeometry, Group, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { addToScene } from '../props/add';
import { smoothedNormals } from '../props/level1-clay';
import { heartShape } from '../props/level1-models';
import { createToon, PLAIN_LOOK } from '../props/toon';

export interface HouseHeart {
  readonly group: Group;
  /** How full (0 .. 1), how far it shines besides its own colour (0 .. 1), and the seconds its surface rocks with. */
  set(fill: number, shine: number, time: number): void;
}

// ASCII only (tests/glsl-ascii.test.ts).
const VERTEX_PARS = /* glsl */ `
varying vec2 vHeartAt;
`;
const VERTEX_MAIN = /* glsl */ `
#include <begin_vertex>
vHeartAt = position.xy;
`;
const FRAGMENT_PARS = /* glsl */ `
varying vec2 vHeartAt;
uniform vec3 uHeart[3];     // the filled part: sunny, middle, shade
uniform vec3 uHeartTop;     // the line its surface is drawn with
uniform vec3 uHeartFill;    // how full, how far it shines, seconds
`;
const RAMP = 'mix(mix(uToonDark, uToonMid, tnA), uToonLight, tnB)';
/** How high up the heart (its own frame, the tip at -0.46) the surface is, a little wave on it; nothing below the tip, all of it when full. */
const FILLED = /* glsl */ `
float hhWave = 0.02 * sin(vHeartAt.x * 11.0 + uHeartFill.z * 5.0) * smoothstep(0.0, 0.06, uHeartFill.x) * (1.0 - smoothstep(0.94, 1.0, uHeartFill.x));
float hhTop = mix(-0.47, 0.5, uHeartFill.x) + hhWave;
float hhIn = 1.0 - smoothstep(hhTop - 0.008, hhTop + 0.008, vHeartAt.y);
float hhLine = hhIn * smoothstep(hhTop - 0.075, hhTop - 0.055, vHeartAt.y) * (1.0 - smoothstep(0.97, 1.0, uHeartFill.x));
vec3 hhFull = mix(mix(uHeart[2], uHeart[1], tnA), uHeart[0], tnB);
hhFull = mix(hhFull, uHeartTop, 0.55 * hhLine + 0.2 * uHeartFill.y);
`;

/** A heart `thick` deep with round edges, its back at z = 0. */
function plump(thick: number, round: number): BufferGeometry {
  const raw = new ExtrudeGeometry(heartShape(), { depth: Math.max(0.001, thick - round), curveSegments: 14, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 5 });
  const p = raw.getAttribute('position') as BufferAttribute;
  const positions = new Float32Array(p.array);
  const index = Uint32Array.from({ length: p.count }, (_, i) => i);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(smoothedNormals(positions, index), 3));
  g.setIndex(new BufferAttribute(index, 1));
  raw.dispose();
  return g;
}

export function buildHouseHeart(tune: Tune, parent: Object3D): HouseHeart {
  const group = new Group();
  parent.add(group);
  const rimToon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff', rampShift: 0.15 });
  const rim = new Mesh(plump(0.12, 0.05), rimToon.material);
  rim.scale.set(1.26, 1.26, 1);
  rim.position.y = -0.005;
  addToScene(group, rim, { cast: false });
  const toon = createToon(tune, { ...PLAIN_LOOK, light: '#ffffff', mid: '#ffffff', dark: '#ffffff', rampShift: 0.1 });
  const heart = { value: [new Color(), new Color(), new Color()] };
  const top = { value: new Color() };
  const fill = { value: new Color(0, 0, 0) };
  const before = toon.material.onBeforeCompile.bind(toon.material);
  toon.material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, { uHeart: heart, uHeartTop: top, uHeartFill: fill });
    const line = `gl_FragColor = vec4(${RAMP}, 1.0);`;
    if (!shader.vertexShader.includes('#include <begin_vertex>') || !shader.fragmentShader.includes(line)) throw new Error('house heart: the toon shader is not as it was');
    shader.vertexShader = VERTEX_PARS + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_MAIN);
    shader.fragmentShader = FRAGMENT_PARS + shader.fragmentShader.replace(line, `${FILLED}\ngl_FragColor = vec4(mix(${RAMP}, hhFull, hhIn), 1.0);`);
  };
  const key = toon.material.customProgramCacheKey.bind(toon.material);
  toon.material.customProgramCacheKey = () => `${key()}-house-heart`;
  const front = new Mesh(plump(0.26, 0.15), toon.material);
  front.position.z = 0.05;
  addToScene(group, front, { cast: false });
  const dress = (): void => {
    const get = tune.get.bind(tune);
    rimToon.set({ light: get('stations.doorHeartRim'), mid: get('stations.doorHeartRim'), dark: get('stations.doorHeartRimShade') });
    toon.set({ light: get('stations.doorHeartPale'), mid: get('stations.doorHeartPale'), dark: get('stations.doorHeartPaleShade') });
    heart.value[0].set(get('stations.doorHeart'));
    heart.value[1].set(get('stations.doorHeart'));
    heart.value[2].set(get('stations.doorHeartShade'));
    top.value.set(get('stations.doorHeartTop'));
  };
  dress();
  tune.onChange((path) => {
    if (path.startsWith('stations.doorHeart')) dress();
  });
  return {
    group,
    set(full, shine, time) {
      fill.value.setRGB(full, shine, time % 100);
    },
  };
}

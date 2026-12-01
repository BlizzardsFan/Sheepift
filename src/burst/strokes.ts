// Strokes of air: soft white brush strokes low over the meadow that run with the wind, curl up a
// little and thin out. One instanced quad, made the first time there is one.
import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';

const MOST = 48;

// GLSL: ASCII only.
const vertex = /* glsl */ `
attribute vec4 aStroke;   // opacity, how far along its life, bend, width (m)
varying vec2 vAt;
varying vec2 vLook;
void main() {
  vAt = uv;
  vLook = aStroke.xy;
  // along x: from its tail to its head; bent to one side, its head curling up
  vec4 mid = instanceMatrix * vec4(position.x, 0.0, 0.0, 1.0);
  vec3 along = normalize(instanceMatrix[0].xyz);
  float u = position.x + 0.5;
  mid.xyz += vec3(-along.z, 0.0, along.x) * aStroke.z * (u * u - 0.35);
  mid.y += 0.5 * smoothstep(0.55, 1.0, u) * u;
  vec4 mv = modelViewMatrix * mid;
  vec3 way = (viewMatrix * vec4(along, 0.0)).xyz;
  vec2 side = normalize(vec2(-way.y, way.x) + vec2(1e-5, 0.0));
  mv.xy += side * position.y * aStroke.w;
  gl_Position = projectionMatrix * mv;
}
`;
const fragment = /* glsl */ `
varying vec2 vAt;
varying vec2 vLook;
void main() {
  // pointed at both ends, drawn on from the tail and wiped off after it
  float u = vAt.x;
  float body = sin(3.14159 * pow(u, 0.7));
  float on = smoothstep(u - 0.12, u + 0.02, vLook.y * 2.2) * smoothstep(0.0, 0.25, u - (vLook.y * 1.8 - 0.9) );
  float a = (1.0 - smoothstep(0.55 * body, body + 1e-3, abs(vAt.y - 0.5) * 2.0)) * on * vLook.x;
  if (a < 0.004) discard;
  gl_FragColor = vec4(1.0, 0.99, 0.96, a);
  #include <colorspace_fragment>
}
`;

interface Stroke {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  long: number;
  life: number;
  bend: number;
  age: number;
}

export interface Strokes {
  prepare(): void;
  add(x: number, y: number, z: number, dx: number, dz: number, speed: number, long: number, life: number, bend: number): void;
  step(dt: number): void;
}

export function buildStrokes(ctx: Ctx, wide: () => number): Strokes {
  const list: Stroke[] = [];
  let mesh: InstancedMesh | null = null;
  let look: InstancedBufferAttribute | null = null;
  const build = (): void => {
    if (mesh) return;
    const quad = new PlaneGeometry(1, 1, 14, 1);
    look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    look.setUsage(DynamicDrawUsage);
    quad.setAttribute('aStroke', look);
    mesh = new InstancedMesh(quad, new ShaderMaterial({ name: 'burst-strokes', vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: DoubleSide }), MOST);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.name = 'burst-strokes';
    addToScene(ctx.scene, mesh, { cast: false });
  };
  const m4 = new Matrix4();
  const ax = new Vector3();
  const ay = new Vector3(0, 1, 0);
  const az = new Vector3();
  return {
    prepare: build,
    add(x, y, z, dx, dz, speed, long, life, bend) {
      build();
      if (list.length >= MOST) list.shift();
      list.push({ x, y, z, dx, dz, speed, long, life, bend, age: 0 });
    },
    step(dt) {
      if (!mesh || !look) return;
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.age += dt;
        if (s.age >= s.life) {
          list.splice(i, 1);
          continue;
        }
        s.x += s.dx * s.speed * dt;
        s.z += s.dz * s.speed * dt;
        const u = s.age / s.life;
        ax.set(s.dx * s.long, 0, s.dz * s.long);
        az.set(-s.dz, 0, s.dx);
        m4.makeBasis(ax, ay, az).setPosition(s.x, s.y, s.z);
        mesh.setMatrixAt(n, m4);
        look.setXYZW(n, 0.75 * Math.min(1, 4 * u, 3 * (1 - u)), u, s.bend * 1.2, wide());
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      look.needsUpdate = true;
    },
  };
}

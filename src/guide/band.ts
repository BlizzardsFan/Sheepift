// A pale band lying on the grass round a loop, as if the edge of that patch swelled up: the
// "this bit of grass" beckon. One flat quad on the ground; the shader draws the band.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import type { Scene } from 'three';

const vertex = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// uBand: radius (m), half width (m), opacity, unevenness (share of the radius); uFill: opacity of the inside
const fragment = /* glsl */ `
uniform vec4 uBand;
uniform vec3 uColor;
uniform float uFill;
varying vec2 vP;
void main() {
  float a = atan(vP.y, vP.x);
  float r = uBand.x * (1.0 + uBand.w * sin(3.0 * a + 0.7) + uBand.w * 0.5 * sin(5.0 * a + 2.1));
  float d = abs(length(vP) - r) / max(uBand.y, 1e-4);
  // soft on both sides, a little brighter towards the inside
  float k = 1.0 - smoothstep(0.35, 1.0, d);
  k *= 0.75 + 0.25 * step(length(vP), r);
  // uFill: the inside washed pale too, softly up to the line
  float inside = 1.0 - smoothstep(r - uBand.y, r, length(vP));
  gl_FragColor = vec4(uColor, max(uBand.z * k, uFill * inside));
}
`;

export interface Band {
  mesh: Mesh;
  show(x: number, z: number, radius: number, halfWidth: number, opacity: number, wobble: number, color: string, fill?: number): void;
  hide(): void;
}

/** Height above the ground, metres: just over the line the cutting draws, under the sheep. */
const LIFT = 0.035;

export function buildBand(scene: Scene): Band {
  const size = 16;
  const geometry = new PlaneGeometry(size, size);
  const uniforms = { uBand: { value: new Vector4(1, 0.2, 0, 0) }, uColor: { value: new Color() }, uFill: { value: 0 } };
  const material = new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false, depthTest: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'guide band';
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 21;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    show(x, z, radius, halfWidth, opacity, wobble, color, fill = 0) {
      mesh.visible = opacity > 0 || fill > 0;
      uniforms.uFill.value = fill;
      mesh.position.set(x, LIFT, z);
      // the plane's +y is the ground's -z, so the angle in the shader is the one loopAt uses
      uniforms.uBand.value.set(radius, halfWidth, opacity, wobble);
      uniforms.uColor.value.set(color);
    },
    hide() {
      mesh.visible = false;
    },
  };
}

// A piece of grass that is not really there: the loop's shape filled with the grass colour and
// a rim of soil, lifted off the ground, with its soft shadow left on the ground. Drawn by the
// hint only (the grass under it is untouched).
const pieceFragment = /* glsl */ `
uniform vec4 uShape;
uniform vec3 uColor;
uniform vec3 uRim;
uniform float uEdge;
varying vec2 vP;
void main() {
  float a = atan(vP.y, vP.x);
  float r = uShape.x * (1.0 + uShape.w * sin(3.0 * a + 0.7) + uShape.w * 0.5 * sin(5.0 * a + 2.1));
  float d = length(vP) - r;
  float inside = 1.0 - smoothstep(-uShape.y, uShape.y, d);
  vec3 col = mix(uColor, uRim, smoothstep(-uEdge - uShape.y, -uEdge + uShape.y, d));
  gl_FragColor = vec4(col, uShape.z * inside);
}
`;

export interface GhostPiece {
  /** Middle, radius and unevenness of the loop; lift (m), turn (rad), size (1 = as drawn), opacity. */
  show(x: number, z: number, radius: number, wobble: number, lift: number, turn: number, size: number, opacity: number): void;
  setColors(grass: string, rim: string, shadow: string): void;
  hide(): void;
}

export function buildGhostPiece(scene: Scene): GhostPiece {
  const geometry = new PlaneGeometry(16, 16);
  const make = (name: string, order: number) => {
    const uniforms = { uShape: { value: new Vector4(1, 0.02, 0, 0) }, uColor: { value: new Color() }, uRim: { value: new Color() }, uEdge: { value: 0 } };
    const material = new ShaderMaterial({ vertexShader: vertex, fragmentShader: pieceFragment, uniforms, transparent: true, depthWrite: false, depthTest: false });
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, uniforms };
  };
  const shadow = make('guide piece shadow', 21.5);
  const piece = make('guide piece', 23);
  return {
    setColors(grass, rim, shade) {
      piece.uniforms.uColor.value.set(grass);
      piece.uniforms.uRim.value.set(rim);
      shadow.uniforms.uColor.value.set(shade);
      shadow.uniforms.uRim.value.set(shade);
    },
    show(x, z, radius, wobble, lift, turn, size, opacity) {
      const on = opacity > 0.001;
      piece.mesh.visible = shadow.mesh.visible = on;
      if (!on) return;
      piece.mesh.position.set(x, LIFT + lift, z);
      piece.mesh.rotation.z = turn;
      piece.mesh.scale.setScalar(size);
      piece.uniforms.uShape.value.set(radius, 0.03, opacity, wobble);
      piece.uniforms.uEdge.value = 0.09;
      // the shadow stays on the ground, softer and fainter the higher the piece goes
      shadow.mesh.position.set(x + lift * 0.3, LIFT, z + lift * 0.45);
      shadow.mesh.rotation.z = turn;
      shadow.mesh.scale.setScalar(size * (1 + lift * 0.05));
      shadow.uniforms.uShape.value.set(radius, 0.06 + lift * 0.12, opacity * 0.6 * Math.min(1, lift / 0.15), wobble);
    },
    hide() {
      piece.mesh.visible = shadow.mesh.visible = false;
    },
  };
}

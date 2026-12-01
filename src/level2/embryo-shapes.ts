// The shapes of what is seen in a cloning machine's capsule (./embryo.ts says where each is and
// how big), and where to lay them. Each shape is in a frame of ones: the body and the head a ball
// 1 across round the origin; the ears and eyes, and the tuft of wool on the head, round a head 1
// across; the four legs under a body 1 across and 1 long, hanging 1 down from y = 0. The lamb's
// outline is the same shapes a little bigger, in the stuff the bubbles in the liquid are made of.
import { Color, CylinderGeometry, Matrix4, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EmbryoPose, Piece } from './embryo';

export interface EmbryoShapes {
  /** A ball: the body, the head. */
  ball: BufferGeometry;
  /** The ears and the eyes, about a head 1 across (+z its nose), and the tuft of wool on top of it. */
  face: BufferGeometry;
  tuft: BufferGeometry;
  legs: BufferGeometry;
}

export function embryoShapes(): EmbryoShapes {
  const ball = new SphereGeometry(0.5, 20, 14);
  const bits: BufferGeometry[] = [];
  // the ears: flat ovals out to the sides, behind the eyes, drooping a little
  for (const s of [-1, 1]) bits.push(new SphereGeometry(0.5, 10, 8).scale(0.44, 0.14, 0.26).rotateZ(s * -0.35).translate(s * 0.58, 0.06, -0.12));
  // the eyes: on the sides of the head, towards the nose
  for (const s of [-1, 1]) bits.push(new SphereGeometry(0.1, 8, 6).translate(s * 0.37, 0.12, 0.26));
  const face = mergeGeometries(bits);
  for (const g of bits) g.dispose();
  const tuft = new SphereGeometry(0.5, 12, 8).scale(0.8, 0.5, 0.72).translate(0, 0.3, -0.14);
  const posts: BufferGeometry[] = [];
  for (const x of [-0.24, 0.24]) for (const z of [-0.27, 0.27]) posts.push(new CylinderGeometry(0.11, 0.11, 1, 8).translate(x, -0.5, z));
  const legs = mergeGeometries(posts);
  for (const g of posts) g.dispose();
  return { ball, face, tuft, legs };
}

const bubbleVertex = /* glsl */ `
varying vec3 vBubbleNormal;
varying vec3 vBubbleEye;
void main() {
  mat4 world = modelMatrix;
  #ifdef USE_INSTANCING
  world = world * instanceMatrix;
  #endif
  vec4 seen = viewMatrix * world * vec4(position, 1.0);
  vBubbleNormal = normalize(mat3(viewMatrix * world) * normal);
  vBubbleEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-seen.xyz);
  gl_Position = projectionMatrix * seen;
}
`;
const bubbleFragment = /* glsl */ `
uniform vec3 uBubbleColour;
uniform vec3 uBubbleLook;
varying vec3 vBubbleNormal;
varying vec3 vBubbleEye;
void main() {
  float facing = abs(dot(normalize(vBubbleNormal), normalize(vBubbleEye)));
  float edge = pow(1.0 - facing, uBubbleLook.z);
  gl_FragColor = vec4(uBubbleColour, mix(uBubbleLook.x, uBubbleLook.y, edge));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A bubble in the liquid, and the lamb's outline: unlit, thin in its middle (`fill` solid) and more solid towards its rim (`rim`; `sharp`: how near the rim that begins). */
export function bubbleMaterial(): { material: ShaderMaterial; set(look: { colour: string; fill: number; rim: number; sharp: number }): void } {
  const uniforms = { uBubbleColour: { value: new Color('#ffffff') }, uBubbleLook: { value: new Vector3(0.2, 0.8, 2) } };
  const material = new ShaderMaterial({ vertexShader: bubbleVertex, fragmentShader: bubbleFragment, uniforms, transparent: true, depthWrite: false });
  return {
    material,
    set(look) {
      uniforms.uBubbleColour.value.set(look.colour);
      uniforms.uBubbleLook.value.set(look.fill, look.rim, Math.max(0.1, look.sharp));
    },
  };
}

const UP = new Vector3(0, 1, 0);
const piece = (p: Piece, grow = 1): Matrix4 => new Matrix4().makeTranslation(0, p.y, p.z).multiply(new Matrix4().makeScale(p.sx * grow, p.sy * grow, p.sz * grow));

/**
 * Where its parts go: `floor` is the middle of the capsule's floor (in the machine's own frame, +z
 * the way out), `grow` its size for a moment or for its outline (1: as it is).
 */
export function embryoMatrices(pose: EmbryoPose, floor: Matrix4, grow = 1): { body: Matrix4; head: Matrix4; face: Matrix4; legs: Matrix4 } {
  // (the ears, the eyes and the tuft share `face`)
  const turned = floor.clone().multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(UP, pose.turn)));
  return {
    body: turned.clone().multiply(piece(pose.body, grow)),
    head: turned.clone().multiply(piece(pose.head, grow)),
    face: turned.clone().multiply(piece(pose.head, grow * pose.face)),
    legs: turned.clone().multiply(new Matrix4().makeTranslation(0, pose.legs.y, pose.legs.z)).multiply(new Matrix4().makeScale(pose.legs.sx * grow, pose.legs.long, pose.legs.sz * grow)),
  };
}

// The third thing to learn, in the first level: take hold of a woolly sheep and carry it to the
// stand. A paper hand comes down on a full sheep, lifts a paper one off it, carries it over in an
// arc and lets go over the stand, where it is pressed flat and fades. Over and over until the
// player has done it once (src/guide/index.ts).
import { DoubleSide } from 'three';
import type { Vector4 } from 'three';
import type { Ctx } from '../main';
import { createPictures, makePart, shadeUnder } from '../shop/paper';
import { createScreenLayer } from '../shop/screen';
import { smooth, span } from './logic';

export interface DragTiming {
  /** Seconds: the hand comes down, shuts, carries it over, lets go, rests. */
  reach: number;
  grip: number;
  carry: number;
  letGo: number;
  rest: number;
}

export interface DragPose {
  /** The hand: how far along its way from the sheep to the stand (0 .. 1), up off the straight line (0 .. 1), open or shut, shown how much. */
  along: number;
  up: number;
  shut: boolean;
  hand: number;
  /** The paper sheep: shown how much, pressed (below 0) or stretched, how far it has come down from the hand (0 .. 1). */
  sheep: number;
  squash: number;
  fall: number;
  /** Seconds since it was gripped, or -1: the sheep under the hand pops. */
  gripped: number;
}

/** The demonstration `t` seconds in. */
export function dragPose(t: number, d: DragTiming): DragPose {
  const tGrip = t - d.reach;
  const tCarry = tGrip - d.grip;
  const tLet = tCarry - d.carry;
  const p: DragPose = { along: 0, up: 0, shut: false, hand: 1, sheep: 0, squash: 0, fall: 0, gripped: -1 };
  if (tGrip < 0) {
    p.hand = smooth(t / (d.reach * 0.7));
    p.up = 0.35 * (1 - smooth(t / d.reach));
    return p;
  }
  p.gripped = tGrip;
  if (tCarry < 0) {
    p.shut = true;
    p.sheep = smooth(tGrip / d.grip);
    p.squash = 0.1 * Math.sin(Math.PI * span(tGrip, 0, d.grip));
    return p;
  }
  if (tLet < 0) {
    p.shut = true;
    p.sheep = 1;
    const u = span(tCarry, 0, d.carry);
    p.along = smooth(smooth(u) * 0.7 + u * 0.3);
    p.up = Math.sin(Math.PI * Math.min(1, u * 1.04)) ** 0.8;
    p.squash = 0.12 * Math.sin(Math.PI * Math.min(1, u * 5));
    return p;
  }
  p.along = 1;
  p.fall = Math.min(1, (tLet / (d.letGo * 0.4)) ** 2);
  const land = tLet - d.letGo * 0.4;
  p.squash = land < 0 ? 0.1 * p.fall : -0.3 * Math.exp(-9 * land) * Math.cos(24 * land);
  p.sheep = 1 - smooth(span(land, d.letGo * 0.9, d.letGo * 1.6));
  p.hand = 1 - smooth(span(tLet, d.letGo * 0.5, d.letGo * 1.6));
  p.up = 0.22 * smooth(tLet / d.letGo);
  return p;
}

/** Seconds of one round. */
export function dragRound(d: DragTiming): number {
  return d.reach + d.grip + d.carry + d.letGo * 2 + d.rest;
}

export interface GhostSheep {
  /** Its middle on the window, CSS px; its size across; facing the way it is carried. */
  show(x: number, y: number, size: number, squash: number, turn: number, opacity: number, left: boolean): void;
  hide(): void;
}

/** A paper sheep held up in front of the picture (the shop's picture of one). */
export function buildGhostSheep(ctx: Ctx): GhostSheep {
  const layer = createScreenLayer('guide-sheep');
  ctx.scene.add(layer.root);
  const pictures = createPictures(ctx.renderer, () => {
    if (ctx.time.paused) ctx.time.step(0);
  });
  const map = pictures.load('ui/shop/sheep-full.webp');
  const shade = makePart('guide-sheep-shade', map, 29.4, true);
  const part = makePart('guide-sheep', map, 29.5);
  // (turned round to face the way it is carried)
  part.material.side = shade.material.side = DoubleSide;
  layer.root.add(shade, part);
  layer.root.visible = false;
  return {
    show(x, y, size, squash, turn, opacity, left) {
      const canvas = ctx.renderer.domElement;
      layer.root.visible = pictures.ready && opacity > 0.01;
      layer.place(ctx.camera, canvas.clientWidth || 1, canvas.clientHeight || 1, ctx.camera.near + 0.3);
      const at = layer.at(x, y);
      const tall = 1 + squash;
      part.position.set(at.x, at.y + size * 0.3 * (tall - 1), 0);
      part.rotation.z = turn;
      part.scale.set(((left ? -1 : 1) * size) / Math.sqrt(tall), size * tall, 1);
      part.material.uniforms.uOpacity.value = opacity;
      shadeUnder(shade, part, 4, -7);
      (shade.material.uniforms.uFlat.value as Vector4).set(0.16, 0.1, 0.22, 1);
      shade.material.uniforms.uBlur.value = 2;
      shade.material.uniforms.uOpacity.value = 0.3 * opacity;
    },
    hide() {
      layer.root.visible = false;
    },
  };
}

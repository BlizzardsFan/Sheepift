// The rubber-stamp look of the cards and the counters: one ink, shapes stamped on a paper ticket
// with a thin stamped frame and a thick ink edge at its bottom right, as the title's buttons. Which
// look is on, each level's own colour, the colours of a card in each of its states. Plain numbers
// and strings (tests/stamp-look.test.ts).
//
//   ?variant=ui=stamp   (default) the stamped cards and counters
//   ?variant=ui=old     the cards and counters as they were before
//   ?variant=maxcard=max    (default) a card at its top level: every dot lit, a hollow strip with "max"
//   ?variant=maxcard=stamp  a card at its top level keeps the stamp of its last purchase on it
import type { Tune } from '../config/tune';
import type { LevelId } from '../levels/rules';
import { parseVariants } from '../world/variant';

export type UiLook = 'stamp' | 'old';
export type MaxCard = 'max' | 'stamp';

/** ?variant=ui=... (pure). */
export function uiLook(search: string = typeof window !== 'undefined' ? window.location.search : ''): UiLook {
  return parseVariants(search).ui === 'old' ? 'old' : 'stamp';
}

/** True where the stamped look is on. */
export function stampOn(search?: string): boolean {
  return uiLook(search) === 'stamp';
}

/** ?variant=nobuy=shake|none (pure): a card pressed without enough for it shakes its head and its price flashes (shake, the default), or only turns as before (none). */
export function nobuyShake(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  return parseVariants(search).nobuy !== 'none';
}

/** ?variant=maxcard=... (pure). */
export function maxCard(search: string = typeof window !== 'undefined' ? window.location.search : ''): MaxCard {
  return parseVariants(search).maxcard === 'stamp' ? 'stamp' : 'max';
}

/** Each level's own colour (price strips, the edge round a card under the pointer, arrows, hearts). */
export function accentOf(tune: Tune, level: LevelId): string {
  if (level === 'level2') return tune.get('stampui.accent2');
  if (level === 'level3') return tune.get('stampui.accent3');
  return tune.get('stampui.accent1');
}

/** '#rrggbb' -> [r, g, b] in 0..1. */
export function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** [r, g, b] in 0..1 -> '#rrggbb'. */
export function hexOf([r, g, b]: readonly number[]): string {
  const c = (v: number): string =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** `a` moved `t` of the way to `b` (both '#rrggbb'). */
export function mixHex(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return hexOf(x.map((v, i) => v + (y[i] - v) * t));
}

/** Its lightness, 0..1 (0.2126 R + 0.7152 G + 0.0722 B on the 0..1 values as they are written). */
export function lightness(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** What is written on a strip of this colour: the ink on a light one, the paper's colour on a dark one. */
export function inkOn(strip: string, ink: string, paper: string, limit: number): string {
  return lightness(strip) > limit ? ink : paper;
}

/** 'rgba(r, g, b, a)' of a '#rrggbb'. */
export function rgba(hex: string, a: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/** A card's five states. `short`: there is not enough to pay for it; `max`: nothing more to buy. */
export type StampState = 'ready' | 'hover' | 'down' | 'short' | 'max';

/** Where a card's face is moved, its thick edge, its shadow, in one state (counter pixels; y down). */
export interface StatePlace {
  faceX: number;
  faceY: number;
  edgeX: number;
  edgeY: number;
  shadowX: number;
  shadowY: number;
  shadowBlur: number;
  shadow: number;
}

/** The numbers of one state, from tune stampui.<state>FaceX ... */
export function statePlace(tune: Tune, s: StampState): StatePlace {
  const k = (name: string): number => tune.get(`stampui.${s}${name}` as 'stampui.readyFaceX') as number;
  return { faceX: k('FaceX'), faceY: k('FaceY'), edgeX: k('EdgeX'), edgeY: k('EdgeY'), shadowX: k('ShadowX'), shadowY: k('ShadowY'), shadowBlur: k('ShadowBlur'), shadow: k('Shadow') };
}

/** `a` moved `t` of the way to `b`, every number. */
export function mixPlace(a: StatePlace, b: StatePlace, t: number, out: StatePlace = { ...a }): StatePlace {
  for (const key of Object.keys(a) as (keyof StatePlace)[]) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

/**
 * Which of the five a card shows: bought out first, then whether it can be paid for (one that cannot
 * does not lift under the pointer: it is not something to press), then held down, then under the pointer.
 */
export function stateOf(o: { max: boolean; ready: boolean; hover: boolean; down: boolean }): StampState {
  if (o.max) return 'max';
  if (!o.ready) return 'short';
  if (o.down && o.hover) return 'down';
  return o.hover ? 'hover' : 'ready';
}

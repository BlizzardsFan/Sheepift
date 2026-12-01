// A store holding the lines up shows it without words: a paper bubble over that store, its tail
// pointing down at it. A store is shut once it fills and stays shut till the next truck of its kind
// stands at its bay, and while one is shut no line moves on. So the bubble does not say "full": it
// says "waiting for the truck" (the truck faded, a clock, dots). It pops up when the store starts to
// hold the lines with no truck of its kind in by its gate (nor one still drawn at its bay, its last
// things on their way up the loading belt), stands still, and shrinks away (no pop) as one comes in by
// the gate. (The "here it comes" picture, the truck in full colour with speed lines
// and an arrow down, is drawn only for ?variant=l3full=steady|old: see FullLook.)
import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector2, Vector3 } from 'three';
import type { Ctx } from '../../main';
import { backOut, shake } from '../../hud/juice';
import { counterScale } from '../../hud/layout';
import { makePart } from '../../shop/paper';
import type { Part } from '../../shop/paper';
import { createScreenLayer } from '../../shop/screen';
import type { Level3State, TruckName } from '../api';
import { routeLength } from '../layout';
import { truckDrawnAtBay } from '../bay-drawn';
import type { Level3Layout, Pt } from '../layout';
import { wallCrossing } from '../scene/yard';
import { drawFullIcon, iconCanvas } from './icons';
import { sceneSound } from '../../audio/ui';

const KINDS = ['wool', 'cans'] as const;
type Kind = (typeof KINDS)[number];
type Mood = 'wait' | 'come';

/** Where the bubble's tail ends, in its 100 x 100 picture: down at the bottom left, under its body. */
export const TAIL = { x: 22, y: 94 } as const;

/** The bubble: cream paper, a dark rim, a tail at the bottom left slanting down at the store; the picture in it. */
function drawBubble(kind: Kind, mood: Mood, paper: string, rim: string): HTMLCanvasElement {
  const inside = drawFullIcon(kind, mood);
  return iconCanvas((g) => {
    g.beginPath();
    g.moveTo(14, 8);
    g.arcTo(92, 8, 92, 78, 12);
    g.arcTo(92, 78, 8, 78, 12);
    g.lineTo(40, 78);
    g.lineTo(TAIL.x, TAIL.y);
    g.lineTo(26, 78);
    g.arcTo(8, 78, 8, 8, 12);
    g.arcTo(8, 8, 92, 8, 12);
    g.closePath();
    g.fillStyle = paper;
    g.fill();
    g.strokeStyle = rim;
    g.lineWidth = 3;
    g.stroke();
    g.drawImage(inside, 14, 10, 72, 66);
  });
}

/** How far along a route (metres) it first crosses the wall round the middle (half size hx by hz); the route's length if it never does. */
export function gateAlong(route: readonly Pt[], hx: number, hz: number): number {
  let s = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const p = wallCrossing(a, b, hx, hz);
    if (p) return s + Math.hypot(p.x - a.x, p.z - a.z);
    s += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return routeLength(route);
}

/**
 * What a store's bubble says now: nothing while the lines do not stand for it; 'come' while it is shut and a truck of
 * its kind has come in past its gate (`gate`: metres along the route) on its way to the bay; else 'wait'.
 */
export function bubbleMood(s: Pick<Level3State, 'stores' | 'trucks'>, kind: TruckName, gate: number): Mood | null {
  if (!s.stores[kind].holds) return null;
  const coming = s.trucks.some((t) => t.kind === kind && (t.phase === 'coming' || t.phase === 'queued' || t.phase === 'loading') && t.s >= gate);
  return coming ? 'come' : 'wait';
}

/**
 * How a bubble shows (?variant=l3full=wait|steady|old). wait: only while its store waits for a truck
 * (none in by its gate yet): it pops up, stands still, and goes (shrinking, no pop) as the truck comes
 * in by the gate; the "here it comes" picture is not shown. steady: it shows the whole time the store
 * holds the lines, still, its picture changing to "here it comes" once the truck is in. old: as
 * steady, but bobbing and swaying and popping again as its picture changes.
 */
export type FullLook = 'wait' | 'steady' | 'old';

/** What ?variant=l3full=wait|steady|old asks for; wait when it says nothing. */
export function fullVariant(search: string): FullLook {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3full' && (setting === 'wait' || setting === 'steady' || setting === 'old')) return setting;
    }
  }
  return 'wait';
}

/** One bubble as it goes: how far up (0 .. 1), seconds since it came up, since its picture changed, what it says. */
export interface BubbleMotion {
  shown: number;
  since: number;
  changed: number;
  mood: Mood;
  /** Seconds its store has waited for a truck (wait: it comes up once that is fullDelay). */
  waited?: number;
}

/** Its numbers (tune level3hud.*), in pixels at scale 1. */
export interface BubbleTune {
  fullIn: number;
  fullOut: number;
  fullDelay?: number;
  fullBob: number;
  fullBobBy: number;
  fullComeBob: number;
  popTime: number;
  popTurn: number;
  popSwell: number;
}

/** Where a bubble is drawn this frame: its size (1: full), turned, and lifted (pixels). */
export interface BubblePose {
  size: number;
  turn: number;
  bob: number;
  /** Its picture changed this frame. */
  swap: boolean;
}

/**
 * One frame of a bubble: it pops up (growing with an overshoot) when its store starts to hold the
 * lines and drops away when it stops. wait: it shows only while no truck is in by the gate (`mood`
 * 'wait'), that pop is all, and once up it stands still. steady: also while the truck is in; once up it stands still, also while
 * what it says goes back and forth between "waiting" and "here it comes" with each truck (only its
 * picture changes). old: it bobs and sways while up, bobs quicker once the truck is in, and pops again
 * each time its picture changes.
 */
export function stepBubble(b: BubbleMotion, mood: Mood | null, dt: number, look: FullLook, n: BubbleTune, scale: number, pop: { turn: number; scale: number } = { turn: 0, scale: 1 }): BubblePose {
  // (wait: what shows is only "waiting for the truck"; once it is in by its gate the bubble goes)
  if (look === 'wait' && mood === 'come') mood = null;
  // (wait: only once it has waited fullDelay s, and then till the truck is in: no flash up and away)
  b.waited = mood ? (b.waited ?? 0) + dt : 0;
  const want = mood && (look !== 'wait' || b.shown > 0 || b.waited >= (n.fullDelay ?? 0) - 1e-9) ? 1 : 0;
  let swap = false;
  if (mood && mood !== b.mood) {
    // (old: it pops as it says something new; not when it first comes up)
    if (b.shown > 0) b.changed = 0;
    b.mood = mood;
    swap = true;
  }
  b.changed += dt;
  b.since = want === 1 && b.shown === 0 ? 0 : b.since + dt;
  // (once all the way up it stays there: it used to slip back a step every other frame and grow
  // again, a quick small throb for as long as it showed)
  b.shown = want > b.shown ? Math.min(1, b.shown + dt / n.fullIn) : want < b.shown ? Math.max(0, b.shown - dt / n.fullOut) : b.shown;
  if (dt === 0 && want === 1) b.shown = 1;
  const grow = want ? backOut(b.shown, 2.2) : b.shown;
  if (look !== 'old') return { size: grow, turn: 0, bob: 0, swap };
  // (waiting it bobs slowly; once the truck is in it bobs quicker, as if it cannot wait)
  const quick = b.mood === 'come' ? n.fullComeBob : 1;
  const bob = Math.sin(b.since * Math.PI * 2 * n.fullBob * quick) * n.fullBobBy * scale;
  shake(b.changed, n.popTime, n.popTurn * 1.6, n.popSwell * 1.6, pop);
  return { size: grow * pop.scale, turn: Math.sin(b.since * 2.1) * 0.04 + pop.turn, bob, swap };
}

/** What a bubble says, given what the rules have (bubbleMood) and whether a truck of its kind is drawn standing at its bay: never "waiting" next to one. */
export function shownMood(ruled: Mood | null, drawnAtBay: boolean): Mood | null {
  return ruled === 'wait' && drawnAtBay ? 'come' : ruled;
}

export interface FullBubbles {
  /** Which store's bubble shows now (most of the way up; the can store's first), or null. */
  readonly showing: Kind | null;
  /** What each store's bubble says now (null: none). */
  readonly moods: Record<Kind, Mood | null>;
}

export function buildFullBubbles(ctx: Ctx, state: () => Level3State, layout: Pick<Level3Layout, 'woolStore' | 'canStore' | 'routes'>): FullBubbles {
  const { scene, camera, renderer, tune, time } = ctx;
  const num = (k: string): number => tune.get(`level3hud.${k}` as 'level3hud.y') as number;
  const layer = createScreenLayer('level3-full');
  scene.add(layer.root);
  const str = (k: string): string => tune.get(`level3hud.${k}` as 'level3hud.ink') as unknown as string;
  const picture = (kind: Kind, mood: Mood): CanvasTexture => {
    const t = new CanvasTexture(drawBubble(kind, mood, str('fullPaper'), str('fullRim')));
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    return t;
  };
  const inset = (k: 'world.width' | 'world.depth'): number => tune.get(k) / 2 - tune.get('level3scene.wallInset');
  const bubbles = new Map<Kind, { part: Part; maps: Record<Mood, CanvasTexture>; shown: number; since: number; mood: Mood; changed: number }>();
  for (const kind of KINDS) {
    const maps = { wait: picture(kind, 'wait'), come: picture(kind, 'come') };
    const part = makePart(`level3-full-${kind}`, maps.wait, 13);
    part.visible = false;
    (part.material.uniforms.uDim.value as Vector2).set(0, 0);
    (part.material.uniforms.uVeil.value as Color).set(1, 1, 1);
    layer.root.add(part);
    bubbles.set(kind, { part, maps, shown: 0, since: 0, mood: 'wait', changed: Infinity });
  }
  const at = new Vector3();
  const pop = { turn: 0, scale: 1 };
  const look = typeof window === 'undefined' ? 'wait' : fullVariant(window.location.search);
  const bubbleTune = (): BubbleTune => ({ fullIn: num('fullIn'), fullOut: num('fullOut'), fullDelay: num('fullDelay'), fullBob: num('fullBob'), fullBobBy: num('fullBobBy'), fullComeBob: num('fullComeBob'), popTime: num('popTime'), popTurn: num('popTurn'), popSwell: num('popSwell') });
  let showing: Kind | null = null;
  const moods: Record<Kind, Mood | null> = { wool: null, cans: null };

  time.onTick((dt) => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));
    const scale = counterScale(viewW, viewH, num('size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
    const s = state();
    showing = null;
    for (const kind of KINDS) {
      const b = bubbles.get(kind)!;
      // (a truck still drawn at its bay, the rules' one sent off already, its last things on their way
      // up the loading belt: no "waiting for the truck" next to it, ../bay-drawn.ts)
      const ruled = bubbleMood(s, kind, gateAlong(layout.routes[kind], inset('world.width'), inset('world.depth')));
      const mood = shownMood(ruled, truckDrawnAtBay(kind));
      moods[kind] = mood;
      const was = b.shown;
      const pose = stepBubble(b, mood, dt, look, bubbleTune(), scale, pop);
      if (pose.swap) b.part.material.uniforms.uMap.value = b.maps[b.mood];
      if (was === 0 && b.shown > 0) sceneSound('l3-wait');
      if (was === 1 && b.shown < 1) sceneSound('l3-wait-off');
      b.part.visible = b.shown > 0;
      if (!b.part.visible) continue;
      if (b.shown > 0.5 && (showing === null || kind === 'cans')) showing = kind;
      const place = kind === 'wool' ? layout.woolStore : layout.canStore;
      at.set(place.x, num('fullHigh'), place.z).project(camera);
      const px = (at.x * 0.5 + 0.5) * viewW;
      const py = (0.5 - at.y * 0.5) * viewH;
      const bob = pose.bob;
      const size = num('full') * scale * pose.size;
      // (its tail's tip on the store, fullRight to the right of its middle: the bubble stands on it)
      const c = layer.at(px + num('fullRight') * scale + size * (0.5 - TAIL.x / 100), py - size * (TAIL.y / 100 - 0.5) + bob);
      b.part.position.set(c.x, c.y, 0);
      b.part.scale.set(size, size, 1);
      b.part.rotation.z = pose.turn;
      b.part.material.uniforms.uOpacity.value = Math.min(1, b.shown * 2);
      (b.part.material.uniforms.uPaper.value as Color).set(tune.get('paper.color'));
    }
  });

  return {
    get showing() {
      return showing;
    },
    get moods() {
      return { ...moods };
    },
  };
}

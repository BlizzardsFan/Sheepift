// The ending's way back to the title on the bare paper (?variant=endout=paper, ./out.ts), on the
// ending's own page.
//
// "Back to title" pressed: the sky's clouds that the title has too (the first SKY_SHARED of
// ./wind.ts) are cut out of the picture where they are and put over the page as pictures, each
// moved on by the browser as it was drifting; the tickets lift off (./tally.ts); then a sheet of the sky's
// own paper colour is faded in just in front of the camera, over the works and everything in
// them, fast at first and slower and slower: what is left in the end is the bare paper with those
// clouds on it.
//
// The title's page is opened (a whole new page: src/game/saving.ts backToTitle) while that fade
// is still under way, once the tickets are gone: building the title takes a second in which this
// page could only show the bare paper. The frame kept for it (src/render/hold.ts) is the picture
// as far faded as it is then, and the title's page goes on fading it to the paper from there
// (src/flow/title-paper.ts: a small picture of the bare paper goes over with the mark, for that).
// The clouds go over as one picture, cut out with a little of what is past the canvas's left and
// top edges, that the browser moves on by itself meanwhile (index.html, as the first level's
// cloud: src/trans1/cloud-carry.ts).
import { Box3, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Tune } from '../config/tune';
import { markTitlePaper } from '../flow/title-paper';
import type { PaperCloud } from '../flow/title-paper';
import type { GameTime } from '../main';
import { CLOUD_KEY } from '../trans1/cloud-carry';
import type { HeldCloud } from '../trans1/cloud-carry';
import { paperFaded, paperGoAfter } from './out';
import type { PaperOutNumbers } from './out';

export interface PaperOutDeps {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  time: GameTime;
  tune: Tune;
  /** The sky's clouds as the ending draws them (./wind.ts `sky`), and which of them the title has too. */
  sky: readonly Mesh[];
  shared: readonly number[];
  /** Take these out of the ending's own drawing (./wind.ts `lift`). */
  lift(which: readonly number[]): void;
  /** Where cloud `i` of the sky is at the ending's second `t`, in the world, and how big. */
  cloudAt(i: number, t: number): { x: number; y: number; z: number; size: number; turn: number };
  /** The second of their drift the sky's clouds are at, at the ending's second `t`. */
  driftAt(t: number): number;
}

export interface PaperOut {
  /**
   * Every frame from the press on, after the sky's clouds are placed: `s` s since the press, `t` the
   * ending's second. True once the title's page may be opened (it is time, ./out.ts paperGoAfter,
   * and what goes over with it is written out, or has been waited for long enough).
   */
  step(s: number, t: number, n: PaperOutNumbers): boolean;
  /** The page changes now: the title's page is told how it is come to. */
  commit(): void;
  /** `cutMs`: how long cutting the clouds out held the page up, ms (-1: not yet). */
  state(): { fade: number; lifted: number; stored: boolean; cutMs: number };
  remove(): void;
}

/**
 * How far before the camera the sheet is, in its near distances (the level's camera keeps its near
 * plane not far before the works: measured 31 m, the nearest of them at 68).
 */
const SHEET_NEAR = 1.2;
/** What is cut out with the clouds past the picture's left and top edges, CSS px: they drift in from there. */
const MARGIN = 28;
/** From the page being left to the title's page showing the carried clouds, s (measured: the frame kept and written out, the page gone, the next one up). */
const CHANGE_LAG = 0.3;
/** The carried clouds are not waited for longer than this after it is time to go, s. */
const STORE_WAIT = 0.8;
/** The picture of the bare paper that goes over to the title's page is this many px wide (the paper is smooth: it is drawn as wide as the page there). */
const PAPER_WIDE = 320;
/** A pixel this many levels off the bare sky is all cloud. */
const SOLID = 8;

/**
 * A cloud cut out of a picture (pure): `shot` has it over the sky, `sky` is the same picture
 * without it (both RGBA, the same size). Where the two are the same it is clear; where they are
 * SOLID levels apart or more it is the picture itself; between, it is as see-through as that, in
 * the colour that gives the picture back when laid over that sky.
 */
export function cutOut(shot: Uint8ClampedArray, sky: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(shot.length);
  for (let i = 0; i < shot.length; i += 4) {
    const d = Math.max(Math.abs(shot[i] - sky[i]), Math.abs(shot[i + 1] - sky[i + 1]), Math.abs(shot[i + 2] - sky[i + 2]));
    if (d === 0) continue;
    const a = Math.min(1, d / SOLID);
    for (let c = 0; c < 3; c++) out[i + c] = sky[i + c] + (shot[i + c] - sky[i + c]) / a;
    out[i + 3] = Math.round(a * 255);
  }
  return out;
}

export function buildPaperOut(deps: PaperOutDeps): PaperOut {
  const { renderer, scene, camera, time, tune, sky, shared } = deps;
  const canvas = renderer.domElement;
  const bg = scene.background instanceof Color ? scene.background : new Color(tune.get('paper.color'));

  // the sheet of paper before the camera (it is in the scene, so it is graded as the sky is)
  const sheetLook = new MeshBasicMaterial({ color: bg.clone(), transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide });
  const sheet = new Mesh(new PlaneGeometry(2, 2), sheetLook);
  sheet.name = 'ending-paper';
  sheet.frustumCulled = false;
  sheet.visible = false;
  scene.add(sheet);
  let fade = 0;
  let lifted: { at: number; clouds: PaperCloud[]; tau: number; rate: number; stored: boolean } | null = null;
  /** The game's clock when it was first time to go (-1: not yet). */
  let goAt = -1;
  /** The bare paper as this page draws it, small (a data URL; '' until the clouds are cut out). */
  let paperUrl = '';
  /** The last step's second since the press and its numbers. */
  let last: { s: number; n: PaperOutNumbers } | null = null;
  let lifting = false;
  let failed = false;
  let cutMs = -1;
  let pieces: HTMLElement[] = [];

  const fwd = new Vector3();
  const corner = new Vector3();
  const box = new Box3();

  const placeSheet = (): void => {
    const d = camera.near * SHEET_NEAR;
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * d * 1.1;
    camera.getWorldDirection(fwd);
    sheet.position.copy(camera.position).addScaledVector(fwd, d);
    sheet.quaternion.copy(camera.quaternion);
    sheet.scale.set(halfH * camera.aspect, halfH, 1);
    sheetLook.color.copy(bg);
    sheetLook.opacity = fade;
    sheet.visible = fade > 0;
  };

  /** Where a point of the world is on the page, CSS px. */
  const onPage = (x: number, y: number, z: number, r: DOMRect): { x: number; y: number } => {
    corner.set(x, y, z).project(camera);
    return { x: r.left + ((corner.x + 1) / 2) * r.width, y: r.top + ((1 - corner.y) / 2) * r.height };
  };

  interface Cut {
    i: number;
    /** Its box in the cut-out picture's own px (that picture's corner is MARGIN up and left of the canvas's). */
    x: number;
    y: number;
    w: number;
    h: number;
  }
  /**
   * One frame drawn without `others` and with or without the clouds `mine`, and each box of it
   * read back (only the boxes: reading the whole frame back four times
   * held the page up for a tenth of a second). `shift`: the picture moved so many canvas px right
   * and down, the boxes with it. Past the frame's edge there is nothing.
   */
  const snap = (mine: readonly Mesh[], clouds: boolean, shift: number, boxes: readonly Cut[], m: number, others: readonly Object3D[]): Uint8ClampedArray[] => {
    // (last of this frame's ticks: the ending has just placed and shown them, and shown again what
    // it shows every frame, as the sky's cloud the title has not)
    const off = time.onTick(() => {
      for (const c of mine) c.visible = clouds;
      for (const o of others) o.visible = false;
    });
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const k = canvas.width / w;
    if (shift) camera.setViewOffset(w, h, -shift / k, -shift / k, w, h);
    try {
      time.step(0);
    } finally {
      off();
      if (shift) camera.clearViewOffset();
    }
    renderer.setRenderTarget(null);
    const gl = renderer.getContext();
    return boxes.map((b) => {
      const out = new Uint8ClampedArray(b.w * b.h * 4);
      // (the box in this frame's own px, as much of it as is in the frame; rows come bottom first)
      const fx = b.x - m + shift;
      const fy = b.y - m + shift;
      const x0 = Math.max(0, fx);
      const y0 = Math.max(0, fy);
      const x1 = Math.min(canvas.width, fx + b.w);
      const y1 = Math.min(canvas.height, fy + b.h);
      if (x1 <= x0 || y1 <= y0) return out;
      const rw = x1 - x0;
      const rh = y1 - y0;
      const got = new Uint8Array(rw * rh * 4);
      gl.readPixels(x0, canvas.height - y1, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, got);
      for (let y = 0; y < rh; y++) out.set(got.subarray((rh - 1 - y) * rw * 4, (rh - y) * rw * 4), ((y0 - fy + y) * b.w + (x0 - fx)) * 4);
      return out;
    });
  };

  /**
   * The clouds that stay are cut out of the picture and put over the page as pictures, each moving
   * on as it was; the canvas is drawn without them from now. What goes over to the title's page,
   * `lag` s from now, is written out meanwhile.
   */
  const liftClouds = (t: number, lag: number): void => {
    const began = performance.now();
    const r = canvas.getBoundingClientRect();
    const W = canvas.width;
    const H = canvas.height;
    if (!W || !H || !r.width) throw new Error('no picture');
    const k = W / r.width;
    const m = Math.round(MARGIN * k);
    const mine = shared.map((i) => sky[i]).filter((c): c is Mesh => !!c && c.visible);
    // (the clouds are cut out of a picture MARGIN wider and higher than the canvas, to the left and up:
    // what is in the canvas from the frame as it is shown, the margin from a frame drawn moved in)
    const CW = W + m;
    const CH = H + m;
    const boxes: Cut[] = [];
    for (const i of shared) {
      const mesh = sky[i];
      if (!mesh || !mine.includes(mesh)) continue;
      box.setFromObject(mesh);
      if (box.isEmpty()) continue;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let c = 0; c < 8; c++) {
        const p = onPage(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z, r);
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      const px0 = Math.max(0, Math.floor((x0 - r.left) * k) + m - 4);
      const py0 = Math.max(0, Math.floor((y0 - r.top) * k) + m - 4);
      const px1 = Math.min(CW, Math.ceil((x1 - r.left) * k) + m + 4);
      const py1 = Math.min(CH, Math.ceil((y1 - r.top) * k) + m + 4);
      if (px1 - px0 < 2 || py1 - py0 < 2) continue;
      boxes.push({ i, x: px0, y: py0, w: px1 - px0, h: py1 - py0 });
    }
    // (the frames they are cut out of have the sky and them alone: nothing else is drawn for those)
    const hidden: Object3D[] = [];
    scene.traverse((o) => {
      const drawn = (o as Mesh).isMesh || (o as { isPoints?: boolean }).isPoints || (o as { isLine?: boolean }).isLine || (o as { isSprite?: boolean }).isSprite;
      if (!drawn || !o.visible || mine.includes(o as Mesh)) return;
      o.visible = false;
      hidden.push(o);
    });
    // (only the boxes that reach past the canvas's left or top edge need the frame drawn moved in)
    const past = boxes.filter((b) => b.x < m || b.y < m);
    let shot: Uint8ClampedArray[];
    let bare: Uint8ClampedArray[];
    let shotIn: Uint8ClampedArray[] = [];
    let bareIn: Uint8ClampedArray[] = [];
    try {
      shot = snap(mine, true, 0, boxes, m, hidden);
      bare = snap(mine, false, 0, boxes, m, hidden);
      // (the canvas has the bare paper on it just now: kept small, for the title's page to fade to)
      const small = document.createElement('canvas');
      small.width = PAPER_WIDE;
      small.height = Math.max(1, Math.round((PAPER_WIDE * H) / W));
      const sg = small.getContext('2d');
      if (sg) {
        sg.drawImage(canvas, 0, 0, small.width, small.height);
        paperUrl = small.toDataURL('image/png');
      }
      if (past.length > 0) {
        shotIn = snap(mine, true, m, past, m, hidden);
        bareIn = snap(mine, false, m, past, m, hidden);
      }
    } finally {
      for (const o of hidden) o.visible = true;
    }
    // each cloud: its picture, where its own middle is in it, how it moves on (straight, from where
    // it is now to where it will be when the title's own takes its place)
    const span = lag + 1.5;
    const found: (PaperCloud & { vx: number; vy: number; el: HTMLCanvasElement })[] = [];
    boxes.forEach((b, n) => {
      const el = document.createElement('canvas');
      el.width = b.w;
      el.height = b.h;
      const inside = cutOut(shot[n], bare[n]);
      const e = past.indexOf(b);
      if (e >= 0) {
        const edge = cutOut(shotIn[e], bareIn[e]);
        for (let y = 0; y < b.h; y++) {
          for (let x = 0; x < b.w; x++) {
            if (b.x + x >= m && b.y + y >= m) continue;
            const o = (y * b.w + x) * 4;
            inside[o] = edge[o];
            inside[o + 1] = edge[o + 1];
            inside[o + 2] = edge[o + 2];
            inside[o + 3] = edge[o + 3];
          }
        }
      }
      el.getContext('2d')?.putImageData(new ImageData(inside, b.w, b.h), 0, 0);
      const a = deps.cloudAt(b.i, t);
      const c = deps.cloudAt(b.i, t + span);
      const pa = onPage(a.x, a.y, a.z, r);
      const pc = onPage(c.x, c.y, c.z, r);
      found.push({ i: b.i, x: (b.x - m) / k, y: (b.y - m) / k, w: b.w / k, h: b.h / k, ox: pa.x - r.left - (b.x - m) / k, oy: pa.y - r.top - (b.y - m) / k, vx: (pc.x - pa.x) / span, vy: (pc.y - pa.y) / span, el });
    });
    // over the page, each moved on by the browser itself
    const go = 30;
    for (const f of found) {
      f.el.className = 'ending-paper-cloud';
      f.el.style.cssText = `position:fixed;margin:0;padding:0;border:0;pointer-events:none;z-index:4;will-change:transform;left:${r.left + f.x}px;top:${r.top + f.y}px;width:${f.w}px;height:${f.h}px`;
      document.body.appendChild(f.el);
      f.el.animate([{ transform: 'translate(0px,0px)' }, { transform: `translate(${f.vx * go}px,${f.vy * go}px)` }], { duration: go * 1000, fill: 'forwards' });
      pieces.push(f.el);
    }
    const at = Date.now();
    const n = Math.max(1, found.length);
    const vx = found.reduce((s, f) => s + f.vx, 0) / n;
    const vy = found.reduce((s, f) => s + f.vy, 0) / n;
    // (the title's clouds go on from the second of their drift these are at then, at the pace they have)
    const state = { at: at + lag * 1000, clouds: [] as PaperCloud[], tau: deps.driftAt(t + lag), rate: (deps.driftAt(t + span) - deps.driftAt(t)) / span, stored: false };
    lifted = state;
    // (the canvas without them from now: this frame, which is drawn once its ticks are through, is the first)
    deps.lift(shared);
    cutMs = Math.round(performance.now() - began);
    if (found.length === 0) {
      state.stored = true;
      return;
    }
    // what goes over: all of them in one picture, each where it will be `lag` s on
    const over = document.createElement('canvas');
    over.width = CW;
    over.height = CH;
    const og = over.getContext('2d');
    if (!og) throw new Error('no canvas');
    for (const f of found) {
      const dx = f.vx * lag;
      const dy = f.vy * lag;
      og.drawImage(f.el, (f.x + MARGIN + dx) * k, (f.y + MARGIN + dy) * k);
      state.clouds.push({ i: f.i, x: f.x + MARGIN + dx, y: f.y + MARGIN + dy, w: f.w, h: f.h, ox: f.ox, oy: f.oy });
    }
    over.toBlob((blob) => {
      if (!blob) {
        state.stored = true;
        state.clouds = [];
        return;
      }
      const fr = new FileReader();
      fr.onerror = () => {
        state.stored = true;
        state.clouds = [];
      };
      fr.onload = () => {
        try {
          if (typeof fr.result !== 'string') throw new Error('no picture');
          const held: HeldCloud = { url: fr.result, left: r.left - MARGIN, top: r.top - MARGIN, width: CW / k, height: CH / k, vw: window.innerWidth, vh: window.innerHeight, vx, vy, at: state.at, until: state.at + tune.get('hold.freshMs') };
          sessionStorage.setItem(CLOUD_KEY, JSON.stringify(held));
        } catch {
          // (no room for it: the title's own clouds come up with its picture)
          state.clouds = [];
        }
        state.stored = true;
      };
      fr.readAsDataURL(blob);
    }, 'image/png');
  };

  return {
    step(s, t, n) {
      last = { s, n };
      fade = paperFaded(s, n);
      placeSheet();
      if (!lifted && !lifting && !failed) {
        lifting = true;
        // (at the press itself, before anything has begun to move: cutting them out takes four more
        // frames drawn and read back within this one, measured 50 to 150 ms on a busy machine without
        // a window. Those frames are drawn from inside this frame's own tick, each a whole step of
        // no time: this call comes again from them, and does nothing while `lifting`)
        try {
          liftClouds(t, Math.max(0, paperGoAfter(n) - s) + CHANGE_LAG);
        } catch {
          failed = true;
          for (const p of pieces) p.remove();
          pieces = [];
        }
        lifting = false;
      }
      if (lifting || s < paperGoAfter(n)) return false;
      if (goAt < 0) goAt = time.now;
      return failed || !lifted || lifted.stored || time.now - goAt > STORE_WAIT;
    },
    commit() {
      const now = Date.now();
      // (the frame kept for the title's page is drawn in a moment, at this same second: as far faded as this)
      const left = last ? Math.max(0, last.n.fadeAt + last.n.fadeTime - last.s) : 0;
      markTitlePaper(
        lifted && lifted.stored ? { at: lifted.at, tau: lifted.tau, rate: lifted.rate, clouds: lifted.clouds } : null,
        { from: fade, end: now + left * 1000, curve: last?.n.fadeCurve ?? 1, paper: paperUrl, color: `#${bg.getHexString()}` },
        now,
      );
      if (lifted && !lifted.stored) {
        try {
          sessionStorage.removeItem(CLOUD_KEY);
        } catch {
          // (nothing kept)
        }
      }
    },
    state: () => ({ fade, lifted: pieces.length, stored: lifted?.stored ?? false, cutMs }),
    remove() {
      sheet.removeFromParent();
      sheetLook.dispose();
      sheet.geometry.dispose();
      for (const p of pieces) p.remove();
    },
  };
}

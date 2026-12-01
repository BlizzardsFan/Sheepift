// The first level's cloud, carried over the page change to the second (./leave.ts, ./arrive.ts).
//
// As the first level's page goes, the frame kept for the next page (../render/hold.ts) is drawn
// without the cloud, and the cloud is kept as a picture of its own, cut out where it stands. The next
// page puts that picture over the kept frame at once (the small script in index.html) and has the
// browser move it on, slowly to the left, by itself: it goes on moving while the page is still
// being built, when nothing else on it can. Once the second level is running, takeCloudOver has it
// glide on from where it has got to (as fast as it was going) to where that level's own cloud
// stands, as big as that one is drawn, by the time the line has gone across; there it gives way to
// that cloud, the picture fading out over it.
import { Box3, Color, Vector3, WebGLRenderTarget } from 'three';
import type { Camera, Material, Object3D, Scene, WebGLRenderer } from 'three';
import type { Tune } from '../config/tune';

/** The sessionStorage key and the id of the picture (index.html uses both as written here). */
export const CLOUD_KEY = 'held-cloud';
export const CLOUD_ID = 'held-cloud';

/** What is kept: the picture and where on the page it was (CSS px), how big the window was, how fast to move it on (CSS px a second), and until when it is fresh. */
export interface HeldCloud {
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
  vx: number;
  vy: number;
  /** Date.now() when it was kept. */
  at: number;
  until: number;
}

/** The cloud's own materials, with their colour and depth writes as they were. */
function hideColour(root: Object3D): () => void {
  const was: [Material, boolean, boolean][] = [];
  root.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      if (was.some(([x]) => x === mat)) continue;
      was.push([mat, mat.colorWrite, mat.depthWrite]);
      mat.colorWrite = false;
      mat.depthWrite = false;
    }
  });
  return () => {
    for (const [mat, c, d] of was) {
      mat.colorWrite = c;
      mat.depthWrite = d;
    }
  };
}

export interface CloudCut {
  /** Draw the frame without the cloud's own colour (its shadow stays) while `inside` runs. */
  without<T>(draw: () => void, inside: () => T): T;
  /**
   * The cloud cut out of what the canvas shows now (call right after a frame with it is drawn, then
   * draw no more): `under` draws and keeps the frame without it (`kept`), and in that same moment it
   * is put over the page where it is, moving on by itself; `stored` once the picture is written out
   * for the next page. False when there is nothing to cut out.
   */
  lift(under: () => Promise<boolean>): { kept: Promise<boolean>; stored: Promise<boolean> } | false;
}

/** The cloud as the page shows it, as a picture of its own, over the canvas and moving on (CSS px a second). */
function liftOver(cut: HTMLCanvasElement, left: number, top: number, width: number, height: number, vx: number, vy: number): void {
  cut.id = CLOUD_ID;
  cut.style.cssText = `position:fixed;margin:0;padding:0;border:0;pointer-events:none;z-index:2147483647;will-change:transform;left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
  document.body.appendChild(cut);
  const go = 30;
  cut.animate([{ transform: 'translate(0px,0px)' }, { transform: `translate(${vx * go}px,${vy * go}px)` }], { duration: go * 1000, fill: 'forwards' });
}

/**
 * On the first level's page, as it goes: `root` is its cloud. Null when there is none to carry
 * (not there, not in the picture).
 */
export function cutCloud(renderer: WebGLRenderer, scene: Scene, camera: Camera, root: Object3D | undefined, tune: Tune): CloudCut | null {
  if (!root || !root.visible) return null;
  const canvas = renderer.domElement;
  return {
    without(draw, inside) {
      const back = hideColour(root);
      try {
        draw();
        return inside();
      } finally {
        back();
      }
    },
    lift(under) {
      try {
        const w = canvas.width;
        const h = canvas.height;
        const r = canvas.getBoundingClientRect();
        if (!w || !h || !r.width) return false;
        // (where it is on the canvas: round its bounding box as the camera sees it)
        const box = new Box3().setFromObject(root);
        if (box.isEmpty()) return false;
        camera.updateMatrixWorld();
        const p = new Vector3();
        let x0 = Infinity;
        let x1 = -Infinity;
        let y0 = Infinity;
        let y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
          x0 = Math.min(x0, ((p.x + 1) / 2) * w);
          x1 = Math.max(x1, ((p.x + 1) / 2) * w);
          y0 = Math.min(y0, ((1 - p.y) / 2) * h);
          y1 = Math.max(y1, ((1 - p.y) / 2) * h);
        }
        const pad = 4;
        const cx0 = Math.max(0, Math.floor(x0) - pad);
        const cy0 = Math.max(0, Math.floor(y0) - pad);
        const cx1 = Math.min(w, Math.ceil(x1) + pad);
        const cy1 = Math.min(h, Math.ceil(y1) + pad);
        const cw = cx1 - cx0;
        const ch = cy1 - cy0;
        if (cw <= 0 || ch <= 0) return false;
        // (its colours: the frame as it shows now, the cloud in it)
        const cut = document.createElement('canvas');
        cut.width = cw;
        cut.height = ch;
        const cg = cut.getContext('2d', { willReadFrequently: true });
        if (!cg) return false;
        cg.drawImage(canvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
        // (its shape: the cloud alone, drawn into a clear target, its edges smoothed; only its box read back)
        const target = new WebGLRenderTarget(w, h, { samples: 4 });
        const hidden: Object3D[] = [];
        for (const o of scene.children) {
          if (o === root || !o.visible) continue;
          o.visible = false;
          hidden.push(o);
        }
        const bg = scene.background;
        const was = renderer.getRenderTarget();
        const clearColor = renderer.getClearColor(new Color());
        const clearAlpha = renderer.getClearAlpha();
        const mask = new Uint8Array(cw * ch * 4);
        try {
          scene.background = null;
          renderer.setRenderTarget(target);
          renderer.setClearColor(0x000000, 0);
          renderer.clear();
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(was);
          renderer.setClearColor(clearColor, clearAlpha);
          scene.background = bg;
          for (const o of hidden) o.visible = true;
        }
        // (read back without holding the page up)
        const read = renderer.readRenderTargetPixelsAsync(target, cx0, h - cy1, cw, ch, mask).finally(() => target.dispose());
        const k = w / r.width;
        const left = r.left + cx0 / k;
        const top = r.top + cy0 / k;
        // (on to the left, where the second level's cloud is: so many widths of the window a second)
        const vx = -tune.get('trans1.cloudGo') * window.innerWidth;
        const vy = 0;
        // (at once: the frame without it drawn and kept, and the cloud put over the page cut out where
        // the two frames differ, so the page shows just what it showed; its shape is made exact once
        // it has come back from the GPU)
        const shown = cg.getImageData(0, 0, cw, ch);
        const kept = under();
        const bare = document.createElement('canvas');
        bare.width = cw;
        bare.height = ch;
        const bg2 = bare.getContext('2d', { willReadFrequently: true });
        if (!bg2) return false;
        bg2.drawImage(canvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
        const under0 = bg2.getImageData(0, 0, cw, ch).data;
        const first = new ImageData(new Uint8ClampedArray(shown.data), cw, ch);
        for (let i = 0; i < first.data.length; i += 4) {
          const d = Math.max(Math.abs(first.data[i] - under0[i]), Math.abs(first.data[i + 1] - under0[i + 1]), Math.abs(first.data[i + 2] - under0[i + 2]));
          first.data[i + 3] = Math.min(255, d * 24);
        }
        cg.putImageData(first, 0, 0);
        liftOver(cut, left, top, cw / k, ch / k, vx, vy);
        const at = Date.now();
        const lifted = read.then(() => {
          // (rows bottom to top in the target)
          for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) shown.data[(y * cw + x) * 4 + 3] = mask[((ch - 1 - y) * cw + x) * 4 + 3];
          cg.putImageData(shown, 0, 0);
        });
        const stored = lifted.then(async () => {
          const blob = await new Promise<Blob | null>((done) => cut.toBlob(done, 'image/png'));
          if (!blob) return false;
          const url = await new Promise<string | null>((done) => {
            const fr = new FileReader();
            fr.onload = () => done(typeof fr.result === 'string' ? fr.result : null);
            fr.onerror = () => done(null);
            fr.readAsDataURL(blob);
          });
          if (!url) return false;
          const held: HeldCloud = { url, left, top, width: cw / k, height: ch / k, vw: window.innerWidth, vh: window.innerHeight, vx, vy, at, until: at + tune.get('hold.freshMs') };
          sessionStorage.setItem(CLOUD_KEY, JSON.stringify(held));
          return true;
        }).catch(() => false);
        return { kept, stored };
      } catch {
        return false;
      }
    },
  };
}

/** Hermite from p0 (going v0 a second) to p1 (standing) over `time` s, at u = 0..1 (pure). */
export function glide(p0: number, v0: number, p1: number, time: number, u: number): number {
  const t = Math.min(1, Math.max(0, u));
  const h00 = 2 * t * t * t - 3 * t * t + 1;
  const h10 = t * t * t - 2 * t * t + t;
  const h01 = -2 * t * t * t + 3 * t * t;
  return h00 * p0 + h10 * time * v0 + h01 * p1;
}

export interface CloudOver {
  /** Each frame of the way in: `t` s into it, `until` the time it is to be where that cloud is (its own cloud is still hidden). */
  step(t: number, until: number): void;
  /** That cloud is shown now: the picture fades out over it and is gone. */
  hand(fade: number): void;
}

/**
 * On the second level's page come from the first: the carried cloud's picture, if the page has one
 * up (index.html), and `own` this level's cloud (hidden till it is handed over). Null without it.
 */
export function takeCloudOver(camera: Camera, own: Object3D | undefined, canvas: HTMLCanvasElement): CloudOver | null {
  const img = document.getElementById(CLOUD_ID) as HTMLImageElement | null;
  if (!img || !own) {
    img?.remove();
    return null;
  }
  // (where the browser has moved it by now, and how fast it is going: then it is ours)
  const m = new DOMMatrixReadOnly(getComputedStyle(img).transform === 'none' ? undefined : getComputedStyle(img).transform);
  const vx = Number(img.dataset.vx) || 0;
  const vy = Number(img.dataset.vy) || 0;
  for (const a of img.getAnimations()) a.cancel();
  img.style.transformOrigin = '0 0';
  img.style.transform = `translate(${m.e}px, ${m.f}px)`;
  const box0 = { left: img.offsetLeft + m.e, top: img.offsetTop + m.f, width: img.offsetWidth, height: img.offsetHeight };
  const startCx = box0.left + box0.width / 2;
  const startCy = box0.top + box0.height / 2;
  let t0 = -1;
  const box = new Box3();
  const corner = new Vector3();
  /** Where that cloud is drawn now, CSS px: its middle and width. */
  const target = (): { cx: number; cy: number; width: number } | null => {
    const was = own.visible;
    own.visible = true;
    box.setFromObject(own);
    own.visible = was;
    if (box.isEmpty()) return null;
    const r = canvas.getBoundingClientRect();
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      const sx = r.left + ((corner.x + 1) / 2) * r.width;
      const sy = r.top + ((1 - corner.y) / 2) * r.height;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    // (the box round a round cloud is wider than the cloud: its middle and a little less wide)
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, width: (x1 - x0) * 0.8 };
  };
  let handed = false;
  return {
    step(t, until) {
      if (handed) return;
      if (t0 < 0) t0 = t;
      const to = target();
      if (!to) return;
      const time = Math.max(0.3, until - t0);
      const u = (t - t0) / time;
      const cx = glide(startCx, vx, to.cx, time, u);
      const cy = glide(startCy, vy, to.cy, time, u);
      const k = 1 + (to.width / Math.max(1, box0.width) - 1) * (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
      img.style.transform = `translate(${cx - box0.width * k / 2 - img.offsetLeft}px, ${cy - box0.height * k / 2 - img.offsetTop}px) scale(${k})`;
    },
    hand(fade) {
      if (handed) return;
      handed = true;
      const go = img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.max(0, fade) * 1000, fill: 'forwards', easing: 'ease-out' });
      go.onfinish = () => img.remove();
    },
  };
}

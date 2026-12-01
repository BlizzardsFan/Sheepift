// A small tag stood up in the middle of the next line's frame on the floor: the same tag as under
// the shop's cards (its paper), saying "not bought yet" (the price is on the card that buys it, the
// no need to put it on the floor too). Faded a little while there is not enough of both
// for it; it springs up when it moves to a new plot. Drawn once on a canvas each time its word or
// the language changes, on a flat card facing the camera.
import { CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../../config/tune';
import { PRICE_TAG } from '../../shop/parts';
import { bounce } from '../../stations/curves';
import type { Level3Price } from '../api';
import { shortOf } from '../hud/price-row';
import { drawTicket, drawWord } from '../../stamp/face';
import { unboughtWord } from '../../stamp/words';
import { stampOn } from '../../stamp/look';

const W = 512;
const H = Math.round(W / PRICE_TAG.aspect);

export interface PlotTag {
  /** Where it stands (map metres) and what it says; null: no tag (nothing more to buy). */
  step(now: number, at: { x: number; z: number; price: Level3Price; have: { wool: number; cans: number } } | null): void;
  readonly mesh: Mesh;
}

export function buildPlotTag(parent: Object3D, tune: Tune): PlotTag {
  const num = (k: string): number => tune.get(`level3scene.${k}` as 'level3scene.tagWide');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  const material = new MeshBasicMaterial({ map: texture, transparent: true, side: DoubleSide, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(1, 1 / PRICE_TAG.aspect), material);
  mesh.name = 'level3-plot-tag';
  mesh.renderOrder = 6;
  mesh.visible = false;
  parent.add(mesh);

  const paper = new Image();
  let paperReady = false;
  paper.onload = () => {
    paperReady = true;
    written = '';
  };
  paper.src = `${import.meta.env.BASE_URL}${PRICE_TAG.file}`;
  let written = '';
  const stamp = stampOn();
  /** The word on the tag, `high` px high at most, written smaller to fit `room` px across. Returns whether its font was ready. */
  const word = (g: CanvasRenderingContext2D, cx: number, cy: number, high: number, room: number, ink: string): boolean => {
    const text = unboughtWord();
    g.save();
    g.font = `${high * 1.25}px sans-serif`;
    const wide = g.measureText(text).width;
    g.restore();
    const h = wide > room ? (high * room) / wide : high;
    return drawWord(g, text, cx, cy, h, ink, W * 0.002);
  };
  // (the stamped look: a stamped paper ticket as the cards are)
  const writeStamp = (): void => {
    const key = `stamp|${unboughtWord()}`;
    if (written === key) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, W, H);
    const ink = tune.get('stampui.ink');
    const pad = W * 0.02;
    const w = W - 2 * pad - W * 0.025;
    const h = H - 2 * pad - W * 0.04;
    drawTicket(g, { x: pad, y: pad, w, h, cut: W * 0.06, paper: tune.get('stampui.paper'), ink, edgeX: W * 0.025, edgeY: W * 0.04, inset: W * 0.035, line: W * 0.012, frame: tune.get('stampui.frameAlpha') });
    const ready = word(g, pad + w / 2, pad + h / 2, h * 0.36, w * 0.82, ink);
    texture.needsUpdate = true;
    written = ready ? key : '';
  };
  const write = (): void => {
    if (stamp) return writeStamp();
    const key = `paper|${unboughtWord()}`;
    if (written === key) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, W, H);
    if (paperReady) g.drawImage(paper, 0, 0, W, H);
    // (in the middle of the tag's body)
    const mid = W * ((PRICE_TAG.bodyLeft + PRICE_TAG.bodyRight) / 2);
    const room = W * (PRICE_TAG.bodyRight - PRICE_TAG.bodyLeft) * 0.86;
    const ready = word(g, mid, H / 2, H * 0.36, room, tune.get('level3hud.ink'));
    texture.needsUpdate = true;
    written = paperReady && ready ? key : '';
  };

  let wasX = NaN;
  let wasZ = NaN;
  let movedAt = -Infinity;
  let fade = 1;
  return {
    mesh,
    step(now, at) {
      mesh.visible = at !== null;
      if (!at) {
        wasX = NaN;
        return;
      }
      if (at.x !== wasX || at.z !== wasZ) movedAt = now;
      wasX = at.x;
      wasZ = at.z;
      const short = shortOf(at.price, at.have);
      write();
      const wide = num('tagWide');
      const b = bounce(now - movedAt, 0.6, 0.2, 0.6);
      // (it grows out of the floor where it lands, then springs)
      const grow = Math.min(1, Math.max(0, (now - movedAt) / 0.18));
      const s = wide * b.size * grow;
      mesh.scale.set(Math.max(1e-3, s), Math.max(1e-3, s), 1);
      // facing the camera's way, leant back as far as the camera looks down, its foot on the floor
      const lean = (num('tagLean') * Math.PI) / 180;
      mesh.rotation.set(-lean, 0, b.turn);
      const h = (s / PRICE_TAG.aspect) * 0.5;
      mesh.position.set(at.x, num('tagLift') + h * Math.cos(lean), at.z - h * Math.sin(lean));
      fade += ((!short.wool && !short.cans ? 1 : num('tagDim')) - fade) * 0.15;
      material.opacity = fade;
    },
  };
}

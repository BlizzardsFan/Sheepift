// The paper a card is made of: the slot picture of public/ui/ made wider (its corners kept), the
// stamp that comes down on a card that was bought, and the cord that fills along its foot.
import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, SRGBColorSpace, ShaderMaterial, Vector2 } from 'three';
import type { Texture } from 'three';
import { mulberry32 } from '../world/layout';
import { partVertex } from '../hud/glsl/counter';
import { barFragment } from './glsl';

const smooth = (canvas: HTMLCanvasElement): CanvasTexture => {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  return texture;
};

/** Pixels of the slot picture (192 across) that keep their shape at each side. */
const CORNER = 40;
/** The card's canvas: this many pixels to one card pixel. */
const FINE = 2;

/** A card's paper, `width` x `height` card pixels, drawn from the slot picture once that is in. */
export function cardPaper(slot: Texture, width: number, height: number): { texture: CanvasTexture; draw(): boolean } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * FINE);
  canvas.height = Math.round(height * FINE);
  const texture = smooth(canvas);
  let drawn = false;
  return {
    texture,
    draw() {
      const image = slot.image as HTMLImageElement | undefined;
      const g = canvas.getContext('2d');
      if (drawn || !image || !image.width || !g) return drawn;
      drawn = true;
      const W = canvas.width;
      const H = canvas.height;
      const s = image.width;
      const c = CORNER;
      // the corner on the card: as on a slot 80 card pixels across
      const d = Math.round((c / s) * 80 * FINE);
      const xs = [[0, c, 0, d], [c, s - 2 * c, d, W - 2 * d], [s - c, c, W - d, d]];
      const ys = [[0, c, 0, d], [c, s - 2 * c, d, H - 2 * d], [s - c, c, H - d, d]];
      for (const [sx, sw, dx, dw] of xs) for (const [sy, sh, dy, dh] of ys) g.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
      texture.needsUpdate = true;
      return true;
    },
  };
}

/** A stamp: a hoof print in a ring, in patchy ink. White: tinted where it is drawn. */
export function stampPicture(): CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  if (g) {
    const rnd = mulberry32(611);
    g.translate(S / 2, S / 2);
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineWidth = 15;
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r = 104 + 2.5 * Math.sin(5 * a) + 1.5 * Math.sin(9 * a + 1);
      if (i === 0) g.moveTo(r * Math.cos(a), r * Math.sin(a));
      else g.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    g.closePath();
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 87, 0, Math.PI * 2);
    g.stroke();
    // two toes
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.beginPath();
      g.moveTo(7, 54);
      g.bezierCurveTo(4, 20, 6, -20, 22, -58);
      g.bezierCurveTo(44, -50, 64, 0, 56, 40);
      g.bezierCurveTo(50, 64, 20, 68, 7, 54);
      g.fill();
      g.restore();
    }
    // the ink did not take everywhere
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 420; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 118 * Math.sqrt(rnd());
      g.globalAlpha = 0.25 + 0.55 * rnd();
      g.beginPath();
      g.arc(r * Math.cos(a), r * Math.sin(a), 0.6 + 2 * rnd() * rnd(), 0, Math.PI * 2);
      g.fill();
    }
  }
  return smooth(canvas);
}

export type Bar = Mesh<PlaneGeometry, ShaderMaterial>;

/** The cord along a card's foot, on the unit quad: set uShare and the sizes (card pixels). */
export function makeBar(order: number): Bar {
  const material = new ShaderMaterial({
    name: 'market-bar',
    vertexShader: partVertex,
    fragmentShader: barFragment,
    uniforms: {
      uSize: { value: new Vector2(100, 8) },
      uShare: { value: 0 },
      uTwist: { value: 11 },
      uRed: { value: new Color() },
      uWhite: { value: new Color() },
      uGroove: { value: new Color() },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.name = 'market-bar';
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

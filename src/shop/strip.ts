// The shop on the sheet: three paper slots along the bottom edge, a bag of seed standing in each
// and a price tag clipped under it (a lump of wool and the price, written by hand). Drawn in the
// scene on a layer in front of the camera, like the counter. A slot that cannot be paid for yet
// has a thin warm paper over it, its price faded, and its bag sinks a little; when there is
// enough wool it lights up with a pop.
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, Vector2, Vector4 } from 'three';
import type { Ctx } from '../main';
import { CELL_H, CELL_W, drawDigitAtlas, loadHandFont, writeNumber } from '../hud/digits';
import { backOut, shake } from '../hud/juice';
import { paperUnder } from '../hud/held';
import { stripScale, stripSizes } from './fit';
import { slotAt, stripPlaces } from './layout';
import type { SlotPlace, StripSizes } from './layout';
import { SHOP_GRADES } from './logic';
import type { Shop, ShopGrade } from './logic';
import { createPictures, makePart, shadeUnder } from './paper';
import type { Part } from './paper';
import { BAG, PRICE_TAG, SLOT, WOOL_ICON } from './parts';
import { createScreenLayer } from './screen';
import { softLook } from '../world/palette';

/** The canvas a price is written on. */
const LABEL_W = 256;
const LABEL_H = 96;
/** How the slots lean, as a share of shop.lean, left to right: never all the same way. */
const LEANS = [-0.8, 0.45, -0.3];
const DEG = Math.PI / 180;

/** How much of the slot's and the price tag's pictures, across and up, is paper. */
const SLOT_PAPER: [number, number] = [0.96, 0.96];
const TAG_PAPER: [number, number] = [0.95, 0.9];

export interface Strip {
  /** The slot under a point in CSS pixels (its tag included), or -1. */
  hit(px: number, py: number): number;
  /** Slot i: paid for. It pops, and its bag jumps out (and a new one rises in its place). */
  bought(i: number): void;
  /** Slot i: not enough wool. It shakes its head. */
  denied(i: number): void;
  /** A bag went back into slot i. */
  returned(i: number): void;
  /** Where the bag of slot i is drawn: middle in CSS pixels and its height. */
  bagAt(i: number): { x: number; y: number; h: number; turn: number };
  /** The slots as placed on the last frame drawn, and the scale. */
  readonly places: readonly SlotPlace[];
  readonly scale: number;
  readonly ready: boolean;
}

interface SlotView {
  grade: ShopGrade;
  group: Group;
  slot: Part;
  slotShade: Part;
  bag: Part;
  bagShade: Part;
  tag: Group;
  tagPaper: Part;
  tagShade: Part;
  icon: Part;
  label: Part;
  labelCanvas: HTMLCanvasElement;
  labelTexture: CanvasTexture;
  /** The price written on the label, and how wide it came out (share of the label's height). */
  written: number;
  writtenWith: string;
  textWidth: number;
  /** 0 = can be paid for, 1 = greyed out; eased. */
  dim: number;
  /** Seconds since it popped (bought, or lit up), since it shook its head, since its bag left. */
  sincePop: number;
  sinceDeny: number;
  sinceTake: number;
  /** Which way the last pop or shake started. */
  side: number;
}

export function buildStrip(ctx: Ctx, shop: Shop): Strip {
  const { scene, camera, renderer, tune, time } = ctx;
  const layer = createScreenLayer('seed-shop');
  scene.add(layer.root);
  const pictures = createPictures(renderer, () => {
    if (time.paused) time.step(0);
  });
  const slotMap = pictures.load(SLOT.file);
  const tagMap = pictures.load(PRICE_TAG.file);
  const woolMap = pictures.load(WOOL_ICON.file);

  const paper = new Color();
  const shadowColor = new Color();
  const ink = new Color();
  const veil = new Color();

  const views: SlotView[] = SHOP_GRADES.map((grade) => {
    const group = new Group();
    layer.root.add(group);
    const slotShade = makePart('shop-slot-shade', slotMap, 14, true);
    const slot = makePart('shop-slot', slotMap, 14.2);
    const bagShade = makePart('shop-bag-shade', pictures.load(BAG.files[grade]), 14.4, true);
    const bag = makePart('shop-bag', pictures.load(BAG.files[grade]), 14.5);
    const tag = new Group();
    const tagShade = makePart('shop-tag-shade', tagMap, 14.6, true);
    const tagPaper = makePart('shop-tag', tagMap, 14.7);
    const icon = makePart('shop-tag-wool', woolMap, 14.8);
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = LABEL_W;
    labelCanvas.height = LABEL_H;
    const labelTexture = new CanvasTexture(labelCanvas);
    labelTexture.minFilter = LinearMipmapLinearFilter;
    labelTexture.magFilter = LinearFilter;
    labelTexture.generateMipmaps = true;
    const label = makePart('shop-tag-price', labelTexture, 14.9);
    // A carried sheep throws its shadow on the slot and the tag (the pictures' paper, near enough).
    paperUnder(slot, () => SLOT_PAPER);
    paperUnder(tagPaper, () => TAG_PAPER);
    group.add(slotShade, slot, bagShade, bag, tag);
    tag.add(tagShade, tagPaper, icon, label);
    return {
      grade,
      group,
      slot,
      slotShade,
      bag,
      bagShade,
      tag,
      tagPaper,
      tagShade,
      icon,
      label,
      labelCanvas,
      labelTexture,
      written: -1,
      writtenWith: '',
      textWidth: 1,
      dim: shop.canBuy(grade) ? 0 : 1,
      sincePop: Infinity,
      sinceDeny: Infinity,
      sinceTake: Infinity,
      side: 1,
    };
  });

  // The prices are written in the counter's digits: the same atlas, drawn once the font is in.
  const atlas = document.createElement('canvas');
  atlas.width = CELL_W * 10;
  atlas.height = CELL_H;
  let inkShare = 1;
  let atlasDrawn = 0;
  const drawAtlas = (): void => {
    inkShare = drawDigitAtlas(atlas, { wide: tune.get('counter.zeroWide'), lean: tune.get('counter.zeroLean') * DEG, fiveWide: tune.get('counter.fiveWide') });
    atlasDrawn++;
  };
  void loadHandFont().then(() => {
    drawAtlas();
    if (time.paused) time.step(0);
  });
  tune.onChange((path) => {
    if (atlasDrawn > 0 && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
  });

  /** Write the price on its label (again whenever the digits were drawn anew). */
  const write = (v: SlotView, price: number): void => {
    const drawn = String(atlasDrawn);
    if (v.written === price && v.writtenWith === drawn) return;
    const g = v.labelCanvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    if (atlasDrawn === 0) return;
    const width = writeNumber(g, atlas, String(price), 2, LABEL_H / 2, LABEL_H, tune.get('counter.advance'), inkShare);
    v.textWidth = Math.min(LABEL_W - 4, width + 4) / LABEL_H;
    v.labelTexture.needsUpdate = true;
    v.written = price;
    v.writtenWith = drawn;
  };

  let places: SlotPlace[] = [];
  let scale = 1;
  const sizes = (): StripSizes => stripSizes(tune);
  const shaken = { turn: 0, scale: 1 };
  const bagSpot = { x: 0, y: 0, h: 0, turn: 0 };

  const place = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    scale = stripScale(viewW, viewH, tune);
    const s = sizes();
    places = stripPlaces(views.length, viewW, viewH, scale, s);
    layer.root.visible = pictures.ready;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));

    paper.set(tune.get('paper.color'));
    shadowColor.set(tune.get('counter.shadowColor'));
    ink.set(tune.get('shop.ink'));
    const sx = tune.get('shop.shadowX');
    const sy = -tune.get('shop.shadowY');
    const strength = tune.get('shop.shadow');
    const soft = tune.get('shop.shadowSoft');
    const grey = tune.get('shop.dimGrey');
    const pale = tune.get('shop.dimPale');
    veil.set(tune.get('shop.dimVeil'));
    const fade = tune.get('shop.dimPrice');
    const popTime = tune.get('shop.popTime');

    views.forEach((v, i) => {
      const p = places[i];
      // Greyed out while it cannot be paid for; lit up again with a pop when it can.
      const want = shop.canBuy(v.grade) ? 0 : 1;
      if (want === 0 && v.dim > 0.5 && v.dim - dt * 6 <= 0.5) {
        v.sincePop = 0;
        v.side = -v.side;
      }
      v.dim = want > v.dim ? Math.min(want, v.dim + dt * 6) : Math.max(want, v.dim - dt * 6);
      v.sincePop += dt;
      v.sinceDeny += dt;
      v.sinceTake += dt;

      // Pop (bought, lit up) and shaking its head (not enough wool), around the slot's middle.
      shake(v.sincePop, popTime, tune.get('shop.popTurn') * v.side, tune.get('shop.popSwell'), shaken);
      const dt0 = v.sinceDeny;
      const denyT = tune.get('shop.denyTime');
      const no = dt0 < denyT ? tune.get('shop.denyTurn') * Math.sin(2 * Math.PI * tune.get('shop.denyRate') * dt0) * (1 - dt0 / denyT) ** 2 : 0;
      const c = layer.at(p.x, p.y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = tune.get('shop.lean') * DEG * LEANS[i % LEANS.length] + shaken.turn + no;
      v.group.scale.setScalar(shaken.scale);

      const side = tune.get('shop.slot') * scale;
      v.slot.scale.set(side, side, 1);
      v.slot.position.set(0, 0, 0);
      shadeUnder(v.slotShade, v.slot, sx * scale, sy * scale);

      // The bag: sunk a little while greyed out; gone for a moment after it was taken, then it
      // rises back in with a little overshoot.
      const bagH = side * tune.get('shop.bag');
      const back = v.sinceTake < Infinity ? backOut(Math.max(0, (v.sinceTake - tune.get('shop.takeTime')) / 0.3)) : 1;
      const sink = 0.06 * bagH * v.dim;
      v.bag.visible = back > 0.001;
      v.bag.scale.set(bagH * BAG.aspect * back, bagH * back, 1);
      v.bag.position.set(0, -sink + (1 - back) * -0.3 * bagH, 0);
      shadeUnder(v.bagShade, v.bag, sx * 0.5 * scale, sy * 0.5 * scale);

      // The price tag, clipped on under the slot; the price written on its flat part.
      const tw = tune.get('shop.tagWidth') * scale;
      const th = tw / PRICE_TAG.aspect;
      const tc = layer.at(p.tagX, p.tagY);
      v.tag.position.set(tc.x - c.x, tc.y - c.y, 0);
      // (the group turns with the slot: undo that turn for the offset so the tag stays under it)
      const gt = v.group.rotation.z;
      const ox = v.tag.position.x;
      const oy = v.tag.position.y;
      v.tag.position.set(ox * Math.cos(-gt) - oy * Math.sin(-gt), ox * Math.sin(-gt) + oy * Math.cos(-gt), 0);
      v.tag.position.multiplyScalar(1 / shaken.scale);
      v.tag.rotation.z = tune.get('shop.tagTurn') * DEG - (LEANS[i % LEANS.length] * tune.get('shop.lean') * DEG) * 0.5;
      v.tagPaper.scale.set(tw, th, 1);
      v.tagPaper.position.set(0, 0, 0);
      shadeUnder(v.tagShade, v.tagPaper, sx * 0.7 * scale, sy * 0.7 * scale);

      write(v, shop.price(v.grade));
      const digit = tune.get('shop.priceDigit') * scale;
      const iconSize = tune.get('shop.priceIcon') * scale;
      const textW = digit * v.textWidth;
      const gap = 2 * scale;
      const bodyMid = tw * ((PRICE_TAG.bodyLeft + PRICE_TAG.bodyRight) / 2 - 0.5);
      const left = bodyMid - (iconSize + gap + textW) / 2;
      v.icon.scale.set(iconSize, iconSize, 1);
      v.icon.position.set(left + iconSize / 2, 0, 0);
      v.label.scale.set(digit * (LABEL_W / LABEL_H), digit, 1);
      // (the figures' own middle is the middle of their cells, src/hud/digits.ts: level with the picture beside them)
      v.label.position.set(left + iconSize + gap + (digit * (LABEL_W / LABEL_H)) / 2, 0, 0);

      // Looks: not yet paid for = a little of the colour out and a thin warm paper over it, the
      // price faded; then the shades.
      for (const part of [v.slot, v.bag, v.tagPaper, v.icon, v.label]) {
        const u = part.material.uniforms;
        // (the soft colour grade takes a little colour out of the middle bag, paid for or not)
        const own = part === v.bag && v.grade === 3 && softLook(tune) ? tune.get('look.bag3Grey') : 0;
        (u.uDim.value as Vector2).set(own + (1 - own) * grey * v.dim, pale * v.dim * (part === v.slot || part === v.tagPaper ? 0.5 : 1));
        (u.uPaper.value as Color).copy(paper);
        (u.uVeil.value as Color).copy(veil);
      }
      v.label.material.uniforms.uOpacity.value = 1 - fade * v.dim;
      v.icon.material.uniforms.uOpacity.value = 1 - fade * 0.6 * v.dim;
      (v.label.material.uniforms.uTint.value as Color).copy(ink);
      for (const shade of [v.slotShade, v.bagShade, v.tagShade]) {
        const u = shade.material.uniforms;
        (u.uFlat.value as Vector4).set(shadowColor.r, shadowColor.g, shadowColor.b, 1);
        u.uBlur.value = soft;
        u.uOpacity.value = strength * (shade === v.bagShade ? 0.6 : 1);
      }
    });
  };

  place(0);
  time.onTick(place);

  return {
    hit(px, py) {
      return slotAt(px, py, places, scale, sizes());
    },
    bought(i) {
      const v = views[i];
      if (!v) return;
      v.sincePop = 0;
      v.sinceTake = 0;
      v.side = -v.side;
    },
    denied(i) {
      const v = views[i];
      if (!v) return;
      v.sinceDeny = 0;
    },
    returned(i) {
      const v = views[i];
      if (!v) return;
      v.sincePop = 0;
      v.side = -v.side;
    },
    bagAt(i) {
      const p = places[i];
      const side = tune.get('shop.slot') * scale;
      bagSpot.x = p?.x ?? 0;
      bagSpot.y = p?.y ?? 0;
      bagSpot.h = side * tune.get('shop.bag');
      bagSpot.turn = views[i]?.group.rotation.z ?? 0;
      return bagSpot;
    },
    get places() {
      return places;
    },
    get scale() {
      return scale;
    },
    get ready() {
      return pictures.ready;
    },
  };
}

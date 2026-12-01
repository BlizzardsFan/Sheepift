// The cards of a level's shop, drawn on the sheet along the window's bottom edge (a layer in
// front of the camera, like the counter). A card comes up from under the edge once there is some of
// its price: grey outlines, a cord along its foot that grows with the wool, its price in full ink.
// When there is enough it pops up and lights. Bought, a stamp smacks down on it and it tips off.
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, Vector2, Vector4 } from 'three';
import type { Texture } from 'three';
import { CELL_H, CELL_W, drawDigitAtlas, loadHandFont, writeNumber } from '../hud/digits';
import { paperUnder } from '../hud/held';
import { backOut, shake } from '../hud/juice';
import { counterScale } from '../hud/layout';
import type { Ctx } from '../main';
import { createPictures, makePart, shadeUnder } from '../shop/paper';
import type { Part } from '../shop/paper';
import { PRICE_TAG, SLOT, WOOL_ICON } from '../shop/parts';
import { createScreenLayer } from '../shop/screen';
import { createIcons, ICON_SIZE } from './icons';
import type { IconTable } from './icons';
import { cardPlace, fitRowScale, groupIcons, onCard } from './layout';
import type { CardSizes } from './layout';
import type { CardState, Market } from './logic';
import type { Row } from './order';
import { cardPaper, makeBar, stampPicture } from './paper';
import type { Bar } from './paper';

const LABEL_W = 320;
const LABEL_H = 96;
const DEG = Math.PI / 180;
/** How the two cards lean, as a share of market.lean. */
const LEANS = [-1, 0.7];
/** The drawing order of one card's parts starts here; a card on its way out lies over the one coming in. */
const ORDER_BASE = 14;

/** What the strip needs of a level's shop: its table (every picture is asked for at the start), how many up at most, its pictures. */
export interface StripLook {
  order: readonly Row<string, string, string>[];
  most: number;
  icons: IconTable;
  /** Every card shows, each where it is in the table (Shop.all); `most` is then all of them. */
  all?: boolean;
  /** The level each thing starts at (Shop.start): counted among a card's level dots. */
  start?: Readonly<Record<string, number>>;
  /** Shop.dotsFrom. */
  dotsFrom?: Readonly<Record<string, number>>;
}

export interface MarketStrip {
  /** The card under a point in CSS pixels (its tag included), or null. */
  hit(px: number, py: number): string | null;
  bought(id: string): void;
  denied(id: string): void;
  /** The cards that show now: which, where on the window (CSS px), its state as drawn. */
  readonly places: readonly { id: string; x: number; y: number; tagX: number; tagY: number; state: CardState }[];
  readonly scale: number;
  readonly ready: boolean;
  /** Put the whole row away (on): the cards sink back under the window's edge and take no press; off: back up. */
  hide(on: boolean): void;
  readonly hidden: boolean;
}

interface Placed {
  part: Part;
  x: number;
  y: number;
  size: number;
}

interface View {
  row: Row<string, string, string>;
  seat: number;
  group: Group;
  card: Part;
  cardShade: Part;
  paper: ReturnType<typeof cardPaper>;
  icons: Placed[];
  bar: Bar;
  tag: Group;
  tagPaper: Part;
  tagShade: Part;
  wool: Part;
  label: Part;
  labelCanvas: HTMLCanvasElement;
  labelTexture: CanvasTexture;
  written: number;
  writtenWith: number;
  textWidth: number;
  stamp: Part;
  /** Middle of the card at rest, CSS px. */
  x: number;
  placed: boolean;
  price: number;
  state: CardState;
  share: number;
  /** 0 saving up .. 1 lit; eased. */
  light: number;
  /** Seconds it has been coming up (below 0: it waits), since it lit up, shook its head, was paid for. */
  up: number;
  sinceLit: number;
  sinceNo: number;
  sincePaid: number;
  side: number;
}

export function buildMarketStrip(ctx: Ctx, market: Market<string, string>, look: StripLook): MarketStrip {
  const { scene, camera, renderer, tune, time } = ctx;
  const layer = createScreenLayer('market');
  scene.add(layer.root);
  const redraw = (): void => {
    if (time.paused) time.step(0);
  };
  const pictures = createPictures(renderer, redraw);
  const slotMap = pictures.load(SLOT.file);
  const tagMap = pictures.load(PRICE_TAG.file);
  const woolMap = pictures.load(WOOL_ICON.file);
  const icon = createIcons(pictures, look.icons);
  // Every picture is asked for now, so a card that comes up later has its own at once.
  for (const row of look.order) for (const i of [...row.picture.in, row.picture.into, ...row.picture.out, row.picture.mark?.icon, row.picture.more?.icon]) if (i) icon(i);
  icon('arrow');
  const stampMap = stampPicture();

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
    redraw();
  });
  tune.onChange((path) => {
    if (atlasDrawn > 0 && (path.startsWith('counter.zero') || path === 'counter.fiveWide')) drawAtlas();
    if (path === 'market.width' || path === 'market.height') for (const v of views) repaper(v);
  });

  const sizes = (): CardSizes => ({
    y: tune.get('market.y'),
    width: tune.get('market.width'),
    height: tune.get('market.height'),
    gap: tune.get('market.gap'),
    tagX: tune.get('market.tagX'),
    tagY: tune.get('market.tagY'),
    tagWidth: tune.get('market.tagWidth'),
    tagHeight: tune.get('market.tagWidth') / PRICE_TAG.aspect,
  });

  const views: View[] = [];
  let made = 0;

  const repaper = (v: View): void => {
    v.paper = cardPaper(slotMap, tune.get('market.width'), tune.get('market.height'));
    v.card.material.uniforms.uMap.value = v.paper.texture;
    v.cardShade.material.uniforms.uMap.value = v.paper.texture;
  };

  /** The pictures of a row, laid on the card (card pixels from its middle). */
  const layPictures = (row: Row<string, string, string>, put: (map: Texture) => Part): Placed[] => {
    const out: Placed[] = [];
    const add = (i: string, x: number, y: number, size: number): void => {
      out.push({ part: put(icon(i)), x, y, size });
    };
    const { picture } = row;
    const side = tune.get('market.side');
    const full = tune.get('market.icon');
    const thing = tune.get('market.thing');
    const lift = tune.get('market.lift');
    const group = (list: readonly string[], times: number, cx: number, up = 0): void => {
      const placed = groupIcons(list.length, times, tune.get('market.few'), tune.get('market.many'), tune.get('market.apart'));
      // (of two that go in together the one on the left lies on top: both faces are seen)
      for (const p of list.length > 1 ? placed.reverse() : placed) {
        const i = list[p.index];
        add(i, cx + p.x * full, lift + (p.y + up) * full, p.size * full * (ICON_SIZE[i] ?? 1) * (picture.beside ?? 1));
      }
    };
    const alone = picture.in.length + picture.out.length === 0;
    const middle = alone ? 0 : tune.get('market.thingX');
    group(picture.in, picture.in.length > 1 ? 1 : picture.times, -side, picture.mark ? -tune.get('market.markDown') : 0);
    if (picture.into) add(picture.into, middle, lift + 2, alone ? thing * 1.2 : thing);
    group(picture.out, picture.times, side);
    if (!alone) add('arrow', picture.into ? (middle + thing / 2 + side - full / 2) / 2 : 0, lift, tune.get('market.arrow') * (picture.into ? 1 : 1.5));
    if (picture.mark) {
      const { icon: what, times } = picture.mark;
      const size = full * tune.get('market.mark');
      for (let i = 0; i < times; i++) {
        const off = i - (times - 1) / 2;
        // (a row with its middle a little higher)
        add(what, -side + off * size * 0.82, lift + full * tune.get('market.markUp') - Math.abs(off) * size * 0.12, size);
      }
    }
    return out;
  };

  const build = (row: Row<string, string, string>, seat: number): View => {
    const group = new Group();
    layer.root.add(group);
    const base = ORDER_BASE + (made++ % 3) * 1.5;
    const paper = cardPaper(slotMap, tune.get('market.width'), tune.get('market.height'));
    const cardShade = makePart('market-card-shade', paper.texture, base, true);
    const card = makePart('market-card', paper.texture, base + 0.1);
    group.add(cardShade, card);
    let k = 0;
    const icons = layPictures(row, (map) => {
      const part = makePart('market-icon', map, base + 0.2 + 0.01 * k++);
      group.add(part);
      return part;
    });
    const bar = makeBar(base + 0.5);
    group.add(bar);
    const tag = new Group();
    group.add(tag);
    const tagShade = makePart('market-tag-shade', tagMap, base + 0.6, true);
    const tagPaper = makePart('market-tag', tagMap, base + 0.7);
    const wool = makePart('market-tag-wool', woolMap, base + 0.8);
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = LABEL_W;
    labelCanvas.height = LABEL_H;
    const labelTexture = new CanvasTexture(labelCanvas);
    labelTexture.minFilter = LinearMipmapLinearFilter;
    labelTexture.magFilter = LinearFilter;
    labelTexture.generateMipmaps = true;
    const label = makePart('market-tag-price', labelTexture, base + 0.9);
    tag.add(tagShade, tagPaper, wool, label);
    const stamp = makePart('market-stamp', stampMap, base + 1);
    stamp.visible = false;
    group.add(stamp);
    paperUnder(card, () => [0.98, 0.96]);
    paperUnder(tagPaper, () => [0.95, 0.9]);
    const v: View = {
      row,
      seat,
      group,
      card,
      cardShade,
      paper,
      icons,
      bar,
      tag,
      tagPaper,
      tagShade,
      wool,
      label,
      labelCanvas,
      labelTexture,
      written: -1,
      writtenWith: -1,
      textWidth: 1,
      stamp,
      x: 0,
      placed: false,
      price: 0,
      state: 'shadow',
      share: 0,
      light: 0,
      up: 0,
      sinceLit: Infinity,
      sinceNo: Infinity,
      sincePaid: Infinity,
      side: 1,
    };
    views.push(v);
    return v;
  };

  const drop = (v: View): void => {
    // (the sheep's shadow on paper looks at what is visible: src/hud/held.ts)
    v.group.visible = false;
    layer.root.remove(v.group);
    v.group.traverse((o) => {
      const m = (o as Partial<Part>).material;
      if (m) m.dispose();
    });
    v.paper.texture.dispose();
    v.labelTexture.dispose();
    views.splice(views.indexOf(v), 1);
  };

  const write = (v: View): void => {
    if (v.written === v.price && v.writtenWith === atlasDrawn) return;
    const g = v.labelCanvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    if (atlasDrawn === 0) return;
    const width = writeNumber(g, atlas, String(v.price), 2, LABEL_H / 2, LABEL_H, tune.get('counter.advance'), inkShare);
    v.textWidth = Math.min(LABEL_W - 4, width + 4) / LABEL_H;
    v.labelTexture.needsUpdate = true;
    v.written = v.price;
    v.writtenWith = atlasDrawn;
  };

  /** What is up, in views: new cards get a free seat; a card that was bought plays out and goes. */
  const follow = (): void => {
    const cards = market.cards();
    // (a card had without a press, as a saved game puts back what was bought: it just goes, and
    // takes no presses meant for the card that comes up in its seat)
    for (const v of [...views]) if (v.sincePaid === Infinity && (market.bought as readonly string[]).includes(v.row.id)) drop(v);
    for (const c of cards) {
      let v = views.find((o) => o.row.id === c.row.id && o.sincePaid === Infinity);
      if (!v) {
        if (c.state === 'hidden') continue;
        const taken = new Set(views.filter((o) => o.sincePaid === Infinity).map((o) => o.seat));
        const going = views.find((o) => o.sincePaid < Infinity);
        let seat = 0;
        while (taken.has(seat)) seat++;
        // (the seat of the card just bought, when it is free: its neighbour stays where it is)
        if (cards.length > 1 && going && !taken.has(going.seat)) seat = going.seat;
        v = build(c.row, cards.length > 1 ? Math.min(seat, look.most - 1) : 0);
        const wait = going ? Math.max(0, tune.get('market.stampDown') + tune.get('market.stampStay') + 0.6 * tune.get('market.leave') - going.sincePaid) : 0;
        v.up = -wait;
        v.light = c.state === 'ready' ? 1 : 0;
        v.share = 0;
      }
      if (c.state === 'ready' && v.state !== 'ready' && v.up > 0) {
        v.sinceLit = 0;
        v.side = -v.side;
      }
      v.state = c.state;
      v.price = c.price;
    }
  };

  const places: { id: string; x: number; y: number; tagX: number; tagY: number; state: CardState }[] = [];
  let scale = 1;
  const shaken = { turn: 0, scale: 1 };
  const tint = new Color();
  const veil = new Color();
  const litVeil = new Color();
  const outline = new Color();
  const ink = new Color();
  const shadow = new Color();
  const white = new Color(1, 1, 1);

  /** Put away (hide), and how far it is, 0 up .. 1 under the edge. */
  let hidden = false;
  let away = 0;

  const draw = (dt: number): void => {
    const canvas = renderer.domElement;
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    const s = sizes();
    scale = fitRowScale(
      counterScale(viewW, viewH, tune.get('market.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax')),
      look.most,
      viewW,
      tune.get('market.edge'),
      s,
    );
    // (put away: down at the speed the cards come up, and gone once under the edge)
    away = Math.max(0, Math.min(1, away + ((hidden ? 1 : -1) * dt) / Math.max(tune.get('market.rise'), 1e-3)));
    layer.root.visible = pictures.ready && away < 1;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth'));
    follow();
    const count = Math.max(1, market.cards().length);

    veil.set(tune.get('market.veil'));
    litVeil.set(tune.get('market.litVeil'));
    outline.set(tune.get('market.outline'));
    ink.set(tune.get('market.ink'));
    shadow.set(tune.get('counter.shadowColor'));
    tint.set(tune.get('market.lit')).multiplyScalar(tune.get('market.litGain'));
    const down = tune.get('market.stampDown');
    const stay = tune.get('market.stampStay');
    const leave = tune.get('market.leave');
    places.length = 0;

    for (const v of [...views]) {
      const live = v.sincePaid === Infinity;
      v.up += dt;
      v.sinceLit += dt;
      v.sinceNo += dt;
      v.sincePaid += dt;
      if (!live && v.sincePaid > down + stay + leave) {
        drop(v);
        continue;
      }
      const home = cardPlace(Math.min(v.seat, count - 1), count, viewW, viewH, scale, s);
      if (!v.placed) v.x = home.x;
      else if (live) v.x += (home.x - v.x) * (1 - Math.exp(-14 * dt));
      v.placed = true;
      v.group.visible = v.up > 0;

      // Up from under the window's edge.
      const rise = tune.get('market.rise');
      const in01 = backOut(Math.min(1, Math.max(0, v.up) / rise), tune.get('market.riseOver'));
      const under = (s.y + s.height) * scale;
      v.light += ((v.state === 'ready' || !live ? 1 : 0) - v.light) * (1 - Math.exp(-16 * dt));
      let y = home.y + (1 - in01 * (1 - away)) * under - tune.get('market.raise') * scale * v.light * (1 - away);
      let lean = tune.get('market.lean') * DEG * LEANS[v.seat % LEANS.length];

      // Lighting up, then a small pop now and then.
      const popTime = tune.get('market.popTime');
      shake(v.sinceLit, popTime, tune.get('market.popTurn') * v.side, tune.get('market.popSwell'), shaken);
      let turn = shaken.turn;
      let swell = shaken.scale;
      const beckon = tune.get('market.beckon');
      if (live && v.state === 'ready' && v.sinceLit > beckon) {
        const t = (v.sinceLit === Infinity ? time.now : v.sinceLit) % beckon;
        swell *= shake(t, 0.5, 0, tune.get('market.beckonSwell')).scale;
      }
      // No.
      const denyT = tune.get('market.denyTime');
      if (v.sinceNo < denyT) turn += tune.get('market.denyTurn') * Math.sin(2 * Math.PI * tune.get('market.denyRate') * v.sinceNo) * (1 - v.sinceNo / denyT) ** 2;

      // Paid for: the stamp, then off the sheet.
      let sx = 1;
      let sy = 1;
      v.stamp.visible = !live;
      if (!live) {
        const t = v.sincePaid;
        const fall = Math.min(1, t / down);
        const hit = t - down;
        const size = tune.get('market.stamp') * (tune.get('market.stampFrom') + (1 - tune.get('market.stampFrom')) * fall * fall);
        v.stamp.scale.set(size, size, 1);
        v.stamp.position.set(-0.02 * s.width, 0.04 * s.height, 0);
        v.stamp.rotation.z = -0.16;
        v.stamp.material.uniforms.uOpacity.value = 0.25 + 0.67 * fall;
        (v.stamp.material.uniforms.uTint.value as Color).set(tune.get('market.stampColor'));
        if (hit >= 0) {
          const press = tune.get('market.stampSquash') * Math.exp(-9 * hit) * Math.cos(26 * hit);
          sx = 1 + press * 0.7;
          sy = 1 - press;
          y += 9 * scale * Math.exp(-12 * hit) * Math.cos(26 * hit);
          turn += shake(hit, 0.4, 0.045 * v.side, 0).turn;
        }
        const go = Math.max(0, (t - down - stay) / leave);
        if (go > 0) {
          y += go * go * under * 1.5 - Math.sin(Math.min(1, go * 2) * Math.PI) * 10 * scale;
          lean += v.side * 0.35 * go * go;
        }
      }

      const c = layer.at(v.x, y);
      v.group.position.set(c.x, c.y, 0);
      v.group.rotation.z = lean + turn;
      v.group.scale.set(scale * swell * sx, scale * swell * sy, 1);

      v.paper.draw();
      const offX = tune.get('market.shadowX') * (1 + 0.6 * v.light);
      const offY = -tune.get('market.shadowY') * (1 + 0.6 * v.light);
      v.card.scale.set(s.width, s.height, 1);
      shadeUnder(v.cardShade, v.card, offX, offY);

      // The pictures: outlines that become themselves (with a pop each, one after the other).
      v.icons.forEach((p, i) => {
        const t = v.sinceLit - 0.05 * i;
        const jump = t >= 0 && t < 0.4 ? shake(t, 0.4, 0.12 * (i % 2 ? 1 : -1), 0.22) : null;
        const k = p.size * (jump ? jump.scale : 1) * (0.94 + 0.06 * v.light);
        p.part.scale.set(k, k, 1);
        p.part.position.set(p.x, p.y, 0);
        p.part.rotation.z = jump ? jump.turn : 0;
        const u = p.part.material.uniforms;
        (u.uFlat.value as Vector4).set(outline.r, outline.g, outline.b, 1 - v.light);
        u.uOpacity.value = tune.get('market.outlineShow') + (1 - tune.get('market.outlineShow')) * v.light;
      });

      // The cord.
      const want = live ? Math.min(1, market.cards().find((o) => o.row.id === v.row.id)?.share ?? 1) : 1;
      v.share += (want - v.share) * (dt > 0 ? 1 - Math.exp(-tune.get('market.barFollow') * dt) : 0);
      if (Math.abs(want - v.share) < 1e-3) v.share = want;
      const bw = tune.get('market.barWidth');
      const bh = tune.get('market.barHeight');
      v.bar.scale.set(bw, bh, 1);
      v.bar.position.set(tune.get('market.barX'), -s.height / 2 + tune.get('market.barUp'), 0);
      const bu = v.bar.material.uniforms;
      (bu.uSize.value as Vector2).set(bw, bh);
      bu.uShare.value = v.share;
      bu.uTwist.value = tune.get('market.barTwist');
      (bu.uRed.value as Color).set(tune.get('market.barRed'));
      (bu.uWhite.value as Color).set(tune.get('market.barWhite'));
      (bu.uGroove.value as Color).set(tune.get('market.barGroove'));

      // The price tag.
      v.tag.position.set(s.tagX, -s.tagY, 0);
      v.tag.rotation.z = tune.get('market.tagTurn') * DEG - lean * 0.5;
      v.tagPaper.scale.set(s.tagWidth, s.tagHeight, 1);
      shadeUnder(v.tagShade, v.tagPaper, offX * 0.7, offY * 0.7);
      write(v);
      const digit = tune.get('market.digit');
      const wool = tune.get('market.wool');
      const gap = 3;
      const textW = digit * v.textWidth;
      const left = s.tagWidth * ((PRICE_TAG.bodyLeft + PRICE_TAG.bodyRight) / 2 - 0.5) - (wool + gap + textW) / 2;
      v.wool.scale.set(wool, wool, 1);
      v.wool.position.set(left + wool / 2, 0, 0);
      v.label.scale.set(digit * (LABEL_W / LABEL_H), digit, 1);
      // (the figures' own middle is the middle of their cells, src/hud/digits.ts: level with the picture beside them)
      v.label.position.set(left + wool + gap + (digit * (LABEL_W / LABEL_H)) / 2, 0, 0);
      (v.label.material.uniforms.uTint.value as Color).copy(ink);

      // Looks.
      const cu = v.card.material.uniforms;
      (cu.uTint.value as Color).copy(white).lerp(tint, v.light);
      (cu.uDim.value as Vector2).set(tune.get('market.dimGrey') * (1 - v.light), tune.get('market.dimPale') * (1 - v.light) + tune.get('market.litPale') * v.light);
      (cu.uVeil.value as Color).copy(veil).lerp(litVeil, v.light);
      for (const shade of [v.cardShade, v.tagShade]) {
        const u = shade.material.uniforms;
        (u.uFlat.value as Vector4).set(shadow.r, shadow.g, shadow.b, 1);
        u.uBlur.value = tune.get('market.shadowSoft');
        u.uOpacity.value = tune.get('market.shadow');
      }
      if (live && v.up > 0 && !hidden) places.push({ id: v.row.id, x: v.x, y, tagX: v.x + s.tagX * scale, tagY: y + s.tagY * scale, state: v.state });
    }
  };

  draw(0);
  time.onTick(draw);

  return {
    hit(px, py) {
      if (hidden) return null;
      const s = sizes();
      for (const p of places) if (onCard(px, py, p.x, p.y, scale, s)) return p.id;
      return null;
    },
    bought(id) {
      const v = views.find((o) => o.row.id === id && o.sincePaid === Infinity);
      if (!v) return;
      v.sincePaid = 0;
      v.side = -v.side;
    },
    denied(id) {
      const v = views.find((o) => o.row.id === id && o.sincePaid === Infinity);
      if (v) v.sinceNo = 0;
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
    hide(on) {
      hidden = on;
    },
    get hidden() {
      return hidden;
    },
  };
}

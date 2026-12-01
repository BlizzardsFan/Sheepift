// The seed shop: a strip of slots along the bottom of the sheet, each with a bag of better grass
// seed for sale (grades 2, 3, 4), paid for in wool.
//
//   empty hand  --click a slot (enough wool)-->  bag in hand  --click the paper-->  sown  -->  empty hand
//                 (not enough: the slot shakes      |  Escape / right button: given back, wool back
//                  its head, nothing changes)       |  click another slot: swapped (the first given back)
//                                                   |  click the same slot: put back
//                                                   |  click off the paper: the bag shakes its head
//
// A press reaches the shop through ctx.press at priority 30, above a sheep (10), the ground (0)
// and a piece of grass in hand (20): it takes every press on a slot, and every press at all while
// a bag is in hand (so nothing else is picked up or cut with seed in the hand). A piece of grass
// in hand when a slot is clicked goes back where it was cut first, the way the right button
// sends it back, so it is never dropped.
import type { Ctx } from '../main';
import { installPointer } from '../hud/pointer';
import type { WoolBank } from '../wool/bank';
import { roundRectSdf } from '../world/layout';
import { frontReach, readMapShape } from '../world/params';
import { parseVariants } from '../world/variant';
import { buildHand } from './hand';
import { createShop, PRICE_SETS, priceKey, SHOP_GRADES } from './logic';
import type { PriceSet, ShopGrade } from './logic';
import { sowChanges } from './sow';
import { buildStrip } from './strip';

export function installShop(ctx: Ctx, bank: WoolBank): void {
  const { tune, time, bus, press, camera, renderer } = ctx;
  const canvas = renderer.domElement;

  const wanted = parseVariants(window.location.search).prices as PriceSet;
  if (PRICE_SETS.includes(wanted)) tune.set('shop.prices', wanted);
  const shop = createShop(bank, bus, (g) => tune.get(priceKey(tune.get('shop.prices') as PriceSet, g)));
  const strip = buildStrip(ctx, shop);
  const hand = buildHand(ctx);
  const pointer = installPointer(canvas);
  const slotOf = (g: ShopGrade): number => SHOP_GRADES.indexOf(g);

  /** The ground under a point of the window (CSS px from the canvas's top left), world x and z. */
  const ground = (px: number, py: number): [number, number] | null => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const near = camera.position.clone();
    const far = near.clone().set((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(camera);
    const dy = far.y - near.y;
    if (dy >= -1e-6) return null;
    const t = -near.y / dy;
    return [near.x + (far.x - near.x) * t, near.z + (far.z - near.z) * t];
  };
  const onPaper = (x: number, z: number): boolean => roundRectSdf(x, z, readMapShape(tune)) < frontReach(tune);

  /**
   * A piece of grass in hand goes back where it was cut, as the right button sends it back (the
   * cutting listens for the context menu on the canvas; with nothing in hand it does nothing).
   */
  const homeHeldPiece = (): void => {
    canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  };

  const clickSlot = (i: number): void => {
    const grade = SHOP_GRADES[i];
    if (hand.pouring) return;
    if (!shop.canBuy(grade)) {
      shop.buy(grade); // says no on the bus
      strip.denied(i);
      return;
    }
    if (!shop.hand) homeHeldPiece();
    const r = shop.buy(grade);
    if (!r.ok) return;
    if (r.bag === null) {
      // the same bag again: back on its shelf
      hand.giveBack(strip.bagAt(i));
      strip.returned(i);
      return;
    }
    if (r.swapped) strip.returned(slotOf(r.swapped.grade));
    strip.bought(i);
    hand.take(grade, strip.bagAt(i));
  };

  const sow = (px: number, py: number): void => {
    const bag = shop.hand;
    if (!bag || hand.pouring) return;
    const at = ground(px, py);
    if (!at || !onPaper(at[0], at[1])) {
      hand.deny();
      bus.emit('shop:deny', { grade: bag.grade, why: 'off' });
      return;
    }
    const [x, z] = at;
    // Nothing there would change (the same grade or better, and full, all over the patch): the
    // bag shakes its head and stays in the hand; no wool is spent.
    const where = { gradeAt: (gx: number, gz: number) => ctx.grass.gradeAt(gx, gz), fullnessAt: (gx: number, gz: number) => ctx.grass.fullnessAt(gx, gz), onPaper };
    if (sowChanges(where, x, z, bag.grade, tune.get('shop.sowRadius'), tune.get('shop.sowStep'), tune.get('shop.sowRoom')) === 0) {
      hand.deny();
      bus.emit('shop:deny', { grade: bag.grade, why: 'off' });
      return;
    }
    hand.pour(px, py, () => {
      const radius = tune.get('shop.sowRadius');
      if (!ctx.grass.sow(x, z, bag.grade, radius)) {
        // (only right on the rim of the paper) nothing grew: the wool comes back
        shop.refund();
        return;
      }
      shop.use();
      hand.glow(x, z, bag.grade, radius);
      bus.emit('seed:sow', { grade: bag.grade, x, z });
    });
  };

  const giveBack = (): boolean => {
    if (!shop.hand || hand.pouring) return false;
    const bag = shop.refund();
    if (!bag) return false;
    const i = slotOf(bag.grade);
    hand.giveBack(strip.bagAt(i));
    strip.returned(i);
    return true;
  };

  const nothing = { move(): void {}, up(): void {}, cancel(): void {} };
  press.register({
    priority: 30,
    claim(e) {
      const box = canvas.getBoundingClientRect();
      const px = e.clientX - box.left;
      const py = e.clientY - box.top;
      const i = strip.hit(px, py);
      if (i >= 0) {
        clickSlot(i);
        return nothing;
      }
      if (shop.hand) {
        sow(px, py);
        return nothing;
      }
      return null;
    },
  });
  // (looked at before the key goes on: an Esc that gives a bag back says so, and is not for the menu too)
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && giveBack()) e.preventDefault();
    },
    true,
  );
  // An open hand over a slot: there is something to take.
  let over = false;
  window.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    const now = strip.hit(e.clientX - box.left, e.clientY - box.top) >= 0;
    if (now === over) return;
    over = now;
    pointer.shop(now);
  });
  canvas.addEventListener('contextmenu', (e) => {
    // The right button is "never mind" here too, not the browser's menu.
    if (giveBack()) e.preventDefault();
  });

  // The hand stays shut while it holds a bag.
  let shut = false;
  let registered = false;
  const log: string[] = [];
  for (const type of ['shop:buy', 'shop:deny', 'seed:sow', 'seed:refund'] as const) {
    bus.on(type, (e) => {
      log.push(`${type} ${JSON.stringify(e)}`);
      if (log.length > 32) log.shift();
    });
  }
  time.onTick(() => {
    const holding = shop.hand !== null;
    if (holding !== shut) {
      shut = holding;
      pointer.seed(holding);
    }
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      addWool: (n) => bank.add(n),
      state: () => ({
        shop: {
          ready: strip.ready,
          set: tune.get('shop.prices'),
          hand: shop.hand?.grade ?? null,
          pouring: hand.pouring,
          prices: SHOP_GRADES.map((g) => shop.price(g)),
          can: SHOP_GRADES.map((g) => shop.canBuy(g)),
          // where to click: the middle of each slot and of its tag, CSS px over the canvas
          slots: strip.places.map((p) => ({ x: p.x, y: p.y, tagX: p.tagX, tagY: p.tagY })),
          size: tune.get('shop.slot') * strip.scale,
          events: log.slice(),
        },
      }),
    });
    if (window.__game.params.dev.has('rich')) bank.add(tune.get('shop.devRich'));
  });
}

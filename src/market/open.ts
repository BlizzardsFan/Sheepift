// Every level's shop on the page: the cards (./strip.ts) over the rules (./logic.ts), what is for
// sale and in which order in the level's table (./order.ts for the first level, ../level2/order.ts).
//
// A press on a card pays for it, above a sheep (press priority 30, as the seed shop).
import { installPointer } from '../hud/pointer';
import type { Ctx } from '../main';
import type { WoolBank } from '../wool/bank';
import type { IconTable } from './icons';
import { createMarket } from './logic';
import type { Market, MarketRules } from './logic';
import type { Shop } from './order';
import { stampOn } from '../stamp/look';
import { buildShelf } from './shelf';
import { shelfOn } from './shade';
import { buildStampStrip } from './stamp-strip';
import { buildMarketStrip } from './strip';
import type { MarketStrip } from './strip';

export interface OpenMarket<Id extends string, T extends string> {
  market: Market<Id, T>;
  strip: MarketStrip;
  /**
   * Press the card `id` as a player would, once it is on the screen and can be paid for, and has
   * been up a moment (the developer panels' "pass": src/dev/pass.ts). Given up after `most` s.
   */
  pressWhenUp(id: Id, most?: number): void;
}

/** How long a card is on the screen, lit, before pressWhenUp presses it (s): long enough to see it come up. */
export const PRESS_AFTER = 0.6;

/**
 * A shop on the page: its rules over the wool, its cards, a press on a card pays for it, the hand
 * shows over a card. Each tick `before` runs (what the rules look at), then the shop looks again.
 * `between` runs after the cards are built and before the hand is set up (what lies over the cards).
 */
export function openMarket<Id extends string, T extends string>(
  ctx: Ctx,
  bank: WoolBank,
  shop: Shop<Id, T>,
  icons: IconTable,
  rules: MarketRules<Id>,
  hooks: { before?: (dt: number) => void; between?: () => void } = {},
): OpenMarket<Id, T> {
  const { time, bus, press, renderer } = ctx;
  const canvas = renderer.domElement;
  const market = createMarket(bank, bus, rules, shop);
  // (?variant=ui=old: the cards as they were before)
  // (a shop that shows every card: a shelf, one card for each thing; ?variant=shelf=rows: a card for each row, as before)
  const build = !stampOn() ? buildMarketStrip : shop.all && shelfOn() ? buildShelf : buildStampStrip;
  const strip = build(ctx, market, { order: shop.order, most: shop.all ? shop.order.length : shop.most, icons, all: shop.all, start: shop.start, dotsFrom: shop.dotsFrom });
  hooks.between?.();
  const pointer = installPointer(canvas);

  const click = (id: Id): void => {
    // (a card not for sale yet: nothing is paid and nothing said on the bus; it shakes its head)
    if (market.cards().some((c) => c.row.id === id && c.state === 'locked')) {
      strip.denied(id);
      return;
    }
    if (market.buy(id)) strip.bought(id);
    else strip.denied(id);
  };
  const at = (e: PointerEvent): Id | null => {
    const box = canvas.getBoundingClientRect();
    return strip.hit(e.clientX - box.left, e.clientY - box.top) as Id | null;
  };
  const nothing = { move(): void {}, up(): void {}, cancel(): void {} };
  press.register({
    priority: 30,
    claim(e) {
      const id = at(e);
      if (!id) return null;
      click(id);
      return nothing;
    },
  });
  let over = false;
  window.addEventListener('pointermove', (e) => {
    const now = at(e) !== null;
    if (now === over) return;
    over = now;
    pointer.shop(now);
  });
  let want: { id: Id; left: number; seen: number } | null = null;
  const pressWhenUp = (id: Id, most = 30): void => {
    want = { id, left: most, seen: 0 };
  };
  time.onTick((dt) => {
    hooks.before?.(dt);
    market.step();
    if (!want) return;
    want.left -= dt;
    const shown = strip.places.find((p) => p.id === want!.id);
    const lit = shown?.state === 'ready' && market.cards().some((c) => c.row.id === want!.id && c.state === 'ready');
    want.seen = lit ? want.seen + dt : 0;
    if (want.seen >= PRESS_AFTER) {
      const { id } = want;
      want = null;
      click(id);
    } else if (want.left <= 0) want = null;
  });
  return { market, strip, pressWhenUp };
}

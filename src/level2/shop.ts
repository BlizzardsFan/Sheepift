// The second level's shop on the page (only with ?dev=level2): the same cards as the first level's
// (../market/open.ts), its own table (./order.ts), pictures (./shop-icons.ts) and prices (tune
// market2). The money is the wool on the counter; there is level2.startWool of it at the start (none:
// the first is shaken off by hand, for the first wool cart).
//
// What is bought sets the level's tune values (level2.clone, shearers, milk, troughs): the
// machines and troughs follow those. The belt, the last thing, ends the level: the cards go away
// under the window's edge, `level2:done` goes on the bus, and it is kept (state().market.done)
// for the next level to go on from.
import type { Ctx } from '../main';
import { keepLevel } from '../game/saving';
import { openMarket } from '../market/open';
import type { SheepHandle } from '../sheep/index';
import type { WoolBank } from '../wool/bank';
import { arrival } from '../trans1/carry';
import { LEVEL_KEY, carriedShop, priceKey, SHOP2, SHOP2_MORE } from './order';
import { moreLevels } from './more';
import type { Thing2 } from './order';
import { ICONS2 } from './shop-icons';
import { offerQuick } from '../flow/quick';
import { balanceHere, balancePrice2, level2ShopNew } from '../market/balance';

export function installLevel2Shop(ctx: Ctx, bank: WoolBank, _sheep: SheepHandle): void {
  const { tune, time, bus } = ctx;
  // (?variant=l2more: a level more of two things, ./more.ts)
  // (?variant=balance=new, the default: fewer, bigger purchases, every card on show; ../market/balance.ts)
  const balance = balanceHere();
  const base = balance === 'new' ? level2ShopNew() : moreLevels() ? SHOP2_MORE : SHOP2;
  const priceOf = (id: Parameters<typeof priceKey>[0]): number => tune.get((balance === 'new' ? (balancePrice2(id) ?? priceKey(id, moreLevels())) : priceKey(id, moreLevels())) as 'market2.belt');
  // (come from the first level: the cloning machine, a wool cart and the milk bar are there already, at level 1)
  const shop = arrival() ? carriedShop(base) : base;
  const { market, strip, pressWhenUp } = openMarket(ctx, bank, shop, ICONS2, {
    // (with l2more most cards cost market2.<id>More, off what they did: tune market2)
    price: priceOf,
    reveal: () => tune.get('market2.reveal'),
    holds: () => false,
  });

  // Everything starts where the table says (a level set higher by hand, in the panel, stays when bought).
  const keyOf = (thing: Thing2): (typeof LEVEL_KEY)[Exclude<Thing2, 'belt'>] | null => (thing === 'belt' ? null : LEVEL_KEY[thing]);
  for (const thing of Object.keys(shop.start) as Thing2[]) {
    const key = keyOf(thing);
    if (key) tune.set(key, shop.start[thing]);
  }
  let done = false;
  /** What the last card cost (it goes back into the wool in the saved game: see keepLevel below). */
  let lastPaid = 0;
  bus.on('market:buy', ({ thing, level, price }) => {
    if (!(thing in shop.start)) return;
    const key = keyOf(thing as Thing2);
    if (key) tune.set(key, Math.max(level, tune.get(key)));
    if (thing === 'belt' && !done) {
      done = true;
      lastPaid = price;
      // (the end: the cards go away under the window's edge)
      strip.hide(true);
      bus.emit('level2:done', {});
    }
  });
  // (come from the first level: the wool it had left is what this one starts with)
  const came = arrival();
  bank.add(came ? Math.max(0, came.carried.wool) : tune.get('level2.startWool'));
  // (in the saved game, src/game/saving.ts: what is bought and the wool; put back without paying or saying so on the bus)
  keepLevel({
    // (the last card is never kept as bought: the save only moves on to the third level once the
    // level is out, so a reload on the way out puts the card up again, with its price back)
    read: () => {
      const { belt: _last, ...ups } = market.levels;
      return { ups, held: { wool: bank.total + (done ? lastPaid : 0) } };
    },
    apply(saved) {
      market.grant(saved.ups);
      for (const [thing, n] of Object.entries(market.levels)) {
        const key = keyOf(thing as Thing2);
        if (key) tune.set(key, Math.max(n, tune.get(key)));
      }
      const wool = saved.held.wool ?? 0;
      if (wool > bank.total) bank.add(wool - bank.total);
    },
  });

  /** Every card but the "?" had for nothing, and wool enough for the "?" (the panel's "quick through"). */
  const rush = (): void => {
    const most: Record<string, number> = {};
    for (const row of shop.order) if (row.thing !== 'belt') most[row.thing] = Math.max(most[row.thing] ?? 0, row.level);
    market.grant(most);
    for (const [thing, n] of Object.entries(market.levels)) {
      const key = keyOf(thing as Thing2);
      if (key) tune.set(key, Math.max(n, tune.get(key)));
    }
    market.step();
    bank.add(Math.max(0, priceOf('belt') - bank.total));
  };
  // (C + V + U's shortcuts, ../flow/quick.ts: wool as addWool gives it; the shop's part of "everything bought")
  offerQuick({ wool: (n) => bank.add(n), buy: rush });
  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      addWool: (n) => bank.add(n),
      state: () => ({
        market: {
          ready: strip.ready,
          wool: bank.total,
          up: market.cards().map((c) => ({ id: c.row.id, price: c.price, state: c.state, share: c.share })),
          bought: [...market.bought],
          levels: { ...market.levels },
          left: shop.order.length - market.bought.length,
          done,
          hidden: strip.hidden,
          // where to click, CSS px over the canvas
          cards: strip.places.map((p) => ({ ...p })),
        },
      }),
    });
    // (the panel's "quick through", as the first level's: every card but the "?" had for nothing,
    // as a saved game is put back, and wool enough for the "?", which is left to be clicked)
    (window.__game as unknown as { market: { rush(): void; pass(): void; grant(levels: Readonly<Record<string, number>>): void } }).market = {
      // (the shop as at these levels, nothing paid: to look at the cards further on)
      grant(levels) {
        market.grant(levels);
      },
      // (and pressing the "?" as a player would once it is up: the way out plays as in the game)
      pass() {
        this.rush();
        pressWhenUp('belt');
      },
      rush,
    };
    if (window.__game.params.dev.has('rich')) bank.add(tune.get('shop.devRich'));
  });
}

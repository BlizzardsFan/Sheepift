// The first level's shop on the page (only where its rules say so): what every level's shop is (the
// cards, a press on one paying for it) is ./open.ts; this adds what only the first level has: its
// pace, the grass sweep, the cloth at the end, the record of what the player did. The second
// level's shop is ../level2/shop.ts.
//
// What was bought is told on the bus (`market:buy`: the thing and the level it is at from now on); the
// things on the meadow set themselves up from that.
import { rulesHere } from '../levels/rules';
import { keepLevel } from '../game/saving';
import type { Ctx } from '../main';
import type { GrabHandle } from '../sheep/grab';
import type { SheepHandle } from '../sheep/index';
import type { WoolBank } from '../wool/bank';
import { createLeft } from './left';
import { buildBits } from './bits';
import { createDragWatch } from './drags';
import { LEVEL1_ICONS } from './icons';
import { createLevelLog } from './log';
import { lastCardHolds, lastCardVariant, level1Shop, START } from './order';
import { openMarket } from './open';
import { offerQuick } from '../flow/quick';
import { applyPace } from './pace';
import { applyBalance1, balanceHere } from './balance';
import { priceKey1 } from './order';
import { installSweep } from './sweep';

/** On window.__game.market: everything had but the last card, that one up and the wool for it there (the panel, tests). */
export interface MarketTools {
  rush(): void;
  /** The shop as at these levels (as a saved game is put back: nothing paid; to look at the cards further on). */
  grant(levels: Readonly<Record<string, number>>): void;
  /** As rush, then the "?" pressed as a player would once it is up: the level goes on to the next the way it does in play. */
  pass(): void;
}

/** The shop as others on the page may look at it: the cards that show now, where on the window (CSS px), which can be paid for. */
export interface MarketOnPage {
  cards(): readonly { id: string; x: number; y: number; tagX: number; tagY: number; ready: boolean }[];
}

export function installMarket(ctx: Ctx, bank: WoolBank, { sheep, grab }: { sheep: SheepHandle; grab: GrabHandle }): MarketOnPage | null {
  if (!rulesHere().market) return null;
  const { tune, time, bus } = ctx;
  // (?variant=balance=new, the default: fewer, bigger purchases, and the few numbers that go with
  // them; before the pace, which passes two of them on)
  const balance = balanceHere();
  applyBalance1(tune, balance);
  applyPace(tune);
  const shop = level1Shop(lastCardVariant(window.location.search), balance);
  const left = createLeft(ctx);
  /** Seconds nothing else has been left to buy. */
  let idleFor = 0;
  // (the last card: a "?" once everything else is bought, as on the other levels; ?variant=q1=old: the cloth when the grass runs short)
  const last = lastCardVariant(window.location.search);
  /** Each thing's level now (the market's, once it is open). */
  let levelsNow: () => Readonly<Record<string, number>> = () => ({});
  const { market, strip, pressWhenUp } = openMarket(
    ctx,
    bank,
    shop,
    LEVEL1_ICONS,
    {
      price: (id) => tune.get(priceKey1(id, balance) as 'market.cloth'),
      reveal: () => tune.get('market.reveal'),
      holds: () => lastCardHolds(last, levelsNow(), left.scarce(), idleFor, tune.get('market.clothWait'), shop.order),
    },
    {
      before(dt) {
        left.step(dt);
        idleFor = market.cards().every((c) => c.row.when !== undefined) ? idleFor + dt : 0;
      },
      between: () => installSweep(ctx, sheep, buildBits(ctx)),
    },
  );
  levelsNow = () => market.levels;
  // The meadow starts with nothing on it; what is bought comes up (a thing set higher by hand, in the panel, stays).
  const level = (thing: string): 'stations.standLevel' => `stations.${thing}Level` as 'stations.standLevel';
  const onMeadow = (thing: string): boolean => tune.all().some((i) => i.path === level(thing));
  for (const thing of Object.keys(START)) if (onMeadow(thing)) tune.set(level(thing), 0);
  bus.on('market:buy', ({ thing, level: n }) => {
    if (onMeadow(thing)) tune.set(level(thing), Math.max(n, tune.get(level(thing))));
    if (thing === 'grass') ctx.grass.sweep(n);
  });
  // The saved game (src/game/saving.ts): what is bought and the wool. Put back, the things come up on the meadow as when bought.
  keepLevel({
    read: () => ({ ups: { ...market.levels }, held: { wool: bank.total } }),
    apply(saved) {
      market.grant(saved.ups);
      for (const [thing, n] of Object.entries(market.levels)) {
        if (onMeadow(thing)) tune.set(level(thing), Math.max(n, tune.get(level(thing))));
        if (thing === 'grass' && n > 0) ctx.grass.sweep(n);
      }
      const wool = saved.held.wool ?? 0;
      if (wool > bank.total) bank.add(wool - bank.total);
    },
  });

  // ----- what the player did (__game.level1log())
  const log = createLevelLog();
  bus.on('sheep:shear', ({ id, puffs }) => {
    // (only what comes off in the hand: a station takes wool off too)
    if (grab.held === id) log.shake(time.now, id, puffs);
  });
  bus.on('market:buy', ({ id, price }) => log.buy(time.now, id, price));
  bus.on('wool:bank', ({ amount }) => log.wool(amount));
  bus.on('level1:done', () => log.done(time.now));
  const drags = createDragWatch(
    { held: () => grab.held, busy: grab.busy, owner: (id) => ctx.level1.stations.ownerOf(id)?.name ?? null, spot: (id) => sheep.sim.get(id) ?? null },
    (d) => log.drag(time.now, d),
  );
  let flock = sheep.sim.sheep.length;
  let seen = sheep.sim;

  // (C + V + U's shortcuts, ../flow/quick.ts: wool as addWool gives it, and the market part of the panel's
  // "quick through", as __game.market.rush below: every card but the "?" had, wool enough for the "?")
  offerQuick({
    wool: (n) => bank.add(n),
    buy() {
      market.rush();
      bank.add(Math.max(0, tune.get(priceKey1('cloth', balance) as 'market.cloth') - bank.total));
    },
  });
  let registered = false;
  time.onTick((dt) => {
    drags.step(dt);
    if (sheep.sim === seen) for (; flock < sheep.sim.sheep.length; flock++) log.lamb(time.now);
    seen = sheep.sim;
    flock = sheep.sim.sheep.length;
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      addWool: (n) => bank.add(n),
      level1log: () => log.report(time.now),
      state: () => ({
        market: {
          ready: strip.ready,
          up: market.cards().map((c) => ({ id: c.row.id, price: c.price, state: c.state, share: c.share })),
          bought: [...market.bought],
          levels: { ...market.levels },
          left: shop.order.length - market.bought.length,
          tall: left.tall,
          short: left.short,
          soil: left.soil,
          done: market.bought.includes('cloth'),
          // where to click, CSS px over the canvas
          cards: strip.places.map((p) => ({ ...p })),
        },
      }),
    });
    (window.__game as unknown as { market: MarketTools }).market = {
      rush() {
        market.rush();
        bank.add(Math.max(0, tune.get(priceKey1('cloth', balance) as 'market.cloth') - bank.total));
      },
      pass() {
        this.rush();
        pressWhenUp('cloth');
      },
      grant(levels) {
        market.grant(levels);
      },
    };
    if (window.__game.params.dev.has('rich')) bank.add(tune.get('shop.devRich'));
  });
  return { cards: () => (strip.hidden ? [] : strip.places.map((p) => ({ id: p.id, x: p.x, y: p.y, tagX: p.tagX, tagY: p.tagY, ready: p.state === 'ready' }))) };
}

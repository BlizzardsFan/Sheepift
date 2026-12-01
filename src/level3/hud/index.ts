// The third level's shop and tags on the page (only with ?dev=level3): the upgrade cards along the
// bottom (./cards.ts), the wool and can tags at the top right (./tags.ts), the bubble over
// a shut store (./full.ts), and on the floor the moment something is bought (./burst.ts). The player only clicks cards here: a press on one buys its next level
// (press priority 30, as the other shops). The panel for trying the line out (../panel.ts) only
// shows with ?tune or ?test.
import { parseParams } from '../../dev/params';
import { installPointer } from '../../hud/pointer';
import type { Ctx } from '../../main';
import type { Level3State, UpgradeName } from '../api';
import { ASK } from '../ask';
import type { Level3Ask } from '../ask';
import { LAYOUT } from '../layout';
import { stampOn } from '../../stamp/look';
import { buildCardRow } from './cards';
import type { CardName } from './cards';
import { buildStampCardRow } from './stamp-cards';
import { buildBursts } from './burst';
import { buildFullBubbles } from './full';
import { buildBankFly } from './fly';
import { buildTags } from './tags';
import { createShownBank } from '../shown-bank';
import { shortOf } from './price-row';
import { PRESS_AFTER } from '../../market/open';

export interface Level3HudDeps {
  state: () => Level3State;
  buy: (name: UpgradeName) => boolean;
  /** The last "?" card (../ask.ts); none: the row has no "?". */
  ask?: Level3Ask;
}

/** What the hud gives the level (the developer panel's "pass"). */
export interface Level3Hud {
  /** Press the card `name` as a player would, once it is on the screen and can be paid for, and has been up a moment; given up after `most` s. */
  pressWhenUp(name: CardName, most?: number): void;
}

export function installLevel3Hud(ctx: Ctx, deps: Level3HudDeps): Level3Hud {
  const { press, renderer, time } = ctx;
  const canvas = renderer.domElement;
  const params = parseParams(window.location.search);
  const panel = document.getElementById('level3-panel');
  if (panel && !params.tune && !params.test) panel.style.display = 'none';

  // what the tags show and the shop goes by: a truck's load once it is seen to drive out (../shown-bank.ts)
  const shown = createShownBank(ctx.bus, () => ctx.tune.get('level3hud.bankHoldMost'));
  time.onTick(() => {
    const s = deps.state();
    shown.step(s.time, s.bank);
  });
  // (and of that, only what has flown from the gate to its tag: ./fly.ts; before the tags, so they
  // go up in the very frame a thing gets there)
  const landed = buildBankFly(ctx, shown);
  // (?variant=ui=old: the cards as they were before; either way the last "?" at the end of the row)
  const cards = (stampOn() ? buildStampCardRow : buildCardRow)(ctx, deps.state, landed, deps.ask);
  buildTags(ctx, deps.state, landed);
  const full = buildFullBubbles(ctx, deps.state, LAYOUT);
  const bursts = buildBursts(ctx, deps.state, LAYOUT);
  const pointer = installPointer(canvas);

  const log: string[] = [];
  const click = (name: CardName): void => {
    // (not with what has not shown on the tags yet: the card is greyed till then too)
    if (name === ASK) {
      // (the "?": bought at a press with enough of both; that begins the end)
      if (deps.ask?.buy(landed)) {
        cards.bought(name);
        log.push(`buy ${name}`);
      } else {
        cards.denied(name);
        log.push(`deny ${name}`);
        const price = deps.ask?.price() ?? null;
        const short = price ? shortOf(price, landed) : { wool: false, cans: false };
        ctx.bus.emit('level3:deny', { thing: name, wool: short.wool, cans: short.cans });
      }
      if (log.length > 32) log.shift();
      return;
    }
    const price = deps.state().upgrades[name].price;
    const short = price ? shortOf(price, landed) : { wool: true, cans: true };
    if (!short.wool && !short.cans && deps.buy(name)) {
      cards.bought(name);
      log.push(`buy ${name}`);
    } else {
      cards.denied(name);
      log.push(`deny ${name}`);
      ctx.bus.emit('level3:deny', { thing: name, wool: short.wool && price !== null, cans: short.cans && price !== null });
    }
    if (log.length > 32) log.shift();
  };
  const at = (e: { clientX: number; clientY: number }): CardName | null => {
    const box = canvas.getBoundingClientRect();
    return cards.hit(e.clientX - box.left, e.clientY - box.top);
  };
  const nothing = { move(): void {}, up(): void {}, cancel(): void {} };
  press.register({
    priority: 30,
    claim(e) {
      const name = at(e);
      if (!name) return null;
      click(name);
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

  let want: { name: CardName; left: number; seen: number } | null = null;
  time.onTick((dt) => {
    if (!want) return;
    want.left -= dt;
    const lit = cards.places.some((p) => p.name === want!.name && p.ready);
    want.seen = lit ? want.seen + dt : 0;
    if (want.seen >= PRESS_AFTER) {
      const { name } = want;
      want = null;
      click(name);
    } else if (want.left <= 0) want = null;
  });

  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    registered = true;
    window.__game._register({
      state: () => ({
        level3hud: {
          ready: cards.ready,
          // where to click: the middle of each card, CSS px over the canvas
          cards: cards.places.map((p) => ({ ...p })),
          full: full.showing,
          bubbles: full.moods,
          bursts: bursts.fired,
          flying: landed.flying,
          events: log.slice(),
        },
      }),
    });
  });
  return {
    pressWhenUp(name, most = 30) {
      want = { name, left: most, seen: 0 };
    },
  };
}

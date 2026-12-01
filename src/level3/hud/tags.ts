// The third level's tags at the top right, hung the way the meadow's wool counter is (the same
// counter, src/hud/counter.ts, with its own pictures): how much wool the player has (a lump of wool)
// and how many cans (a can), each its own tag (there is no money on this level): what has driven
// out on the trucks. They shake when a truck drives out with wool or cans on it (the only moment
// they go up) and roll down when something is bought.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Ctx } from '../../main';
import { buildCounter } from '../../hud/counter';
import type { Counter } from '../../hud/counter';
import type { Level3State } from '../api';
import { drawSmileCanIcon } from './icons';

const picture = (canvas: HTMLCanvasElement): CanvasTexture => {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  return t;
};

export interface Tags {
  readonly counters: readonly Counter[];
}

/**
 * Build the tags. Call after the line has its own tick, so a sale shows in the very frame it
 * happens. `state` is the line's.
 */
export function buildTags(ctx: Ctx, state: () => Level3State, bank: { readonly wool: number; readonly cans: number }): Tags {
  const { tune, time } = ctx;
  const num = (k: string): number => tune.get(`level3hud.${k}` as 'level3hud.y') as number;
  const first = state();
  type Feed = { hit: (n: number) => void; paid: (n: number) => void; last: number; read: (s: Level3State) => number };
  const feeds: Feed[] = [];
  const counters: Counter[] = [];
  const add = (name: string, icon: { map: CanvasTexture; fill: number } | undefined, down: number, read: (s: Level3State) => number, key: string, stamp: { stampIcon?: string } = {}): void => {
    const feed: Feed = { hit: () => {}, paid: () => {}, last: Math.round(read(first)), read };
    counters.push(
      buildCounter(ctx, {
        name,
        icon,
        down,
        stateKey: key,
        ...stamp,
        listen: (hit, paid) => {
          feed.hit = hit;
          feed.paid = paid;
        },
      }),
    );
    feeds.push(feed);
    // (what there is when the page opens, without a shake)
    feed.paid(feed.last);
  };

  // the line's tick is already in: follow it in the same frame
  time.onTick(() => {
    const s = state();
    for (const f of feeds) {
      const n = Math.round(f.read(s));
      if (n > f.last) f.hit(n);
      else if (n !== f.last) f.paid(n);
      f.last = n;
    }
  });

  const row = num('tagRow');
  // (what has been seen to drive out: ../shown-bank.ts)
  add('level3-bank-wool', undefined, 0, () => bank.wool, 'level3BankWool');
  add('level3-bank-cans', { map: picture(drawSmileCanIcon(256)), fill: 0.74 }, row, () => bank.cans, 'level3BankCans', { stampIcon: 'can' });
  for (const c of counters) c.start();

  return { counters };
}

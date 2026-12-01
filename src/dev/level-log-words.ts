// The first level's record of what the player did (src/market/log.ts), in words, to copy (the
// button of ?dev=level1, src/level1/log.ts; __game.level1log().text). Only for the developer tools:
// the build players get takes an empty stand-in for this module (tools/release/vite-plugin.mjs).
import type { LogEntry } from '../market/log';

/** What the words are made from (src/market/log.ts report). */
export interface LogNumbers {
  now: number;
  made: number;
  shaken: number;
  shakes: number;
  shakenPuffs: number;
  drags: Record<string, number>;
  bought: { id: string; price: number; t: number }[];
  lambs: number[];
  events: readonly LogEntry[];
}

const at = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const PLACES: Readonly<Record<string, string>> = { ground: '地上', stand: '理发台', house: '小屋', cake: '蛋糕' };
const THINGS: Readonly<Record<string, string>> = { stand: '理发台', house: '小屋', cake: '蛋糕', grass: '草', cloth: '盖布' };
const thing = (id: string): string => {
  const m = /^([a-z]+)(\d*)$/.exec(id);
  return m ? `${THINGS[m[1]] ?? m[1]}${m[2] ? ` ${m[2]}` : ''}` : id;
};
const place = (to: string): string => PLACES[to.split(' ')[0]] ?? to;

export function logWords({ now, made, shaken, shakes, shakenPuffs, drags, bought, lambs, events }: LogNumbers): string {
  const lines = [
    `玩了 ${at(now)}，一共 ${made} 团毛`,
    `甩：${shaken} 次抓起、${shakes} 下、${shakenPuffs} 团`,
    `拖：${Object.keys(drags).length ? Object.entries(drags).map(([to, n]) => `${place(to)} ${n} 次`).join('，') : '没有'}`,
    `生了 ${lambs.length} 只${lambs.length ? `（${lambs.map(at).join('、')}）` : ''}`,
    `买了 ${bought.length} 样：`,
    ...bought.map((b) => `  ${at(b.t)}  ${thing(b.id)}（${b.price}）`),
    '经过：',
    ...events.map((e) => {
      const head = `  ${at(e.t)}  `;
      if (e.what === 'shake') return `${head}甩 ${e.id} 号羊 ${e.times} 下，${e.puffs} 团`;
      if (e.what === 'drag') return `${head}拖 ${e.id} 号羊到${place(e.to)}${e.to === 'ground' ? `（${e.metres.toFixed(1)} 米）` : ''}`;
      if (e.what === 'buy') return `${head}买${thing(e.id)}（${e.price}）`;
      return `${head}${e.what === 'lamb' ? '小羊出生' : '买下盖布，第一关完'}`;
    }),
  ];
  return lines.join('\n');
}

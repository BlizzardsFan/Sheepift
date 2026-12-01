// ?dev=level3: a small panel at the bottom left (out of the way of the cloning machine; it folds)
// for trying the lines until the real shop comes. The money, how long a beat takes and who sets it,
// what holds the lines up, and one button for each upgrade there is something to buy of (its level
// and the price of the next; pressed, it is bought): as the shop's cards (hud/layout.ts), an upgrade
// of one level (the machines' own four, for now) has none, and gets one again when it has more
// levels (upgrades.ts LEVELS). Words for people trying it out only, not the game's own.
import type { Level3State, UpgradeName } from './api';
import { UPGRADES } from './api';
import { LEVELS } from './upgrades';

const NAMES: Record<UpgradeName, string> = {
  lines: '流水线条数',
  clone: '克隆机速度',
  speed: '全线提速',
  needleDose: '针剂升级（大罐头，算 2）',
  sprayThick: '喷雾升级（大羊毛，算 2）',
  rollersDense: '特·毛刷加密',
  cannerCans: '特·一只出几罐',
  woolStore: '毛仓',
  canStore: '罐头仓',
  truckEvery: '卡车班次（来得更勤）',
  truckSize: '卡车大小（皮卡→面包→大货）',
};

const SAYS: Record<string, string> = {
  clone: '克隆机',
  claw: '爪子',
  needle: '打针机',
  spray: '喷雾',
  rollers: '滚筒',
  canner: '罐头机',
  cans: '罐头仓',
  wool: '毛仓',
  pile: '小羊槽',
};

const CSS = `
#level3-panel{position:fixed;bottom:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:3px;width:220px;padding:7px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.9);color:#222;
  font:12px/1.25 system-ui,sans-serif;user-select:none}
#level3-panel button{font:inherit;padding:3px 5px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer;
  display:grid;grid-template-columns:1fr auto auto;gap:6px;text-align:left}
#level3-panel button:hover{background:#f0ebe0}
#level3-panel button.poor{color:#9a9188}
#level3-panel button.top{color:#9a9188;cursor:default}
#level3-panel .says{white-space:pre-line}
#level3-panel.shut>:not(:first-child){display:none}
`;

export interface Level3PanelDeps {
  state: () => Level3State;
  buy: (name: UpgradeName) => boolean;
  run: (seconds: number) => void;
}

export function installLevel3Panel(deps: Level3PanelDeps): { step(): void } {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'level3-panel';
  document.body.appendChild(root);

  const button = (name: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.level3 = name;
    b.addEventListener('click', () => {
      fn();
      b.blur();
      show();
    });
    root.appendChild(b);
    return b;
  };
  const fold = button('fold', () => root.classList.toggle('shut'));
  fold.textContent = '第三关 ▾';
  const says = document.createElement('div');
  says.className = 'says';
  root.appendChild(says);
  const rows = UPGRADES.filter((u) => LEVELS[u] > 1).map((u) => [u, button(u, () => void deps.buy(u))] as const);
  const skip = button('skip', () => deps.run(30));
  skip.textContent = '快进 30 秒';

  const show = (): void => {
    const s = deps.state();
    const m = s.bank;
    const money = `羊毛 ${m.wool.toFixed(0)} · 罐头 ${m.cans.toFixed(0)}${s.allTop ? ' · 全部满级' : ''}`;
    const held = s.stop ? `${SAYS[s.stop.at]}满了，等车` : s.beat.slowest ? `都在等${SAYS[s.beat.slowest]}` : '';
    says.textContent = `${money}\n一拍 ${s.beat.last.toFixed(1)} 秒${held ? ` · ${held}` : ''}\n小羊槽 ${s.stores.pile.count}/${s.stores.pile.cap} · 毛仓 ${s.stores.wool.count}/${s.stores.wool.cap} · 罐头仓 ${s.stores.cans.count}/${s.stores.cans.cap}\n路上卡车 ${s.trucks.length} 辆（排队 ${s.trucks.filter((t) => t.phase === 'queued').length}）`;
    for (const [u, b] of rows) {
      const up = s.upgrades[u];
      b.className = up.price === null ? 'top' : m.wool < up.price.wool || m.cans < up.price.cans ? 'poor' : '';
      b.replaceChildren(...[NAMES[u], `${up.level}/${up.top}`, up.price === null ? '满级' : `毛${up.price.wool} 罐${up.price.cans}`].map((t) => {
        const span = document.createElement('span');
        span.textContent = t;
        return span;
      }));
    }
  };
  show();
  let wait = 0;
  return {
    step() {
      // (a few times a second is enough for words)
      if (++wait % 6 === 0) show();
    },
  };
}

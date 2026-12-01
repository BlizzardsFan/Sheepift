// ?dev=level3: a few buttons for trying the third level out, under the level switch at the top left
// (src/dev/level-switch.ts, #level-switch): a lot of wool and cans, the stores topped up, everything bought,
// each upgrade put at any of its levels (up at once; down by opening the level again with the levels
// and the wool and cans it had), and the level from its start again. All of it
// goes through what the level gives tests (window.__game.level3, src/level3/index.ts); nothing is
// paid for. Words for people trying it out only, not the game's own.
import type { Ctx } from '../main';
import { keepFrameNow } from '../render/hold';
import type { Level3Tools } from '../level3/index';
import type { UpgradeName } from '../level3/api';
import { UPGRADES } from '../level3/api';
import { LEVELS } from '../level3/upgrades';
import type { DevParams } from './params';
import { musicTools } from '../audio/music';
import type { EndingChoice } from '../audio/music-tracks';

/** The rows: what the shop has to buy (more than one level), the whole line's speed first. */
const ORDER: UpgradeName[] = (['speed', ...UPGRADES.filter((u) => u !== 'speed')] as UpgradeName[]).filter((u) => LEVELS[u] > 1);

const NAMES: Record<UpgradeName, string> = {
  lines: '流水线',
  clone: '克隆机',
  speed: '整线速度',
  needleDose: '打针剂量',
  sprayThick: '喷雾加厚',
  rollersDense: '毛刷加密',
  cannerCans: '一只几罐',
  woolStore: '毛仓',
  canStore: '罐头仓',
  truckEvery: '车班次',
  truckSize: '车大小',
};

const CSS = `
#level3-tools{display:flex;flex-direction:column;gap:3px;margin-top:3px;padding-top:6px;border-top:1px solid #d6cfc0}
#level3-tools .head{font-weight:600;text-align:left}
#level3-tools.shut>:not(.head){display:none}
#level3-tools .acts{display:grid;grid-template-columns:1fr 1fr;gap:3px}
#level3-tools .up{display:grid;grid-template-columns:58px 1fr;gap:4px;align-items:center}
#level3-tools .lv{display:flex;gap:2px}
#level3-tools .lv button{min-width:22px;padding:2px 4px}
#level3-tools .endmusic{display:flex;gap:2px;align-items:center;justify-content:center;white-space:nowrap}
#level3-tools .endmusic button{min-width:22px;padding:2px 4px}
#level3-tools .endmusic button.pick{background:#e8cf8f;border-color:#9a7b2f;font-weight:700}
`;

type Level3Game = { level3?: Level3Tools };

const tools = (): Level3Tools | null => (window.__game as unknown as Level3Game | undefined)?.level3 ?? null;

/**
 * Going down a level opens the level again and puts back the levels and the wool and cans it had (put down
 * in place, what was made for more lines or bigger stores would be left over: sheep on a line gone,
 * a store holding more than its room). Kept here between the two pages.
 */
const CARRY = 'level3-tools.carry';
/** Open or folded, kept in this browser (folded at first: it covers the left of the picture). */
const OPEN = 'level3-tools.open';

interface Carry {
  levels: Partial<Record<UpgradeName, number>>;
  bank: { wool: number; cans: number };
}

function takeCarry(): Carry | null {
  try {
    const raw = sessionStorage.getItem(CARRY);
    sessionStorage.removeItem(CARRY);
    return raw ? (JSON.parse(raw) as Carry) : null;
  } catch {
    return null;
  }
}

export function installLevel3Tools(ctx: Ctx, params: DevParams): void {
  if (!params.dev.has('level3')) return;
  const { tune } = ctx;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'level3-tools';
  let carry = takeCarry();
  const again = (next: Carry | null): void => {
    try {
      if (next) sessionStorage.setItem(CARRY, JSON.stringify(next));
      else sessionStorage.removeItem(CARRY);
    } catch {
      // (no storage: it opens at the start)
    }
    keepFrameNow(ctx.time, ctx.renderer.domElement, tune.get('hold.freshMs'));
    window.location.reload();
  };
  /** An upgrade at a level: up at once, as if bought; down by opening the level again with it. */
  const setLevel = (t: Level3Tools, u: UpgradeName, level: number): void => {
    const s = t.state();
    if (level >= s.upgrades[u].level) {
      t.set(u, level);
      return;
    }
    const levels = Object.fromEntries(UPGRADES.map((n) => [n, s.upgrades[n].level])) as Record<UpgradeName, number>;
    levels[u] = level;
    again({ levels, bank: { ...s.bank } });
  };

  const button = (label: string, key: string, fn: (t: Level3Tools) => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.l3tool = key;
    b.addEventListener('click', () => {
      const t = tools();
      if (t) fn(t);
      b.blur();
      show();
    });
    return b;
  };

  let open = false;
  try {
    open = localStorage.getItem(OPEN) === '1';
  } catch {
    // (no storage: folded)
  }
  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'head';
  head.dataset.l3tool = 'fold';
  const fold = (): void => {
    root.classList.toggle('shut', !open);
    head.textContent = `第三关测试 ${open ? '▾' : '▸'}`;
  };
  head.addEventListener('click', () => {
    open = !open;
    try {
      localStorage.setItem(OPEN, open ? '1' : '0');
    } catch {
      // (not kept)
    }
    fold();
    head.blur();
  });
  fold();
  const acts = document.createElement('div');
  acts.className = 'acts';
  acts.append(
    button('很多毛和罐头', 'bank', (t) => {
      const add = tune.get('level3dev.bankAdd');
      const b = t.state().bank;
      t.setBank(b.wool + add, b.cans + add);
    }),
    button('很多货', 'goods', (t) => {
      const s = t.state();
      // up to a few short of full, so the lines do not stand for a full store at once
      const short = tune.get('level3dev.goodsShort');
      t.fill('wool', s.stores.wool.cap - short - s.stores.wool.count);
      t.fill('cans', s.stores.cans.cap - short - s.stores.cans.count);
    }),
    button('全部解锁', 'all', (t) => {
      for (const u of UPGRADES) t.set(u, LEVELS[u]);
    }),
    button('重来', 'restart', () => again(null)),
    // (everything at its top, the wool and cans for the "?", and the "?" pressed once it is up: the end as in the game)
    button('过关 →', 'pass', (t) => t.pass()),
  );
  // (the ending's music, E or D: the next ending plays it, or it takes over at once if the ending's piece is on)
  const endMusic = document.createElement('div');
  endMusic.className = 'endmusic';
  endMusic.dataset.l3tool = 'endmusic';
  const endLabel = document.createElement('span');
  endLabel.textContent = '结尾音乐';
  endMusic.append(endLabel);
  const endButtons = (['e', 'd'] as EndingChoice[]).map((pick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = pick.toUpperCase();
    b.dataset.l3tool = `endmusic:${pick}`;
    b.addEventListener('click', () => {
      musicTools()?.setEndingPiece(pick);
      b.blur();
      showEnd();
    });
    endMusic.append(b);
    return { pick, b };
  });
  const showEnd = (): void => {
    const now = musicTools()?.endingPiece() ?? null;
    for (const { pick, b } of endButtons) b.className = pick === now ? 'pick' : '';
  };
  acts.append(endMusic);
  root.append(head, acts);

  const rows: { u: UpgradeName; buttons: HTMLButtonElement[] }[] = [];
  for (const u of ORDER) {
    const row = document.createElement('div');
    row.className = 'up';
    row.dataset.l3up = u;
    const name = document.createElement('span');
    name.textContent = NAMES[u];
    const lv = document.createElement('div');
    lv.className = 'lv';
    const buttons: HTMLButtonElement[] = [];
    for (let l = 1; l <= LEVELS[u]; l++) {
      const b = button(String(l), `${u}:${l}`, (t) => setLevel(t, u, l));
      lv.appendChild(b);
      buttons.push(b);
    }
    row.append(name, lv);
    root.appendChild(row);
    rows.push({ u, buttons });
  }

  const show = (): void => {
    showEnd();
    const t = tools();
    if (!t) return;
    const s = t.state();
    for (const { u, buttons } of rows) {
      const level = s.upgrades[u].level;
      buttons.forEach((b, i) => (b.className = i + 1 === level ? 'pick' : ''));
    }
  };

  // under the level switch's own rows (it is made before this, src/dev/index.ts)
  const host = document.getElementById('level-switch');
  (host ?? document.body).appendChild(root);
  let wait = 0;
  ctx.time.onTick(() => {
    // (the level's tools are there from its first frame: what was carried over goes in then)
    const t = carry ? tools() : null;
    if (t && carry) {
      for (const u of UPGRADES) if (carry.levels[u]) t.set(u, carry.levels[u]);
      if (carry.bank) t.setBank(carry.bank.wool, carry.bank.cans);
      carry = null;
      wait = 0;
    }
    // (a few times a second is enough)
    if (++wait % 6 === 1) show();
  });
}

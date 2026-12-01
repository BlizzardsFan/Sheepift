// The ?tune panel: one control per entry in tune.all(), drawn from the entry's kind, so it
// never needs to know which values exist. Open / close with the ` key or ?tune in the URL.
//
// A strip on the right (drag its left edge to resize, x to hide). Groups fold, a search box
// filters by path, every row has a reset-to-default button. Save stores the values that differ
// from the defaults in this browser and copies them as `group.key = value` lines; Load reads
// them back; Reset all goes back to the defaults (the saved copy stays until the next Save).

import type { Tune } from '../config/tune';
import type { TuneItem, TuneValue } from '../config/tune-core';
import {
  RELOAD_PATHS,
  changedItems,
  changedSnapshot,
  countValues,
  formatSaveText,
  readSaved,
  writeSaved,
} from './saved';

export interface TunePanelOptions {
  /** Open as soon as it is installed (?tune). */
  open: boolean;
  /** Saved values applied on load that differ from the defaults (0: none, or ?test=1). */
  savedApplied: number;
  /** ?test=1: never show the saved-values badge. */
  test: boolean;
  /** URL parameters that could not be read, shown at the top. */
  ignored: readonly string[];
}

export interface TunePanel {
  readonly element: HTMLElement;
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
}

const WIDTH_KEY = 'paper-pasture.tune.panel-width';
const MIN_W = 240;
const MAX_W = 720;

const CSS = `
#tune-panel{position:fixed;top:0;right:0;bottom:0;z-index:20;display:none;flex-direction:column;
  background:rgba(250,247,240,.96);color:#222;border-left:1px solid #b9b2a3;box-shadow:-2px 0 8px rgba(0,0,0,.12);
  font:12px/1.35 system-ui,-apple-system,sans-serif;}
#tune-panel.open{display:flex}
#tune-panel *{box-sizing:border-box}
#tune-panel .tp-grip{position:absolute;left:-4px;top:0;bottom:0;width:8px;cursor:ew-resize}
#tune-panel .tp-head{padding:8px 10px 6px;border-bottom:1px solid #d8d1c2;display:flex;flex-direction:column;gap:6px}
#tune-panel .tp-title{display:flex;align-items:center;gap:6px;font-weight:600;font-size:13px}
#tune-panel .tp-title span{flex:1}
#tune-panel button{font:inherit;padding:2px 8px;border:1px solid #9d9585;border-radius:3px;background:#fff;color:#222;cursor:pointer}
#tune-panel button:hover{background:#f0ebe0}
#tune-panel button:disabled{opacity:.35;cursor:default}
#tune-panel .tp-actions{display:flex;gap:6px}
#tune-panel .tp-status{padding:4px 6px;border-radius:3px;background:#eee8dc}
#tune-panel .tp-status.saved{background:#ffe08a;font-weight:600}
#tune-panel .tp-status:empty{display:none}
#tune-panel .tp-warn{color:#9a3b00}
#tune-panel .tp-warn:empty{display:none}
#tune-panel textarea{width:100%;height:88px;font:11px/1.3 ui-monospace,Menlo,monospace;resize:vertical}
#tune-panel input[type=search]{width:100%;font:inherit;padding:3px 6px}
#tune-panel .tp-body{flex:1;overflow-y:auto;padding:4px 10px 12px}
#tune-panel details{border-bottom:1px solid #e3ddd0;padding:4px 0}
#tune-panel summary{cursor:pointer;font-weight:600;padding:2px 0}
#tune-panel .tp-row{display:grid;grid-template-columns:minmax(70px,34%) 1fr auto;align-items:center;gap:6px;padding:3px 0}
#tune-panel .tp-row.hidden{display:none}
#tune-panel .tp-key{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tune-panel .tp-row.changed .tp-key{font-weight:700;color:#7a3d00}
#tune-panel .tp-ctl{display:flex;align-items:center;gap:4px;min-width:0;flex-wrap:wrap}
#tune-panel .tp-ctl input[type=range]{flex:1;min-width:60px}
#tune-panel .tp-ctl input[type=number]{width:64px;font:inherit}
#tune-panel .tp-ctl input[type=text]{width:72px;font:11px ui-monospace,Menlo,monospace}
#tune-panel .tp-ctl input[type=color]{width:32px;height:20px;padding:0;border:1px solid #9d9585}
#tune-panel .tp-ctl button.on{background:#3b6fd8;border-color:#3b6fd8;color:#fff}
#tune-panel .tp-reset{padding:0 5px}
#tune-panel .tp-reload{font-size:10px;color:#9a3b00;white-space:nowrap}
#tune-badge{position:fixed;right:10px;bottom:10px;z-index:19;padding:3px 8px;border-radius:10px;border:1px solid #9d9585;
  background:#ffe08a;color:#222;font:600 11px system-ui,-apple-system,sans-serif;cursor:pointer;display:none}
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(node, props);
  node.append(...kids);
  return node;
}

function readWidth(): number {
  try {
    const n = Number(window.localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(n) && n >= MIN_W && n <= MAX_W) return n;
  } catch {
    /* storage blocked: use the default */
  }
  return 340;
}

function writeWidth(w: number): void {
  try {
    window.localStorage.setItem(WIDTH_KEY, String(Math.round(w)));
  } catch {
    /* storage blocked: the width just is not remembered */
  }
}

/** Decimal places of a step, so 0.01 shows 2 places. */
function decimals(step: number): number {
  const s = String(step);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function installTunePanel(tune: Tune, opts: TunePanelOptions): TunePanel {
  document.head.append(el('style', { textContent: CSS }));
  // The typed paths only matter to scene code; the panel works on plain strings.
  const set = tune.set as (path: string, value: TuneValue) => void;
  const reset = tune.reset as (path?: string) => void;

  const root = el('aside', { id: 'tune-panel' });
  root.style.width = `${readWidth()}px`;
  const badge = el('button', { id: 'tune-badge', type: 'button', title: 'Open the tune panel (`)' });

  // ---- header -------------------------------------------------------------------------
  const closeBtn = el('button', { type: 'button', textContent: '×', title: 'Hide (`)' });
  const saveBtn = el('button', { type: 'button', textContent: 'Save', title: 'Store changed values in this browser and copy them as text' });
  const loadBtn = el('button', { type: 'button', textContent: 'Load', title: 'Read back the values saved in this browser' });
  const resetAllBtn = el('button', { type: 'button', textContent: 'Reset all', title: 'Every value back to its default' });
  const status = el('div', { className: 'tp-status' });
  const warn = el('div', { className: 'tp-warn' });
  const output = el('textarea', { readOnly: true, spellcheck: false });
  output.style.display = 'none';
  const search = el('input', { type: 'search', placeholder: 'Search, e.g. light or paper.color' });
  const head = el(
    'div',
    { className: 'tp-head' },
    el('div', { className: 'tp-title' }, el('span', {}, 'Tune'), closeBtn),
    el('div', { className: 'tp-actions' }, saveBtn, loadBtn, resetAllBtn),
    status,
    warn,
    output,
    search,
  );
  const body = el('div', { className: 'tp-body' });
  const grip = el('div', { className: 'tp-grip', title: 'Drag to resize' });
  root.append(grip, head, body);

  if (opts.ignored.length) warn.textContent = `Ignored URL parameters: ${opts.ignored.join(', ')}`;

  const setStatus = (text: string, saved = false): void => {
    status.textContent = text;
    status.classList.toggle('saved', saved);
  };
  const changedCount = (): number => changedItems(tune.all()).length;
  if (opts.savedApplied > 0) {
    setStatus(
      `Using values saved in this browser (${opts.savedApplied} differ from defaults) · 正在用本机存的值（${opts.savedApplied} 个和默认不同）`,
      true,
    );
  }

  // ---- rows -----------------------------------------------------------------------------
  const rows = new Map<string, { row: HTMLElement; update: (item: TuneItem) => void }>();
  const groups = new Map<string, HTMLDetailsElement>();

  const buildControl = (item: TuneItem): { ctl: HTMLElement; update: (item: TuneItem) => void } => {
    const ctl = el('div', { className: 'tp-ctl' });
    switch (item.kind) {
      case 'number': {
        const range = el('input', { type: 'range', min: String(item.min), max: String(item.max), step: String(item.step) });
        const num = el('input', { type: 'number', min: String(item.min), max: String(item.max), step: String(item.step) });
        range.dataset.path = item.path;
        num.dataset.path = item.path;
        const places = decimals(item.step ?? 1);
        range.addEventListener('input', () => set(item.path, Number(range.value)));
        num.addEventListener('change', () => {
          const v = Number(num.value);
          if (num.value !== '' && Number.isFinite(v)) set(item.path, v);
          else num.value = String(tune.all().find((i) => i.path === item.path)?.value);
        });
        ctl.append(range, num);
        return {
          ctl,
          update: (it) => {
            range.value = String(it.value);
            if (document.activeElement !== num) num.value = (it.value as number).toFixed(places);
          },
        };
      }
      case 'color': {
        const pick = el('input', { type: 'color' });
        const hex = el('input', { type: 'text', maxLength: 7, spellcheck: false });
        pick.dataset.path = item.path;
        hex.dataset.path = item.path;
        pick.addEventListener('input', () => set(item.path, pick.value));
        hex.addEventListener('change', () => {
          const v = hex.value.trim();
          const full = v.startsWith('#') ? v : `#${v}`;
          if (/^#[0-9a-f]{6}$/i.test(full)) set(item.path, full.toLowerCase());
          else hex.value = String(tune.all().find((i) => i.path === item.path)?.value);
        });
        ctl.append(pick, hex);
        return {
          ctl,
          update: (it) => {
            pick.value = String(it.value);
            if (document.activeElement !== hex) hex.value = String(it.value);
          },
        };
      }
      case 'option': {
        const buttons = (item.options ?? []).map((o) => {
          const b = el('button', { type: 'button', textContent: o });
          b.dataset.path = item.path;
          b.dataset.value = o;
          b.addEventListener('click', () => set(item.path, o));
          return b;
        });
        ctl.append(...buttons);
        return { ctl, update: (it) => buttons.forEach((b) => b.classList.toggle('on', b.dataset.value === it.value)) };
      }
      case 'toggle': {
        const box = el('input', { type: 'checkbox' });
        box.dataset.path = item.path;
        box.addEventListener('change', () => set(item.path, box.checked));
        ctl.append(box);
        return { ctl, update: (it) => (box.checked = it.value === true) };
      }
    }
  };

  for (const item of tune.all()) {
    let group = groups.get(item.group);
    if (!group) {
      group = el('details', { open: true }, el('summary', { textContent: item.group }));
      group.dataset.group = item.group;
      groups.set(item.group, group);
      body.append(group);
    }
    const label = el('div', { className: 'tp-key', textContent: item.key, title: item.path });
    const { ctl, update: updateCtl } = buildControl(item);
    if (RELOAD_PATHS.has(item.path)) {
      ctl.append(el('span', { className: 'tp-reload', textContent: 'reload to apply · 刷新后生效' }));
    }
    const resetBtn = el('button', { type: 'button', className: 'tp-reset', textContent: '↺', title: 'Back to default' });
    resetBtn.addEventListener('click', () => reset(item.path));
    const row = el('div', { className: 'tp-row' }, label, ctl, resetBtn);
    row.dataset.path = item.path;
    const update = (it: TuneItem): void => {
      updateCtl(it);
      const changed = it.value !== it.default;
      row.classList.toggle('changed', changed);
      resetBtn.disabled = !changed;
      resetBtn.title = changed ? `Back to default (${String(it.default)})` : 'At default';
    };
    update(item);
    rows.set(item.path, { row, update });
    group.append(row);
  }

  tune.onChange((path) => {
    const item = tune.all().find((i) => i.path === path);
    if (item) rows.get(path)?.update(item);
  });

  // ---- search ---------------------------------------------------------------------------
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    for (const [path, { row }] of rows) row.classList.toggle('hidden', q !== '' && !path.toLowerCase().includes(q));
    for (const group of groups.values()) {
      const any = [...group.querySelectorAll('.tp-row')].some((r) => !r.classList.contains('hidden'));
      group.style.display = any ? '' : 'none';
      if (q) group.open = true;
    }
  });

  // ---- buttons --------------------------------------------------------------------------
  const savedCount = (): number => {
    const saved = readSaved();
    return saved ? countValues(saved) : 0;
  };
  const refreshBadge = (): void => {
    const n = opts.test ? 0 : savedCount();
    badge.textContent = `tune: ${n} saved`;
    badge.style.display = !panel.isOpen() && n > 0 ? 'block' : 'none';
  };

  saveBtn.addEventListener('click', () => {
    const items = tune.all();
    const text = formatSaveText(items);
    const n = changedItems(items).length;
    const stored = writeSaved(changedSnapshot(items));
    output.value = text;
    output.style.display = '';
    output.select();
    void copy(text).then((copied) => {
      const where = stored ? `Saved ${n} in this browser` : 'Could not save in this browser (storage blocked)';
      const clip = copied ? 'text copied' : 'copy the text below';
      setStatus(`${where}; ${clip} · 已存 ${n} 个和默认不同的值${copied ? '，已复制' : '，请手动复制下面的文字'}`);
    });
    refreshBadge();
  });

  loadBtn.addEventListener('click', () => {
    const saved = readSaved();
    if (!saved) {
      setStatus('Nothing saved in this browser · 本机没有存的值');
      return;
    }
    reset();
    tune.import(saved);
    const n = changedCount();
    setStatus(`Using values saved in this browser (${n} differ from defaults) · 正在用本机存的值（${n} 个和默认不同）`, true);
  });

  resetAllBtn.addEventListener('click', () => {
    reset();
    setStatus('All values at defaults; the saved copy is kept (Load brings it back) · 已全部恢复默认，本机存的值还在');
  });

  // ---- open / close / resize ------------------------------------------------------------
  // While open, the page gives the panel its strip: a right margin on body, which main.ts
  // measures for the canvas size, so the picture shrinks instead of being covered.
  const reserve = (): void => {
    const w = root.getBoundingClientRect().width;
    document.body.style.marginRight = root.classList.contains('open') && w > 0 ? `${w}px` : '';
  };
  const panel: TunePanel = {
    element: root,
    isOpen: () => root.classList.contains('open'),
    open() {
      root.classList.add('open');
      reserve();
      refreshBadge();
    },
    close() {
      root.classList.remove('open');
      reserve();
      refreshBadge();
    },
    toggle() {
      if (panel.isOpen()) panel.close();
      else panel.open();
    },
  };

  // (the developer tools shown or hidden by C + V + U, src/dev/chord.ts: hidden, the strip is 0 wide)
  window.addEventListener('devui', reserve);
  closeBtn.addEventListener('click', () => panel.close());
  badge.addEventListener('click', () => panel.open());

  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => {
      const w = Math.min(MAX_W, Math.max(MIN_W, window.innerWidth - ev.clientX));
      root.style.width = `${w}px`;
      reserve();
    };
    const up = (): void => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      writeWidth(root.getBoundingClientRect().width);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && ['text', 'search'].includes((t as HTMLInputElement).type)))) return;
    e.preventDefault();
    panel.toggle();
  });

  document.body.append(root, badge);
  if (opts.open) panel.open();
  else refreshBadge();
  return panel;
}

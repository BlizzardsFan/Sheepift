// ?dev=idle: a column of buttons at the top left of the page. Each has the one sheep on the map
// do one of its idle moments once (src/sheep/idle.ts), or changes how much wool it has, or turns
// it, so every moment can be looked at with any coat and from any side. Everything goes through
// window.__game, as a test would.

interface Row {
  id: number;
  x: number;
  z: number;
  heading: number;
  mass: number;
  fleece: number;
  fleeceCap: number;
  layers?: number;
  idle?: string | null;
  asleep?: boolean;
}

/** Where the sheep stands at the start (and "back"): left of the middle of the picture, a little below it, side on, with room to run to the right. */
export const IDLE_SPOT = { x: -3.5, z: 4.5, heading: Math.PI / 2 };

const MOMENTS: readonly (readonly [string, string])[] = [
  ['look', '转头'],
  ['stretch', '伸懒腰'],
  ['rear', '蹬一下'],
  ['dash', '冲刺'],
  ['bound', '蹦着冲'],
  ['shake', '抖一下毛'],
  ['nap', '趴下睡觉'],
  ['wake', '叫醒'],
];

const CSS = `
#idle-panel{position:fixed;top:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:4px;width:150px;white-space:nowrap;
  font:12px/1.2 system-ui,sans-serif;user-select:none}
#idle-panel button{font:inherit;padding:4px 10px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer;text-align:left}
#idle-panel button:hover{background:#f0ebe0}
#idle-panel button.no{background:#f6d6cf}
#idle-panel .ip-row{display:flex;gap:4px}
#idle-panel .ip-row button{flex:1;text-align:center;padding:4px 2px}
#idle-panel .ip-note{padding:2px 4px;border-radius:3px;background:rgba(255,253,246,.85);color:#333}
`;

export function installIdlePanel(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'idle-panel';
  document.body.appendChild(root);

  const sheep = (): Row | undefined => (window.__game.state().sheep as Row[])[0];
  const button = (label: string, name: string, parent: HTMLElement, act: (s: Row) => boolean | void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.idle = name;
    b.addEventListener('click', () => {
      const s = sheep();
      const ok = s ? act(s) : false;
      // (it could not: the button says so for a moment)
      if (ok === false) {
        b.classList.add('no');
        window.setTimeout(() => b.classList.remove('no'), 400);
      }
      b.blur();
    });
    parent.appendChild(b);
    return b;
  };
  const row = (): HTMLElement => {
    const r = document.createElement('div');
    r.className = 'ip-row';
    root.appendChild(r);
    return r;
  };

  for (const [name, label] of MOMENTS) button(label, name, root, (s) => window.__game.idle(s.id, name));

  // Wool: a layer less, a layer more (a layer is as many puffs as the sheep's mass).
  const note = document.createElement('div');
  note.className = 'ip-note';
  const layersOf = (s: Row): number => s.layers ?? Math.floor(s.fleece / Math.max(s.mass, 1) + 1e-9);
  const full = (s: Row): number => Math.round(s.fleeceCap / Math.max(s.mass, 1));
  const wool = row();
  button('毛量 −', 'less', wool, (s) => window.__game.setFleece(s.id, Math.max(0, layersOf(s) - 1) * s.mass));
  button('毛量 +', 'more', wool, (s) => window.__game.setFleece(s.id, Math.min(full(s), layersOf(s) + 1) * s.mass));
  root.appendChild(note);
  const place = row();
  button('转个方向', 'turn', place, (s) => window.__game.stand(s.id, s.x, s.z, s.heading + Math.PI / 4));
  button('回原位', 'back', place, (s) => window.__game.stand(s.id, IDLE_SPOT.x, IDLE_SPOT.z, IDLE_SPOT.heading));

  const names = new Map(MOMENTS);
  const show = (): void => {
    const s = window.__game.ready ? sheep() : undefined;
    if (s) note.textContent = `毛量 ${layersOf(s)} / ${full(s)}${s.idle ? `　${s.asleep ? '睡着了' : (names.get(s.idle) ?? s.idle)}` : ''}`;
  };
  window.setInterval(show, 150);
}

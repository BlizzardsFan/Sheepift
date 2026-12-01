// ?sfx=board: a paper list over the game of every sound key, by part of the game, with what plays
// for it now (its own files, what stands in, or nothing); a click plays it (a loop: again to stop
// it), and the sounds heard last are listed under it. For listening, not part of the game.

export interface BoardTools {
  keys(): { key: string; area: string; files: string[]; instead: string | null; plays: string | null; loop: boolean; silenced: boolean }[];
  play(key: string): string | null;
  stop(key: string): void;
  recent(): { at: number; key: string; played: string | null }[];
  holding(): string[];
  setOff(key: string, on: boolean): void;
  isOff(key: string): boolean;
}

export function installSfxBoard(tools: BoardTools, search = window.location.search): void {
  if (new URLSearchParams(search).get('sfx') !== 'board') return;
  const root = document.createElement('div');
  root.dataset.sfxBoard = '';
  root.style.cssText =
    'position:fixed;left:8px;top:8px;bottom:8px;width:330px;overflow:auto;z-index:99999;background:rgba(251,246,236,0.96);color:#3a2a33;font:12px/1.35 system-ui,sans-serif;border:1.5px solid #3a2a33;border-radius:6px;padding:6px 8px;';
  document.body.appendChild(root);
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;gap:6px;align-items:center;position:sticky;top:-6px;background:inherit;padding:2px 0 4px;';
  const title = document.createElement('b');
  title.textContent = 'Sounds';
  const fold = document.createElement('button');
  fold.textContent = 'hide';
  head.append(title, fold);
  root.appendChild(head);
  const list = document.createElement('div');
  const log = document.createElement('pre');
  log.style.cssText = 'white-space:pre-wrap;margin:6px 0 0;font:11px/1.3 ui-monospace,monospace;border-top:1px solid #3a2a33;padding-top:4px;';
  root.append(list, log);
  fold.addEventListener('click', () => {
    const off = list.style.display !== 'none';
    list.style.display = off ? 'none' : '';
    log.style.display = off ? 'none' : '';
    root.style.bottom = off ? 'auto' : '8px';
    fold.textContent = off ? 'show' : 'hide';
  });

  const draw = (): void => {
    list.textContent = '';
    let area = '';
    for (const k of tools.keys()) {
      if (k.area !== area) {
        area = k.area;
        const h = document.createElement('div');
        h.textContent = area;
        h.style.cssText = 'font-weight:700;margin:6px 0 2px;';
        list.appendChild(h);
      }
      const line = document.createElement('div');
      line.style.cssText = 'display:flex;align-items:center;gap:3px;';
      const keep = document.createElement('input');
      keep.type = 'checkbox';
      keep.checked = !tools.isOff(k.key);
      keep.title = 'on in the game';
      keep.addEventListener('change', () => tools.setOff(k.key, !keep.checked));
      const row = document.createElement('button');
      const own = k.files.length > 0;
      row.style.cssText = `display:block;width:100%;text-align:left;border:0;border-radius:3px;padding:1px 4px;margin:1px 0;cursor:pointer;background:${own ? '#d9ecc9' : k.plays ? '#f3e2b8' : '#eee'};color:#3a2a33;`;
      row.textContent = `${k.loop ? '⟳ ' : ''}${k.key}  ${own ? `${k.files.length} file${k.files.length > 1 ? 's' : ''}` : k.plays ? `(stand-in: ${k.plays})` : '(none)'}${k.silenced ? '  — off in the game' : ''}`;
      if (k.silenced) row.style.textDecoration = 'line-through';
      row.addEventListener('click', () => {
        if (k.loop && tools.holding().includes(k.key)) tools.stop(k.key);
        else tools.play(k.key);
      });
      line.append(keep, row);
      list.appendChild(line);
    }
  };
  draw();
  setInterval(() => {
    const now = performance.now() / 1000;
    log.textContent = tools
      .recent()
      .slice(-14)
      .reverse()
      .map((r) => `${(now - r.at).toFixed(1).padStart(5)}s  ${r.key}${r.played === null ? '  (no file)' : r.played !== r.key ? `  → ${r.played}` : ''}`)
      .join('\n');
  }, 300);
}

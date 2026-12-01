// What the level before leaves over the change for the next to take up (index.html's inline script
// puts these up on a page of its own, but only under a kept frame, which a frame in one page has
// none of): the paper turning to the third level's colour, and the first level's carried cloud.
// Put up in the next level's frame as it arrives, the same way, from the same keys.

/** In `doc` (the next level's frame), as index.html would: the paper fade and the carried cloud, if the level before left them. */
export function carryOver(doc: Document, win: Window): void {
  const store = win.sessionStorage;
  const take = <T>(key: string): T | null => {
    try {
      const v = JSON.parse(store.getItem(key) || 'null') as T | null;
      store.removeItem(key);
      return v;
    } catch {
      return null;
    }
  };

  const fade = take<{ by?: unknown; at: number; ms: number }>('paper-fade');
  if (fade && typeof fade.by === 'string' && Date.now() - fade.at < 15000) {
    const f = doc.createElement('div');
    f.id = 'paper-fade';
    f.dataset.fade = JSON.stringify(fade);
    const u = fade.ms > 0 ? Math.min(1, Math.max(0, (Date.now() - fade.at) / fade.ms)) : 1;
    f.style.cssText =
      'position:fixed;inset:0;margin:0;pointer-events:none;z-index:2147483647;mix-blend-mode:multiply;will-change:opacity;' + `background:${fade.by};opacity:${u}`;
    doc.body.appendChild(f);
    if (u < 1 && f.animate) f.animate([{ opacity: u }, { opacity: 1 }], { duration: (1 - u) * fade.ms, fill: 'forwards' });
    win.setTimeout(() => f.remove(), 10000);
  }

  const cloud = take<{ url?: unknown; until: number; vw: number; vh: number; vx: number; vy: number; left: number; top: number; width: number; height: number; at: number }>('held-cloud');
  if (!cloud || typeof cloud.url !== 'string' || !(Date.now() < cloud.until)) return;
  if (cloud.vw !== win.innerWidth || cloud.vh !== win.innerHeight) return;
  const c = doc.createElement('img');
  c.id = 'held-cloud';
  c.alt = '';
  c.decoding = 'sync';
  c.dataset.vx = String(cloud.vx);
  c.dataset.vy = String(cloud.vy);
  c.style.cssText =
    'position:fixed;margin:0;padding:0;border:0;pointer-events:none;z-index:2147483647;will-change:transform;' +
    `left:${cloud.left}px;top:${cloud.top}px;width:${cloud.width}px;height:${cloud.height}px`;
  c.src = cloud.url;
  doc.body.appendChild(c);
  // (it has been moving since the level before lifted it: on from there)
  const since = Math.max(0, (Date.now() - cloud.at) / 1000);
  const go = 30;
  if (c.animate)
    c.animate([{ transform: `translate(${cloud.vx * since}px,${cloud.vy * since}px)` }, { transform: `translate(${cloud.vx * (since + go)}px,${cloud.vy * (since + go)}px)` }], { duration: go * 1000, fill: 'forwards' });
  win.setTimeout(() => c.remove(), 20000);
}

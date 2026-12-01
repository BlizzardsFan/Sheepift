// ?dev=level1: a button at the bottom left that copies what the player did so far, in words
// (src/market/log.ts; __game.level1log()).
const CSS = `
#level1-log{position:fixed;left:8px;bottom:8px;z-index:19;font:12px/1.2 system-ui,sans-serif;padding:4px 10px;border:1px solid #9d9585;
  border-radius:4px;background:#fffdf6;color:#222;cursor:pointer;opacity:.75;user-select:none}
#level1-log:hover{opacity:1}
`;

export function installLevel1Log(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const b = document.createElement('button');
  b.id = 'level1-log';
  b.type = 'button';
  const label = '复制操作记录';
  b.textContent = label;
  b.addEventListener('click', () => {
    const text = window.__game.level1log().text;
    const say = (ok: boolean): void => {
      b.textContent = ok ? '复制好了' : '复制不了，记录在控制台';
      if (!ok) console.info(text);
      setTimeout(() => (b.textContent = label), 1500);
    };
    // (no clipboard on a page that is not served securely)
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => say(true), () => say(false));
    else say(false);
  });
  document.body.appendChild(b);
}

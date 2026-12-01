// ?dev=music: a small box at the bottom left for listening to the level music: what plays and
// where it is in it, and buttons to jump to 10 s before its end, to go on to the next piece now,
// to fade it out as the level's last card does (the page stays), and to buy the last card (the
// level goes on to the next as in the game: the first level's "?", the second's belt, the third's
// ending). window.__game.music does the first three (src/audio/music.ts).
import type { MusicTools } from '../audio/music';

export function installMusicPanel(music: MusicTools): void {
  const box = document.createElement('div');
  box.id = 'music-panel';
  box.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:60;background:rgba(255,252,245,.92);border:1px solid #b9ad97;border-radius:8px;padding:6px 8px;font:13px/1.4 system-ui,sans-serif;color:#222;min-width:230px';
  const text = document.createElement('div');
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:6px;margin-top:4px;flex-wrap:wrap';
  const button = (label: string, fn: () => void): void => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:inherit;padding:2px 8px;border-radius:6px;border:1px solid #b9ad97;background:#f3ecdf;cursor:pointer';
    // (its own press: the game under it does not get it)
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', fn);
    row.append(b);
  };
  button('end - 10 s', () => music.nearEnd(10));
  button('next', () => music.next());
  button('fade out only', () => music.leave());
  button('buy last card', () => {
    const game = window.__game as unknown as { emit(t: string, e: unknown): void; ending?: { start(): boolean } };
    const level = music.state().level;
    if (level === 'level1') game.emit('market:buy', { id: 'cloth', thing: 'cloth', level: 1, price: 0 });
    else if (level === 'level2') game.emit('market:buy', { id: 'belt', thing: 'belt', level: 1, price: 0 });
    else game.ending?.start();
  });
  box.append(text, row);
  document.body.append(box);
  const fmt = (s: number | null): string => (s === null ? '--' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
  const draw = (): void => {
    const s = music.state();
    const playing = s.playing.map((p) => `${p.id} ${fmt(p.at)} ${Math.round(p.gain * 100)}%${p.fadingOut ? ' out' : ''}`).join(' / ') || '(quiet)';
    const why = !s.unlocked ? ' — click once for sound' : s.blocked ? ' — refused, click' : '';
    text.textContent = `${s.level} · ${s.mode} · ${s.phase}${why}\n${playing}`;
    text.style.whiteSpace = 'pre';
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

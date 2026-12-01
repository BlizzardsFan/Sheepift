// Ways to make wool without shearing a sheep, for working on the puffs and the counter:
//   ?dev=wool   a burst pops in the middle of the picture as the page starts
//   W key       a burst on a random sheep (dev server, ?test=1 and ?dev=wool pages only)
import type { Ctx } from '../main';

interface SheepRow {
  id: number;
  x: number;
  y: number;
  z: number;
}

export function installWoolDev({ bus, tune }: Ctx): void {
  const params = window.__game?.params;
  if (!params) return;
  const wool = params.dev.has('wool');

  if (wool) {
    // The camera aims at (0, 0, lookZ): that is the middle of the picture.
    bus.emit('sheep:shear', { id: -1, x: 0, y: 1, z: tune.get('camera.lookZ'), puffs: tune.get('wool.devBurst') });
  }

  if (!(import.meta.env.DEV || params.test || wool)) return;
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'w' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
    const sheep = window.__game.state().sheep as SheepRow[];
    if (sheep.length === 0) return;
    const s = sheep[Math.floor(Math.random() * sheep.length)];
    // About the middle of its wool.
    bus.emit('sheep:shear', { id: s.id, x: s.x, y: s.y + tune.get('sheepLook.clear') + tune.get('sheepLook.height') / 2, z: s.z, puffs: tune.get('wool.devKey') });
  });
}

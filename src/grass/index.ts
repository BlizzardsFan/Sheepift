import type { Ctx } from '../main';
import type { Ground } from '../world/ground';
import { installBlades } from './blades/index';
import { installCards } from './cards/index';
import { installFlowers } from './flowers/index';
import { installShellGrass } from './shell/index';
import { installTufts } from './tufts/index';

/** Which grass is drawn on top of the ground. 'paint' is the flat painted look. */
export type GrassKind = 'paint' | 'tufts' | 'shell' | 'cards' | 'blades';

export function installGrass(ctx: Ctx, ground: Ground, kind: GrassKind): void {
  switch (kind) {
    case 'paint':
      return;
    case 'tufts':
      installTufts(ctx, ground);
      return;
    case 'shell':
      installShellGrass(ctx, ground);
      return;
    case 'cards':
      installCards(ctx, ground);
      installFlowers(ctx, ground);
      return;
    case 'blades':
      installBlades(ctx, ground);
      installFlowers(ctx, ground);
      return;
  }
}

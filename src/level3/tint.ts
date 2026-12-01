// The colours of what an upgraded machine makes (plain strings, no three.js): the spray's own
// upgrade changes its tonic and its puffs, and the band round the block pressed from the wool it
// gave (the wool itself stays white, on the sheep and as a block); the needle's changes its potion
// and the can from the bigger sheep. So each level bought is seen in what that machine hands on,
// down to the stores and the trucks. The values are in the tune group level3tint;
// ?variant=l3tint=old draws it all as it was before (an upgraded machine's liquid as the plain one,
// a big block and a big can a little yellower).
import type { Tune } from '../config/tune';

export interface Shades {
  light: string;
  mid: string;
  dark: string;
}

export interface UpgradeTints {
  /** The spray's tonic, and its puffs of water. */
  tonic: Shades;
  mist: string;
  /** The needle's potion. */
  potion: Shades;
  /** A big can: what its red is painted, what the rest of it is multiplied by. */
  canRim: string;
  canBody: string;
  /** The band round a big block of wool. */
  band: string;
}

/** Whether an upgraded machine's things have their own colours (not with ?variant=l3tint=old). */
export function tintsOn(tune: Tune): boolean {
  return !tune.get('level3tint.old');
}

export function upgradeTints(tune: Tune): UpgradeTints {
  const c = (k: string): string => tune.get(`level3tint.${k}` as 'level3tint.mist');
  return {
    tonic: { light: c('tonicLight'), mid: c('tonicMid'), dark: c('tonicDark') },
    mist: c('mist'),
    potion: { light: c('potionLight'), mid: c('potionMid'), dark: c('potionDark') },
    canRim: c('canRim'),
    canBody: c('canBody'),
    band: c('band'),
  };
}

/** What ?variant=l3tint=old|new asks for, or null: keep the tune value. */
export function tintVariant(search: string): 'old' | 'new' | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((s) => s.trim().toLowerCase());
      if (name === 'l3tint' && (setting === 'old' || setting === 'new')) return setting;
    }
  }
  return null;
}

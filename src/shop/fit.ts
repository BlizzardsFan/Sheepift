// The strip's sizes from tune and its scale for a window: shared by the strip itself and by the
// camera, which keeps the map clear of it in a narrow window.
import type { Tune } from '../config/tune';
import { counterScale } from '../hud/layout';
import { fitStripScale } from './layout';
import type { StripSizes } from './layout';
import { SHOP_GRADES } from './logic';
import { PRICE_TAG } from './parts';

export function stripSizes(tune: Tune): StripSizes {
  return {
    y: tune.get('shop.y'),
    slot: tune.get('shop.slot'),
    gap: tune.get('shop.gap'),
    tagX: tune.get('shop.tagX'),
    tagY: tune.get('shop.tagY'),
    tagWidth: tune.get('shop.tagWidth'),
    tagHeight: tune.get('shop.tagWidth') / PRICE_TAG.aspect,
  };
}

/** The counter's scale for this window, made smaller where the whole row would not fit across with `shop.edge` to spare. */
export function stripScale(viewW: number, viewH: number, tune: Tune): number {
  const scale = counterScale(viewW, viewH, tune.get('shop.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
  return fitStripScale(scale, SHOP_GRADES.length, viewW, tune.get('shop.edge'), stripSizes(tune));
}

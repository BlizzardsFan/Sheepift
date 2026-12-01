// The first level's sheep styles for the third level's sheep, made once and kept: the sheep's
// picture (src/sheep) keeps a style by the object it is given, so a new object for every sheep
// that changes would pile up there (and rebuild the flock each time). Made again only when one of
// the numbers they are made from changes (as the first level does it: src/level1/index.ts).
import type { Tune } from '../../config/tune';
import { styleOf } from '../../level1/stages';
import type { Stage } from '../../level1/api';
import type { SheepStyle } from '../../sheep/anim';

export interface StageStyles {
  of(stage: Stage): SheepStyle;
}

const made = new WeakMap<object, StageStyles>();

export function stageStyles(tune: Tune): StageStyles {
  const had = made.get(tune);
  if (had) return had;
  const kept = new Map<Stage, SheepStyle>();
  // (styleOf reads level1.* and sheep.*)
  tune.onChange((path) => {
    if (path.startsWith('level1.') || path.startsWith('sheep.')) kept.clear();
  });
  const styles: StageStyles = {
    of(stage) {
      let s = kept.get(stage);
      if (!s) {
        s = styleOf(tune, stage);
        kept.set(stage, s);
      }
      return s;
    },
  };
  made.set(tune, styles);
  return styles;
}

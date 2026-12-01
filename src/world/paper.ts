import { Color } from 'three';
import type { Ctx } from '../main';

/** The sheet of paper everything lies on: for now only its colour. Grain and the darker corners come with the post-processing task. */
export function buildPaper({ scene, tune }: Ctx): void {
  const background = new Color();
  scene.background = background;
  const apply = (): void => {
    background.set(tune.get('paper.color'));
  };
  apply();
  tune.onChange(apply);
}

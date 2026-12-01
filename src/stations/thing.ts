// One of the first level's things as it is drawn: the model of its level, the bounce when that
// changes (the old one pressed down and gone, the next one springing up past its size:
// ../factory/stage.ts popAt), and the body that is pressed, stretched, rocked and lit by whatever
// goes on with it. When a sheep it would take is in the hand it looks up: a quick bounce and a light,
// and from then on it says "here" (./beckon.ts): a ring of paper dashes round its foot, and it hops a
// little on a beat; with the sheep held over it it stands still and the ring is one whole band.
import { Group, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Tune } from '../config/tune';
import { popAt, popLength } from '../factory/stage';
import { readPop } from '../factory/staged';
import { clayGeometry, clayMaterial, clayModel } from '../props/level1-clay';
import type { GlowDoor } from '../props/level1-clay';
import { clayShape } from '../props/clay-shapes';
import type { ClayShape } from '../props/clay-shapes';
import { level1Material, level1Model } from '../props/level1-models';
import type { Level1Model, Level1Shape } from '../props/level1-models';
import { puffThing } from '../props/level1-puffs';
import type { PuffThing } from '../props/level1-puffs';
import type { Caster } from '../props/casters';
import { lumpMaterial } from '../props/lump-material';
import { buildBeckon } from './beckon';
import { bounce, wide } from './curves';
import type { Look } from './spots';
import { sceneSound } from '../audio/ui';

export interface Thing {
  /** On the map. */
  readonly group: Group;
  /** What is pressed, stretched and rocked about its foot (metres; the models are in it). */
  readonly body: Group;
  /** Model units to metres, with the bounce of a change of level: what stands on the model goes in here. */
  readonly holder: Group;
  readonly level: number;
  /** When the level last changed (game time). */
  readonly since: number;
  set(level: number, now: number): void;
  /** What throws a shadow on it (only if made `shaded`). */
  shade(casters: readonly Caster[]): void;
  /** How bright the heart and the door of a clay house shine, 0 .. 1. */
  glow(amount: number): void;
  /** Place it, and draw it `tall` times its height (its volume kept), rocked by `tilt` (about the view's axis) and `lean` (towards the camera). */
  /**
   * `cueAt`: when a sheep it would take came into the hand (-Infinity: none is). With one: `over`, it
   * hangs over this thing now; `foot`, the radius of its foot on the ground (metres), for the ring
   * round it; `still`, it does not hop (something stands on it).
   */
  step(
    now: number,
    at: { x: number; z: number; turn: number; scale: number },
    form: { tall: number; tilt?: number; lean?: number; hop?: number; cueAt: number; lit: number; over?: boolean; foot?: number; still?: boolean },
  ): void;
  readonly settled: boolean;
}

/** What a thing is in each set (tune stations.look); null: nothing. `clay`: a shape of its own, if it is not the clay model of the same name as `model`. */
export interface Skin {
  puff: PuffThing | null;
  model: Level1Model | Level1Shape | null;
  clay?: ClayShape;
  /** Of the clay plate: bare, or only what is left lying on it. */
  piece?: { of: Level1Model; which: 'bare' | 'left' };
  /** A clay house: the door that shines with its heart. */
  door?: GlowDoor;
}

/** Whether a piece of lumps throws a shadow (as if missing: yes), and whether things throw theirs on it. */
export interface PartLight {
  cast?: boolean;
  shaded?: boolean;
  /** It stands a little down in the ground (look 'clay': tune stations.claySink). */
  sink?: boolean;
  /** Its ramp is moved this far towards the sunny colour (a clay cake's inside, which looks away from the sun). */
  shift?: number;
}

export interface Part {
  readonly group: Group;
  /** How lit up it is, 0 .. 1. */
  light(amount: number): void;
  /** What throws a shadow on it (only if made `shaded`). */
  shade(casters: readonly Caster[]): void;
  /** How bright the heart and the door of a clay house shine, 0 .. 1. */
  glow(amount: number): void;
}

/** A piece of a thing under `parent`, drawn from the set that tune stations.look says (each made the first time it is). */
export function buildPart(tune: Tune, parent: Object3D, skin: Skin, light: PartLight = {}): Part {
  const group = new Group();
  parent.add(group);
  const sets: Partial<Record<Look, Group>> = {};
  const lits: { value: number }[] = [];
  const shades: ((casters: readonly Caster[]) => void)[] = [];
  const glows: { value: number }[] = [];
  const make: Record<Look, (into: Group) => void> = {
    puff(into) {
      if (!skin.puff) return;
      const toon = lumpMaterial(tune, light.shaded);
      shades.push(toon.shade);
      const mesh = new Mesh(puffThing(skin.puff), toon.material);
      mesh.name = skin.puff;
      mesh.castShadow = light.cast ?? true;
      mesh.receiveShadow = false;
      into.add(mesh);
      lits.push(toon.lit);
    },
    clay(into) {
      if (skin.clay) {
        const toon = lumpMaterial(tune, light.shaded);
        const mesh = new Mesh(clayShape(skin.clay), toon.material);
        mesh.name = `clay ${skin.clay}`;
        mesh.castShadow = light.cast ?? true;
        mesh.receiveShadow = false;
        into.add(mesh);
        lits.push(toon.lit);
        return;
      }
      const name = skin.piece?.of ?? skin.model;
      if (!name) return;
      void clayModel(name, skin.piece?.which).then((model) => {
        if (model.geometry.index?.count === 0) return;
        const toon = clayMaterial(tune, model, { shaded: light.shaded, door: skin.door, shift: light.shift });
        const mesh = new Mesh(clayGeometry(model, tune.get('stations.claySmooth')), toon.material);
        mesh.name = `clay ${name}`;
        mesh.castShadow = light.cast ?? true;
        mesh.receiveShadow = false;
        into.add(mesh);
        lits.push(toon.lit);
        shades.push(toon.shade);
        glows.push(toon.glow);
        tune.onChange((path) => {
          if (path !== 'stations.claySmooth') return;
          mesh.geometry.dispose();
          mesh.geometry = clayGeometry(model, tune.get('stations.claySmooth'));
        });
      });
    },
    model(into) {
      const name = skin.model;
      if (!name) return;
      // (there once its file is)
      void level1Model(name).then((model) => {
        const toon = level1Material(tune, model);
        const mesh = new Mesh(model.geometry, toon.material);
        mesh.name = name;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        into.add(mesh);
        lits.push(toon.lit);
      });
    },
  };
  const apply = (): void => {
    const look = tune.get('stations.look');
    if (!sets[look]) {
      const g = new Group();
      sets[look] = g;
      group.add(g);
      make[look](g);
    }
    for (const l of Object.keys(sets) as Look[]) sets[l]!.visible = l === look;
  };
  apply();
  tune.onChange((path) => {
    if (path === 'stations.look') apply();
  });
  return {
    group,
    light(amount) {
      for (const l of lits) l.value = amount;
    },
    shade(casters) {
      if (light.shaded) for (const s of shades) s(casters);
    },
    glow(amount) {
      for (const g of glows) g.value = amount;
    },
  };
}

export function buildThing(tune: Tune, parent: Object3D, name: string, skins: readonly Skin[], light: PartLight = {}): Thing {
  const group = new Group();
  group.name = `level1-${name}`;
  const body = new Group();
  const holder = new Group();
  group.add(body);
  body.add(holder);
  parent.add(group);
  const ages = skins.map((skin) => {
    const part = buildPart(tune, holder, skin, light);
    part.group.visible = false;
    return part;
  });

  let level = 0;
  let old = 0;
  let since = -Infinity;
  const beckon = buildBeckon(tune, parent);
  return {
    group,
    body,
    holder,
    get level() {
      return level;
    },
    get since() {
      return since;
    },
    get settled() {
      return group.userData.t === undefined || group.userData.t >= popLength(readPop(tune));
    },
    set(next, now) {
      if (next === level) return;
      if (next > level) sceneSound('thing-pop');
      old = level;
      level = next;
      since = now;
    },
    shade(casters) {
      for (const a of ages) a.shade(casters);
    },
    glow(amount) {
      for (const a of ages) a.glow(amount);
    },
    step(now, at, form) {
      const p = readPop(tune);
      const t = now - since;
      group.userData.t = t;
      const pop = popAt(old === 0 ? t + p.swapOut : t, p);
      group.position.set(at.x, 0, at.z);
      group.rotation.y = at.turn;
      const model = (l: number): Group | undefined => ages[Math.min(l, ages.length) - 1]?.group;
      for (const a of ages) a.group.visible = false;
      // (one model for every level: it is pressed and springs up again itself)
      const now1 = pop.next ?? (pop.old && old > 0 ? pop.old : null);
      const shown = pop.next ? level : old;
      const g = shown > 0 && now1 ? model(shown) : undefined;
      if (g) g.visible = true;
      group.visible = g !== undefined;
      const xz = now1?.xz ?? 1;
      const y = now1?.y ?? 1;
      holder.scale.set(at.scale * xz, at.scale * y, at.scale * xz);
      holder.rotation.y = pop.next?.turn ?? 0;
      const look = bounce(now - form.cueAt, tune.get('stations.cueTime'), tune.get('stations.cueTurn'), tune.get('stations.cueSwell'));
      // "here": the ring round its foot, and a little hop on a beat (up, down, and a wobble as it lands)
      const can = form.cueAt > -Infinity && g !== undefined;
      beckon.step(now, at, form.foot ?? at.scale, can, form.over ?? false);
      let hop = 0;
      let land = 1;
      let rock = 0;
      if (can && !form.over && !form.still && tune.get('beckon.on') > 0) {
        const beat = tune.get('beckon.beat');
        const air = beat * tune.get('beckon.air');
        const phase = (now - form.cueAt) % beat;
        if (phase < air) hop = tune.get('beckon.hop') * Math.sin((Math.PI * phase) / air);
        else {
          const b = bounce(phase - air, tune.get('stations.cueTime'), tune.get('stations.cueTurn') * 0.5, tune.get('stations.cueSwell') * 0.6);
          // (pressed as it lands, then up again)
          land = 2 - b.size;
          rock = b.turn;
        }
      }
      const tall = Math.max(0.2, form.tall * look.size * land);
      const w = wide(form.tall * land) * look.size;
      body.scale.set(w, tall, w);
      body.rotation.set(form.lean ?? 0, 0, (form.tilt ?? 0) + look.turn + rock);
      body.position.y = (form.hop ?? 0) + hop * beckon.shown - (light.sink && tune.get('stations.look') === 'clay' ? tune.get('stations.claySink') : 0);
      for (const a of ages) a.light(form.lit);
    },
  };
}

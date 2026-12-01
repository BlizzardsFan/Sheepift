// A truck driving out through its gate (`level3:bankShown`, ../shown-bank.ts): the first level's
// ring and star there (src/sheep/moments.ts), and its load flying from there to its tag at the top
// right (a little stamp of the tag's own picture: the lump of wool, the smiling can), the way the
// first level's wool flies to its counter (./fly-path.ts). The tag goes up as each one gets there,
// not before: what this hands the tags (and the shop) is what has been shown, less what is still in
// the air. A big load is shared out over at most level3juice.flyMost of them.
//
// Where a tag is, is looked up each frame by its name (level3-bank-wool, level3-bank-cans: ./tags.ts)
// and its picture in it; without one, a load counts in at once. So does one let go without its truck
// being seen to drive out (bankShown's `seen`: the rules run on a long way at once).
//
// ?variant=l3fly=one: one stamp a truck, carrying the whole load.
import { CanvasTexture, Group, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial, TextureLoader, Vector3 } from 'three';
import type { Object3D, Texture } from 'three';
import type { Ctx } from '../../main';
import { buildMoments } from '../../sheep/moments';
import { WOOL } from '../../hud/parts';
import { flyAt, splitWorth } from './fly-path';
import type { FlyShape } from './fly-path';
import { drawSmileCanIcon } from './icons';
import { stampOn } from '../../stamp/look';
import { stampFile } from '../../stamp/icons';
import { sceneSound } from '../../audio/ui';

type Kind = 'wool' | 'cans';

/** What ?variant=l3fly=one asks for (one stamp a truck), or null (as many as level3juice.flyMost). */
export function flyVariant(search: string): 'one' | null {
  for (const value of new URLSearchParams(search).getAll('variant')) {
    for (const part of value.split(',')) {
      const [name, setting = ''] = part.split('=').map((x) => x.trim().toLowerCase());
      if (name === 'l3fly' && setting === 'one') return 'one';
    }
  }
  return null;
}

interface Flyer {
  kind: Kind;
  worth: number;
  /** Seconds since it set out (below 0: not yet). */
  age: number;
  /** Where it sets out from, on the map. */
  from: Vector3;
  sprite: Sprite;
  /** Its dark edge: the same picture in the tags' shade colour, a little bigger, behind it (wool only). */
  edge: Sprite | null;
}

const TAG_OF: Record<Kind, string> = { wool: 'level3-bank-wool', cans: 'level3-bank-cans' };

/**
 * Follow the trucks driving out; `shown`: what has been seen to drive out (../shown-bank.ts). What
 * comes back is that, less what is still on its way to the tags.
 */
export function buildBankFly(ctx: Ctx, shown: { readonly wool: number; readonly cans: number }): { readonly wool: number; readonly cans: number; readonly flying: number } {
  const { scene, camera, tune, time, bus } = ctx;
  const J = (k: string): number => tune.get(`level3juice.${k}` as 'level3juice.flyMost');
  const one = typeof window !== 'undefined' && flyVariant(window.location.search) === 'one';
  const moments = buildMoments(scene, tune);
  const holder = new Group();
  holder.name = 'level3-bank-fly';
  scene.add(holder);

  // (the stamped look: the tags' own stamped pictures, in their ink; ?variant=ui=old: the old ones)
  const stamp = stampOn();
  const picture = (kind: Kind): Texture => {
    if (stamp) {
      const t = new TextureLoader().load(`${import.meta.env.BASE_URL}${stampFile(kind === 'cans' ? 'can' : 'wool')}`);
      t.colorSpace = SRGBColorSpace;
      return t;
    }
    if (kind === 'cans') {
      const t = new CanvasTexture(drawSmileCanIcon(128));
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearFilter;
      return t;
    }
    const t = new TextureLoader().load(`${import.meta.env.BASE_URL}${WOOL.file}`);
    t.colorSpace = SRGBColorSpace;
    return t;
  };
  const pictures: Record<Kind, Texture> = { wool: picture('wool'), cans: picture('cans') };
  const spare: Sprite[] = [];
  const takeSprite = (kind: Kind, edge = false): Sprite => {
    const s = spare.pop() ?? new Sprite(new SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true }));
    s.material.map = pictures[kind];
    s.material.color.set(edge ? tune.get('counter.shadowColor') : stamp ? tune.get('stampui.ink') : '#ffffff');
    s.material.needsUpdate = true;
    // (over the floor and the tag's paper, as the tags are over everything; the edge under it)
    s.renderOrder = edge ? 19 : 20;
    s.visible = false;
    holder.add(s);
    return s;
  };

  const flying: Flyer[] = [];
  let seed = 11;
  const half = { x: () => tune.get('level3.width') / 2, z: () => tune.get('level3.depth') / 2 };
  bus.on('level3:bankShown', (e) => {
    // (let go without its truck seen driving out, the rules having run on a long way at once: it
    // counts in now, nothing flies)
    if (!e.seen) return;
    // (from the gate: where it went off the map, back on the map's edge)
    const x = Math.max(-half.x(), Math.min(half.x(), e.at.x));
    const z = Math.max(-half.z(), Math.min(half.z(), e.at.z));
    const from = new Vector3(x, J('gateHigh'), z);
    if (J('gateBurst') > 0) moments.grow(x, from.y, z, J('gateBurst'), seed++, { x, y: from.y + J('gateBurst') * 0.5, z });
    for (const kind of ['wool', 'cans'] as const) {
      const parts = splitWorth(e[kind], one ? 1 : J('flyMost'));
      parts.forEach((worth, i) => flying.push({ kind, worth, age: -i * J('flyGap'), from: from.clone(), sprite: takeSprite(kind), edge: kind === 'wool' && J('flyEdge') > 0 ? takeSprite(kind, true) : null }));
    }
  });

  // ----- where things are on the page, at the depth the tags are drawn at
  const ndcA = new Vector3();
  const ndcB = new Vector3();
  const tmp = new Vector3();
  const right = new Vector3();
  /** A tag's picture (or the tag): its middle on the map, and how wide it is drawn (m). */
  const tagAt = (kind: Kind): { at: Vector3; wide: number } | null => {
    const tag = scene.getObjectByName(TAG_OF[kind]);
    if (!tag || !tag.visible) return null;
    const icon: Object3D = tag.getObjectByName('wool-counter-icon') ?? tag;
    icon.updateWorldMatrix(true, false);
    const at = icon.getWorldPosition(new Vector3());
    const wide = icon.getWorldScale(tmp).x;
    return { at, wide };
  };
  /** How many metres across a thing `m` metres wide at `p` is, moved to the depth (ndc z) `z`. */
  const across = (p: Vector3, m: number, z: number): number => {
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    ndcA.copy(p).project(camera);
    ndcB.copy(p).addScaledVector(right, m).project(camera);
    const a = tmp.set(ndcA.x, ndcA.y, z).unproject(camera).clone();
    const b = tmp.set(ndcB.x, ndcB.y, z).unproject(camera);
    return a.distanceTo(b);
  };

  const shape = (): FlyShape => ({ pop: J('flyPop'), time: J('flyTime'), ease: J('flyEase'), arc: J('flyArc'), spin: J('flySpin') });
  const owed = (kind: Kind): number => flying.reduce((s, f) => s + (f.kind === kind ? f.worth : 0), 0);
  const land = (f: Flyer): void => {
    sceneSound('l3-count');
    for (const s of [f.sprite, f.edge]) {
      if (!s) continue;
      s.visible = false;
      holder.remove(s);
      spare.push(s);
    }
    flying.splice(flying.indexOf(f), 1);
  };

  time.onTick((dt) => {
    holder.visible = flying.length > 0;
    if (!flying.length) {
      moments.step(dt);
      return;
    }
    camera.updateMatrixWorld();
    const f0 = shape();
    const ends: Partial<Record<Kind, { at: Vector3; wide: number } | null>> = {};
    for (const f of [...flying]) {
      f.age += dt;
      const tag = (ends[f.kind] ??= tagAt(f.kind));
      // (no tag to fly to: it counts in now)
      if (!tag) {
        land(f);
        continue;
      }
      if (f.age < 0) continue;
      // the way, on the page: from the gate to the tag's picture, at the tag's depth
      const z = tmp.copy(tag.at).project(camera).z;
      const start = f.from.clone().project(camera);
      const end = tag.at.clone().project(camera);
      const startSize = across(f.from, J('flyFrom'), z);
      const endSize = tag.wide * J('flyEnd');
      const at = flyAt(f.age, f0, endSize / Math.max(1e-6, startSize));
      if (at.done) {
        land(f);
        continue;
      }
      // (off the line square to it on the page, out to the left, away from the tags' column: as far as
      // the way is long on the page; up, for a way that goes straight across)
      const aspect = (camera as { aspect?: number }).aspect ?? 1;
      const dx = (end.x - start.x) * aspect;
      const dy = end.y - start.y;
      const len = Math.hypot(dx, dy);
      let nx = -dy / Math.max(1e-6, len);
      let ny = dx / Math.max(1e-6, len);
      if (nx > 1e-3 || (Math.abs(nx) <= 1e-3 && ny < 0)) {
        nx = -nx;
        ny = -ny;
      }
      const x = start.x + (end.x - start.x) * at.way + (nx * at.lift * len) / aspect;
      const y = start.y + (end.y - start.y) * at.way + ny * at.lift * len;
      const size = Math.max(1e-4, startSize * at.size);
      f.sprite.position.copy(tmp.set(x, y, z).unproject(camera));
      f.sprite.scale.setScalar(size);
      f.sprite.material.rotation = -at.turn;
      f.sprite.visible = true;
      if (f.edge) {
        f.edge.position.copy(f.sprite.position);
        f.edge.scale.setScalar(size * (1 + 2 * J('flyEdge')));
        f.edge.material.rotation = -at.turn;
        f.edge.visible = true;
      }
    }
    holder.visible = flying.length > 0;
    moments.step(dt);
  });

  return {
    get wool() {
      return Math.max(0, shown.wool - owed('wool'));
    },
    get cans() {
      return Math.max(0, shown.cans - owed('cans'));
    },
    get flying() {
      return flying.length;
    },
  };
}

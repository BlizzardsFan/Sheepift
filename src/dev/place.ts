// ?dev=level1, the 摆放 button of the panel (../level1/panel.ts): the first level's three things put
// down by hand. While it is on a press takes hold of the house, the stand or a plate (and never of a
// sheep); it goes where the pointer goes on the meadow, the wheel turns it. Everything round it goes
// with it, the sheep go on as they do; whoever is in a thing as it is picked up hops out. A ring on
// the ground shows what each covers: red where it does not fit. Where they stand is kept in this
// browser (./saved.ts) and can be copied as text.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { TuneValue } from '../config/tune-core';
import type { Ctx } from '../main';
import type { PressSession } from '../input/press';
import { addToScene } from '../props/add';
import { placedThings } from '../props/farm';
import { meadowObstacles, obstaclesOf, shownThings } from '../props/meadow-things';
import { shownTrees } from '../props/trees';
import { withObstacles } from '../sheep/sim';
import { createWays } from '../sheep/ways';
import type { StationsApi, ThingName, ThingOnMap } from '../stations/index';
import { readMapShape, readTerrain } from '../world/params';
import type { Ground, InTheWay } from './place-rules';
import { boxInTheWay, keepAllIn, PLACE_KEYS, placeItems, placeText, problems, roundInTheWay, rounds, wholeTurn, withPlaces } from './place-rules';
import { readSaved, writeSaved } from './saved';

const CSS = `
#place-tools{display:none}
/* (a strip along the top, over the paper behind the meadow: none of the ground is under it) */
#level1-panel.placing{flex-direction:row;align-items:flex-start;gap:12px;width:auto;max-width:calc(100vw - 210px)}
#level1-panel.placing>:not(:first-child):not(#place-tools){display:none}
#level1-panel.placing>:first-child{grid-template-columns:72px}
#level1-panel.placing #place-tools{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:flex-start}
#place-tools .thing{display:flex;flex-direction:column;gap:4px;width:196px}
#place-tools .line{display:grid;grid-template-columns:52px 1fr 1fr 1fr auto;gap:3px;align-items:center}
#place-tools .turn{display:grid;grid-template-columns:52px 1fr 36px;gap:3px;align-items:center}
#place-tools input[type=range]{width:100%;min-width:0;height:16px;margin:2px 0}
#place-tools .turn output{text-align:right;font-variant-numeric:tabular-nums}
#place-tools .bad{color:#b3261e;min-height:14px}
#place-tools .all{display:grid;grid-template-columns:72px 72px;gap:4px}
#place-tools .all textarea{grid-column:1/3}
#place-tools button:disabled{opacity:.4;cursor:default}
`;

const THINGS: readonly [ThingName, string][] = [
  ['house', '爱心小屋'],
  ['stand', '理发台'],
  ['cake', '生日蛋糕'],
];

/** Above a sheep (10) and the cloth, under the shop's cards (30). */
const PRIORITY = 25;
/** A thing's middle stays so far inside the paper's edge, metres. */
const INSIDE = 0.4;
/** Degrees a notch of the wheel turns a thing (a hundred pixels of it). */
const WHEEL = 6;
/** Wheel and slider moves this close together are one step for 撤销, ms. */
const ONE_STEP = 700;
/** The ring: how far outside the foot it runs and how wide it is, metres. */
const RING_OUT = 0.18;
const RING_WIDE = 0.16;
const FINE = '#fff6df';
const BAD = '#e0301e';

type Values = Record<string, TuneValue>;

export interface PlaceTools {
  readonly on: boolean;
  toggle(): void;
  /** What is wrong with where they stand, by name. */
  problems(): Record<string, string[]>;
}

export function installPlace(ctx: Ctx, panel: HTMLElement, changed: () => void): PlaceTools {
  const { tune, camera, scene, renderer, time } = ctx;
  const canvas = renderer.domElement;
  const set = tune.set as (path: string, value: TuneValue) => void;
  const stations = (): StationsApi | undefined => (window.__game as unknown as { stations?: StationsApi }).stations;
  const things = (): readonly ThingOnMap[] => stations()?.things ?? [];
  const shown = (): ThingOnMap[] => things().filter((t) => t.on);

  let on = false;
  let hover: ThingOnMap | null = null;
  let last: ThingName = 'house';
  let drag: { what: ThingOnMap; with: ThingOnMap[]; from: { x: number; z: number }[]; at: { x: number; z: number }; before: Values; moved: boolean } | null = null;
  let together = false;

  // ----- the values
  const now = (): Values => Object.fromEntries(placeItems(tune.all()).map((i) => [i.path, i.value]));
  const put = (v: Values): void => {
    for (const [path, value] of Object.entries(v)) set(path, value);
  };
  const keep = (): void => {
    writeSaved(withPlaces(readSaved(), tune.all()));
  };
  const same = (a: Values, b: Values): boolean => Object.keys(a).every((k) => a[k] === b[k]);
  const undo: Values[] = [];
  let stepAt = -Infinity;
  let stepOf = '';
  /** Something is about to change (`of`: which handle; the same one again at once is the same step). */
  const remember = (of: string): void => {
    const t = performance.now();
    if (of !== stepOf || t - stepAt > ONE_STEP) undo.push(now());
    stepOf = of;
    stepAt = t;
  };
  const did = (): void => {
    stepOf = '';
    keep();
    show();
  };
  const keysOf = (t: ThingOnMap): { x: string; z: string; turn: string | null } => {
    if (t.thing !== 'cake') return { x: `stations.${t.thing}X`, z: `stations.${t.thing}Z`, turn: `stations.${t.thing}Turn` };
    const i = t.name.split(' ')[1];
    return { x: `stations.cake${i}X`, z: `stations.cake${i}Z`, turn: null };
  };
  const round2 = (v: number): number => Math.round(v * 100) / 100;

  // ----- what is under the pointer
  const ray = new Raycaster();
  const flat = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  const aim = (e: { clientX: number; clientY: number }): { x: number; z: number } | null => {
    const r = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return ray.ray.intersectPlane(flat, hit) ? { x: hit.x, z: hit.z } : null;
  };
  const meshes = (o: Object3D, out: Mesh[] = []): Mesh[] => {
    if (!o.visible) return out;
    if (o instanceof Mesh) out.push(o);
    for (const c of o.children) meshes(c, out);
    return out;
  };
  /** The thing seen there, or the one whose ring it is in. */
  const under = (e: { clientX: number; clientY: number }): ThingOnMap | null => {
    const at = aim(e);
    let best: { t: ThingOnMap; d: number } | null = null;
    for (const t of shown()) {
      const d = ray.intersectObjects(meshes(t.group), false)[0]?.distance;
      if (d !== undefined && (!best || d < best.d)) best = { t, d };
    }
    if (best) return best.t;
    if (!at) return null;
    return shown().find((t) => rounds(t.foot()).some((c) => Math.hypot(c.x - at.x, c.z - at.z) < c.r + RING_OUT + RING_WIDE)) ?? null;
  };

  // ----- does it fit
  const edge = (): Ground['edge'] => {
    const land = readTerrain(tune);
    return (x, z) => land.fieldSdf(x, z);
  };
  const LABELS: Record<string, string> = { barnA: '谷仓', barnB: '谷仓', barnRound: '谷仓', shed: '棚子', shedRound: '棚子', hay: '草垛', fence: '围栏', fenceLean: '围栏', fenceFallen: '围栏' };
  const standing = (): InTheWay[] => {
    const clear = tune.get('rocks.clear');
    const out: InTheWay[] = [];
    for (const t of shownThings(tune)) {
      const label = t.kind === 'rock' ? '石头' : t.kind === 'bush' ? '灌木' : '围栏';
      for (const o of obstaclesOf([t], tune)) out.push(roundInTheWay(label, { x: o.x, z: o.z, r: o.r - clear }));
    }
    for (const t of shownTrees(tune)) out.push(roundInTheWay('树', { x: t.x, z: t.z, r: t.size * tune.get('tree.scale') * tune.get('tree.trunkRadius') * 1.5 }));
    for (const p of placedThings(tune)) out.push(boxInTheWay(LABELS[p.kind] ?? '农场的东西', p));
    return out;
  };
  const labelOf = (t: ThingOnMap): string => (t.thing === 'cake' ? `第 ${t.name.split(' ')[1]} 盘蛋糕` : t.thing === 'house' ? '小屋' : '理发台');
  let wrong = new Map<string, string[]>();
  let looked = -Infinity;
  let lookDue = true;
  const look = (): void => {
    lookDue = false;
    looked = performance.now();
    const out = edge();
    const land = withObstacles(
      withObstacles(readTerrain(tune), meadowObstacles(tune)),
      things().flatMap((t) => [...t.blocks()]),
    );
    const room = (x: number, z: number): number => -land.fieldSdf(x, z);
    const shape = readMapShape(tune);
    const least = tune.get('sheep.edgeHard');
    wrong = problems(
      shown().map((t) => ({ name: t.name, label: labelOf(t), foot: t.foot(), doors: t.doors() })),
      { edge: out, fixed: standing(), room, least, ways: createWays(room, least, [shape.width / 2, shape.depth / 2]) },
    );
    for (const [thing, , bad] of rows) {
      const list = shown().filter((t) => t.thing === thing);
      bad.textContent = list
        .flatMap((t) => {
          const w = wrong.get(t.name) ?? [];
          return w.length > 0 ? [(list.length > 1 ? `${labelOf(t)}：` : '') + w.join('、')] : [];
        })
        .join('；');
    }
  };

  // ----- the rings on the ground
  const rings = new Group();
  rings.name = 'place-rings';
  rings.visible = false;
  addToScene(scene, rings, { cast: false });
  const ringOf = new Map<string, { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; was: string }>();
  const CORNERS = 48;
  const drawRing = (t: ThingOnMap): void => {
    let r = ringOf.get(t.name);
    if (!r) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(2 * (CORNERS + 1) * 3), 3));
      const index: number[] = [];
      for (let i = 0; i < CORNERS; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      g.setIndex(index);
      const mesh = new Mesh(g, new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false }));
      mesh.renderOrder = 60;
      mesh.frustumCulled = false;
      mesh.name = `place-ring ${t.name}`;
      addToScene(rings, mesh, { cast: false });
      r = { mesh, was: '' };
      ringOf.set(t.name, r);
    }
    r.mesh.visible = t.on;
    if (!t.on) return;
    const s = t.foot();
    const key = [s.ax, s.az, s.bx, s.bz, s.r].join();
    if (key !== r.was) {
      r.was = key;
      const along = Math.atan2(s.bz - s.az, s.bx - s.ax);
      const p = r.mesh.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i <= CORNERS; i++) {
        // half of it round the one end of the line, half round the other
        const half = i <= CORNERS / 2;
        const u = half ? i / (CORNERS / 2 - 1) : (i - CORNERS / 2) / (CORNERS / 2);
        const a = along + Math.PI / 2 + Math.min(1, u) * Math.PI + (half ? 0 : Math.PI);
        // (the last corner is the first again)
        const end = i === CORNERS;
        const x = half || end ? s.ax : s.bx;
        const z = half || end ? s.az : s.bz;
        const b = end ? along + Math.PI / 2 : a;
        for (const [k, far] of [s.r + RING_OUT, s.r + RING_OUT + RING_WIDE].entries()) p.setXYZ(2 * i + k, x + Math.cos(b) * far, 0.05, z + Math.sin(b) * far);
      }
      p.needsUpdate = true;
    }
    const m = r.mesh.material;
    m.color.set((wrong.get(t.name)?.length ?? 0) > 0 ? BAD : FINE);
    m.opacity = drag?.with.includes(t) || hover === t ? 1 : 0.7;
  };

  // ----- the tools
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const box = document.createElement('div');
  box.id = 'place-tools';
  panel.appendChild(box);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.textContent = text;
    return n;
  };
  const button = (label: string, name: string, fn: () => void): HTMLButtonElement => {
    const b = el('button', '', label);
    b.type = 'button';
    b.dataset.place = name;
    b.addEventListener('click', () => {
      fn();
      b.blur();
      show();
    });
    return b;
  };
  const levelKey = (thing: ThingName): 'stations.standLevel' => `stations.${thing}Level` as 'stations.standLevel';
  const levels: [ThingName, number, HTMLButtonElement][] = [];
  const turns: { key: string; range: HTMLInputElement; out: HTMLOutputElement }[] = [];
  const rows: [ThingName, HTMLElement, HTMLElement][] = [];
  const resets: [ThingName, HTMLButtonElement][] = [];
  let all4: HTMLButtonElement | null = null;
  for (const [thing, label] of THINGS) {
    const row = el('div', 'thing');
    const line = el('div', 'line');
    line.append(el('span', '', label));
    for (const n of [1, 2, 3]) {
      const b = button(String(n), `${thing}-${n}`, () => {
        tune.set(levelKey(thing), n);
        last = thing;
        lookDue = true;
      });
      b.title = `看 ${n} 级的样子（退出摆放就变回去）`;
      levels.push([thing, n, b]);
      line.append(b);
    }
    const reset = button('复位', `${thing}-reset`, () => {
      remember(`reset ${thing}`);
      empty(thing);
      for (const k of PLACE_KEYS[thing]) (tune.reset as (p: string) => void)(`stations.${k}`);
      did();
    });
    resets.push([thing, reset]);
    line.append(reset);
    row.append(line);
    if (thing !== 'cake') {
      const key = `stations.${thing}Turn`;
      const line2 = el('div', 'turn');
      const range = el('input');
      Object.assign(range, { type: 'range', min: '-180', max: '180', step: '1' });
      range.dataset.place = `${thing}-turn`;
      const out = el('output');
      range.addEventListener('input', () => {
        remember(key);
        turnTo(thing, Number(range.value));
      });
      range.addEventListener('change', () => {
        did();
        range.blur();
      });
      turns.push({ key, range, out });
      line2.append(el('span', '', '转方向'), range, out);
      row.append(line2);
    } else {
      all4 = button('四盘一起移', 'together', () => {
        together = !together;
      });
      row.append(all4);
    }
    const bad = el('div', 'bad');
    row.append(bad);
    rows.push([thing, row, bad]);
    box.append(row);
  }
  const undoButton = button('撤销', 'undo', () => back());
  const copyButton = button('复制位置', 'copy', () => void copy());
  const all = el('div', 'all');
  const text = el('textarea');
  text.readOnly = true;
  text.rows = 4;
  text.hidden = true;
  all.append(
    undoButton,
    button('全部复位', 'reset', () => {
      remember('reset all');
      for (const [thing] of THINGS) empty(thing);
      for (const i of placeItems(tune.all())) (tune.reset as (p: string) => void)(i.path);
      did();
    }),
    copyButton,
    button('退出 Esc', 'leave', () => leave()),
    text,
  );
  box.append(all);
  box.title = '按住东西拖，滚轮转小屋和理发台；位置自动存在这个浏览器里';

  async function copy(): Promise<void> {
    const t = placeText(tune.all());
    text.value = t;
    try {
      await navigator.clipboard.writeText(t);
      copyButton.textContent = '已复制';
      text.hidden = true;
    } catch {
      // (the page may not: here it is, to copy by hand)
      text.hidden = false;
      text.select();
      copyButton.textContent = '请手动复制';
    }
    window.setTimeout(() => (copyButton.textContent = '复制位置'), 1500);
  }
  function back(): void {
    let v = undo.pop();
    const is = now();
    while (v && same(v, is)) v = undo.pop();
    if (!v) return;
    for (const [thing] of THINGS) if (PLACE_KEYS[thing].some((k) => v[`stations.${k}`] !== is[`stations.${k}`])) empty(thing);
    put(v);
    did();
  }
  function empty(thing: ThingName): void {
    for (const t of things()) if (t.thing === thing) t.letOut();
  }
  function turnTo(thing: ThingName, deg: number): void {
    empty(thing);
    set(`stations.${thing}Turn`, wholeTurn(deg));
    last = thing;
    show();
  }
  function show(): void {
    lookDue = true;
    for (const [thing, n, b] of levels) b.classList.toggle('on', Math.round(tune.get(levelKey(thing))) === n);
    for (const t of turns) {
      const v = Number(now()[t.key]);
      t.range.value = String(v);
      t.out.textContent = `${v}°`;
    }
    all4?.classList.toggle('on', together);
    const items = placeItems(tune.all());
    for (const [thing, b] of resets) b.disabled = !items.some((i) => PLACE_KEYS[thing].includes(i.key) && i.value !== i.default);
    const is = now();
    undoButton.disabled = !undo.some((v) => !same(v, is));
    panel.classList.toggle('placing', on);
    changed();
  }
  tune.onChange((path) => {
    if (on && path.startsWith('stations.')) show();
  });

  // ----- on and off
  let levelsWere: [ThingName, number, number][] = [];
  function enter(): void {
    on = true;
    rings.visible = true;
    // (what is not bought yet is there to be put somewhere)
    levelsWere = THINGS.map(([thing]) => {
      const was = Math.round(tune.get(levelKey(thing)));
      const preview = Math.max(1, was);
      tune.set(levelKey(thing), preview);
      return [thing, was, preview];
    });
    show();
  }
  function leave(): void {
    if (!on) return;
    on = false;
    hover = null;
    rings.visible = false;
    canvas.style.cursor = '';
    for (const [thing, was] of levelsWere) tune.set(levelKey(thing), was);
    show();
  }
  // (bought while it was on: that is the level it goes back to)
  ctx.bus.on('market:buy', ({ thing, level }) => {
    const l = levelsWere.find(([t]) => t === thing);
    if (l) l[1] = Math.max(l[1], level);
  });

  // ----- the hand
  const cursor = (): void => {
    canvas.style.cursor = drag ? 'grabbing' : hover ? 'grab' : 'default';
  };
  const session = (): PressSession => ({
    move(e) {
      const at = aim(e);
      if (!drag || !at) return;
      const dx = at.x - drag.at.x;
      const dz = at.z - drag.at.z;
      if (!drag.moved && Math.hypot(dx, dz) < 0.05) return;
      if (!drag.moved) {
        drag.moved = true;
        undo.push(drag.before);
      }
      const d = keepAllIn(drag.from, dx, dz, edge(), INSIDE);
      drag.with.forEach((t, i) => {
        t.letOut();
        const k = keysOf(t);
        set(k.x, round2(drag!.from[i].x + d.dx));
        set(k.z, round2(drag!.from[i].z + d.dz));
      });
    },
    up() {
      const moved = drag?.moved;
      drag = null;
      cursor();
      if (moved) did();
    },
    cancel() {
      if (drag?.moved) {
        undo.pop();
        put(drag.before);
      }
      drag = null;
      cursor();
      show();
    },
  });
  ctx.press.register({
    priority: PRIORITY,
    claim(e) {
      if (!on) return null;
      const t = under(e);
      const at = aim(e);
      if (!t || !at) return { move() {}, up() {}, cancel() {} };
      last = t.thing;
      const held = t.thing === 'cake' && together ? things().filter((o) => o.thing === 'cake') : [t];
      const from = held.map((o) => ({ x: o.place().x, z: o.place().z }));
      drag = { what: t, with: held, from, at, before: now(), moved: false };
      cursor();
      return session();
    },
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!on || drag) return;
    hover = under(e);
    cursor();
  });
  canvas.addEventListener('pointerleave', () => {
    hover = null;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!on) return;
      e.preventDefault();
      const thing = drag?.what.thing ?? hover?.thing ?? last;
      if (thing === 'cake') return;
      const key = `stations.${thing}Turn`;
      if (!drag) remember(key);
      spun += (-e.deltaY / 100) * WHEEL;
      const whole = Math.trunc(spun);
      if (whole === 0) return;
      spun -= whole;
      turnTo(thing, Number(now()[key]) + whole);
      if (!drag) keep();
    },
    { passive: false },
  );
  /** What the wheel has turned that is not a whole degree yet. */
  let spun = 0;
  window.addEventListener(
    'keydown',
    (e) => {
      if (!on) return;
      // (with a thing in the hand: that is put back where it was, by the press)
      if (e.key === 'Escape' && !drag) {
        // (this Esc is for leaving: not for the menu too)
        e.preventDefault();
        leave();
      }
      if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey) && !drag) {
        e.preventDefault();
        back();
      }
    },
    true,
  );

  time.onTick(() => {
    if (!on) return;
    if (lookDue && performance.now() - looked > 120) look();
    for (const t of things()) drawRing(t);
  });

  return {
    get on() {
      return on;
    },
    toggle() {
      if (on) leave();
      else enter();
    },
    problems() {
      look();
      return Object.fromEntries(wrong);
    },
  };
}

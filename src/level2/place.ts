// ?dev=level2, the 摆放 button of the panel (./panel.ts): the second level's things put down by
// hand, as the first level's are (../dev/place.ts). While it is on every machine, bar, trough and
// cart is there, and a press takes hold of one (never of a sheep); it goes where the pointer goes
// on the floor, the wheel turns it: a machine or a cart to the next way it may face, a trough
// an eighth of a turn, a bar by 5 degrees. The sheep go on as they do. A ring on the floor
// shows what each covers, red where it does not fit, with what is wrong written by it; thin lines
// show the floor the rules keep for something: before a machine's door, before a funnel, where
// the lines and the lambs wait, where those in full wool stroll, where the belt comes in. The
// places are kept in this browser and can be copied as text (./place-rules.ts).
import { BufferAttribute, BufferGeometry, DoubleSide, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { PressSession } from '../input/press';
import type { Ctx } from '../main';
import { addToScene } from '../props/add';
import type { Level2Tools } from './index';
import { HOME, layoutVariant } from './layouts';
import type { Laid } from './layouts';
import { copyOf, cornersOf, hints, laidText, moved, placeOf, problems, readLaid, turned } from './place-rules';
import type { Ground, Kind, Standing } from './place-rules';

const CSS = `
#place2-tools{display:none}
/* (a strip along the top, over the paper behind the field) */
#level2-panel.placing{flex-direction:row;align-items:flex-start;gap:10px;width:auto;max-width:calc(100vw - 230px)}
#level2-panel.placing>:not(:first-child):not(#place2-tools){display:none}
#level2-panel.placing>:first-child{grid-template-columns:72px 44px}
#level2-panel.placing #place2-tools{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-start}
#place2-tools .all{display:grid;grid-template-columns:repeat(3,auto);gap:4px;align-items:center}
#place2-tools .all textarea{grid-column:1/4;width:100%;box-sizing:border-box}
#place2-tools .bad{color:#b3261e;max-width:420px;line-height:1.35}
#place2-tools .hint{color:#8a5a00;max-width:420px;line-height:1.35}
#place2-tools button:disabled{opacity:.4;cursor:default}
#place2-notes{position:fixed;inset:0;z-index:18;pointer-events:none;font:11px/1.25 system-ui,sans-serif}
#place2-notes div{position:absolute;transform:translate(-50%,6px);max-width:170px;padding:2px 5px;border-radius:4px;background:rgba(255,253,246,.92);color:#b3261e;border:1px solid #e0301e;text-align:center}
#place2-notes div.plain{color:#5b5546;border-color:#9d9585}
`;

/** Where the places are kept in this browser. */
const KEY = 'paper-pasture.place.level2.v1';
/** Above a sheep (10), under the shop's cards (30). */
const PRIORITY = 25;
/** A thing's middle stays so far inside the fence, metres. */
const INSIDE = 0.4;
/** Wheel moves this close together are one step for 撤销, ms. */
const ONE_STEP = 700;
/** A thing is taken hold of this far outside what it covers, too (m). */
const HOLD = 0.3;
/** The ring: how far outside the foot it runs and how wide it is, metres. */
const RING_OUT = 0.15;
const RING_WIDE = 0.22;
const FINE = '#fff6df';
const BAD = '#e0301e';
/** The levels with everything there: machines, carts, bars, troughs. */
const ALL_THERE: readonly ['clone' | 'shear' | 'milk' | 'troughs', number][] = [
  ['clone', 2],
  ['shear', 3],
  ['milk', 2],
  ['troughs', 3],
];

/** What is kept in this browser: the places as they were last put down. */
interface Kept {
  laid: Laid;
}

function readKept(): Kept | null {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (typeof data !== 'object' || data === null) return null;
    const laid = readLaid((data as { laid?: unknown }).laid);
    return laid ? { laid } : null;
  } catch {
    return null;
  }
}

function writeKept(k: Kept): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    // (no storage here: the places last as long as the page)
  }
}

export interface Level2Place {
  readonly on: boolean;
  toggle(): void;
  /** What is wrong with where they stand, by name. */
  problems(): Record<string, string[]>;
  /** The places in the hand, as the text 复制 gives. */
  text(): string;
}

export function installLevel2Place(ctx: Ctx, panel: HTMLElement, changed: () => void): Level2Place {
  const { camera, scene, renderer, time } = ctx;
  const canvas = renderer.domElement;
  const tools = (): Level2Tools | undefined => (window.__game as unknown as { level2?: Level2Tools }).level2;
  /** A plan the page was asked for by name: that one is shown, not what is kept. */
  const asked = layoutVariant(window.location.search);

  let on = false;
  /** The places in the hand (null: nothing laid, the page's own plan). */
  let now: Kept | null = asked ? null : readKept();
  let hover: Standing | null = null;
  let last: { kind: Kind; i: number } | null = null;
  let drag: { kind: Kind; i: number; from: { x: number; z: number }; at: { x: number; z: number }; before: string; moved: boolean } | null = null;

  // ----- the places
  const lay = (): void => {
    tools()?.places.lay(now ? now.laid : null);
    groundDue = true;
  };
  const keep = (): void => {
    if (now) writeKept(now);
  };
  const undo: string[] = [];
  let stepAt = -Infinity;
  let stepOf = '';
  /** Something is about to change (`of`: which handle; the same one again at once is the same step). */
  const remember = (of: string): void => {
    const t = performance.now();
    if (of !== stepOf || t - stepAt > ONE_STEP) undo.push(JSON.stringify(now));
    stepOf = of;
    stepAt = t;
  };
  const did = (): void => {
    stepOf = '';
    keep();
    show();
  };
  /** The places as the page has them, to move from. */
  const fresh = (): Kept => ({ laid: copyOf(HOME) });

  // ----- what stands where
  let ground: Ground | null = null;
  let groundDue = true;
  let wrong = new Map<string, string[]>();
  let soft: string[] = [];
  let looked = -Infinity;
  const look = (): void => {
    const t = tools();
    if (!t) return;
    groundDue = false;
    looked = performance.now();
    ground = t.places.ground();
    wrong = problems(ground);
    soft = hints(ground);
    const lines = ground.things.flatMap((s) => {
      const w = wrong.get(s.name) ?? [];
      return w.length > 0 ? [`${s.label}：${w.join('、')}`] : [];
    });
    bad.textContent = lines.join('；');
    hint.textContent = soft.join('；');
    drawZones(ground);
  };

  // ----- what is under the pointer
  const ray = new Raycaster();
  const flat = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  const cast = (e: { clientX: number; clientY: number }): void => {
    const r = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  };
  const aim = (e: { clientX: number; clientY: number }): { x: number; z: number } | null => {
    cast(e);
    return ray.ray.intersectPlane(flat, hit) ? { x: hit.x, z: hit.z } : null;
  };
  /** How far along the ray it goes into a thing, as high as that stands (null: it misses). */
  const into = (t: Standing): number | null => {
    const b = t.box;
    const c = Math.cos(b.turn);
    const s = Math.sin(b.turn);
    const o = ray.ray.origin;
    const d = ray.ray.direction;
    const slabs: [number, number, number, number][] = [
      [(o.x - b.x) * c - (o.z - b.z) * s, d.x * c - d.z * s, -b.hx - HOLD, b.hx + HOLD],
      [o.y, d.y, 0, t.high],
      [(o.x - b.x) * s + (o.z - b.z) * c, d.x * s + d.z * c, -b.hz - HOLD, b.hz + HOLD],
    ];
    let t0 = 0;
    let t1 = Infinity;
    for (const [p, v, lo, hi] of slabs) {
      if (Math.abs(v) < 1e-9) {
        if (p < lo || p > hi) return null;
        continue;
      }
      const a = (lo - p) / v;
      const z = (hi - p) / v;
      t0 = Math.max(t0, Math.min(a, z));
      t1 = Math.min(t1, Math.max(a, z));
      if (t0 > t1) return null;
    }
    return t0;
  };
  /** The thing seen there: the nearest the ray goes into. */
  const under = (e: { clientX: number; clientY: number }): Standing | null => {
    if (!ground) return null;
    cast(e);
    let best: { t: Standing; d: number } | null = null;
    for (const t of ground.things) {
      const d = into(t);
      if (d !== null && (!best || d < best.d)) best = { t, d };
    }
    return best?.t ?? null;
  };

  // ----- the rings on the floor, and the floor the rules keep
  const rings = new Group();
  rings.name = 'place2-rings';
  rings.visible = false;
  addToScene(scene, rings, { cast: false });
  const ringOf = new Map<string, { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; was: string }>();
  const drawRing = (t: Standing): void => {
    let r = ringOf.get(t.name);
    if (!r) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(2 * 5 * 3), 3));
      const index: number[] = [];
      for (let i = 0; i < 4; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      g.setIndex(index);
      const mesh = new Mesh(g, new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false }));
      mesh.renderOrder = 60;
      mesh.frustumCulled = false;
      mesh.name = `place2-ring ${t.name}`;
      addToScene(rings, mesh, { cast: false });
      r = { mesh, was: '' };
      ringOf.set(t.name, r);
    }
    const b = t.box;
    const key = [b.x, b.z, b.hx, b.hz, b.turn].join();
    if (key !== r.was) {
      r.was = key;
      const p = r.mesh.geometry.getAttribute('position') as BufferAttribute;
      const inner = cornersOf(b, RING_OUT);
      const outer = cornersOf(b, RING_OUT + RING_WIDE);
      for (let i = 0; i <= 4; i++) {
        p.setXYZ(2 * i, inner[i % 4].x, 0.06, inner[i % 4].z);
        p.setXYZ(2 * i + 1, outer[i % 4].x, 0.06, outer[i % 4].z);
      }
      p.needsUpdate = true;
    }
    const m = r.mesh.material;
    m.color.set((wrong.get(t.name)?.length ?? 0) > 0 ? BAD : FINE);
    const held = (drag && drag.kind === t.kind && drag.i === t.i) || (hover?.name === t.name && !drag);
    m.opacity = held ? 1 : 0.75;
  };
  const zones = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: FINE, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, toneMapped: false }));
  zones.name = 'place2-zones';
  zones.renderOrder = 59;
  zones.frustumCulled = false;
  addToScene(rings, zones, { cast: false });
  const drawZones = (g: Ground): void => {
    const at: number[] = [];
    const seg = (a: { x: number; z: number }, b: { x: number; z: number }): void => void at.push(a.x, 0.05, a.z, b.x, 0.05, b.z);
    const loop = (ps: readonly { x: number; z: number }[]): void => ps.forEach((p, i) => seg(p, ps[(i + 1) % ps.length]));
    const rect = (r: { x0: number; x1: number; z0: number; z1: number }): void =>
      loop([
        { x: r.x0, z: r.z0 },
        { x: r.x1, z: r.z0 },
        { x: r.x1, z: r.z1 },
        { x: r.x0, z: r.z1 },
      ]);
    // the belt's floor (twice, a little apart: a heavier line), the floor before each door
    rect(g.belt);
    rect({ x0: g.belt.x0 + 0.15, x1: g.belt.x1 - 0.15, z0: g.belt.z0 + 0.15, z1: g.belt.z1 - 0.15 });
    for (const d of g.doors) loop(cornersOf(d));
    // the half disc before each funnel
    for (const m of g.mouths) {
      const a0 = Math.atan2(m.nz, m.nx) - Math.PI / 2;
      const arc = Array.from({ length: 13 }, (_, k) => ({ x: m.x + Math.cos(a0 + (k / 12) * Math.PI) * g.reach, z: m.z + Math.sin(a0 + (k / 12) * Math.PI) * g.reach }));
      loop(arc);
    }
    // where each line stands: a small cross a spot
    for (const line of g.lines)
      for (const s of line) {
        seg({ x: s.x - 0.35, z: s.z }, { x: s.x + 0.35, z: s.z });
        seg({ x: s.x, z: s.z - 0.35 }, { x: s.x, z: s.z + 0.35 });
      }
    // the patch the bar's lambs wait in: a box round its spots, turned as the bar is
    g.things
      .filter((t) => t.kind === 'bar')
      .forEach((t) => {
        const q = g.queue;
        const c = Math.cos(t.box.turn);
        const s = Math.sin(t.box.turn);
        const us = q.map((p) => (p.x - t.box.x) * c - (p.z - t.box.z) * s);
        const vs = q.map((p) => (p.x - t.box.x) * s + (p.z - t.box.z) * c);
        const back = (u: number, v: number): { x: number; z: number } => ({ x: t.box.x + u * c + v * s, z: t.box.z - u * s + v * c });
        const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
        loop([back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)]);
      });
    // the floor those in full wool stroll over: dashes
    for (const r of g.strolls) {
      const ps = [
        { x: r.x0, z: r.z0 },
        { x: r.x1, z: r.z0 },
        { x: r.x1, z: r.z1 },
        { x: r.x0, z: r.z1 },
      ];
      ps.forEach((a, i) => {
        const b = ps[(i + 1) % 4];
        const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 1.2));
        for (let k = 0; k < n; k++) seg({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n }, { x: a.x + ((b.x - a.x) * (k + 0.5)) / n, z: a.z + ((b.z - a.z) * (k + 0.5)) / n });
      });
    }
    zones.geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  };

  // ----- what is wrong, written by the thing
  const notes = document.createElement('div');
  notes.id = 'place2-notes';
  notes.hidden = true;
  document.body.appendChild(notes);
  const noteOf = new Map<string, HTMLDivElement>();
  const note = (name: string, text: string, x: number, z: number, plain = false): void => {
    let n = noteOf.get(name);
    if (!n) {
      n = document.createElement('div');
      noteOf.set(name, n);
      notes.appendChild(n);
    }
    n.hidden = text === '';
    if (text === '') return;
    if (n.textContent !== text) n.textContent = text;
    n.classList.toggle('plain', plain);
    const [sx, sy] = tools()!.screen(x, 0, z);
    n.style.left = `${sx}px`;
    n.style.top = `${sy}px`;
  };

  // ----- the tools
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const box = document.createElement('div');
  box.id = 'place2-tools';
  panel.appendChild(box);
  const button = (label: string, name: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.place = name;
    b.addEventListener('click', () => {
      fn();
      b.blur();
      show();
    });
    return b;
  };
  const undoButton = button('撤销', 'undo', () => back());
  const copyButton = button('复制', 'copy', () => void copy());
  const text = document.createElement('textarea');
  text.readOnly = true;
  text.rows = 6;
  text.hidden = true;
  const all = document.createElement('div');
  all.className = 'all';
  all.append(
    undoButton,
    button('↺ 转', 'turn-back', () => turnLast(-1)),
    button('转 ↻', 'turn', () => turnLast(1)),
    button('回到默认', 'reset', () => {
      if (!now) return;
      remember('reset');
      now = fresh();
      lay();
      did();
    }),
    copyButton,
    button('退出 Esc', 'leave', () => leave()),
    text,
  );
  const bad = document.createElement('div');
  bad.className = 'bad';
  const hint = document.createElement('div');
  hint.className = 'hint';
  const said = document.createElement('div');
  said.append(bad, hint);
  box.append(all, said);
  box.title = '按住东西拖；滚轮（或「转」）转方向；位置自动存在这个浏览器里';

  const textNow = (): string => (now ? laidText(now.laid) : '');
  async function copy(): Promise<void> {
    const t = textNow();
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
    window.setTimeout(() => (copyButton.textContent = '复制'), 1500);
  }
  function back(): void {
    const is = JSON.stringify(now);
    let v = undo.pop();
    while (v !== undefined && v === is) v = undo.pop();
    if (v === undefined) return;
    now = JSON.parse(v) as Kept | null;
    lay();
    did();
  }
  function turn(kind: Kind, i: number, steps: number): void {
    if (!now || steps === 0) return;
    now = { laid: turned(now.laid, kind, i, steps) };
    last = { kind, i };
    lay();
  }
  function turnLast(steps: number): void {
    if (!last) return;
    remember(`turn ${last.kind} ${last.i}`);
    turn(last.kind, last.i, steps);
    did();
  }
  function show(): void {
    groundDue = true;
    const is = JSON.stringify(now);
    undoButton.disabled = !undo.some((v) => v !== is);
    panel.classList.toggle('placing', on);
    changed();
  }

  // ----- on and off
  let levelsWere: ['clone' | 'shear' | 'milk' | 'troughs', number][] = [];
  function enter(): void {
    const t = tools();
    if (!t) return;
    on = true;
    now ??= fresh();
    lay();
    // (what is not bought yet is there to be put somewhere)
    levelsWere = ALL_THERE.map(([thing, n]) => {
      const was = t.level(thing);
      t.level(thing, Math.max(was, n));
      return [thing, was];
    });
    rings.visible = true;
    notes.hidden = false;
    show();
  }
  function leave(): void {
    if (!on) return;
    on = false;
    hover = null;
    rings.visible = false;
    notes.hidden = true;
    canvas.style.cursor = '';
    const t = tools();
    if (t) for (const [thing, was] of levelsWere) t.level(thing, was);
    show();
  }

  // ----- the hand
  const cursor = (): void => {
    canvas.style.cursor = drag ? 'grabbing' : hover ? 'grab' : 'default';
  };
  const session = (): PressSession => ({
    move(e) {
      const at = aim(e);
      if (!drag || !at || !now || !ground) return;
      const dx = at.x - drag.at.x;
      const dz = at.z - drag.at.z;
      if (!drag.moved && Math.hypot(dx, dz) < 0.05) return;
      if (!drag.moved) {
        drag.moved = true;
        undo.push(drag.before);
      }
      const p = ground.pen;
      const x = Math.max(p.x - p.hx + INSIDE, Math.min(p.x + p.hx - INSIDE, drag.from.x + dx));
      const z = Math.max(p.z - p.hz + INSIDE, Math.min(p.z + p.hz - INSIDE, drag.from.z + dz));
      now = { laid: moved(now.laid, drag.kind, drag.i, x, z) };
      lay();
    },
    up() {
      const was = drag?.moved;
      drag = null;
      cursor();
      if (was) did();
    },
    cancel() {
      if (drag?.moved) {
        undo.pop();
        now = JSON.parse(drag.before) as Kept | null;
        lay();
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
      // (nothing there: the press is nobody's, no sheep is picked up while things are put down)
      if (!t || !at || !now) return { move() {}, up() {}, cancel() {} };
      last = { kind: t.kind, i: t.i };
      drag = { kind: t.kind, i: t.i, from: placeOf(now.laid, t.kind, t.i), at, before: JSON.stringify(now), moved: false };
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
  /** What the wheel has turned that is not a whole step yet (a step: a hundred pixels of it; a bar's a third of that). */
  let spun = 0;
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!on) return;
      e.preventDefault();
      const what = drag ?? hover ?? last;
      if (!what) return;
      const unit = what.kind === 'bar' ? 1 / 3 : 1;
      spun += -e.deltaY / 100;
      const whole = Math.trunc(spun / unit);
      if (whole === 0) return;
      spun -= whole * unit;
      if (!drag) remember(`turn ${what.kind} ${what.i}`);
      else if (!drag.moved) {
        // (turned in the hand before it was moved: that is the step)
        drag.moved = true;
        undo.push(drag.before);
      }
      turn(what.kind, what.i, whole);
      if (!drag) {
        keep();
        show();
      }
    },
    { passive: false },
  );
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

  /** What is kept is laid as soon as the level is there to lay it. */
  let laidKept = now === null;
  time.onTick(() => {
    if (!laidKept && tools()) {
      laidKept = true;
      lay();
    }
    if (!on) return;
    if (groundDue && performance.now() - looked > 120) look();
    if (!ground) return;
    for (const t of ground.things) {
      drawRing(t);
      note(t.name, (wrong.get(t.name) ?? []).join('、'), t.box.x, t.box.z + Math.abs(Math.cos(t.box.turn)) * t.box.hz + Math.abs(Math.sin(t.box.turn)) * t.box.hx);
    }
    note('belt', '传送带从这里进场', (ground.belt.x0 + ground.belt.x1) / 2, ground.belt.z1, true);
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
    text: textNow,
  };
}

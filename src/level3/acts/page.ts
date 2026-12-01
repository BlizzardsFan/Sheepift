// The moves page (only with ?dev=level3&act=<claw|needle|spray|roller|canner>): one station of the
// first line, near, doing its one move over and over, with a panel to play it, stop it, step it a
// frame at a time, drag it to any point, slow it down, and set every number of the move. The rest
// of the page goes on as it does (the rules run; the other lines' sheep are not drawn).
//
// The camera looks the way the game's does, only nearer (a button goes back to the game's own).
import { Vector3 } from 'three';
import type { Ctx } from '../../main';
import { provideLevel3State } from '../api';
import type { Level3State } from '../api';
import { clawPick, clawPut } from '../claw-path';
import { LAYOUT, routeAt, standAt } from '../layout';
import { level3Pose } from '../scene/camera';
import { CLAW_CYCLES } from './claw-cycle';
import { machineOfAct, stagedState } from './stage';
import { ACT_GROUP, ACT_TRACKS, ACTS, actsOf } from './timeline';
import type { ActName } from './timeline';

/** The move asked for in the address, or null. */
export function actWanted(search: string): ActName | null {
  const a = new URLSearchParams(search).get('act');
  return a && (ACTS as readonly string[]).includes(a) ? (a as ActName) : null;
}

/** Seconds of one go of each move at the line's first speed (the rules' own times; the claw's round its own). */
function goSeconds(ctx: Ctx, act: ActName): number {
  const { tune } = ctx;
  switch (act) {
    case 'claw':
      return tune.get('level3actClaw.roundTime');
    case 'needle':
      return tune.get('level3.needleTime');
    case 'spray':
      return tune.get('level3.sprayTime');
    case 'roller':
      return tune.get('level3.rollersTime');
    case 'canner':
      return tune.get('level3.cannerTime');
  }
}

const CSS = `
#level3-acts{position:fixed;top:8px;right:8px;bottom:8px;z-index:30;width:330px;overflow:auto;padding:8px;
 font:12px/1.35 system-ui,sans-serif;color:#222;background:rgba(255,253,246,.94);border:1px solid #9d9585;border-radius:6px}
#level3-acts h3{margin:0 0 4px;font-size:13px}
#level3-acts .row{display:flex;gap:4px;align-items:center;margin:3px 0;flex-wrap:wrap}
#level3-acts button{font:inherit;padding:2px 6px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;cursor:pointer}
#level3-acts button.on{background:#ffd77a}
#level3-acts input[type=range]{flex:1;min-width:80px}
#level3-acts .num{width:52px;font:inherit}
#level3-acts .key{width:104px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#level3-acts .strip{position:relative;height:auto;margin:4px 0;border:1px solid #ccc;background:#fff}
#level3-acts .ch{position:relative;height:11px;border-bottom:1px solid #eee;font-size:9px;color:#888}
#level3-acts .ch span.b{position:absolute;top:1px;height:9px;background:#9ec7f0;border-radius:2px}
#level3-acts .ch span.n{position:absolute;left:2px;top:0;z-index:1}
#level3-acts .cur{position:absolute;top:0;bottom:0;width:1px;background:#d33}
#level3-acts textarea{width:100%;height:70px;font:10px monospace}
`;

export function installLevel3Acts(ctx: Ctx, real: () => Level3State): void {
  const act = actWanted(location.search);
  if (!act) return;
  const { tune, time, camera, renderer } = ctx;
  const acts = actsOf(tune);
  const machine = machineOfAct(act);
  // (?line=1 .. 3: another line's station; it is built for the page)
  const on = Math.max(0, Math.min(LAYOUT.lines.length - 1, Math.round(Number(new URLSearchParams(location.search).get('line') ?? 0)) || 0));

  // ----- the clock of the move
  let u = 0;
  let phase = 0;
  let goes = 0;
  let playing = true;
  let speed = 1;
  let near = true;
  /** After each go it stays at its end a moment, so the end can be seen. */
  const REST = 0.35;
  let staged: Level3State | null = null;
  let stagedAt = -1;
  provideLevel3State(() => {
    if (stagedAt !== time.frame || !staged) {
      staged = stagedState(real(), LAYOUT, act, u, clawPut(acts), goes, on);
      stagedAt = time.frame;
      // (the claw held at the same u, before anything reads it this frame)
      CLAW_CYCLES.hold(on, act === 'claw' ? u : null);
    }
    return staged;
  });

  // ----- where the camera looks: the station
  const line = LAYOUT.lines[on];
  const focus = (): { x: number; y: number; z: number } => {
    if (!machine) {
      const pick = clawPick(LAYOUT, on);
      const tray = routeAt(line.belt, 0);
      return { x: (pick.x + tray.x) / 2, y: 1.4, z: (pick.z + tray.z) / 2 };
    }
    const at = standAt(line, machine);
    return { x: at.x, y: 2.3, z: at.z };
  };
  const placeCamera = (): void => {
    if (!near) return;
    const canvas = renderer.domElement;
    const pose = level3Pose(tune, camera.aspect, canvas.clientWidth || 1, canvas.clientHeight || 1);
    const f = focus();
    const k = closeness;
    const dx = (pose.position[0] - pose.target[0]) * k;
    const dy = (pose.position[1] - pose.target[1]) * k;
    const dz = (pose.position[2] - pose.target[2]) * k;
    // (the station in the middle of what the panel leaves free on the left: the camera moved
    // sideways by as much, looking the same way)
    const w = canvas.clientWidth || 1;
    const free = Math.max(0, w - panel.offsetWidth - 16);
    const side = Math.hypot(dx, dy, dz) * Math.tan(((camera.fov * Math.PI) / 180) / 2) * camera.aspect * ((w / 2 - free / 2) / (w / 2));
    camera.position.set(f.x + dx + side, f.y + dy, f.z + dz);
    camera.lookAt(f.x + side, f.y, f.z);
    // (the game's near plane is far off, for its far camera: nearer, it would cut the station away)
    camera.near = 0.5;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // (and wherever the picture puts it after all (the game's framing may shift the picture), moved
    // to the middle of the free part, a little above the shop's cards)
    const at = new Vector3(f.x, f.y, f.z).project(camera);
    const want = { x: free / w - 1, y: 0.15 };
    const far = Math.hypot(dx, dy, dz);
    const halfH = far * Math.tan(((camera.fov * Math.PI) / 180) / 2);
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, (at.x - want.x) * halfH * camera.aspect).addScaledVector(up, (at.y - want.y) * halfH);
    camera.updateMatrixWorld();
  };
  let closeness = 0.16;

  // ----- the panel
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = document.createElement('div');
  panel.id = 'level3-acts';
  document.body.appendChild(panel);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  el('h3', panel, `动作调试：${act}（草稿，数都可调）`);
  const nav = el('div', panel);
  nav.className = 'row';
  for (const a of ACTS) {
    const link = el('a', nav, a);
    link.href = `?dev=level3&act=${a}${on > 0 ? `&line=${on}` : ''}`;
    if (a === act) link.style.fontWeight = 'bold';
  }
  const row1 = el('div', panel);
  row1.className = 'row';
  const play = el('button', row1, '暂停');
  const back = el('button', row1, '◀ 一帧');
  const fwd = el('button', row1, '一帧 ▶');
  const view = el('button', row1, '游戏远镜头');
  const row2 = el('div', panel);
  row2.className = 'row';
  const scrub = el('input', row2);
  scrub.type = 'range';
  scrub.min = '0';
  scrub.max = '1';
  scrub.step = '0.001';
  const shown = el('span', row2, '0.000');
  const row3 = el('div', panel);
  row3.className = 'row';
  el('span', row3, '速度');
  const speeds = [0.1, 0.25, 1].map((s) => {
    const b = el('button', row3, `${s}×`);
    b.onclick = () => {
      speed = s;
      paint();
    };
    return { s, b };
  });
  el('span', row3, '近');
  const zoom = el('input', row3);
  zoom.type = 'range';
  zoom.min = '0.08';
  zoom.max = '0.6';
  zoom.step = '0.01';
  zoom.value = String(closeness);
  zoom.oninput = () => {
    closeness = Number(zoom.value);
  };
  const info = el('div', panel);
  // the beats, a row a channel, with where the move is now
  const strip = el('div', panel);
  strip.className = 'strip';
  const cur = el('div', strip);
  cur.className = 'cur';
  const drawStrip = (): void => {
    for (const c of [...strip.querySelectorAll('.ch')]) c.remove();
    const t = acts.get(act);
    for (const tr of ACT_TRACKS[act]) {
      const row = document.createElement('div');
      row.className = 'ch';
      strip.insertBefore(row, cur);
      const name = el('span', row, tr.channel);
      name.className = 'n';
      for (const b of t.tracks[tr.channel].beats) {
        const bar = el('span', row);
        bar.className = 'b';
        bar.title = `${b.name}: ${b.from.toFixed(3)} → ${b.to.toFixed(3)} = ${b.value} (${b.ease})`;
        bar.style.left = `${b.from * 100}%`;
        bar.style.width = `${Math.max(0.5, (b.to - b.from) * 100)}%`;
      }
    }
  };
  const copy = el('button', el('div', panel), '复制当前数值');
  const out = el('textarea', panel);
  out.readOnly = true;
  // (this move's own numbers; the bits that fly, on every page; the claw's heights, and how high a
  // lamb hangs and lies in the trough, on the claw's)
  const groups = act === 'claw' ? [ACT_GROUP[act], 'level3claw', 'level3actFx'] : act === 'spray' ? [ACT_GROUP[act], 'level3actSprayJet', 'level3actFx'] : [ACT_GROUP[act], 'level3actFx'];
  const paths = act === 'claw' ? ['level3sheep.grip', 'level3sheep.floorUp'] : [];
  const mine = (i: { group: string; path: string }): boolean => groups.includes(i.group) || paths.includes(i.path);
  const sliders = el('div', panel);
  const items = tune.all().filter(mine);
  for (const item of items) {
    const row = el('div', sliders);
    row.className = 'row';
    const key = el('span', row, item.key);
    key.className = 'key';
    key.title = item.path;
    const path = item.path as 'level3machines.popTime';
    if (item.kind === 'number') {
      const r = el('input', row);
      r.type = 'range';
      r.min = String(item.min);
      r.max = String(item.max);
      r.step = String(item.step);
      r.value = String(item.value);
      const n = el('input', row);
      n.className = 'num';
      n.value = String(item.value);
      const set = (v: number): void => {
        if (!Number.isFinite(v)) return;
        tune.set(path, v);
        r.value = n.value = String(tune.get(path));
      };
      r.oninput = () => set(Number(r.value));
      n.onchange = () => set(Number(n.value));
    } else if (item.kind === 'option') {
      const sel = el('select', row);
      for (const o of item.options ?? []) el('option', sel, o).value = o;
      sel.value = String(item.value);
      sel.onchange = () => tune.set(path as never, sel.value as never);
    } else if (item.kind === 'color') {
      const c = el('input', row);
      c.type = 'color';
      c.value = String(item.value);
      c.oninput = () => tune.set(path as never, c.value as never);
    } else {
      const c = el('input', row);
      c.type = 'checkbox';
      c.checked = Boolean(item.value);
      c.onchange = () => tune.set(path as never, c.checked as never);
    }
  }
  const valuesText = (): string =>
    tune
      .all()
      .filter(mine)
      .map((i) => `${i.path} = ${typeof i.value === 'string' ? `'${i.value}'` : i.value}`)
      .join('\n');
  copy.onclick = () => {
    out.value = valuesText();
    out.select();
    void navigator.clipboard?.writeText(out.value).catch(() => undefined);
  };
  tune.onChange((p) => {
    if (groups.some((g) => p.startsWith(`${g}.`))) drawStrip();
  });
  drawStrip();

  const paint = (): void => {
    play.textContent = playing ? '暂停' : '播放';
    play.classList.toggle('on', playing);
    for (const { s, b } of speeds) b.classList.toggle('on', s === speed);
    view.textContent = near ? '游戏远镜头' : '拉近';
  };
  paint();
  const setU = (v: number): void => {
    u = Math.max(0, Math.min(1, v));
    phase = u;
  };
  play.onclick = () => {
    playing = !playing;
    paint();
  };
  const frameStep = (k: number): void => {
    playing = false;
    setU(u + (k * speed) / 30 / goSeconds(ctx, act));
    paint();
  };
  back.onclick = () => frameStep(-1);
  fwd.onclick = () => frameStep(1);
  view.onclick = () => {
    near = !near;
    paint();
  };
  scrub.oninput = () => {
    playing = false;
    setU(Number(scrub.value));
    paint();
  };


  // ----- every frame: the move on, the claw held at it, the camera near; the frame time shown
  let frameMs = 0;
  let last = performance.now();
  time.onTick((dt) => {
    const go = goSeconds(ctx, act);
    if (playing && dt > 0) {
      phase += (dt * speed) / Math.max(0.05, go);
      if (phase >= 1 + REST) {
        phase = 0;
        goes++;
      }
      u = Math.min(1, phase);
    }
    CLAW_CYCLES.hold(on, act === 'claw' ? u : null);
    placeCamera();
    // (the line's own panel would be under this one's)
    const theirs = document.getElementById('level3-panel');
    if (theirs && theirs.style.display !== 'none') theirs.style.display = 'none';
    const t = performance.now();
    frameMs += (t - last - frameMs) * 0.05;
    last = t;
    scrub.value = String(u);
    shown.textContent = u.toFixed(3);
    cur.style.left = `${u * 100}%`;
    info.textContent = `一遍 ${go.toFixed(2)} 秒（第一级速度）· 帧间隔 ${frameMs.toFixed(1)} ms · 渲染 ${renderer.info.render.calls} 次绘制`;
  });
  // for tests and frame-by-frame pictures (window.__game.level3act, once the page has its __game)
  const tools = { act, set: (v: number) => setU(v), play: (on: boolean) => { playing = on; paint(); }, get: () => u, speed: (k: number) => { speed = k; paint(); }, near: (on: boolean) => { near = on; paint(); }, values: valuesText };
  let registered = false;
  time.onTick(() => {
    if (registered || !window.__game) return;
    const g = window.__game as unknown as { level3act: typeof tools; level3?: { set(name: 'lines', level: number): void } };
    // (the line's own tools are there from its first frame on, after this one)
    if (!g.level3) return;
    registered = true;
    g.level3act = tools;
    // (another line than the first: all the lines bought, so it is there)
    if (on > 0) g.level3.set('lines', 3);
  });
}

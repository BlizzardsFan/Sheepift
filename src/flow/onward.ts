// The game going on from one level to the next, each a page of its own (src/levels/rules.ts):
// the game opens on the first level (no ?level=); the second is ?level=2, the third ?level=3. A
// page opened as a level with ?dev=level1 / level2 goes on the same way, to ?dev=level2 / level3.
// Nothing is kept from one level to the next, and nothing between visits: a reload opens the same
// level from its start, the game opened again starts at the first.
//
//   - the first level, once it is done (level1:done, the end of the wind and the wool): the camera
//     waits levelCam.onwardWait s and then draws back from where it stands, along its line of sight
//     over the first level's own ground, slow at first, quick in the middle and slow again
//     (smoothstep, as the second level's own draw-back at its belt), over levelCam.onwardTime s, to
//     where the second level opens (levelCam.level2Own times the first level's camera);
//   - the second level, once it is out (level2:out: its way out has drawn the camera back to about
//     where the third level stands), after levelCam.onwardOut s. With the super wool cart the
//     picture is all its sneeze's cloud by then (level2:out's `cloud`): the third level's page is
//     told so (sessionStorage ARRIVE_KEY), opens under that cloud and rolls it off to the left
//     (installArrival; ?variant=in3=cut: no cloud, it just changes).
// Then the next level's page opens, at that same distance: nothing over the picture, the ground
// just changes. The last frame here stays over the new page until it has drawn
// (src/render/hold.ts), so the change never shows an empty page.
// onwardTools() (window.__game.onward, tests): where it is, and go() to start it without playing the level through.
import type { Ctx } from '../main';
import { buildPull } from '../factory/pull';
import type { Pull } from '../factory/pull';
import { rulesHere } from '../levels/rules';
import { smoothstep } from '../render/grade';
import { HELD_ID, keepFrame } from '../render/hold';
import { trans1Options } from '../trans1/carry';
import { installLeave } from '../trans1/leave';
import type { LeaveDeps } from '../trans1/leave';
import { buildCloudCover, COVERED, PASSED } from './cloud-cover';
import { Color, Vector3 } from 'three';
import { stopLine } from '../ending/hold';
import { setLevel3Aside } from '../level3/scene/camera';
import { fadeTicket } from '../menu/ticket-fade';
import { backOut } from '../hud/juice';
import { slideHud } from './hud-slide';
import { beginPaperFade, dropPaperFade, fadeAt, takePaperFade } from './paper-fade';
import { MOOD_DIRECTIONS } from '../render/mood-directions';
import { installPrefetch, ONWARD_CARD } from './prefetch';
import { shell } from '../onepage/api';

/** The third level's paper (the dirty cream its mood ends on: src/render/mood-directions.ts). */
const LEVEL3_PAPER = MOOD_DIRECTIONS.red.colours.paper.end;

/** The third level's tags and cards (by their names in the scene), off the screen while its camera comes in. */
const LEVEL3_HUD = ['level3-bank-wool', 'level3-bank-cans', 'level3-rate', 'level3-cards'] as const;

/** The sessionStorage key that tells the third level's page it opens under the second's cloud (the time it was set). */
export const ARRIVE_KEY = 'arrive-cloud';
/** The sessionStorage key that tells the third level's page the camera comes in from the left (the time it was set and the speed, JSON). */
export const ARRIVE_PAN_KEY = 'arrive-pan';
/** Older than this (ms), it is not for this page. */
const ARRIVE_FRESH_MS = 15000;

/** Where the cloud's left edge is `since` s after the page is up (pure; cloud-cover.ts `at`). */
export function arriveAt(since: number, wait: number, time: number): number {
  if (since <= wait) return COVERED;
  const u = Math.min(1, (since - wait) / Math.max(1e-3, time));
  // (fast at first, slowing as it goes)
  const e = 1 - (1 - u) ** 2;
  return COVERED + (PASSED - COVERED) * e;
}

export interface OnwardState {
  /** 'play': the level is on; 'wait': done, before the camera goes (or the page opens); 'back': drawing back; 'there': where the next level opens (the page opens again). */
  phase: 'play' | 'wait' | 'back' | 'there';
  /** Seconds since the level was done. */
  since: number;
  /** How far back the camera is to go, 0 .. 1 (eased). */
  back: number;
}

export interface OnwardTools {
  /** The level this page goes on to. */
  next: 'level2' | 'level3';
  state(): OnwardState;
  /** As level1:done (or level2:out) does it. */
  go(): void;
  /** Leave the page where it is when it would open the next (tests: to look at the last frame). */
  stay(on: boolean): void;
}

/** How far the camera is drawn back `since` s after the level was done, 0 .. 1 (pure). */
export function onwardBack(since: number, wait: number, time: number): number {
  if (since <= wait) return 0;
  return smoothstep(0, 1, (since - wait) / Math.max(1e-3, time));
}

const LEVEL_NAMES: readonly string[] = ['level1', 'level2', 'level3'];

/**
 * The address of the next level's page (pure): the other parameters as they were. A page opened with
 * ?dev=<level> gets the next level's name there instead (as the level switch's buttons do it); the
 * game's own pages get ?level=2 / 3.
 */
export function onwardSearch(search: string, next: 'level2' | 'level3'): string {
  const q = new URLSearchParams(search);
  // (?from=1 is for the second level's page only, the way it was opened: src/trans1/**)
  q.delete('from');
  const dev = (q.get('dev') ?? '').split(',').map((m) => m.trim()).filter((m) => m !== '');
  const isLevel = (m: string): boolean => LEVEL_NAMES.includes(m.toLowerCase());
  if (dev.some(isLevel)) q.set('dev', [...dev.filter((m) => !isLevel(m)), next].join(','));
  else q.set('level', next.slice('level'.length));
  return `?${q.toString().replace(/%2C/gi, ',')}`;
}

let tools: OnwardTools | null = null;

/** This page's going on, once installOnward has run on a level that goes on; null on the others. */
export function onwardTools(): OnwardTools | null {
  return tools;
}

/** The first level going on with its flock (src/trans1/**): the second level's page is told so (?from=1). */
export function withFrom(search: string): string {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  q.set('from', '1');
  return `?${q.toString().replace(/%2C/gi, ',').replace(/%3D/gi, '=')}`;
}

/** In one page: the third level's frame is opened this long (s) after the second level's "?" is up and nothing is held. */
const PREPARE_QUIET = 1.5;

/** Open the next level: its page, or in one page (?variant=onepage=on) the shell's frame for it (src/onepage/**). */
function openPage(search: string): void {
  const sh = shell();
  if (sh) sh.goOn(search);
  else window.location.search = search;
}

/** buildScene calls this once, after the level's own systems. */
export function installOnward(ctx: Ctx, deps?: LeaveDeps): void {
  const level = rulesHere().id;
  if (level !== 'level1' && level !== 'level2') return;
  const next = level === 'level1' ? 'level2' : 'level3';
  const { tune, bus, time } = ctx;
  // (the next level's files fetched ahead once the "?" shows: ./prefetch.ts)
  installPrefetch(bus, level);
  let since = -1;
  let stay = false;
  let left = false;
  let pull: Pull | null = null;
  /** The second level going out with the camera off to the right (the third level's page comes in from the left). */
  let panning = false;
  // (the first level: on with the flock, unless ?variant=trans1=off)
  const withFlock = level === 'level1' && !!deps && trans1Options(window.location.search).way !== 'off';
  // (in one page, ?variant=onepage=on: the next level's frame opened and built ahead once the "?" shows, as its files are fetched)
  const sh = shell();
  if (sh) {
    let asked = false;
    const prepare = (): void => {
      if (asked) return;
      asked = true;
      const there = onwardSearch(window.location.search, next);
      sh.prepare(withFlock ? withFrom(there) : there);
    };
    if (level === 'level1') {
      // (the first level's next is built a small step at a time: at once)
      const ahead = ({ id }: { id: string }): void => {
        if (id === ONWARD_CARD[level]) prepare();
      };
      bus.on('market:show', ahead);
      bus.on('market:ready', ahead);
    } else {
      // (the third level is built ahead in one big step that holds this level up a moment: not
      // while a sheep is held, and not as the card comes up; PREPARE_QUIET s after the "?" is
      // there with no press down, or at the latest as the "?" is bought)
      let held = 0;
      let shown = false;
      let quiet = 0;
      window.addEventListener('pointerdown', () => void (held += 1), true);
      const up = (): void => void (held = Math.max(0, held - 1));
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      bus.on('market:ready', ({ id }) => void (id === ONWARD_CARD[level] && (shown = true)));
      bus.on('market:buy', ({ id }) => void (id === ONWARD_CARD[level] && prepare()));
      bus.on('level2:done', prepare);
      let last = performance.now();
      const look = (now: number): void => {
        const dt = (now - last) / 1000;
        last = now;
        if (asked) return;
        quiet = shown && held === 0 ? quiet + dt : 0;
        if (quiet >= PREPARE_QUIET) prepare();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }
  }
  const leave =
    withFlock && deps
      ? installLeave(ctx, deps, openPage, () => withFrom(onwardSearch(window.location.search, next)), () => stay)
      : null;

  const state = (): OnwardState => {
    // (with the flock: the first level's own going on, which ?variant=out1=plain starts as the last card is bought)
    if (leave) return leave.phase === 'off' ? { phase: 'play', since: 0, back: 0 } : { phase: leave.phase === 'gone' ? 'there' : 'wait', since: Math.max(0, since), back: 0 };
    if (since < 0) return { phase: 'play', since: 0, back: 0 };
    if (level === 'level2') {
      // (the camera is back already: the belt drew it)
      return { phase: since < tune.get('levelCam.onwardOut') ? 'wait' : 'there', since, back: 1 };
    }
    const wait = tune.get('levelCam.onwardWait');
    const back = onwardBack(since, wait, tune.get('levelCam.onwardTime'));
    return { phase: since <= wait ? 'wait' : back < 1 ? 'back' : 'there', since, back };
  };
  const go = (): void => {
    if (since < 0) since = 0;
    leave?.start();
  };
  bus.on(level === 'level1' ? 'level1:done' : 'level2:out', go);
  // (the next page opens under the cloud)
  if (level === 'level2') {
    bus.on('level2:out', ({ cloud, pan }) => {
      try {
        if (cloud) sessionStorage.setItem(ARRIVE_KEY, String(Date.now()));
        else sessionStorage.removeItem(ARRIVE_KEY);
        // (and the paper's colour here: the third level's is a dirtier cream, it turns from this one)
        const paper = ctx.scene.background instanceof Color ? `#${ctx.scene.background.getHexString()}` : null;
        panning = pan !== undefined && pan > 0;
        if (panning) sessionStorage.setItem(ARRIVE_PAN_KEY, JSON.stringify({ at: Date.now(), speed: pan, paper }));
        else sessionStorage.removeItem(ARRIVE_PAN_KEY);
      } catch {
        // (no sessionStorage: the third level just opens)
      }
    });
  }

  /** The first level: the camera drawn back as far as `back` says; true once it stands all the way back. */
  const drawBack = (back: number): boolean => {
    // (stage.pullBack is how far the pull goes at 1: from levelCam.level1 times the first level's to levelCam.level2Own times)
    const want = tune.get('levelCam.level2Own') / tune.get('levelCam.level1') - 1;
    const per = tune.get('stage.pullBack');
    pull ??= buildPull(ctx.scene, ctx.camera, tune);
    pull.set(per > 0 ? (back * want) / per : 0, 0);
    return pull.shown * per >= want - 1e-9;
  };

  time.onTick((dt) => {
    if (since < 0) return;
    since += dt;
    if (leave) return;
    const s = state();
    const there = level === 'level1' ? drawBack(s.back) : true;
    // (on the frame after it got there: it is drawn once where the next level opens)
    if (s.phase === 'there' && there && !stay && !left) {
      left = true;
      // (once this frame is drawn: it is kept to stay over the next level's page while that opens)
      // (the page changes once it is kept, whether keeping it takes a moment or not)
      queueMicrotask(() => {
        const kept = keepFrame(ctx.renderer.domElement, tune.get('hold.freshMs'));
        // (to the third level, its camera coming in: the paper begins to turn to the third level's now,
        // and goes on turning over the page change; ./paper-fade.ts)
        if (level === 'level2' && panning && ctx.scene.background instanceof Color) {
          beginPaperFade(`#${ctx.scene.background.getHexString()}`, LEVEL3_PAPER, tune.get('trans2.paperFade'));
        }
        void Promise.resolve(kept).then(() => {
          openPage(onwardSearch(window.location.search, next));
        });
      });
    }
  });
  tools = { next, state, go, stay: (on) => void (stay = on) };
}

let coming = false;
let showing = false;
/** Is this page's level still coming in (under the cloud, or the camera coming in from the left)? False once it is there to play. */
export function arriving(): boolean {
  return coming;
}
/** While it comes in: has the level begun to show (the cloud begins to roll off; the level begins to come in at the right after the bare paper)? */
export function arrivalShowing(): boolean {
  return showing;
}

/** The third level's page, opened from the second under its cloud: it shows all cloud at once, and the cloud rolls off to the left once the level is running. */
export function installArrival(ctx: Ctx): void {
  let set: string | null = null;
  let pan: string | null = null;
  try {
    set = sessionStorage.getItem(ARRIVE_KEY);
    sessionStorage.removeItem(ARRIVE_KEY);
    pan = sessionStorage.getItem(ARRIVE_PAN_KEY);
    sessionStorage.removeItem(ARRIVE_PAN_KEY);
  } catch {
    return;
  }
  if (pan !== null && rulesHere().id === 'level3') {
    const { at, speed, paper } = JSON.parse(pan) as { at: number; speed: number; paper: string | null };
    if (Date.now() - at < ARRIVE_FRESH_MS && speed > 0) {
      coming = true;
      installPanArrival(ctx, speed, paper);
    }
    return;
  }
  if (set === null || !(Date.now() - Number(set) < ARRIVE_FRESH_MS)) return;
  const { tune, time } = ctx;
  coming = true;
  const cover = buildCloudCover(document.body, { name: 'level3-in-cloud', top: true });
  cover.draw(COVERED);
  let since = 0;
  let gone = false;
  time.onTick((dt) => {
    if (gone) return;
    // (the first frames after loading may come late: never more than a frame's worth at once)
    since += Math.min(dt, 0.05);
    const at = arriveAt(since, tune.get('trans2.clearWait'), tune.get('trans2.clearTime'));
    if (since > tune.get('trans2.clearWait')) showing = true;
    cover.draw(at);
    if (at <= PASSED) {
      gone = true;
      coming = false;
      cover.remove();
    }
  });
}

/** How far to the side the camera is `since` s into its coming in (pure): `far` m to the left at first, slowing to 0 at `time` s (its speed at the start 2 far / time). */
export function panInAside(since: number, far: number, time: number): number {
  const u = Math.min(1, Math.max(0, since / Math.max(1e-3, time)));
  return -far * (1 - u) ** 2;
}

/**
 * The third level's page, opened as the second level's camera went off to the right
 * (src/level2/out/super-vac.ts): the camera starts to the left of where it stands, so far that
 * none of the level is in the picture yet (the bare paper, as the second level's last picture),
 * and goes on to the right at the speed the second level's had (`speed`: the picture's half
 * widths a second at its middle), slowing to where it stands. It starts so much further to the
 * left that for its first trans2.panBlank s there is only the paper, and over that time the
 * paper turns from the second level's colour (`paper`) to this one's. The line stands still until
 * it is there, and the menu's ticket fades back in then.
 */
function installPanArrival(ctx: Ctx, speed: number, paper: string | null): void {
  const { tune, time, camera } = ctx;
  const num = (k: string): number => tune.get(`trans2.${k}` as 'trans2.panOut');
  stopLine(true);
  // (its tags off the top of the screen and its cards off the bottom till it is there; then they come on)
  let settledAt = -1;
  const away = (): number => num('hudSlide') * (ctx.renderer.domElement.clientHeight || 1);
  const hudBy = (): number => (settledAt < 0 ? away() : away() * (1 - backOut((since - settledAt) / num('hudIn'))));
  const hud = slideHud(ctx.scene, LEVEL3_HUD, (name) => (name === 'level3-cards' ? -hudBy() : hudBy()));
  const ticket = document.querySelector<HTMLElement>('.menu-ticket');
  if (ticket) {
    ticket.style.opacity = '0';
    ticket.style.pointerEvents = 'none';
  }
  const v = new Vector3();
  const ndc = (x: number, y: number, z: number): number => v.set(x, y, z).project(camera).x;
  let plan: { far: number; time: number } | null = null;
  let since = 0;
  const begun = performance.now();
  const bg = ctx.scene.background instanceof Color ? ctx.scene.background : null;
  const own = bg ? bg.clone() : null;
  const from = paper && bg ? new Color(paper) : null;
  // (the paper turning from the second level's, begun as that page went: as far on by the same clock)
  const fade = takePaperFade();
  if (bg && own && from && fade) bg.copy(from).lerp(own, fadeAt(fade, Date.now()));
  let faded = !fade;
  const off = time.onTick((dt) => {
    // (measured where it stands, before it is moved: how far to the left for the level to be off the picture)
    if (!plan) {
      const edgeX = -tune.get('level3.width') / 2 - num('panEdge');
      const edgeZ = tune.get('level3.depth') / 2 + num('panEdge');
      let far = 0;
      for (const y of [0, num('panHigh')])
        for (const z of [-edgeZ, 0, edgeZ]) {
          const k = ndc(edgeX + 1, y, z) - ndc(edgeX, y, z);
          if (k > 1e-6) far = Math.max(far, (1.02 - ndc(edgeX, y, z)) / k);
        }
      const d = camera.getWorldDirection(new Vector3());
      const mid = camera.position.clone().addScaledVector(d, d.y < -1e-6 ? camera.position.y / -d.y : 10);
      const k = Math.max(1e-6, ndc(mid.x + 1, mid.y, mid.z) - ndc(mid.x, mid.y, mid.z));
      // (its speed on the floor, m/s; so much further for the bare paper first)
      const quick = speed / k;
      far += quick * num('panBlank');
      plan = { far, time: Math.min(num('panInMost'), Math.max(num('panInLeast'), (2 * far) / quick)) };
      lastPan = { ...plan, heldMs: -1, k };
      setLevel3Aside(panInAside(0, plan.far, plan.time));
    }
    // (not on while the second level's last picture is still over the page, as its things come in:
    // it would be over unseen)
    if (document.getElementById(HELD_ID)) {
      if (fade && bg && own && from) bg.copy(from).lerp(own, fadeAt(fade, Date.now()));
      return;
    }
    // (this page draws the paper itself from this frame on: the layer over it goes)
    if (fade) dropPaperFade();
    if (lastPan && lastPan.heldMs < 0) lastPan.heldMs = performance.now() - begun;
    // (the first frames after loading may come late: never more than a frame's worth at once)
    since += Math.min(dt, 0.05);
    if (fade && bg && own && from && !faded) {
      const u = fadeAt(fade, Date.now());
      bg.copy(from).lerp(own, u);
      faded = u >= 1;
    }
    if (settledAt >= 0) {
      // (there: the tags and cards come on)
      if (since - settledAt >= num('hudIn') && faded) {
        hud.off();
        off();
      }
      return;
    }
    setLevel3Aside(panInAside(since, plan.far, plan.time));
    if (since >= num('panBlank')) showing = true;
    if (!fade && bg && own && from) bg.copy(from).lerp(own, Math.min(1, since / Math.max(1e-3, num('panBlank'))));
    if (since >= plan.time) {
      if (bg && own && faded) bg.copy(own);
      setLevel3Aside(0);
      stopLine(false);
      if (ticket) fadeTicket(time, tune, 1);
      settledAt = since;
      coming = false;
    }
  });
}

/** The last coming in from the left on this page (tests): how far (m) and how long (s), how long (ms) the second level's last picture stayed over the page first (-1: still there), and how big a metre on the floor is at the picture's middle where it stands (its half widths); null if it did not. */
let lastPan: { far: number; time: number; heldMs: number; k: number } | null = null;
export function panArrival(): { far: number; time: number; heldMs: number; k: number } | null {
  return lastPan;
}

// Each line's claw as it is drawn this frame: its pose at its place in its round (./claw-path.ts),
// with what has to be kept from frame to frame.
// - It goes to the lamb it is to take, where that lamb is drawn (CLAW_AIM, said by ../sheep each
//   frame): the arm's turn and the runner follow it on a spring while it slides along the trough,
//   and stand still from going down for it until it has let it go. With no lamb for it, it waits a
//   little round towards where the lambs come from, swaying slowly.
// - The cord and the hand hang from the runner as a pendulum, pushed by how the runner speeds up
//   and slows down (as the first level's held sheep swings from the hand).
// - Lifting a lamb the arm nods about the post's top, dipping as it takes the weight.
//
// Plain numbers, no three.js. Both the claw (./machines/claw.ts) and the lamb on it (./sheep) read
// this, once a frame each; it moves on only when the state's clock has.
import type { Tune } from '../config/tune';
import { springTo, swing } from '../stations/curves';
import type { Spring } from '../stations/curves';
import type { ClawCycle } from './acts/claw-cycle';
import { CLAW_AIMED } from './acts/claw-cycle';
import { eased } from './acts/timeline';
import type { Level3State } from './api';
import { CLAW_MODEL, clawAimAt, clawAimLocked, clawAimStill, clawHeldTurn, clawPose, clawSteady, turnApart, turnToward } from './claw-path';
import type { ClawAim, ClawNumbers, ClawPose } from './claw-path';
import { routeAt } from './layout';
import type { Level3Layout, Pt } from './layout';

/**
 * Where the lamb each line's claw is to take is drawn now (line -> where; none: no lamb for it), and
 * which way it faces, seen from above (as three.js rotation.y; none said: the hand goes down
 * straight, across the arm). Said by ../sheep each frame.
 */
export const CLAW_AIM = new Map<number, Pt & { heading?: number }>();

interface Rig {
  turn: Spring;
  out: Spring;
  /** The runner last frame and how fast it went (for how it speeds up). */
  hx: number;
  hz: number;
  vx: number;
  vz: number;
  /** The pendulum: along the arm and across it, radians, and how fast. */
  along: number;
  across: number;
  vAlong: number;
  vAcross: number;
  /** Where in its round last frame, and when it last lifted a lamb (state.time). */
  u: number;
  nodAt: number;
  fresh: boolean;
  /** Across the arm as it was over the trough, before it set off with its lamb (the lamb turns from there). */
  from: number;
  /** The way the hand's lamb faces, seen from above (turned towards where it is to face at turnMost a second at the most). */
  face: number;
  /** The way the lamb it goes down for faces (null: not said), kept from going down for it until it is lifted. */
  grab: number | null;
  /** How much of the swing is let be (clawSteady, dying away no quicker than settleMost a second). */
  steady: number;
}

export interface ClawRigs {
  /** Every line's claw this frame (null: not built, or no cycle), from the claws' cycles this frame. */
  of(state: Level3State, cycles: readonly ClawCycle[], layout: Level3Layout, n: ClawNumbers, tune: Tune): readonly (ClawPose | null)[];
}

/** The numbers the rig reads (tune level3actClaw.*). */
function rigNumbers(tune: Tune): Record<string, number> {
  const keys = [
    'aimHz',
    'aimDamping',
    'aimNear',
    'aimTurnNear',
    'idleAimTurn',
    'idleAimOut',
    'idleAimSway',
    'idleAimRate',
    'swingW',
    'swingDamping',
    'swingDampingEmpty',
    'swingGain',
    'swingMax',
    'swingMaxEmpty',
    'liftNod',
    'liftNodHz',
    'liftNodDecay',
    'turnMost',
    'settleMost',
  ];
  return Object.fromEntries(keys.map((k) => [k, tune.get(`level3actClaw.${k}` as 'level3actClaw.bobBy')]));
}

/** Where it waits with no lamb for it: a little round from over the pick, the way the lambs come from (the trough's far end). */
export function clawIdleAim(layout: Level3Layout, line: number, by: number, out: number): ClawAim {
  const still = clawAimStill(layout, line);
  const p = layout.lines[line].claw;
  // (of the two ways round, the one whose end is nearer the trough's far end)
  const far = layout.trough.from;
  const at = (t: number): number => Math.hypot(p.x + Math.sin(t) * out - far.x, p.z + Math.cos(t) * out - far.z);
  const turn = at(still.turn + by) < at(still.turn - by) ? still.turn + by : still.turn - by;
  return { turn, out };
}

export function clawRigs(): ClawRigs {
  const rigs: (Rig | undefined)[] = [];
  let at = -1;
  let last: (ClawPose | null)[] = [];
  return {
    of(state, cycles, layout, n, tune) {
      if (state.time === at) return last;
      const dt = at < 0 ? 0 : Math.max(0, Math.min(0.25, state.time - at));
      at = state.time;
      const k = rigNumbers(tune);
      const up = n.acts.get('claw').beats.up.from;
      last = state.lines.map((l, li) => {
        const cycle = cycles[li];
        if (!l.built || !cycle) {
          rigs[li] = undefined;
          CLAW_AIMED.delete(li);
          return null;
        }
        const u = cycle.u;
        // where it is to be over the trough: its lamb, or with none, waiting a little round
        const lamb = CLAW_AIM.get(li);
        const idle = clawIdleAim(layout, li, k.idleAimTurn, k.idleAimOut);
        const want = lamb ? clawAimAt(layout, li, lamb, n) : { turn: idle.turn + k.idleAimSway * Math.sin(2 * Math.PI * k.idleAimRate * state.time + li), out: idle.out };
        let r = rigs[li];
        if (!r) {
          r = rigs[li] = {
            turn: { x: want.turn, v: 0 },
            out: { x: want.out, v: 0 },
            hx: 0,
            hz: 0,
            vx: 0,
            vz: 0,
            along: 0,
            across: 0,
            vAlong: 0,
            vAcross: 0,
            u,
            nodAt: -Infinity,
            fresh: true,
            from: want.turn + Math.PI / 2,
            face: want.turn + Math.PI / 2,
            grab: null,
            steady: 1,
          };
        }
        if (!clawAimLocked(n.acts, u) && dt > 0) {
          springTo(r.turn, want.turn, k.aimHz, k.aimDamping, dt);
          springTo(r.out, want.out, k.aimHz, k.aimDamping, dt);
        } else if (!clawAimLocked(n.acts, u)) {
          r.turn.x = want.turn;
          r.out.x = want.out;
        }
        if (clawAimLocked(n.acts, u)) {
          r.turn.v = 0;
          r.out.v = 0;
        }
        const pose = clawPose(layout, li, u, n, { turn: r.turn.x, out: r.out.x });
        // the hand turned on its cord: its lamb turned evenly from across the arm over the trough to the way the belt goes
        const across = pose.turn + Math.PI / 2;
        const b = n.acts.get('claw').beats;
        if (u < b.over.from) r.from = across;
        // going back for its next lamb, the hand turns to lie the way that lamb lies (its fingers then
        // go round it as they do round one lying straight across the arm), and lifting it, turns it
        // round to straight across the arm, the lamb with it (../sheep: a lamb in the hand faces as
        // the hand does). The way it lies is kept from going down for it.
        if (!clawAimLocked(n.acts, u)) r.grab = lamb?.heading ?? null;
        const goal = r.grab ?? across;
        let faceWant = across + clawHeldTurn(n.acts, u, r.from, across, routeAt(layout.lines[li].belt, 0).turn);
        if (u >= b.back.from && u < b.back.to) faceWant += turnApart(goal, across) * eased('inOut', (u - b.back.from) / Math.max(1e-6, b.back.to - b.back.from));
        else if (u >= b.back.to && u < b.up.from) faceWant = across + turnApart(goal, across);
        else if (u >= b.up.from && u < b.up.to) faceWant = across + turnApart(goal, across) * (1 - eased('inOut', (u - b.up.from) / Math.max(1e-6, b.up.to - b.up.from)));
        // (never quicker than turnMost with a lamb: a round hurried to be over the tray in time does
        // not spin its lamb; empty, twice that. A lamb is in its hand as its cycle has it too: over
        // the tray, waiting at the very moment it lets go, the round has it as let go already)
        const most = (pose.holds || cycle.hand !== null ? 1 : 2) * k.turnMost;
        r.face = dt > 0 ? turnToward(r.face, faceWant, most * dt) : faceWant;
        const handTurn = turnApart(r.face, across);
        // (there, and turned the way its lamb lies: it goes down for it only then, ./acts/claw-cycle.ts)
        if (lamb) {
          const off = Math.max(Math.abs(r.turn.x - want.turn) * want.out, Math.abs(r.out.x - want.out));
          const turned = lamb.heading === undefined || Math.abs(turnApart(r.face, faceWant)) < k.aimTurnNear;
          CLAW_AIMED.set(li, off < k.aimNear && turned);
        } else CLAW_AIMED.delete(li);
        // the arm nods as it lifts a lamb
        if (r.u < up && u >= up) r.nodAt = state.time;
        r.u = u;
        // (begun from rest, not all at once: it dips over a few frames as the weight comes on, and
        // swings back. On top of its tip up as it gets ready, which the pose has already: ./claw-path.ts)
        const nod = pose.nod + swing(state.time - r.nodAt, k.liftNod, k.liftNodHz, k.liftNodDecay);
        const dy = (Math.sin(nod) - Math.sin(pose.nod)) * pose.reach;
        // the hand swings from the runner, pushed by how it speeds up: along the arm and across it
        const hx = pose.hang.x;
        const hz = pose.hang.z;
        if (r.fresh || !(dt > 0)) {
          if (r.fresh) {
            r.hx = hx;
            r.hz = hz;
            r.vx = r.vz = 0;
          }
          r.fresh = false;
        } else {
          const vx = (hx - r.hx) / dt;
          const vz = (hz - r.hz) / dt;
          const ax = (vx - r.vx) / dt;
          const az = (vz - r.vz) / dt;
          r.hx = hx;
          r.hz = hz;
          r.vx = vx;
          r.vz = vz;
          const s = Math.sin(pose.turn);
          const c = Math.cos(pose.turn);
          const most = pose.holds ? k.swingMax : k.swingMaxEmpty;
          const zeta = pose.holds ? k.swingDamping : k.swingDampingEmpty;
          const lim = (v: number): number => Math.max(-most, Math.min(most, v));
          // (left behind by the speeding up: it hangs back the other way)
          const wantAlong = lim(-(ax * s + az * c) * k.swingGain);
          const wantAcross = lim(-(-ax * c + az * s) * k.swingGain);
          const w = k.swingW;
          const steps = Math.max(1, Math.ceil(dt / 0.008));
          const h = dt / steps;
          for (let i = 0; i < steps; i++) {
            r.vAlong += (w * w * (wantAlong - r.along) - 2 * zeta * w * r.vAlong) * h;
            r.vAcross += (w * w * (wantAcross - r.across) - 2 * zeta * w * r.vAcross) * h;
            r.along = lim(r.along + r.vAlong * h);
            r.across = lim(r.across + r.vAcross * h);
          }
        }
        // let down over the tray, the swing dies away, still swinging, to none as it lets go: the
        // fingertips drawn in under the runner no quicker than settleMost m a second (a hurried round
        // lets go still swinging a little; its lamb slides the rest onto its tray, ./sheep)
        const steadyWant = clawSteady(n.acts, u);
        let keep = 1;
        if (steadyWant >= r.steady) r.steady = steadyWant;
        else if (r.steady > 1e-9) {
          const off = (pose.cord + CLAW_MODEL.tipDrop) * Math.hypot(Math.sin(r.along), Math.sin(r.across));
          keep = Math.max(steadyWant / r.steady, off > 1e-9 ? 1 - (k.settleMost * dt) / off : 0);
          r.steady *= keep;
        }
        r.along *= keep;
        r.across *= keep;
        r.vAlong *= keep;
        r.vAcross *= keep;
        // the fingertips at the pendulum's end: along the arm (sin turn, cos turn), across it (-cos turn, sin turn)
        const len = pose.cord + CLAW_MODEL.tipDrop;
        const al = len * Math.sin(r.along);
        const cr = len * Math.sin(r.across);
        const s = Math.sin(pose.turn);
        const c = Math.cos(pose.turn);
        const down = len * Math.cos(r.along) * Math.cos(r.across);
        return {
          ...pose,
          nod,
          handTurn,
          swing: { along: r.along, across: r.across },
          steady: r.steady,
          hang: { ...pose.hang, y: pose.hang.y + dy },
          tip: { x: hx + al * s - cr * c, y: pose.hang.y + dy - down, z: hz + al * c + cr * s },
        };
      });
      return last;
    },
  };
}

/** The one every part of the page reads (the claws and their lambs). */
export const CLAW_RIGS = clawRigs();

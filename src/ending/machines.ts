// The machines broken, each in a big funny way of its own, and left that way (nothing rights
// itself): the needles' arms fly about and end hanging, the whole machine knocked askew, big
// yellow sparks off them all the time; the sprays foam over, white froth welling out of them; the
// rollers twist to and fro in fits, lean over more and more and cough wool; the canning machines
// shake in fits and cough dark smoke, and the one two sheep bounce on gives like a cushion under
// each landing (`thumps`), its round badge knocked askew, its two chimneys popped off one after the
// other to lie on the floor; the arrow lights flicker. Nothing burns, nothing blows up. Every part
// is moved from where it stood when the line stopped (the line no longer moves them).
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three';
import type { Camera } from 'three';
import type { Level3Fx } from '../level3/acts/fx';
import type { Say } from './events';

interface Part {
  obj: Object3D;
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
}
const keep = (obj: Object3D): Part => ({ obj, position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone() });
const put = (p: Part): void => {
  p.obj.position.copy(p.position);
  p.obj.quaternion.copy(p.quaternion);
  p.obj.scale.copy(p.scale);
};

interface Machine {
  kind: 'needle' | 'spray' | 'rollers' | 'canner';
  /** Its line, counted from the back (1 ..). */
  line: number;
  whole: Part;
  /** The part that moves (the needle's arm, the spray's head, the canner's badge). */
  part: Part | null;
  /** The canner's chimneys, where its smoke comes out (and which pop off). */
  chimneys: Part[];
  /** Where it stands. */
  at: Vector3;
  seed: number;
}

export interface MachineNumbers {
  breakAt: number;
  /** A chimney pops off the bounced canning machine at this landing, and the other at that one. */
  capPop1: number;
  capPop2: number;
  /** How big the sparks are, metres, and how often one bursts, seconds. */
  sparkSize: number;
  sparkEvery: number;
  /** How often a spray wells a ball of froth, seconds. */
  frothEvery: number;
}

export interface Machines {
  /** Second t; `fx` for the puffs and smoke; sparks drawn facing `camera`; `thumps`: when a sheep lands on the canning machine at `bounced`. */
  draw(t: number, n: MachineNumbers, fx: Level3Fx, camera: Camera, thumps: readonly number[], bounced: { x: number; z: number } | null, stepped?: { at: { x: number; z: number }; steps: readonly number[] } | null): void;
  restore(): void;
}

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number): number => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A four-point star (a spark), 1 across. */
function starShape(): ShapeGeometry {
  const s = new Shape();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? 0.5 : 0.14;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return new ShapeGeometry(s);
}

/** The lights that flicker (the arrows on the belts). */
const LIGHTS = ['level3-goods-bars', 'level3-load-bars', 'level3-entry-bars'];

/** `say`: for the sound, each spark, twist, cough, popped chimney and flicker as it comes. */
export function breakTheMachines(scene: Object3D, say: Say = () => undefined): Machines {
  const found: Machine[] = [];
  scene.traverse((o) => {
    const m = /^level3-(needle|spray|rollers|canner)-(\d+)$/.exec(o.name);
    if (!m) return;
    for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return;
    const kind = m[1] as Machine['kind'];
    const find = (...names: string[]): Object3D | null => {
      for (const name of names) {
        const x = o.getObjectByName(name);
        if (x) return x;
      }
      return null;
    };
    const part = kind === 'needle' ? find('SHOT_SYRINGE', 'syringe') : kind === 'spray' ? find('spray-head', 'SPRAY') : kind === 'rollers' ? null : find('CANNER_BADGE');
    const chimneys = kind === 'canner' ? [find('CANNER_CHIMNEY_0'), find('CANNER_CHIMNEY_1')].filter((c): c is Object3D => c !== null).map(keep) : [];
    found.push({ kind, line: 0, whole: keep(o), part: part ? keep(part) : null, chimneys, at: o.getWorldPosition(new Vector3()), seed: found.length * 1.37 + 0.5 });
  });
  // (lines from the back: by where each machine stands)
  const zs = [...new Set(found.map((m) => Math.round(m.at.z * 10) / 10))].sort((a, b) => a - b);
  for (const m of found) m.line = zs.indexOf(Math.round(m.at.z * 10) / 10) + 1;
  const lights: Object3D[] = [];
  scene.traverse((o) => {
    if (LIGHTS.includes(o.name)) lights.push(o);
  });

  // the sparks: yellow four-point stars with white middles, flying out and gone in 0.3 s
  const group = new Group();
  group.name = 'ending-sparks';
  scene.add(group);
  const MOST = 160;
  const yellow = new InstancedMesh(starShape(), new MeshBasicMaterial({ color: '#f6c64a' }), MOST);
  const white = new InstancedMesh(starShape(), new MeshBasicMaterial({ color: '#ffffff' }), MOST);
  for (const s of [yellow, white]) {
    s.frustumCulled = false;
    s.count = 0;
    s.renderOrder = 5;
    group.add(s);
  }
  const bursts: { at: number; x: number; y: number; z: number; seed: number }[] = [];
  let sparkAt = -Infinity;
  let frothAt = -Infinity;
  let coughAt = -Infinity;
  let woolAt = -Infinity;
  let coughed = 0;
  let sparks = 0;
  /** Where a popped chimney started from and comes down, in the world. */
  const caps = new Map<Part, { from: Vector3; to: Vector3 }>();
  const downed = new Set<Part>();
  /** (for the sound: which twist each roller was in, which flicker the lights were at and were they all on) */
  const twists = new Map<Machine, number>();
  let flick = -1;
  let calm = true;
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const sc = new Vector3();
  const turn = new Quaternion();
  const axis = new Vector3();
  const at = new Vector3();

  return {
    draw(t, n, fx, camera, thumps, bounced, stepped = null) {
      const since0 = t - n.breakAt;
      // (how many landings so far, and how long since the last)
      let landed = 0;
      for (const when of thumps) if (t >= when) landed++;
      const sinceThump = landed > 0 ? t - thumps[landed - 1] : Infinity;
      const isBounced = (m: Machine): boolean => bounced !== null && m.kind === 'canner' && Math.hypot(m.at.x - bounced.x, m.at.z - bounced.z) < 1.5;
      for (const m of found) {
        // each comes in a little after the one before, by line
        const s = since0 - (m.line - 1) * 0.35 - (m.kind === 'canner' ? 0.2 : 0);
        put(m.whole);
        if (m.part) put(m.part);
        for (const c of m.chimneys) if (!caps.has(c)) put(c);
        if (m.kind === 'canner' && isBounced(m)) {
          // a cushion: pressed down and out as one lands on it, up past its height and back, quivering
          const press = sinceThump < 0.5 ? Math.exp(-sinceThump * 9) * Math.cos(sinceThump * 26) : 0;
          m.whole.obj.scale.set(m.whole.scale.x * (1 + 0.08 * press), m.whole.scale.y * (1 - 0.2 * press), m.whole.scale.z * (1 + 0.08 * press));
          if (m.part && landed >= 2) {
            turn.setFromAxisAngle(axis.set(0, 0, 1), 0.5 + 0.3 * press);
            m.part.obj.quaternion.premultiply(turn);
          }
          // its chimneys pop off like corks, one and then the other, and lie where they come down
          m.chimneys.forEach((c, k) => {
            const popAt = thumps[Math.round(k === 0 ? n.capPop1 : n.capPop2) - 1];
            if (popAt === undefined || t < popAt || !c.obj.parent) return;
            let way = caps.get(c);
            if (!way) {
              put(c);
              c.obj.updateWorldMatrix(true, false);
              const from = c.obj.getWorldPosition(new Vector3());
              way = { from, to: new Vector3(from.x + (k === 0 ? -4.5 : 3.5), 0.45, from.z + 6.5 + k * 1.5) };
              caps.set(c, way);
              for (let j = 0; j < 3; j++) fx.smoke(0, from.x, from.y + 0.6 + j * 0.5, from.z, j + k * 5);
              say({ beat: 'chimneyOff', x: from.x, z: from.z });
            }
            const u = Math.min(1, (t - popAt) / 0.95);
            at.lerpVectors(way.from, way.to, u);
            at.y += 7 * 4 * u * (1 - u);
            // (one small hop where it lands)
            const after = t - popAt - 0.95;
            if (after >= 0 && !downed.has(c)) {
              downed.add(c);
              say({ beat: 'chimneyLand', x: way.to.x, z: way.to.z });
            }
            if (after > 0 && after < 0.3) at.y += 0.8 * 4 * (after / 0.3) * (1 - after / 0.3);
            c.obj.parent.updateWorldMatrix(true, false);
            c.obj.position.copy(c.obj.parent.worldToLocal(at));
            c.obj.quaternion.copy(c.quaternion);
            turn.setFromAxisAngle(axis.set(1, 0, 0.3).normalize(), u * Math.PI * 3 + 1.35);
            c.obj.quaternion.premultiply(turn);
          });
          continue;
        }
        if (s <= 0) continue;
        const part = m.part?.obj;
        if (m.kind === 'needle') {
          // knocked askew (it stays so), its arm flung about, wide at first and again in fits, hanging in the end
          turn.setFromAxisAngle(axis.set(0, 0, 1), ease(s / 0.25) * 0.16 * (m.line % 2 === 0 ? 1 : -1));
          m.whole.obj.quaternion.premultiply(turn);
          if (part) {
            const fit = 0.5 + 0.5 * Math.sin(s * 1.7 + m.seed * 3);
            const swing = 0.55 + (0.5 * Math.exp(-s * 0.5) + 0.35 * fit) * Math.sin(s * 9 + m.seed);
            turn.setFromAxisAngle(axis.set(1, 0, 0), ease(s / 0.25) * swing);
            part.quaternion.premultiply(turn);
            turn.setFromAxisAngle(axis.set(0, 1, 0), ease(s / 0.25) * 0.5 * Math.sin(s * 6.3 + m.seed * 2));
            part.quaternion.premultiply(turn);
          }
        } else if (m.kind === 'spray') {
          // its head knocked over to one side, nodding as the froth comes
          if (part) {
            turn.setFromAxisAngle(axis.set(0, 0, 1), ease(s / 0.4) * (0.35 + 0.12 * Math.sin(s * 11 + m.seed)) * (m.line % 2 === 0 ? -1 : 1));
            part.quaternion.premultiply(turn);
          }
        } else if (m.kind === 'rollers') {
          // (its model is one piece, turned about a point off its middle: so not spun, only twisted to and
          // fro in fits, faster at first, and leaning over more and more)
          const fit = s < 1.5 ? Math.sin(s * 22) : Math.sin(Math.floor((s - 1.5) * 3) * 2.4) * ease((((s - 1.5) * 3) % 1) * 3);
          turn.setFromAxisAngle(axis.set(0, 1, 0), fit * ((11 * Math.PI) / 180));
          m.whole.obj.quaternion.premultiply(turn);
          const twist = s < 1.5 ? Math.floor((s * 22) / Math.PI) : 1000 + Math.floor((s - 1.5) * 3);
          if (twists.get(m) !== twist) say({ beat: 'rollerJerk', x: m.at.x, z: m.at.z });
          twists.set(m, twist);
          turn.setFromAxisAngle(axis.set(1, 0, 0), ease(s / 3.5) * 0.17 * (m.line % 2 === 0 ? 1 : -1));
          m.whole.obj.quaternion.premultiply(turn);
          // (the ones a sheep lands on on its way to the canning machine give under it like the machine does)
          if (stepped && Math.abs(m.at.z - stepped.at.z) < 4.5 && Math.abs(m.at.x - stepped.at.x) < 4) {
            let last = -Infinity;
            for (const when of stepped.steps) if (t >= when) last = when;
            const since = t - last;
            const press = since < 0.5 ? Math.exp(-since * 9) * Math.cos(since * 26) : 0;
            m.whole.obj.scale.set(m.whole.scale.x * (1 + 0.08 * press), m.whole.scale.y * (1 - 0.2 * press), m.whole.scale.z * (1 + 0.08 * press));
          }
        } else if (m.kind === 'canner') {
          // shaking in fits (+-0.2 m, a fit every 0.5 s), its badge hanging askew and swinging
          const w = ((s + m.seed) % 0.5) / 0.5;
          m.whole.obj.position.x += w < 0.5 ? 0.2 * Math.sin(w * Math.PI * 12) * (1 - w * 2) : 0;
          if (part) {
            turn.setFromAxisAngle(axis.set(0, 0, 1), ease(s / 0.3) * 0.35 + 0.12 * Math.sin(s * 6) * Math.exp(-s * 0.5));
            part.quaternion.premultiply(turn);
          }
        }
      }
      // big sparks off the needles, one after another, all the time
      if (since0 > 0 && t - sparkAt >= n.sparkEvery) {
        sparkAt = t;
        const needles = found.filter((m) => m.kind === 'needle' && since0 - (m.line - 1) * 0.35 > 0);
        if (needles.length > 0) {
          const m = needles[sparks++ % needles.length];
          (m.part?.obj ?? m.whole.obj).getWorldPosition(at);
          bursts.push({ at: t, x: at.x, y: at.y + 1.2, z: at.z + 0.5, seed: t * 7 });
          say({ beat: 'spark', x: at.x, z: at.z });
        }
      }
      // the sprays foam over: froth wells out of each, down its front and onto the floor before it
      if (since0 > 0 && t - frothAt >= n.frothEvery) {
        frothAt = t;
        const k = Math.floor(t / Math.max(1e-3, n.frothEvery));
        for (const m of found) {
          if (m.kind !== 'spray' || since0 - (m.line - 1) * 0.35 <= 0) continue;
          (m.part?.obj ?? m.whole.obj).getWorldPosition(at);
          const out = hash(k, m.line) * 3.2;
          fx.cloud(0, at.x + (hash(k, m.line + 9) - 0.5) * 2.4, Math.max(0.5, at.y + 0.4 - out * 0.9), at.z + 0.6 + out, 0.55 + 0.3 * hash(k, m.line + 3), k + m.line * 17);
        }
      }
      // the canning machines nobody is on cough dark smoke by turns; the bounced one at every third landing
      if (since0 > 0.6 && t - coughAt >= 0.55) {
        coughAt = t;
        const others = found.filter((m) => m.kind === 'canner' && !isBounced(m) && m.chimneys.length > 0);
        if (others.length > 0) {
          const m = others[Math.floor(t / 0.55) % others.length];
          m.chimneys[Math.floor(t * 3) % m.chimneys.length].obj.getWorldPosition(at);
          fx.smoke(0, at.x, at.y + 1.2, at.z, t);
          say({ beat: 'cannerCough', x: at.x, z: at.z });
        }
      }
      while (coughed < landed) {
        coughed++;
        if (coughed % 3 !== 0) continue;
        for (const m of found) {
          if (!isBounced(m)) continue;
          fx.smoke(0, m.at.x, m.whole.obj.position.y + 5, m.at.z, coughed + m.seed);
          say({ beat: 'cannerCough', x: m.at.x, z: m.at.z });
        }
      }
      // the rollers cough a ball of wool out of their tops by turns
      if (since0 > 1 && t - woolAt >= 0.45) {
        woolAt = t;
        const rollers = found.filter((m) => m.kind === 'rollers');
        if (rollers.length > 0) {
          const m = rollers[Math.floor(t / 0.45) % rollers.length];
          fx.cloud(0, m.at.x + (hash(t, 1) - 0.5) * 2, 5 + hash(t, 2) * 1.5, m.at.z + (hash(t, 3) - 0.5) * 2, 0.7, Math.floor(t * 50));
          say({ beat: 'rollerCough', x: m.at.x, z: m.at.z });
        }
      }
      // the arrow lights flicker, each row by itself
      lights.forEach((l, k) => {
        l.visible = since0 <= 0 || hash(Math.floor(t * 11), k) > 0.4;
      });
      // (a fit of flickering begins: some off where all were on)
      if (lights.length > 0 && Math.floor(t * 11) !== flick) {
        flick = Math.floor(t * 11);
        const allOn = lights.every((l) => l.visible);
        if (calm && !allOn) say({ beat: 'lights' });
        calm = allOn;
      }
      // draw the sparks: each burst six stars flying out, 0.3 s
      let k = 0;
      camera.getWorldQuaternion(q);
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        const u = (t - b.at) / 0.3;
        if (u > 1 || u < 0) {
          if (u > 1) bursts.splice(i, 1);
          continue;
        }
        for (let j = 0; j < 6 && k < MOST; j++) {
          const a = b.seed + j * 1.05;
          p.set(b.x + Math.cos(a) * 2.6 * u, b.y + 1.2 * u + Math.sin(a) * 1.6 * u, b.z);
          const size = n.sparkSize * (j % 2 === 0 ? 1 : 0.6) * Math.sin(Math.PI * Math.min(1, u * 1.3));
          yellow.setMatrixAt(k, m4.compose(p, q, sc.setScalar(Math.max(1e-3, size))));
          white.setMatrixAt(k, m4.compose(p, q, sc.setScalar(Math.max(1e-3, size * 0.4))));
          k++;
        }
      }
      yellow.count = white.count = k;
      yellow.instanceMatrix.needsUpdate = white.instanceMatrix.needsUpdate = true;
    },
    restore() {
      for (const m of found) {
        put(m.whole);
        if (m.part) put(m.part);
        for (const c of m.chimneys) put(c);
      }
      for (const l of lights) l.visible = true;
      group.removeFromParent();
    },
  };
}

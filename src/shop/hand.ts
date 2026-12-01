// The bag of seed in the hand: it hangs below the pointer and follows it on a spring, swinging a
// little with the hand's speed. Bought, it jumps there from its slot; given back, it jumps home.
// Sown, it tips over above the spot, the seeds fall out onto it, and the bag is gone; where they
// land the ground lights up in the grade's colour and fades. Turned away (off the paper), it
// shakes its head.
import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Ctx } from '../main';
import { mulberry32 } from '../world/layout';
import { backOut, powerOut, shake } from '../hud/juice';
import { counterScale } from '../hud/layout';
import { glowFragment, glowVertex, seedFragment, seedVertex } from './glsl';
import { createPictures, makePart, shadeUnder } from './paper';
import type { Part } from './paper';
import { BAG } from './parts';
import { createScreenLayer } from './screen';
import { softLook } from '../world/palette';

const DEG = Math.PI / 180;
const MAX_SEEDS = 64;
const MAX_GLOWS = 4;

export interface Spot {
  x: number;
  y: number;
  h: number;
  turn: number;
}

export interface HandView {
  /** A bag of `grade` is now in the hand; it jumps there from `from` (a slot), or appears in place. */
  take(grade: number, from: Spot | null): void;
  /** The bag goes back to `to` (its slot) and is gone. */
  giveBack(to: Spot | null): void;
  /**
   * Pour the bag out over the point (px, py) on the window; `land` is called once the seeds are
   * on the ground there, with the moment for the ground to light up (`glow(x, z, grade)`).
   */
  pour(px: number, py: number, land: () => void): void;
  /** The ground at (x, z) world metres lights up in the colour of `grade`. */
  glow(x: number, z: number, grade: number, radius: number): void;
  /** No: the bag shakes its head. */
  deny(): void;
  /** True while a pour is under way (the bag is not to be used again). */
  readonly pouring: boolean;
  /** The pointer as last seen, CSS px over the canvas (null before it moved there). */
  readonly pointer: { x: number; y: number } | null;
}

interface Seed {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it lands (layer units, y up). */
  floor: number;
  age: number;
  landed: number;
  size: number;
  turn: number;
  color: Color;
}

export function buildHand(ctx: Ctx): HandView {
  const { scene, camera, renderer, tune, time } = ctx;
  const canvas = renderer.domElement;
  const layer = createScreenLayer('seed-hand');
  scene.add(layer.root);
  const pictures = createPictures(renderer, () => {
    if (time.paused) time.step(0);
  });
  const maps = [1, 2, 3, 4].map((g) => pictures.load(BAG.files[g]));
  const bagShade = makePart('shop-hand-bag-shade', maps[1], 20, true);
  const bag: Part = makePart('shop-hand-bag', maps[1], 20.5);
  layer.root.add(bagShade, bag);
  bag.visible = bagShade.visible = false;

  // Seeds: tiny ovals on the same layer.
  const seedMaterial = new ShaderMaterial({ name: 'shop-seeds', vertexShader: seedVertex, fragmentShader: seedFragment, transparent: true, depthWrite: false, depthTest: false });
  const seedMesh = new InstancedMesh(new PlaneGeometry(1, 1), seedMaterial, MAX_SEEDS);
  const seedLook = new InstancedBufferAttribute(new Float32Array(MAX_SEEDS * 4), 4);
  seedLook.setUsage(DynamicDrawUsage);
  seedMesh.geometry.setAttribute('aSeed', seedLook);
  seedMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  seedMesh.count = 0;
  seedMesh.frustumCulled = false;
  seedMesh.renderOrder = 21;
  layer.root.add(seedMesh);
  const seeds: Seed[] = [];
  const rand = mulberry32(9157);

  // The glow of a patch just sown, on the ground.
  const glows = Array.from({ length: MAX_GLOWS }, (_, k) => {
    const material = new ShaderMaterial({
      name: 'shop-sown-glow',
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      uniforms: { uColor: { value: new Color() }, uAlpha: { value: 0 }, uSeed: { value: k * 1.7 } },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(new PlaneGeometry(1, 1), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 3;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, material, t: Infinity, size: 1, side: 1 };
  });
  let nextGlow = 0;

  // The pointer, over the canvas.
  let pointer: { x: number; y: number } | null = null;
  window.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
  });
  canvas.addEventListener('pointerdown', (e) => {
    const box = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
  });

  /** Whether the hand holds a bag. */
  let holding = false;
  /** Where the bag is drawn (CSS px, y down), its speed, and its turn. */
  const at = { x: 0, y: 0, vx: 0, vy: 0 };
  let turn = 0;
  let size = 1;
  /** A jump in progress: from a slot to the hand, or from the hand to a slot. */
  let jump: { from: Spot; to: Spot | null; t: number; home: boolean } | null = null;
  let pourT = Infinity;
  let pourAt = { x: 0, y: 0 };
  let pourLand: (() => void) | null = null;
  let sinceDeny = Infinity;
  let sinceTake = Infinity;
  let side = 1;
  const shaken = { turn: 0, scale: 1 };
  const m = new Matrix4();
  const q = new Quaternion();
  const v3 = new Vector3();
  const s3 = new Vector3();
  const zAxis = new Vector3(0, 0, 1);
  const shadeColor = new Color();
  const seedColors = [new Color('#8a6a3e'), new Color('#b08a52'), new Color('#6e5232')];

  const rest = (): { x: number; y: number } => {
    const k = scaleNow();
    const p = pointer ?? { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    return { x: p.x + tune.get('shop.handX') * k, y: p.y + tune.get('shop.handY') * k };
  };
  const scaleNow = (): number => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    return counterScale(w, h, tune.get('shop.size'), tune.get('counter.scaleMin'), tune.get('counter.scaleMax'));
  };

  const tick = (dt: number): void => {
    const viewW = canvas.clientWidth || 1;
    const viewH = canvas.clientHeight || 1;
    layer.root.visible = pictures.ready;
    layer.place(camera, viewW, viewH, camera.near + tune.get('counter.depth') * 0.75);
    const k = scaleNow();
    const h = tune.get('shop.handSize') * k;

    // Follow the hand on a spring; lean with its speed.
    const goal = rest();
    const w = tune.get('shop.handFollow');
    if (holding && pourT === Infinity && !jump) {
      const ax = w * w * (goal.x - at.x) - 2 * w * at.vx;
      const ay = w * w * (goal.y - at.y) - 2 * w * at.vy;
      at.vx += ax * dt;
      at.vy += ay * dt;
      at.x += at.vx * dt;
      at.y += at.vy * dt;
    }
    let lean = tune.get('shop.handLean') * DEG - at.vx * tune.get('shop.handSwing');
    size = h;
    sinceTake += dt;
    sinceDeny += dt;

    if (jump) {
      jump.t += dt;
      const u = Math.min(1, jump.t / tune.get('shop.takeTime'));
      const e = powerOut(u, 2);
      const to = jump.to ?? { x: goal.x, y: goal.y, h, turn: lean };
      const from = jump.from;
      const arc = -Math.sin(Math.PI * u) * 40 * k;
      at.x = from.x + (to.x - from.x) * e;
      at.y = from.y + (to.y - from.y) * e + arc;
      size = from.h + (to.h - from.h) * e;
      lean = -from.turn + (lean - -from.turn) * e;
      if (u >= 1) {
        const home = jump.home;
        jump = null;
        at.vx = at.vy = 0;
        if (home) holding = false;
        else sinceTake = 0;
      }
    }

    // Pouring: lift up beside the spot and tip over, the mouth above it; the seeds fall out.
    if (pourT < Infinity) {
      pourT += dt;
      const T = tune.get('shop.pourTime');
      const u = Math.min(1, pourT / T);
      const tip = backOut(Math.min(1, u / 0.55), 1.4);
      const tipTurn = tune.get('shop.pourTurn') * DEG * tip;
      // where the mouth (top middle) should be: a little above the spot
      const mouthX = pourAt.x;
      const mouthY = pourAt.y - 26 * k;
      // the bag turns clockwise on screen: its mouth swings to the right and down
      const reachX = Math.sin(tipTurn) * (h / 2);
      const reachY = -Math.cos(tipTurn) * (h / 2);
      const lift = Math.min(1, u / 0.35);
      at.x = at.x + (mouthX - reachX - at.x) * Math.min(1, lift * 0.9 + dt * 20);
      at.y = at.y + (mouthY - reachY - at.y) * Math.min(1, lift * 0.9 + dt * 20);
      lean = lean * (1 - tip) + tipTurn;
      // seeds out while it is tipped
      if (u > 0.3 && u < 0.75 && seeds.length < MAX_SEEDS) {
        const want = Math.round(tune.get('shop.seeds') * Math.min(1, (u - 0.3) / 0.45));
        const out = seeds.filter((s) => s.age >= 0).length;
        for (let n = out; n < want && seeds.length < MAX_SEEDS; n++) {
          const c = layer.at(mouthX, mouthY);
          seeds.push({
            x: c.x + (rand() - 0.5) * 6 * k,
            y: c.y,
            vx: (rand() - 0.5) * 70 * k,
            vy: (20 + rand() * 40) * k,
            floor: layer.at(pourAt.x, pourAt.y).y + (rand() - 0.5) * 16 * k,
            age: 0,
            landed: -1,
            size: tune.get('shop.seedSize') * k * (0.7 + 0.6 * rand()),
            turn: rand() * 6.28,
            color: seedColors[Math.floor(rand() * seedColors.length)],
          });
        }
      }
      if (u >= 0.62 && pourLand) {
        const fn = pourLand;
        pourLand = null;
        fn();
      }
      size = h * (u < 0.8 ? 1 : 1 - powerOut((u - 0.8) / 0.2, 2));
      if (u >= 1) {
        pourT = Infinity;
        holding = false;
      }
    }

    // Shaking its head, and a pop when it arrives in the hand.
    const denyT = tune.get('shop.denyTime');
    const no = sinceDeny < denyT ? tune.get('shop.denyTurn') * Math.sin(2 * Math.PI * tune.get('shop.denyRate') * sinceDeny) * (1 - sinceDeny / denyT) ** 2 : 0;
    shake(sinceTake, tune.get('shop.popTime'), tune.get('shop.popTurn') * side, tune.get('shop.popSwell'), shaken);
    turn = lean + no + shaken.turn;

    const show = holding || jump !== null || pourT < Infinity;
    bag.visible = show && size > 0.5;
    if (bag.visible) {
      const c = layer.at(at.x, at.y);
      bag.position.set(c.x, c.y, 0);
      bag.rotation.z = -turn;
      bag.scale.set(size * BAG.aspect * shaken.scale, size * shaken.scale, 1);
      shadeUnder(bagShade, bag, tune.get('shop.shadowX') * k * 1.6, -tune.get('shop.shadowY') * k * 1.6);
      const u = bagShade.material.uniforms;
      shadeColor.set(tune.get('counter.shadowColor'));
      u.uFlat.value.set(shadeColor.r, shadeColor.g, shadeColor.b, 1);
      u.uBlur.value = tune.get('shop.shadowSoft') + 0.6;
      u.uOpacity.value = tune.get('shop.shadow') * 0.8;
    } else bagShade.visible = false;

    // Seeds: fall, land, fade.
    let n = 0;
    for (let i = seeds.length - 1; i >= 0; i--) {
      const s = seeds[i];
      s.age += dt;
      if (s.landed < 0) {
        s.vy -= 900 * k * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.turn += s.vx * 0.05 * dt;
        if (s.y <= s.floor) {
          s.y = s.floor;
          s.landed = 0;
        }
      } else s.landed += dt;
      const fade = s.landed < 0 ? 1 : 1 - s.landed / 0.35;
      if (fade <= 0) {
        seeds.splice(i, 1);
        continue;
      }
      m.compose(v3.set(s.x, s.y, 0.5), q.setFromAxisAngle(zAxis, s.turn), s3.set(s.size * 2, s.size * 1.4, 1));
      seedMesh.setMatrixAt(n, m);
      seedLook.setXYZW(n, s.color.r, s.color.g, s.color.b, fade);
      n++;
    }
    seedMesh.count = n;
    seedMesh.instanceMatrix.needsUpdate = true;
    seedLook.needsUpdate = true;

    // Glows on the ground: swell in with a pop, fade out.
    for (const g of glows) {
      if (g.t === Infinity) continue;
      g.t += dt;
      const T = tune.get('shop.flashTime');
      if (g.t >= T) {
        g.t = Infinity;
        g.mesh.visible = false;
        continue;
      }
      shake(g.t, Math.min(0.5, T), 0, 0.12 * g.side, shaken);
      const grow = 0.75 + 0.25 * backOut(Math.min(1, g.t / 0.18));
      const s = g.size * grow * shaken.scale;
      g.mesh.scale.set(s, s, 1);
      const rise = Math.min(1, g.t / 0.06);
      g.material.uniforms.uAlpha.value = tune.get('shop.flash') * rise * (1 - g.t / T) ** 2;
      g.mesh.visible = true;
    }
  };
  time.onTick(tick);

  return {
    take(g, from) {
      bag.material.uniforms.uMap.value = maps[g - 1] ?? maps[1];
      // the soft colour grade takes a little colour out of the middle bag (as in its slot)
      (bag.material.uniforms.uDim.value as Vector2).set(g === 3 && softLook(tune) ? tune.get('look.bag3Grey') : 0, 0);
      bagShade.material.uniforms.uMap.value = bag.material.uniforms.uMap.value;
      holding = true;
      pourT = Infinity;
      pourLand = null;
      side = -side;
      const goal = rest();
      if (from) {
        jump = { from: { ...from }, to: null, t: 0, home: false };
        at.x = from.x;
        at.y = from.y;
      } else {
        at.x = goal.x;
        at.y = goal.y;
        sinceTake = 0;
      }
      at.vx = at.vy = 0;
    },
    giveBack(to) {
      if (!holding) return;
      if (!to) {
        holding = false;
        return;
      }
      jump = { from: { x: at.x, y: at.y, h: size, turn: -turn }, to: { ...to }, t: 0, home: true };
    },
    pour(px, py, land) {
      pourT = 0;
      pourAt = { x: px, y: py };
      pourLand = land;
      jump = null;
    },
    glow(x, z, g, radius) {
      const slot = glows[nextGlow];
      nextGlow = (nextGlow + 1) % glows.length;
      const key = g >= 4 ? 'shop.flash4' : g === 3 ? 'shop.flash3' : 'shop.flash2';
      (slot.material.uniforms.uColor.value as Color).set(tune.get(key));
      slot.material.uniforms.uSeed.value = rand() * 10;
      slot.mesh.position.set(x, 0.03, z);
      slot.size = radius * 2.7;
      slot.t = 0;
      slot.side = -slot.side;
    },
    deny() {
      sinceDeny = 0;
    },
    get pouring() {
      return pourT < Infinity;
    },
    get pointer() {
      return pointer;
    },
  };
}

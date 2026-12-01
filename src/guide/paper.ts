// Paper pieces held just above the picture: the hand and the scissors (the pointer's own
// pictures in public/ui/), and a paper arrow. They live in the scene like the counter does, a
// little in front of the camera and facing it, so they go through the same last pass as the
// paper; one unit is one CSS pixel, placed by where things are on the screen.
import {
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShaderMaterial,
  ShapeGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  Vector4,
} from 'three';
import type { PerspectiveCamera, Scene, Texture, WebGLRenderer } from 'three';
import { addWordsFont, WORDS_FONT } from '../hud/words-font';

export type Picture = 'hand-open' | 'hand-shut' | 'scissors-open' | 'scissors-shut';
const HANDS: readonly Picture[] = ['hand-open', 'hand-shut'];
const SCISSORS: readonly Picture[] = ['scissors-open', 'scissors-shut'];

/**
 * Where on each picture the thing touches the ground, share of its size from the top left: the
 * tip of the scissors (as the pointer, src/hud/pointer.ts HOTSPOTS) and the middle of the palm.
 */
const ANCHOR: Record<Picture, [number, number]> = {
  'scissors-open': [6 / 32, 5 / 32],
  'scissors-shut': [6 / 32, 5 / 32],
  'hand-open': [16 / 32, 19 / 32],
  'hand-shut': [16 / 32, 17 / 32],
};

export interface Look {
  /** Where the anchor goes, CSS pixels from the top left of the canvas. */
  x: number;
  y: number;
  /** Size across, CSS pixels. */
  size: number;
  /** Turn about the anchor, radians (positive = anticlockwise). */
  turn: number;
  opacity: number;
  /** The shade on the paper: offset in CSS pixels (down is +y) and opacity. */
  shadowX: number;
  shadowY: number;
  shadow: number;
}

export interface PaperPiece {
  show(look: Look): void;
  hide(): void;
}

export interface PaperLayer {
  /** A picture from public/ui/; `setPicture` swaps it. */
  picture(first: Picture): PaperPiece & { setPicture(p: Picture): void };
  /** A paper arrow pointing both ways, left and right; `size` is its length. */
  arrow(fill: string, ink: string): PaperPiece & { setColors(fill: string, ink: string): void };
  /** Three short strokes of ink, one above the other: the marks a quick movement leaves. `size` is their length. */
  marks(ink: string): PaperPiece;
  /**
   * Any cut-out picture of the game (a path under the page's base, `texels` across), inked and
   * shaded as the hand is: placed by its middle, `wide` and `tall` times its size (below 0: turned
   * round to face the other way).
   */
  sticker(file: string, texels: number): PaperPiece & { shape(wide: number, tall: number): void };
  /** A few short strokes fanned out from a point: something was pressed there. `size` is their length. */
  spark(ink: string): PaperPiece;
  /**
   * A ring cut from paper, to be filled in: short dashes of paper all round, and over them a solid
   * band (in `fill`) that goes round from the top, clockwise, as far as `progress` (0 .. 1). `size`
   * is its radius.
   */
  ring(colors: RingColors): PaperPiece & { set(progress: number, colors?: RingColors): void };
  /** One word on a slip of paper. `size` is the slip's height; it is as wide as the word needs. */
  word(colors: { paper: string; ink: string }): PaperPiece & { set(text: string): void; readonly aspect: number };
  /** Call once a tick, before placing pieces: follows the camera and the window. */
  follow(): void;
  /** A point in the world on the screen, CSS pixels from the top left; null behind the camera. */
  toScreen(x: number, y: number, z: number): [number, number] | null;
  readonly width: number;
  readonly height: number;
}

export interface RingColors {
  paper: string;
  ink: string;
  fill: string;
  shade: string;
}

/** In front of the near plane by this much, metres: in front of everything in the field. */
const DEPTH = 0.3;

/** How the hand and the scissors are inked (the pictures themselves are the pointer's). */
export interface PictureStyle {
  /** The ink round the outside, and how much thicker it is drawn than in the picture (picture texels). */
  outline: string;
  outlineWidth: number;
  /** The soft shade under the piece: its colour and how far it blurs out (picture texels). */
  shade: string;
  shadeBlur: number;
  /** How far the red of the scissors' handles goes down to a brick red (0 .. 1). */
  brick: number;
}

const DEFAULT_STYLE: PictureStyle = { outline: '#5d4b73', outlineWidth: 0, shade: '#2a2030', shadeBlur: 0, brick: 0 };

/** The pictures are this many texels across (the 2x pointer pictures). */
const TEXELS = 64;
/** The quad is this much bigger than the picture, so the thicker ink and the shade have room. */
const ROOM = 1.3;

const pictureVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// One of the pointer's pictures, inked: drawn thicker all round in uOutline, the pale sticker
// edge of the scissors (uSticker) inked the same, their red handles taken down to brick (uBrick).
// As a shade (uShade.a > 0): only its outline, blurred, in uShade.rgb. ASCII only.
const pictureFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform vec3 uOutline;
uniform vec4 uSize;      // texel size (uv), how many texels thicker the ink is, how big the quad is (share of the picture), blur (texels)
uniform float uSticker;
uniform float uBrick;
uniform vec4 uShade;     // rgb, 1 = draw the shade instead of the picture
varying vec2 vUv;

float pcA(vec2 uv) {
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(uMap, uv).a * inside.x * inside.y;
}

void main() {
  vec2 uv = (vUv - 0.5) * uSize.z + 0.5;
  vec4 t = texture2D(uMap, clamp(uv, 0.0, 1.0));
  t.a = pcA(uv);
  // the picture grown by the extra ink: the most cover in two rings round the pixel
  float grown = t.a;
  vec2 step1 = uSize.xx * uSize.y;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5236;
    vec2 d = vec2(cos(a), sin(a)) * step1;
    grown = max(grown, max(pcA(uv + d), pcA(uv + 0.5 * d)));
  }
  if (uShade.a > 0.5) {
    // the shade: the grown outline, blurred
    float sum = grown;
    vec2 b = uSize.xx * uSize.w;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236 + 0.26;
      vec2 d = vec2(cos(a), sin(a)) * b;
      sum += pcA(uv + d) + pcA(uv + 0.5 * d);
    }
    float s = smoothstep(0.0, 0.7, sum / 25.0);
    if (s * uOpacity < 0.003) discard;
    gl_FragColor = vec4(uShade.rgb, s * uOpacity);
    #include <colorspace_fragment>
    return;
  }
  vec3 c = t.rgb;
  // near the outside (some cover missing within a couple of texels) and pale: the sticker edge
  float edge = 1.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    edge = min(edge, pcA(uv + vec2(cos(a), sin(a)) * uSize.xx * 2.6));
  }
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float sticker = uSticker * (1.0 - edge) * smoothstep(0.55, 0.7, l) * (1.0 - smoothstep(0.1, 0.2, sat));
  c = mix(c, uOutline, sticker);
  // red handles down to brick: less bright, a little greyer
  float red = smoothstep(0.12, 0.3, c.r - max(c.g, c.b));
  c = mix(c, mix(vec3(l), c, 0.75) * 0.82, red * uBrick);
  float a = max(t.a, grown);
  if (a * uOpacity < 0.003) discard;
  gl_FragColor = vec4(mix(uOutline, c, t.a / max(a, 1e-4)), a * uOpacity);
  #include <colorspace_fragment>
}
`;

/** The ring's quad is this much bigger than the ring, so the ink, the shade and a swell have room. */
const RING_ROOM = 1.6;

// A ring as a hand cuts it (its radius a little uneven): dashes of paper with an ink edge, and a
// solid band with round ends from the top round to uProgress. As a shade (uShade.a > 0): its
// outline, soft, in uShade.rgb. Radius 1 = the ring. ASCII only.
const ringFragment = /* glsl */ `
uniform float uOpacity;
uniform float uProgress;
uniform vec4 uShape;     // half width of the band, ink width, how many dashes, how uneven
uniform float uPx;       // the ring's radius in pixels
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uFill;
uniform vec4 uShade;
varying vec2 vUv;

float wobble(float a) {
  return 1.0 + uShape.w * sin(3.0 * a + 0.7) + uShape.w * 0.5 * sin(5.0 * a + 2.1);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * ${RING_ROOM.toFixed(2)};
  float r = length(p);
  float a = atan(p.x, p.y);
  float w = wobble(a);
  float d = abs(r - w);
  float u = a / 6.2831853;
  if (u < 0.0) u += 1.0;
  float hw = uShape.x;
  // the dashes: thinner than the band, round at their ends
  float n = uShape.z;
  float hd = hw * 0.62;
  float along = abs(fract(u * n) - 0.5) / n * 6.2831853 * w;
  float len = 0.3 / n * 6.2831853;
  float dash = length(vec2(max(along - (len - hd), 0.0), d)) - hd;
  // the band, from the top round to uProgress
  float band = 1e3;
  if (uProgress >= 0.999) band = d - hw;
  else if (uProgress > 0.001) {
    float ae = uProgress * 6.2831853;
    float c0 = length(p - vec2(0.0, wobble(0.0))) - hw;
    float c1 = length(p - wobble(ae) * vec2(sin(ae), cos(ae))) - hw;
    band = u <= uProgress ? d - hw : min(c0, c1);
  }
  float px = 1.0 / max(uPx, 1.0);
  float all = min(dash, band);
  if (uShade.a > 0.5) {
    float s = 1.0 - smoothstep(-px, uShape.y + 5.0 * px, all);
    if (s * uOpacity < 0.003) discard;
    gl_FragColor = vec4(uShade.rgb, s * uOpacity);
    #include <colorspace_fragment>
    return;
  }
  float cover = 1.0 - smoothstep(uShape.y - px, uShape.y + px, all);
  if (cover * uOpacity < 0.003) discard;
  vec3 c = mix(uInk, uPaper, 1.0 - smoothstep(-px, px, dash));
  c = mix(c, uFill, 1.0 - smoothstep(-px, px, band));
  gl_FragColor = vec4(c, cover * uOpacity);
  #include <colorspace_fragment>
}
`;

export function buildPaperLayer(
  scene: Scene,
  camera: PerspectiveCamera,
  renderer: WebGLRenderer,
  redraw: () => void,
  style: () => PictureStyle = () => DEFAULT_STYLE,
  /** Are there any scissors? (Without, their pictures are not loaded.) */
  scissors = true,
): PaperLayer {
  const root = new Group();
  root.name = 'guide-paper';
  scene.add(root);
  const unit = new PlaneGeometry(1, 1);

  const loader = new TextureLoader();
  const maps = new Map<Picture, Texture>();
  for (const name of scissors ? [...HANDS, ...SCISSORS] : HANDS) {
    // The finer of the two pointer pictures: the hint is drawn bigger than the pointer.
    const map = loader.load(`${import.meta.env.BASE_URL}ui/${name}-2x.png`, redraw, undefined, redraw);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    maps.set(name, map);
  }

  const material = (order: number, map: Texture | null, color: string, mesh?: Mesh): MeshBasicMaterial => {
    const m = new MeshBasicMaterial({ map, color: new Color(color), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide });
    if (mesh) mesh.renderOrder = order;
    return m;
  };

  let width = 1;
  let height = 1;
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const v = new Vector3();

  /** A group placed with its origin at the anchor, turned about it. */
  const placeGroup = (g: Group, look: Look): void => {
    g.visible = true;
    g.position.set(look.x - width / 2, height / 2 - look.y, 0);
    g.rotation.z = look.turn;
  };

  return {
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    follow() {
      const canvas = renderer.domElement;
      width = canvas.clientWidth || 1;
      height = canvas.clientHeight || 1;
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, back);
      const depth = camera.near + DEPTH;
      const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360) * depth) / height;
      root.position.copy(camera.position).addScaledVector(back, -depth);
      root.quaternion.copy(camera.quaternion);
      root.scale.setScalar(perPixel);
    },
    toScreen(x, y, z) {
      v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      if (v.z >= -camera.near) return null;
      v.applyMatrix4(camera.projectionMatrix);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height];
    },
    picture(first) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const inked = (shade: boolean): ShaderMaterial =>
        new ShaderMaterial({
          name: shade ? 'guide-picture-shade' : 'guide-picture',
          vertexShader: pictureVertex,
          fragmentShader: pictureFragment,
          uniforms: {
            uMap: { value: maps.get(first)! },
            uOpacity: { value: 1 },
            uOutline: { value: new Color() },
            uSize: { value: new Vector4(1 / TEXELS, 0, ROOM, 0) },
            uSticker: { value: 0 },
            uBrick: { value: 0 },
            uShade: { value: new Vector4(0, 0, 0, shade ? 1 : 0) },
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: DoubleSide,
        });
      const shadeMesh = new Mesh(unit);
      const shade = inked(true);
      shadeMesh.material = shade;
      shadeMesh.renderOrder = 30;
      const picMesh = new Mesh(unit);
      const pic = inked(false);
      picMesh.material = pic;
      picMesh.renderOrder = 31;
      for (const m of [shadeMesh, picMesh]) {
        m.frustumCulled = false;
        g.add(m);
      }
      let current = first;
      const shadeColor = new Color();
      return {
        setPicture(p) {
          current = p;
          pic.uniforms.uMap.value = shade.uniforms.uMap.value = maps.get(p)!;
        },
        show(look) {
          placeGroup(g, look);
          const st = style();
          const scissors = current.startsWith('scissors');
          for (const m of [pic, shade]) {
            const u = m.uniforms;
            (u.uOutline.value as Color).set(st.outline);
            (u.uSize.value as Vector4).set(1 / TEXELS, st.outlineWidth, ROOM, st.shadeBlur);
            u.uSticker.value = scissors ? 1 : 0;
            u.uBrick.value = scissors ? st.brick : 0;
          }
          shadeColor.set(st.shade);
          (shade.uniforms.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, 1);
          const [ax, ay] = ANCHOR[current];
          // the picture's middle, from the anchor
          picMesh.position.set((0.5 - ax) * look.size, (ay - 0.5) * look.size, 0);
          picMesh.scale.set(look.size * ROOM, look.size * ROOM, 1);
          pic.uniforms.uOpacity.value = look.opacity;
          // the shade stays below and to the right on the paper however the piece turns
          const c = Math.cos(-look.turn);
          const s = Math.sin(-look.turn);
          const sx = look.shadowX;
          const sy = -look.shadowY;
          shadeMesh.position.set(picMesh.position.x + c * sx - s * sy, picMesh.position.y + s * sx + c * sy, 0);
          shadeMesh.scale.copy(picMesh.scale);
          shade.uniforms.uOpacity.value = look.opacity * look.shadow;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    sticker(file, texels) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const map = loader.load(`${import.meta.env.BASE_URL}${file}`, redraw, undefined, redraw);
      map.colorSpace = SRGBColorSpace;
      map.minFilter = LinearMipmapLinearFilter;
      map.magFilter = LinearFilter;
      const inked = (shade: boolean): ShaderMaterial =>
        new ShaderMaterial({
          name: shade ? 'guide-sticker-shade' : 'guide-sticker',
          vertexShader: pictureVertex,
          fragmentShader: pictureFragment,
          uniforms: {
            uMap: { value: map },
            uOpacity: { value: 1 },
            uOutline: { value: new Color() },
            uSize: { value: new Vector4(1 / texels, 0, ROOM, 0) },
            uSticker: { value: 0 },
            uBrick: { value: 0 },
            uShade: { value: new Vector4(0, 0, 0, shade ? 1 : 0) },
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: DoubleSide,
        });
      const shadeMesh = new Mesh(unit);
      const shade = inked(true);
      shadeMesh.material = shade;
      shadeMesh.renderOrder = 26;
      const picMesh = new Mesh(unit);
      const pic = inked(false);
      picMesh.material = pic;
      picMesh.renderOrder = 27;
      for (const m of [shadeMesh, picMesh]) {
        m.frustumCulled = false;
        g.add(m);
      }
      const shadeColor = new Color();
      let wide = 1;
      let tall = 1;
      return {
        shape(w, t) {
          wide = w;
          tall = t;
        },
        show(look) {
          placeGroup(g, look);
          const st = style();
          // (as thick an ink and as soft a shade on the window as the hand's, whatever the picture's own size)
          const per = texels / TEXELS;
          for (const m of [pic, shade]) {
            (m.uniforms.uOutline.value as Color).set(st.outline);
            (m.uniforms.uSize.value as Vector4).set(1 / texels, st.outlineWidth * per * 0.6, ROOM, st.shadeBlur * per * 0.6);
          }
          shadeColor.set(st.shade);
          (shade.uniforms.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, 1);
          picMesh.scale.set(look.size * ROOM * wide, look.size * ROOM * tall, 1);
          pic.uniforms.uOpacity.value = look.opacity;
          const c = Math.cos(-look.turn);
          const s = Math.sin(-look.turn);
          shadeMesh.position.set(c * look.shadowX + s * look.shadowY, s * look.shadowX - c * look.shadowY, 0);
          shadeMesh.scale.copy(picMesh.scale);
          shade.uniforms.uOpacity.value = look.opacity * look.shadow;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    spark(ink) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const m = material(34, null, ink);
      const bars = [-0.75, 0, 0.75].map((turn) => {
        const arm = new Group();
        arm.rotation.z = Math.PI / 2 + turn;
        const bar = new Mesh(unit, m);
        bar.renderOrder = 34;
        bar.frustumCulled = false;
        arm.add(bar);
        g.add(arm);
        return bar;
      });
      return {
        show(look) {
          placeGroup(g, look);
          for (const bar of bars) {
            // (each a little way out from the point)
            bar.position.set(look.size * 1.1, 0, 0);
            bar.scale.set(look.size, Math.max(2.5, look.size * 0.26), 1);
          }
          m.opacity = look.opacity;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    ring(colors) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const inked = (shade: boolean): ShaderMaterial =>
        new ShaderMaterial({
          name: shade ? 'guide-ring-shade' : 'guide-ring',
          vertexShader: pictureVertex,
          fragmentShader: ringFragment,
          uniforms: {
            uOpacity: { value: 1 },
            uProgress: { value: 0 },
            uShape: { value: new Vector4(0.13, 0.06, 14, 0.035) },
            uPx: { value: 30 },
            uInk: { value: new Color(colors.ink) },
            uPaper: { value: new Color(colors.paper) },
            uFill: { value: new Color(colors.fill) },
            uShade: { value: new Vector4(0, 0, 0, shade ? 1 : 0) },
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: DoubleSide,
        });
      const shadeMesh = new Mesh(unit);
      const shade = inked(true);
      shadeMesh.material = shade;
      shadeMesh.renderOrder = 28;
      const ringMesh = new Mesh(unit);
      const ring = inked(false);
      ringMesh.material = ring;
      ringMesh.renderOrder = 29;
      for (const m of [shadeMesh, ringMesh]) {
        m.frustumCulled = false;
        g.add(m);
      }
      const shadeColor = new Color();
      const paint = (c: RingColors): void => {
        (ring.uniforms.uInk.value as Color).set(c.ink);
        (ring.uniforms.uPaper.value as Color).set(c.paper);
        (ring.uniforms.uFill.value as Color).set(c.fill);
        shadeColor.set(c.shade);
        (shade.uniforms.uShade.value as Vector4).set(shadeColor.r, shadeColor.g, shadeColor.b, 1);
      };
      paint(colors);
      return {
        set(progress, c) {
          ring.uniforms.uProgress.value = shade.uniforms.uProgress.value = Math.min(1, Math.max(0, progress));
          if (c) paint(c);
        },
        show(look) {
          placeGroup(g, look);
          const across = look.size * 2 * RING_ROOM;
          ringMesh.scale.set(across, across, 1);
          shadeMesh.scale.set(across, across, 1);
          const c = Math.cos(-look.turn);
          const s = Math.sin(-look.turn);
          shadeMesh.position.set(c * look.shadowX + s * look.shadowY, s * look.shadowX - c * look.shadowY, 0);
          ring.uniforms.uPx.value = shade.uniforms.uPx.value = look.size;
          ring.uniforms.uOpacity.value = look.opacity;
          shade.uniforms.uOpacity.value = look.opacity * look.shadow;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    word(colors) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      // (drawn three times as fine as it is shown at its usual size)
      const H = 96;
      const canvas = document.createElement('canvas');
      canvas.width = 384;
      canvas.height = H;
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.minFilter = LinearFilter;
      map.magFilter = LinearFilter;
      map.generateMipmaps = false;
      const shadeMesh = new Mesh(unit, material(32, map, '#2a2030'));
      shadeMesh.renderOrder = 32;
      const slipMesh = new Mesh(unit, material(33, map, '#ffffff'));
      slipMesh.renderOrder = 33;
      // (the shade: the slip's own shape, all in one dark colour)
      (shadeMesh.material as MeshBasicMaterial).color.set('#000000');
      for (const m of [shadeMesh, slipMesh]) {
        m.frustumCulled = false;
        g.add(m);
      }
      let text = '';
      let aspect = 2;
      const draw = (): void => {
        const c = canvas.getContext('2d');
        if (!c) return;
        const font = `${Math.round(H * 0.56)}px ${WORDS_FONT}`;
        c.font = font;
        const wide = Math.ceil(c.measureText(text).width);
        const pad = H * 0.3;
        const w = Math.max(H, Math.min(1024, Math.ceil(wide + pad * 2)));
        if (canvas.width !== w) canvas.width = w;
        c.clearRect(0, 0, w, H);
        // the slip: paper with an ink edge, its corners a little round and not quite square
        const e = H * 0.07;
        const r = H * 0.2;
        c.beginPath();
        c.moveTo(e + r, e + 1);
        c.lineTo(w - e - r, e);
        c.quadraticCurveTo(w - e, e, w - e, e + r);
        c.lineTo(w - e - 1, H - e - r);
        c.quadraticCurveTo(w - e - 1, H - e, w - e - r, H - e);
        c.lineTo(e + r, H - e - 1);
        c.quadraticCurveTo(e, H - e - 1, e, H - e - r);
        c.lineTo(e + 1, e + r);
        c.quadraticCurveTo(e + 1, e + 1, e + r, e + 1);
        c.closePath();
        c.fillStyle = colors.paper;
        c.fill();
        c.lineWidth = H * 0.07;
        c.lineJoin = 'round';
        c.strokeStyle = colors.ink;
        c.stroke();
        c.font = font;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = colors.ink;
        c.fillText(text, w / 2, H * 0.53);
        aspect = w / H;
        map.dispose();
        map.needsUpdate = true;
        redraw();
      };
      return {
        get aspect() {
          return aspect;
        },
        set(next) {
          if (next === text) return;
          text = next;
          addWordsFont();
          draw();
          // (written again once its hand is in: the first time a word shows the font may still be on its way)
          if (typeof document !== 'undefined' && document.fonts) {
            const wanted = text;
            void document.fonts.load(`32px ${WORDS_FONT}`, text).then(() => {
              if (wanted === text) draw();
            }, () => {});
          }
        },
        show(look) {
          placeGroup(g, look);
          slipMesh.scale.set(look.size * aspect, look.size, 1);
          shadeMesh.scale.copy(slipMesh.scale);
          const c = Math.cos(-look.turn);
          const s = Math.sin(-look.turn);
          shadeMesh.position.set(c * look.shadowX + s * look.shadowY, s * look.shadowX - c * look.shadowY, 0);
          (slipMesh.material as MeshBasicMaterial).opacity = look.opacity;
          (shadeMesh.material as MeshBasicMaterial).opacity = look.opacity * look.shadow * 0.6;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    marks(ink) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const bars: Mesh[] = [];
      const m = material(31, null, ink);
      // the middle one longest, the outer ones shorter and set back
      for (const [y, len, x] of [[-0.42, 0.6, 0.2], [0, 1, 0], [0.42, 0.6, 0.2]]) {
        const bar = new Mesh(unit, m);
        bar.renderOrder = 31;
        bar.frustumCulled = false;
        bar.userData = { y, len, x };
        bars.push(bar);
        g.add(bar);
      }
      return {
        show(look) {
          placeGroup(g, look);
          for (const bar of bars) {
            const { y, len, x } = bar.userData as { y: number; len: number; x: number };
            bar.position.set(x * look.size, y * look.size, 0);
            bar.scale.set(len * look.size, Math.max(2, look.size * 0.12), 1);
          }
          m.opacity = look.opacity;
        },
        hide() {
          g.visible = false;
        },
      };
    },
    arrow(fill, ink) {
      const g = new Group();
      g.visible = false;
      root.add(g);
      const geometry = arrowGeometry();
      const shadeMesh = new Mesh(geometry);
      const shade = material(30, null, '#2a2030', shadeMesh);
      shadeMesh.material = shade;
      const edgeMesh = new Mesh(arrowGeometry(0.16));
      const edge = material(31, null, ink, edgeMesh);
      edgeMesh.material = edge;
      const faceMesh = new Mesh(geometry);
      const face = material(32, null, fill, faceMesh);
      faceMesh.material = face;
      for (const m of [shadeMesh, edgeMesh, faceMesh]) {
        m.frustumCulled = false;
        g.add(m);
      }
      return {
        setColors(f, i) {
          face.color.set(f);
          edge.color.set(i);
        },
        show(look) {
          placeGroup(g, look);
          for (const m of [shadeMesh, edgeMesh, faceMesh]) m.scale.set(look.size, look.size, 1);
          const c = Math.cos(-look.turn);
          const s = Math.sin(-look.turn);
          shadeMesh.position.set(c * look.shadowX + s * look.shadowY, s * look.shadowX - c * look.shadowY, 0);
          face.opacity = look.opacity;
          edge.opacity = look.opacity * 0.85;
          shade.opacity = look.opacity * look.shadow;
        },
        hide() {
          g.visible = false;
        },
      };
    },
  };
}

/**
 * A short fat arrow with a head at both ends, 1 long, centred, lying along x: cut from paper with
 * slightly rounded corners. `grow` makes it bigger all round by that much (its inked edge).
 */
function arrowGeometry(grow = 0): ShapeGeometry {
  const L = 0.5 + grow * 0.5; // half length
  const H = 0.36 + grow * 0.5; // half height of the heads
  const T = 0.13 + grow * 0.5; // half thickness of the shaft
  const N = 0.2; // where the heads start, from each end (before growing)
  const shape = new Shape();
  const pts: [number, number][] = [
    [-L, 0],
    [-L + N + grow * 0.2, H],
    [-L + N + grow * 0.2, T],
    [L - N - grow * 0.2, T],
    [L - N - grow * 0.2, H],
    [L, 0],
    [L - N - grow * 0.2, -H],
    [L - N - grow * 0.2, -T],
    [-L + N + grow * 0.2, -T],
    [-L + N + grow * 0.2, -H],
  ];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  return new ShapeGeometry(shape);
}

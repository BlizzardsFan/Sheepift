// The first level's world as one picture (the way from the first level to the second, ./carry.ts).
//
// takePicture (the first level's page, at the change): the scene without the sheep and without what
// is drawn over the picture (the counter, the shop, the hints), from the camera as it stands but
// wider (trans1.wide times as far to each side), so that it still fills the picture once the
// camera has drawn back to the second level's distance; drawn straight, without the grade (the
// second level's page grades it as everything else).
//
// buildLaid (the second level's page): that picture laid on the ground. One quad over the whole
// picture: for each pixel, where its ray meets the ground (y = 0), and where that spot was in the
// picture. Exact for the ground; what stands up in it (the farm, the trees, the things on the
// meadow) leans a little as the camera draws back (it is painted on the ground), the more the
// further back the camera is. Drawn after the second level's own world and before the sheep
// (renderOrder), so it hides that world where it is and the sheep stand on it.
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  ShaderMaterial,
  Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';
import type { PictureInfo } from './carry';

/**
 * What stays in the picture: the world. Everything else at the top of the scene is left out; so is
 * the cloud, which stands high over the ground and would be smeared far back once laid on it
 * (its shadow on the ground stays in).
 */
// (the cloth over the last card's thing too: with the plain end it is still there as the page changes, and is gone with the picture, not before)
const WORLD = new Set(['ground', 'sun', '', 'trees', 'farm', 'meadow things', 'grass cards', 'grass blades', 'flowers', 'level1-things', 'level1-cloth']);

export interface Taken {
  info: PictureInfo;
  url: string;
}

/** The picture as its pixels came back (rows bottom to top): handed from frame to frame in one page (src/onepage/**), never written out. */
export interface RawPicture {
  pixels: Uint8Array;
  width: number;
  height: number;
}

/** How takePictureSoon writes the picture (jpeg quality, 0..1). */
const SOON_QUALITY = 0.92;

/** The world drawn into a target of its own, not read back yet (drawWorld). */
interface Drawn {
  target: WebGLRenderTarget;
  w: number;
  h: number;
  viewProj: number[];
}

/** Draw the world as `camera` sees it, `wide` times as far to each side, into a target of its own (the caller reads and disposes it). */
function drawWorld(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wide: number, most: number): Drawn {
  const size = renderer.getDrawingBufferSize(new Vector2());
  const k = Math.min(wide, most / Math.max(size.x, 1), most / Math.max(size.y, 1));
  const w = Math.max(16, Math.round(size.x * k));
  const h = Math.max(16, Math.round(size.y * k));
  const cam = camera.clone();
  cam.clearViewOffset();
  cam.fov = (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * wide) * 180) / Math.PI;
  cam.aspect = camera.aspect;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  const target = new WebGLRenderTarget(w, h, { type: UnsignedByteType, colorSpace: SRGBColorSpace });
  const hidden: Object3D[] = [];
  for (const o of scene.children) {
    if (!o.visible || WORLD.has(o.name)) continue;
    o.visible = false;
    hidden.push(o);
  }
  const was = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
  } finally {
    renderer.setRenderTarget(was);
    for (const o of hidden) o.visible = true;
  }
  const viewProj = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).toArray();
  return { target, w, h, viewProj };
}

/** The pixels read back (rows bottom to top) as a picture on a canvas, and the paper's colour at its edges. */
function toCanvas(pixels: Uint8Array, w: number, h: number): { canvas: HTMLCanvasElement; paper: string } | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const data = g.createImageData(w, h);
  // (rows bottom to top in WebGL)
  for (let y = 0; y < h; y++) data.data.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255;
  g.putImageData(data, 0, 0);
  return { canvas, paper: paperOf(pixels, w, h) };
}

/** The paper's colour at the picture's edges (pixels as they came back, rows bottom to top), hex. */
function paperOf(pixels: Uint8Array, w: number, h: number): string {
  const c = (x: number, y: number): number[] => Array.from(pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 3));
  // (the paper: round the edges, the middle one by lightness: the corners may be under a shadow or the farm, the paper is lit unevenly)
  const spots: number[][] = [];
  for (let i = 0; i < 16; i++) {
    const x = Math.round(2 + (i / 15) * (w - 5));
    const y = Math.round(2 + (i / 15) * (h - 5));
    spots.push(c(x, 2), c(x, h - 3), c(2, y), c(w - 3, y));
  }
  spots.sort((p, q) => p[0] + p[1] + p[2] - (q[0] + q[1] + q[2]));
  const corner = spots[spots.length >> 1];
  // (the bytes are sRGB already: written as they are)
  return `#${corner.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The picture of the world as `camera` sees it, `wide` times as far to each side (see above), all at once. */
export function takePicture(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wide: number, most = 4096): Taken | null {
  const { target, w, h, viewProj } = drawWorld(renderer, scene, camera, wide, most);
  try {
    const pixels = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    const made = toCanvas(pixels, w, h);
    if (!made) return null;
    return { url: made.canvas.toDataURL('image/webp', 0.9), info: { viewProj, paper: made.paper, width: w, height: h } };
  } finally {
    target.dispose();
  }
}

/**
 * As takePicture, but only the drawing is done now (it is the world as it is this moment): the
 * pixels come back and the picture is made and written out while the page goes on drawing its own
 * frames, so the level never stands still for it. Null when it could not be made.
 */
export async function takePictureSoon(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wide: number, most = 4096): Promise<Taken | null> {
  const { target, w, h, viewProj } = drawWorld(renderer, scene, camera, wide, most);
  try {
    const pixels = new Uint8Array(w * h * 4);
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h, pixels);
    const made = toCanvas(pixels, w, h);
    if (!made) return null;
    // (jpeg: written in a quarter of the time webp takes at this size, so the page waits less to
    // change; it is laid on the ground only while the line goes over)
    const blob = await new Promise<Blob | null>((done) => made.canvas.toBlob(done, 'image/jpeg', SOON_QUALITY));
    if (!blob) return null;
    const url = await new Promise<string | null>((done) => {
      const r = new FileReader();
      r.onload = () => done(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => done(null);
      r.readAsDataURL(blob);
    });
    if (!url || !url.startsWith('data:image/')) return null;
    return { url, info: { viewProj, paper: made.paper, width: w, height: h } };
  } catch {
    return null;
  } finally {
    target.dispose();
  }
}

/**
 * As takePictureSoon, in one page (src/onepage/**): the pixels as they come back, for the next
 * level's frame to lay as they are; nothing made into a picture or written out. Null when it could not be read.
 */
export async function takePictureRaw(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, wide: number, most = 4096): Promise<{ raw: RawPicture; info: PictureInfo } | null> {
  const { target, w, h, viewProj } = drawWorld(renderer, scene, camera, wide, most);
  try {
    const pixels = new Uint8Array(w * h * 4);
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h, pixels);
    return { raw: { pixels, width: w, height: h }, info: { viewProj, paper: paperOf(pixels, w, h), width: w, height: h } };
  } catch {
    return null;
  } finally {
    target.dispose();
  }
}

/** What the laid picture is told every frame. */
export interface LaidState {
  /** Shown left of this x (-1 .. 1 across the window; past 1: everywhere; below -1: nowhere). */
  edge: number;
  /** The torn paper edge along it (1) or a clean line (0); how wide in CSS px; how far its jags go; how far apart they are (px). */
  torn: number;
  lineWidth: number;
  jag: number;
  jagStep: number;
  /** A new shape for the jags. */
  seed: number;
  /** The whole picture moved along x on the ground (m), stretched along x by this (the cloth). */
  shiftX: number;
  stretchX: number;
  /** The cut-out version (c), when cut is 1: the box (middle x, z, half x, half z, m) and its corner radius, how far its line wanders (m); */
  cut: number;
  rect: Vector4;
  rectR: number;
  wander: number;
  /** ... the share of its dashes drawn and of it cut (0 .. 1, round from the top right corner), the piece's height and paper (m), how far in the straw has eaten (m; below 0 not yet), how far the rest of the page has gone (m, + right), and the ink line round the piece once down. */
  drawn: number;
  cutDone: number;
  lift: number;
  wall: number;
  eaten: number;
  pageX: number;
  inkLine: number;
  /** The piece's tilt about its middle (a rotation). */
  tilt: Matrix3;
  /** The cloth (a): where the moved picture no longer is, the new ground within spread (half x, half z, m), paper round it. */
  cloth: number;
  spread: Vector2;
  /** How far the spread's edge goes in and out (m); how near the paper's colour a pixel of the cloth is taken for bare paper (linear rgb distance). */
  spreadJag: number;
  key: number;
}

export interface Laid {
  mesh: Mesh;
  readonly state: LaidState;
  /** Only inside x, z within these (m) is the ground's shadow laid over it: where the sheep are, not under this level's trees. */
  shadeWithin(halfX: number, halfZ: number): void;
  /** Call before each frame: the camera as it will draw. */
  update(camera: PerspectiveCamera, cssWidth: number, cssHeight: number): void;
  /** Settles once the picture is in its texture (or could not be read). */
  readonly ready: Promise<void>;
  dispose(): void;
}

const VERT = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy * 2.0;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tPicture;
uniform mat4 uInvViewProj;
uniform mat4 uPicViewProj;
uniform vec3 uPaper;
uniform float uEdge;
uniform vec2 uPx;
uniform vec4 uLine;
uniform float uSeed;
uniform vec2 uShift;
uniform float uCut;
uniform vec4 uRect;
uniform vec4 uCutA;
uniform vec4 uCutB;
uniform float uCutLine;
uniform mat3 uTilt;
uniform vec3 uEdgeLight;
uniform vec3 uEdgeShade;
uniform sampler2D uShadeMap;
uniform vec3 uShade;
uniform vec4 uShadowColor;
uniform float uShadeOn;
uniform vec2 uShadeBox;
uniform float uCloth;
uniform vec2 uSpread;
uniform float uSpreadJag;
uniform float uKey;
varying vec2 vNdc;

// the cloth (a): the first level's ground and the paper round it, this far each way along x (m): past the sides of the picture at the first level's distance
const float CLOTH_HALF = 32.0;

float hash(float n) { return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453); }

float boxDist(vec2 p, vec2 mid, vec2 hw, float r) {
  vec2 q = abs(p - mid) - (hw - vec2(r));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 groundHit(float y) {
  vec4 a = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 p0 = a.xyz / a.w;
  vec3 p1 = b.xyz / b.w;
  float t = (y - p0.y) / (p1.y - p0.y);
  return p0 + (p1 - p0) * t;
}

bool inPicture(vec3 w) {
  vec4 c = uPicViewProj * vec4(w, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  return c.w > 0.0 && uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0;
}

vec3 pictureAt(vec3 w) {
  vec4 c = uPicViewProj * vec4(w, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return uPaper;
  return texture2D(tPicture, uv).rgb;
}


// ----- the cut-out version (c): a rounded box round the flock (uRect: middle x, z, half x, half z;
// uCutA: corner radius, how far the line wanders, share of the dashes drawn, share cut; uCutB:
// how high the piece is, its paper's thickness, how far in from its edge the straw has eaten (below
// 0: not yet), how far the rest of the page has gone to the left; uCutLine: the ink line round the
// piece once it is down)
const float PI = 3.14159265;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

float rectParam(vec2 p) {
  // 0 .. 1 round it clockwise on the screen (x right, z down it), from the top right corner
  vec2 d = p - uRect.xy;
  float a0 = atan(-uRect.w, uRect.z);
  return fract((atan(d.y, d.x) - a0) / (2.0 * PI));
}
float rectDist(vec2 p) {
  return boxDist(p, uRect.xy, uRect.zw, uCutA.x) + uCutA.y * sin(rectParam(p) * 2.0 * PI * 7.0);
}
float rectLong() { return 4.0 * (uRect.z + uRect.w) - (8.0 - 2.0 * PI) * uCutA.x; }

/** The dashes to cut along and the cut already made, over the ground at p. */
vec3 cutMarks(vec3 colour, vec2 p) {
  float d = abs(rectDist(p));
  float u = rectParam(p);
  if (u < uCutA.w) {
    if (d < 0.1) colour = mix(colour, lin(vec3(0.227, 0.165, 0.2)), 0.7);
  } else if (u < uCutA.z && fract(u * rectLong() / 1.5) < 0.6) {
    if (d < 0.07) colour = lin(vec3(0.984, 0.961, 0.91));
    else if (d < 0.095) colour = mix(colour, lin(vec3(0.227, 0.165, 0.2)), 0.4);
  }
  return colour;
}

vec3 sheepShade(vec3 colour, vec2 xz) {
  vec2 shUv = xz / uShade.xy + 0.5;
  if (uShadeOn > 0.5 && all(greaterThan(shUv, vec2(0.0))) && all(lessThan(shUv, vec2(1.0))) && all(lessThan(abs(xz), uShadeBox))) {
    vec3 sh = texture2D(uShadeMap, shUv).rgb;
    float sun = (1.0 - sh.r) * (1.0 - uShade.z * sh.g);
    colour *= mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a * (1.0 - sun));
  }
  return colour;
}

// Where this pixel's ray meets the piece's plane (tilted by uTilt about its middle at height h, moved down along its own up by down), in the piece's own frame (as if it lay flat at y = 0).
vec3 pieceHit(float h, float down) {
  vec4 a = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 p0 = a.xyz / a.w;
  vec3 dir = b.xyz / b.w - p0;
  vec3 n = uTilt * vec3(0.0, 1.0, 0.0);
  vec3 mid = vec3(uRect.x, h, uRect.y) - n * down;
  float t = dot(n, mid - p0) / dot(n, dir);
  vec3 local = transpose(uTilt) * (p0 + dir * t - mid);
  return vec3(local.x + uRect.x, 0.0, local.z + uRect.y);
}

vec3 cutColour() {
  float h = uCutB.x;
  // the piece, at its height
  vec3 wp = pieceHit(h, 0.0);
  float dp = rectDist(wp.xz);
  if (dp < 0.0) {
    float inside = -dp;
    if (uCutB.z >= 0.0) {
      // the straw eats in from the edge: a hard ragged front, a lighter band along it
      float n = (hash(floor(rectParam(wp.xz) * 90.0)) - 0.5) * 1.2;
      float e = uCutB.z + n;
      if (inside < e - 0.25) discard;
      if (inside < e) return lin(vec3(1.0, 0.843, 0.494));
    }
    vec3 c = pictureAt(vec3(wp.x, 0.0, wp.z));
    if (h < 0.01) {
      c = sheepShade(c, wp.xz);
      if (uCutLine < 0.5) c = cutMarks(c, wp.xz);
      else if (inside < 0.06) c = mix(c, lin(vec3(0.227, 0.165, 0.2)), 0.8);
    }
    return c;
  }
  if (h > 0.01) {
    // its paper's edge, seen below the top
    vec3 wb = pieceHit(h, uCutB.y);
    if (rectDist(wb.xz) < 0.0) {
      vec3 wl = pieceHit(h, uCutB.y * 0.85);
      return rectDist(wl.xz) < 0.0 ? lin(vec3(0.937, 0.914, 0.859)) : lin(vec3(0.227, 0.165, 0.2));
    }
  }
  // the page round it (the hole where it was, while it is up), going off to the left
  vec3 w0 = groundHit(0.0);
  if (h > 0.001 && rectDist(w0.xz) < 0.0) discard;
  vec3 at = vec3(w0.x - uCutB.w, 0.0, w0.z);
  bool on = abs(at.x) < CLOTH_HALF;
  vec3 c = pictureAt(at);
  if (on) on = length(c - uPaper) > uKey;
  if (!on) {
    float jag = (hash(floor(w0.x * 0.7)) + hash(floor(w0.z * 0.7) + 17.0) - 1.0) * uSpreadJag;
    if (abs(w0.x) < uSpread.x + jag && abs(w0.z) < uSpread.y + jag) discard;
    return uPaper;
  }
  c = cutMarks(c, at.xz);
  // the piece's shadow on it
  if (h > 0.001 && rectDist(w0.xz - vec2(0.9, 0.9) * min(1.0, h / 2.2)) < 0.0) c = mix(c, lin(vec3(0.227, 0.165, 0.2)), 0.28);
  return c;
}

void main() {
  if (uCut > 0.5) {
    gl_FragColor = vec4(cutColour(), 1.0);
    #include <colorspace_fragment>
    return;
  }
  // the line: where across it is at this height (jagged: a point every jag step, joined straight)
  float y = vNdc.y / uPx.y;
  float edge = uEdge;
  if (uLine.x > 0.5) {
    float i = floor(y / uLine.w);
    float f = y / uLine.w - i;
    float j = mix(hash(i) * 2.0 - 1.0, hash(i + 1.0) * 2.0 - 1.0, f) * uLine.z;
    edge += j * uPx.x;
  }
  float x = vNdc.x;
  if (x > edge + uLine.y * uPx.x) discard;
  vec3 colour;
  if (x > edge) {
    // the line itself: the new page's paper edge, a little shadow on the old page next to it
    colour = uEdgeLight;
  } else {
    vec3 w = groundHit(0.0);
    // (the cloth: moved and stretched along x)
    vec3 at = vec3((w.x - uShift.x) / max(uEdgeShade.z, 1e-3), 0.0, w.z);
    if (uCloth > 0.5) {
      // the cloth is the first level's ground and what stands round it; its bare paper is not (keyed out by its colour), so what is under it shows round the ground's own ragged edge
      bool on = abs(at.x) < CLOTH_HALF;
      if (on) {
        vec3 c = pictureAt(at);
        on = length(c - uPaper) > uKey;
      }
      if (!on) {
        // under it: the new ground as far as it has spread (its edge ragged), plain paper round it
        float jag = (hash(floor(w.x * 0.7)) + hash(floor(w.z * 0.7) + 17.0) - 1.0) * uSpreadJag;
        if (abs(w.x) < uSpread.x + jag && abs(w.z) < uSpread.y + jag) discard;
        // (the first level's paper as it is lit in the picture: the second's, unlit, would stand out much lighter)
        gl_FragColor = vec4(uPaper, 1.0);
        #include <colorspace_fragment>
        return;
      }
    }
    colour = pictureAt(at);
    // (the shadows of what stands on it now, the sheep: this level's own painted shadow on the ground, without the clouds')
    vec2 shUv = w.xz / uShade.xy + 0.5;
    if (uShadeOn > 0.5 && all(greaterThan(shUv, vec2(0.0))) && all(lessThan(shUv, vec2(1.0))) && all(lessThan(abs(w.xz), uShadeBox))) {
      vec3 sh = texture2D(uShadeMap, shUv).rgb;
      float sun = (1.0 - sh.r) * (1.0 - uShade.z * sh.g);
      colour *= mix(vec3(1.0), uShadowColor.rgb, uShadowColor.a * (1.0 - sun));
    }
    float shade = smoothstep(3.0, 0.0, (edge - x) / uPx.x) * uEdgeShade.x * uLine.x;
    colour = mix(colour, vec3(0.227, 0.165, 0.2), shade);
  }
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}
`;

/** The ground's own painted shadow (src/world/shade.ts), to lay over the picture: uShadeMap, uShade, uShadowColor as the ground has them. */
export type GroundShade = Record<'uShadeMap' | 'uShade' | 'uShadowColor', { value: unknown }>;

/** The picture laid on the ground (see above); `url` as takePicture made it. */
export function buildLaid(url: string | RawPicture, info: PictureInfo, order: number, shade?: GroundShade | null): Laid {
  let texture: Texture;
  let ready: Promise<void>;
  if (typeof url === 'string') {
    texture = new Texture();
    const img = new Image();
    let loaded = (): void => {};
    ready = new Promise<void>((done) => (loaded = done));
    img.onload = () => {
      texture.image = img;
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      loaded();
    };
    img.onerror = () => loaded();
    img.src = url;
  } else {
    // (the pixels as they came back, rows bottom to top: as the picture's own rows come up with flipY)
    texture = new DataTexture(url.pixels, url.width, url.height, RGBAFormat, UnsignedByteType);
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    ready = Promise.resolve();
  }
  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      tPicture: { value: texture },
      uInvViewProj: { value: new Matrix4() },
      uPicViewProj: { value: new Matrix4().fromArray(info.viewProj) },
      uPaper: { value: new Color(info.paper) },
      uEdge: { value: 2 },
      uPx: { value: new Vector2(0.001, 0.001) },
      uLine: { value: new Vector4(0, 0, 0, 18) },
      uSeed: { value: 0 },
      uShift: { value: new Vector2(0, 0) },
      uCut: { value: 0 },
      uRect: { value: new Vector4(0, 0, 14.5, 10.5) },
      uCutA: { value: new Vector4(4, 0.25, 0, 0) },
      uCutB: { value: new Vector4(0, 0.3, -1, 0) },
      uCutLine: { value: 0 },
      uTilt: { value: new Matrix3() },
      uEdgeLight: { value: new Color('#efe9db') },
      uEdgeShade: { value: new Vector3(0.35, 0, 1) },
      uShadeMap: shade?.uShadeMap ?? { value: null },
      uShade: shade?.uShade ?? { value: new Vector3(1, 1, 0) },
      uShadowColor: shade?.uShadowColor ?? { value: new Vector4(1, 1, 1, 0) },
      uShadeOn: { value: shade ? 1 : 0 },
      uShadeBox: { value: new Vector2(1e5, 1e5) },
      uCloth: { value: 0 },
      uSpread: { value: new Vector2(1e5, 1e5) },
      uSpreadJag: { value: 0.6 },
      uKey: { value: 0.035 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.name = 'first level laid';
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  const state: LaidState = {
    edge: 2,
    torn: 1,
    lineWidth: 14,
    jag: 7,
    jagStep: 18,
    seed: 0,
    shiftX: 0,
    stretchX: 1,
    cut: 0,
    rect: new Vector4(0, 0, 14.5, 10.5),
    rectR: 4,
    wander: 0.25,
    drawn: 0,
    cutDone: 0,
    lift: 0,
    wall: 0.3,
    eaten: -1,
    pageX: 0,
    inkLine: 0,
    tilt: new Matrix3(),
    cloth: 0,
    spread: new Vector2(1e5, 1e5),
    spreadJag: 0.6,
    key: 0.035,
  };
  const u = material.uniforms;
  const m = new Matrix4();
  return {
    mesh,
    state,
    ready,
    update(camera, cssWidth, cssHeight) {
      camera.updateMatrixWorld();
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      u.uInvViewProj.value.copy(m).invert();
      u.uEdge.value = state.edge;
      (u.uPx.value as Vector2).set(2 / Math.max(1, cssWidth), 2 / Math.max(1, cssHeight));
      (u.uLine.value as Vector4).set(state.torn, state.edge < 1.5 ? state.lineWidth : 0, state.torn > 0.5 ? state.jag : 0, Math.max(2, state.jagStep));
      u.uSeed.value = state.seed;
      (u.uShift.value as Vector2).set(state.shiftX, 0);
      u.uCut.value = state.cut;
      (u.uRect.value as Vector4).copy(state.rect);
      (u.uCutA.value as Vector4).set(state.rectR, state.wander, state.drawn, state.cutDone);
      (u.uCutB.value as Vector4).set(state.lift, state.wall, state.eaten, state.pageX);
      u.uCutLine.value = state.inkLine;
      (u.uTilt.value as Matrix3).copy(state.tilt);
      (u.uEdgeShade.value as Vector3).set(0.35, 0, state.stretchX);
      u.uCloth.value = state.cloth;
      (u.uSpread.value as Vector2).copy(state.spread);
      u.uSpreadJag.value = state.spreadJag;
      u.uKey.value = state.key;
    },
    shadeWithin(halfX, halfZ) {
      (u.uShadeBox.value as Vector2).set(halfX, halfZ);
    },
    dispose() {
      material.dispose();
      texture.dispose();
      mesh.geometry.dispose();
    },
  };
}

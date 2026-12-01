// Cut-out pictures for the shop: loading them, and a quad for each (as itself, or as the flat
// shade it throws on the sheet).
import { Color, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, SRGBColorSpace, ShaderMaterial, TextureLoader, Vector2, Vector4 } from 'three';
import type { Texture, WebGLRenderer } from 'three';
import { partVertex } from '../hud/glsl/counter';
import { shopPartFragment } from './glsl';

export type Part = Mesh<PlaneGeometry, ShaderMaterial>;

export interface Pictures {
  load(file: string): Texture;
  /** True once every picture asked for so far has come in (or failed: then its part is left out). */
  readonly ready: boolean;
}

/** `redraw`: called each time a picture comes in (a paused page only draws when asked to). */
export function createPictures(renderer: WebGLRenderer, redraw: () => void): Pictures {
  const loader = new TextureLoader();
  const cache = new Map<string, Texture>();
  let asked = 0;
  let done = 0;
  return {
    load(file) {
      const known = cache.get(file);
      if (known) return known;
      asked++;
      const finish = (): void => {
        done++;
        redraw();
      };
      const texture = loader.load(`${import.meta.env.BASE_URL}${file}`, finish, undefined, finish);
      texture.colorSpace = SRGBColorSpace;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      cache.set(file, texture);
      return texture;
    },
    get ready() {
      return done >= asked;
    },
  };
}

const unit = new PlaneGeometry(1, 1);

/** A picture on the unit quad. `flat`: only its outline, in one colour (set uFlat's rgb), for a shade. */
export function makePart(name: string, map: Texture | null, order: number, flat = false): Part {
  const material = new ShaderMaterial({
    name,
    vertexShader: partVertex,
    fragmentShader: shopPartFragment,
    uniforms: {
      uMap: { value: map },
      uTint: { value: new Color(1, 1, 1) },
      uFlat: { value: new Vector4(0, 0, 0, flat ? 1 : 0) },
      uBlur: { value: 0 },
      uOpacity: { value: 1 },
      uDim: { value: new Vector2(0, 0) },
      uPaper: { value: new Color(1, 1, 1) },
      uVeil: { value: new Color(1, 1, 1) },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new Mesh(unit, material);
  mesh.name = name;
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

/** Copy a part's place and size onto its shade, moved by (dx, dy) and drawn just under it. */
export function shadeUnder(shade: Part, part: Part, dx: number, dy: number): void {
  shade.position.set(part.position.x + dx, part.position.y + dy, part.position.z - 0.1);
  shade.rotation.z = part.rotation.z;
  shade.scale.copy(part.scale);
  shade.visible = part.visible;
}

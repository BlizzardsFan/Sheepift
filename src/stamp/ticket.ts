// A stamped ticket on a quad (./glsl.ts): the paper of a card, a counter, a price strip, the note
// under the pointer. Sizes in counter pixels, offsets with y down as on the window.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { counterVertex } from '../hud/glsl/counter';
import { ticketFragment } from './glsl';

export type Ticket = Mesh<PlaneGeometry, ShaderMaterial>;

const unit = new PlaneGeometry(1, 1);

export function makeTicket(name: string, order: number): Ticket {
  const material = new ShaderMaterial({
    name,
    vertexShader: counterVertex,
    fragmentShader: ticketFragment,
    uniforms: {
      uQuad: { value: new Vector2(1, 1) },
      uSize: { value: new Vector2(1, 1) },
      uCut: { value: 0 },
      uPaper: { value: new Color(1, 1, 1) },
      uFill: { value: 1 },
      uFrame: { value: new Vector4(0, 0, 0, 0) },
      uInk: { value: new Color() },
      uEdge: { value: new Vector3() },
      uEdgeColor: { value: new Color() },
      uShadow: { value: new Vector4() },
      uShadowColor: { value: new Color() },
      uRing: { value: new Vector2() },
      uRingColor: { value: new Color() },
      uOpacity: { value: 1 },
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

/** How a ticket is drawn. Colours '#rrggbb'; anything left out is not drawn. */
export interface TicketLook {
  width: number;
  height: number;
  cut: number;
  paper: string;
  /** The paper's own opacity (0: a frame only). */
  fill?: number;
  ink?: string;
  frame?: { inset: number; width: number; alpha: number; uneven?: number };
  edge?: { x: number; y: number; color: string; alpha?: number };
  shadow?: { x: number; y: number; blur: number; alpha: number; color: string };
  ring?: { width: number; alpha: number; color: string };
  opacity?: number;
}

/** Set a ticket's look; the quad is made big enough for its edge, its shadow and its band. Its middle is the face's middle. */
export function setTicket(t: Ticket, look: TicketLook): void {
  const u = t.material.uniforms;
  const sh = look.shadow;
  const ed = look.edge;
  const margin = Math.max(Math.abs(sh?.x ?? 0) + Math.abs(sh?.y ?? 0) + 2 * (sh?.blur ?? 0), Math.abs(ed?.x ?? 0) + Math.abs(ed?.y ?? 0), look.ring?.width ?? 0) + 3;
  const qw = look.width + 2 * margin;
  const qh = look.height + 2 * margin;
  (u.uQuad.value as Vector2).set(qw, qh);
  t.scale.set(qw, qh, 1);
  (u.uSize.value as Vector2).set(look.width, look.height);
  u.uCut.value = look.cut;
  (u.uPaper.value as Color).set(look.paper);
  u.uFill.value = look.fill ?? 1;
  (u.uInk.value as Color).set(look.ink ?? '#000000');
  const f = look.frame;
  (u.uFrame.value as Vector4).set(f?.inset ?? 0, f?.width ?? 0, f ? f.alpha : 0, f?.uneven ?? 0);
  (u.uEdge.value as Vector3).set(ed?.x ?? 0, -(ed?.y ?? 0), ed ? (ed.alpha ?? 1) : 0);
  (u.uEdgeColor.value as Color).set(ed?.color ?? '#000000');
  (u.uShadow.value as Vector4).set(sh?.x ?? 0, -(sh?.y ?? 0), sh?.blur ?? 0, sh ? sh.alpha : 0);
  (u.uShadowColor.value as Color).set(sh?.color ?? '#000000');
  (u.uRing.value as Vector2).set(look.ring?.width ?? 0, look.ring ? look.ring.alpha : 0);
  (u.uRingColor.value as Color).set(look.ring?.color ?? '#000000');
  u.uOpacity.value = look.opacity ?? 1;
}

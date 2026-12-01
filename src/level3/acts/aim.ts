// Where on a sheep a machine aims, as the sheep are drawn this frame (plain numbers): the sheep
// write it (../sheep), the machines read it (../machines). For now the needle's: the spot on the
// rump of the sheep under it (where its plaster goes), by line.
export interface AimSpot {
  x: number;
  y: number;
  z: number;
}

export const NEEDLE_AIM = new Map<number, AimSpot>();

/**
 * The spot on a sheep's rump: `back` of its length behind its middle (along `heading`, the way it
 * faces), `up` of its coat's half height over its middle; as the plaster is put on.
 */
export function rumpOf(o: { x: number; y: number; z: number; heading: number; length: number; mid: number; outside: number; squash: number }): AimSpot {
  const back = (o.length / 2) * Math.sqrt(1 - 0.4 * 0.4);
  return { x: o.x - Math.sin(o.heading) * back, y: o.y + o.mid + o.outside * (1 + o.squash) * 0.4, z: o.z - Math.cos(o.heading) * back };
}

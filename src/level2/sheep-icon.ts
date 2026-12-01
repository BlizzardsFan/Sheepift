// The sheep counter's icon: a round sheep seen from the side, drawn on a canvas (a stand-in
// picture, as the can counter's is).

/** Share of the picture the sheep takes across. */
export const SHEEP_FILL = 0.78;

export function drawSheepIcon(size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(size / 100, size / 100);
  const ink = '#3a2a33';
  // legs
  g.fillStyle = '#4a3b44';
  for (const x of [34, 44, 58, 68]) g.fillRect(x - 2.5, 62, 5, 16);
  // wool: a cloud of puffs
  g.fillStyle = '#fffaf0';
  g.strokeStyle = ink;
  g.lineWidth = 3;
  const puffs: [number, number, number][] = [
    [32, 52, 13],
    [44, 42, 14],
    [58, 42, 14],
    [70, 52, 13],
    [50, 58, 16],
    [38, 60, 12],
    [64, 60, 12],
  ];
  g.beginPath();
  for (const [x, y, r] of puffs) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, Math.PI * 2);
  }
  g.stroke();
  for (const [x, y, r] of puffs) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // head
  g.fillStyle = '#5b4a55';
  g.beginPath();
  g.ellipse(82, 46, 9, 11, -0.3, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.arc(85, 43, 2.2, 0, Math.PI * 2);
  g.fill();
  return c;
}

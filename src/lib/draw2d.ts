/** Helpers for the flat canvas views. */

export interface Box {
  x: number;
  y: number;
  size: number;
}

/** The largest centred square with room around it for labels. */
export function squareIn(size: { w: number; h: number }, pad = 28): Box {
  const s = Math.max(40, Math.min(size.w, size.h) - pad * 2);
  // Leave space for the buttons along the bottom edge.
  return { x: (size.w - s) / 2, y: Math.max(8, (size.h - s) / 2 - 12), size: s };
}

/** Paints a small picture from a colour function, to be stretched over a chart area. */
export function paintField(
  columns: number,
  rows: number,
  colour: (u: number, v: number) => readonly [number, number, number],
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = columns;
  canvas.height = rows;
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(columns, rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const [r, gr, b] = colour((i + 0.5) / columns, (j + 0.5) / rows);
      image.data.set([r, gr, b, 255], (j * columns + i) * 4);
    }
  g.putImageData(image, 0, 0);
  return canvas;
}

export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (ring) {
    g.lineWidth = 2;
    g.strokeStyle = ring;
    g.stroke();
  }
}

export function strokePath(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], ink: string, width = 2) {
  if (points.length < 2) return;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = ink;
  g.lineWidth = width;
  g.lineJoin = "round";
  g.stroke();
}

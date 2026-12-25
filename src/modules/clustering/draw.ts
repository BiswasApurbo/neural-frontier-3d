import { categorical, hex } from "@/lib/colors";
import { dot, paintField, squareIn, strokePath } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { NONE, nearest, type Point } from "@/lib/ml/kmeans";
import { EDGE, SHORE, crowding } from "./land";
import { NAMES, type IslandEvent, type IslandState } from "./shared";

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const inks = categorical.map(rgb);

function marker(g: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number, fill: string) {
  if (kind <= 0) return dot(g, x, y, r, fill, hex.ink);
  g.beginPath();
  if (kind === 1) g.rect(x - r, y - r, r * 2, r * 2);
  else if (kind === 2) {
    g.moveTo(x, y - r * 1.3);
    g.lineTo(x + r * 1.2, y + r);
    g.lineTo(x - r * 1.2, y + r);
  } else {
    g.moveTo(x, y - r * 1.4);
    g.lineTo(x + r * 1.4, y);
    g.lineTo(x, y + r * 1.4);
    g.lineTo(x - r * 1.4, y);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = hex.ink;
  g.stroke();
}

export const drawIslands: Draw2D<IslandState> = (g, size, state) => {
  const box = squareIn(size, 24);
  const { points, kinds } = state.cloud;
  const { centroids, labels, trails } = state.run;
  const crowd = crowding(points);
  const at = (p: Point): [number, number] => [
    box.x + ((p.x / EDGE + 1) / 2) * box.size,
    box.y + ((p.y / EDGE + 1) / 2) * box.size,
  ];
  const r = Math.min(Math.max(box.size / 95, 3), 5);
  const tower = Math.min(Math.max(box.size / 26, 9), 13);
  const picture = paintField(300, 300, (u, v) => {
    const p = { x: (u * 2 - 1) * EDGE, y: (v * 2 - 1) * EDGE };
    const c = inks[nearest(p, centroids)];
    const h = crowd(p.x, p.y);
    // Sea is dark. Land gets lighter in bands as it gets more crowded.
    const t = h < SHORE ? 0.22 : 0.42 + Math.floor(h * 6) * 0.045;
    return [11 + (c[0] - 11) * t, 24 + (c[1] - 24) * t, 30 + (c[2] - 30) * t];
  });
  g.save();
  g.beginPath();
  g.roundRect(box.x, box.y, box.size, box.size, 6);
  g.clip();
  g.drawImage(picture, box.x, box.y, box.size, box.size);
  if (state.showBeams)
    points.forEach((p, i) => {
      if (labels[i] !== NONE) strokePath(g, [at(p), at(centroids[labels[i]])], `${categorical[labels[i]]}88`, 1);
    });
  points.forEach((p, i) =>
    marker(g, state.showKinds ? kinds[i] : 0, ...at(p), r, labels[i] === NONE ? hex.muted : categorical[labels[i]]),
  );
  trails.forEach((t, i) => {
    strokePath(g, t.map(at), hex.ink, 5);
    strokePath(g, t.map(at), categorical[i], 2.5);
  });
  g.textAlign = "center";
  g.textBaseline = "middle";
  const font = g.font;
  g.font = font.replace(/^\d+px/, "700 14px");
  centroids.forEach((c, i) => {
    const [x, y] = at(c);
    dot(g, x, y, tower, "#f1efe4", categorical[i]);
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = hex.ink;
    g.fillText(NAMES[i], x, y + 1);
  });
  g.font = font;
  if (state.cursor) {
    g.beginPath();
    g.arc(...at(state.cursor), 9, 0, Math.PI * 2);
    g.strokeStyle = hex.text;
    g.lineWidth = 2.5;
    g.stroke();
  }
  g.restore();
  g.textBaseline = "alphabetic";
  g.textAlign = "center";
  g.fillStyle = hex.muted;
  const note = size.w < 560 ? "Letters: lighthouses. Tap to add." : "Letters are lighthouses. Tap the map to add a point.";
  g.fillText(note, box.x + box.size / 2 + (size.w < 560 ? 44 : 0), box.y + box.size + 18);
};

export const tapIslands: Tap2D<IslandState, IslandEvent> = (x, y, size) => {
  const box = squareIn(size, 24);
  const p = { x: (((x - box.x) / box.size) * 2 - 1) * EDGE, y: (((y - box.y) / box.size) * 2 - 1) * EDGE };
  return Math.max(Math.abs(p.x), Math.abs(p.y)) <= EDGE ? { type: "add", at: p } : null;
};

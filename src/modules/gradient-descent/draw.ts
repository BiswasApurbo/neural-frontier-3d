import { heightStops, hex, rampRgb } from "@/lib/colors";
import { dot, paintField, squareIn, strokePath } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { RANGE, landscapes, type LandscapeId, type Vec2 } from "@/lib/ml/gradient";
import { TOP, heightOf, type ValleyEvent, type ValleyState } from "./shared";

const pictures = new Map<LandscapeId, HTMLCanvasElement>();

export const drawValley: Draw2D<ValleyState> = (g, size, state) => {
  const box = squareIn(size);
  let picture = pictures.get(state.land);
  if (!picture) {
    const height = heightOf(state.land);
    // Rounding the height into bands draws the contour lines of a map.
    picture = paintField(260, 260, (u, v) => {
      const h = height((u * 2 - 1) * RANGE, (v * 2 - 1) * RANGE) / TOP;
      return rampRgb(heightStops, Math.floor(h * 16) / 16);
    });
    pictures.set(state.land, picture);
  }
  const at = ([x, y]: Vec2) =>
    [box.x + ((x / RANGE + 1) / 2) * box.size, box.y + ((y / RANGE + 1) / 2) * box.size] as const;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.size, box.size);
  g.clip();
  g.drawImage(picture, box.x, box.y, box.size, box.size);
  for (const m of landscapes[state.land].minima) {
    g.beginPath();
    g.arc(...at(m), 13, 0, Math.PI * 2);
    g.strokeStyle = "#7be8d6";
    g.lineWidth = 2;
    g.stroke();
  }
  if (state.previous) strokePath(g, state.previous.path.map(at), hex.blue, 2);
  strokePath(g, state.run.path.map(at), hex.amber, 3);
  for (const w of state.run.path.slice(-60)) dot(g, ...at(w), 2.5, hex.amber);
  dot(g, ...at(state.run.w), 9, hex.amber, hex.ink);
  g.restore();
  g.fillStyle = hex.muted;
  g.textAlign = "left";
  g.fillText("Dark is low, pale is high. Circles mark the lowest points.", box.x, box.y + box.size + 18);
};

export const tapValley: Tap2D<ValleyState, ValleyEvent> = (x, y, size) => {
  const box = squareIn(size);
  const w: Vec2 = [((x - box.x) / box.size) * 2 * RANGE - RANGE, ((y - box.y) / box.size) * 2 * RANGE - RANGE];
  return w.every((v) => Math.abs(v) <= RANGE) ? { type: "drop", w } : null;
};

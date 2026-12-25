import { hex } from "@/lib/colors";
import { paintField, squareIn } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { RANGE, type Model, type Sample } from "@/lib/ml/classifiers";
import { CELLS, inkOf, landRgb, sampleGrid, surfaceOf, type TerrainEvent, type TerrainState } from "./surface";

const coral = "#ff8d78";
let picture: { model: Model; canvas: HTMLCanvasElement } | null = null;

export const drawTerrain: Draw2D<TerrainState> = (g, size, state) => {
  const box = squareIn(size);
  const { grid, boundary } = surfaceOf(state.model);
  if (picture?.model !== state.model)
    picture = {
      model: state.model,
      canvas: paintField(CELLS * 2, CELLS * 2, (u, v) => landRgb(sampleGrid(grid, (u * 2 - 1) * RANGE, (v * 2 - 1) * RANGE))),
    };
  const sx = (x: number) => box.x + ((x / RANGE + 1) / 2) * box.size;
  const sy = (y: number) => box.y + ((y / RANGE + 1) / 2) * box.size;
  const r = Math.max(3.5, box.size / 75);

  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.size, box.size);
  g.clip();
  g.drawImage(picture.canvas, box.x, box.y, box.size, box.size);
  g.beginPath();
  for (const [x1, y1, x2, y2] of boundary) {
    g.moveTo(sx(x1), sy(y1));
    g.lineTo(sx(x2), sy(y2));
  }
  g.strokeStyle = "#ffffff";
  g.lineWidth = 3;
  g.lineCap = "round";
  g.stroke();

  const shape = (x: number, y: number, label: 0 | 1, half: number) => {
    g.beginPath();
    if (label) g.arc(x, y, half, 0, Math.PI * 2);
    else g.rect(x - half * 0.9, y - half * 0.9, half * 1.8, half * 1.8);
  };
  const points = (list: readonly Sample[], wrong: readonly boolean[], hollow: boolean) =>
    list.forEach((p, i) => {
      const [x, y] = [sx(p.x), sy(p.y)];
      shape(x, y, p.label, r);
      g.lineWidth = 2;
      if (hollow) {
        g.strokeStyle = inkOf(p.label);
        g.stroke();
      } else {
        g.fillStyle = inkOf(p.label);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = hex.ink;
        g.stroke();
      }
      if (wrong[i]) {
        g.beginPath();
        g.arc(x, y, r + 5, 0, Math.PI * 2);
        g.strokeStyle = coral;
        g.lineWidth = 2.5;
        g.stroke();
      }
    });
  points(state.test, state.testWrong, true);
  points(state.train, state.wrong, false);

  if (state.cursor) {
    const [x, y] = [sx(state.cursor[0]), sy(state.cursor[1])];
    g.strokeStyle = hex.text;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r + 9, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(x + dx * (r + 9), y + dy * (r + 9));
      g.lineTo(x + dx * (r + 16), y + dy * (r + 16));
    }
    g.stroke();
  }
  g.restore();

  g.fillStyle = hex.muted;
  const narrow = size.w < 520;
  const notes = [...(narrow ? [] : ["White line: undecided"]), "Coral ring: wrong answer", ...(state.test.length ? ["Hollow: held out"] : [])];
  g.textAlign = narrow ? "right" : "center";
  // On a phone the view button sits in the left corner.
  g.fillText(notes.join("   "), narrow ? size.w - 12 : size.w / 2, box.y + box.size + 18, narrow ? size.w - 110 : size.w - 16);
};

export const tapTerrain: Tap2D<TerrainState, TerrainEvent> = (px, py, size) => {
  const box = squareIn(size);
  const x = ((px - box.x) / box.size) * 2 * RANGE - RANGE;
  const y = ((py - box.y) / box.size) * 2 * RANGE - RANGE;
  return Math.max(Math.abs(x), Math.abs(y)) <= RANGE ? { type: "plant", x, y } : null;
};

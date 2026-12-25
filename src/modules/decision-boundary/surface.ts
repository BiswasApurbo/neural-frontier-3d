import { hex, rampRgb } from "@/lib/colors";
import { contour } from "@/lib/ml/contour";
import { RANGE, probabilityGrid, type Model, type Sample } from "@/lib/ml/classifiers";

export type PlantTool = "circle" | "square" | "erase";

export interface TerrainState {
  model: Model;
  train: readonly Sample[];
  /** Which training points the model gets wrong. */
  wrong: readonly boolean[];
  /** Held-out points, empty while they are hidden. */
  test: readonly Sample[];
  testWrong: readonly boolean[];
  tool: PlantTool;
  cursor: readonly [number, number] | null;
}
export type TerrainEvent = { type: "plant"; x: number; y: number };

export const CELLS = 64;

/** Blue land is sure of a square, amber land is sure of a circle, grey is undecided. */
const landStops = ["#2c6096", "#224a6b", "#26383d", "#66522a", "#a3772a"] as const;
export const landRgb = (p: number) => rampRgb(landStops, p);
export const inkOf = (label: 0 | 1) => (label ? hex.amber : "#7db2f5");

export interface Surface {
  grid: Float32Array;
  /** The line where the probability is exactly one half, in map coordinates. */
  boundary: [number, number, number, number][];
}

let latest: { model: Model; surface: Surface } | null = null;

/** Works the whole map out once per model, however many views ask for it. */
export function surfaceOf(model: Model): Surface {
  if (latest?.model !== model) {
    const grid = probabilityGrid(model, CELLS);
    const toMap = (v: number) => (v / CELLS) * 2 * RANGE - RANGE;
    const boundary = contour(grid, CELLS, CELLS, 0.5).map((s) => s.map(toMap) as [number, number, number, number]);
    latest = { model, surface: { grid, boundary } };
  }
  return latest!.surface;
}

/** Height of the drawn ground at any place, read between the grid corners. */
export function sampleGrid(grid: Float32Array, x: number, y: number): number {
  const u = Math.min(Math.max(((x + RANGE) / (2 * RANGE)) * CELLS, 0), CELLS - 1e-6);
  const v = Math.min(Math.max(((y + RANGE) / (2 * RANGE)) * CELLS, 0), CELLS - 1e-6);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - i, v - j];
  const at = (a: number, b: number) => grid[b * (CELLS + 1) + a];
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
}

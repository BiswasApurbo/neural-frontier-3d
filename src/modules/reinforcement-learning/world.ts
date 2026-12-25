import { rampRgb } from "@/lib/colors";
import { bestActions, bestValue, isTerminal, type Maze } from "@/lib/ml/qlearning";

export interface MazeState {
  maze: Maze;
  q: readonly number[];
  /** Where the explorer stands. */
  at: number;
  testing: boolean;
  /** Best known route from the start, empty until it leads somewhere. */
  path: readonly number[];
  cursor: number | null;
}
export type MazeEvent = { type: "tile"; cell: number };

/**
 * Squeezes a value into -1 to 1 for colour and height. The root keeps small
 * early values visible next to the 10 of the big treasure.
 */
export const level = (v: number) => Math.sign(v) * Math.sqrt(Math.min(Math.abs(v) / 10, 1));

const down = ["#24373d", "#5c3c38", "#a04c3f"] as const;
const up = ["#24373d", "#1f635f", "#2bb09c"] as const;
export const valueRgb = (v: number) => (v < 0 ? rampRgb(down, -level(v)) : rampRgb(up, level(v)));

/** The learned value of standing on a tile. Nothing is learned on tiles that end the run. */
export const tileValue = (s: MazeState, cell: number) => (s.maze.cells[cell] === "floor" ? bestValue(s.q, cell) : 0);

/** The one best action here, or null while several are tied. */
export function arrowAt(s: MazeState, cell: number): number | null {
  if (s.maze.cells[cell] === "wall" || isTerminal(s.maze.cells[cell])) return null;
  const best = bestActions(s.q, cell);
  return best.length === 1 ? best[0] : null;
}

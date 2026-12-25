import type { Point } from "@/lib/ml/kmeans";

const GRID = 88;
const REACH = 0.1;
/** The land map covers a little more than the data square. */
export const EDGE = 1.12;

const maps = new WeakMap<readonly Point[], (x: number, y: number) => number>();

/**
 * How crowded each spot is, from 0 (open sea) to 1 (the most crowded spot).
 * Every point adds a small round hill (a kernel density estimate).
 */
export function crowding(points: readonly Point[]): (x: number, y: number) => number {
  const known = maps.get(points);
  if (known) return known;
  const n = GRID + 1;
  const sum = new Float32Array(n * n);
  const cell = (2 * EDGE) / GRID;
  const span = Math.ceil((REACH * 3.2) / cell);
  let top = 1e-9;
  for (const p of points) {
    const ci = Math.round((p.x + EDGE) / cell);
    const cj = Math.round((p.y + EDGE) / cell);
    for (let j = Math.max(0, cj - span); j <= Math.min(GRID, cj + span); j++)
      for (let i = Math.max(0, ci - span); i <= Math.min(GRID, ci + span); i++) {
        const d = (i * cell - EDGE - p.x) ** 2 + (j * cell - EDGE - p.y) ** 2;
        sum[j * n + i] += Math.exp(-d / (2 * REACH * REACH));
      }
  }
  for (const v of sum) top = Math.max(top, v);
  const at = (x: number, y: number) => {
    const u = Math.min(Math.max((x + EDGE) / cell, 0), GRID - 1e-6);
    const v = Math.min(Math.max((y + EDGE) / cell, 0), GRID - 1e-6);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const row = j * n + i;
    return ((sum[row] * (1 - a) + sum[row + 1] * a) * (1 - b) + (sum[row + n] * (1 - a) + sum[row + n + 1] * a) * b) / top;
  };
  maps.set(points, at);
  return at;
}

/** Crowding at which the sea floor rises out of the water. */
export const SHORE = 0.16;

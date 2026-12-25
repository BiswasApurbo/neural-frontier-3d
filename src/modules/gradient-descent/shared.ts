import { RANGE, landscapes, type LandscapeId, type Run, type Vec2 } from "@/lib/ml/gradient";

export interface ValleyState {
  land: LandscapeId;
  run: Run;
  previous: Run | null;
  learningRate: number;
}
export type ValleyEvent = { type: "drop"; w: Vec2 };

/** Height of the tallest ground in the 3D scene. */
export const TOP = 3.6;

/** Heights are the true loss, scaled so every landscape fits the same table. */
export function heightOf(id: LandscapeId): (x: number, y: number) => number {
  const { loss } = landscapes[id];
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 60; i++)
    for (let j = 0; j <= 60; j++) {
      const v = loss([(i / 30 - 1) * RANGE, (j / 30 - 1) * RANGE]);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  return (x, y) => Math.min(((loss([x, y]) - lo) / (hi - lo)) * TOP, TOP * 1.6);
}

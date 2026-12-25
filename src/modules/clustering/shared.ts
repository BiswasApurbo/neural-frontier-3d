import type { Cloud, KMeans, Point } from "@/lib/ml/kmeans";

export interface IslandState {
  cloud: Cloud;
  run: KMeans;
  /** Where the keyboard would drop a point. Null until it is used. */
  cursor: Point | null;
  showKinds: boolean;
  showBeams: boolean;
}
export type IslandEvent = { type: "add"; at: Point };

export const MAX_POINTS = 240;
export const NAMES = ["A", "B", "C", "D", "E", "F"] as const;

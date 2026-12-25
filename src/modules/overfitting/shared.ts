import { rampRgb } from "@/lib/colors";
import type { Bed, Dataset, Fit, ShapeId } from "@/lib/ml/regression";

export interface GardenState {
  shape: ShapeId;
  data: Dataset;
  /** One fitted curve per degree, starting at degree 1. */
  beds: readonly Bed[];
  degree: number;
  best: number;
  /** Curves fitted to other training sets. Empty when they are hidden. */
  others: readonly Fit[];
  showTest: boolean;
  showTruth: boolean;
}
export type GardenEvent = { type: "degree"; degree: number };

export const MAX_POINTS = 60;
export const MAX_OTHERS = 12;
/** Heights beyond this are cut off, because a wild curve can reach into the hundreds. */
export const CLIP = 1.8;

/** Healthy green where a curve is close to the truth, scorched where it is far off. */
export const healthStops = ["#2f7d64", "#5b9468", "#b9a766", "#d98a52", "#d8604a"] as const;
export const health = (miss: number) => rampRgb(healthStops, miss / 1.2);

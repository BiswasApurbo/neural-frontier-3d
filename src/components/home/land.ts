import { modules } from "@/content/modules";
import { createRng } from "@/lib/ml/rng";

/** The home map's land: smooth hills, with a flat clearing at every place. */
export const LAND = { width: 36, depth: 24 };

const rng = createRng(11);
const hills = Array.from({ length: 34 }, () => ({
  x: rng.range(-12, 12),
  z: rng.range(-6.5, 6.5),
  h: rng.range(-0.35, 0.85),
  r: rng.range(1.1, 3),
}));

function rawHeight(x: number, z: number): number {
  let y = 0.55;
  for (const h of hills) y += h.h * Math.exp(-((x - h.x) ** 2 + (z - h.z) ** 2) / (h.r * h.r));
  // Slope into the sea towards the coast, with a wavy shoreline.
  const wobble = 0.06 * Math.sin(x * 1.3 + z) + 0.05 * Math.sin(z * 2.1 - x * 0.7);
  const rim = Math.hypot(x / 13.8, z / 8.2) + wobble;
  return y - 5 * Math.max(0, rim - 0.72);
}

const clearings = modules.map((m) => ({ x: m.at[0], z: m.at[1], y: Math.max(rawHeight(...m.at), 0.45) }));

export function landHeight(x: number, z: number): number {
  let y = rawHeight(x, z);
  for (const c of clearings) {
    const d = Math.hypot(x - c.x, z - c.z);
    const flat = Math.exp(-((d / 1.5) ** 4));
    y = y * (1 - flat) + c.y * flat;
  }
  return Math.max(y, -3);
}

/** Downhill direction, found by measuring the height a little to each side. */
export function landSlope(x: number, z: number): [number, number] {
  const e = 0.01;
  return [
    (landHeight(x + e, z) - landHeight(x - e, z)) / (2 * e),
    (landHeight(x, z + e) - landHeight(x, z - e)) / (2 * e),
  ];
}

/**
 * Decides when to trade sharpness for smoothness. Pure, so it can be tested
 * without a GPU: feed it one frame-rate sample per second.
 */
export type Tier = 0 | 1 | 2 | 3;

/** Pixel-ratio ceiling and shadows for each tier, best first. */
export const TIERS: readonly { pixelRatio: number; shadows: boolean }[] = [
  { pixelRatio: 2, shadows: true },
  { pixelRatio: 1.5, shadows: true },
  { pixelRatio: 1, shadows: false },
  { pixelRatio: 0.7, shadows: false },
];

export interface QualityState {
  tier: Tier;
  slow: number;
  fast: number;
  /** Upgrades left. Limited so quality cannot flicker up and down forever. */
  upgrades: number;
  /** The lowest tier still cannot keep up: the 2D view would serve better. */
  struggling: boolean;
}

export const initialQuality = (tier: Tier = 0): QualityState => ({
  tier,
  slow: 0,
  fast: 0,
  upgrades: 2,
  struggling: false,
});

export function sampleQuality(q: QualityState, fps: number): QualityState {
  if (!Number.isFinite(fps) || fps <= 0) return q;
  if (fps < 42) {
    const slow = q.slow + 1;
    if (q.tier === 3) return { ...q, slow, fast: 0, struggling: fps < 15 && slow >= 4 };
    return slow >= 2
      ? { ...q, tier: (q.tier + 1) as Tier, slow: 0, fast: 0 }
      : { ...q, slow, fast: 0 };
  }
  if (fps > 56 && q.tier > 0 && q.upgrades > 0) {
    const fast = q.fast + 1;
    return fast >= 8
      ? { ...q, tier: (q.tier - 1) as Tier, slow: 0, fast: 0, upgrades: q.upgrades - 1, struggling: false }
      : { ...q, slow: 0, fast, struggling: false };
  }
  return { ...q, slow: 0, fast: 0, struggling: false };
}

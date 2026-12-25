import { hex } from "@/lib/colors";
import type { Sentence } from "@/lib/ml/attention";

/** Index of the view that shows all four heads at once. */
export const ALL = -1;
export const headColor = [hex.blue, hex.coral, hex.teal, hex.violet] as const;

/** Where the sum is for the chosen word. */
export const STAGES = ["Compare", "Scale", "Share", "Blend"] as const;
export const COMPARE = 0;
export const SCALE = 1;
export const SHARE = 2;
export const BLEND = 3;

export interface ObservatoryState {
  sentence: Sentence;
  /** 0 to 3, or ALL. */
  head: number;
  /** The word that is asking. */
  query: number;
  stage: number;
}
export type ObservatoryEvent = { type: "pick"; word: number };

/** The numbers one word shows in the current stage. */
export interface Reading {
  /** One bar for a single head, four for the view of all heads. Each from 0 to 1. */
  bars: readonly { head: number; height: number }[];
  /** Shares per head, used for the thickness of the arcs. Null before softmax. */
  shares: readonly { head: number; share: number }[] | null;
  text: string;
  hidden: boolean;
}

/** Long words are shortened in the picture only. The module always works with the full word. */
export const shortWord = (w: string) => {
  const letters = Array.from(w);
  return letters.length > 12 ? `${letters.slice(0, 11).join("")}…` : w;
};
export const share = (v: number) => (v > 0 && v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
export const score = (v: number) => (v === -Infinity ? "hidden" : String(Number(v.toFixed(1))));

/** Reads what every word should show, straight from the attention result. */
export function readings({ sentence, head, query, stage }: ObservatoryState): Reading[] {
  const { words, heads, meanWeights } = sentence;
  if (!words.length) return [];
  if (head === ALL) {
    return words.map((_, j) => {
      const shares = heads.map((h, i) => ({ head: i, share: h.weights[query][j] }));
      return {
        bars: shares.map((s) => ({ head: s.head, height: s.share })),
        shares,
        text: heads[0].scaled[query][j] === -Infinity ? "hidden" : share(meanWeights[query][j]),
        hidden: heads[0].scaled[query][j] === -Infinity,
      };
    });
  }
  const h = heads[head];
  const row = (stage === COMPARE ? h.scores : h.scaled)[query];
  const finite = row.filter(Number.isFinite);
  const [lo, hi] = [Math.min(...finite), Math.max(...finite)];
  return words.map((_, j) => {
    const hidden = stage > COMPARE && h.scaled[query][j] === -Infinity;
    const w = h.weights[query][j];
    if (stage >= SHARE) return { bars: [{ head, height: w }], shares: [{ head, share: w }], text: hidden ? "hidden" : share(w), hidden };
    // Scores have no fixed range, so the tallest bar is the best match in this row.
    const height = hidden ? 0 : hi - lo < 1e-9 ? 0.5 : (row[j] - lo) / (hi - lo);
    return { bars: [{ head, height }], shares: null, text: score(row[j]), hidden };
  });
}

/** "50% animal, 50% street": the words that make up the blend. */
export function recipe({ sentence, head, query }: ObservatoryState): string {
  const row = head === ALL ? sentence.meanWeights[query] : sentence.heads[head].weights[query];
  if (!row) return "";
  return row
    .map((w, j) => ({ w, word: sentence.words[j] }))
    .filter((e) => e.w >= 0.1)
    .sort((a, b) => b.w - a.w)
    .slice(0, 4)
    .map((e) => `${share(e.w)} ${shortWord(e.word)}`)
    .join(", ");
}

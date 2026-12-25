import { categorical, hex } from "@/lib/colors";
import { paintField } from "@/lib/draw2d";
import { CLASSES, predict, type Federation, type Weights } from "@/lib/ml/federated";

export interface ArchipelagoState {
  fed: Federation;
  /** Index of the chosen island, or -1 for the server island. */
  selected: number;
  /** Seconds one phase may take on screen. */
  pace: number;
}
export type ArchipelagoEvent = { type: "select"; island: number };

export const KINDS = ["Ball", "Cube", "Cone", "Diamond"] as const;
export const kindColor = categorical.slice(0, CLASSES);

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const base = rgb(hex.ink);
const inks = kindColor.map(rgb);

const pictures = new WeakMap<Weights, HTMLCanvasElement>();

/**
 * A model drawn as a map: the ground takes the colour of the kind the model
 * expects there, mixed by its real probabilities. Unsure ground looks muddy.
 * North (larger y) is at the top.
 */
export function modelMap(w: Weights): HTMLCanvasElement {
  let picture = pictures.get(w);
  if (!picture) {
    picture = paintField(44, 44, (u, v) => {
      const p = predict(w, (u * 2 - 1) * 1.15, (1 - v * 2) * 1.15);
      return [0, 1, 2].map((k) => base[k] * 0.42 + 0.58 * p.reduce((s, q, c) => s + q * inks[c][k], 0)) as [number, number, number];
    });
    pictures.set(w, picture);
  }
  return picture;
}
/** The map covers a little more than the unit disc the points live in. */
export const MAP_REACH = 1.15;

/** Evenly spaced places around an ellipse, measured along its edge. */
export function ringPlaces(n: number, a: number, b: number): { x: number; y: number }[] {
  const N = 720;
  const from = n === 2 ? Math.PI : -Math.PI / 2;
  const at = (i: number) => {
    const t = from + (i / N) * 2 * Math.PI;
    return { x: a * Math.cos(t), y: b * Math.sin(t) };
  };
  const run = [0];
  for (let i = 1; i <= N; i++) {
    const [p, q] = [at(i - 1), at(i)];
    run.push(run[i - 1] + Math.hypot(p.x - q.x, p.y - q.y));
  }
  return Array.from({ length: n }, (_, k) => at(run.findIndex((d) => d >= (k / n) * run[N] - 1e-9)));
}

export const percent = (v: number) => `${Math.round(v * 100)}%`;
export const bytes = (n: number) => (n < 1000 ? `${n} B` : `${(n / 1000).toFixed(1)} KB`);

/** Share of the average each island gets this round. Lost uploads get none. */
export function shares(fed: Federation): number[] {
  const n = fed.islands.map((p, i) => (fed.models[i]?.delivered === false ? 0 : p.length));
  const total = n.reduce((a, b) => a + b, 0);
  return n.map((v) => (total ? v / total : 0));
}

/** What an island's sign says in the current phase. */
export function islandSign(fed: Federation, i: number): { text: string; bad: boolean } {
  const m = fed.models[i];
  const name = `Island ${i + 1}`;
  if (!m || fed.phase === "ready") return { text: `${name}: ${fed.islands[i].length} shells`, bad: false };
  if (m.delivered === false) return { text: `${name}: boat lost`, bad: true };
  if (fed.phase === "sent") return { text: `${name}: got the model`, bad: false };
  if (fed.phase === "trained") return { text: `${name}: ${percent(m.testAccuracy)} right`, bad: false };
  return { text: `${name}: counts ${percent(shares(fed)[i])}`, bad: false };
}

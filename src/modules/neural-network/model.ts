import saved from "@/content/digits.json";
import { PAD, readDrawing, shrink, unpackNetwork } from "@/lib/ml/digits";
import { createNetwork, forward, predict, probabilities, trainStep, type ForwardPass, type Network } from "@/lib/ml/network";
import { createRng } from "@/lib/ml/rng";

export const trained = unpackNetwork(saved.network);
export const untrained = createNetwork(saved.network.sizes, 12);
export const testAccuracy = saved.testAccuracy;
export const testedOn = saved.testedOn;
export const trainedOn = saved.trainedOn;

export const samples = saved.samples.map((s) => ({
  label: s.label,
  ink: Float32Array.from(atob(s.ink), (c) => c.charCodeAt(0) / 255),
}));

export interface Selected {
  /** 1 and 2 are the hidden layers, 3 is the output. */
  layer: number;
  index: number;
}

/** What both views draw. */
export interface CathedralState {
  net: Network;
  pass: ForwardPass;
  /** How many layers have been reached: 0 shows only the picture, 3 the answer. */
  stage: number;
  selected: Selected | null;
}
export type CathedralEvent = { type: "select"; at: Selected | null };

export function networkInput(ink: Float32Array, tidy: boolean, speckle: number): Float32Array {
  const seen = tidy ? readDrawing(ink) : shrink(ink);
  if (speckle === 0) return seen;
  const rng = createRng(99);
  return seen.map((v) => Math.min(Math.max(v + rng.normal(0, speckle), 0), 1));
}

/** How many of the 20 built-in examples this network reads correctly. */
export const samplesRight = (net: Network) =>
  samples.filter((s) => predict(net, readDrawing(s.ink)) === s.label).length;

/** Small gradient steps on one picture until the network gives the taught answer. */
export function teach(net: Network, input: Float32Array, label: number): { net: Network; steps: number } {
  let current = net;
  let steps = 0;
  while (steps < 200) {
    const p = probabilities(forward(current, input));
    if (p[label] > 0.6) break;
    current = trainStep(current, [{ input, label }], 0.02).net;
    steps++;
  }
  return { net: current, steps };
}

/** Adds a soft round brush stroke to a drawing. Positions are in pad pixels. */
export function stroke(ink: Float32Array, from: readonly [number, number], to: readonly [number, number]): Float32Array {
  const out = ink.slice();
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length2 = dx * dx + dy * dy;
  for (let y = 0; y < PAD; y++)
    for (let x = 0; x < PAD; x++) {
      const t = length2 ? Math.min(Math.max(((x - from[0]) * dx + (y - from[1]) * dy) / length2, 0), 1) : 0;
      const d = Math.hypot(x - from[0] - t * dx, y - from[1] - t * dy);
      const v = Math.min(Math.max(1.9 - d, 0), 1);
      if (v > out[y * PAD + x]) out[y * PAD + x] = v;
    }
  return out;
}

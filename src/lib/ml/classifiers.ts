/**
 * Three classifiers for points on a flat map: logistic regression, a small
 * neural network and k-nearest neighbours. Class 1 is A (circles), class 0 is
 * B (squares), and every model answers with the probability of class A.
 */
import { createRng, type Rng } from "./rng";
import { sigmoid } from "./math";

export interface Sample {
  x: number;
  y: number;
  /** 1 is class A (circle), 0 is class B (square). */
  label: 0 | 1;
}

/** Points live in a square from -RANGE to +RANGE. */
export const RANGE = 3;

// ---------------------------------------------------------------- data

export type DatasetId = "blobs" | "xor" | "moons" | "rings" | "spirals";

export const datasets: Record<DatasetId, { name: string; about: string }> = {
  blobs: { name: "Two clouds", about: "One cloud of each kind. A straight line can part them." },
  xor: { name: "Checkerboard", about: "Each kind sits in two opposite corners. Also known as XOR." },
  moons: { name: "Two moons", about: "Two crescents that hook into each other." },
  rings: { name: "Rings", about: "Circles in the middle, squares all around them." },
  spirals: { name: "Spirals", about: "Two arms wound around each other. The hardest one here." },
};

/** One clean point of the pattern, before noise. `t` runs from 0 to 1 along it. */
function pattern(id: DatasetId, label: 0 | 1, i: number, t: number, rng: Rng): [number, number] {
  const side = label ? 1 : -1;
  switch (id) {
    case "blobs":
      return [side * 1.25 + rng.normal(0, 0.45), side * 0.75 + rng.normal(0, 0.45)];
    case "xor": {
      const east = i % 2 ? 1 : -1;
      return [east * 1.5 + rng.range(-0.75, 0.75), east * side * 1.5 + rng.range(-0.75, 0.75)];
    }
    case "moons": {
      const a = Math.PI * t;
      return label ? [Math.cos(a) * 1.7 - 0.85, 0.55 - Math.sin(a) * 1.7] : [0.85 - Math.cos(a) * 1.7, Math.sin(a) * 1.7 - 0.55];
    }
    case "rings": {
      const a = 2 * Math.PI * rng.next();
      const r = label ? Math.sqrt(rng.next()) * 0.95 : rng.range(1.75, 2.35);
      return [Math.cos(a) * r, Math.sin(a) * r];
    }
    case "spirals": {
      const a = 0.6 + t * Math.PI * 2.4;
      const r = 0.3 + 2.2 * t;
      return [side * Math.cos(a) * r, side * Math.sin(a) * r];
    }
  }
}

/** `count` points, half of each class. Noise from 0 to 1 scatters them. */
export function makePoints(id: DatasetId, noise: number, seed: number, count: number): Sample[] {
  const rng = createRng(seed);
  const each = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, n) => {
    const i = Math.floor(n / 2);
    const label = n % 2 ? 0 : 1;
    const [x, y] = pattern(id, label, i, (i + rng.next()) / each, rng);
    const keep = (v: number) => Math.min(Math.max(v + rng.normal(0, noise * 0.9), -RANGE), RANGE);
    return { x: keep(x), y: keep(y), label };
  });
}

/** Training points, and separate held-out points drawn from the same pattern. */
export function makeSplit(id: DatasetId, noise: number, seed: number, count = 100) {
  return {
    train: makePoints(id, noise, seed, count),
    test: makePoints(id, noise, seed + 100_003, count),
  };
}

// ---------------------------------------------------------------- networks

/**
 * A fully connected network with tanh hidden layers and one sigmoid output.
 * With no hidden layers it is exactly logistic regression.
 */
export interface Net {
  /** Neurons per layer, for example [2, 6, 1]. */
  sizes: readonly number[];
  /** Layer by layer, neuron by neuron: its input weights, then its bias. */
  params: readonly number[];
}

export const paramCount = (sizes: readonly number[]) =>
  sizes.slice(1).reduce((sum, out, l) => sum + out * (sizes[l] + 1), 0);

/** Logistic regression starts at zero. Hidden layers need random weights to differ from each other. */
export function createNet(hidden: readonly number[], seed: number): Net {
  const sizes = [2, ...hidden, 1];
  if (!hidden.length) return { sizes, params: [0, 0, 0] };
  const rng = createRng(seed);
  const params: number[] = [];
  for (let l = 1; l < sizes.length; l++) {
    const spread = 1 / Math.sqrt(sizes[l - 1]);
    for (let j = 0; j < sizes[l]; j++) {
      for (let i = 0; i < sizes[l - 1]; i++) params.push(rng.normal(0, spread));
      params.push(l < sizes.length - 1 ? rng.normal(0, spread) : 0);
    }
  }
  return { sizes, params };
}

/** Every layer's output. The last entry holds the raw score, before the sigmoid. */
export function forward({ sizes, params }: Net, x: number, y: number): number[][] {
  const layers: number[][] = [[x, y]];
  let p = 0;
  for (let l = 1; l < sizes.length; l++) {
    const input = layers[l - 1];
    const out: number[] = [];
    for (let j = 0; j < sizes[l]; j++) {
      let z = 0;
      for (let i = 0; i < input.length; i++) z += params[p++] * input[i];
      z += params[p++];
      out.push(l < sizes.length - 1 ? Math.tanh(z) : z);
    }
    layers.push(out);
  }
  return layers;
}

/** The same sums as `forward`, reusing two buffers: drawing the map asks thousands of times per second. */
let input = new Float64Array(64);
let output = new Float64Array(64);
export function netProbability({ sizes, params }: Net, x: number, y: number): number {
  input[0] = x;
  input[1] = y;
  let p = 0;
  for (let l = 1; l < sizes.length; l++) {
    const width = sizes[l - 1];
    for (let j = 0; j < sizes[l]; j++) {
      let z = 0;
      for (let i = 0; i < width; i++) z += params[p++] * input[i];
      z += params[p++];
      output[j] = l < sizes.length - 1 ? Math.tanh(z) : z;
    }
    [input, output] = [output, input];
  }
  return sigmoid(input[0]);
}

/** Cross-entropy from the raw score. Stays finite where log(probability) would not. */
const crossEntropy = (z: number, label: number) => Math.max(z, 0) - z * label + Math.log1p(Math.exp(-Math.abs(z)));

/** Mean loss over the data and its slope for every weight, by backpropagation. */
export function lossAndGradient(net: Net, data: readonly Sample[]): { loss: number; gradient: number[] } {
  const { sizes, params } = net;
  const gradient = new Array<number>(params.length).fill(0);
  if (!data.length) return { loss: 0, gradient };
  let loss = 0;
  for (const s of data) {
    const layers = forward(net, s.x, s.y);
    const z = layers[layers.length - 1][0];
    loss += crossEntropy(z, s.label);
    // For sigmoid with cross-entropy the slope at the output is simply p - label.
    let delta = [sigmoid(z) - s.label];
    let end = params.length;
    for (let l = sizes.length - 1; l > 0; l--) {
      const input = layers[l - 1];
      const width = input.length + 1;
      const start = end - sizes[l] * width;
      const back = new Array<number>(input.length).fill(0);
      for (let j = 0; j < sizes[l]; j++) {
        const row = start + j * width;
        for (let i = 0; i < input.length; i++) {
          gradient[row + i] += delta[j] * input[i];
          back[i] += delta[j] * params[row + i];
        }
        gradient[row + input.length] += delta[j];
      }
      // The slope of tanh is 1 - output squared.
      delta = back.map((b, i) => b * (1 - input[i] * input[i]));
      end = start;
    }
  }
  for (let i = 0; i < gradient.length; i++) gradient[i] /= data.length;
  return { loss: loss / data.length, gradient };
}

export const netLoss = (net: Net, data: readonly Sample[]) =>
  data.length
    ? data.reduce((sum, s) => {
        const layers = forward(net, s.x, s.y);
        return sum + crossEntropy(layers[layers.length - 1][0], s.label);
      }, 0) / data.length
    : 0;

// ---------------------------------------------------------------- k-nearest neighbours

/** The k closest points, nearest first. Equal distances keep the order of the data. */
export function nearest(data: readonly Sample[], x: number, y: number, k: number): number[] {
  const n = Math.min(Math.max(Math.floor(k), 0), data.length);
  const found: number[] = [];
  const far: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const dx = data[i].x - x;
    const dy = data[i].y - y;
    const d = dx * dx + dy * dy;
    if (found.length === n && !(d < far[n - 1])) continue;
    // Slide everything further away back by one, dropping the last if full.
    let at = Math.min(found.length, n - 1);
    for (; at > 0 && far[at - 1] > d; at--) {
      far[at] = far[at - 1];
      found[at] = found[at - 1];
    }
    far[at] = d;
    found[at] = i;
  }
  return found;
}

/** Share of the k nearest points that are class A. With no points it is undecided. */
export function knnProbability(data: readonly Sample[], k: number, x: number, y: number): number {
  const near = nearest(data, x, y, k);
  return near.length ? near.reduce((sum, i) => sum + data[i].label, 0) / near.length : 0.5;
}

// ---------------------------------------------------------------- one interface for all three

export type Model = { kind: "net"; net: Net } | { kind: "knn"; data: readonly Sample[]; k: number };

export const probability = (m: Model, x: number, y: number) =>
  m.kind === "net" ? netProbability(m.net, x, y) : knnProbability(m.data, m.k, x, y);

/** The model's answer. A tied vote goes to the single nearest point. */
export function predict(m: Model, x: number, y: number): 0 | 1 {
  const p = probability(m, x, y);
  if (m.kind === "knn" && p === 0.5 && m.data.length) return m.data[nearest(m.data, x, y, 1)[0]].label;
  return p >= 0.5 ? 1 : 0;
}

export const mistakes = (m: Model, data: readonly Sample[]): boolean[] =>
  data.map((s) => predict(m, s.x, s.y) !== s.label);

/** Share of points answered correctly, or null when there is nothing to score. */
export const accuracy = (m: Model, data: readonly Sample[]): number | null =>
  data.length ? 1 - mistakes(m, data).filter(Boolean).length / data.length : null;

/** The model's probability on a regular grid of (cells + 1) squared corners, row by row. */
export function probabilityGrid(m: Model, cells: number): Float32Array {
  const out = new Float32Array((cells + 1) ** 2);
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++)
      out[j * (cells + 1) + i] = probability(m, (i / cells) * 2 * RANGE - RANGE, (j / cells) * 2 * RANGE - RANGE);
  return out;
}

// ---------------------------------------------------------------- training

export interface Reading {
  step: number;
  loss: number;
  train: number | null;
  test: number | null;
}

export interface Training {
  net: Net;
  velocity: readonly number[];
  steps: number;
  /** Loss of the current weights on the training points. */
  loss: number;
  history: readonly Reading[];
  /** Steps between two readings. Doubles when the history grows long. */
  every: number;
}

export interface TrainConfig {
  learningRate: number;
  /** Share of the last update that is kept. Used for the network, 0 for logistic regression. */
  momentum: number;
}

const MAX_READINGS = 400;

const read = (net: Net, step: number, train: readonly Sample[], test: readonly Sample[]): Reading => ({
  step,
  loss: netLoss(net, train),
  train: accuracy({ kind: "net", net }, train),
  test: accuracy({ kind: "net", net }, test),
});

export function startTraining(hidden: readonly number[], seed: number, train: readonly Sample[], test: readonly Sample[]): Training {
  const net = createNet(hidden, seed);
  const first = read(net, 0, train, test);
  return { net, velocity: net.params.map(() => 0), steps: 0, loss: first.loss, history: [first], every: 1 };
}

/** Full-batch gradient descent: every step uses all training points. */
export function trainMany(t: Training, cfg: TrainConfig, train: readonly Sample[], test: readonly Sample[], count: number): Training {
  if (!train.length) return t;
  let { net, velocity, steps, history, every } = t;
  for (let n = 0; n < count; n++) {
    const { gradient } = lossAndGradient(net, train);
    const next = velocity.map((v, i) => cfg.momentum * v - cfg.learningRate * gradient[i]);
    const params = net.params.map((w, i) => w + next[i]);
    // Only reachable with absurd settings. Keep the last usable weights.
    if (!params.every(Number.isFinite)) break;
    velocity = next;
    net = { sizes: net.sizes, params };
    steps++;
    if (steps % every === 0) {
      history = [...history, read(net, steps, train, test)];
      if (history.length > MAX_READINGS) {
        every *= 2;
        history = history.filter((r) => r.step % every === 0);
      }
    }
  }
  return { net, velocity, steps, loss: netLoss(net, train), history, every };
}

/** After the data changed: same weights, but the loss must be measured again. */
export const rescore = (t: Training, train: readonly Sample[]): Training => ({ ...t, loss: netLoss(t.net, train) });

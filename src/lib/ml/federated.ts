/**
 * Federated averaging (FedAvg) of a small neural network.
 *
 * Every island keeps its own labelled 2D points. Only model weights travel.
 * One round has four phases: send, train, upload, average.
 */
import { argmax, softmax } from "./math";
import { createRng, type Rng } from "./rng";

export const CLASSES = 4;
export const HIDDEN = 8;
/** 2 inputs -> 8 tanh units -> 4 class scores, with biases: 24 + 36 weights. */
export const PARAMS = HIDDEN * 3 + CLASSES * (HIDDEN + 1);
export const BYTES_PER_NUMBER = 4;
export const MODEL_BYTES = PARAMS * BYTES_PER_NUMBER;
/** One raw sample would be three numbers: x, y and its kind. */
export const SAMPLE_BYTES = 3 * BYTES_PER_NUMBER;
export const TRAIN_SIZE = 400;
export const TEST_SIZE = 400;
const BATCH = 10;

export interface Sample {
  readonly x: number;
  readonly y: number;
  readonly label: number;
}
export type Weights = readonly number[];

/** A pinwheel of four curved arms inside the unit disc. No straight line can separate them. */
export function makeSamples(count: number, rng: Rng): Sample[] {
  return Array.from({ length: count }, (_, i) => {
    const label = i % CLASSES;
    const r = 0.16 + 0.74 * Math.sqrt(rng.next());
    const angle = (label / CLASSES) * 2 * Math.PI + r * 1.7 + rng.normal(0, 0.23);
    return { x: r * Math.cos(angle), y: r * Math.sin(angle), label };
  });
}

/** Splits `total` items by weight, so the parts add up exactly (largest remainder). */
export function apportion(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  const order = exact.map((e, i) => [e - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const left = total - out.reduce((a, b) => a + b, 0);
  for (let k = 0; k < left; k++) out[order[k][1]]++;
  return out;
}

/** The islands where a kind mostly lives. With fewer than four islands, one island hosts several kinds. */
export const homesOf = (label: number, clients: number) =>
  Array.from({ length: clients }, (_, i) => i).filter((i) =>
    clients >= CLASSES ? i % CLASSES === label : i === label % clients,
  );

/**
 * Deals every sample to exactly one island. A share `skew` of each kind goes to
 * its home islands, the rest is spread over all islands by size.
 */
export function partition(samples: readonly Sample[], clients: number, skew: number, rng: Rng): Sample[][] {
  const size = Array.from({ length: clients }, () => rng.range(0.5, 1.5));
  const out: Sample[][] = size.map(() => []);
  for (let label = 0; label < CLASSES; label++) {
    const mine = rng.shuffle(samples.filter((s) => s.label === label));
    const homes = homesOf(label, clients);
    const kept = Math.round(mine.length * skew);
    let at = 0;
    const deal = (count: number, to: readonly number[]) =>
      apportion(count, to.map((i) => size[i])).forEach((n, k) => {
        out[to[k]].push(...mine.slice(at, at + n));
        at += n;
      });
    deal(kept, homes);
    deal(mine.length - kept, size.map((_, i) => i));
  }
  return out;
}

export function initWeights(rng: Rng): number[] {
  const w: number[] = [];
  for (let h = 0; h < HIDDEN; h++) w.push(rng.normal(0, 1), rng.normal(0, 1), rng.normal(0, 0.5));
  for (let c = 0; c < CLASSES; c++) {
    for (let h = 0; h < HIDDEN; h++) w.push(rng.normal(0, 0.2));
    w.push(0);
  }
  return w;
}

const OUT = HIDDEN * 3;

function forward(w: Weights, x: number, y: number) {
  const hidden = new Array<number>(HIDDEN);
  for (let h = 0; h < HIDDEN; h++) hidden[h] = Math.tanh(w[h * 3] * x + w[h * 3 + 1] * y + w[h * 3 + 2]);
  const scores = new Array<number>(CLASSES);
  for (let c = 0; c < CLASSES; c++) {
    const row = OUT + c * (HIDDEN + 1);
    let s = w[row + HIDDEN];
    for (let h = 0; h < HIDDEN; h++) s += w[row + h] * hidden[h];
    scores[c] = s;
  }
  return { hidden, probs: softmax(scores) };
}

/** The model's belief in each of the four kinds. Adds up to 1. */
export const predict = (w: Weights, x: number, y: number) => forward(w, x, y).probs;

export function accuracy(w: Weights, samples: readonly Sample[]): number {
  if (!samples.length) return 0;
  return samples.filter((s) => argmax(predict(w, s.x, s.y)) === s.label).length / samples.length;
}

/** Mean cross-entropy and its exact gradient, by backpropagation. */
export function lossAndGradient(w: Weights, batch: readonly Sample[]): { loss: number; gradient: number[] } {
  const gradient = new Array<number>(PARAMS).fill(0);
  let loss = 0;
  for (const { x, y, label } of batch) {
    const { hidden, probs } = forward(w, x, y);
    loss -= Math.log(Math.max(probs[label], 1e-300));
    const back = new Array<number>(HIDDEN).fill(0);
    for (let c = 0; c < CLASSES; c++) {
      const row = OUT + c * (HIDDEN + 1);
      const error = probs[c] - (c === label ? 1 : 0);
      for (let h = 0; h < HIDDEN; h++) {
        gradient[row + h] += error * hidden[h];
        back[h] += error * w[row + h];
      }
      gradient[row + HIDDEN] += error;
    }
    for (let h = 0; h < HIDDEN; h++) {
      const d = back[h] * (1 - hidden[h] * hidden[h]);
      gradient[h * 3] += d * x;
      gradient[h * 3 + 1] += d * y;
      gradient[h * 3 + 2] += d;
    }
  }
  const n = batch.length || 1;
  return { loss: loss / n, gradient: gradient.map((g) => g / n) };
}

/** Plain mini-batch SGD. Returns the weights after every epoch, the starting weights first. */
export function trainLocal(
  start: Weights,
  samples: readonly Sample[],
  cfg: { epochs: number; learningRate: number },
  rng: Rng,
): Weights[] {
  const trail: Weights[] = [start];
  const w = start.slice();
  for (let e = 0; e < cfg.epochs; e++) {
    const order = rng.shuffle(samples);
    for (let i = 0; i < order.length; i += BATCH) {
      const { gradient } = lossAndGradient(w, order.slice(i, i + BATCH));
      for (let p = 0; p < PARAMS; p++) w[p] -= cfg.learningRate * gradient[p];
    }
    trail.push(w.slice());
  }
  return trail;
}

/**
 * The FedAvg rule: the average of the uploaded weights, where an island with
 * twice the samples counts twice. With no uploads the old model stays.
 */
export function fedAvg(global: Weights, uploads: readonly { weights: Weights; samples: number }[]): Weights {
  const total = uploads.reduce((a, u) => a + u.samples, 0);
  if (total === 0) return global;
  return global.map((_, p) => uploads.reduce((a, u) => a + (u.samples / total) * u.weights[p], 0));
}

/** Straight-line distance between two models in weight space. */
export const distance = (a: Weights, b: Weights) => Math.hypot(...a.map((v, i) => v - b[i]));

export interface WorldConfig {
  clients: number;
  /** 0: every island has the same mix. 1: every kind lives only on its home islands. */
  skew: number;
  seed: number;
}
export interface TrainConfig {
  epochs: number;
  learningRate: number;
  /** Chance that an island's upload is lost in a round. */
  dropout: number;
}

/** What the state shows right now, named after the phase that just finished. */
export type Phase = "ready" | "sent" | "trained" | "uploaded" | "averaged";

export interface IslandModel {
  /** Snapshots after each local epoch. The last one is the island's current model. */
  trail: readonly Weights[];
  drift: number;
  /** Accuracy on the island's own points. */
  localAccuracy: number;
  /** Accuracy on the shared test set. */
  testAccuracy: number;
  /** Null until the upload phase decides. */
  delivered: boolean | null;
}
export interface RoundRecord {
  round: number;
  accuracy: number;
  pooledAccuracy: number;
  drift: number;
  arrived: number;
  bytesDown: number;
  bytesUp: number;
}
export interface Federation {
  islands: readonly (readonly Sample[])[];
  test: readonly Sample[];
  phase: Phase;
  /** Rounds completed. */
  round: number;
  global: Weights;
  /** The same network trained on all points in one place, for the same number of epochs. */
  pooled: Weights;
  /** Null for an island that has not received a model yet. */
  models: readonly (IslandModel | null)[];
  history: readonly RoundRecord[];
  bytesDown: number;
  bytesUp: number;
  lost: number;
  rng: number;
}

export function createFederation(cfg: WorldConfig): Federation {
  // Separate streams: changing the split or the island count keeps the points and the first model.
  const rng = createRng(cfg.seed);
  const train = makeSamples(TRAIN_SIZE, rng);
  const test = makeSamples(TEST_SIZE, rng);
  const global = initWeights(rng);
  const islands = partition(train, cfg.clients, cfg.skew, rng);
  const first = accuracy(global, test);
  return {
    islands,
    test,
    phase: "ready",
    round: 0,
    global,
    pooled: global,
    models: islands.map(() => null),
    history: [{ round: 0, accuracy: first, pooledAccuracy: first, drift: 0, arrived: 0, bytesDown: 0, bytesUp: 0 }],
    bytesDown: 0,
    bytesUp: 0,
    lost: 0,
    rng: rng.state(),
  };
}

const modelNow = (m: IslandModel): Weights => m.trail[m.trail.length - 1];
export const currentWeights = (f: Federation, island: number): Weights | null => {
  const m = f.models[island];
  return m && modelNow(m);
};

export function send(f: Federation): Federation {
  return {
    ...f,
    phase: "sent",
    models: f.islands.map((points) => ({
      trail: [f.global],
      drift: 0,
      localAccuracy: accuracy(f.global, points),
      testAccuracy: accuracy(f.global, f.test),
      delivered: null,
    })),
    bytesDown: f.bytesDown + f.islands.length * MODEL_BYTES,
  };
}

export function train(f: Federation, cfg: TrainConfig): Federation {
  const rng = createRng(f.rng);
  const models = f.models.map((m, i) => {
    if (!m) return m;
    const trail = trainLocal(f.global, f.islands[i], cfg, rng);
    const w = trail[trail.length - 1];
    return {
      trail,
      drift: distance(w, f.global),
      localAccuracy: accuracy(w, f.islands[i]),
      testAccuracy: accuracy(w, f.test),
      delivered: null,
    };
  });
  const pooled = trainLocal(f.pooled, f.islands.flat(), cfg, rng);
  return { ...f, phase: "trained", models, pooled: pooled[pooled.length - 1], rng: rng.state() };
}

export function upload(f: Federation, cfg: TrainConfig): Federation {
  const rng = createRng(f.rng);
  const models = f.models.map((m) => m && { ...m, delivered: rng.next() >= cfg.dropout });
  const arrived = models.filter((m) => m?.delivered).length;
  return {
    ...f,
    phase: "uploaded",
    models,
    bytesUp: f.bytesUp + arrived * MODEL_BYTES,
    lost: f.lost + models.length - arrived,
    rng: rng.state(),
  };
}

export function average(f: Federation): Federation {
  const uploads = f.models.flatMap((m, i) =>
    m?.delivered ? [{ weights: modelNow(m), samples: f.islands[i].length }] : [],
  );
  const global = fedAvg(f.global, uploads);
  const drifts = f.models.map((m) => m?.drift ?? 0);
  return {
    ...f,
    phase: "averaged",
    round: f.round + 1,
    global,
    history: [
      ...f.history,
      {
        round: f.round + 1,
        accuracy: accuracy(global, f.test),
        pooledAccuracy: accuracy(f.pooled, f.test),
        drift: drifts.reduce((a, b) => a + b, 0) / drifts.length,
        arrived: uploads.length,
        bytesDown: f.bytesDown,
        bytesUp: f.bytesUp,
      },
    ],
  };
}

/** Runs the next phase of the round. */
export function advance(f: Federation, cfg: TrainConfig): Federation {
  switch (f.phase) {
    case "sent":
      return train(f, cfg);
    case "trained":
      return upload(f, cfg);
    case "uploaded":
      return average(f);
    default:
      return send(f);
  }
}

/** Finishes the round in progress, or runs one whole new round. */
export function finishRound(f: Federation, cfg: TrainConfig): Federation {
  let g = advance(f, cfg);
  while (g.phase !== "averaged") g = advance(g, cfg);
  return g;
}

export const countKinds = (points: readonly Sample[]) =>
  Array.from({ length: CLASSES }, (_, c) => points.filter((p) => p.label === c).length);

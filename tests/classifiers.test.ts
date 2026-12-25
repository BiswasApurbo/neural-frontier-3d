import { describe, expect, it } from "vitest";
import {
  accuracy, createNet, datasets, forward, knnProbability, lossAndGradient, makePoints, makeSplit, mistakes, nearest,
  netLoss, netProbability, paramCount, predict, probabilityGrid, rescore, startTraining, trainMany,
  RANGE, type DatasetId, type Net, type Sample,
} from "@/lib/ml/classifiers";
import { sigmoid } from "@/lib/ml/math";

const at = (x: number, y: number, label: 0 | 1): Sample => ({ x, y, label });
const train = (hidden: number[], data: Sample[], steps: number, learningRate = 0.3, momentum = 0.9, seed = 1) =>
  trainMany(startTraining(hidden, seed, data, []), { learningRate, momentum }, data, [], steps);

describe("data", () => {
  for (const id of Object.keys(datasets) as DatasetId[])
    it(`${id}: balanced, inside the map, repeatable, and separate from the held-out points`, () => {
      const { train, test } = makeSplit(id, 0.5, 4, 80);
      expect(train.filter((s) => s.label).length).toBe(40);
      expect([...train, ...test].every((s) => Math.abs(s.x) <= RANGE && Math.abs(s.y) <= RANGE)).toBe(true);
      expect(makePoints(id, 0.5, 4, 80)).toEqual(train);
      expect(makePoints(id, 0.5, 5, 80)).not.toEqual(train);
      const clean = makeSplit(id, 0, 4, 80);
      const seen = new Set(clean.train.map((s) => `${s.x},${s.y}`));
      expect(clean.test.some((s) => seen.has(`${s.x},${s.y}`))).toBe(false);
    });
});

describe("forward pass", () => {
  it("has one output list per layer, of the right length", () => {
    const net = createNet([5, 3], 1);
    expect(net.sizes).toEqual([2, 5, 3, 1]);
    expect(net.params.length).toBe(paramCount(net.sizes));
    expect(paramCount(net.sizes)).toBe(5 * 3 + 3 * 6 + 1 * 4);
    expect(forward(net, 0.5, -1).map((l) => l.length)).toEqual([2, 5, 3, 1]);
  });
  it("matches a network worked out by hand", () => {
    // Hidden: tanh(1x + 2y + 0.5) and tanh(-1x + 0y + 0). Output: 2 * h1 - 3 * h2 + 0.1.
    const net: Net = { sizes: [2, 2, 1], params: [1, 2, 0.5, -1, 0, 0, 2, -3, 0.1] };
    const z = 2 * Math.tanh(1 * 0.5 + 2 * -0.25 + 0.5) - 3 * Math.tanh(-0.5) + 0.1;
    expect(forward(net, 0.5, -0.25)[2][0]).toBeCloseTo(z, 12);
    expect(netProbability(net, 0.5, -0.25)).toBeCloseTo(sigmoid(z), 12);
  });
  it("without hidden layers it is logistic regression, starting undecided", () => {
    expect(netProbability(createNet([], 1), 2, -1)).toBe(0.5);
    expect(netProbability({ sizes: [2, 1], params: [1, -1, 0.5] }, 1, 0.5)).toBeCloseTo(sigmoid(1), 12);
  });
});

describe("backpropagation", () => {
  const data = makePoints("moons", 0.4, 2, 14);
  for (const [name, hidden] of [["logistic regression", []], ["one hidden layer", [4]], ["two hidden layers", [5, 3]]] as const)
    it(`${name}: the slope of every weight matches a measured one`, () => {
      const base = createNet(hidden, 7);
      const net: Net = { sizes: base.sizes, params: base.params.map((w, i) => w + 0.1 * (i % 3)) };
      const { loss, gradient } = lossAndGradient(net, data);
      expect(loss).toBeCloseTo(netLoss(net, data), 12);
      const e = 1e-5;
      const moved = (i: number, d: number) => netLoss({ ...net, params: net.params.map((w, k) => (k === i ? w + d : w)) }, data);
      gradient.forEach((g, i) => expect(g).toBeCloseTo((moved(i, e) - moved(i, -e)) / (2 * e), 6));
    });
  it("takes a hand-checked first step", () => {
    // p = 0.5, so the slope for the point (2, 1) of class A is (0.5 - 1) * (2, 1, 1).
    const t = trainMany(startTraining([], 1, [at(2, 1, 1)], []), { learningRate: 0.1, momentum: 0 }, [at(2, 1, 1)], [], 1);
    [0.1, 0.05, 0.05].forEach((w, i) => expect(t.net.params[i]).toBeCloseTo(w, 12));
  });
});

describe("k-nearest neighbours", () => {
  const data = [at(0, 0, 1), at(1, 0, 0), at(2, 0, 0), at(-3, 0, 1)];
  it("finds the closest points in order", () => {
    expect(nearest(data, 0.1, 0, 3)).toEqual([0, 1, 2]);
    expect(nearest(data, -2, 0, 2)).toEqual([3, 0]);
  });
  it("agrees with sorting everything by distance", () => {
    const many = makePoints("rings", 0.6, 3, 60);
    for (const [x, y] of [[0, 0], [1.3, -2], [-2.9, 2.9]]) {
      const d = (i: number) => (many[i].x - x) ** 2 + (many[i].y - y) ** 2;
      expect(nearest(many, x, y, 11)).toEqual(many.map((_, i) => i).sort((a, b) => d(a) - d(b)).slice(0, 11));
    }
  });
  it("counts votes", () => {
    expect(knnProbability(data, 1, 0.1, 0)).toBe(1);
    expect(knnProbability(data, 3, 0.1, 0)).toBeCloseTo(1 / 3, 12);
  });
  it("gives a tied vote to the single nearest point", () => {
    const m = { kind: "knn", data, k: 2 } as const;
    expect(knnProbability(data, 2, 0.4, 0)).toBe(0.5);
    expect(predict(m, 0.4, 0)).toBe(1);
    expect(predict(m, 0.6, 0)).toBe(0);
  });
  it("uses every point when k is larger than the data", () => {
    expect(nearest(data, 0, 0, 99)).toHaveLength(4);
    expect(knnProbability(data, 99, 0, 0)).toBe(0.5);
  });
  it("is always right on its own points at k = 1", () => {
    const noisy = makePoints("moons", 1, 3, 100);
    expect(accuracy({ kind: "knn", data: noisy, k: 1 }, noisy)).toBe(1);
  });
});

describe("what each model can and cannot do", () => {
  it("logistic regression parts two clouds", () => {
    const data = makePoints("blobs", 0, 1, 100);
    expect(accuracy({ kind: "net", net: train([], data, 200, 0.5, 0).net }, data)).toBeGreaterThan(0.97);
  });
  it("no straight line gets a clean checkerboard much past 75%, but a small network solves it", () => {
    for (const seed of [1, 2, 3]) {
      const data = makePoints("xor", 0, seed, 100);
      let best = 0;
      for (let a = 0; a < 180; a += 3)
        for (let c = -4; c <= 4; c += 0.1) {
          const net = { sizes: [2, 1], params: [Math.cos((a * Math.PI) / 90), Math.sin((a * Math.PI) / 90), c] };
          best = Math.max(best, accuracy({ kind: "net", net }, data)!);
        }
      expect(best).toBeLessThan(0.8);
      expect(accuracy({ kind: "net", net: train([], data, 500, 0.5, 0).net }, data)).toBeLessThanOrEqual(0.75);
      expect(accuracy({ kind: "net", net: train([4], data, 500).net }, data)).toBe(1);
    }
  });
  it("training lowers the loss and records it", () => {
    const data = makePoints("rings", 0.2, 1, 80);
    const t = train([8], data, 300);
    expect(t.steps).toBe(300);
    expect(t.history[0].step).toBe(0);
    expect(t.loss).toBeLessThan(t.history[0].loss / 5);
    expect(t.history.at(-1)!.loss).toBeCloseTo(t.loss, 12);
  });
  it("keeps a long history short, evenly spaced and up to date", () => {
    const t = train([], makePoints("blobs", 0, 1, 10), 3000);
    expect(t.history.length).toBeLessThanOrEqual(400);
    expect(new Set(t.history.slice(1).map((r, i) => r.step - t.history[i].step)).size).toBe(1);
    expect(3000 - t.history.at(-1)!.step).toBeLessThan(t.every);
  });
});

describe("awkward input", () => {
  it("copes with no data", () => {
    const t = train([4], [], 10);
    expect(t.steps).toBe(0);
    expect(accuracy({ kind: "net", net: t.net }, [])).toBeNull();
    expect(knnProbability([], 5, 0, 0)).toBe(0.5);
    expect(predict({ kind: "knn", data: [], k: 5 }, 0, 0)).toBe(1);
    expect([...probabilityGrid({ kind: "knn", data: [], k: 3 }, 4)].every((p) => p === 0.5)).toBe(true);
  });
  it("copes with one class", () => {
    const data = [at(1, 1, 1), at(-1, 0, 1)];
    const t = train([4], data, 2000, 2);
    expect(Number.isFinite(t.loss)).toBe(true);
    expect(mistakes({ kind: "net", net: t.net }, data)).toEqual([false, false]);
    expect(knnProbability(data, 1, -2, 0)).toBe(1);
  });
  it("copes with contradicting labels on one spot and with extreme settings", () => {
    const data = [at(1, 1, 1), at(1, 1, 0), ...makePoints("spirals", 1, 1, 40)];
    for (const hidden of [[], [16], [16, 16]]) {
      const t = train(hidden, data, 600, 2, 0.9);
      expect(Number.isFinite(t.loss)).toBe(true);
      expect([...probabilityGrid({ kind: "net", net: t.net }, 12)].every((p) => p >= 0 && p <= 1)).toBe(true);
    }
  });
  it("measures the loss again after the data changed", () => {
    const data = makePoints("blobs", 0, 1, 20);
    const t = train([], data, 50);
    const more = [...data, at(2, 2, 0)];
    const r = rescore(t, more);
    expect(r.net).toBe(t.net);
    expect(r.loss).toBeCloseTo(netLoss(t.net, more), 12);
  });
});

describe("determinism", () => {
  const data = makePoints("moons", 0.3, 1, 60);
  it("replays exactly from the same seed", () => {
    expect(train([6], data, 80, 0.1, 0.9, 5)).toEqual(train([6], data, 80, 0.1, 0.9, 5));
    expect(train([6], data, 80, 0.1, 0.9, 6).net).not.toEqual(train([6], data, 80, 0.1, 0.9, 5).net);
  });
  it("gives the same weights in one batch of steps or many, and leaves its input alone", () => {
    const start = startTraining([6], 5, data, []);
    const copy = structuredClone(start);
    const cfg = { learningRate: 0.1, momentum: 0.9 };
    const once = trainMany(start, cfg, data, [], 30);
    const twice = trainMany(trainMany(start, cfg, data, [], 11), cfg, data, [], 19);
    expect(twice).toEqual(once);
    expect(start).toEqual(copy);
  });
});

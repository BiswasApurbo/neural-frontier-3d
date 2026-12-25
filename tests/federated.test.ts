import { describe, expect, it } from "vitest";
import {
  CLASSES,
  MODEL_BYTES,
  PARAMS,
  TEST_SIZE,
  TRAIN_SIZE,
  accuracy,
  advance,
  apportion,
  average,
  countKinds,
  createFederation,
  distance,
  fedAvg,
  finishRound,
  initWeights,
  lossAndGradient,
  makeSamples,
  partition,
  predict,
  send,
  train,
  trainLocal,
  upload,
  type Federation,
  type TrainConfig,
  type WorldConfig,
} from "@/lib/ml/federated";
import { createRng } from "@/lib/ml/rng";

const world: WorldConfig = { clients: 5, skew: 0, seed: 7 };
const cfg: TrainConfig = { epochs: 3, learningRate: 0.3, dropout: 0 };
const play = (w: Partial<WorldConfig>, c: Partial<TrainConfig>, rounds: number): Federation => {
  let f = createFederation({ ...world, ...w });
  for (let i = 0; i < rounds; i++) f = finishRound(f, { ...cfg, ...c });
  return f;
};

describe("federated averaging", () => {
  it("weights each model by its number of samples (worked by hand)", () => {
    // 30 of 40 samples and 10 of 40: 0.75 * [1, 2] + 0.25 * [5, -2] = [2, 1].
    const w = fedAvg([9, 9], [{ weights: [1, 2], samples: 30 }, { weights: [5, -2], samples: 10 }]);
    expect(w[0]).toBeCloseTo(2, 12);
    expect(w[1]).toBeCloseTo(1, 12);
  });
  it("is a plain mean for equal sizes, and the model itself for a single upload", () => {
    expect(fedAvg([0], [1, 2, 6].map((v) => ({ weights: [v], samples: 5 })))[0]).toBeCloseTo(3, 12);
    expect(fedAvg([0, 0], [{ weights: [4, 7], samples: 3 }])).toEqual([4, 7]);
  });
  it("keeps the old model when nothing arrives", () => {
    const old = [1, 2, 3];
    expect(fedAvg(old, [])).toBe(old);
  });
});

describe("splitting the data", () => {
  it("apportions whole items that add up", () => {
    expect(apportion(10, [1, 1, 2])).toEqual([3, 2, 5]);
    expect(apportion(7, [1, 1, 1]).reduce((a, b) => a + b)).toBe(7);
  });
  it("gives every sample to exactly one island, for any split", () => {
    const samples = makeSamples(TRAIN_SIZE, createRng(4));
    for (let clients = 2; clients <= 10; clients++)
      for (const skew of [0, 0.35, 1]) {
        const parts = partition(samples, clients, skew, createRng(clients));
        expect(parts).toHaveLength(clients);
        expect(parts.flat()).toHaveLength(samples.length);
        expect(new Set(parts.flat()).size).toBe(samples.length);
        for (const p of parts) expect(p.length).toBeGreaterThan(0);
      }
  });
  it("gives a fair mix at 0 and one kind per island at 1", () => {
    for (const p of createFederation(world).islands) {
      const kinds = countKinds(p);
      expect(Math.max(...kinds) - Math.min(...kinds)).toBeLessThanOrEqual(1);
    }
    for (const clients of [4, 5, 10])
      for (const p of createFederation({ clients, skew: 1, seed: 3 }).islands)
        expect(countKinds(p).filter((n) => n > 0)).toHaveLength(1);
  });
});

describe("the small network", () => {
  const w = initWeights(createRng(1));
  const samples = makeSamples(24, createRng(2));
  it("has the advertised size and gives probabilities", () => {
    expect(w).toHaveLength(PARAMS);
    expect(PARAMS).toBe(60);
    expect(MODEL_BYTES).toBe(240);
    const p = predict(w, 0.3, -0.4);
    expect(p).toHaveLength(CLASSES);
    expect(p.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
  });
  it("backpropagation matches measured slopes for every weight", () => {
    const { gradient } = lossAndGradient(w, samples);
    const e = 1e-5;
    for (let i = 0; i < PARAMS; i++) {
      const at = (d: number) => lossAndGradient(w.map((v, k) => (k === i ? v + d : v)), samples).loss;
      expect(gradient[i]).toBeCloseTo((at(e) - at(-e)) / (2 * e), 6);
    }
  });
  it("one full-batch step moves against the gradient", () => {
    const few = samples.slice(0, 5);
    const [start, end] = trainLocal(w, few, { epochs: 1, learningRate: 0.1 }, createRng(1));
    const { gradient } = lossAndGradient(start, few);
    end.forEach((v, i) => expect(v).toBeCloseTo(w[i] - 0.1 * gradient[i], 10));
  });
});

describe("a round", () => {
  it("runs send, train, upload, average and counts bytes in both directions", () => {
    let f = createFederation(world);
    const start = f.global;
    f = advance(f, cfg);
    expect(f.phase).toBe("sent");
    expect(f.bytesDown).toBe(5 * MODEL_BYTES);
    expect(f.models.every((m) => m?.trail[0] === start && m.drift === 0)).toBe(true);
    f = advance(f, cfg);
    expect(f.phase).toBe("trained");
    expect(f.global).toBe(start);
    f.models.forEach((m) => expect(m!.drift).toBeCloseTo(distance(m!.trail[3], start), 12));
    f = advance(f, cfg);
    expect(f.phase).toBe("uploaded");
    expect(f.bytesUp).toBe(5 * MODEL_BYTES);
    const expected = f.global.map(
      (_, p) => f.models.reduce((s, m, i) => s + m!.trail[3][p] * f.islands[i].length, 0) / TRAIN_SIZE,
    );
    f = advance(f, cfg);
    expect(f.phase).toBe("averaged");
    expect(f.round).toBe(1);
    f.global.forEach((v, p) => expect(v).toBeCloseTo(expected[p], 10));
    expect(f.history).toHaveLength(2);
  });
  it("leaves the model unchanged when every island drops out", () => {
    const f = play({}, { dropout: 1 }, 3);
    expect(f.global).toEqual(createFederation(world).global);
    expect(f.lost).toBe(15);
    expect(f.bytesUp).toBe(0);
    expect(f.bytesDown).toBe(15 * MODEL_BYTES);
  });
  it("averages only the uploads that arrive", () => {
    const f = upload(train(send(createFederation(world)), cfg), { ...cfg, dropout: 0.5 });
    const got = f.models.flatMap((m, i) => (m!.delivered ? [i] : []));
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThan(5);
    const n = got.reduce((s, i) => s + f.islands[i].length, 0);
    const first = got.reduce((s, i) => s + (f.islands[i].length / n) * f.models[i]!.trail[3][0], 0);
    expect(average(f).global[0]).toBeCloseTo(first, 12);
  });
});

describe("whole runs", () => {
  it("replays exactly from the same seed, and differs for another", () => {
    const a = play({ skew: 0.5 }, { dropout: 0.4 }, 4);
    expect(play({ skew: 0.5 }, { dropout: 0.4 }, 4)).toEqual(a);
    expect(play({ skew: 0.5, seed: 8 }, { dropout: 0.4 }, 4).global).not.toEqual(a.global);
  });
  it("learns to over 90% on data no island has seen", () => {
    const f = play({}, {}, 3);
    expect(f.test).toHaveLength(TEST_SIZE);
    expect(accuracy(f.global, f.test)).toBeGreaterThan(0.9);
  });
  it("skewed islands drift further once training settles, and learn slower", () => {
    for (const seed of [1, 7, 42]) {
      const [fair, skewed] = [0, 1].map((skew) => play({ skew, seed }, {}, 12).history);
      expect(skewed[12].drift).toBeGreaterThan(fair[12].drift * 1.8);
      expect(skewed[1].accuracy).toBeLessThan(fair[1].accuracy - 0.05);
    }
  });
  it("an island with one kind learns only that kind", () => {
    const f = train(send(createFederation({ ...world, skew: 1 })), cfg);
    for (const m of f.models) {
      expect(m!.localAccuracy).toBe(1);
      expect(m!.testAccuracy).toBeLessThanOrEqual(0.3);
    }
  });
  it("needs less traffic with more local work", () => {
    const cost = (epochs: number) => {
      const h = play({}, { epochs, learningRate: 0.05 }, 10).history.find((r) => r.accuracy >= 0.9)!;
      return h.bytesDown + h.bytesUp;
    };
    expect(cost(5)).toBeLessThanOrEqual(5000);
    expect(cost(1)).toBeGreaterThan(10000);
  });
  it("stays finite at the most extreme settings", () => {
    const f = play({ clients: 10, skew: 1 }, { epochs: 20, learningRate: 1, dropout: 0.3 }, 6);
    expect(f.global.every(Number.isFinite)).toBe(true);
    expect(f.history.every((h) => Number.isFinite(h.drift) && Number.isFinite(h.accuracy))).toBe(true);
  });
});

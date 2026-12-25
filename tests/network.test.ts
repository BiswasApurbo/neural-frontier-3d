import { describe, expect, it } from "vitest";
import saved from "@/content/digits.json";
import { GRID, PAD, normaliseDrawing, packNetwork, readDrawing, shrink, unpackNetwork } from "@/lib/ml/digits";
import {
  backward, createNetwork, crossEntropy, forward, parameterCount, predict, probabilities, strongestSignals, trainStep, zeroGradients,
  type Network,
} from "@/lib/ml/network";
import { argmax } from "@/lib/ml/math";
import { createRng } from "@/lib/ml/rng";
import { networkInput, samples, trained } from "@/modules/neural-network/model";

const tiny: Network = {
  sizes: [2, 2, 2],
  layers: [
    { inputs: 2, outputs: 2, weights: Float32Array.of(1, 2, -1, 1), biases: Float32Array.of(0, 0.5) },
    { inputs: 2, outputs: 2, weights: Float32Array.of(1, 0, 0, 1), biases: Float32Array.of(0, 0) },
  ],
};

describe("forward pass", () => {
  it("matches a case worked out by hand", () => {
    // Neuron 1: 1*3 + 2*1 = 5. Neuron 2: -1*3 + 1*1 + 0.5 = -1.5, which ReLU turns into 0.
    const pass = forward(tiny, [3, 1]);
    expect([...pass.sums[0]]).toEqual([5, -1.5]);
    expect([...pass.activations[1]]).toEqual([5, 0]);
    expect(probabilities(pass)[0]).toBeCloseTo(Math.exp(5) / (Math.exp(5) + 1), 6);
  });
  it("has the right shapes and probabilities that sum to 1", () => {
    const net = createNetwork([196, 32, 16, 10], 1);
    const rng = createRng(2);
    const pass = forward(net, Array.from({ length: 196 }, () => rng.next()));
    expect(pass.activations.map((a) => a.length)).toEqual([196, 32, 16, 10]);
    expect(probabilities(pass).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(parameterCount(net)).toBe(196 * 32 + 32 + 32 * 16 + 16 + 16 * 10 + 10);
  });
  it("refuses an input of the wrong size", () => expect(() => forward(tiny, [1])).toThrow());
  it("starts from the same weights for the same seed", () => {
    expect(createNetwork([4, 3], 5)).toEqual(createNetwork([4, 3], 5));
    expect(createNetwork([4, 3], 5)).not.toEqual(createNetwork([4, 3], 6));
  });
});

describe("learning", () => {
  it("backpropagation matches measured slopes", () => {
    const net = createNetwork([5, 6, 4, 3], 3);
    const rng = createRng(4);
    const input = Array.from({ length: 5 }, () => rng.range(-1, 1));
    const g = zeroGradients(net);
    backward(net, input, 2, g);
    const loss = () => crossEntropy(probabilities(forward(net, input)), 2);
    const e = 1e-2;
    net.layers.forEach((layer, l) => {
      for (const [values, grads] of [[layer.weights, g.weights[l]], [layer.biases, g.biases[l]]])
        for (let n = 0; n < values.length; n++) {
          const keep = values[n];
          values[n] = keep + e;
          const up = loss();
          values[n] = keep - e;
          const down = loss();
          values[n] = keep;
          expect(grads[n]).toBeCloseTo((up - down) / (2 * e), 2);
        }
    });
  });
  it("one step lowers the loss and leaves the old network alone", () => {
    const net = createNetwork([3, 8, 2], 9);
    const before = [...net.layers[0].weights];
    const batch = [{ input: [1, 0, 1], label: 1 }];
    const first = trainStep(net, batch, 0.1);
    expect(trainStep(first.net, batch, 0.1).loss).toBeLessThan(first.loss);
    expect([...net.layers[0].weights]).toEqual(before);
  });
});

describe("signals", () => {
  it("lists the biggest contributions first", () => {
    const s = strongestSignals(tiny, forward(tiny, [3, 1]), 2);
    expect(s[0].map((x) => Math.abs(x.value))).toEqual([3, 3]);
    expect(s[1]).toEqual([{ layer: 1, from: 0, to: 0, value: 5 }]);
  });
});

describe("digits", () => {
  const net = unpackNetwork(saved.network);
  const inkOf = (s: { ink: string }) => Float32Array.from(atob(s.ink), (c) => c.charCodeAt(0) / 255);
  it("packs and unpacks weights almost exactly", () => {
    const original = createNetwork([6, 5, 4], 8);
    const copy = unpackNetwork(packNetwork(original));
    original.layers.forEach((l, i) => l.weights.forEach((w, n) => expect(copy.layers[i].weights[n]).toBeCloseTo(w, 3)));
  });
  it("leaves a blank pad blank", () => {
    expect(readDrawing(new Float32Array(PAD * PAD)).every((v) => v === 0)).toBe(true);
  });
  it("centres and enlarges a small drawing in the corner", () => {
    const ink = new Float32Array(PAD * PAD);
    for (let y = 1; y < 7; y++) for (let x = 1; x < 4; x++) ink[y * PAD + x] = 1;
    const out = normaliseDrawing(ink);
    let m = 0, mx = 0, my = 0;
    out.forEach((v, i) => { m += v; mx += v * (i % PAD); my += v * Math.floor(i / PAD); });
    expect(mx / m).toBeCloseTo(13.5, 0);
    expect(my / m).toBeCloseTo(13.5, 0);
    expect(shrink(out)).toHaveLength(GRID * GRID);
  });
  it("reads most of the unseen example digits", () => {
    expect(saved.samples).toHaveLength(20);
    const right = saved.samples.filter((s) => predict(net, readDrawing(inkOf(s))) === s.label).length;
    expect(right).toBeGreaterThanOrEqual(18);
  });
});

describe("claims made in the lesson", () => {
  const net = unpackNetwork(saved.network);
  const read = (i: number) => {
    const ink = Float32Array.from(atob(saved.samples[i].ink), (c) => c.charCodeAt(0) / 255);
    return predict(net, readDrawing(ink));
  };
  it("the first 3 is misread as a 5 and the second is read correctly", () => {
    expect([saved.samples[6].label, saved.samples[7].label]).toEqual([3, 3]);
    expect([read(6), read(7)]).toEqual([5, 3]);
  });
  it("speckles turn the lesson's 7 into a confident 3", () => {
    const at = (speckle: number) => probabilities(forward(trained, networkInput(samples[14].ink, true, speckle)));
    expect(argmax(at(0))).toBe(7);
    expect(argmax(at(0.6))).toBe(3);
    expect(at(0.6)[3]).toBeGreaterThan(0.9);
  });
});

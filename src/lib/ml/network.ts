/** A fully connected neural network with ReLU hidden layers and a softmax output. */
import { argmax, softmax } from "./math";
import { createRng } from "./rng";

export interface Layer {
  inputs: number;
  outputs: number;
  /** Row per output neuron: weight from input i to neuron j is weights[j * inputs + i]. */
  weights: Float32Array;
  biases: Float32Array;
}
export interface Network {
  sizes: readonly number[];
  layers: readonly Layer[];
}

export interface ForwardPass {
  /** The input, then what every layer passes on. The last entry holds the probabilities. */
  activations: readonly Float32Array[];
  /** The raw sums before ReLU or softmax, one entry per layer. */
  sums: readonly Float32Array[];
}

/** He initialisation: small random weights, scaled so signals keep their size. */
export function createNetwork(sizes: readonly number[], seed: number): Network {
  const rng = createRng(seed);
  const layers = sizes.slice(1).map((outputs, l) => {
    const inputs = sizes[l];
    const sd = Math.sqrt(2 / inputs);
    return {
      inputs,
      outputs,
      weights: Float32Array.from({ length: inputs * outputs }, () => rng.normal(0, sd)),
      biases: new Float32Array(outputs),
    };
  });
  return { sizes, layers };
}

export function forward(net: Network, input: ArrayLike<number>): ForwardPass {
  if (input.length !== net.sizes[0])
    throw new Error(`Expected ${net.sizes[0]} inputs, got ${input.length}`);
  const activations = [Float32Array.from(input)];
  const sums: Float32Array[] = [];
  net.layers.forEach((layer, l) => {
    const from = activations[l];
    const z = new Float32Array(layer.outputs);
    for (let j = 0; j < layer.outputs; j++) {
      let s = layer.biases[j];
      const row = j * layer.inputs;
      for (let i = 0; i < layer.inputs; i++) s += layer.weights[row + i] * from[i];
      z[j] = s;
    }
    sums.push(z);
    const last = l === net.layers.length - 1;
    activations.push(last ? Float32Array.from(softmax(z)) : z.map((v) => (v > 0 ? v : 0)));
  });
  return { activations, sums };
}

export const probabilities = (pass: ForwardPass) => pass.activations[pass.activations.length - 1];
export const predict = (net: Network, input: ArrayLike<number>) => argmax(probabilities(forward(net, input)));

/** Cross-entropy: near 0 when the right answer got a high probability. */
export const crossEntropy = (p: ArrayLike<number>, label: number) => -Math.log(Math.max(p[label], 1e-12));

export interface Gradients {
  weights: Float32Array[];
  biases: Float32Array[];
}

export const zeroGradients = (net: Network): Gradients => ({
  weights: net.layers.map((l) => new Float32Array(l.weights.length)),
  biases: net.layers.map((l) => new Float32Array(l.biases.length)),
});

/** Backpropagation for one example. Adds to `into` and returns the loss. */
export function backward(net: Network, input: ArrayLike<number>, label: number, into: Gradients): number {
  const pass = forward(net, input);
  const p = probabilities(pass);
  // For softmax with cross-entropy, the error signal is simply p minus the right answer.
  let delta = Float32Array.from(p, (v, j) => v - (j === label ? 1 : 0));
  for (let l = net.layers.length - 1; l >= 0; l--) {
    const { inputs, outputs, weights } = net.layers[l];
    const from = pass.activations[l];
    const gw = into.weights[l];
    const gb = into.biases[l];
    const back = new Float32Array(inputs);
    for (let j = 0; j < outputs; j++) {
      const d = delta[j];
      if (d === 0) continue;
      gb[j] += d;
      const row = j * inputs;
      for (let i = 0; i < inputs; i++) {
        gw[row + i] += d * from[i];
        back[i] += d * weights[row + i];
      }
    }
    if (l > 0) for (let i = 0; i < inputs; i++) if (from[i] <= 0) back[i] = 0;
    delta = back;
  }
  return crossEntropy(p, label);
}

/** Returns a new network moved one gradient-descent step on this batch. */
export function trainStep(
  net: Network,
  batch: readonly { input: ArrayLike<number>; label: number }[],
  learningRate: number,
): { net: Network; loss: number } {
  if (!batch.length) return { net, loss: 0 };
  const g = zeroGradients(net);
  let loss = 0;
  for (const b of batch) loss += backward(net, b.input, b.label, g);
  const k = learningRate / batch.length;
  return {
    loss: loss / batch.length,
    net: {
      sizes: net.sizes,
      layers: net.layers.map((l, i) => ({
        ...l,
        weights: l.weights.map((w, n) => w - k * g.weights[i][n]),
        biases: l.biases.map((b, n) => b - k * g.biases[i][n]),
      })),
    },
  };
}

export const parameterCount = (net: Network) =>
  net.layers.reduce((n, l) => n + l.weights.length + l.biases.length, 0);

export interface Signal {
  layer: number;
  from: number;
  to: number;
  /** Activation times weight: what this connection adds to the receiving neuron. */
  value: number;
}

/** The connections that carry the most, layer by layer. */
export function strongestSignals(net: Network, pass: ForwardPass, perLayer: number): Signal[][] {
  return net.layers.map((layer, l) => {
    const from = pass.activations[l];
    const all: Signal[] = [];
    for (let i = 0; i < layer.inputs; i++) {
      if (from[i] === 0) continue;
      for (let j = 0; j < layer.outputs; j++) {
        const value = from[i] * layer.weights[j * layer.inputs + i];
        if (value !== 0) all.push({ layer: l, from: i, to: j, value });
      }
    }
    return all.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, perLayer);
  });
}

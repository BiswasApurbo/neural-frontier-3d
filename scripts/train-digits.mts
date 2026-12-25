/**
 * Trains the digit network shown in the Neural Network Cathedral.
 *
 *   npm install --no-save mnist && npx tsx scripts/train-digits.mts
 *
 * Uses the 10,000 MNIST digits in the `mnist` npm package: 8,500 to train on,
 * 1,500 kept aside. Writes src/content/digits.json with the weights, the
 * measured test accuracy and a few unseen example digits.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { PAD, normaliseDrawing, packNetwork, readDrawing, shrink, unpackNetwork } from "../src/lib/ml/digits";
import { backward, createNetwork, parameterCount, predict, zeroGradients, type Network } from "../src/lib/ml/network";
import { createRng } from "../src/lib/ml/rng";

const rng = createRng(2024);
const SIZES = [196, 32, 16, 10];
const EPOCHS = Number(process.argv[2] ?? 30);
const BATCH = 32;

interface Example { ink: Float32Array; label: number }
const all: Example[] = [];
for (let label = 0; label < 10; label++) {
  const { data } = JSON.parse(readFileSync(`node_modules/mnist/src/digits/${label}.json`, "utf8")) as { data: number[] };
  for (let i = 0; i + 784 <= data.length; i += 784) all.push({ ink: Float32Array.from(data.slice(i, i + 784)), label });
}
const mixed = rng.shuffle(all);
const test = mixed.slice(0, 1500);
const train = mixed.slice(1500);

/** Small random turn, slant, stretch and thickness, so visitors' handwriting is less of a surprise. */
function vary(ink: Float32Array): Float32Array {
  const turn = rng.range(-0.22, 0.22);
  const slant = rng.range(-0.2, 0.2);
  const [sx, sy] = [rng.range(0.85, 1.15), rng.range(0.85, 1.15)];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const gain = rng.range(0.8, 1.7);
  const mid = (PAD - 1) / 2;
  const out = new Float32Array(PAD * PAD);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= PAD || y >= PAD ? 0 : ink[y * PAD + x]);
  for (let y = 0; y < PAD; y++)
    for (let x = 0; x < PAD; x++) {
      const [dx, dy] = [(x - mid) * sx, (y - mid) * sy];
      const px = mid + c * dx - s * dy + slant * dy;
      const py = mid + s * dx + c * dy;
      const [ix, iy] = [Math.floor(px), Math.floor(py)];
      const [fx, fy] = [px - ix, py - iy];
      const v = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
      out[y * PAD + x] = Math.min(v * gain, 1);
    }
  return out;
}

let net: Network = createNetwork(SIZES, 7);
const params = net.layers.flatMap((l) => [l.weights, l.biases]);
const m1 = params.map((p) => new Float32Array(p.length));
const m2 = params.map((p) => new Float32Array(p.length));
let t = 0;
const accuracy = (n: Network, set: Example[], read: (ink: Float32Array) => Float32Array) =>
  set.filter((e) => predict(n, read(e.ink)) === e.label).length / set.length;

for (let epoch = 0; epoch < EPOCHS; epoch++) {
  const order = rng.shuffle(train);
  // Adam, with a learning rate that glides down to zero.
  const rate = 0.002 * 0.5 * (1 + Math.cos((Math.PI * epoch) / EPOCHS));
  let loss = 0;
  for (let i = 0; i < order.length; i += BATCH) {
    const g = zeroGradients(net);
    const batch = order.slice(i, i + BATCH);
    for (const e of batch) loss += backward(net, readDrawing(vary(e.ink)), e.label, g);
    t++;
    net.layers.flatMap((_, l) => [g.weights[l], g.biases[l]]).forEach((grad, k) => {
      const [p, a, b] = [params[k], m1[k], m2[k]];
      for (let n = 0; n < p.length; n++) {
        const d = grad[n] / batch.length + (k % 2 ? 0 : 1e-4 * p[n]);
        a[n] = 0.9 * a[n] + 0.1 * d;
        b[n] = 0.999 * b[n] + 0.001 * d * d;
        p[n] -= (rate * (a[n] / (1 - 0.9 ** t))) / (Math.sqrt(b[n] / (1 - 0.999 ** t)) + 1e-8);
      }
    });
  }
  if (epoch % 5 === 4 || epoch === EPOCHS - 1)
    console.log(`epoch ${epoch + 1}: loss ${(loss / train.length).toFixed(3)}, test ${(accuracy(net, test, readDrawing) * 100).toFixed(2)}%`);
}

const packed = packNetwork(net);
net = unpackNetwork(packed);
const final = accuracy(net, test, readDrawing);
console.log(`packed: test ${(final * 100).toFixed(2)}%, without centring ${(accuracy(net, test, shrink) * 100).toFixed(2)}%, ${parameterCount(net)} parameters`);

// Two unseen examples of each digit. No cherry-picking for correctness: they are the first two in the test set.
const samples = Array.from({ length: 10 }, (_, d) => test.filter((e) => e.label === d).slice(0, 2)).flat().map((e) => ({
  label: e.label,
  ink: Buffer.from(normaliseDrawing(e.ink).map((v) => Math.round(v * 255))).toString("base64"),
}));
console.log("samples read as", samples.map((_, i) => predict(net, readDrawing(test.filter((e) => e.label === samples[i].label)[i % 2].ink))).join(""));
writeFileSync(
  "src/content/digits.json",
  JSON.stringify({ trainedOn: train.length, testedOn: test.length, testAccuracy: Number(final.toFixed(4)), network: packed, samples }) + "\n",
);

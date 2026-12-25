/**
 * Turns a drawing into the form the digit network was trained on, and unpacks
 * the trained weights. A drawing is 28 x 28 values from 0 (blank) to 1 (ink).
 */
import type { Network } from "./network";

export const PAD = 28;
export const GRID = 14;
/** The digits in the training data fit a box this wide, centred by weight. */
const BOX = 20;

/** Crops to the ink, scales it to the standard box and centres it by its mass. */
export function normaliseDrawing(ink: ArrayLike<number>): Float32Array {
  const out = new Float32Array(PAD * PAD);
  let x0 = PAD, y0 = PAD, x1 = -1, y1 = -1;
  for (let y = 0; y < PAD; y++)
    for (let x = 0; x < PAD; x++)
      if (ink[y * PAD + x] > 0.1) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return out;
  const scale = Math.max(x1 - x0 + 1, y1 - y0 + 1) / BOX;
  let mass = 0, mx = 0, my = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const v = ink[y * PAD + x];
      mass += v;
      mx += v * x;
      my += v * y;
    }
  mx /= mass;
  my /= mass;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= PAD || y >= PAD ? 0 : ink[y * PAD + x]);
  const middle = (PAD - 1) / 2;
  for (let y = 0; y < PAD; y++)
    for (let x = 0; x < PAD; x++) {
      // Average a few samples per pixel, so shrinking a big drawing stays smooth.
      let sum = 0;
      for (const oy of [-0.25, 0.25])
        for (const ox of [-0.25, 0.25]) {
          const sx = mx + (x + ox - middle) * scale;
          const sy = my + (y + oy - middle) * scale;
          const [ix, iy] = [Math.floor(sx), Math.floor(sy)];
          const [fx, fy] = [sx - ix, sy - iy];
          sum +=
            (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) +
            (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
        }
      out[y * PAD + x] = Math.min(sum / 4, 1);
    }
  return out;
}

/** Averages 2 x 2 blocks: 28 x 28 becomes the 14 x 14 the network reads. */
export function shrink(ink: ArrayLike<number>): Float32Array {
  const out = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const i = y * 2 * PAD + x * 2;
      out[y * GRID + x] = (ink[i] + ink[i + 1] + ink[i + PAD] + ink[i + PAD + 1]) / 4;
    }
  return out;
}

export const readDrawing = (ink: ArrayLike<number>) => shrink(normaliseDrawing(ink));

export interface PackedNetwork {
  sizes: number[];
  /** Largest absolute value in each layer, weights then biases. */
  scales: number[];
  /** All numbers as 16-bit integers, base64. */
  data: string;
}

export function packNetwork(net: Network): PackedNetwork {
  const parts = net.layers.flatMap((l) => [l.weights, l.biases]);
  const scales = parts.map((p) => p.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9));
  const ints = parts.flatMap((p, i) => Array.from(p, (v) => Math.round((v / scales[i]) * 32767)));
  const bytes = new Uint8Array(ints.length * 2);
  const view = new DataView(bytes.buffer);
  ints.forEach((v, i) => view.setInt16(i * 2, v, true));
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return { sizes: [...net.sizes], scales, data: btoa(text) };
}

export function unpackNetwork(packed: PackedNetwork): Network {
  const text = atob(packed.data);
  const view = new DataView(Uint8Array.from(text, (c) => c.charCodeAt(0)).buffer);
  let at = 0;
  const read = (n: number, scale: number) => {
    const out = Float32Array.from({ length: n }, (_, i) => (view.getInt16((at + i) * 2, true) / 32767) * scale);
    at += n;
    return out;
  };
  const layers = packed.sizes.slice(1).map((outputs, l) => {
    const inputs = packed.sizes[l];
    return {
      inputs,
      outputs,
      weights: read(inputs * outputs, packed.scales[l * 2]),
      biases: read(outputs, packed.scales[l * 2 + 1]),
    };
  });
  return { sizes: packed.sizes, layers };
}

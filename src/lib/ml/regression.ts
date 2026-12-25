/**
 * Polynomial curve fitting, with an honest split between the points the curve
 * learns from and the points it is only marked on.
 *
 * Curves are sums of Legendre polynomials, which stay between -1 and 1 and
 * barely overlap, so degree 14 is as safe to solve as degree 2. The solver is
 * a singular value decomposition, which also copes with more bends than points.
 */
import { createRng, type Rng } from "./rng";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export const MAX_DEGREE = 14;
export const TEST_COUNT = 30;

export type ShapeId = "wave" | "hill" | "line" | "cliff";
export interface Shape {
  name: string;
  about: string;
  f: (x: number) => number;
}

/** The hidden truths. Inputs run from -1 to 1. */
export const shapes: Record<ShapeId, Shape> = {
  wave: { name: "Wave", about: "One full wave. It needs a few bends.", f: (x) => 0.9 * Math.sin(Math.PI * x) },
  hill: { name: "Hill", about: "Up and down again: exactly a degree 2 curve.", f: (x) => 0.9 - 1.8 * x * x },
  line: { name: "Straight slope", about: "No bends at all. Every bend you add is wasted.", f: (x) => 0.9 * x },
  cliff: { name: "Cliff", about: "Flat, a sudden rise, then flat. Hard for smooth curves.", f: (x) => 0.9 * Math.tanh(6 * x) },
};

export interface DataConfig {
  shape: ShapeId;
  /** Number of training points. */
  count: number;
  /** Standard deviation of the random error added to every measurement. */
  noise: number;
  seed: number;
}
export interface Dataset {
  train: readonly Point[];
  test: readonly Point[];
}

const measure = (cfg: DataConfig, rng: Rng, x: number): Point => ({
  x,
  y: shapes[cfg.shape].f(x) + cfg.noise * rng.normal(),
});

/** One x in each of `count` equal slots, so no part of the garden is left empty. */
function spread(cfg: DataConfig, rng: Rng, count: number): Point[] {
  return Array.from({ length: count }, (_, i) => measure(cfg, rng, -1 + (2 * (i + rng.next())) / count));
}

export function drawTraining(cfg: DataConfig): Point[] {
  return spread(cfg, createRng(cfg.seed * 7919 + 1), cfg.count);
}

/** Test points come from their own random stream, so changing the training set never moves them. */
export function drawData(cfg: DataConfig): Dataset {
  return { train: drawTraining(cfg), test: spread(cfg, createRng(cfg.seed * 104729 + 2), TEST_COUNT) };
}

/** Values of the Legendre polynomials 0 to `degree` at x. */
export function legendre(x: number, degree: number): number[] {
  const p = [1, x];
  for (let k = 2; k <= degree; k++) p.push(((2 * k - 1) * x * p[k - 1] - (k - 1) * p[k - 2]) / k);
  return p.slice(0, degree + 1);
}

/**
 * Smallest solution of  min |A c - b|² + penalty |c|²,  where A is given as a
 * list of columns. One-sided Jacobi: turn pairs of columns until all are at
 * right angles. Their lengths are then the singular values.
 */
export function solveLeastSquares(columns: readonly (readonly number[])[], b: readonly number[], penalty = 0): number[] {
  const n = columns.length;
  const u = columns.map((c) => c.slice());
  const v = columns.map((_, i) => columns.map((_, j) => (i === j ? 1 : 0)));
  const dot = (p: readonly number[], q: readonly number[]) => {
    let s = 0;
    for (let i = 0; i < p.length; i++) s += p[i] * q[i];
    return s;
  };
  const turn = (p: number[], q: number[], cos: number, sin: number) => {
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      p[i] = cos * a - sin * q[i];
      q[i] = sin * a + cos * q[i];
    }
  };
  for (let sweep = 0; sweep < 60; sweep++) {
    let turned = false;
    for (let i = 0; i < n - 1; i++)
      for (let j = i + 1; j < n; j++) {
        const a = dot(u[i], u[i]);
        const d = dot(u[j], u[j]);
        const g = dot(u[i], u[j]);
        if (Math.abs(g) <= 1e-15 * Math.sqrt(a * d) || Math.abs(g) < 1e-300) continue;
        turned = true;
        const z = (d - a) / (2 * g);
        const t = (z >= 0 ? 1 : -1) / (Math.abs(z) + Math.sqrt(1 + z * z));
        const cos = 1 / Math.sqrt(1 + t * t);
        turn(u[i], u[j], cos, cos * t);
        turn(v[i], v[j], cos, cos * t);
      }
    if (!turned) break;
  }
  const lengths = u.map((c) => dot(c, c));
  // Directions the data says nothing about get no weight at all.
  const cutoff = Math.max(...lengths, 0) * 1e-20;
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (lengths[i] <= cutoff) continue;
    const amount = dot(u[i], b) / (lengths[i] + penalty);
    for (let k = 0; k < n; k++) out[k] += amount * v[i][k];
  }
  return out;
}

export interface Fit {
  degree: number;
  /** Weight of each Legendre polynomial. The first one is the plain average height. */
  weights: readonly number[];
}

/**
 * Finds the curve with the smallest average squared miss, plus `ridge` times
 * the sum of squared weights. The average height is never penalised.
 */
export function fitCurve(points: readonly Point[], degree: number, ridge = 0): Fit {
  const n = points.length;
  if (!n) return { degree, weights: new Array<number>(degree + 1).fill(0) };
  const rows = points.map((p) => legendre(p.x, degree));
  const avg = (get: (i: number) => number) => points.reduce((s, _, i) => s + get(i), 0) / n;
  const centre = avg((i) => points[i].y);
  const middles = Array.from({ length: degree }, (_, k) => avg((i) => rows[i][k + 1]));
  const w = solveLeastSquares(
    middles.map((m, k) => rows.map((r) => r[k + 1] - m)),
    points.map((p) => p.y - centre),
    ridge * n,
  );
  return { degree, weights: [centre - w.reduce((s, c, k) => s + c * middles[k], 0), ...w] };
}

export function predict(fit: Fit, x: number): number {
  const p = legendre(x, fit.degree);
  return fit.weights.reduce((s, w, k) => s + w * p[k], 0);
}

/** The typical miss: root mean squared error, in the same units as y. */
export function typicalMiss(fit: Fit, points: readonly Point[]): number {
  if (!points.length) return 0;
  return Math.sqrt(points.reduce((s, p) => s + (predict(fit, p.x) - p.y) ** 2, 0) / points.length);
}

export interface Bed {
  fit: Fit;
  trainMiss: number;
  testMiss: number;
}

/** Fits every degree from 1 to MAX_DEGREE. Only the training points are used to fit. */
export function growAll(data: Dataset, ridge: number): Bed[] {
  return Array.from({ length: MAX_DEGREE }, (_, i) => {
    const fit = fitCurve(data.train, i + 1, ridge);
    return { fit, trainMiss: typicalMiss(fit, data.train), testMiss: typicalMiss(fit, data.test) };
  });
}

/** The degree with the smallest test error. */
export function bestDegree(beds: readonly Bed[]): number {
  return beds.reduce((best, b) => (b.testMiss < best.testMiss ? b : best)).fit.degree;
}

/** The same degree fitted to other training sets drawn from the same truth. */
export function refits(cfg: DataConfig, degree: number, ridge: number, times: number): Fit[] {
  return Array.from({ length: times }, (_, i) =>
    fitCurve(drawTraining({ ...cfg, seed: cfg.seed * 1009 + 500_000 + i }), degree, ridge),
  );
}

/** How far curves from different training sets stray from their own average (standard deviation). */
export function wobble(fits: readonly Fit[], samples = 41): number {
  if (fits.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const x = -1 + (2 * i) / (samples - 1);
    const ys = fits.map((f) => predict(f, x));
    const mid = ys.reduce((a, b) => a + b, 0) / ys.length;
    sum += ys.reduce((a, y) => a + (y - mid) ** 2, 0) / ys.length;
  }
  return Math.sqrt(sum / samples);
}

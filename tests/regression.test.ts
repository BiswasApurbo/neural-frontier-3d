import { describe, expect, it } from "vitest";
import {
  MAX_DEGREE,
  bestDegree,
  drawData,
  fitCurve,
  growAll,
  legendre,
  predict,
  refits,
  shapes,
  solveLeastSquares,
  typicalMiss,
  wobble,
  type DataConfig,
  type ShapeId,
} from "@/lib/ml/regression";

const cfg: DataConfig = { shape: "wave", count: 14, noise: 0.25, seed: 26 };
const xs = (n: number) => Array.from({ length: n }, (_, i) => -1 + (2 * i) / (n - 1));

describe("building blocks", () => {
  it("Legendre polynomials match their written-out forms", () => {
    const [p0, p1, p2, p3] = legendre(0.5, 3);
    expect([p0, p1]).toEqual([1, 0.5]);
    expect(p2).toBeCloseTo((3 * 0.25 - 1) / 2, 14);
    expect(p3).toBeCloseTo((5 * 0.125 - 1.5) / 2, 14);
    expect(legendre(0.3, 0)).toEqual([1]);
  });
  it("solves a small system worked out by hand", () => {
    // Columns (1,1,0) and (0,1,1), target (1,2,3). Normal equations:
    // [2 1; 1 2] c = [3; 5]  =>  c = (1/3, 7/3).
    const c = solveLeastSquares([[1, 1, 0], [0, 1, 1]], [1, 2, 3]);
    expect(c[0]).toBeCloseTo(1 / 3, 12);
    expect(c[1]).toBeCloseTo(7 / 3, 12);
  });
  it("splits the weight evenly between two identical columns", () => {
    const c = solveLeastSquares([[1, 2], [1, 2]], [2, 4]);
    expect(c[0]).toBeCloseTo(1, 12);
    expect(c[1]).toBeCloseTo(1, 12);
  });
});

describe("fitting", () => {
  it("agrees with a straight line worked out by hand", () => {
    // Points (-1,0) (0,1) (1,5): slope = (0 + 0 + 5) / 2 = 2.5, average height = 2.
    const pts = [{ x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 5 }];
    const fit = fitCurve(pts, 1);
    expect(fit.weights[0]).toBeCloseTo(2, 12);
    expect(fit.weights[1]).toBeCloseTo(2.5, 12);
    // Misses: 0.5, -1, 0.5. Mean square = 1.5 / 3.
    expect(typicalMiss(fit, pts)).toBeCloseTo(Math.sqrt(0.5), 12);
  });
  it("shrinks that line by the amount the ridge formula gives", () => {
    // slope = 5 / (2 + ridge * n) = 5 / (2 + 1 * 3) = 1. The average height is not penalised.
    const fit = fitCurve([{ x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 5 }], 1, 1);
    expect(fit.weights[1]).toBeCloseTo(1, 12);
    expect(fit.weights[0]).toBeCloseTo(2, 12);
  });
  it("recovers a noiseless cubic, also with bends to spare", () => {
    const f = (x: number) => 2 * x ** 3 - x * x + 0.5 * x - 0.3;
    const pts = xs(20).map((x) => ({ x, y: f(x) }));
    for (const degree of [3, 8, 14]) {
      const fit = fitCurve(pts, degree);
      for (const x of [-0.97, -0.4, 0.11, 0.8]) expect(predict(fit, x)).toBeCloseTo(f(x), 9);
    }
    expect(typicalMiss(fitCurve(pts, 2), pts)).toBeGreaterThan(0.1);
  });
  it("training error never rises with the degree when smoothing is off", () => {
    for (const shape of Object.keys(shapes) as ShapeId[])
      for (const count of [8, 14, 60])
        for (let seed = 1; seed <= 12; seed++) {
          const beds = growAll(drawData({ shape, count, noise: 0.4, seed }), 0);
          for (let i = 1; i < beds.length; i++) expect(beds[i].trainMiss).toBeLessThanOrEqual(beds[i - 1].trainMiss + 1e-9);
        }
  });
  it("more smoothing means smaller weights and a larger training error", () => {
    const { train } = drawData(cfg);
    let size = Infinity;
    let miss = -1;
    for (const ridge of [0, 1e-5, 1e-3, 0.1, 1, 100]) {
      const fit = fitCurve(train, 12, ridge);
      const now = fit.weights.slice(1).reduce((s, w) => s + w * w, 0);
      expect(now).toBeLessThan(size);
      size = now;
      const m = typicalMiss(fit, train);
      expect(m).toBeGreaterThan(miss);
      miss = m;
    }
    expect(size).toBeLessThan(1e-3);
  });
});

describe("awkward data", () => {
  it("hits every point, without NaN, when there are more weights than points", () => {
    for (let count = 1; count <= 10; count++) {
      const { train } = drawData({ ...cfg, count });
      const fit = fitCurve(train, MAX_DEGREE);
      expect(fit.weights.every(Number.isFinite)).toBe(true);
      expect(typicalMiss(fit, train)).toBeLessThan(1e-9);
    }
  });
  it("copes with no points and with repeated inputs", () => {
    expect(predict(fitCurve([], 5), 0.3)).toBe(0);
    const same = [{ x: 0.2, y: 1 }, { x: 0.2, y: 3 }];
    expect(predict(fitCurve(same, 14), 0.2)).toBeCloseTo(2, 9);
  });
});

describe("honest testing", () => {
  it("never uses the test points for fitting", () => {
    const data = drawData(cfg);
    const moved = { train: data.train, test: data.test.map((p) => ({ x: p.x, y: p.y + 100 })) };
    const [a, b] = [growAll(data, 0), growAll(moved, 0)];
    expect(b.map((x) => x.fit)).toEqual(a.map((x) => x.fit));
    expect(b[0].testMiss).toBeGreaterThan(a[0].testMiss + 50);
  });
  it("keeps training and test inputs apart, and test points fixed when training grows", () => {
    const data = drawData(cfg);
    const seen = new Set(data.train.map((p) => p.x));
    expect(data.test.some((p) => seen.has(p.x))).toBe(false);
    expect(drawData({ ...cfg, count: 40 }).test).toEqual(data.test);
  });
  it("picks the degree with the lowest test error", () => {
    const beds = growAll(drawData(cfg), 0);
    const best = beds[bestDegree(beds) - 1].testMiss;
    expect(Math.min(...beds.map((b) => b.testMiss))).toBe(best);
  });
  it("the same seed grows the same garden", () => {
    expect(growAll(drawData(cfg), 0.01)).toEqual(growAll(drawData({ ...cfg }), 0.01));
    expect(drawData({ ...cfg, seed: 27 }).train).not.toEqual(drawData(cfg).train);
  });
});

describe("what the lesson promises", () => {
  const beds = growAll(drawData(cfg), 0);
  it("the default garden shows underfitting, a best degree and overfitting", () => {
    expect(beds[0].trainMiss).toBeGreaterThan(0.25);
    expect(beds[2].trainMiss).toBeLessThan(0.25);
    expect(beds[12].trainMiss).toBeLessThan(0.005);
    expect(bestDegree(beds)).toBe(3);
    expect(beds[12].testMiss).toBeGreaterThan(5);
  });
  it("more points, or some smoothing, repair degree 12", () => {
    expect(beds[11].testMiss).toBeGreaterThan(1);
    expect(growAll(drawData({ ...cfg, count: 60 }), 0)[11].testMiss).toBeLessThan(0.3);
    expect(growAll(drawData(cfg), 0.01)[11].testMiss).toBeLessThan(0.3);
    expect(growAll(drawData(cfg), 1)[11].testMiss).toBeGreaterThan(0.4);
  });
  it("curves from other harvests agree at low degree and not at high degree", () => {
    expect(wobble(refits(cfg, 3, 0, 12))).toBeLessThan(0.2);
    expect(wobble(refits(cfg, 10, 0, 12))).toBeGreaterThan(0.5);
    expect(wobble([])).toBe(0);
  });
});

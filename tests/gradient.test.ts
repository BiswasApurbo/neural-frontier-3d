import { describe, expect, it } from "vitest";
import { descend, descendMany, landscapes, startRun, type Vec2 } from "@/lib/ml/gradient";
import { createRng } from "@/lib/ml/rng";

describe("gradients", () => {
  for (const [id, land] of Object.entries(landscapes)) {
    it(`${id}: the exact slope matches a measured one`, () => {
      const rng = createRng(3);
      const e = 1e-5;
      for (let i = 0; i < 50; i++) {
        const [x, y]: Vec2 = [rng.range(-3, 3), rng.range(-3, 3)];
        const [gx, gy] = land.gradient([x, y]);
        expect(gx).toBeCloseTo((land.loss([x + e, y]) - land.loss([x - e, y])) / (2 * e), 5);
        expect(gy).toBeCloseTo((land.loss([x, y + e]) - land.loss([x, y - e])) / (2 * e), 5);
      }
    });
    it(`${id}: the listed minima are flat and lower than their surroundings`, () => {
      for (const m of land.minima) {
        expect(Math.hypot(...land.gradient(m))).toBeLessThan(0.01);
        for (const [dx, dy] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]])
          expect(land.loss([m[0] + dx, m[1] + dy])).toBeGreaterThan(land.loss(m));
      }
    });
  }
});

describe("one step", () => {
  const bowl = landscapes.bowl;
  it("moves against the slope by learning rate times slope", () => {
    const r = descend(bowl, startRun(bowl, [2, -1]), { learningRate: 0.1, momentum: 0 });
    expect(r.w[0]).toBeCloseTo(1.8, 12);
    expect(r.w[1]).toBeCloseTo(-0.9, 12);
    expect(r.loss).toBeCloseTo(0.5 * (1.8 ** 2 + 0.9 ** 2), 12);
  });
  it("adds the kept velocity when momentum is on", () => {
    const cfg = { learningRate: 0.1, momentum: 0.9 };
    const two = descendMany(bowl, startRun(bowl, [1, 0]), cfg, 2);
    // Step 1: v = -0.1, w = 0.9. Step 2: v = 0.9 * -0.1 - 0.1 * 0.9 = -0.18, w = 0.72.
    expect(two.velocity[0]).toBeCloseTo(-0.18, 12);
    expect(two.w[0]).toBeCloseTo(0.72, 12);
  });
});

describe("whole runs", () => {
  const bowl = landscapes.bowl;
  it("settles at the bottom with a sensible learning rate", () => {
    const r = descendMany(bowl, startRun(bowl), { learningRate: 0.2, momentum: 0 }, 200);
    expect(r.status).toBe("settled");
    expect(r.loss).toBeLessThan(1e-5);
  });
  it("lands on the bottom in one step at a learning rate of exactly 1", () => {
    expect(descend(bowl, startRun(bowl), { learningRate: 1, momentum: 0 }).loss).toBe(0);
  });
  it("diverges when the learning rate is above 2 / steepness", () => {
    const at = (learningRate: number) =>
      descendMany(bowl, startRun(bowl), { learningRate, momentum: 0 }, 400).status;
    expect(at(1.9)).toBe("settled");
    expect(at(2.1)).toBe("diverged");
  });
  it("stops changing once it has diverged", () => {
    const r = descendMany(bowl, startRun(bowl), { learningRate: 2.5, momentum: 0 }, 400);
    expect(descend(bowl, r, { learningRate: 2.5, momentum: 0 })).toBe(r);
    expect(r.w.every(Number.isFinite)).toBe(true);
  });
  it("crosses the ravine faster with momentum", () => {
    const land = landscapes.ravine;
    const steps = (momentum: number) =>
      descendMany(land, startRun(land), { learningRate: 0.1, momentum }, 2000).steps;
    expect(steps(0.8)).toBeLessThan(steps(0) / 2);
  });
  it("ends in different valleys from different starts", () => {
    const land = landscapes.valleys;
    const end = (w: Vec2) => descendMany(land, startRun(land, w), { learningRate: 0.1, momentum: 0 }, 800);
    expect(end([-2.5, -2]).loss).toBeGreaterThan(end([2.5, 2]).loss + 0.5);
  });
});

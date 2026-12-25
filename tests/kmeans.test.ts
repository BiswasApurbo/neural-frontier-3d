import { describe, expect, it } from "vitest";
import {
  MAX_K,
  NONE,
  assign,
  begin,
  chooseStart,
  datasets,
  distance2,
  elbow,
  inertiaOf,
  makeCloud,
  matchShare,
  moveCentroids,
  nearest,
  solve,
  start,
  step,
  stepMany,
  type DatasetId,
  type Point,
} from "@/lib/ml/kmeans";
import { createRng } from "@/lib/ml/rng";

const p = (x: number, y: number): Point => ({ x, y });
const ids = Object.keys(datasets) as DatasetId[];

describe("the two moves, by hand", () => {
  const points = [p(0, 0), p(0, 2), p(4, 0), p(6, 0)];
  it("assigns each point to the nearest centroid, ties to the lower index", () => {
    expect(assign(points, [p(0, 0), p(4, 0)])).toEqual([0, 0, 1, 1]);
    expect(nearest(p(2, 0), [p(0, 0), p(4, 0)])).toBe(0);
  });
  it("moves each centroid to the mean of its members", () => {
    const { centroids, rescued } = moveCentroids(points, [p(9, 9), p(9, 9)], [0, 0, 1, 1]);
    expect(centroids).toEqual([p(0, 1), p(5, 0)]);
    expect(rescued).toEqual([]);
  });
  it("adds up squared distances", () => {
    // 1 + 1 for the first pair, 1 + 1 for the second.
    expect(inertiaOf(points, [p(0, 1), p(5, 0)], [0, 0, 1, 1])).toBe(4);
  });
  it("runs a whole example to the end", () => {
    let s = begin(points, [p(0, 0), p(4, 0)]);
    s = step(points, s);
    expect([s.phase, s.inertia, s.changed]).toEqual(["move", 0 + 4 + 0 + 4, 4]);
    s = step(points, s);
    expect([s.phase, s.inertia]).toEqual(["assign", 4]);
    s = step(points, s);
    expect([s.done, s.changed, s.steps]).toEqual([true, 0, 3]);
    expect(step(points, s)).toBe(s);
    expect(s.history).toEqual([8, 4, 4]);
  });
});

describe("whole runs", () => {
  it("inertia never goes up, always settles, and every point ends at its nearest centroid", () => {
    for (const id of ids)
      for (let k = 1; k <= MAX_K; k++)
        for (let seed = 1; seed <= 15; seed++) {
          const { points } = makeCloud(id, 90, seed);
          const s = stepMany(points, start(points, k, seed % 2 ? "random" : "plusplus", seed), 400);
          expect(s.done).toBe(true);
          for (let i = 1; i < s.history.length; i++) expect(s.history[i]).toBeLessThanOrEqual(s.history[i - 1] + 1e-9);
          expect(s.labels).toEqual(assign(points, s.centroids));
          expect(s.centroids.every((c) => Number.isFinite(c.x + c.y))).toBe(true);
        }
  });
  it("the same seed gives the same run, another seed another start", () => {
    const { points } = makeCloud("clear", 80, 2);
    expect(stepMany(points, start(points, 4, "plusplus", 7), 9)).toEqual(stepMany(points, start(points, 4, "plusplus", 7), 9));
    expect(start(points, 4, "random", 7).centroids).not.toEqual(start(points, 4, "random", 8).centroids);
    expect(makeCloud("moons", 50, 3)).toEqual(makeCloud("moons", 50, 3));
  });
});

describe("empty groups and spare centroids", () => {
  it("an empty centroid jumps to the point furthest from any centroid", () => {
    const points = [p(0, 0), p(1, 0), p(5, 0)];
    // Everyone joins the first. Its mean is (2, 0), so (5, 0) is furthest away.
    const s = stepMany(points, begin(points, [p(1, 0), p(50, 50)]), 2);
    expect(s.rescued).toEqual([1]);
    expect(s.centroids).toEqual([p(2, 0), p(5, 0)]);
    const end = stepMany(points, s, 20);
    expect(end.done).toBe(true);
    expect(end.labels).toEqual([0, 0, 1]);
    expect(end.inertia).toBeCloseTo(0.5, 12);
  });
  it("two empty centroids go to different points", () => {
    const points = [p(0, 0), p(1, 0), p(5, 0), p(0, 7)];
    const { centroids, rescued } = moveCentroids(points, [p(0, 0), p(90, 90), p(91, 91)], [0, 0, 0, 0]);
    expect(rescued).toEqual([1, 2]);
    expect(distance2(centroids[1], centroids[2])).toBeGreaterThan(1);
  });
  it("copes with more centroids than distinct points", () => {
    const points = [p(0.2, 0.2), p(0.2, 0.2), p(-0.5, 0)];
    for (const how of ["random", "plusplus"] as const)
      for (let seed = 1; seed < 20; seed++) {
        const s = stepMany(points, start(points, 6, how, seed), 50);
        expect(s.done).toBe(true);
        expect(s.inertia).toBeCloseTo(0, 12);
        expect(s.centroids).toHaveLength(6);
      }
  });
  it("does nothing without points", () => {
    const s = start([], 3, "plusplus", 1);
    expect(step([], s)).toBe(s);
    expect(elbow([])).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("k-means++", () => {
  it("starts on data points and never picks the same spot twice while others are left", () => {
    const { points } = makeCloud("even", 30, 1);
    for (let seed = 1; seed < 30; seed++) {
      const c = chooseStart(points, 6, "plusplus", createRng(seed));
      expect(new Set(c.map((q) => `${q.x},${q.y}`)).size).toBe(6);
      expect(c.every((q) => points.includes(q))).toBe(true);
    }
  });
  it("picks in proportion to squared distance", () => {
    // From (0,0) the others have squared distances 1 and 9, so the far one wins 9 times in 10.
    const points = [p(0, 0), p(1, 0), p(3, 0)];
    let first = 0;
    let far = 0;
    for (let seed = 0; seed < 6000; seed++) {
      const [a, b] = chooseStart(points, 2, "plusplus", createRng(seed));
      if (a !== points[0]) continue;
      first++;
      if (b === points[2]) far++;
    }
    expect(far / first).toBeGreaterThan(0.87);
    expect(far / first).toBeLessThan(0.93);
  });
});

describe("choosing k", () => {
  it("the lowest inertia never rises with k, and k = 1 is the spread around the mean", () => {
    for (const id of ids) {
      const { points } = makeCloud(id, 60, 4);
      const e = elbow(points);
      for (let k = 1; k < MAX_K; k++) expect(e[k]).toBeLessThanOrEqual(e[k - 1] + 1e-9);
      const m = p(points.reduce((s, q) => s + q.x, 0) / 60, points.reduce((s, q) => s + q.y, 0) / 60);
      expect(e[0]).toBeCloseTo(points.reduce((s, q) => s + distance2(q, m), 0), 9);
    }
  });
});

describe("comparing with the real groups", () => {
  it("counts the most common kind in each group and skips unlabelled points", () => {
    expect(matchShare([0, 0, 0, 1, 1, NONE], [2, 2, 1, 1, NONE, 1])).toBe(3 / 4);
    expect(matchShare([], [])).toBe(0);
  });
});

describe("what the lesson promises", () => {
  const { points, kinds } = makeCloud("clear", 120, 1);
  const best = elbow(points)[3];
  const finish = (how: "random" | "plusplus", seed: number) => stepMany(points, start(points, 4, how, seed), 400);
  it("seed 1 gets stuck, seed 4 finds the four islands", () => {
    expect(finish("random", 1).inertia).toBeGreaterThan(best * 4);
    expect(finish("random", 4).inertia).toBeCloseTo(best, 9);
    expect(matchShare(finish("random", 4).labels, kinds)).toBe(1);
  });
  it("k-means++ finds the best grouping about 95 times in 100, random starts about 65", () => {
    const rate = (how: "random" | "plusplus") =>
      Array.from({ length: 1000 }, (_, i) => finish(how, i + 1).inertia!).filter((v) => v <= best * 1.01).length / 1000;
    expect(rate("random")).toBeCloseTo(0.65, 1);
    expect(rate("plusplus")).toBeCloseTo(0.95, 1);
  });
  it("the elbow sits at the real number of islands", () => {
    const e = elbow(points);
    expect(e[2] - e[3]).toBeGreaterThan(15 * (e[3] - e[4]));
  });
  it("the true moons have a higher inertia than the answer k-means prefers", () => {
    const moons = makeCloud("moons", 120, 1);
    const { centroids } = moveCentroids(moons.points, [p(0, 0), p(0, 0)], moons.kinds);
    const truth = inertiaOf(moons.points, centroids, moons.kinds);
    expect(elbow(moons.points)[1]).toBeLessThan(truth);
    expect(matchShare(solve(moons.points, centroids).labels, moons.kinds)).toBeLessThan(0.85);
  });
});

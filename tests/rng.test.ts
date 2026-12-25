import { describe, expect, it } from "vitest";
import { argmax, softmax } from "@/lib/ml/math";
import { createRng } from "@/lib/ml/rng";

describe("seeded random numbers", () => {
  it("replays the same numbers from the same seed", () => {
    const [a, b] = [createRng(42), createRng(42)];
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it("differs between seeds", () => expect(createRng(1).next()).not.toBe(createRng(2).next()));
  it("carries on from a saved state", () => {
    const a = createRng(7);
    a.next();
    const b = createRng(a.state());
    expect(b.next()).toBe(a.next());
  });
  it("stays in range with a sensible mean and spread", () => {
    const r = createRng(5);
    const u = Array.from({ length: 20000 }, () => r.next());
    expect(Math.min(...u)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...u)).toBeLessThan(1);
    expect(u.reduce((s, x) => s + x) / u.length).toBeCloseTo(0.5, 1);
    const n = Array.from({ length: 20000 }, () => r.normal(2, 3));
    const m = n.reduce((s, x) => s + x) / n.length;
    expect(Math.abs(m - 2)).toBeLessThan(0.1);
    expect(Math.abs(Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / n.length) - 3)).toBeLessThan(0.1);
  });
  it("shuffles without losing anything or touching the original", () => {
    const items = [1, 2, 3, 4, 5, 6];
    expect(createRng(1).shuffle(items).sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("softmax", () => {
  it("matches a hand-worked case and sums to 1", () => {
    const p = softmax([0, Math.log(3)]);
    expect(p[0]).toBeCloseTo(0.25, 12);
    expect(p[1]).toBeCloseTo(0.75, 12);
  });
  it("survives huge and masked scores", () => {
    expect(softmax([1000, 1000])).toEqual([0.5, 0.5]);
    expect(softmax([5, -Infinity])).toEqual([1, 0]);
    expect(softmax([-Infinity, -Infinity])).toEqual([0, 0]);
  });
  it("finds the largest", () => expect(argmax([1, 9, 3])).toBe(1));
});

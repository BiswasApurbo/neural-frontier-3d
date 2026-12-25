import { expect, it } from "vitest";
import { contour } from "@/lib/ml/contour";

it("cuts a slope exactly where it crosses the level", () => {
  // Values rise from 0 to 1 from left to right in a single cell.
  expect(contour([0, 1, 0, 1], 1, 1, 0.25)).toEqual([[0.25, 0, 0.25, 1]]);
});
it("finds nothing when no value crosses", () => {
  expect(contour([1, 1, 1, 1], 1, 1, 0.5)).toEqual([]);
});
it("traces a circle at the right radius", () => {
  const n = 40;
  const v: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.push(Math.hypot(i - 20, j - 20));
  const s = contour(v, n, n, 10);
  expect(s.length).toBeGreaterThan(40);
  for (const [x1, y1] of s) expect(Math.hypot(x1 - 20, y1 - 20)).toBeCloseTo(10, 1);
});

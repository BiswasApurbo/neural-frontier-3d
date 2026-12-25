import { describe, expect, it } from "vitest";
import { parseShared, shareHash } from "@/lib/state/hooks";
import { DEFAULT_STATE, moduleFraction, parseState } from "@/lib/state/store";

describe("saved progress", () => {
  it("falls back to an empty record for missing or broken data", () => {
    for (const raw of [null, "", "{", "[]", "7", "null"]) expect(parseState(raw)).toEqual(DEFAULT_STATE);
  });
  it("keeps good fields and drops bad ones", () => {
    const s = parseState(
      JSON.stringify({
        modules: { a: { steps: ["x", "x", 3], quizBest: 9, quizTotal: 5 }, b: "nope" },
        achievements: { first: 12, bad: "x" },
        settings: { quality: "ultra", motion: "reduce", showFps: 1 },
      }),
    );
    expect(s.modules).toEqual({ a: { steps: ["x"], goals: [], quizBest: 5, quizTotal: 5, quizAttempts: 0 } });
    expect(s.achievements).toEqual({ first: 12 });
    expect(s.settings).toEqual({ quality: "auto", motion: "reduce", showFps: false });
  });
  it("weighs lesson steps at 60% and the quiz at 40%", () => {
    const m = { steps: ["a", "b", "c"], goals: [], quizBest: 2, quizTotal: 4, quizAttempts: 1 };
    expect(moduleFraction(m, 6)).toBeCloseTo(0.5, 12);
    expect(moduleFraction(undefined, 6)).toBe(0);
  });
});

describe("shared setups", () => {
  const base = { land: "bowl", lr: 0.1, on: false };
  it("survives a round trip", () => {
    const c = { land: "ravine", lr: 0.35, on: true };
    expect(parseShared(shareHash(c), base, () => true)).toEqual(c);
  });
  it("ignores unknown keys and refuses invalid values", () => {
    expect(parseShared("#evil=1", base, () => true)).toBeNull();
    expect(parseShared("#lr=abc", base, () => true)).toBeNull();
    expect(parseShared("#lr=99", base, (c) => c.lr < 3)).toBeNull();
  });
});

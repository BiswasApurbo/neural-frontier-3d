import { expect, it } from "vitest";
import { achievements } from "@/content/achievements";
import { modules } from "@/content/modules";
import type { AppState, ModuleProgress } from "@/lib/state/store";

const ids = (m: AppState["modules"]) => achievements.filter((a) => a.earned(m)).map((a) => a.id);
const full = (over: Partial<ModuleProgress> = {}): ModuleProgress => ({
  steps: ["1", "2", "3", "4", "5", "6"], goals: ["1", "2", "3"], quizBest: 5, quizTotal: 5, quizAttempts: 2, ...over,
});

it("awards nothing to a newcomer or for unknown places", () => {
  expect(ids({})).toEqual([]);
  expect(ids({ atlantis: full() })).toEqual([]);
});
it("awards everything for a finished book", () => {
  const m = Object.fromEntries(modules.map((x) => [x.slug, full()]));
  m["gradient-descent"] = full({ goals: ["diverge"] });
  expect(ids(m)).toHaveLength(achievements.length);
});
it("does not call an untaken quiz perfect", () => {
  expect(ids({ attention: full({ quizBest: 0, quizTotal: 0, quizAttempts: 0 }) })).not.toContain("perfect");
});
it("has unique ids", () => expect(new Set(achievements.map((a) => a.id)).size).toBe(achievements.length));

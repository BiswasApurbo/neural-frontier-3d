import { describe, expect, it } from "vitest";
import {
  adapt, bestActions, bestValue, chooseAction, editMaze, epsilonAt, greedyPath, learnMany, mazeText, mazes, moveFrom, newLearner,
  parseMaze, qUpdate, react, shortestPath, smoothed, startTest, stepLimit, successRate, testMany, testScore,
  COLUMNS, ROWS, type AgentConfig, type Learner, type Maze,
} from "@/lib/ml/qlearning";
import { createRng } from "@/lib/ml/rng";

const cfg: AgentConfig = { alpha: 0.5, gamma: 0.9, epsilon: 0.2, decay: false, stepCost: 0.1, slip: 0 };
const maze = (...rows: string[]): Maze => parseMaze(rows)!;
/** One move by an agent that always takes the best action in `q`. */
const greedyStep = (m: Maze, q: number[]): Learner =>
  learnMany(m, { ...newLearner(m, 1), q }, { ...cfg, epsilon: 0 }, 1);

describe("the learning rule", () => {
  it("matches values worked out by hand", () => {
    // 2 + 0.5 * (1 + 0.9 * 4 - 2) = 3.3
    expect(qUpdate(2, 0.5, 1, 0.9, 4)).toBeCloseTo(3.3, 12);
    expect(qUpdate(2, 0, 1, 0.9, 4)).toBe(2);
    expect(qUpdate(2, 1, 1, 0.9, 4)).toBeCloseTo(4.6, 12);
  });
  it("uses the best value of the next place", () => {
    const m = maze("S..G");
    const q = new Array(16).fill(0);
    q[1] = 1; // Start, right.
    q[4 + 1] = 5; // Next cell, right.
    q[4 + 3] = 2;
    const s = greedyStep(m, q);
    // 1 + 0.5 * (-0.1 + 0.9 * 5 - 1) = 2.7
    expect(s.q[1]).toBeCloseTo(2.7, 12);
    expect(s.last).toMatchObject({ from: 0, to: 1, action: 1, next: 5, before: 1 });
    expect(s.q.filter((v, i) => v !== q[i])).toHaveLength(1);
  });
  it("adds no future value after a final move, whatever is stored there", () => {
    for (const [symbol, prize] of [["G", 10], ["g", 2], ["x", -10]] as const) {
      const m = maze(`S${symbol}`);
      const q = [0, 1, 0, 0, 99, 99, 99, 99];
      const s = greedyStep(m, q);
      // 1 + 0.5 * (prize - 0.1 + 0 - 1)
      expect(s.q[1]).toBeCloseTo(1 + 0.5 * (prize - 0.1 - 1), 12);
      expect(s.last!.next).toBe(0);
      expect(s.episode).toBe(1);
      expect(s.at).toBe(m.start);
      expect(s.history[0]).toMatchObject({ steps: 1, outcome: m.cells[1] });
    }
  });
});

describe("moving", () => {
  const m = maze(".w.", ".S.", "...");
  it("stops at walls and at the outer edge, and still pays for the step", () => {
    expect(moveFrom(m, 4, 0)).toBe(4);
    expect(moveFrom(m, 0, 0)).toBe(0);
    expect(moveFrom(m, 0, 3)).toBe(0);
    expect(moveFrom(m, 3, 3)).toBe(3);
    expect(moveFrom(m, 5, 1)).toBe(5);
    expect([0, 1, 2, 3].map((a) => moveFrom(m, 4, a))).toEqual([4, 5, 7, 3]);
    expect(react(m, 4, 0, cfg, createRng(1))).toEqual({ to: 4, slipped: false, reward: -0.1, done: false });
  });
  it("slides to either side, about as often as asked, and never backwards", () => {
    const rng = createRng(2);
    const open = maze("...", ".S.", "...");
    const seen = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) seen[react(open, 4, 1, { ...cfg, slip: 0.3 }, rng).to]++;
    expect(seen[5] / 6000).toBeCloseTo(0.7, 1);
    expect(seen[1] / 6000).toBeCloseTo(0.15, 1);
    expect(seen[7] / 6000).toBeCloseTo(0.15, 1);
    expect(seen[3]).toBe(0);
  });
});

describe("choosing", () => {
  const q = [0, 3, 1, 3];
  const count = (epsilon: number, values = q) => {
    const rng = createRng(5);
    const n = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) n[chooseAction(values, 0, epsilon, rng).action]++;
    return n;
  };
  it("with epsilon 0 only takes best actions, and draws lots between ties", () => {
    const n = count(0);
    expect(n[0] + n[2]).toBe(0);
    expect(n[1] / 4000).toBeCloseTo(0.5, 1);
  });
  it("with epsilon 1 ignores the values", () => {
    for (const c of count(1)) expect(c / 4000).toBeCloseTo(0.25, 1);
  });
  it("tries every direction when nothing is known", () => {
    for (const c of count(0, [0, 0, 0, 0])) expect(c).toBeGreaterThan(800);
    expect(bestActions([0, 0, 0, 0], 0)).toEqual([0, 1, 2, 3]);
  });
  it("lowers epsilon with each episode when asked to", () => {
    const c = { ...cfg, epsilon: 0.5, decay: true };
    expect(epsilonAt(c, 0)).toBe(0.5);
    expect(epsilonAt(c, 100)).toBeCloseTo(0.5 * 0.99 ** 100, 12);
    expect(epsilonAt(c, 5000)).toBe(0.02);
    expect(epsilonAt({ ...c, epsilon: 0 }, 5000)).toBe(0);
    expect(epsilonAt(cfg, 5000)).toBe(0.2);
  });
});

describe("mazes", () => {
  it("reads and writes them as text", () => {
    const m = maze("S.w", "xgG");
    expect(m.cells).toEqual(["floor", "floor", "wall", "trap", "small", "goal"]);
    expect(mazeText(m)).toBe("S.wxgG");
    expect(parseMaze(["S.", "..."])).toBeNull();
    expect(parseMaze(["SS"])).toBeNull();
    expect(parseMaze(["S?"])).toBeNull();
    expect(parseMaze([])).toBeNull();
  });
  it("finds the shortest safe route", () => {
    expect(shortestPath(maze("SxG", "..."))).toEqual([0, 3, 4, 5, 2]);
    expect(shortestPath(maze("SwG", ".w."))).toBeNull();
    expect(shortestPath(maze("S.."))).toBeNull();
  });
  for (const [id, { maze: m }] of Object.entries(mazes))
    it(`${id}: fits the board and can be solved`, () => {
      expect([m.columns, m.rows]).toEqual([COLUMNS, ROWS]);
      expect(shortestPath(m)).not.toBeNull();
    });
});

describe("learning", () => {
  for (const [id, { maze: m }] of Object.entries(mazes))
    it(`${id}: ends on a route as short as breadth-first search finds`, () => {
      const s = learnMany(m, newLearner(m, 3), { ...cfg, gamma: 0.95, epsilon: id === "treasures" ? 0.7 : 0.3 }, 40_000);
      const path = greedyPath(m, s.q);
      expect(path.end).toBe("goal");
      expect(path.cells.length).toBe(shortestPath(m)!.length);
      expect(testScore(m, s.q, cfg, 20, 1)).toBe(20);
    });
  it("reaches the exact values of a corridor", () => {
    const m = maze("S..G");
    const s = learnMany(m, newLearner(m, 1), { ...cfg, epsilon: 0.5 }, 5000);
    const [c, b, a] = [9.9, -0.1 + 0.9 * 9.9, -0.1 + 0.9 * (-0.1 + 0.9 * 9.9)];
    expect(bestValue(s.q, 2)).toBeCloseTo(c, 6);
    expect(bestValue(s.q, 1)).toBeCloseTo(b, 6);
    expect(bestValue(s.q, 0)).toBeCloseTo(a, 6);
  });
  it("prefers the small treasure when the future counts for little", () => {
    const m = mazes.treasures.maze;
    const end = (gamma: number) => greedyPath(m, learnMany(m, newLearner(m, 3), { ...cfg, gamma, epsilon: 0.7 }, 40_000).q).end;
    expect(end(0.4)).toBe("small");
    expect(end(0.95)).toBe("goal");
  });
  it("cuts an endless episode off, and carries on", () => {
    const m = maze("S.w", "..w", "wwG");
    const s = learnMany(m, newLearner(m, 1), cfg, stepLimit(m) * 3);
    expect(s.history).toHaveLength(3);
    expect(s.history.every((e) => e.outcome === "timeout" && e.steps === stepLimit(m))).toBe(true);
    expect(s.q.every(Number.isFinite)).toBe(true);
    expect(["loop", "unknown"]).toContain(greedyPath(m, s.q).end);
  });
  it("stays finite at extreme settings", () => {
    const s = learnMany(mazes.cliff.maze, newLearner(mazes.cliff.maze, 1), { alpha: 1, gamma: 1, epsilon: 1, decay: false, stepCost: 1, slip: 1 }, 20_000);
    expect(s.q.every(Number.isFinite)).toBe(true);
    expect(Math.min(...s.q)).toBeGreaterThan(-1000);
  });
});

describe("charts and test runs", () => {
  const e = (number: number, outcome: "goal" | "trap", steps = number) => ({ number, steps, reward: 0, outcome });
  it("counts successes over a sliding window", () => {
    const rate = successRate([e(1, "goal"), e(2, "trap"), e(3, "trap"), e(4, "goal")], 2);
    expect(rate.map((p) => p.y)).toEqual([1, 0.5, 0, 0.5]);
    expect(smoothed([e(1, "goal"), e(2, "goal"), e(3, "goal")], (x) => x.steps, 2).map((p) => p.y)).toEqual([1, 1.5, 2.5]);
  });
  it("a test run never learns and ends by itself", () => {
    const m = mazes.first.maze;
    const s = learnMany(m, newLearner(m, 1), cfg, 10_000);
    const q = s.q.slice();
    const run = testMany(m, s.q, startTest(m, 1), cfg, 9999);
    expect(run.outcome).toBe("goal");
    expect(run.path.length).toBe(shortestPath(m)!.length);
    expect(s.q).toEqual(q);
    const lost = maze("S.");
    expect(testMany(lost, newLearner(lost, 1).q, startTest(lost, 1), cfg, 9999).outcome).toBe("timeout");
  });
});

describe("editing a maze", () => {
  const m = mazes.first.maze;
  it("protects the start and ignores impossible edits", () => {
    expect(editMaze(m, m.start, "wall")).toBe(m);
    expect(editMaze(m, -1, "wall")).toBe(m);
    expect(editMaze(m, 999, "wall")).toBe(m);
    expect(editMaze(m, m.cells.indexOf("wall"), "start")).toBe(m);
    expect(editMaze(m, 0, "start").start).toBe(0);
    expect(editMaze(m, 0, "trap").cells[0]).toBe("trap");
  });
  it("keeps the memory, clears changed cells and rescues a buried agent", () => {
    const s = { ...learnMany(m, newLearner(m, 1), cfg, 3000), at: 0, steps: 5 };
    const next = editMaze(m, 0, "wall");
    const a = adapt(m, next, s);
    expect(a.at).toBe(m.start);
    expect(a.steps).toBe(0);
    expect(a.q.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(a.q.slice(4)).toEqual(s.q.slice(4));
    const elsewhere = adapt(m, editMaze(m, 1, "wall"), s);
    expect([elsewhere.at, elsewhere.steps]).toEqual([0, 5]);
  });
  it("learns a way round a new wall", () => {
    let s = learnMany(m, newLearner(m, 1), cfg, 20_000);
    const blocked = greedyPath(m, s.q).cells[6];
    const next = editMaze(m, blocked, "wall");
    expect(shortestPath(next)).not.toBeNull();
    s = learnMany(next, adapt(m, next, s), cfg, 40_000);
    expect(greedyPath(next, s.q).cells.length).toBe(shortestPath(next)!.length);
  });
});

describe("determinism", () => {
  const m = mazes.cliff.maze;
  it("replays from the seed, in one batch or many, without touching its input", () => {
    const c = { ...cfg, slip: 0.2, decay: true };
    const start = newLearner(m, 8);
    const copy = structuredClone(start);
    const once = learnMany(m, start, c, 900);
    expect(learnMany(m, learnMany(m, start, c, 377), c, 523)).toEqual(once);
    expect(start).toEqual(copy);
    expect(learnMany(m, newLearner(m, 9), c, 900).q).not.toEqual(once.q);
  });
});

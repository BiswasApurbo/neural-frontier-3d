/** Tabular Q-learning on a grid maze. */
import { createRng, type Rng } from "./rng";

export type Cell = "floor" | "wall" | "trap" | "goal" | "small";

export interface Maze {
  columns: number;
  rows: number;
  /** Row by row. */
  cells: readonly Cell[];
  start: number;
}

/** Up, right, down, left. Up is towards row 0. */
export const ACTIONS = ["Up", "Right", "Down", "Left"] as const;
export const MOVES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export const REWARD = { goal: 10, small: 2, trap: -10 } as const;

const SYMBOLS: Record<string, Cell> = { ".": "floor", w: "wall", x: "trap", G: "goal", g: "small" };

/** Reads rows such as "S..w.G". S is the start. Returns null if anything is off. */
export function parseMaze(rows: readonly string[]): Maze | null {
  const columns = rows[0]?.length ?? 0;
  const text = rows.join("");
  if (!columns || rows.some((r) => r.length !== columns) || text.split("S").length !== 2) return null;
  const cells = [...text].map((c) => (c === "S" ? "floor" : SYMBOLS[c]));
  if (cells.some((c) => !c)) return null;
  return { columns, rows: rows.length, cells, start: text.indexOf("S") };
}

export function mazeText(m: Maze): string {
  const names = Object.entries(SYMBOLS);
  return m.cells.map((c, i) => (i === m.start ? "S" : names.find(([, cell]) => cell === c)![0])).join("");
}

export const isTerminal = (c: Cell) => c === "goal" || c === "small" || c === "trap";

/** Where a move ends. Walls and the outer edge stop it, so the agent stays put. */
export function moveFrom(m: Maze, at: number, action: number): number {
  const x = (at % m.columns) + MOVES[action][0];
  const y = Math.floor(at / m.columns) + MOVES[action][1];
  if (x < 0 || y < 0 || x >= m.columns || y >= m.rows) return at;
  const to = y * m.columns + x;
  return m.cells[to] === "wall" ? at : to;
}

/** Breadth-first search: a shortest safe route from the start to a cell of this kind, or null. */
export function shortestPath(m: Maze, to: Cell = "goal"): number[] | null {
  const from = new Map<number, number>([[m.start, -1]]);
  const queue = [m.start];
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head];
    if (m.cells[at] === to) {
      const path = [];
      for (let c = at; c !== -1; c = from.get(c)!) path.unshift(c);
      return path;
    }
    if (isTerminal(m.cells[at])) continue;
    for (let a = 0; a < 4; a++) {
      const next = moveFrom(m, at, a);
      if (!from.has(next)) {
        from.set(next, at);
        queue.push(next);
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- learning

export interface AgentConfig {
  /** Learning rate: how far an estimate moves towards new evidence. */
  alpha: number;
  /** Discount: what a reward is worth one step later. */
  gamma: number;
  /** Share of moves made at random. */
  epsilon: number;
  /** Explore less as episodes pass. */
  decay: boolean;
  /** Taken from the reward on every move. */
  stepCost: number;
  /** Chance that a move slides sideways instead. */
  slip: number;
}

export type Outcome = "goal" | "small" | "trap" | "timeout";

export interface Episode {
  number: number;
  steps: number;
  reward: number;
  outcome: Outcome;
}

/** Everything about the latest move, so the update can be shown with its real numbers. */
export interface Move {
  from: number;
  action: number;
  explored: boolean;
  slipped: boolean;
  to: number;
  reward: number;
  /** Best value at the new place, or 0 after a final move. */
  next: number;
  before: number;
  after: number;
}

export interface Learner {
  /** Four values per cell: q[cell * 4 + action]. */
  q: readonly number[];
  at: number;
  steps: number;
  reward: number;
  /** Finished episodes. */
  episode: number;
  totalSteps: number;
  history: readonly Episode[];
  last: Move | null;
  rng: number;
}

const MAX_HISTORY = 1500;

/** An episode is cut off after this many moves, so a lost agent gets another try. */
export const stepLimit = (m: Maze) => m.cells.length * 4;

export const newLearner = (m: Maze, seed: number): Learner => ({
  q: new Array<number>(m.cells.length * 4).fill(0),
  at: m.start,
  steps: 0,
  reward: 0,
  episode: 0,
  totalSteps: 0,
  history: [],
  last: null,
  rng: seed >>> 0,
});

export const bestValue = (q: ArrayLike<number>, cell: number) =>
  Math.max(q[cell * 4], q[cell * 4 + 1], q[cell * 4 + 2], q[cell * 4 + 3]);

/** Every action that shares the highest value. */
export function bestActions(q: ArrayLike<number>, cell: number): number[] {
  const best = bestValue(q, cell);
  return [0, 1, 2, 3].filter((a) => q[cell * 4 + a] === best);
}

/** Random with chance epsilon, otherwise the best known action. Ties are drawn by lot. */
export function chooseAction(q: ArrayLike<number>, cell: number, epsilon: number, rng: Rng): { action: number; explored: boolean } {
  if (rng.next() < epsilon) return { action: rng.int(4), explored: true };
  const best = bestActions(q, cell);
  return { action: best[rng.int(best.length)], explored: false };
}

/** The learning rule. `next` must be 0 when the move ended the episode. */
export const qUpdate = (old: number, alpha: number, reward: number, gamma: number, next: number) =>
  old + alpha * (reward + gamma * next - old);

export const epsilonAt = (cfg: AgentConfig, episode: number) =>
  cfg.decay ? Math.max(Math.min(0.02, cfg.epsilon), cfg.epsilon * 0.99 ** episode) : cfg.epsilon;

/** What the world does with a move. On a slippery floor it may go to either side instead. */
export function react(m: Maze, at: number, action: number, cfg: Pick<AgentConfig, "slip" | "stepCost">, rng: Rng) {
  const slipped = cfg.slip > 0 && rng.next() < cfg.slip;
  const real = slipped ? (action + (rng.next() < 0.5 ? 1 : 3)) % 4 : action;
  const to = moveFrom(m, at, real);
  const cell = m.cells[to];
  const prize = cell === "goal" || cell === "small" || cell === "trap" ? REWARD[cell] : 0;
  return { to, slipped, reward: prize - cfg.stepCost, done: isTerminal(cell) };
}

/** Makes `count` moves, learning from each one. Never changes its input. */
export function learnMany(m: Maze, state: Learner, cfg: AgentConfig, count: number): Learner {
  const q = state.q.slice();
  const rng = createRng(state.rng);
  let { at, steps, reward, episode, totalSteps, last } = state;
  const finished: Episode[] = [];
  const limit = stepLimit(m);
  for (let n = 0; n < count; n++) {
    const { action, explored } = chooseAction(q, at, epsilonAt(cfg, episode), rng);
    const r = react(m, at, action, cfg, rng);
    // Nothing follows a final move, so there is no future value to add.
    const next = r.done ? 0 : bestValue(q, r.to);
    const i = at * 4 + action;
    const before = q[i];
    q[i] = qUpdate(before, cfg.alpha, r.reward, cfg.gamma, next);
    last = { from: at, action, explored, slipped: r.slipped, to: r.to, reward: r.reward, next, before, after: q[i] };
    at = r.to;
    steps++;
    totalSteps++;
    reward += r.reward;
    if (r.done || steps >= limit) {
      episode++;
      finished.push({ number: episode, steps, reward, outcome: r.done ? (m.cells[at] as Outcome) : "timeout" });
      at = m.start;
      steps = 0;
      reward = 0;
    }
  }
  const history = finished.length ? [...state.history, ...finished].slice(-MAX_HISTORY) : state.history;
  return { q, at, steps, reward, episode, totalSteps, history, last, rng: rng.state() };
}

// ---------------------------------------------------------------- looking at what was learned

export interface GreedyPath {
  cells: number[];
  /** "loop" means it goes round in circles, "unknown" that it reaches a place it knows nothing about. */
  end: Outcome | "loop" | "unknown";
}

/** Follows the best known action from the start, with no exploring and no slipping. */
export function greedyPath(m: Maze, q: ArrayLike<number>): GreedyPath {
  const cells = [m.start];
  const seen = new Set(cells);
  for (let at = m.start; ; ) {
    const best = bestActions(q, at);
    if (best.length === 4) return { cells, end: "unknown" };
    at = moveFrom(m, at, best[0]);
    if (seen.has(at)) return { cells, end: "loop" };
    seen.add(at);
    cells.push(at);
    const cell = m.cells[at];
    if (isTerminal(cell)) return { cells, end: cell as Outcome };
  }
}

/** Share of the last `window` episodes, at every episode, that ended at the big treasure. */
export function successRate(history: readonly Episode[], window = 50): { x: number; y: number }[] {
  let hits = 0;
  return history.map((e, i) => {
    if (e.outcome === "goal") hits++;
    if (i >= window && history[i - window].outcome === "goal") hits--;
    return { x: e.number, y: hits / Math.min(i + 1, window) };
  });
}

/** Mean of the last `window` values, at every episode. */
export function smoothed(history: readonly Episode[], value: (e: Episode) => number, window = 20): { x: number; y: number }[] {
  let sum = 0;
  return history.map((e, i) => {
    sum += value(e);
    if (i >= window) sum -= value(history[i - window]);
    return { x: e.number, y: sum / Math.min(i + 1, window) };
  });
}

// ---------------------------------------------------------------- test runs

/** One episode with exploring and learning both switched off. */
export interface TestRun {
  at: number;
  path: readonly number[];
  reward: number;
  rng: number;
  outcome: Outcome | null;
}

export const startTest = (m: Maze, seed: number): TestRun => ({ at: m.start, path: [m.start], reward: 0, rng: seed >>> 0, outcome: null });

export function testMany(m: Maze, q: ArrayLike<number>, t: TestRun, cfg: AgentConfig, count: number): TestRun {
  let { at, path, reward, outcome } = t;
  const rng = createRng(t.rng);
  for (let n = 0; n < count && !outcome; n++) {
    const { action } = chooseAction(q, at, 0, rng);
    const r = react(m, at, action, cfg, rng);
    at = r.to;
    reward += r.reward;
    path = [...path, at];
    if (r.done) outcome = m.cells[at] as Outcome;
    else if (path.length > stepLimit(m)) outcome = "timeout";
  }
  return { at, path, reward, rng: rng.state(), outcome };
}

/** How many of `episodes` test runs reach the big treasure. */
export function testScore(m: Maze, q: ArrayLike<number>, cfg: AgentConfig, episodes: number, seed: number): number {
  let wins = 0;
  let rng = seed;
  for (let i = 0; i < episodes; i++) {
    const run = testMany(m, q, startTest(m, rng), cfg, stepLimit(m) + 1);
    if (run.outcome === "goal") wins++;
    rng = run.rng;
  }
  return wins;
}

// ---------------------------------------------------------------- editing the maze

export type Tool = Cell | "start";

export function editMaze(m: Maze, cell: number, tool: Tool): Maze {
  if (!Number.isInteger(cell) || cell < 0 || cell >= m.cells.length) return m;
  if (tool === "start") return m.cells[cell] === "floor" && cell !== m.start ? { ...m, start: cell } : m;
  if (cell === m.start || m.cells[cell] === tool) return m;
  return { ...m, cells: m.cells.map((c, i) => (i === cell ? tool : c)) };
}

/**
 * Carries a learner into an edited maze. It keeps its memory, except for cells
 * that changed kind, and starts a new episode if it can no longer stand where it is.
 */
export function adapt(before: Maze, after: Maze, s: Learner): Learner {
  const q = s.q.map((v, i) => (before.cells[i >> 2] === after.cells[i >> 2] ? v : 0));
  const stranded = after.cells[s.at] !== "floor" || before.start !== after.start;
  return { ...s, q, last: null, ...(stranded ? { at: after.start, steps: 0, reward: 0 } : {}) };
}

// ---------------------------------------------------------------- mazes

export type MazeId = "first" | "halls" | "treasures" | "cliff";

export const COLUMNS = 10;
export const ROWS = 7;

const build = (...rows: string[]) => parseMaze(rows)!;

export const mazes: Record<MazeId, { name: string; about: string; maze: Maze }> = {
  first: {
    name: "First maze",
    about: "A few walls and one trap. A good place to start.",
    maze: build(
      "..........",
      ".www..ww..",
      ".w.....w.G",
      ".w.ww..w..",
      "...w...ww.",
      ".S.w.x....",
      "..........",
    ),
  },
  halls: {
    name: "Winding halls",
    about: "One long way round. The reward is far from the start.",
    maze: build(
      "S..w......",
      "ww.w.wwww.",
      "...w.w....",
      ".www.w.www",
      ".....w...G",
      ".wwwwwww..",
      "..........",
    ),
  },
  treasures: {
    name: "Two treasures",
    about: "A small treasure close by and a big one twice as far. Patience decides.",
    maze: build(
      "..........",
      ".ww....ww.",
      ".w......w.",
      "g..S.....G",
      ".w......w.",
      ".ww....ww.",
      "..........",
    ),
  },
  cliff: {
    name: "Cliff edge",
    about: "The short way runs right along a drop. One slip ends the run.",
    maze: build(
      "..........",
      "..........",
      "..........",
      "..........",
      "S........G",
      ".xxxxxxxx.",
      ".xxxxxxxx.",
    ),
  },
};

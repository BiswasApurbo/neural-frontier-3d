"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import {
  ACTIONS,
  COLUMNS,
  MOVES,
  REWARD,
  ROWS,
  adapt,
  bestValue,
  editMaze,
  epsilonAt,
  greedyPath,
  learnMany,
  mazeText,
  mazes,
  newLearner,
  parseMaze,
  shortestPath,
  smoothed,
  startTest,
  stepLimit,
  successRate,
  testMany,
  testScore,
  type AgentConfig,
  type Learner,
  type Maze,
  type MazeId,
  type TestRun,
  type Tool,
} from "@/lib/ml/qlearning";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawMaze, tapMaze } from "./draw";
import { quiz } from "./quiz";
import { createMaze } from "./scene";
import type { MazeState } from "./world";

const MAZES = Object.entries(mazes).map(([value, m]) => ({ value: value as MazeId, label: m.name }));
const TOOLS: { value: Tool; label: string }[] = [
  { value: "wall", label: "Wall" },
  { value: "floor", label: "Floor" },
  { value: "trap", label: `Trap −${-REWARD.trap}` },
  { value: "goal", label: `Big treasure +${REWARD.goal}` },
  { value: "small", label: `Small treasure +${REWARD.small}` },
  { value: "start", label: "Start" },
];
const SPEEDS = [
  { value: 4, label: "Watch" },
  { value: 20, label: "Walk" },
  { value: 120, label: "Run" },
  { value: 600, label: "Race" },
];
const TEST_SPEED = 7;
const TEST_RUNS = 100;
const SIGNS = ["↑", "→", "↓", "←"];
const camera = {
  position: [-2.8, 9, 10.6] as [number, number, number],
  target: [-0.1, -0.85, 0.35] as [number, number, number],
  minDistance: 4,
  maxDistance: 26,
  fitAspect: 1.5,
};

const BASE: AgentConfig = { alpha: 0.5, gamma: 0.95, epsilon: 0.2, decay: false, stepCost: 0.1, slip: 0 };

interface Sim {
  /** Null once the maze was edited. */
  preset: MazeId | null;
  maze: Maze;
  seed: number;
  learner: Learner;
  test: TestRun | null;
  /** How many of 100 further test runs reached the big treasure. */
  score: number;
  /** A wall was put on the best known route, and this many episodes had passed by then. */
  blockedAt: number | null;
}
const build = (maze: Maze, seed: number, preset: MazeId | null = null): Sim => ({
  preset, maze, seed, learner: newLearner(maze, seed), test: null, score: 0, blockedAt: null,
});

const num = (v: number, digits = 2) => v.toFixed(digits).replace("-", "−");
const tile = (cell: number) => `row ${Math.floor(cell / COLUMNS) + 1}, column ${(cell % COLUMNS) + 1}`;
const rowsOf = (text: string) => Array.from({ length: ROWS }, (_, r) => text.slice(r * COLUMNS, (r + 1) * COLUMNS));

export function ReinforcementLearning() {
  const [cfg, setCfg] = useState<AgentConfig>(BASE);
  const [sim, setSim] = useState<Sim>(() => build(mazes.first.maze, 1, "first"));
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(20);
  const [tool, setTool] = useState<Tool>("wall");
  const [cursor, setCursor] = useState<number | null>(null);
  const { maze, learner, test } = sim;
  const testDone = test?.outcome != null;
  const active = running && !testDone;

  const advance = (s: Sim, n: number): Sim => {
    if (!s.test) return { ...s, learner: learnMany(s.maze, s.learner, cfg, n) };
    if (s.test.outcome) return s;
    const next = testMany(s.maze, s.learner.q, s.test, cfg, n);
    return { ...s, test: next, score: next.outcome ? testScore(s.maze, s.learner.q, cfg, TEST_RUNS, next.rng) : 0 };
  };
  useSimLoop(active, test ? TEST_SPEED : speed, (n) => setSim((s) => advance(s, n)));

  const { q } = learner;
  const path = useMemo(() => greedyPath(maze, q), [maze, q]);
  const shortest = useMemo(() => shortestPath(maze), [maze]);
  const shortestSmall = useMemo(() => shortestPath(maze, "small"), [maze]);
  // A route that runs in circles is no route yet, so it is not drawn.
  const leads = path.end !== "loop" && path.end !== "unknown";
  const at = test ? test.at : (learner.last?.to ?? learner.at);
  const state = useMemo<MazeState>(
    () => ({ maze, q, at, testing: test !== null, path: leads ? path.cells : [], cursor }),
    [maze, q, at, test, path, leads, cursor],
  );
  const { history } = learner;
  const rates = useMemo(() => successRate(history), [history]);
  const rewards = useMemo(() => smoothed(history, (e) => e.reward), [history]);

  /** Loads a maze for a lesson step, with an agent that has already practised if asked. */
  const open = (id: MazeId, part: Partial<AgentConfig>, opts: { speed?: number; train?: (m: Maze, s: Learner, c: AgentConfig) => Learner } = {}) => {
    const next = { ...BASE, ...part };
    const fresh = build(mazes[id].maze, 1, id);
    setRunning(false);
    setCfg(next);
    setSpeed(opts.speed ?? 20);
    setTool("wall");
    setCursor(null);
    setSim(opts.train ? { ...fresh, learner: opts.train(fresh.maze, fresh.learner, next) } : fresh);
  };
  const load = (maze: Maze, seed: number, preset: MazeId | null) => {
    setRunning(false);
    setSim(build(maze, seed, preset));
  };
  const toggle = () => {
    if (testDone) setSim((s) => ({ ...s, test: null }));
    setRunning(!active);
  };
  const step = () => {
    setRunning(false);
    setSim((s) => advance(s.test?.outcome ? { ...s, test: null } : s, 1));
  };
  const runTest = () => {
    setSim((s) => ({ ...s, test: startTest(s.maze, s.learner.rng), score: 0 }));
    setRunning(true);
  };
  const edit = (cell: number) => {
    setCursor(cell);
    setSim((s) => {
      const next = editMaze(s.maze, cell, tool);
      if (next === s.maze) return s;
      const route = greedyPath(s.maze, s.learner.q);
      const blocked = tool === "wall" && route.end === "goal" && route.cells.includes(cell);
      return {
        ...s,
        preset: null,
        maze: next,
        learner: adapt(s.maze, next, s.learner),
        test: null,
        blockedAt: blocked ? s.learner.episode : s.blockedAt,
      };
    });
  };
  const onKey = (e: KeyboardEvent) => {
    const action = { w: 0, d: 1, s: 2, a: 3 }[e.key.toLowerCase()];
    const pick = /^[1-6]$/.test(e.key) ? TOOLS[Number(e.key) - 1].value : null;
    if (action !== undefined)
      setCursor((c) => {
        if (c === null) return maze.start;
        const x = (c % COLUMNS) + MOVES[action][0];
        const y = Math.floor(c / COLUMNS) + MOVES[action][1];
        return x < 0 || y < 0 || x >= COLUMNS || y >= ROWS ? c : y * COLUMNS + x;
      });
    else if (pick) setTool(pick);
    else if (e.key.toLowerCase() === "t") runTest();
    else if (e.key === "Enter") {
      if (cursor === null) setCursor(maze.start);
      else edit(cursor);
    } else return false;
    return true;
  };

  const config = {
    maze: mazeText(maze), seed: sim.seed, a: cfg.alpha, g: cfg.gamma, e: cfg.epsilon, decay: cfg.decay, cost: cfg.stepCost, slip: cfg.slip,
  };
  useSharedSetup(
    config,
    (c) =>
      c.maze.length === COLUMNS * ROWS && parseMaze(rowsOf(c.maze)) !== null &&
      Number.isInteger(c.seed) && c.seed >= 1 && c.seed <= 50 &&
      c.a >= 0.05 && c.a <= 1 && c.g >= 0.3 && c.g <= 0.99 && c.e >= 0 && c.e <= 1 && c.cost >= 0 && c.cost <= 1 && c.slip >= 0 && c.slip <= 0.5,
    (c) => {
      const preset = MAZES.find((m) => mazeText(mazes[m.value].maze) === c.maze)?.value ?? null;
      setCfg({ alpha: c.a, gamma: c.g, epsilon: c.e, decay: c.decay, stepCost: c.cost, slip: c.slip });
      load(parseMaze(rowsOf(c.maze))!, c.seed, preset);
    },
  );

  // ------------------------------------------------------------ controls

  const two = (v: number) => v.toFixed(2);
  const epsilon = (
    <Slider label="Exploring (epsilon)" value={cfg.epsilon} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}% random moves`} onChange={(v) => setCfg({ ...cfg, epsilon: v })} hint="How often the explorer ignores what it knows and tries something." />
  );
  const gamma = (
    <Slider label="Discount (gamma)" value={cfg.gamma} min={0.3} max={0.99} step={0.01} format={two} onChange={(v) => setCfg({ ...cfg, gamma: v })} hint={`A reward 5 moves later counts for ${Math.round(cfg.gamma ** 5 * 100)}% of its size.`} />
  );
  const pace = <Choice label="Speed" value={speed} options={SPEEDS} onChange={setSpeed} hint={`About ${speed} moves per second.`} />;
  const testButton = (
    <div>
      <Button onClick={runTest}>Do a test run</Button>
      <p className="mt-1.5 text-sm text-muted">One walk with exploring and learning switched off.</p>
    </div>
  );
  const editor = (
    <>
      <Choice label="Tapping a tile makes it" value={tool} options={TOOLS} onChange={setTool} />
      <div className="grid grid-cols-2 gap-4">
        <Slider label="Column" value={cursor === null ? 1 : (cursor % COLUMNS) + 1} min={1} max={COLUMNS} step={1} onChange={(x) => setCursor(Math.floor((cursor ?? 0) / COLUMNS) * COLUMNS + x - 1)} />
        <Slider label="Row" value={cursor === null ? 1 : Math.floor(cursor / COLUMNS) + 1} min={1} max={ROWS} step={1} onChange={(y) => setCursor((y - 1) * COLUMNS + ((cursor ?? 0) % COLUMNS))} />
      </div>
      <Button disabled={cursor === null} onClick={() => cursor !== null && edit(cursor)}>
        {cursor === null ? "Pick a tile first" : `Change ${tile(cursor)}`}
      </Button>
    </>
  );
  const looked = cursor !== null && maze.cells[cursor] === "floor" ? cursor : maze.cells[at] === "floor" ? at : maze.start;
  const best = bestValue(q, looked);
  const memory = (
    <div>
      <p className="font-medium">What it expects at {tile(looked)}</p>
      <dl className="tnum mt-1.5 grid grid-cols-4 gap-1.5 text-center">
        {ACTIONS.map((name, a) => {
          const v = q[looked * 4 + a];
          return (
            <div key={name} className={`rounded-md border px-1 py-1.5 ${v === best && best !== 0 ? "border-amber" : "border-line"}`}>
              <dt className="text-sm text-muted">
                <span aria-hidden="true">{SIGNS[a]} </span>
                {name}
              </dt>
              <dd className="font-semibold">{num(v)}</dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-1.5 text-sm text-muted">Expected reward for each move. Pick another tile with the marker to look there.</p>
    </div>
  );

  // ------------------------------------------------------------ lesson

  const lesson: LessonStep[] = [
    {
      id: "nothing",
      title: "An explorer who knows nothing",
      setup: () => open("first", {}),
      body: (
        <>
          <p>The explorer in the amber coat wants treasure, but has no map and no instructions. All it can do is step up, down, left or right, and see what happens.</p>
          <p>The big treasure pays {REWARD.goal} points. Spikes cost {-REWARD.trap}. Every move costs a little too, so wandering about is not free. Each walk from the start to an ending is called an episode.</p>
        </>
      ),
      controls: pace,
      goal: { text: "Press Play and wait until the explorer finds the treasure once.", met: sim.preset === "first" && history.some((e) => e.outcome === "goal") },
    },
    {
      id: "backwards",
      title: "Value flows backwards",
      setup: () =>
        open("first", {}, {
          speed: 120,
          train: (m, s, c) => {
            let l = s;
            while (!l.history.some((e) => e.outcome === "goal") && l.totalSteps < 20_000) l = learnMany(m, l, c, 1);
            return l;
          },
        }),
      body: (
        <>
          <p>The explorer has just found the treasure for the first time. Look at the ground: a single tile next to the treasure has risen and turned green. The brownish tiles only remember what wandering costs.</p>
          <p>Next time it steps onto that green tile, it already knows something good is near. So the tile before it turns green too. Visit by visit, the good news travels back to the start.</p>
        </>
      ),
      controls: (
        <>
          {pace}
          {memory}
        </>
      ),
      goal: { text: "Keep playing until the start tile itself has a value above zero.", met: sim.preset === "first" && bestValue(q, maze.start) > 0 },
    },
    {
      id: "explore",
      title: "Repeat, or try something new?",
      setup: () => open("treasures", { epsilon: 0 }, { speed: 600, train: (m, s, c) => learnMany(m, s, c, 3000) }),
      body: (
        <>
          <p>This explorer never makes a random move. It found a small treasure three steps away, and has walked there ever since. The one on the right pays five times as much.</p>
          <p>Epsilon is the share of moves made at random. Random moves look foolish, but they are how the explorer stumbles on something better.</p>
        </>
      ),
      controls: epsilon,
      goal: { text: "Raise epsilon to 50% or more and press Play, until the amber route leads to the big treasure.", met: sim.preset === "treasures" && cfg.epsilon > 0 && path.end === "goal" },
    },
    {
      id: "patience",
      title: "Now, or later?",
      setup: () => open("treasures", { epsilon: 0.5 }, { speed: 600, train: (m, s, c) => learnMany(m, s, { ...c, epsilon: 0.7 }, 20_000) }),
      body: (
        <>
          <p>This explorer knows both treasures and walks to the big one. It is patient, because its discount is 0.95: a reward keeps 95% of its worth for every move it lies in the future.</p>
          <p>Make it impatient. With a low discount, a reward that is far away shrinks to almost nothing.</p>
        </>
      ),
      controls: gamma,
      goal: { text: "Lower the discount and press Play, until the explorer prefers the small treasure.", met: sim.preset === "treasures" && cfg.gamma < 0.95 && path.end === "small" },
    },
    {
      id: "cliff",
      title: "Practice is not the performance",
      setup: () => open("cliff", { epsilon: 0.3 }, { speed: 600 }),
      body: (
        <>
          <p>The shortest way runs along the edge of a cliff. While it learns, the explorer still makes random moves, and here some of them end on the spikes. Its success chart looks poor.</p>
          <p>To see what it has really learned, switch the random moves off. Train for about ten seconds, then do a test run.</p>
        </>
      ),
      controls: (
        <>
          {testButton}
          {epsilon}
        </>
      ),
      goal: { text: "Get a test run to reach the big treasure along the cliff.", met: sim.preset === "cliff" && test?.outcome === "goal" },
    },
    {
      id: "change",
      title: "When the world changes",
      setup: () => open("first", {}, { speed: 600, train: (m, s, c) => learnMany(m, s, c, 12_000) }),
      body: (
        <>
          <p>This explorer has learned the maze well. The amber line is its best route. Now put a wall on that line: tap a tile, or move the marker and press the button.</p>
          <p>It keeps its old memory, so at first it walks into the wall. Bumping costs points, the old values sink, and a new route grows. Leave it some way to get through.</p>
        </>
      ),
      controls: editor,
      goal: {
        text: "Block the amber route with a wall, then press Play until a new route reaches the big treasure.",
        met: sim.blockedAt !== null && learner.episode > sim.blockedAt && path.end === "goal",
      },
    },
  ];

  // ------------------------------------------------------------ words and numbers

  const moves = path.cells.length - 1;
  const ends = { goal: "the big treasure", small: "the small treasure", trap: "a trap", timeout: "nowhere, and ran out of moves" };
  const hasGoal = maze.cells.includes("goal");
  const warning = !hasGoal
    ? "There is no big treasure in this maze. Place one to give the explorer a goal."
    : !shortest
      ? "The big treasure cannot be reached without crossing a trap or a wall."
      : null;
  const testText = test && (test.outcome
    ? `Test run reached ${ends[test.outcome]}${test.outcome === "timeout" ? "" : ` in ${test.path.length - 1} moves`}. So did ${sim.score} of ${TEST_RUNS} more runs`
    : `Test run, move ${test.path.length - 1}. No random moves, no learning`);
  const failText = test?.outcome && test.outcome !== "goal"
    ? `Test run ended at ${test.outcome === "timeout" ? "the move limit" : ends[test.outcome]}. ${sim.score} of ${TEST_RUNS} more runs reached the big treasure`
    : null;
  const status = failText ?? testText ?? (
    learner.totalSteps === 0
      ? (warning ?? "Ready. The explorer knows nothing yet.")
      : warning && !active
        ? warning
        : `Episode ${learner.episode + 1}, move ${learner.steps}, ${active ? "learning" : "paused"}`
  );
  const routeText = {
    goal: `${moves} moves`, small: "To small one", trap: "Into a trap", timeout: "None yet", loop: "Not yet", unknown: "Not yet",
  }[path.end];
  const ideal = Math.max(
    shortest ? REWARD.goal - cfg.stepCost * (shortest.length - 1) : -Infinity,
    shortestSmall ? REWARD.small - cfg.stepCost * (shortestSmall.length - 1) : -Infinity,
  );
  const last = learner.last;
  const percent = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <ModuleShell
      slug="reinforcement-learning"
      view={{
        state,
        create3D: createMaze,
        draw2D: drawMaze,
        tap2D: tapMaze,
        onEvent: (e) => edit(e.cell),
        camera,
        onKey,
        keyHelp: "W A S D move the marker. 1 to 6 pick wall, floor, trap, big treasure, small treasure or start. Enter changes the marked tile. T does a test run.",
        label: `A maze of ${COLUMNS} by ${ROWS} tiles. The explorer is at ${tile(at)}. ${cursor === null ? "" : `The marker is at ${tile(cursor)}, a ${maze.cells[cursor]} tile. `}Best known route: ${routeText.toLowerCase()}.`,
      }}
      run={{ running: active, onToggle: toggle, onStep: step, onReset: () => load(maze, sim.seed, sim.preset) }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
          <Stats>
            <Stat label="Episodes" value={String(learner.episode)} />
            <Stat label="Random" value={percent(epsilonAt(cfg, learner.episode))} />
            <div className="w-full">
              <Stat label="Best route" value={routeText} tone={path.end === "goal" ? "good" : path.end === "trap" ? "bad" : undefined} />
              <p className="tnum text-sm text-muted">{shortest ? `Shortest is ${shortest.length - 1}` : "No safe way exists"}</p>
            </div>
          </Stats>
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <LineChart
              title="Reached the big treasure"
              xLabel="episode"
              series={[{ name: "Share of last 50", color: "var(--color-data-teal)", points: rates }]}
              yMin={0}
              yMax={1}
              formatY={percent}
              empty="One point for every finished episode."
            />
            <LineChart
              title="Reward per episode"
              xLabel="episode"
              series={[
                { name: "Mean of last 20", color: "var(--color-data-amber)", points: rewards },
                ...(rewards.length && cfg.slip === 0 && Number.isFinite(ideal)
                  ? [{ name: "Best possible", color: "var(--color-data-blue)", dashed: true, points: [rewards[0], rewards[rewards.length - 1]].map((p) => ({ x: p.x, y: ideal })) }]
                  : []),
              ]}
              formatY={(v) => num(v, 1)}
              empty="One point for every finished episode."
            />
          </div>
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="Maze">
            <Choice
              label="Ready-made mazes"
              value={sim.preset ?? ("custom" as MazeId)}
              options={MAZES}
              onChange={(id) => load(mazes[id].maze, sim.seed, id)}
              hint={sim.preset ? mazes[sim.preset].about : "You changed this maze."}
            />
            {warning && <p role="status" className="rounded-md border border-data-coral p-3 text-sm">{warning}</p>}
          </ControlGroup>
          <ControlGroup title="Watch and test">
            {pace}
            {testButton}
            {memory}
          </ControlGroup>
          <ControlGroup title="How it learns">
            {epsilon}
            <Toggle label="Explore less over time" checked={cfg.decay} onChange={(decay) => setCfg({ ...cfg, decay })} hint="Epsilon shrinks by 1% with every episode, down to 2%." />
            <Slider label="Learning rate (alpha)" value={cfg.alpha} min={0.05} max={1} step={0.05} format={two} onChange={(alpha) => setCfg({ ...cfg, alpha })} hint="How far one experience moves an expectation." />
            {gamma}
            <Slider label="Seed" value={sim.seed} min={1} max={50} step={1} onChange={(seed) => load(maze, seed, sim.preset)} hint="Another number gives another run of luck. It starts over." />
          </ControlGroup>
          <ControlGroup title="Rules of the world">
            <Slider label="Cost of a move" value={cfg.stepCost} min={0} max={1} step={0.05} format={two} onChange={(stepCost) => setCfg({ ...cfg, stepCost })} hint="Makes long ways round less attractive." />
            <Slider label="Slippery floor" value={cfg.slip} min={0} max={0.5} step={0.05} format={(v) => (v ? `${Math.round(v * 100)}% slips` : "off")} onChange={(slip) => setCfg({ ...cfg, slip })} hint="A slip sends the explorer to the left or right of where it was heading." />
          </ControlGroup>
          <ControlGroup title="Change the maze">
            {editor}
            <Button onClick={() => load({ ...maze, cells: maze.cells.map(() => "floor") }, sim.seed, null)}>Clear the board</Button>
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">The explorer keeps a table. For every tile and each of the four moves it stores one number: the total reward it expects if it makes that move and then carries on as well as it can. These numbers are called Q-values, and this way of learning is Q-learning.</p>
          <p>The table starts at zero. After every move, one number changes. If the move turned out better than expected the number goes up, and if it turned out worse it goes down.</p>
          <p>A move is judged by its reward plus the best number on the tile where it ended. That is why value creeps backwards from the treasure.</p>
          <h3>What you are looking at</h3>
          <p>Green, raised tiles promise reward. Reddish, sunken tiles promise a loss. An arrow shows the best move from a tile, once a single move stands out. The amber line follows those arrows from the start.</p>
          <p>Colour and height use the square root of the value, so that small early values can be seen. The flat view prints the values themselves.</p>
          <h3>What is real here</h3>
          <p>Every move is one step of Q-learning, with a new value written into the table. Nothing is planned ahead. The shortest route is worked out separately, and only used to compare. The explorer never sees it.</p>
          <p>All treasures and traps end the episode. A coin to pick up along the way would break the method, because the table has no place to remember whether the coin is already gone. An episode also ends after {stepLimit(maze)} moves, so a lost explorer gets a fresh start.</p>
          <p>Moves cost points while untried moves still say zero. So the explorer tends to try new things even when epsilon is 0. On a slippery floor the best move may be to push against a wall, because the slip then carries it to safety.</p>
          <Maths>
            <p>After moving from tile s with action a, receiving reward r and landing on s′:</p>
            <Formula live={last ? `${num(last.before)} + ${cfg.alpha} × (${num(last.reward)} + ${cfg.gamma} × ${num(last.next)} − ${last.before < 0 ? `(${num(last.before)})` : num(last.before)}) → ${num(last.after)}` : "Take a step to see the numbers."}>
              Q(s, a) ← Q(s, a) + α · (r + γ · max Q(s′, ·) − Q(s, a))
            </Formula>
            {last && <p>That was the last move: {ACTIONS[last.action].toLowerCase()} from {tile(last.from)}{last.explored ? ", picked at random" : ", the best known move"}{last.slipped ? ", with a slip" : ""}.</p>}
            <p>When a move ends the episode nothing follows, so the part with γ is 0.</p>
            <p>The big treasure n moves away is worth about γⁿ⁻¹ × {REWARD.goal}, minus the cost of the moves:</p>
            <Formula live={`6 moves away: ${num(cfg.gamma ** 5 * REWARD.goal)}. Small treasure, 3 moves away: ${num(cfg.gamma ** 2 * REWARD.small)}`}>
              value ≈ γⁿ⁻¹ · reward
            </Formula>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Programs that learned to play video games used this same rule, with a neural network in place of the table. Related methods are used to control robots and to tune chat assistants with human feedback.</p>
        </>
      }
    />
  );
}

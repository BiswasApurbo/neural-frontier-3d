"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { BarList } from "@/components/charts/BarList";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import {
  MAX_K,
  NONE,
  begin,
  datasets,
  elbow,
  makeCloud,
  matchShare,
  start,
  stepMany,
  type Cloud,
  type DatasetId,
  type KMeans,
  type Point,
  type Start,
} from "@/lib/ml/kmeans";
import { clamp } from "@/lib/ml/math";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawIslands, tapIslands } from "./draw";
import { quiz } from "./quiz";
import { NAMES } from "./shared";

const loadScene = () => import("./scene").then((m) => m.createIslands);

const DATA = Object.entries(datasets).map(([value, d]) => ({ value: value as DatasetId, label: d.name }));
const STARTS = [
  { value: "random" as const, label: "Random points" },
  { value: "plusplus" as const, label: "Spread out (k-means++)" },
];
const [MIN_COUNT, MAX_COUNT, MAX_EXTRA, MAX_SEED] = [20, 200, 40, 999];

const camera = {
  position: [-4.2, 12.8, 14.8] as [number, number, number],
  target: [0, 0, 1.3] as [number, number, number],
  fov: 42,
  minDistance: 6,
  maxDistance: 30,
  fitAspect: 1.25,
};

interface Finished {
  seed: number;
  how: Start;
  inertia: number;
}
interface Sim {
  data: DatasetId;
  count: number;
  dataSeed: number;
  cloud: Cloud;
  /** How many points the learner added. They are the last ones in the cloud. */
  extra: number;
  k: number;
  how: Start;
  seed: number;
  run: KMeans;
  /** Finished runs on these points with this k, newest last. */
  log: readonly Finished[];
}
type Setup = Pick<Sim, "data" | "count" | "dataSeed" | "k" | "how" | "seed">;

const FIRST: Setup = { data: "clear", count: 120, dataSeed: 1, k: 4, how: "random", seed: 4 };

function fresh(s: Setup): Sim {
  const cloud = makeCloud(s.data, s.count, s.dataSeed);
  return { ...s, cloud, extra: 0, run: start(cloud.points, s.k, s.how, s.seed), log: [] };
}
/** Same points, new starting places. The list of results only stays while it is comparable. */
function restart(s: Sim, change: Partial<Pick<Sim, "k" | "how" | "seed">> = {}): Sim {
  const next = { ...s, ...change };
  return { ...next, run: start(s.cloud.points, next.k, next.how, next.seed), log: next.k === s.k ? s.log : [] };
}
const another = (s: Sim) => restart(s, { seed: (s.seed % MAX_SEED) + 1 });
function advance(s: Sim, n: number): Sim {
  if (s.run.done) return s;
  const run = stepMany(s.cloud.points, s.run, n);
  const log = run.done ? [...s.log, { seed: s.seed, how: s.how, inertia: run.inertia ?? 0 }].slice(-5) : s.log;
  return { ...s, run, log };
}
/** New points: the lighthouses stay where they are and everyone chooses again. */
function withCloud(s: Sim, cloud: Cloud, extra: number): Sim {
  return { ...s, cloud, extra, run: begin(cloud.points, s.run.centroids), log: [] };
}
function addPoint(s: Sim, at: Point): Sim {
  if (s.extra >= MAX_EXTRA) return s;
  const p = { x: clamp(at.x, -1, 1), y: clamp(at.y, -1, 1) };
  return withCloud(s, { points: [...s.cloud.points, p], kinds: [...s.cloud.kinds, NONE] }, s.extra + 1);
}
function dropPoints(s: Sim, n: number): Sim {
  const keep = s.cloud.points.length - Math.min(n, s.extra);
  return withCloud(s, { points: s.cloud.points.slice(0, keep), kinds: s.cloud.kinds.slice(0, keep) }, s.extra - Math.min(n, s.extra));
}

const fmt = (v: number) => v.toFixed(2);

export function ClusteringIslands() {
  const [sim, setSim] = useState<Sim>(() => fresh(FIRST));
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1.5);
  const [showKinds, setShowKinds] = useState(false);
  const [showBeams, setShowBeams] = useState(true);
  const [spot, setSpot] = useState<Point>({ x: 0, y: 0 });
  const [aiming, setAiming] = useState(false);
  const { run, cloud, k } = sim;
  const active = running && !run.done;

  useSimLoop(active, speed, (n) => setSim((s) => advance(s, n)));
  const curve = useMemo(() => elbow(cloud.points), [cloud.points]);
  const lowest = curve[k - 1];
  const reachedLowest = run.done && run.inertia !== null && run.inertia <= lowest * 1.01 + 1e-9;
  const share = matchShare(run.labels, cloud.kinds);

  const toggle = () => {
    if (run.done) {
      setSim(another);
      setRunning(true);
    } else setRunning(!running);
  };
  const setup = (change: Partial<Setup>) => {
    setRunning(false);
    setShowKinds(false);
    setShowBeams(true);
    setAiming(false);
    setSim(fresh({ ...FIRST, ...change }));
  };
  const change = (next: Partial<Setup>) => {
    setRunning(false);
    setSim((s) => fresh({ data: s.data, count: s.count, dataSeed: s.dataSeed, k: s.k, how: s.how, seed: s.seed, ...next }));
  };
  const add = (at: Point) => setSim((s) => addPoint(s, at));

  const config = { data: sim.data as string, n: sim.count, ds: sim.dataSeed, k, how: sim.how as string, seed: sim.seed };
  const whole = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  useSharedSetup(
    config,
    (c) =>
      Object.hasOwn(datasets, c.data) &&
      (c.how === "random" || c.how === "plusplus") &&
      whole(c.n, MIN_COUNT, MAX_COUNT) &&
      whole(c.ds, 1, MAX_SEED) &&
      whole(c.k, 1, MAX_K) &&
      whole(c.seed, 1, MAX_SEED),
    (c) => setup({ data: c.data as DatasetId, count: c.n, dataSeed: c.ds, k: c.k, how: c.how as Start, seed: c.seed }),
  );

  const aim = (x: number, y: number) => {
    setAiming(true);
    setSpot({ x: Number(clamp(x, -1, 1).toFixed(2)), y: Number(clamp(y, -1, 1).toFixed(2)) });
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { w: [0, -0.1], s: [0, 0.1], a: [-0.1, 0], d: [0.1, 0] }[e.key.toLowerCase()];
    if (move) aim(spot.x + move[0], spot.y + move[1]);
    else if (e.key === "Enter") {
      setAiming(true);
      add(spot);
    } else return false;
    return true;
  };

  const state = useMemo(
    () => ({ cloud, run, cursor: aiming ? spot : null, showKinds, showBeams }),
    [cloud, run, aiming, spot, showKinds, showBeams],
  );

  const kSlider = (
    <Slider label="Lighthouses (k)" value={k} min={1} max={MAX_K} step={1} onChange={(v) => { setRunning(false); setSim((s) => restart(s, { k: v })); }} hint="How many groups to look for. You choose this, not the algorithm." />
  );
  const again = <Button onClick={() => { setRunning(false); setSim(another); }}>Restart with a new seed</Button>;
  const startChoice = (
    <Choice label="Where they start" value={sim.how} options={STARTS} onChange={(how) => { setRunning(false); setSim((s) => restart(s, { how })); }} />
  );
  const kindToggle = (
    <Toggle label="Show the real groups" checked={showKinds} onChange={setShowKinds} hint="Shapes show the group each point really came from. K-means never sees this." />
  );
  const results = sim.log.length ? (
    <BarList
      title="Inertia of the last finished runs"
      items={sim.log.map((l) => ({ name: `Seed ${l.seed}${l.how === "plusplus" ? " ++" : ""}`, value: l.inertia, color: l.inertia <= lowest * 1.01 ? "var(--color-data-teal)" : "var(--color-data-coral)" }))}
      format={(v) => `${v.toFixed(1)}${v <= lowest * 1.01 ? " ✓" : ""}`}
    />
  ) : (
    <p className="text-sm text-muted">Finished runs are listed here, so you can compare them.</p>
  );

  const lesson: LessonStep[] = [
    {
      id: "nearest",
      title: "Every point picks a lighthouse",
      setup: () => setup({}),
      body: (
        <>
          <p>Here is a sea full of points. Nobody has told us which ones belong together. Where points are crowded, the land rises out of the water.</p>
          <p>Four lighthouses start on four random points. The ground is coloured by whichever lighthouse is nearest, so each one has its own territory.</p>
          <p>The first move is simple: every point joins the nearest lighthouse.</p>
        </>
      ),
      goal: { text: "Press Step once and watch the points take sides.", met: run.steps >= 1 },
    },
    {
      id: "middle",
      title: "Every lighthouse moves to the middle",
      setup: () => setup({}),
      body: (
        <>
          <p>The second move: each lighthouse goes to the middle of its group, the average position of its members.</p>
          <p>Now the territories have changed, and some points stand on ground of another colour. They will switch on the next move. Then the middles shift again, and so on.</p>
          <p>This is the whole algorithm. It is called k-means: k groups, each with a mean. It stops when no point wants to switch.</p>
        </>
      ),
      goal: { text: "Step or play until the lighthouses settle.", met: run.done },
    },
    {
      id: "luck",
      title: "An unlucky start",
      setup: () => setup({ seed: 1 }),
      body: (
        <>
          <p>We need a score. Take the distance from each point to its lighthouse, square it, and add them all up. This is the inertia. Lower means tighter groups.</p>
          <p>Inertia never goes up during a run. But the lighthouses can still get stuck in a poor arrangement. Press Play: two of them share one island while another has to cover two.</p>
          <p>When a run is over, Play starts the next seed.</p>
        </>
      ),
      controls: (
        <>
          {again}
          {results}
        </>
      ),
      goal: {
        text: "Finish runs until two of them end with clearly different inertia.",
        met: sim.log.some((a) => sim.log.some((b) => a.inertia > b.inertia * 1.2)),
      },
    },
    {
      id: "spread",
      title: "Start further apart",
      setup: () => setup({ how: "plusplus", seed: 1 }),
      body: (
        <>
          <p>A better way to start: put the first lighthouse on a random point, and make far away points more likely for each next one. This is called k-means++.</p>
          <p>We ran both 1000 times on these points. Random starts found the best grouping about 65 times in 100. The spread out start found it about 95 times in 100. It helps a lot, but it is still partly luck, so people run it several times and keep the best.</p>
        </>
      ),
      controls: (
        <>
          {startChoice}
          {again}
          {results}
        </>
      ),
      goal: { text: "Finish a run with the spread out start that reaches the lowest inertia (marked ✓).", met: sim.how === "plusplus" && reachedLowest },
    },
    {
      id: "elbow",
      title: "How many lighthouses?",
      setup: () => setup({ k: 2, how: "plusplus", seed: 1 }),
      body: (
        <>
          <p>We told the algorithm how many groups to find. With real data you often do not know.</p>
          <p>Look at the chart called Lowest inertia for each k. It always goes down, because more lighthouses mean shorter distances. So the lowest value is no help.</p>
          <p>Look for the bend instead. Before it, each extra lighthouse helps a lot. After it, hardly at all. People call this the elbow.</p>
        </>
      ),
      controls: kSlider,
      goal: { text: "Set k to the bend in the chart, and let that run settle at the lowest inertia.", met: k === 4 && reachedLowest },
    },
    {
      id: "moons",
      title: "When k-means gets it wrong",
      setup: () => setup({ data: "moons", k: 2, how: "plusplus", seed: 1 }),
      body: (
        <>
          <p>You can probably see two curved groups here. K-means cannot. It only asks which lighthouse is nearest, and that always gives straight borders.</p>
          <p>No other seed will help, because the lowest inertia is itself the wrong answer. Low inertia means tight, round groups. It does not mean true groups.</p>
        </>
      ),
      controls: kindToggle,
      goal: { text: "Let it settle, then show the real groups and compare the shapes with the colours.", met: sim.data === "moons" && k === 2 && run.done && showKinds },
    },
  ];

  const list = run.rescued.map((c) => NAMES[c]).join(" and ");
  const n = cloud.points.length;
  const status = run.done
    ? `Settled after ${run.steps} steps. ${reachedLowest ? "This is the lowest inertia found" : `A better grouping exists, at ${fmt(lowest)}`}`
    : run.steps === 0
      ? "Ready. First, points join the nearest lighthouse"
      : run.phase === "move"
        ? `Step ${run.steps}: ${run.changed} of ${n} points changed group. Next, the lighthouses move`
        : run.rescued.length
          ? `Step ${run.steps}: ${list} had no points and jumped to the loneliest point`
          : `Step ${run.steps}: lighthouses moved to the middle. Next, points choose again`;

  const sizes = Array.from({ length: k }, (_, c) => run.labels.filter((l) => l === c).length);
  const c0 = run.centroids[0];
  return (
    <ModuleShell
      slug="clustering"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawIslands,
        tap2D: tapIslands,
        onEvent: (e) => add(e.at),
        camera,
        onKey,
        keyHelp: "W A S D move a marker, Enter adds a point there.",
        label: `A sea with ${n} points and ${k} lighthouses. ${run.steps ? `Group sizes: ${sizes.map((s, i) => `${NAMES[i]} ${s}`).join(", ")}.` : "No groups yet."}`,
      }}
      run={{
        running: active,
        onToggle: toggle,
        onStep: () => { setRunning(false); setSim((s) => advance(s, 1)); },
        onReset: () => { setRunning(false); setSim((s) => restart(s)); },
      }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]">
          <Stats>
            <Stat label="Inertia" value={run.inertia === null ? "–" : fmt(run.inertia)} tone={run.done ? (reachedLowest ? "good" : "bad") : undefined} />
            <Stat label="Lowest found" value={fmt(lowest)} />
            {showKinds ? <Stat label="Match real" value={run.steps ? `${Math.round(share * 100)}%` : "–"} /> : <Stat label="Steps" value={String(run.steps)} />}
          </Stats>
          <LineChart
            title="Inertia after each step"
            xLabel="step"
            series={[{ name: "This run", color: "var(--color-data-amber)", points: run.history.map((y, i) => ({ x: i + 1, y })) }]}
            yMin={0}
            empty="Press Play to start."
          />
          <LineChart
            title="Lowest inertia for each k"
            xLabel="k"
            series={[{ name: "Best of many runs", color: "var(--color-data-blue)", points: curve.map((y, i) => ({ x: i + 1, y })) }]}
            yMin={0}
            markX={k}
          />
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="The lighthouses">
            {kSlider}
            {startChoice}
            <div className="flex flex-wrap items-center gap-3">
              {again}
              <span className="tnum text-sm text-muted">Seed {sim.seed}</span>
            </div>
            {results}
            <Slider label="Steps per second" value={speed} min={0.5} max={10} step={0.5} onChange={setSpeed} />
          </ControlGroup>
          <ControlGroup title="The points">
            <Choice label="Pattern" value={sim.data} options={DATA} onChange={(data) => change({ data })} hint={datasets[sim.data].about} />
            <Slider label="Number of points" value={sim.count} min={MIN_COUNT} max={MAX_COUNT} step={10} onChange={(count) => change({ count })} />
            <Button onClick={() => change({ dataSeed: (sim.dataSeed % MAX_SEED) + 1 })}>Scatter new points</Button>
          </ControlGroup>
          <ControlGroup title="What to show">
            {kindToggle}
            <Toggle label="Show beams" checked={showBeams} onChange={setShowBeams} hint="One beam from each point to its lighthouse." />
          </ControlGroup>
          <ControlGroup title="Add your own points">
            <p className="text-sm text-muted">Tap the map to add a point, or aim with the sliders. The lighthouses stay where they are and carry on from there.</p>
            <Slider label="West to east" value={spot.x} min={-1} max={1} step={0.05} format={fmt} onChange={(x) => aim(x, spot.y)} />
            <Slider label="North to south" value={spot.y} min={-1} max={1} step={0.05} format={fmt} onChange={(y) => aim(spot.x, y)} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => add(spot)} disabled={sim.extra >= MAX_EXTRA}>Add a point</Button>
              <Button onClick={() => setSim((s) => dropPoints(s, 1))} disabled={!sim.extra}>Undo</Button>
              <Button onClick={() => setSim((s) => dropPoints(s, MAX_EXTRA))} disabled={!sim.extra}>Remove all mine</Button>
            </div>
            <p className="tnum text-sm text-muted">{sim.extra} of {MAX_EXTRA} added</p>
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">K-means sorts points into k groups without being told what the groups are. It repeats two moves: every point joins its nearest centre, and every centre goes to the average position of its group. When no point changes group, it stops.</p>
          <p>Learning without any right answers to copy from is called unsupervised learning.</p>
          <h3>What you are looking at</h3>
          <p>Each lighthouse is a centre, or centroid. The coloured territories show which one is nearest to every spot on the map. Beams join points to their lighthouse, and the lines on the ground are the paths the lighthouses took.</p>
          <p>Land height shows how crowded the points are. It is there to help your eyes. K-means does not use it.</p>
          <h3>What is real here</h3>
          <p>Every step is computed from the positions of the points. The gliding between two positions only helps you follow it. Distances are measured flat on the map, not up and down the hills.</p>
          <p>Sometimes a lighthouse ends up with no points. There is no average of nothing, so we need a rule. Ours: it jumps to the point that is furthest from any lighthouse. Other programs use other rules.</p>
          <p>The lowest inertia is the best of at least 30 runs for each k. We compared it with 400 runs on 48 maps like these, and it was always within 1%. It can still miss the true lowest by a little, and a run that lands within 1% of it counts as reaching it.</p>
          <Maths>
            <p>Each point x joins the group whose centre μ is nearest:</p>
            <Formula live={run.steps ? `group sizes now: ${sizes.map((s, i) => `${NAMES[i]} ${s}`).join(", ")}` : "no groups yet"}>
              group(x) = the j with the smallest |x − μ<sub>j</sub>|²
            </Formula>
            <p>Each centre becomes the mean of its n members:</p>
            <Formula live={`μ for A is now (${fmt(c0.x)}, ${fmt(c0.y)})`}>μ<sub>j</sub> ← (sum of the x in group j) / n<sub>j</sub></Formula>
            <p>Inertia is the total of the squared distances:</p>
            <Formula live={run.inertia === null ? "not measured yet" : `inertia = ${run.inertia.toFixed(3)}`}>inertia = Σ |x − μ<sub>group(x)</sub>|²</Formula>
            <p>Joining the nearest centre cannot raise this sum. Neither can moving to the mean, because the mean is the spot with the smallest total squared distance. The sum can only fall and there are only so many ways to group the points, so k-means always stops.</p>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Shops group customers with similar habits, image tools pick a small set of colours for a picture, and search systems sort millions of items into neighbourhoods so they can find similar ones fast.</p>
        </>
      }
    />
  );
}

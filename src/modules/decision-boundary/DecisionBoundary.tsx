"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import {
  RANGE,
  accuracy,
  datasets,
  knnProbability,
  makeSplit,
  mistakes,
  probability,
  rescore,
  startTraining,
  trainMany,
  type DatasetId,
  type Model,
  type Sample,
  type Training,
} from "@/lib/ml/classifiers";
import { clamp } from "@/lib/ml/math";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawTerrain, tapTerrain } from "./draw";
import { quiz } from "./quiz";
import type { PlantTool, TerrainState } from "./surface";

const loadScene = () => import("./scene").then((m) => m.createTerrain);

type ModelId = "logistic" | "mlp" | "knn";

const MODELS: { value: ModelId; label: string; about: string }[] = [
  { value: "logistic", label: "Logistic regression", about: "Draws one straight line and tilts the ground across it." },
  { value: "mlp", label: "Neural network", about: "Hidden neurons each bend the ground a little. Together they can make any shape." },
  { value: "knn", label: "Nearest neighbours", about: "Asks the closest points to vote. It has no training at all." },
];
const DATA = Object.entries(datasets).map(([value, d]) => ({ value: value as DatasetId, label: d.name }));
const TOOLS: { value: PlantTool; label: string }[] = [
  { value: "circle", label: "● Circle" },
  { value: "square", label: "■ Square" },
  { value: "erase", label: "✕ Remove" },
];
const camera = {
  position: [5.6, 11.2, 13.4] as [number, number, number],
  target: [-0.7, 0.1, 0.4] as [number, number, number],
  fitAspect: 1.75,
  minDistance: 5,
  maxDistance: 28,
};
/** Play stops after this many steps, so nothing trains forever in a forgotten tab. */
const STRETCH = 5000;
const MAX_TRAIN = 240;
const MAX_TEST = 160;

interface Setup {
  model: ModelId;
  data: DatasetId;
  noise: number;
  seed: number;
  /** Neurons in each hidden layer of the network. */
  hidden: number;
  layers: number;
}
interface Sim {
  setup: Setup;
  train: Sample[];
  test: Sample[];
  training: Training;
  /** Play pauses when training reaches this step. */
  limit: number;
  planted: number;
  /** Step at which the data last changed. */
  editedAt: number;
}

const shapeOf = (s: Setup) => (s.model === "mlp" ? new Array<number>(s.layers).fill(s.hidden) : []);
/** The network keeps some speed between steps. One straight line does not need it. */
const momentumOf = (s: Setup) => (s.model === "mlp" ? 0.9 : 0);

/** Same points, untrained model. */
const untrained = (setup: Setup, train: Sample[], test: Sample[]): Sim => ({
  setup,
  train,
  test,
  training: startTraining(shapeOf(setup), setup.seed, train, test),
  limit: STRETCH,
  planted: 0,
  editedAt: 0,
});
const build = (setup: Setup): Sim => {
  const { train, test } = makeSplit(setup.data, setup.noise, setup.seed);
  return untrained(setup, train, test);
};
const advance = (s: Sim, learningRate: number, steps: number): Sim => {
  if (s.setup.model === "knn") return s;
  const n = Math.min(steps, s.limit - s.training.steps);
  return n > 0
    ? { ...s, training: trainMany(s.training, { learningRate, momentum: momentumOf(s.setup) }, s.train, s.test, n) }
    : s;
};
const changeData = (s: Sim, train: Sample[], test: Sample[], planted = s.planted): Sim => ({
  ...s,
  train,
  test,
  training: rescore(s.training, train),
  limit: s.training.steps + STRETCH,
  planted,
  editedAt: s.training.steps,
});

const BASE: Setup = { model: "logistic", data: "blobs", noise: 0.2, seed: 1, hidden: 8, layers: 2 };
const percent = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
const KS = Array.from({ length: 13 }, (_, i) => i * 2 + 1);

export function DecisionBoundary() {
  const [sim, setSim] = useState<Sim>(() => build(BASE));
  const [rate, setRate] = useState(0.1);
  const [k, setK] = useState(5);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(30);
  const [showTest, setShowTest] = useState(false);
  const [tool, setTool] = useState<PlantTool>("square");
  const [forTest, setForTest] = useState(false);
  const [cursor, setCursor] = useState<readonly [number, number] | null>(null);
  const { setup, train, test, training } = sim;
  const knn = setup.model === "knn";
  const full = training.steps >= sim.limit;
  const active = running && !knn && !full && train.length > 0;

  useSimLoop(active, speed, (n) => setSim((s) => advance(s, rate, n)));

  const net = training.net;
  const model = useMemo<Model>(() => (knn ? { kind: "knn", data: train, k } : { kind: "net", net }), [knn, train, k, net]);
  const wrong = useMemo(() => mistakes(model, train), [model, train]);
  const testWrong = useMemo(() => mistakes(model, test), [model, test]);
  const share = (flags: boolean[]) => (flags.length ? 1 - flags.filter(Boolean).length / flags.length : null);
  const trainScore = share(wrong);
  const testScore = share(testWrong);

  const state = useMemo<TerrainState>(
    () => ({ model, train, wrong, test: showTest ? test : [], testWrong: showTest ? testWrong : [], tool, cursor }),
    [model, train, wrong, test, testWrong, showTest, tool, cursor],
  );
  const byK = useMemo(
    () =>
      knn
        ? KS.map((n) => {
            const m: Model = { kind: "knn", data: train, k: n };
            return { k: n, train: accuracy(m, train), test: accuracy(m, test) };
          })
        : [],
    [knn, train, test],
  );

  /** Starts over with a new model or new data. Planted points survive unless the data changes. */
  const change = (part: Partial<Setup>) => {
    setRunning(false);
    setSim((s) => {
      const next = { ...s.setup, ...part };
      const sameData = next.data === s.setup.data && next.noise === s.setup.noise && next.seed === s.setup.seed;
      return sameData ? { ...untrained(next, s.train, s.test), planted: s.planted } : build(next);
    });
  };
  const open = (part: Partial<Setup>, opts: { rate?: number; k?: number; test?: boolean; steps?: number; speed?: number } = {}) => {
    const r = opts.rate ?? 0.1;
    setRunning(false);
    setRate(r);
    setK(opts.k ?? 5);
    setShowTest(opts.test ?? false);
    setSpeed(opts.speed ?? 30);
    setTool("square");
    setForTest(false);
    setCursor(null);
    setSim({ ...advance(build({ ...BASE, ...part }), r, opts.steps ?? 0), editedAt: 0 });
  };
  const toggle = () => {
    if (full) setSim((s) => ({ ...s, limit: s.training.steps + STRETCH }));
    setRunning(!active);
  };
  const step = () => {
    setRunning(false);
    setSim((s) => advance({ ...s, limit: Math.max(s.limit, s.training.steps + 1) }, rate, 1));
  };
  const reset = () => {
    setRunning(false);
    setSim((s) => ({ ...untrained(s.setup, s.train, s.test), planted: s.planted }));
  };

  const act = (x: number, y: number) =>
    setSim((s) => {
      if (tool === "erase") {
        const near = (list: Sample[]) =>
          list.reduce((best, p, i) => {
            const d = Math.hypot(p.x - x, p.y - y);
            return d < best.d ? { i, d } : best;
          }, { i: -1, d: 0.45 });
        const a = near(s.train);
        const b = showTest ? near(s.test) : { i: -1, d: Infinity };
        if (a.i < 0 && b.i < 0) return s;
        return b.d < a.d
          ? changeData(s, s.train, s.test.filter((_, i) => i !== b.i))
          : changeData(s, s.train.filter((_, i) => i !== a.i), s.test);
      }
      const to = (v: number) => Number(clamp(v, -RANGE, RANGE).toFixed(2));
      const point: Sample = { x: to(x), y: to(y), label: tool === "circle" ? 1 : 0 };
      if (forTest) return s.test.length < MAX_TEST ? changeData(s, s.train, [...s.test, point]) : s;
      return s.train.length < MAX_TRAIN ? changeData(s, [...s.train, point], s.test, s.planted + 1) : s;
    });
  const move = (dx: number, dy: number) =>
    setCursor((from) => {
      const [x, y] = from ?? [0, 0];
      const to = (v: number) => Number(clamp(v, -RANGE, RANGE).toFixed(2));
      return [to(x + dx), to(y + dy)];
    });
  const onKey = (e: KeyboardEvent) => {
    const go = { w: [0, -0.2], s: [0, 0.2], a: [-0.2, 0], d: [0.2, 0] }[e.key.toLowerCase()];
    const pick = { "1": "circle", "2": "square", "3": "erase" }[e.key] as PlantTool | undefined;
    if (go) move(go[0], go[1]);
    else if (pick) setTool(pick);
    else if (e.key === "Enter") {
      if (cursor) act(...cursor);
      else move(0, 0);
    } else return false;
    return true;
  };

  const config = { ...setup, model: setup.model as string, data: setup.data as string, lr: rate, k, heldout: showTest };
  useSharedSetup(
    config,
    (c) =>
      MODELS.some((m) => m.value === c.model) &&
      Object.hasOwn(datasets, c.data) &&
      c.noise >= 0 && c.noise <= 1 &&
      Number.isInteger(c.seed) && c.seed >= 1 && c.seed <= 50 &&
      Number.isInteger(c.hidden) && c.hidden >= 1 && c.hidden <= 16 &&
      (c.layers === 1 || c.layers === 2) &&
      c.lr >= 0.01 && c.lr <= 2 &&
      KS.includes(c.k),
    ({ lr, k: n, heldout, model: m, data: d, ...rest }) =>
      open({ ...rest, model: m as ModelId, data: d as DatasetId }, { rate: lr, k: n, test: heldout }),
  );

  // ------------------------------------------------------------ controls

  const rateSlider = (
    <Slider label="Learning rate" value={rate} min={0.01} max={2} step={0.01} format={(v) => v.toFixed(2)} onChange={setRate} hint="How much each step changes the model." />
  );
  const hiddenSlider = (
    <Slider label="Neurons in each hidden layer" value={setup.hidden} min={1} max={16} step={1} onChange={(hidden) => change({ hidden })} hint="Changing this starts the training over." />
  );
  const kSlider = (
    <Slider label="Neighbours that vote (k)" value={k} min={1} max={25} step={2} onChange={setK} hint="Always odd, so two kinds cannot tie." />
  );
  const modelChoice = (
    <Choice label="Model" value={setup.model} options={MODELS} onChange={(m) => change({ model: m })} hint={MODELS.find((m) => m.value === setup.model)!.about} />
  );
  const heldOut = (
    <Toggle label="Show held-out points" checked={showTest} onChange={setShowTest} hint="Hollow shapes. The model never learns from them." />
  );
  const here = cursor && { p: probability(model, ...cursor) };
  const planting = (
    <>
      <Choice label="Tapping the ground will add a" value={tool} options={TOOLS} onChange={setTool} />
      <Slider label="Marker, west to east" value={cursor?.[0] ?? 0} min={-RANGE} max={RANGE} step={0.1} format={(v) => v.toFixed(1)} onChange={(x) => setCursor([x, cursor?.[1] ?? 0])} />
      <Slider label="Marker, north to south" value={cursor?.[1] ?? 0} min={-RANGE} max={RANGE} step={0.1} format={(v) => v.toFixed(1)} onChange={(y) => setCursor([cursor?.[0] ?? 0, y])} />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => (cursor ? act(...cursor) : setCursor([0, 0]))}>
          {!cursor ? "Show the marker" : tool === "erase" ? "Remove at the marker" : `Plant a ${tool} at the marker`}
        </Button>
        {here && <span className="tnum text-sm text-muted">{Math.round(here.p * 100)}% circle here</span>}
      </div>
    </>
  );

  // ------------------------------------------------------------ lesson

  const is = (part: Partial<Setup>) => Object.entries(part).every(([key, v]) => setup[key as keyof Setup] === v);
  const lesson: LessonStep[] = [
    {
      id: "height",
      title: "Two kinds of points",
      setup: () => open({ model: "logistic", data: "blobs" }),
      body: (
        <>
          <p>Some points are amber circles, others are blue squares. We want a machine that looks at a place and says which kind belongs there. Such a machine is called a classifier.</p>
          <p>Its answer is drawn as ground. High amber ground means “surely a circle”. Low blue ground means “surely a square”. The ground is flat now, because the model knows nothing yet.</p>
          <p>A coral ring marks each point it gets wrong.</p>
        </>
      ),
      goal: { text: "Press Play and watch the ground tilt, until the loss is below 0.1.", met: is({ model: "logistic", data: "blobs" }) && training.steps > 0 && training.loss < 0.1 },
    },
    {
      id: "line",
      title: "One straight line is not always enough",
      setup: () => open({ model: "logistic", data: "xor" }, { speed: 60 }),
      body: (
        <>
          <p>The white line is where the model is undecided. It is called the decision boundary. This model, logistic regression, can only ever draw a straight one.</p>
          <p>Now each kind sits in two opposite corners. Try to picture one straight line that parts them. Then let the model try.</p>
        </>
      ),
      controls: rateSlider,
      goal: {
        text: "Train for 200 steps and see how many points it still gets wrong.",
        met: is({ model: "logistic", data: "xor" }) && training.steps >= 200 && trainScore !== null && trainScore < 0.8,
      },
    },
    {
      id: "bend",
      title: "Let the ground bend",
      setup: () => open({ model: "mlp", data: "xor", hidden: 1, layers: 1 }, { speed: 60 }),
      body: (
        <>
          <p>A neural network puts hidden neurons between the input and the answer. Each neuron makes one soft step in the ground. The output adds the steps together.</p>
          <p>With a single hidden neuron there is still only one straight line, so press Play and see it get stuck. Then give it more neurons and try again.</p>
        </>
      ),
      controls: hiddenSlider,
      goal: { text: "Get at least 95% of the training points right on the checkerboard.", met: is({ model: "mlp", data: "xor" }) && training.steps > 0 && (trainScore ?? 0) >= 0.95 },
    },
    {
      id: "neighbours",
      title: "Or simply ask the neighbours",
      setup: () => open({ model: "knn", data: "moons", noise: 0.4 }, { k: 1, test: true }),
      body: (
        <>
          <p>This model does not train, so Play is switched off. For any place, it looks up the k closest points and lets them vote. The height is the share of votes for circles.</p>
          <p>With k = 1 every point rules its own patch, even the strays. The hollow points were kept aside. They show how the model does on something new.</p>
        </>
      ),
      controls: kSlider,
      goal: { text: "Choose a k that gets at least 94% of the held-out points right.", met: is({ model: "knn", data: "moons" }) && (testScore ?? 0) >= 0.94 },
    },
    {
      id: "plant",
      title: "Plant your own points",
      setup: () => open({ model: "logistic", data: "blobs" }, { steps: 300, rate: 0.3, speed: 60 }),
      body: (
        <>
          <p>A model believes whatever its data says. Here it is already trained. Tap high in the amber ground to plant squares where only circles grew.</p>
          <p>The ground does not move yet. The new points are only data until the model trains on them. Then see whether a few strays can move the line, or whether it takes many.</p>
        </>
      ),
      controls: planting,
      goal: {
        text: "Plant three or more points, then train for another 100 steps.",
        met: is({ model: "logistic", data: "blobs" }) && sim.planted >= 3 && training.steps - sim.editedAt >= 100,
      },
    },
    {
      id: "memorise",
      title: "Learned, or only memorised?",
      setup: () => open({ model: "mlp", data: "spirals", noise: 0.4, hidden: 16, layers: 2 }, { test: true, speed: 60 }),
      body: (
        <>
          <p>Two noisy spirals and a big network. Press Play and compare the two accuracies. The solid points are for training, the hollow ones are held out.</p>
          <p>After a while the model bends around single stray points. It gets better at what it has seen, and no better at anything new. That is overfitting.</p>
          <p>Afterwards, try fewer neurons, or stop earlier, and see what that does to the gap.</p>
        </>
      ),
      controls: (
        <>
          {hiddenSlider}
          {heldOut}
        </>
      ),
      goal: {
        text: "Train until training accuracy is at least 95%, and 15 points or more above held-out accuracy.",
        met: is({ model: "mlp", data: "spirals" }) && trainScore !== null && testScore !== null && trainScore >= 0.95 && trainScore - testScore >= 0.15 - 1e-9,
      },
    },
  ];

  // ------------------------------------------------------------ words and numbers

  const errors = wrong.filter(Boolean).length;
  const errorText = `${errors} of ${train.length} training points wrong`;
  const status = !train.length
    ? "No training points. Plant some, or choose a pattern."
    : knn
      ? `Nothing to train: ${Math.min(k, train.length) === 1 ? "the nearest point decides" : `the ${Math.min(k, train.length)} nearest points vote`}. ${errorText}`
      : full
        ? `Paused after ${training.steps} steps. ${errorText}. Press Play for more`
        : training.steps === 0
          ? "Untrained. Press Play to start learning."
          : `Step ${training.steps}, ${active ? "training" : "paused"}. ${errorText}`;

  const sample = train[0];
  const example = sample && !knn ? { p: probability(model, sample.x, sample.y) } : null;
  const spot = cursor ?? [0, 0];
  const ink = { train: "var(--color-data-amber)", test: "var(--color-data-blue)" };
  const line = (key: "train" | "test", points: { x: number; y: number | null }[]) => ({
    name: key === "train" ? "Training" : "Held out",
    color: ink[key],
    dashed: key === "test",
    points: points.flatMap((p) => (p.y === null ? [] : [{ x: p.x, y: p.y }])),
  });

  return (
    <ModuleShell
      slug="decision-boundary"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawTerrain,
        tap2D: tapTerrain,
        onEvent: (e) => act(e.x, e.y),
        camera,
        onKey,
        keyHelp: "W A S D move the marker. 1 picks circles, 2 squares, 3 remove. Enter uses the marker.",
        label: `Ground whose height is the model's probability of a circle. Model: ${MODELS.find((m) => m.value === setup.model)!.label}. ${errorText}.${here ? ` At the marker: ${Math.round(here.p * 100)}% circle.` : ""}`,
      }}
      run={{ running: active, onToggle: toggle, onStep: step, onReset: reset, disabled: knn || !train.length }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-4 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
          <Stats>
            <Stat label="Training" value={percent(trainScore)} />
            <Stat label="Held out" value={percent(testScore)} />
            {knn ? <Stat label="k" value={String(k)} /> : <Stat label="Loss" value={training.loss.toFixed(3)} />}
          </Stats>
          {knn ? (
            <LineChart
              title="Accuracy for every k"
              xLabel="k ="
              series={[line("train", byK.map((r) => ({ x: r.k, y: r.train }))), line("test", byK.map((r) => ({ x: r.k, y: r.test })))]}
              markX={k}
              yMax={1}
              formatY={percent}
            />
          ) : (
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <LineChart
                title="Loss"
                xLabel="step"
                series={[line("train", training.history.map((r) => ({ x: r.step, y: r.loss })))]}
                yMin={0}
                formatY={(v) => String(Number(v.toPrecision(2)))}
              />
              <LineChart
                title="Accuracy"
                xLabel="step"
                series={[line("train", training.history.map((r) => ({ x: r.step, y: r.train }))), line("test", training.history.map((r) => ({ x: r.step, y: r.test })))]}
                yMin={0}
                yMax={1}
                formatY={percent}
              />
            </div>
          )}
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="Model">
            {modelChoice}
            {knn ? (
              kSlider
            ) : (
              <>
                {setup.model === "mlp" && (
                  <>
                    {hiddenSlider}
                    <Choice label="Hidden layers" value={setup.layers} options={[{ value: 1, label: "One" }, { value: 2, label: "Two" }]} onChange={(layers) => change({ layers })} />
                  </>
                )}
                {rateSlider}
                <Slider label="Steps per second" value={speed} min={2} max={240} step={2} onChange={setSpeed} />
              </>
            )}
          </ControlGroup>
          <ControlGroup title="Points">
            <Choice label="Pattern" value={setup.data} options={DATA} onChange={(data) => change({ data })} hint={datasets[setup.data].about} />
            <Slider label="Noise" value={setup.noise} min={0} max={1} step={0.05} format={(v) => v.toFixed(2)} onChange={(noise) => change({ noise })} hint="Pushes points out of place. Too much of it, and no model can be right." />
            <Slider label="Seed" value={setup.seed} min={1} max={50} step={1} onChange={(seed) => change({ seed })} hint="Another number gives other points and other starting weights." />
            {heldOut}
          </ControlGroup>
          <ControlGroup title="Plant and remove">
            {planting}
            <Toggle label="Hold new points out" checked={forTest} onChange={(on) => { setForTest(on); if (on) setShowTest(true); }} hint="New points are used for testing only, not for training." />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => { setRunning(false); setSim((s) => untrained(s.setup, [], [])); }}>Clear all points</Button>
              <Button onClick={() => { setRunning(false); setSim((s) => build(s.setup)); }}>Bring the pattern back</Button>
            </div>
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">A classifier learns from examples whose answers are known. Then it gives an answer for places it has never seen. Along with the answer it says how sure it is.</p>
          <ul>
            <li><strong>Logistic regression</strong> gives each direction a weight, adds things up, and turns the sum into a probability. The result is one smooth ramp.</li>
            <li><strong>A neural network</strong> does the same thing many times over, then combines the ramps. That is how the line gets corners and curves.</li>
            <li><strong>K-nearest neighbours</strong> keeps all the examples and lets the closest ones vote.</li>
          </ul>
          <h3>What you are looking at</h3>
          <p>The height of the ground is the probability of a circle, from 0 at the bottom to 1 at the top. The white line runs at exactly one half. Circles in low ground and squares on high ground are mistakes, and wear a coral ring.</p>
          <h3>What is real here</h3>
          <p>All three models are written from scratch and run in your browser. The ground is computed on a grid of 65 by 65 places and joined up in between. During training it is redrawn at most 20 times a second, while the model may take more steps than that.</p>
          <p>Each step uses all the training points. The network also keeps 90% of its last step, which is called momentum. Real projects have far more data, so they use small batches of it. The accuracy numbers are counted, point by point.</p>
          <Maths>
            <p>Logistic regression, for a place (x, y):</p>
            <Formula live={setup.model === "logistic" ? `σ(${net.params[0].toFixed(2)} · x + ${net.params[1].toFixed(2)} · y + ${net.params[2].toFixed(2)})` : undefined}>
              p = σ(w₁ · x + w₂ · y + b)
            </Formula>
            <p>σ squeezes any number into the range from 0 to 1. The network feeds the outputs of its tanh neurons into the same formula.</p>
            <p>The loss is large when the model is sure and wrong. For one point with label t (1 for a circle, 0 for a square):</p>
            <Formula live={example ? `first training point: t = ${sample.label}, p = ${example.p.toFixed(3)}` : undefined}>
              L = −t · log p − (1 − t) · log(1 − p)
            </Formula>
            <p>Backpropagation finds the slope of L for each weight, and gradient descent takes a step downhill. This model has {knn ? "no" : net.params.length} weights.</p>
            <p>K-nearest neighbours needs one line:</p>
            <Formula live={`k = ${k}, at (${spot.map((v) => v.toFixed(1)).join(", ")}): p = ${knnProbability(train, k, spot[0], spot[1]).toFixed(2)}`}>
              p = circles among the k nearest ÷ k
            </Formula>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Spam filters, medical tests, credit checks and photo tagging all sort things into groups. They use many more than two measurements, so nobody can draw their boundary. It is there all the same.</p>
        </>
      }
    />
  );
}

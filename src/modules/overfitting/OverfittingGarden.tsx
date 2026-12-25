"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import { clamp } from "@/lib/ml/math";
import {
  MAX_DEGREE,
  TEST_COUNT,
  bestDegree,
  drawData,
  growAll,
  predict,
  refits,
  shapes,
  wobble,
  type DataConfig,
  type ShapeId,
} from "@/lib/ml/regression";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawGarden, tapGarden } from "./draw";
import { quiz } from "./quiz";
import { CLIP, MAX_OTHERS, MAX_POINTS } from "./shared";

const loadScene = () => import("./scene").then((m) => m.createGarden);

const SHAPES = Object.entries(shapes).map(([value, s]) => ({ value: value as ShapeId, label: s.name }));
/** Smoothing strengths. Each notch is roughly three times the last. */
const RIDGES = [0, 1e-5, 1e-4, 1e-3, 3e-3, 0.01, 0.03, 0.1, 0.3, 1];
const MIN_POINTS = 8;
const MAX_NOISE = 0.4;
const MAX_SEED = 999;
const START: DataConfig = { shape: "wave", count: 14, noise: 0.25, seed: 26 };

const camera = {
  position: [4.4, 6.8, 13.2] as [number, number, number],
  target: [0.35, 1.7, 1.2] as [number, number, number],
  fov: 42,
  minDistance: 6,
  maxDistance: 28,
};

/** Errors below this are drawn as zero, so the log scale has a floor. */
const FLOOR = 0.01;
const fmt = (v: number) => (v < FLOOR * 1.001 ? "0.00" : v >= 1000 ? v.toExponential(1) : v >= 100 ? v.toFixed(0) : v.toFixed(2));

interface Extras {
  showTest: boolean;
  showTruth: boolean;
  showOthers: boolean;
}

export function OverfittingGarden() {
  const [cfg, setCfg] = useState<DataConfig>(START);
  const [degree, setDegree] = useState(1);
  const [ridgeAt, setRidgeAt] = useState(0);
  const [extras, setExtras] = useState<Extras>({ showTest: false, showTruth: false, showOthers: false });
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  const { showTest, showTruth, showOthers } = extras;
  const ridge = RIDGES[ridgeAt];

  const data = useMemo(() => drawData(cfg), [cfg]);
  const beds = useMemo(() => growAll(data, ridge), [data, ridge]);
  const others = useMemo(() => refits(cfg, degree, ridge, MAX_OTHERS), [cfg, degree, ridge]);
  const best = bestDegree(beds);
  const bed = beds[degree - 1];
  const spread = useMemo(() => wobble(others), [others]);
  const reach = useMemo(() => {
    let far = 0;
    for (let i = 0; i <= 200; i++) far = Math.max(far, Math.abs(predict(bed.fit, i / 100 - 1)));
    return far;
  }, [bed]);

  const full = degree === MAX_DEGREE;
  const active = running && !full;
  useSimLoop(active, speed, (n) => setDegree((d) => Math.min(d + n, MAX_DEGREE)));
  const pick = (d: number) => {
    setRunning(false);
    setDegree(clamp(Math.round(d), 1, MAX_DEGREE));
  };
  const toggle = () => {
    if (full) {
      setDegree(1);
      setRunning(true);
    } else setRunning(!running);
  };
  const replant = () => setCfg((c) => ({ ...c, seed: (c.seed % MAX_SEED) + 1 }));
  const setup = (d: number, more: Partial<Extras> = {}) => {
    setRunning(false);
    setCfg(START);
    setDegree(d);
    setRidgeAt(0);
    setExtras({ showTest: false, showTruth: false, showOthers: false, ...more });
  };

  const config = { shape: cfg.shape as string, n: cfg.count, noise: cfg.noise, seed: cfg.seed, d: degree, r: ridgeAt, test: showTest, truth: showTruth, more: showOthers };
  const whole = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  useSharedSetup(
    config,
    (c) =>
      Object.hasOwn(shapes, c.shape) &&
      whole(c.n, MIN_POINTS, MAX_POINTS) &&
      c.noise >= 0 &&
      c.noise <= MAX_NOISE &&
      whole(c.seed, 1, MAX_SEED) &&
      whole(c.d, 1, MAX_DEGREE) &&
      whole(c.r, 0, RIDGES.length - 1),
    (c) => {
      setRunning(false);
      setCfg({ shape: c.shape as ShapeId, count: c.n, noise: c.noise, seed: c.seed });
      setDegree(c.d);
      setRidgeAt(c.r);
      setExtras({ showTest: c.test, showTruth: c.truth, showOthers: c.more });
    },
  );

  const onKey = (e: KeyboardEvent) => {
    const act = {
      d: () => pick(degree + 1),
      w: () => pick(degree + 1),
      a: () => pick(degree - 1),
      s: () => pick(degree - 1),
      p: replant,
      t: () => setExtras({ ...extras, showTest: !showTest }),
    }[e.key.toLowerCase()];
    act?.();
    return !!act;
  };

  const state = useMemo(
    () => ({ shape: cfg.shape, data, beds, degree, best, others: showOthers ? others : [], showTest, showTruth }),
    [cfg.shape, data, beds, degree, best, others, showOthers, showTest, showTruth],
  );

  const degreeSlider = (
    <Slider label="Degree" value={degree} min={1} max={MAX_DEGREE} step={1} onChange={pick} hint="A higher degree allows more bends. Degree 1 is a straight line." />
  );
  const countSlider = (
    <Slider label="Training points" value={cfg.count} min={MIN_POINTS} max={MAX_POINTS} step={1} onChange={(count) => setCfg({ ...cfg, count })} />
  );
  const ridgeSlider = (
    <Slider
      label="Smoothing"
      value={ridgeAt}
      min={0}
      max={RIDGES.length - 1}
      step={1}
      format={(i) => (i ? String(RIDGES[i]) : "off")}
      onChange={setRidgeAt}
      hint="The price of large weights. Its usual name is regularisation."
    />
  );
  const testToggle = (
    <Toggle label="Show test points" checked={showTest} onChange={(on) => setExtras({ ...extras, showTest: on })} hint="Points the curve never learns from." />
  );
  const othersToggle = (
    <Toggle label="Show 12 other harvests" checked={showOthers} onChange={(on) => setExtras({ ...extras, showOthers: on })} hint="The same degree, fitted to 12 other sets of training points." />
  );
  const plantButton = <Button onClick={replant}>Plant new seeds</Button>;

  const lesson: LessonStep[] = [
    {
      id: "line",
      title: "Draw a curve through the flowers",
      setup: () => setup(1),
      body: (
        <>
          <p>Each amber flower is one measurement: an input from left to right, and a result as its height. Behind them is a simple pattern, blurred by random error.</p>
          <p>The amber line is a guess at that pattern. Right now it must be straight, so it misses badly. The short stems show each miss.</p>
          <p>The degree sets how many bends the curve may have: none at degree 1, one at degree 2, and so on. A curve that is too stiff to follow the pattern is underfitting.</p>
        </>
      ),
      controls: degreeSlider,
      goal: { text: "Raise the degree until the training error is below 0.25. The Step button adds one.", met: bed.trainMiss < 0.25 },
    },
    {
      id: "memorise",
      title: "More bends, fewer misses",
      setup: () => setup(3),
      body: (
        <>
          <p>If a few bends help, more must be better. Press Play and let the garden grow. Every bed is one real curve, with the newest at the front.</p>
          <p>Watch the training error in the chart. It only ever goes down. But look at what the ground is doing between the flowers.</p>
        </>
      ),
      controls: degreeSlider,
      goal: { text: "Keep growing until the curve hits every flower.", met: bed.trainMiss < 0.005 },
    },
    {
      id: "test",
      title: "The points it never saw",
      setup: () => setup(13, { showTest: true }),
      body: (
        <>
          <p>The blue diamonds are {TEST_COUNT} new measurements of the same pattern. The curve was not allowed to learn from them. They are the test.</p>
          <p>The curve that hit every flower does very badly here. It learned the random error by heart. This is called overfitting.</p>
          <p>In the chart, the blue test error first falls and later climbs. The lowest point is the curve that learned the most about the pattern.</p>
        </>
      ),
      controls: degreeSlider,
      goal: { text: "Find the degree with the lowest test error.", met: showTest && degree === best },
    },
    {
      id: "wobble",
      title: "What if the seeds were different?",
      setup: () => setup(10, { showOthers: true }),
      body: (
        <>
          <p>Imagine 12 other gardeners measuring the same pattern, each with their own flowers. The violet lines are the curves they would get.</p>
          <p>At degree 10 they swing far apart, most of all near the edges. There the curve depends more on luck than on the pattern. The wobble number says how far apart they are.</p>
          <p>Plant new seeds a few times too, and watch your own curve jump.</p>
        </>
      ),
      controls: (
        <>
          {degreeSlider}
          {plantButton}
        </>
      ),
      goal: { text: "Lower the degree until all the gardeners nearly agree: a wobble under 0.2.", met: showOthers && spread < 0.2 },
    },
    {
      id: "data",
      title: "More flowers calm the ground",
      setup: () => setup(12, { showTest: true }),
      body: (
        <>
          <p>Lowering the degree is one cure. Here is another. Leave the degree at 12 and give the curve more points to learn from.</p>
          <p>With flowers everywhere, there is no empty space left to swing through. A flexible model needs a lot of data.</p>
        </>
      ),
      controls: countSlider,
      goal: { text: "Get the test error below 0.3 at degree 12, only by adding training points.", met: degree >= 12 && ridge === 0 && bed.testMiss < 0.3 },
    },
    {
      id: "smooth",
      title: "Put a price on wild swings",
      setup: () => setup(12, { showTest: true }),
      body: (
        <>
          <p>Often you cannot get more data. Then you can charge the curve for large weights, because wild swings need them. This is called regularisation.</p>
          <p>The curve now has to balance two wishes: stay close to the flowers, and stay calm. Try a little, then try far too much.</p>
        </>
      ),
      controls: ridgeSlider,
      goal: { text: "Keep 14 points and degree 12. Use smoothing to get the test error below 0.3.", met: degree >= 12 && cfg.count === START.count && ridge > 0 && bed.testMiss < 0.3 },
    },
  ];

  const where = `Degree ${degree}`;
  const status = active
    ? `${where}, growing`
    : reach > CLIP
      ? `${where}. The curve is cut off here: it really reaches ${fmt(reach)}`
      : full
        ? `${where}, fully grown. Play starts again from degree 1`
        : `${where}. ${degree === 1 ? "A straight line" : "Press Step for one more bend"}`;

  const line = (get: (b: (typeof beds)[number]) => number) => beds.map((b) => ({ x: b.fit.degree, y: Math.max(get(b), FLOOR) }));
  const series = [
    { name: "Training error", color: "var(--color-data-amber)", points: line((b) => b.trainMiss) },
    ...(showTest
      ? [
          { name: "Test error", color: "var(--color-data-blue)", dashed: true, points: line((b) => b.testMiss) },
          { name: `Lowest test, degree ${best}`, color: "var(--color-data-teal)", points: [{ x: best, y: Math.max(beds[best - 1].testMiss, FLOOR) }] },
        ]
      : []),
  ];

  return (
    <ModuleShell
      slug="overfitting"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawGarden,
        tap2D: tapGarden,
        onEvent: (e) => pick(e.degree),
        camera,
        onKey,
        keyHelp: "W and S raise and lower the degree. P plants new seeds. T shows or hides the test points.",
        label: `A garden of fitted curves, one bed per degree up to ${degree}. The front curve has a training error of ${fmt(bed.trainMiss)}${showTest ? ` and a test error of ${fmt(bed.testMiss)}` : ""}.`,
      }}
      run={{ running: active, onToggle: toggle, onStep: () => pick(degree + 1), onReset: () => pick(1), stepLabel: "Step" }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <Stats>
            <Stat label="Training error" value={fmt(bed.trainMiss)} />
            <Stat
              label="Test error"
              value={showTest ? fmt(bed.testMiss) : "hidden"}
              tone={!showTest ? undefined : degree === best ? "good" : bed.testMiss > 2 * beds[best - 1].testMiss ? "bad" : undefined}
            />
            <Stat label="Wobble" value={fmt(spread)} />
          </Stats>
          <LineChart title="Error at every degree (log scale)" xLabel="degree" series={series} log yMin={FLOOR} markX={degree} formatY={fmt} />
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="The curve">
            {degreeSlider}
            {ridgeSlider}
            <Slider label="Degrees per second" value={speed} min={0.5} max={4} step={0.5} onChange={setSpeed} />
          </ControlGroup>
          <ControlGroup title="The flowers">
            <Choice label="True shape" value={cfg.shape} options={SHAPES} onChange={(shape) => setCfg({ ...cfg, shape })} hint={shapes[cfg.shape].about} />
            {countSlider}
            <Slider label="Noise" value={cfg.noise} min={0} max={MAX_NOISE} step={0.05} format={(v) => v.toFixed(2)} onChange={(noise) => setCfg({ ...cfg, noise })} hint="The size of the random error in each measurement." />
            <div className="flex flex-wrap items-center gap-3">
              {plantButton}
              <span className="tnum text-sm text-muted">Seed {cfg.seed}</span>
            </div>
          </ControlGroup>
          <ControlGroup title="What to show">
            {testToggle}
            <Toggle label="Show the true shape" checked={showTruth} onChange={(on) => setExtras({ ...extras, showTruth: on })} hint="A dashed line. In real life you never get to see it." />
            {othersToggle}
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">We look for a curve that comes close to the training points. The computer finds the best curve of each degree exactly: the one with the smallest average squared miss.</p>
          <p>More bends always fit the training points at least as well. But the points contain random error, and a curve with many bends starts to copy that too. So we keep some points apart and use them only to check.</p>
          <h3>What you are looking at</h3>
          <p>Every bed in the garden is one fitted curve, seen from the side. Beds with a low degree are at the back. The chosen degree stands at the front with the points on it. Stems join each point to the curve, and their length is the miss.</p>
          <p>The ground is green where a curve is close to the true shape and turns red where it is far away.</p>
          <h3>What is real here</h3>
          <p>All 14 curves are solved again whenever you change something. Test points never take part in the solving. The errors are the typical miss (root mean squared error), in the same units as the height.</p>
          <p>Wild curves can reach into the hundreds, so the picture cuts them off at a height of {CLIP} above and below the middle. The numbers are never cut off, except that errors under {FLOOR} are drawn at the bottom of the chart.</p>
          <p>We made up the true shape, so we can show it and colour the ground by it. With real data nobody knows it. Also, we pick the best degree by looking at the test points. In real projects a third set, called validation data, is used for choosing, so that the final test stays fair.</p>
          <p>Test error does not always make a neat U. Once a curve has more weights than points, many curves hit every flower and the solver takes the one with the smallest weights. With 8 to 12 points you can often see the test error fall again at the highest degrees. This is called double descent.</p>
          <Maths>
            <p>A curve of degree d is a weighted sum of simple building curves P, one for each degree:</p>
            <Formula live={`weights: ${bed.fit.weights.slice(0, 5).map((w) => w.toFixed(2)).join(", ")}${degree > 4 ? ", …" : ""}`}>
              f(x) = w₀ + w₁P₁(x) + … + w<sub>d</sub>P<sub>d</sub>(x)
            </Formula>
            <p>The P are Legendre polynomials. They describe the same curves as x, x², x³ and so on, but the computer can solve for them without losing precision.</p>
            <p>The solver picks the weights that make this as small as possible, where λ is the smoothing:</p>
            <Formula live={`${(bed.trainMiss ** 2).toFixed(4)} + ${ridge} × ${bed.fit.weights.slice(1).reduce((s, w) => s + w * w, 0).toPrecision(3)}`}>
              average of (f(x) − y)² + λ · (w₁² + … + w<sub>d</sub>²)
            </Formula>
            <p>Wobble is the standard deviation of the prediction across 12 fresh training sets, averaged over the garden as a root mean square. Its square is the variance in the phrase bias and variance.</p>
          </Maths>
          <h3>Where you meet it</h3>
          <p>A medical test that works in one hospital and fails in the next, or a trading rule that only worked last year: both may have learned noise. Checking on unseen data is the standard defence in all of machine learning.</p>
        </>
      }
    />
  );
}

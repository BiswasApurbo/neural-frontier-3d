"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import {
  RANGE,
  descendMany,
  landscapes,
  startRun,
  type LandscapeId,
  type OptimiserConfig,
  type Run,
  type Vec2,
} from "@/lib/ml/gradient";
import { clamp } from "@/lib/ml/math";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawValley, tapValley } from "./draw";
import { quiz } from "./quiz";

const loadScene = () => import("./scene").then((m) => m.createValley);

const LANDS = Object.entries(landscapes).map(([value, l]) => ({ value: value as LandscapeId, label: l.name }));
const camera = {
  position: [7.5, 9.5, 12.5] as [number, number, number],
  target: [0, 0.8, 0] as [number, number, number],
  minDistance: 5,
  maxDistance: 26,
};

interface Sim {
  land: LandscapeId;
  start: Vec2;
  run: Run;
  previous: Run | null;
}
const fresh = (land: LandscapeId, start: Vec2 = landscapes[land].start): Sim => ({
  land,
  start,
  run: startRun(landscapes[land], start),
  previous: null,
});

const fmt = (v: number) => (Math.abs(v) >= 1e4 ? v.toExponential(1) : v.toFixed(3));

export function GradientDescent() {
  const [cfg, setCfg] = useState<OptimiserConfig>({ learningRate: 0.1, momentum: 0 });
  const [sim, setSim] = useState<Sim>(() => fresh("bowl"));
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(8);
  const { land, run, previous } = sim;
  const over = run.status === "settled" || run.status === "diverged";
  const active = running && !over;

  useSimLoop(active, speed, (n) =>
    setSim((s) => ({ ...s, run: descendMany(landscapes[s.land], s.run, cfg, n) })),
  );

  /** Starts again and keeps the finished run as a blue trail to compare with. */
  const restart = (start: Vec2 = sim.start) =>
    setSim((s) => ({
      ...fresh(s.land, start),
      previous: s.run.steps > 0 ? s.run : s.previous,
    }));
  const toggle = () => {
    if (over) {
      restart();
      setRunning(true);
    } else setRunning(!running);
  };
  const step = () => {
    setRunning(false);
    setSim((s) => ({ ...s, run: descendMany(landscapes[s.land], s.run, cfg, 1) }));
  };
  const setup = (to: LandscapeId, learningRate: number, momentum = 0, start?: Vec2) => {
    setRunning(false);
    setCfg({ learningRate, momentum });
    setSim(fresh(to, start));
  };
  const config = { land: land as string, lr: cfg.learningRate, m: cfg.momentum, x: sim.start[0], y: sim.start[1] };
  useSharedSetup(
    config,
    (c) =>
      c.land in landscapes && c.lr > 0 && c.lr <= 2.5 && c.m >= 0 && c.m <= 0.99 && Math.abs(c.x) <= RANGE && Math.abs(c.y) <= RANGE,
    (c) => setup(c.land as LandscapeId, c.lr, c.m, [c.x, c.y]),
  );

  const drop = (w: Vec2) => {
    const at: Vec2 = [clamp(w[0], -RANGE, RANGE), clamp(w[1], -RANGE, RANGE)];
    restart([Number(at[0].toFixed(2)), Number(at[1].toFixed(2))]);
  };
  const onKey = (e: KeyboardEvent) => {
    const move = { w: [0, -0.2], s: [0, 0.2], a: [-0.2, 0], d: [0.2, 0] }[e.key.toLowerCase()];
    if (!move) return false;
    setRunning(false);
    drop([sim.start[0] + move[0], sim.start[1] + move[1]]);
    return true;
  };

  const state = useMemo(
    () => ({ land, run, previous, learningRate: cfg.learningRate }),
    [land, run, previous, cfg.learningRate],
  );

  const rate = (
    <Slider
      label="Learning rate"
      value={cfg.learningRate}
      min={0.01}
      max={2.5}
      step={0.01}
      format={(v) => v.toFixed(2)}
      onChange={(learningRate) => setCfg({ ...cfg, learningRate })}
      hint="How far the ball moves for a given slope."
    />
  );
  const momentum = (
    <Toggle
      label="Momentum"
      checked={cfg.momentum > 0}
      onChange={(on) => setCfg({ ...cfg, momentum: on ? 0.8 : 0 })}
      hint="Keep part of the previous step's speed, like a heavy ball."
    />
  );
  const place = (
    <>
      <Slider label="Start, west to east" value={sim.start[0]} min={-RANGE} max={RANGE} step={0.1} format={(v) => v.toFixed(1)} onChange={(x) => drop([x, sim.start[1]])} />
      <Slider label="Start, north to south" value={sim.start[1]} min={-RANGE} max={RANGE} step={0.1} format={(v) => v.toFixed(1)} onChange={(y) => drop([sim.start[0], y])} />
    </>
  );

  const lesson: LessonStep[] = [
    {
      id: "fog",
      title: "Find the lowest ground",
      setup: () => setup("bowl", 0.1),
      body: (
        <>
          <p>Imagine standing on a hillside in thick fog. You want to reach the bottom, but you can only feel the ground under your feet.</p>
          <p>So you take a step downhill, feel again, and take another. That is how most machines learn.</p>
          <p>Here, every spot on the ground is one possible setting of a model with two dials. The height is how wrong the model is with those dials. Low ground means good answers.</p>
        </>
      ),
      goal: { text: "Press Play and let the ball reach the bottom.", met: land === "bowl" && run.status === "settled" },
    },
    {
      id: "slope",
      title: "The slope is a compass",
      setup: () => setup("bowl", 0.25),
      body: (
        <>
          <p>The white arrow shows the next step. It always points straight downhill from where the ball is.</p>
          <p>Press Step a few times and watch the arrow. On steep ground it is long. Near the bottom it shrinks, so the ball slows down by itself.</p>
        </>
      ),
      goal: { text: "Take three single steps with the Step button.", met: land === "bowl" && run.steps >= 3 },
    },
    {
      id: "rate",
      title: "How big should a step be?",
      setup: () => setup("bowl", 0.02),
      body: (
        <>
          <p>The learning rate decides how far each step goes. Right now it is tiny. Press Play: the ball is going the right way, but it takes hundreds of steps.</p>
          <p>Raise the learning rate and run it again. The blue line keeps your previous try, so you can compare.</p>
        </>
      ),
      controls: rate,
      goal: { text: "Reach the bottom in 20 steps or fewer.", met: land === "bowl" && run.status === "settled" && run.steps <= 20 },
    },
    {
      id: "diverge",
      title: "Too big, and it all falls apart",
      setup: () => setup("bowl", 1.6),
      body: (
        <>
          <p>If bigger steps are faster, why not take huge ones? Try it. The ball jumps right over the bottom and lands on the other side.</p>
          <p>Past a certain size, every jump lands higher than the last. The loss grows without end. This is called divergence, and it ruins real training runs too.</p>
        </>
      ),
      controls: rate,
      goal: { text: "Find a learning rate that makes the ball fly off the map.", met: run.status === "diverged" },
    },
    {
      id: "momentum",
      title: "A heavy ball in a narrow ravine",
      setup: () => setup("ravine", 0.1),
      body: (
        <>
          <p>This ravine is steep across and almost flat along. The slope mostly points at the walls, so the ball drops to the floor fast and then crawls.</p>
          <p>Momentum lets the ball keep some of its speed. Pushes in the same direction add up, and pushes back and forth cancel out.</p>
        </>
      ),
      controls: (
        <>
          {momentum}
          {rate}
        </>
      ),
      goal: {
        text: "Turn momentum on and reach the bottom of the ravine in under 200 steps.",
        met: land === "ravine" && cfg.momentum > 0 && run.status === "settled" && run.steps < 200,
      },
    },
    {
      id: "valleys",
      title: "The wrong valley",
      setup: () => setup("valleys", 0.1),
      body: (
        <>
          <p>This land has two valleys, and one is much deeper. The ball only feels the slope beneath it, so it settles in whichever valley it rolls into.</p>
          <p>Press Play first. Then drop the ball somewhere else by tapping the ground, or by moving the sliders.</p>
        </>
      ),
      controls: place,
      goal: { text: "Get the ball to settle in the deeper valley.", met: land === "valleys" && run.status === "settled" && run.loss < 1 },
    },
  ];

  const status = {
    ready: "Ready. Press Play to let go of the ball.",
    moving: active ? `Step ${run.steps}, rolling` : `Step ${run.steps}, paused`,
    settled: `Settled after ${run.steps} steps, at a loss of ${fmt(run.loss)}`,
    diverged: `Diverged after ${run.steps} steps: the learning rate is too big`,
  }[run.status];

  const series = [
    { name: "This run", color: "var(--color-data-amber)", points: run.losses.map((y, x) => ({ x, y })) },
    ...(previous
      ? [{ name: "Previous run", color: "var(--color-data-blue)", dashed: true, points: previous.losses.map((y, x) => ({ x, y })) }]
      : []),
  ];

  return (
    <ModuleShell
      slug="gradient-descent"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawValley,
        tap2D: tapValley,
        onEvent: (e) => drop(e.w),
        camera,
        onKey,
        keyHelp: "W A S D move the starting point.",
        label: `A landscape called ${landscapes[land].name}. The ball is at height ${fmt(run.loss)}, where height is the model's error.`,
      }}
      run={{ running: active, onToggle: toggle, onStep: step, onReset: () => { setRunning(false); restart(); } }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <Stats>
            <Stat label="Loss" value={fmt(run.loss)} tone={run.status === "diverged" ? "bad" : run.status === "settled" ? "good" : undefined} />
            <Stat label="Steps" value={String(run.steps)} />
            <Stat label="Slope" value={fmt(Math.hypot(...run.gradient))} />
          </Stats>
          <LineChart title="Loss after each step" xLabel="step" series={series} yMin={0} formatY={(v) => (v >= 1e4 ? v.toExponential(0) : String(Number(v.toPrecision(2))))} />
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="Landscape">
            <Choice label="Shape" value={land} options={LANDS} onChange={(id) => { setRunning(false); setSim(fresh(id)); }} hint={landscapes[land].about} />
          </ControlGroup>
          <ControlGroup title="How the ball moves">
            {rate}
            {momentum}
            {cfg.momentum > 0 && (
              <Slider label="Momentum strength" value={cfg.momentum} min={0.1} max={0.98} step={0.01} format={(v) => v.toFixed(2)} onChange={(m) => setCfg({ ...cfg, momentum: m })} />
            )}
            <Slider label="Steps per second" value={speed} min={1} max={30} step={1} onChange={setSpeed} />
          </ControlGroup>
          <ControlGroup title="Where it starts">
            <p className="text-sm text-muted">Tap the ground to drop the ball there, or use the sliders.</p>
            {place}
            <Button onClick={() => drop(landscapes[land].start)}>Back to the usual start</Button>
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">A model has dials, called parameters. For every setting of the dials we can measure how wrong its answers are. That number is the loss.</p>
          <p>Gradient descent measures the slope of the loss at the current setting. The slope says which way is uphill. Then it turns every dial a little the other way, and repeats.</p>
          <h3>What you are looking at</h3>
          <p>Two dials make a flat map, and the loss gives it height. Real models have millions of dials. Nobody can draw that landscape, but the steps are computed in exactly this way.</p>
          <h3>What is real here</h3>
          <p>The ball is not a physics animation. Each position comes from the update rule below, and the line drawn between two positions only helps you follow it.</p>
          <Maths>
            <p>New dials = old dials − learning rate × slope:</p>
            <Formula live={`(${run.w.map((v) => v.toFixed(2)).join(", ")}) − ${cfg.learningRate} × (${run.gradient.map((v) => v.toFixed(2)).join(", ")})`}>
              w ← w − η · ∇L(w)
            </Formula>
            <p>With momentum, the ball keeps a share β of its last velocity:</p>
            <Formula live={`β = ${cfg.momentum}, v = (${run.velocity.map((v) => v.toFixed(3)).join(", ")})`}>
              v ← β · v − η · ∇L(w), &nbsp; w ← w + v
            </Formula>
            <p>On the round bowl the slope equals the distance from the centre. Each step multiplies that distance by 1 − η. Once η passes 2 the distance grows every time, which is why the ball flies off there.</p>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Nearly every neural network, from photo search to chat assistants, is trained with a version of this rule.</p>
        </>
      }
    />
  );
}

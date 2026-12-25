"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { LineChart } from "@/components/charts/LineChart";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, ControlGroup, Slider, Stat, Stats } from "@/components/ui/controls";
import {
  MODEL_BYTES,
  PARAMS,
  SAMPLE_BYTES,
  TRAIN_SIZE,
  advance,
  createFederation,
  finishRound,
  type Federation,
  type TrainConfig,
  type WorldConfig,
} from "@/lib/ml/federated";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawArchipelago, tapArchipelago } from "./draw";
import { IslandTable, KindLegend } from "./IslandTable";
import { quiz } from "./quiz";
import { bytes, percent } from "./shared";

const loadScene = () => import("./scene").then((m) => m.createArchipelago);

const camera = {
  position: [0, 14.4, 11.2] as [number, number, number],
  target: [0, 0, 0.85] as [number, number, number],
  minDistance: 5,
  maxDistance: 32,
  fitAspect: 1.55,
};

type Setup = WorldConfig & TrainConfig;
const START: Setup = { clients: 5, skew: 0, seed: 7, epochs: 3, learningRate: 0.3, dropout: 0 };

const whole = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;

export function FederatedLearning() {
  const [cfg, setCfg] = useState<Setup>(START);
  const [fed, setFed] = useState<Federation>(() => createFederation(START));
  const [selected, setSelected] = useState(-1);
  const [rounds, setRounds] = useState(20);
  const [speed, setSpeed] = useState(1.5);
  const [running, setRunning] = useState(false);
  const done = fed.phase === "averaged" && fed.round >= rounds;
  const active = running && !done;

  useSimLoop(active, speed, (n) =>
    setFed((f) => {
      let g = f;
      for (let i = 0; i < n && !(g.phase === "averaged" && g.round >= rounds); i++) g = advance(g, cfg);
      return g;
    }),
  );

  const restart = (next: Setup = cfg) => setFed(createFederation(next));
  /** The islands themselves change, so the run has to start over. */
  const world = (part: Partial<WorldConfig>) => {
    const next = { ...cfg, ...part };
    setCfg(next);
    setSelected((s) => (s < next.clients ? s : -1));
    restart(next);
  };
  const setup = (part: Partial<Setup> = {}) => {
    const next = { ...START, ...part };
    setRunning(false);
    setRounds(20);
    setSpeed(1.5);
    setCfg(next);
    setSelected(-1);
    restart(next);
  };
  const toggle = () => {
    if (done) {
      restart();
      setRunning(true);
    } else setRunning(!running);
  };
  const step = () => {
    setRunning(false);
    setFed((f) => advance(f, cfg));
  };
  const jump = () => {
    setRunning(false);
    setFed((f) => finishRound(f, cfg));
  };

  const config = {
    n: cfg.clients, skew: cfg.skew, drop: cfg.dropout, epochs: cfg.epochs, lr: cfg.learningRate, seed: cfg.seed, rounds,
  };
  useSharedSetup(
    config,
    (c) =>
      whole(c.n, 2, 10) && c.skew >= 0 && c.skew <= 1 && c.drop >= 0 && c.drop <= 1 && whole(c.epochs, 1, 20) &&
      c.lr >= 0.01 && c.lr <= 1 && whole(c.seed, 1, 99) && whole(c.rounds, 5, 60),
    (c) => {
      setup({ clients: c.n, skew: c.skew, dropout: c.drop, epochs: c.epochs, learningRate: c.lr, seed: c.seed });
      setRounds(c.rounds);
    },
  );

  const onKey = (e: KeyboardEvent) => {
    const move = { a: -1, w: -1, d: 1, s: 1 }[e.key.toLowerCase()];
    if (!move) return false;
    // The server island sits at -1, just before island 0.
    setSelected((s) => ((s + 1 + move + cfg.clients + 1) % (cfg.clients + 1)) - 1);
    return true;
  };

  const state = useMemo(() => ({ fed, selected, pace: Math.min(0.9, 0.85 / speed) }), [fed, selected, speed]);

  const latest = fed.history[fed.history.length - 1];
  const largest = fed.islands.reduce((best, p, i) => (p.length > fed.islands[best].length ? i : best), 0);
  const sent = fed.bytesDown + fed.bytesUp;
  const arrived = fed.models.filter((m) => m?.delivered).length;
  const chosen = selected >= 0 ? fed.models[selected] : null;

  const clients = (
    <Slider label="Number of islands" value={cfg.clients} min={2} max={10} step={1} onChange={(n) => world({ clients: n })} />
  );
  const skew = (
    <Slider
      label="How different the islands are"
      value={cfg.skew}
      min={0}
      max={1}
      step={0.05}
      format={percent}
      onChange={(v) => world({ skew: v })}
      hint={cfg.clients < 4 ? "0% is a fair mix everywhere. At 100% each kind lives on one island only." : "0% is a fair mix everywhere. At 100% each island has one kind only."}
    />
  );
  const dropout = (
    <Slider label="Chance a boat is lost" value={cfg.dropout} min={0} max={1} step={0.05} format={percent} onChange={(v) => setCfg({ ...cfg, dropout: v })} />
  );
  const epochs = (
    <Slider
      label="Local epochs"
      value={cfg.epochs}
      min={1}
      max={20}
      step={1}
      onChange={(v) => setCfg({ ...cfg, epochs: v })}
      hint="How many times an island goes through its own shells before sending."
    />
  );
  const rate = (
    <Slider label="Learning rate" value={cfg.learningRate} min={0.01} max={1} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => setCfg({ ...cfg, learningRate: v })} />
  );
  const table = <IslandTable fed={fed} selected={selected} onSelect={(i) => setSelected(i === selected ? -1 : i)} />;
  const roundButton = <Button onClick={jump}>Run one whole round</Button>;
  const driftChart = (
    <LineChart
      title="Average drift per round"
      xLabel="round"
      yMin={0}
      series={[{ name: "Distance from the shared model", color: "var(--color-text)", points: fed.history.slice(1).map((h) => ({ x: h.round, y: h.drift })) }]}
      empty="Finish a round to see the drift."
    />
  );

  const lesson: LessonStep[] = [
    {
      id: "home",
      title: "The data stays at home",
      setup: () => setup(),
      body: (
        <>
          <p>Each outer island has its own private collection of shells. There are four kinds, and a shell&apos;s place on the island shows its two measurements.</p>
          <p>We want one model that can name any shell. The usual way is to pile all the data up in one place. Here nobody is allowed to ship shells.</p>
          <p>So the model travels instead. Press Step to follow one round: the server sends its model out, every island trains its copy, the copies sail back, and the server averages them.</p>
          <p>The ground colour shows which kind a model expects at each spot.</p>
        </>
      ),
      controls: <KindLegend />,
      goal: { text: "Finish one full round. That takes four steps.", met: fed.round >= 1 },
    },
    {
      id: "average",
      title: "Bigger islands count more",
      setup: () => setup(),
      body: (
        <>
          <p>How do you merge several models into one? Take each number inside the model and average it across the islands.</p>
          <p>Fairly, though. An island with 100 shells has seen more than an island with 48, so its numbers get more weight in the average.</p>
          <p>Run a round and read the signs when the boats arrive. The share adds up to 100% over all islands, give or take rounding.</p>
        </>
      ),
      controls: (
        <>
          {roundButton}
          {table}
        </>
      ),
      goal: {
        text: "Finish a round, then choose the island that counts the most. Tap it, or use the table.",
        met: fed.round >= 1 && selected === largest,
      },
    },
    {
      id: "talk",
      title: "Talk less, study more",
      setup: () => setup({ epochs: 1, learningRate: 0.05 }),
      body: (
        <>
          <p>The model here is {PARAMS} numbers, or {MODEL_BYTES} bytes. Every trip costs that much, in both directions. On a phone network, trips are often the slow part.</p>
          <p>Right now each island goes through its shells only once before it sends. Press Play and see how many bytes it takes to reach 90%.</p>
          <p>Then raise the local epochs and press Reset. Islands that study longer between trips need fewer trips.</p>
        </>
      ),
      controls: (
        <>
          {epochs}
          {roundButton}
        </>
      ),
      goal: {
        text: "Reach 90% right answers with 5 KB sent or less.",
        met: fed.history.some((h) => h.round > 0 && h.accuracy >= 0.9 && h.bytesDown + h.bytesUp <= 5000),
      },
    },
    {
      id: "drift",
      title: "When islands see different worlds",
      setup: () => setup(),
      body: (
        <>
          <p>So far each island had a fair mix of shells. Real devices are not like that. Your phone knows your photos, not everybody&apos;s.</p>
          <p>Drag the slider to 100% and take two steps, so the islands train. Look at the ground: each island now paints itself in the one colour it knows.</p>
          <p>The white pole shows how far an island&apos;s model has moved from the shared one. This is called client drift. Keep going for some rounds: the average does recover, but it takes longer.</p>
        </>
      ),
      controls: (
        <>
          {skew}
          {table}
          {driftChart}
        </>
      ),
      goal: {
        text: "Make an island get all of its own shells right, but 30% or fewer of the test shells.",
        met: fed.phase !== "ready" && fed.models.some((m) => !!m && m.drift > 0 && m.localAccuracy === 1 && m.testAccuracy <= 0.3),
      },
    },
    {
      id: "storm",
      title: "Boats get lost",
      setup: () => setup({ clients: 8, skew: 1, dropout: 0.5 }),
      body: (
        <>
          <p>Phones run out of battery and lose their signal. Here every boat has a 50% chance of sinking on the way back.</p>
          <p>The server averages whatever arrives. When all the islands with one kind of shell are missing, the shared model forgets that kind for a while, and the accuracy jumps around.</p>
          <p>Try 100% too. With no boats at all, the shared model stays exactly as it was.</p>
        </>
      ),
      controls: (
        <>
          {dropout}
          {roundButton}
        </>
      ),
      goal: { text: "Lose at least 10 boats and still reach 90% right answers.", met: fed.lost >= 10 && latest.accuracy >= 0.9 },
    },
    {
      id: "private",
      title: "What is private, and what is not",
      setup: () => setup({ skew: 1 }),
      body: (
        <>
          <p>The blue dashed line is a model trained with all the shells in one place. It is computed alongside, only so you can compare.</p>
          <p>The islands start far behind it and slowly close the gap, without one shell leaving home.</p>
          <p>Be careful with the word private. Model numbers are made from data, and a clever attacker can sometimes work out hints about that data from them. Real systems add extra protection on top.</p>
        </>
      ),
      controls: (
        <>
          {epochs}
          {roundButton}
        </>
      ),
      goal: {
        text: "With fully different islands, run at least 5 rounds and get within 2 points of the blue line.",
        met: cfg.skew === 1 && fed.round >= 5 && latest.pooledAccuracy - latest.accuracy <= 0.02 + 1e-9,
      },
    },
  ];

  const status = {
    ready: "Ready, with an untrained model on the server",
    sent: `Round ${fed.round + 1}: every island received the shared model`,
    trained: `Round ${fed.round + 1}: islands trained on their own shells`,
    uploaded: arrived ? `Round ${fed.round + 1}: ${arrived} of ${cfg.clients} boats reached the server` : `Round ${fed.round + 1}: every boat was lost`,
    averaged: latest.arrived
      ? `Round ${fed.round} done: ${latest.arrived} ${latest.arrived === 1 ? "model" : "models"} averaged, ${percent(latest.accuracy)} right`
      : `Round ${fed.round} done: nothing arrived, so the model is unchanged`,
  }[fed.phase];

  const kb = (v: number) => (v === 0 ? "0" : v.toFixed(v < 1 ? 2 : v < 10 ? 1 : 0));
  const show = chosen ?? fed.models[0];
  const showAt = chosen ? selected : 0;

  return (
    <ModuleShell
      slug="federated-learning"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawArchipelago,
        tap2D: tapArchipelago,
        onEvent: (e) => setSelected(e.island),
        camera,
        onKey,
        keyHelp: "A and D choose an island.",
        label: `A server island surrounded by ${cfg.clients} islands with private data. ${status}. ${selected < 0 ? "The server island is chosen." : `Island ${selected + 1} is chosen.`}`,
      }}
      run={{ running: active, onToggle: toggle, onStep: step, onReset: () => { setRunning(false); restart(); } }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-[12.5rem_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="sm:col-span-2 lg:col-span-1">
            <Stats>
              <Stat label="Round" value={String(fed.round)} />
              <Stat label="Right" value={percent(latest.accuracy)} />
              <Stat label="Data at home" value={bytes(TRAIN_SIZE * SAMPLE_BYTES)} />
              <Stat label="Data sent" value="0 B" />
              <Stat label="Models sent" value={bytes(sent)} />
            </Stats>
          </div>
          <LineChart
            title="Right answers on test shells"
            xLabel="round"
            yMin={0}
            yMax={1}
            formatY={percent}
            series={[
              { name: "Shared model", color: "var(--color-data-amber)", points: fed.history.map((h) => ({ x: h.round, y: h.accuracy })) },
              { name: "All data in one place", color: "var(--color-data-blue)", dashed: true, points: fed.history.map((h) => ({ x: h.round, y: h.pooledAccuracy })) },
            ]}
          />
          <LineChart
            title="Model traffic so far, in KB"
            xLabel="round"
            yMin={0}
            formatY={kb}
            series={[
              { name: "To islands", color: "var(--color-data-teal)", points: fed.history.map((h) => ({ x: h.round, y: h.bytesDown / 1000 })) },
              { name: "To server", color: "var(--color-data-violet)", dashed: true, points: fed.history.map((h) => ({ x: h.round, y: h.bytesUp / 1000 })) },
            ]}
          />
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="The islands">
            {clients}
            {skew}
            <Slider label="Seed" value={cfg.seed} min={1} max={99} step={1} onChange={(seed) => world({ seed })} hint="Another seed gives other shells and another first model." />
            <KindLegend />
          </ControlGroup>
          <ControlGroup title="Training">
            {epochs}
            {rate}
            {dropout}
          </ControlGroup>
          <ControlGroup title="The run">
            <Slider label="Rounds" value={rounds} min={5} max={60} step={5} onChange={setRounds} hint="Play stops after this many rounds." />
            <Slider label="Phases per second" value={speed} min={0.5} max={12} step={0.5} format={(v) => v.toFixed(1)} onChange={setSpeed} />
            {roundButton}
          </ControlGroup>
          <ControlGroup title="Island by island">
            {table}
            {driftChart}
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">Normally you bring the data to the model. Federated learning brings the model to the data. Each device trains a copy on what it has, and sends back only the changed numbers.</p>
          <p>A server averages the copies into a new shared model. Then the next round begins.</p>
          <h3>What you are looking at</h3>
          <p>Shells on an island are its private data. The ground colour is that island&apos;s model: the kind it would name at each spot, mixed by how sure it is. The round picture above a boat is the model it carries.</p>
          <p>The white pole is the distance between the island&apos;s model and the shared model it was sent. A bigger picture above a returning boat means it counts for more.</p>
          <h3>What is real here</h3>
          <p>Every island trains a real neural network with 8 hidden units, by gradient descent on its own shells. The averaging, the lost boats and the blue comparison line are all computed. So are the map colours.</p>
          <p>The shells are made-up points, drawn from a seed. The accuracy is measured on 400 other shells that no island has seen.</p>
          <p>One thing is unusual: this model is so small and the data so little that the model traffic soon passes the size of the data. The point is that the data did not move, not that bytes were saved.</p>
          <p>Federated learning alone is not a full privacy guarantee. Model updates can leak hints about the data behind them. Secure aggregation hides single updates from the server, and differential privacy adds noise to limit what can be learned about one person. Neither is simulated here.</p>
          <Maths>
            <p>The new shared model is the average of the K models that arrived, weighted by their number of samples:</p>
            <Formula
              live={
                fed.phase === "averaged" && latest.arrived
                  ? `w = ${fed.models.flatMap((m, i) => (m?.delivered ? [`${fed.islands[i].length}·w${i + 1}`] : [])).join(" + ")}, all ÷ ${fed.models.reduce((s, m, i) => s + (m?.delivered ? fed.islands[i].length : 0), 0)}`
                  : "Finish a round to see the live numbers."
              }
            >
              w ← Σ (nₖ / n) · wₖ
            </Formula>
            <p>Drift is the straight-line distance between two models, over all {PARAMS} numbers:</p>
            <Formula live={show ? `island ${showAt + 1}: ${show.drift.toFixed(3)}` : "Run a round to see the live numbers."}>
              driftₖ = ‖ wₖ − w ‖
            </Formula>
            <p>Bytes sent are counted from the model: {PARAMS} numbers of 4 bytes, once down to every island and once up for every boat that arrives. A lost boat is not counted as sent.</p>
            <Formula live={`${bytes(fed.bytesDown)} down + ${bytes(fed.bytesUp)} up = ${bytes(sent)}`}>
              {PARAMS} × 4 = {MODEL_BYTES} bytes per trip
            </Formula>
            <p>In the first rounds the drift is large even on fair islands, because every copy has a lot to learn. The difference shows later: fair islands end up agreeing, and different islands keep pulling apart.</p>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Phone keyboards use it to learn new words without uploading what you type. Hospitals have used it to train a shared model without sharing patient records.</p>
        </>
      }
    />
  );
}

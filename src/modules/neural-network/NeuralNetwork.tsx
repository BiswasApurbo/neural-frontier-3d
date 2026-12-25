"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { BarList } from "@/components/charts/BarList";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Stat, Stats, Toggle } from "@/components/ui/controls";
import { GRID, PAD } from "@/lib/ml/digits";
import { argmax } from "@/lib/ml/math";
import { forward, parameterCount, probabilities, type Network } from "@/lib/ml/network";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { DrawPad, NumberPicture } from "./DrawPad";
import { drawCathedral, tapCathedral } from "./draw";
import {
  networkInput, samples, samplesRight, stroke, teach, testAccuracy, testedOn, trained, trainedOn, untrained, type Selected,
} from "./model";
import { quiz } from "./quiz";

const loadScene = () => import("./scene").then((m) => m.createCathedral);

const camera = {
  position: [-8.2, 7.4, 12.6] as [number, number, number],
  target: [0.3, 3.3, 0.2] as [number, number, number],
  minDistance: 5,
  maxDistance: 28,
  fitAspect: 1.5,
};
/** A clearly written 3. The other 3 is one the network gets wrong, which the last step uses. */
const START = 7;
const LAYER_NAMES = ["Picture", "First layer", "Second layer", "Answer"];
const LAYER_SIZES = [GRID * GRID, 32, 16, 10];
const percent = (v: number) => `${(v * 100).toFixed(v > 0.995 || v < 0.1 ? 1 : 0)}%`;

type Weights = "trained" | "untrained" | "taught";

export function NeuralNetwork() {
  const [ink, setInk] = useState<Float32Array>(samples[START].ink);
  const [source, setSource] = useState<number | "drawn" | "blank">(START);
  const [stage, setStage] = useState(3);
  const [stepped, setStepped] = useState(false);
  const [running, setRunning] = useState(false);
  const [weights, setWeights] = useState<Weights>("trained");
  const [taught, setTaught] = useState<{ net: Network; note: string }>({ net: trained, note: "" });
  const [lessonDigit, setLessonDigit] = useState(4);
  const [tidy, setTidy] = useState(true);
  const [speckle, setSpeckle] = useState(0);
  const [selected, setSelected] = useState<Selected | null>(null);

  const net = weights === "trained" ? trained : weights === "untrained" ? untrained : taught.net;
  const input = useMemo(() => networkInput(ink, tidy, speckle), [ink, tidy, speckle]);
  const pass = useMemo(() => forward(net, input), [net, input]);
  const right = useMemo(() => samplesRight(net), [net]);
  const p = probabilities(pass);
  const best = argmax(p);
  const view = useMemo(() => ({ net, pass, stage, selected }), [net, pass, stage, selected]);

  const advance = () =>
    setStage((s) => {
      if (s >= 3) return 0;
      return s + 1;
    });
  useSimLoop(running, 0.9, () => {
    if (stage >= 3) setRunning(false);
    else setStage(stage + 1);
  });

  const show = (i: number) => {
    setInk(samples[i].ink);
    setSource(i);
    setStage(3);
  };
  const draw = (from: [number, number], to: [number, number]) => {
    setInk((now) => stroke(now, from, to));
    setSource("drawn");
    setRunning(false);
    setStage(3);
  };
  const clear = () => {
    setInk(new Float32Array(PAD * PAD));
    setSource("blank");
  };
  const reset = () => {
    setRunning(false);
    setWeights("trained");
    setTaught({ net: trained, note: "" });
    setTidy(true);
    setSpeckle(0);
    setSelected(null);
    setStepped(false);
    show(START);
  };
  const setup = (sample: number, to: Weights = "trained", atStage = 3) => {
    setRunning(false);
    setWeights(to);
    setTidy(true);
    setSpeckle(0);
    setSelected(null);
    setStepped(false);
    show(sample);
    setStage(atStage);
  };

  const config = {
    digit: typeof source === "number" ? source : START,
    weights: weights === "untrained" ? "untrained" : "trained",
    tidy,
    speckle,
  };
  useSharedSetup(
    config,
    (c) => Number.isInteger(c.digit) && c.digit >= 0 && c.digit < 20 && ["trained", "untrained"].includes(c.weights) && c.speckle >= 0 && c.speckle <= 0.6,
    (c) => {
      setup(c.digit, c.weights as Weights);
      setTidy(c.tidy);
      setSpeckle(c.speckle);
    },
  );

  const onKey = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const move = { a: [0, -1], d: [0, 1], w: [-1, 0], s: [1, 0] }[key];
    if (e.key === "Escape") {
      setSelected(null);
      return true;
    }
    if (!move) return false;
    setSelected((now) => {
      if (!now) return { layer: 1, index: 0 };
      const layer = Math.min(Math.max(now.layer + move[0], 1), 3);
      const n = LAYER_SIZES[layer];
      const index = layer === now.layer ? (now.index + move[1] + n) % n : Math.min(now.index, n - 1);
      return { layer, index };
    });
    return true;
  };

  const pad = (
    <div className="space-y-3">
      <DrawPad ink={ink} onStroke={draw} />
      <Button onClick={clear}>Clear the pad</Button>
    </div>
  );
  const examples = (
    <fieldset>
      <legend className="mb-1.5 font-medium">Example digits</legend>
      <div className="grid grid-cols-10 gap-1">
        {samples.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Example ${s.label}, version ${(i % 2) + 1}`}
            aria-pressed={source === i}
            onClick={() => show(i)}
            className="min-h-9 rounded border border-line text-sm text-muted hover:border-line-strong hover:text-text aria-pressed:border-amber aria-pressed:text-text"
            style={{ gridRow: (i % 2) + 1 }}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-muted">Real handwriting the network never saw while training.</p>
    </fieldset>
  );
  const weightChoice = (
    <Choice
      label="Weights"
      value={weights}
      options={[
        { value: "trained", label: "Trained" },
        { value: "untrained", label: "Random" },
        ...(taught.note ? [{ value: "taught" as const, label: "Taught by you" }] : []),
      ]}
      onChange={setWeights}
      hint={`This network reads ${right} of the 20 examples correctly.`}
    />
  );
  const picker = (
    <Choice
      label="Inspect a neuron in"
      value={selected?.layer ?? 0}
      options={[
        { value: 0, label: "None" },
        { value: 1, label: "First layer" },
        { value: 2, label: "Second layer" },
        { value: 3, label: "Answer" },
      ]}
      onChange={(layer) => setSelected(layer === 0 ? null : { layer, index: Math.min(selected?.index ?? 0, LAYER_SIZES[layer] - 1) })}
    />
  );
  const inspector = (
    <div className="space-y-3">
      {picker}
      {selected && (
        <>
          <Slider
            label="Neuron"
            value={selected.index + (selected.layer === 3 ? 0 : 1)}
            min={selected.layer === 3 ? 0 : 1}
            max={LAYER_SIZES[selected.layer] - (selected.layer === 3 ? 1 : 0)}
            step={1}
            onChange={(v) => setSelected({ layer: selected.layer, index: v - (selected.layer === 3 ? 0 : 1) })}
          />
          <div className="flex items-start gap-4">
            <NumberPicture
              values={net.layers[selected.layer - 1].weights.subarray(
                selected.index * LAYER_SIZES[selected.layer - 1],
                (selected.index + 1) * LAYER_SIZES[selected.layer - 1],
              )}
              columns={selected.layer === 1 ? GRID : 8}
              label="The weights of this neuron. Amber adds to its sum, blue takes away."
            />
            <div className="text-sm">
              <p>
                {selected.layer === 1
                  ? "Ink on the amber squares wakes this neuron up. Ink on the blue squares quiets it."
                  : "Each square is one neuron in the layer before. Amber ones push this neuron up, blue ones hold it down."}
              </p>
              <p className="tnum mt-2 text-muted">
                Sum {pass.sums[selected.layer - 1][selected.index].toFixed(2)}, passes on{" "}
                {selected.layer === 3 ? percent(p[selected.index]) : pass.activations[selected.layer][selected.index].toFixed(2)}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const lesson: LessonStep[] = [
    {
      id: "numbers",
      title: "A picture is a grid of numbers",
      setup: () => setup(START),
      body: (
        <>
          <p>You can read a handwritten 3 without thinking. For a computer, it is only a grid of squares, each with a number for how dark it is.</p>
          <p>The glowing window at the front of the cathedral shows the 196 numbers this network receives. Pick another example and watch it change.</p>
        </>
      ),
      controls: examples,
      goal: { text: "Show the network a different digit.", met: typeof source === "number" && samples[source].label !== 3 },
    },
    {
      id: "neuron",
      title: "A neuron adds things up",
      setup: () => setup(START),
      body: (
        <>
          <p>Each ball on an arch is a neuron. It looks at every number from the layer before, multiplies each one by a weight, and adds them all up.</p>
          <p>The weights decide what it cares about. Tap a neuron on the first arch, or choose one below, to see its weights laid out as a picture.</p>
        </>
      ),
      controls: inspector,
      goal: { text: "Inspect a neuron in the first layer.", met: selected?.layer === 1 },
    },
    {
      id: "layers",
      title: "Layer by layer",
      setup: () => setup(START, "trained", 0),
      body: (
        <>
          <p>The network works in order. The first layer reacts to small patterns of ink. The second combines those reactions. The last layer turns them into an answer.</p>
          <p>Press Next layer to let the signal through one arch at a time. Amber lines push the next neuron up, blue lines hold it down. Only the strongest are drawn.</p>
        </>
      ),
      goal: { text: "Bring the signal all the way to the answer with the Next layer button.", met: stepped && stage === 3 },
    },
    {
      id: "confidence",
      title: "The answer comes with a confidence",
      setup: () => setup(START),
      body: (
        <>
          <p>The network never just says 3. It gives every digit a share, and the shares add up to 100%. The tallest candle on the altar is its best guess.</p>
          <p>Now draw your own. Clear the pad first, then draw one large digit.</p>
        </>
      ),
      controls: pad,
      goal: { text: "Draw a digit that the network is at least 90% sure about.", met: source === "drawn" && p[best] >= 0.9 },
    },
    {
      id: "training",
      title: "Where the skill comes from",
      setup: () => setup(START),
      body: (
        <>
          <p>Nobody wrote rules for what a 3 looks like. The network began with random weights, then saw {trainedOn.toLocaleString("en")} labelled digits many times. After each batch, gradient descent nudged every weight a little.</p>
          <p>On {testedOn.toLocaleString("en")} digits kept aside for testing, it now gets {(testAccuracy * 100).toFixed(1)}% right. Switch to random weights to see how it read before training.</p>
        </>
      ),
      controls: weightChoice,
      goal: { text: "Switch to the random weights and look at its guess.", met: weights === "untrained" },
    },
    {
      id: "limits",
      title: "How to confuse it",
      setup: () => setup(14),
      body: (
        <>
          <p>The network has no idea what a digit is. It only knows patterns of ink like the ones it was trained on. Unusual input can leave it guessing, or make it confidently wrong.</p>
          <p>Add speckles to this 7 and watch it turn into a very confident 3. The network slips on real handwriting too: it reads the first 3 among the examples as a 5.</p>
        </>
      ),
      controls: (
        <>
          {examples}
          <Slider label="Speckles" value={speckle} min={0} max={0.6} step={0.05} format={(v) => v.toFixed(2)} onChange={setSpeckle} />
          {pad}
        </>
      ),
      goal: {
        text: "Make the network read one of the example digits wrongly.",
        met: weights === "trained" && typeof source === "number" && best !== samples[source].label,
      },
    },
  ];

  const status = running
    ? `The signal has reached: ${LAYER_NAMES[stage].toLowerCase()}`
    : stage < 3
      ? `Stopped at: ${LAYER_NAMES[stage].toLowerCase()}`
      : source === "blank"
        ? "The pad is empty, but the network still has to answer"
        : `Best guess: ${best}, with ${percent(p[best])} confidence`;

  return (
    <ModuleShell
      slug="neural-network"
      view={{
        state: view,
        create3D: loadScene,
        draw2D: drawCathedral,
        tap2D: tapCathedral,
        onEvent: (e) => setSelected(e.at),
        camera,
        onKey,
        keyHelp: "A and D choose a neuron, W and S change layer, Escape clears the choice.",
        label: `A neural network drawn as a cathedral with four layers. It reads the picture as ${best} with ${percent(p[best])} confidence.`,
      }}
      run={{
        running,
        onToggle: () => {
          if (!running && stage >= 3) setStage(0);
          setRunning(!running);
        },
        onStep: () => {
          setRunning(false);
          setStepped(true);
          advance();
        },
        stepLabel: stage >= 3 ? "Start over" : "Next layer",
        onReset: reset,
      }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="space-y-4">
            <Stats>
              <Stat label="Best guess" value={stage >= 3 ? String(best) : "–"} />
              <Stat label="Confidence" value={stage >= 3 ? percent(p[best]) : "–"} />
              <Stat label="Examples right" value={`${right} of 20`} tone={right >= 16 ? "good" : "bad"} />
            </Stats>
            <div className="flex items-center gap-3">
              <div className="w-20 [&_canvas]:w-20">
                <NumberPicture values={input} columns={GRID} label="What the network sees: the drawing as 14 by 14 numbers." />
              </div>
              <p className="max-w-48 text-sm text-muted">What the network sees: 14 × 14 numbers.</p>
            </div>
          </div>
          <BarList
            title="Confidence for each digit"
            max={1}
            format={percent}
            items={Array.from(p, (v, i) => ({ name: String(i), value: stage >= 3 ? v : 0, strong: stage >= 3 && i === best }))}
          />
        </div>
      }
      sandbox={
        <>
          <ControlGroup title="Picture">
            {pad}
            {examples}
            <Slider label="Speckles" value={speckle} min={0} max={0.6} step={0.05} format={(v) => v.toFixed(2)} onChange={setSpeckle} hint="Random noise added to every square." />
            <Toggle
              label="Centre the drawing first"
              checked={tidy}
              onChange={setTidy}
              hint="The training digits were all centred and the same size. Turn this off, draw in a corner, and see how much that matters."
            />
          </ControlGroup>
          <ControlGroup title="Look inside">{inspector}</ControlGroup>
          <ControlGroup title="Weights">
            {weightChoice}
            <Choice
              label="Teach it: this picture is a"
              value={lessonDigit}
              options={Array.from({ length: 10 }, (_, i) => ({ value: i, label: String(i) }))}
              onChange={setLessonDigit}
              hint="Runs real training steps on this one picture until the network agrees. Watch what it does to the 20 examples."
            />
            <Button
              disabled={source === "blank"}
              onClick={() => {
                const t = teach(net, input, lessonDigit);
                setTaught({
                  net: t.net,
                  note:
                    t.steps === 0
                      ? `It already reads this as a ${lessonDigit}.`
                      : `${t.steps} training ${t.steps === 1 ? "step" : "steps"}. Examples right: ${right} before, ${samplesRight(t.net)} after.`,
                });
                setWeights("taught");
              }}
            >
              Teach this picture
            </Button>
            <p role="status" className="text-sm text-muted">
              {taught.note}
            </p>
          </ControlGroup>
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">A neural network is many small sums arranged in layers. Each layer takes the numbers from the one before, mixes them with its weights, and passes the results on.</p>
          <p>Between layers there is one simple rule: a sum below zero becomes zero. Without it, all the layers together could only do what a single layer does.</p>
          <h3>What you are looking at</h3>
          <p>The window holds the 196 input numbers. The arches hold 32 and 16 neurons. The altar has one candle per digit, as tall as its probability. In the arches, brightness is relative to the strongest neuron in the same layer.</p>
          <h3>What is real here</h3>
          <p>All {parameterCount(net).toLocaleString("en")} weights and biases were trained on real handwritten digits from the MNIST collection, and the whole calculation runs in your browser each time you draw. It takes well under a millisecond, so the scene slows the signal down for you.</p>
          <p>Your drawing is centred and resized first, because the training digits were too.</p>
          <Maths>
            <p>One neuron: multiply, add, and cut off below zero.</p>
            <Formula live={selected && selected.layer < 3 ? `max(0, ${pass.sums[selected.layer - 1][selected.index].toFixed(2)}) = ${pass.activations[selected.layer][selected.index].toFixed(2)}` : "Inspect a neuron to see its numbers"}>
              a = max(0, w₁x₁ + w₂x₂ + … + b)
            </Formula>
            <p>The last layer uses softmax to turn ten sums into ten shares:</p>
            <Formula live={`p(${best}) = ${percent(p[best])}`}>p(digit) = e^sum(digit) ÷ total of all ten e^sum</Formula>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Banks and post offices have read handwriting with networks like this since the 1990s. Today&apos;s image and language models use the same sums, with billions of weights instead of thousands.</p>
        </>
      }
    />
  );
}

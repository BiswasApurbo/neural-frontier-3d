"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Formula, Maths, ModuleShell } from "@/components/lesson/ModuleShell";
import type { LessonStep } from "@/components/lesson/types";
import { Button, Choice, ControlGroup, Slider, Toggle } from "@/components/ui/controls";
import { HEADS, KEY_SIZE, runSentence, topFeatures } from "@/lib/ml/attention";
import { clamp } from "@/lib/ml/math";
import { MAX_WORDS, describeWord, splitWords } from "@/lib/ml/words";
import { useSharedSetup, useSimLoop } from "@/lib/state/hooks";
import { drawObservatory, tapObservatory } from "./draw";
import { quiz } from "./quiz";
import { ALL, BLEND, COMPARE, SHARE, STAGES, headColor, recipe, score, share } from "./shared";
import { Blend, HeatTable, Shares, WordCard, Working } from "./tables";

const loadScene = () => import("./scene").then((m) => m.createObservatory);

const camera = {
  position: [0, 5.3, 11.6] as [number, number, number],
  target: [0, 2.15, -0.9] as [number, number, number],
  minDistance: 5,
  maxDistance: 26,
  fitAspect: 1.7,
};

const STREET = "The animal did not cross the street because it was tired";
const DRAGON = "The tiny dragon chased a grey mouse through the dark forest";
const WEATHER = "The small cats love warm milk but they hate cold rain";
const EXAMPLES = [STREET, DRAGON, WEATHER, "The robot dropped the cup because it was heavy"];
const LONGEST = 200;

interface Settings {
  causal: boolean;
  scaled: boolean;
  temperature: number;
  places: boolean;
}
const PLAIN: Settings = { causal: false, scaled: true, temperature: 1, places: true };
const [ORDER, WHO, GRAMMAR, MEANING] = [0, 1, 2, 3];

interface Pointer {
  query: number;
  stage: number;
}

export function Attention() {
  const [text, setText] = useState(STREET);
  const [head, setHead] = useState(WHO);
  const [at, setAt] = useState<Pointer>({ query: 0, stage: BLEND });
  const [cfg, setCfg] = useState<Settings>(PLAIN);
  const [speed, setSpeed] = useState(1);
  const [running, setRunning] = useState(false);
  const field = useId();

  const { words, dropped } = useMemo(() => splitWords(text), [text]);
  const sentence = useMemo(() => runSentence(words, cfg), [words, cfg]);
  const n = words.length;
  const query = clamp(at.query, 0, Math.max(n - 1, 0));
  // All four heads together only have shares to show, not one single score.
  const stage = head === ALL ? BLEND : at.stage;
  const last = n === 0 || (query === n - 1 && stage === BLEND);
  const active = running && !last;

  const next = (p: Pointer): Pointer => {
    const q = clamp(p.query, 0, Math.max(n - 1, 0));
    if (head !== ALL && p.stage < BLEND) return { query: q, stage: p.stage + 1 };
    return q < n - 1 ? { query: q + 1, stage: head === ALL ? BLEND : COMPARE } : p;
  };
  useSimLoop(active, speed, (steps) =>
    setAt((p) => {
      let r = p;
      for (let i = 0; i < steps; i++) r = next(r);
      return r;
    }),
  );
  const first: Pointer = { query: 0, stage: head === ALL ? BLEND : COMPARE };
  const toggle = () => {
    if (last) {
      setAt(first);
      setRunning(n > 0);
    } else setRunning(!running);
  };
  const step = () => {
    setRunning(false);
    setAt((p) => (last ? first : next(p)));
  };
  const pick = (word: number) => {
    setRunning(false);
    setAt((p) => ({ query: word, stage: p.stage }));
  };
  const setup = (sentenceText: string, toHead: number, to: Pointer, part: Partial<Settings> = {}) => {
    setRunning(false);
    setSpeed(1);
    setText(sentenceText);
    setHead(toHead);
    setAt(to);
    setCfg({ ...PLAIN, ...part });
  };

  const config = {
    s: words.join(" "), head, q: query, causal: cfg.causal, scale: cfg.scaled, t: cfg.temperature, order: cfg.places,
  };
  useSharedSetup(
    config,
    (c) =>
      c.s.length <= LONGEST && Number.isInteger(c.head) && c.head >= ALL && c.head < HEADS.length &&
      Number.isInteger(c.q) && c.q >= 0 && c.q < MAX_WORDS && c.t >= 0.1 && c.t <= 5,
    // Splitting again drops anything in the link that is not a plain word.
    (c) => setup(splitWords(c.s).words.join(" "), c.head, { query: c.q, stage: BLEND }, { causal: c.causal, scaled: c.scale, temperature: c.t, places: c.order }),
  );

  const onKey = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (key === "a" || key === "d") {
      if (n) pick((query + (key === "d" ? 1 : -1) + n) % n);
    } else if (key === "w" || key === "s") {
      const count = HEADS.length + 1;
      setHead((h) => ((h + 1 + (key === "s" ? 1 : -1) + count) % count) - 1);
    } else return false;
    return true;
  };

  const state = useMemo(() => ({ sentence, head, query, stage }), [sentence, head, query, stage]);

  const result = head === ALL ? null : sentence.heads[head];
  const grid = result ? result.weights : sentence.meanWeights;
  const row = grid[query] ?? [];
  const best = row.length ? row.indexOf(Math.max(...row)) : 0;
  const divide = (cfg.scaled ? Math.sqrt(KEY_SIZE) : 1) * cfg.temperature;
  const ink = head === ALL ? "var(--color-data-amber)" : headColor[head];
  const word = words[query] ?? "";
  const headName = head === ALL ? "All heads" : HEADS[head].name;

  const sentenceBox = (
    <div>
      <label htmlFor={field} className="font-medium">Sentence</label>
      <input
        id={field}
        type="text"
        value={text}
        maxLength={LONGEST}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${field}-hint`}
        onChange={(e) => {
          setRunning(false);
          setText(e.target.value);
        }}
        className="mt-1.5 min-h-10 w-full rounded-md border border-line-strong bg-ink px-3"
      />
      <p id={`${field}-hint`} className="mt-1 text-sm text-muted">
        {dropped > 0 ? `Only the first ${MAX_WORDS} words are used.` : `Up to ${MAX_WORDS} words. Any words work, even made-up ones.`}
      </p>
    </div>
  );
  const headChoice = (
    <Choice
      label="Head"
      value={head}
      options={[...HEADS.map((h, i) => ({ value: i, label: h.name })), { value: ALL, label: "All heads" }]}
      onChange={setHead}
      hint={head === ALL ? "Blue, coral, teal and violet are the four heads in order. The number is their average." : `Links ${HEADS[head].about}.`}
    />
  );
  const wordChoice = n > 0 && (
    <Choice label="Asking word" value={query} options={words.map((w, i) => ({ value: i, label: w }))} onChange={pick} />
  );
  const stageChoice = head !== ALL && (
    <Choice label="Stage" value={stage} options={STAGES.map((s, i) => ({ value: i, label: s }))} onChange={(s) => { setRunning(false); setAt({ query, stage: s }); }} />
  );
  const temperature = (
    <Slider
      label="Temperature"
      value={cfg.temperature}
      min={0.1}
      max={5}
      step={0.05}
      format={(v) => v.toFixed(2)}
      onChange={(t) => setCfg({ ...cfg, temperature: t })}
      hint="Low: almost everything goes to the best match. High: attention spreads out."
    />
  );
  const scaling = (
    <Toggle
      label={`Divide by √${KEY_SIZE}`}
      checked={cfg.scaled}
      onChange={(scaled) => setCfg({ ...cfg, scaled })}
      hint="Keeps the scores small, so that one word does not take everything."
    />
  );
  const mask = (
    <Toggle label="Hide later words" checked={cfg.causal} onChange={(causal) => setCfg({ ...cfg, causal })} hint="Each word sees only itself and the words before it." />
  );
  const working = result && <Working words={words} result={result} query={query} divide={divide} />;

  const split = words.some(
    (w, i) =>
      describeWord(w).type === "pronoun" &&
      sentence.heads[WHO].weights[i].filter((v, j) => v >= 0.3 && describeWord(words[j]).type === "noun").length >= 2,
  );
  const own = !EXAMPLES.some((e) => e.toLowerCase() === words.join(" ").toLowerCase());
  const tiny = words.findIndex((w) => w.toLowerCase() === "tiny");
  const dragon = words.findIndex((w) => w.toLowerCase() === "dragon");

  const lesson: LessonStep[] = [
    {
      id: "look",
      title: "Words need each other",
      setup: () => setup(STREET, WHO, { query: 0, stage: BLEND }),
      body: (
        <>
          <p>Read the sentence. What does the word “it” mean? You cannot tell from the word alone. You look back at the other words.</p>
          <p>Attention lets a model do the same. One word asks, and every word in the sentence gets a share of its attention. The shares always add up to 100%.</p>
          <p>The amber word is the one that asks. Thick arcs and tall bars mean a large share.</p>
        </>
      ),
      controls: wordChoice,
      goal: { text: "Let the word “it” ask. Tap it, or choose it below.", met: head === WHO && words[query]?.toLowerCase() === "it" },
    },
    {
      id: "sum",
      title: "Ask, compare, share",
      setup: () => setup(STREET, WHO, { query: 8, stage: COMPARE }),
      body: (
        <>
          <p>How are the shares worked out? Each word makes two short lists of numbers. The query says what it is looking for. The key says what it has to offer.</p>
          <ol>
            <li>Compare the query with every key. A good match gives a high score.</li>
            <li>Scale the scores down to a handy size.</li>
            <li>Turn the scores into shares of 100%. This is called softmax.</li>
            <li>Blend the words, using those shares.</li>
          </ol>
          <p>Here “it” ends up half animal, half street. This head cannot tell which one was tired.</p>
        </>
      ),
      controls: (
        <>
          {stageChoice}
          {working}
        </>
      ),
      goal: { text: "Press Step until “it” reaches the blend.", met: head === WHO && stage === BLEND && word.toLowerCase() === "it" },
    },
    {
      id: "heads",
      title: "Several heads, several questions",
      setup: () => setup(DRAGON, ORDER, { query: 1, stage: BLEND }),
      body: (
        <>
          <p>One set of weights can only look for one kind of link. So models run several at once, and each is called a head.</p>
          <p>The four heads here were made by hand, so that you can see what each one does. In a trained model nobody writes them. They are learned from text, and most are much harder to describe.</p>
          <p>The sums are the real ones either way.</p>
        </>
      ),
      controls: (
        <>
          {headChoice}
          {wordChoice}
        </>
      ),
      goal: {
        text: "Find the head where “tiny” looks mostly at “dragon”.",
        met: head !== ALL && query === tiny && dragon >= 0 && sentence.heads[head].weights[tiny][dragon] > 0.5,
      },
    },
    {
      id: "sharp",
      title: "Sharp or soft",
      setup: () => setup(WEATHER, MEANING, { query: 4, stage: SHARE }),
      body: (
        <>
          <p>In this head, “warm” finds two other weather words: “cold” and “rain”. It splits its attention between them and itself.</p>
          <p>Temperature changes how strict it is. Turn it down and the best match takes nearly everything. Turn it up and even “the” gets a share.</p>
          <p>Dividing by the square root of the key size does a similar job. Without it, long lists of numbers give large scores, and the shares become all or nothing.</p>
        </>
      ),
      controls: (
        <>
          {temperature}
          {scaling}
          {working}
        </>
      ),
      goal: { text: "Make “warm” give more than 90% to a single word.", met: head === MEANING && word.toLowerCase() === "warm" && (row[best] ?? 0) > 0.9 },
    },
    {
      id: "mask",
      title: "No peeking ahead",
      setup: () => setup(STREET, GRAMMAR, { query: 0, stage: BLEND }),
      body: (
        <>
          <p>Chat models write one word at a time. While they learn, they must not see the words that come later, or guessing the next word would be cheating.</p>
          <p>So the later words are hidden before the shares are worked out. The shares still add up to 100%, over fewer words.</p>
          <p>Right now “The” looks ahead to “animal”. Hide the later words, and see what is left for it. Then press Play and watch the view open up word by word.</p>
        </>
      ),
      controls: mask,
      goal: { text: "Hide the later words while the first word is asking.", met: cfg.causal && query === 0 && n > 1 },
    },
    {
      id: "own",
      title: "Try your own sentence",
      setup: () => setup("The robot dropped the cup because it was heavy", WHO, { query: 6, stage: BLEND }),
      body: (
        <>
          <p>Type any sentence. Known words come with a type and a meaning. For other words the module guesses the type from the ending, such as -ly or -ing.</p>
          <p>Try to confuse the head called Who is it. It matches “it” with things, “she” with people and “they” with groups. It knows nothing about the world, so it cannot see that a cup is more likely to be heavy or a robot to be clumsy.</p>
        </>
      ),
      controls: (
        <>
          {sentenceBox}
          {headChoice}
          {n > 0 && <WordCard word={word} place={cfg.places ? query : null} />}
        </>
      ),
      goal: { text: "Write a new sentence where “it”, “she” or “they” is torn between two nouns, with 30% or more each.", met: own && split },
    },
  ];

  const status = !n
    ? "Type a sentence to begin"
    : head === ALL
      ? `“${word}” asks, all four heads at once`
      : [
          `“${word}” compares its query with every key`,
          `“${word}”: scores divided by ${Number(divide.toFixed(2))}`,
          `“${word}” gives most attention to “${words[best]}”, ${share(row[best])}`,
          `“${word}” becomes ${recipe(state)}`,
        ][stage];

  return (
    <ModuleShell
      slug="attention"
      view={{
        state,
        create3D: loadScene,
        draw2D: drawObservatory,
        tap2D: tapObservatory,
        onEvent: (e) => pick(e.word),
        camera,
        onKey,
        keyHelp: "A and D choose the asking word. W and S change the head.",
        label: n ? `The words of a sentence stand in a row: ${words.join(" ")}. Head: ${headName}. ${status}.` : "An empty observatory. Type a sentence to begin.",
      }}
      run={{ running: active, onToggle: toggle, onStep: step, onReset: () => { setRunning(false); setAt(first); }, disabled: n === 0 }}
      status={status}
      lesson={lesson}
      quiz={quiz}
      share={config}
      readouts={
        n ? (
          <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
            <Shares words={words} weights={row} query={query} color={ink} />
            <HeatTable words={words} weights={grid} query={query} color={ink} title={`${headName}: every word, in %`} onPick={pick} />
          </div>
        ) : (
          <p className="text-muted">The shares appear here once there is a sentence.</p>
        )
      }
      sandbox={
        <>
          <ControlGroup title="The sentence">
            {sentenceBox}
            <div className="space-y-1.5">
              {EXAMPLES.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => { setRunning(false); setText(e); }}
                  className="block w-full rounded-md border border-line px-3 py-1.5 text-left text-sm text-muted hover:border-line-strong hover:text-text"
                >
                  {e}
                </button>
              ))}
            </div>
            {wordChoice}
          </ControlGroup>
          <ControlGroup title="The heads">
            {headChoice}
            {stageChoice}
            <Slider label="Stages per second" value={speed} min={0.5} max={6} step={0.5} format={(v) => v.toFixed(1)} onChange={setSpeed} />
          </ControlGroup>
          <ControlGroup title="The rules">
            {temperature}
            {scaling}
            {mask}
            <Toggle
              label="Tell the model the word order"
              checked={cfg.places}
              onChange={(places) => setCfg({ ...cfg, places })}
              hint="Without places, a sentence is just a bag of words. The Previous word head goes blind."
            />
            <Button onClick={() => setCfg(PLAIN)}>Back to the usual rules</Button>
          </ControlGroup>
          {n > 0 && (
            <ControlGroup title="Inside one word">
              <WordCard word={word} place={cfg.places ? query : null} />
              {working}
              <Blend word={word} features={topFeatures((result ? result.output : sentence.output)[query] ?? [], 6)} />
            </ControlGroup>
          )}
        </>
      }
      how={
        <>
          <h2 className="text-2xl font-semibold">How it works</h2>
          <p className="mt-3">Every word asks a question and wears a label. The question is its query, and the label is its key. When a question fits a label, the asking word pays attention to that word.</p>
          <p>Then the asking word takes a blend of the others, mostly from the words that fit. After that it carries some of their meaning. This is how “it” can start to mean “animal”.</p>
          <h3>What you are looking at</h3>
          <p>The amber word asks. An arc runs to each word it attends to, and its thickness is the share. The bars show the same numbers. While the scores are still being worked out, the bars are grey and the best match is the tallest.</p>
          <p>In the last stage, beads carry the words&apos; values back along the arcs. More beads mean a larger share.</p>
          <h3>What is real here</h3>
          <p>The attention sums are the standard ones: queries, keys, scores, scaling, mask, softmax and blending, for four heads. They are worked out again after every change.</p>
          <p>The weights are not learned. The four pairs of weight matrices were written by hand, so that each head has a clear job. In a trained model these numbers come from training on a lot of text, and few heads are this tidy.</p>
          <p>The words are described by hand too. A small word list gives each one a type and a meaning group, and other words are guessed from their ending. That goes wrong sometimes. Real models use hundreds or thousands of learned numbers per word, often split words into pieces, and stack many layers of attention.</p>
          <Maths>
            <p>A score is a dot product: multiply query and key number by number, then add up.</p>
            <Formula live={result && n ? `“${word}” and “${words[best]}”: ${score(result.scores[query][best])}` : "Choose one head to see live numbers."}>
              score = q · k
            </Formula>
            <p>All of it together, for whole tables of words. The key size d is {KEY_SIZE}, so its square root is 5:</p>
            <Formula live={result && n ? `${score(result.scores[query][best])} ÷ ${Number(divide.toFixed(2))} = ${score(result.scaled[query][best])}, share ${share(row[best])}` : undefined}>
              softmax( Q Kᵀ / √d ) V
            </Formula>
            <p>Softmax raises e to each score and divides by the total. Temperature divides the scores once more before that. A hidden word gets the score −∞, so its share is exactly 0.</p>
            <p>In the view of all heads, the four blends are averaged. That is one simple choice for the output matrix, which a trained model would learn as well.</p>
          </Maths>
          <h3>Where you meet it</h3>
          <p>Attention is the main part of the transformer, the design behind chat assistants and modern translation. It is also used on images and sound.</p>
        </>
      }
    />
  );
}

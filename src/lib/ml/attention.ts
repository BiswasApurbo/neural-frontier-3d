/**
 * Multi-head scaled dot-product attention. The arithmetic is the standard one.
 * The weight matrices are written by hand, so that each head has a job a
 * person can recognise. In a trained model they are learned from text.
 */
import { softmax } from "./math";
import { CONTENT, FEATURES, GROUPS, MAX_WORDS, embed, featureIndex as f, type Group } from "./words";

export type Matrix = readonly (readonly number[])[];

/** Numbers in every query and key. Its square root is a round 5. */
export const KEY_SIZE = 25;

export function multiply(a: Matrix, b: Matrix): number[][] {
  const columns = b[0]?.length ?? 0;
  return a.map((row) => {
    const out = new Array<number>(columns).fill(0);
    row.forEach((v, k) => {
      if (v !== 0) for (let j = 0; j < columns; j++) out[j] += v * b[k][j];
    });
    return out;
  });
}

export interface AttentionOptions {
  /** Hide every later word, as in models that write text. */
  causal: boolean;
  /** Divide scores by the square root of the key size. */
  scaled: boolean;
  /** Above 1 spreads attention out, below 1 sharpens it. */
  temperature: number;
}

export interface AttentionResult {
  q: number[][];
  k: number[][];
  v: number[][];
  /** Raw dot products, row = the asking word, column = the word looked at. */
  scores: number[][];
  /** After scaling, temperature and mask. Hidden words are -Infinity. */
  scaled: number[][];
  /** Every row adds up to 1. */
  weights: number[][];
  /** Each row is a weighted blend of the value rows. */
  output: number[][];
}

/** Attention(Q, K, V) = softmax(Q Kᵀ / √d) V, with Q = X W_Q and so on. */
export function attend(x: Matrix, wq: Matrix, wk: Matrix, wv: Matrix, opts: AttentionOptions): AttentionResult {
  const q = multiply(x, wq);
  const k = multiply(x, wk);
  const v = multiply(x, wv);
  const scores = q.map((a) => k.map((b) => a.reduce((s, value, i) => s + value * b[i], 0)));
  const divide = (opts.scaled ? Math.sqrt(wq[0].length) : 1) * Math.max(opts.temperature, 1e-3);
  const scaled = scores.map((row, i) => row.map((s, j) => (opts.causal && j > i ? -Infinity : s / divide)));
  const weights = scaled.map(softmax);
  return { q, k, v, scores, scaled, weights, output: multiply(weights, v) };
}

export interface Head {
  name: string;
  /** Finishes the sentence "This head links ...". */
  about: string;
  wq: Matrix;
  wk: Matrix;
}

const empty = (columns: number) => FEATURES.map(() => new Array<number>(columns).fill(0));
const places = Array.from({ length: MAX_WORDS }, (_, i) => i);
const place = (i: number) => f(`place ${i + 1}`);
// Strengths below are in units after scaling, so 5 means 25 before dividing by √25.
const S = Math.sqrt(KEY_SIZE);

/** Fills query and key matrices. Keys say what a word is, queries say how much that is wanted. */
function build(fill: (q: number[][], k: number[][]) => void): { wq: Matrix; wk: Matrix } {
  const [wq, wk] = [empty(KEY_SIZE), empty(KEY_SIZE)];
  // In every head the first twelve key numbers say which place the word stands in.
  for (const i of places) wk[place(i)][i] = 1;
  fill(wq, wk);
  return { wq, wk };
}

const previousWord = build((q) => {
  // The query of place i points at place i - 1. The first word has only itself.
  for (const i of places) q[place(i)][Math.max(0, i - 1)] = 5 * S;
});

const pronouns = build((q, k) => {
  // Words with nothing to look for fall back on themselves.
  for (const i of places) q[place(i)][i] = 3 * S;
  const [person, thing, many, animal] = [12, 13, 14, 15];
  k[f("names a person")][person] = 1;
  k[f("names a thing")][thing] = 1;
  k[f("more than one")][many] = 1;
  k[f("animal")][animal] = 1;
  q[f("stands for a person")][person] = 8 * S;
  q[f("stands for a person")][animal] = 6 * S;
  q[f("stands for a thing")][thing] = 8 * S;
  for (const [slot, strength] of [[many, 5], [person, 5], [thing, 5]]) q[f("stands for many")][slot] = strength * S;
});

const grammar = build((q, k) => {
  const [near, side, wanted] = [1.6, 0.8, 7];
  const name = 12;
  k[f("noun")][name] = 1;
  k[f("pronoun")][name] = 1;
  for (const j of places) {
    for (const i of places) q[place(i)][j] = -near * Math.abs(i - j) * S;
    // Describing and pointing words look ahead, verbs look back for their doer.
    q[f("describing word")][j] = side * j * S;
    q[f("pointing word")][j] = side * j * S;
    q[f("verb")][j] = -side * j * S;
  }
  for (const type of ["describing word", "pointing word", "verb"]) q[f(type)][name] = wanted * S;
});

const RELATED: readonly (readonly [Group, Group])[] = [
  ["animal", "nature"],
  ["weather", "nature"],
  ["movement", "place"],
];
const meaning = build((q, k) => {
  for (const i of places) q[place(i)][i] = 0.7 * S;
  GROUPS.forEach((g, n) => {
    k[f(g)][MAX_WORDS + n] = 1;
    q[f(g)][MAX_WORDS + n] = 6 * S;
  });
  const slot = (g: Group) => MAX_WORDS + GROUPS.indexOf(g);
  for (const [a, b] of RELATED) {
    q[f(a)][slot(b)] = 4 * S;
    q[f(b)][slot(a)] = 4 * S;
  }
});

export const HEADS: readonly Head[] = [
  { name: "Previous word", about: "each word to the one just before it", ...previousWord },
  { name: "Who is it", about: "words like it, she and they to the nouns they could stand for", ...pronouns },
  { name: "Grammar", about: "describing words to their noun, and verbs to their doer", ...grammar },
  { name: "Meaning", about: "words from the same or a related group, such as two animals", ...meaning },
];

/** Values pass on what a word is and leave out where it stands. */
export const VALUES: Matrix = FEATURES.map((_, i) => CONTENT.map((__, j) => (i === j ? 1 : 0)));

export interface Sentence {
  words: readonly string[];
  heads: readonly AttentionResult[];
  /** The four heads' weights averaged. */
  meanWeights: number[][];
  /** The heads' outputs joined, then averaged by the output matrix. */
  output: number[][];
}

const average = (parts: readonly number[][][]): number[][] =>
  parts[0].map((row, i) => row.map((_, j) => parts.reduce((s, p) => s + p[i][j], 0) / parts.length));

export function runSentence(words: readonly string[], opts: AttentionOptions & { places: boolean }): Sentence {
  const x = embed(words, opts.places);
  const heads = HEADS.map((h) => attend(x, h.wq, h.wk, VALUES, opts));
  return { words: words.slice(0, MAX_WORDS), heads, meanWeights: average(heads.map((h) => h.weights)), output: average(heads.map((h) => h.output)) };
}

/** The strongest features of a blended row, such as "animal 0.49". */
export function topFeatures(row: readonly number[], count: number): { name: string; value: number }[] {
  return row
    .map((value, i) => ({ name: CONTENT[i], value }))
    .filter((e) => e.value > 0.005)
    .sort((a, b) => b.value - a.value)
    .slice(0, count);
}

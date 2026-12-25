import { describe, expect, it } from "vitest";
import { HEADS, KEY_SIZE, VALUES, attend, multiply, runSentence, topFeatures, type AttentionOptions } from "@/lib/ml/attention";
import { FEATURES, MAX_WORDS, describeWord, embed, featureIndex, splitWords } from "@/lib/ml/words";

const plain = { causal: false, scaled: true, temperature: 1, places: true };
const [ORDER, WHO, GRAMMAR, MEANING] = [0, 1, 2, 3];
const run = (text: string, opts: Partial<AttentionOptions & { places: boolean }> = {}) =>
  runSentence(splitWords(text).words, { ...plain, ...opts });
/** The share word `from` gives to word `to`, by position. */
const look = (text: string, head: number, from: number, to: number) => run(text).heads[head].weights[from][to];
const total = (row: readonly number[]) => row.reduce((a, b) => a + b, 0);

const STREET = "The animal did not cross the street because it was tired";
const DRAGON = "The tiny dragon chased a grey mouse through the dark forest";
const WEATHER = "The small cats love warm milk but they hate cold rain";

describe("attention arithmetic", () => {
  // Two words with two features each, and simple matrices, worked out by hand.
  const x = [[1, 0], [0, 1]];
  const wq = [[2, 0], [0, 1]];
  const wk = [[1, 1], [0, 1]];
  const wv = [[10, 0], [0, 20]];
  const opts = { causal: false, scaled: false, temperature: 1 };

  it("matches a two-word example worked out by hand", () => {
    const r = attend(x, wq, wk, wv, opts);
    // Q = [[2,0],[0,1]], K = [[1,1],[0,1]], so the scores are [[2,0],[1,1]].
    expect(r.scores).toEqual([[2, 0], [1, 1]]);
    const p = Math.exp(2) / (Math.exp(2) + 1);
    expect(p).toBeCloseTo(0.880797, 6);
    expect(r.weights[0][0]).toBeCloseTo(p, 12);
    expect(r.weights[0][1]).toBeCloseTo(1 - p, 12);
    expect(r.weights[1]).toEqual([0.5, 0.5]);
    expect(r.output[0][0]).toBeCloseTo(8.80797, 5);
    expect(r.output[0][1]).toBeCloseTo(2.38406, 5);
    expect(r.output[1]).toEqual([5, 10]);
  });
  it("divides by the square root of the key size", () => {
    const r = attend(x, wq, wk, wv, { ...opts, scaled: true });
    expect(r.scaled[0][0]).toBeCloseTo(2 / Math.sqrt(2), 12);
    const s = run(STREET).heads[WHO];
    expect(Math.sqrt(KEY_SIZE)).toBe(5);
    s.scores.forEach((row, i) => row.forEach((v, j) => expect(s.scaled[i][j]).toBeCloseTo(v / 5, 12)));
  });
  it("sharpens at low temperature and flattens at high temperature", () => {
    const top = (temperature: number) => Math.max(...attend(x, wq, wk, wv, { ...opts, temperature }).weights[0]);
    expect(top(0.2)).toBeGreaterThan(0.999);
    expect(top(1)).toBeCloseTo(0.8808, 4);
    expect(top(50)).toBeLessThan(0.52);
  });
  it("multiplies matrices", () => {
    expect(multiply([[1, 2], [3, 4]], [[5, 6], [7, 8]])).toEqual([[19, 22], [43, 50]]);
  });
});

describe("every head, on any sentence", () => {
  const texts = [STREET, DRAGON, WEATHER, "Blorps quickly zorked the snorgish wug", "a a a a", "hello"];
  it("gives shares that add up to 1", () => {
    for (const text of texts)
      for (const causal of [false, true])
        for (const scaled of [false, true])
          for (const temperature of [0.1, 1, 5])
            for (const places of [false, true]) {
              const s = run(text, { causal, scaled, temperature, places });
              for (const w of [...s.heads.map((h) => h.weights), s.meanWeights])
                for (const row of w) {
                  expect(total(row)).toBeCloseTo(1, 10);
                  expect(row.every((v) => v >= 0 && Number.isFinite(v))).toBe(true);
                }
            }
  });
  it("gives exactly nothing to later words when they are hidden", () => {
    const s = run(STREET, { causal: true });
    for (const h of s.heads)
      h.weights.forEach((row, i) => row.forEach((v, j) => j > i && expect(v).toBe(0)));
    expect(s.heads.every((h) => h.weights[0][0] === 1)).toBe(true);
  });
  it("cannot see word order without places", () => {
    const words = splitWords(DRAGON).words;
    const order = [3, 0, 10, 7, 1, 5, 2, 9, 4, 8, 6];
    const a = runSentence(words, { ...plain, places: false });
    const b = runSentence(order.map((i) => words[i]), { ...plain, places: false });
    a.heads.forEach((h, k) =>
      order.forEach((from, i) => {
        order.forEach((to, j) => expect(b.heads[k].weights[i][j]).toBeCloseTo(h.weights[from][to], 12));
        b.heads[k].output[i].forEach((v, d) => expect(v).toBeCloseTo(h.output[from][d], 12));
      }),
    );
    // The head that relies on order goes blind: every word gets the same share.
    for (const v of a.heads[ORDER].weights.flat()) expect(v).toBeCloseTo(1 / words.length, 12);
  });
  it("copes with no words, one word and too many", () => {
    const none = run("");
    expect(none.words).toEqual([]);
    expect(none.meanWeights).toEqual([]);
    expect(run("hello").heads.map((h) => h.weights)).toEqual(HEADS.map(() => [[1]]));
    const many = runSentence(Array.from({ length: 40 }, () => "cat"), plain);
    expect(many.words).toHaveLength(MAX_WORDS);
    expect(many.meanWeights).toHaveLength(MAX_WORDS);
  });
  it("blends values with the shares", () => {
    const s = run(STREET).heads[WHO];
    const top = topFeatures(s.output[8], 4);
    expect(top[0].name).toBe("noun");
    const value = (name: string) => top.find((f) => f.name === name)!.value;
    expect(value("animal")).toBeCloseTo(s.weights[8][1], 2);
    expect(value("place")).toBeCloseTo(s.weights[8][6], 2);
    expect(VALUES).toHaveLength(FEATURES.length);
  });
});

describe("the pattern each head was made for", () => {
  it("previous word", () => {
    const { weights } = run(DRAGON).heads[ORDER];
    for (let i = 1; i < weights.length; i++) expect(weights[i][i - 1]).toBeGreaterThan(0.9);
    expect(weights[0][0]).toBeGreaterThan(0.9);
  });
  it("pronouns find the nouns they could stand for", () => {
    expect(look(STREET, WHO, 8, 1)).toBeCloseTo(0.5, 1);
    expect(look(STREET, WHO, 8, 6)).toBeCloseTo(0.5, 1);
    expect(look(WEATHER, WHO, 7, 2)).toBeGreaterThan(0.9);
    const she = "The teacher closed the book because she was late";
    expect(look(she, WHO, 6, 1)).toBeGreaterThan(0.9);
    expect(look(she.replace("she", "it"), WHO, 6, 4)).toBeGreaterThan(0.9);
  });
  it("describing words find their noun, verbs find their doer", () => {
    expect(look(DRAGON, GRAMMAR, 1, 2)).toBeGreaterThan(0.9);
    expect(look(DRAGON, GRAMMAR, 5, 6)).toBeGreaterThan(0.9);
    expect(look(DRAGON, GRAMMAR, 3, 2)).toBeGreaterThan(0.9);
    // The street is nearer, but the animal is the one who crosses.
    expect(look(STREET, GRAMMAR, 4, 1)).toBeGreaterThan(0.85);
  });
  it("words of the same or a related group find each other", () => {
    expect(look(DRAGON, MEANING, 2, 6)).toBeGreaterThan(0.25);
    expect(look(DRAGON, MEANING, 2, 6)).toBeGreaterThan(10 * look(DRAGON, MEANING, 2, 3));
    expect(look(WEATHER, MEANING, 4, 9)).toBeCloseTo(0.25, 1);
    expect(look(WEATHER, MEANING, 4, 10)).toBeCloseTo(0.25, 1);
  });
  it("only one head links tiny to dragon, as the lesson claims", () => {
    expect(HEADS.map((_, h) => look(DRAGON, h, 1, 2) > 0.5)).toEqual([false, false, true, false]);
  });
  it("warm passes 90% on one word when sharpened or unscaled", () => {
    const top = (o: Partial<AttentionOptions>) => Math.max(...run(WEATHER, o).heads[MEANING].weights[4]);
    expect(top({})).toBeLessThan(0.6);
    expect(top({ temperature: 0.2 })).toBeGreaterThan(0.9);
    expect(top({ scaled: false })).toBeGreaterThan(0.9);
  });
});

describe("reading words", () => {
  it("looks words up, also in other forms", () => {
    expect(describeWord("Cats")).toMatchObject({ type: "noun", group: "animal", known: true });
    expect(describeWord("cats").flags).toContain("more than one");
    expect(describeWord("chased")).toMatchObject({ type: "verb", group: "movement" });
    expect(describeWord("running")).toMatchObject({ type: "verb", group: "movement" });
    expect(describeWord("cities")).toMatchObject({ type: "noun", group: "place" });
    expect(describeWord("dog's")).toMatchObject({ type: "noun", group: "animal" });
  });
  it("guesses unknown words from their ending", () => {
    expect(describeWord("snorgly")).toMatchObject({ type: "adverb", known: false, group: null });
    expect(describeWord("zorked").type).toBe("verb");
    expect(describeWord("wugful").type).toBe("describing word");
    expect(describeWord("blorps").flags).toEqual(["names a thing", "more than one"]);
    expect(describeWord("wug").type).toBe("noun");
    expect(describeWord("constructor").type).toBe("noun");
  });
  it("cleans up whatever is typed", () => {
    expect(splitWords("  Hello, <b>world</b>! ").words).toEqual(["Hello", "b", "world", "b"]);
    expect(splitWords("Don't stop, well-known café 42").words).toEqual(["Don't", "stop", "well-known", "café", "42"]);
    expect(splitWords("!!! ...").words).toEqual([]);
    const long = splitWords(`${"x".repeat(100)} ${"cat ".repeat(20)}`);
    expect(long.words).toHaveLength(MAX_WORDS);
    expect(long.dropped).toBe(9);
    expect(long.words[0].length).toBeLessThanOrEqual(24);
  });
  it("builds one row of ones and zeros per word", () => {
    const [cat] = embed(["cat"]);
    const on = cat.flatMap((v, i) => (v ? [FEATURES[i]] : []));
    expect(on).toEqual(["noun", "names a thing", "animal", "place 1"]);
    expect(embed(["cat"], false)[0][featureIndex("place 1")]).toBe(0);
  });
});

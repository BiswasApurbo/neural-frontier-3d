/**
 * Turns words into readable feature lists, so that attention has something to
 * work with. A trained model learns these numbers. Here each one has a name.
 */

export const MAX_WORDS = 12;
export const MAX_LETTERS = 24;

export const TYPES = ["noun", "pronoun", "verb", "describing word", "pointing word", "adverb", "linking word"] as const;
export type WordType = (typeof TYPES)[number];

export const GROUPS = [
  "animal", "person", "place", "food", "weather", "movement", "feeling", "size", "colour", "nature", "object", "speech",
] as const;
export type Group = (typeof GROUPS)[number];

export const FLAGS = ["names a person", "names a thing", "more than one", "stands for a person", "stands for a thing", "stands for many"] as const;
export type Flag = (typeof FLAGS)[number];

export interface WordInfo {
  type: WordType;
  group: Group | null;
  flags: readonly Flag[];
  /** False when the type was guessed from the spelling. */
  known: boolean;
  /** How the type was found, in plain words. */
  source: string;
}

type Entry = Pick<WordInfo, "type" | "group"> & { flags?: readonly Flag[] };
const lexicon = new Map<string, Entry>();
const add = (type: WordType, group: Group | null, words: string, flags?: readonly Flag[]) => {
  for (const w of words.split(" ")) lexicon.set(w, { type, group, flags });
};

add("noun", "animal", "animal cat dog mouse bird fish horse cow lion tiger bear rabbit fox wolf elephant monkey snake frog duck sheep pig kitten puppy whale dragon owl bee spider");
add("noun", "animal", "mice wolves geese", ["more than one"]);
add("noun", "person", "person man woman boy girl child baby teacher student doctor nurse king queen farmer friend mother father sister brother chef pilot artist engineer scientist driver player singer lawyer");
add("noun", "person", "people men women children", ["more than one"]);
add("noun", "place", "street road house home school city town park garden kitchen room shop hospital bridge village station library beach castle farm market country");
add("noun", "food", "food apple bread cake cheese soup milk water tea coffee pizza rice egg fruit banana lunch dinner breakfast cookie");
add("noun", "weather", "rain snow wind storm cloud weather thunder fog ice sunshine");
add("noun", "nature", "tree forest river mountain sea lake flower grass sky sun moon star island leaf hill ocean field");
add("noun", "nature", "leaves", ["more than one"]);
add("noun", "object", "book car ball box cup table chair door window phone computer robot key bag boat train bike lamp letter hat shoe suitcase trophy machine clock knife piano glass toy");
add("noun", null, "day night morning time year idea problem question story name word model data number thing way work game music dream world");

add("verb", "movement", "run ran walk jump swim swam fly flew cross climb go goes went come came move travel follow chase drive drove ride rode fall fell leave left arrive roll dance crawl enter reach sail");
add("verb", "speech", "say said tell told ask answer shout whisper speak spoke talk call sing sang explain");
add("verb", "feeling", "love like hate fear enjoy want need miss hope laugh smile cry worry");
add("verb", null, "is are was were be been am do does did have has had can could will would should must may might see saw seen look watch hear heard eat ate eaten drink drank drop break broke broken make made take took taken give gave given get got put find found hold held sleep slept sit sat stand stood open close read write wrote paint cook play learn teach taught help think thought know knew feel felt keep kept bring brought buy bought sell sold fix wash build built win won lose lost fit begin began stop start show use grow grew hide hid catch caught bite bit");

add("describing word", "size", "big small tiny huge large little tall short long heavy light wide narrow giant thin thick");
add("describing word", "colour", "red blue green yellow black white brown grey gray orange purple pink golden silver");
add("describing word", "feeling", "happy sad angry tired hungry scared proud lonely excited bored calm afraid thirsty sleepy nervous kind");
add("describing word", "weather", "sunny rainy windy cold hot warm cloudy stormy wet dry");
add("describing word", null, "old new young good bad fast slow quick lazy clever loud quiet dark bright soft hard sharp fresh sweet beautiful strange broken full empty open rich poor strong weak clean dirty first last many few two three brave curious deep high low late early");

add("pointing word", null, "the a an this that these those every each some any no my your our");
add("adverb", null, "not very too so then now here there never always often soon again quite also just still almost already yesterday today tomorrow away home up down out together");
add("linking word", null, "and or but because if when while although though since until before after in on at to from of for with by under over into near behind through across about between during as than where why how what without above");

add("pronoun", null, "he she him her his hers himself herself who", ["stands for a person"]);
add("pronoun", null, "it its itself", ["stands for a thing"]);
add("pronoun", null, "they them their theirs themselves", ["stands for many"]);
add("pronoun", null, "i me you we us mine yours ours myself");

const nounFlags = (group: Group | null, many: boolean): Flag[] => [
  group === "person" ? "names a person" : "names a thing",
  ...(many ? (["more than one"] as const) : []),
];
const finish = (e: Entry, many = false): WordInfo => ({
  type: e.type,
  group: e.group,
  flags: e.type === "noun" ? nounFlags(e.group, many || !!e.flags?.includes("more than one")) : (e.flags ?? []),
  known: true,
  source: "in the word list",
});

/** Possible base forms of a word with a common ending: "chased" -> "chase", "cities" -> "city". */
function bases(word: string): { base: string; plural: boolean }[] {
  const out: { base: string; plural: boolean }[] = [];
  const cut = (ending: string, plural: boolean, ...endings: string[]) => {
    if (!word.endsWith(ending) || word.length - ending.length < 2) return;
    const stem = word.slice(0, -ending.length);
    for (const e of endings) out.push({ base: stem + e, plural });
    // "running" -> "run"
    if (!plural && stem.at(-1) === stem.at(-2)) out.push({ base: stem.slice(0, -1), plural });
  };
  cut("'s", false, "");
  cut("ies", true, "y");
  cut("es", true, "", "e");
  cut("s", true, "");
  cut("ied", false, "y");
  cut("ed", false, "", "e");
  cut("ing", false, "", "e");
  return out;
}

const ENDINGS: readonly [RegExp, WordType, string][] = [
  [/ly$/, "adverb", "-ly"],
  [/ing$/, "verb", "-ing"],
  [/ed$/, "verb", "-ed"],
  [/(ize|ise)$/, "verb", "-ise"],
  [/ful$/, "describing word", "-ful"],
  [/less$/, "describing word", "-less"],
  [/ous$/, "describing word", "-ous"],
  [/ive$/, "describing word", "-ive"],
  [/(able|ible)$/, "describing word", "-able"],
  [/ish$/, "describing word", "-ish"],
  [/ic$/, "describing word", "-ic"],
];

/** Looks a word up, then tries its base form, then guesses from its ending. */
export function describeWord(raw: string): WordInfo {
  const word = raw.toLowerCase().replaceAll("’", "'");
  const direct = lexicon.get(word);
  if (direct) return finish(direct);
  for (const { base, plural } of bases(word)) {
    const e = lexicon.get(base);
    if (e && (e.type === "noun" || e.type === "verb")) return finish(e, plural);
  }
  const guess = (type: WordType, source: string, flags: Flag[] = []): WordInfo => ({ type, group: null, flags, known: false, source });
  if (word.length > 4)
    for (const [ending, type, name] of ENDINGS) if (ending.test(word)) return guess(type, `guessed from its ending, ${name}`);
  if (/^[\d.,-]+$/.test(word)) return guess("describing word", "guessed, because it is a number");
  if (/[^s]s$/.test(word) && word.length > 3) return guess("noun", "guessed from its ending, -s", nounFlags(null, true));
  return guess("noun", "not in the word list, so treated as a thing", nounFlags(null, false));
}

/** Splits a sentence into words. Anything but letters, digits, apostrophes and hyphens is dropped. */
export function splitWords(text: string): { words: string[]; dropped: number } {
  const all = (text.normalize("NFC").match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? []).map((w) =>
    Array.from(w).slice(0, MAX_LETTERS).join(""),
  );
  return { words: all.slice(0, MAX_WORDS), dropped: Math.max(0, all.length - MAX_WORDS) };
}

/** What the numbers of an embedding mean, in order. */
export const CONTENT: readonly string[] = [...TYPES, ...FLAGS, ...GROUPS];
export const FEATURES: readonly string[] = [...CONTENT, ...Array.from({ length: MAX_WORDS }, (_, i) => `place ${i + 1}`)];
const index = new Map(FEATURES.map((f, i) => [f, i]));
export function featureIndex(name: string): number {
  const i = index.get(name);
  if (i === undefined) throw new Error(`Unknown feature: ${name}`);
  return i;
}

/** One row of ones and zeros per word. Without places, word order is invisible. */
export function embed(words: readonly string[], places = true): number[][] {
  return words.slice(0, MAX_WORDS).map((w, i) => {
    const info = describeWord(w);
    const x = new Array<number>(FEATURES.length).fill(0);
    x[featureIndex(info.type)] = 1;
    if (info.group) x[featureIndex(info.group)] = 1;
    for (const f of info.flags) x[featureIndex(f)] = 1;
    if (places) x[featureIndex(`place ${i + 1}`)] = 1;
    return x;
  });
}

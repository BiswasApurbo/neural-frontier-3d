import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "What do the shares of one asking word always add up to?",
    options: ["The number of words", "It depends on the sentence", "100%"],
    answer: 2,
    why: "Softmax turns any list of scores into shares of one whole. If one word gets more attention, the others must get less.",
  },
  {
    question: "What is a score, before it becomes a share?",
    options: [
      "How well a query and a key match",
      "How often a word appears in books",
      "How many letters two words have in common",
    ],
    answer: 0,
    why: "The score is a dot product: multiply the query and the key number by number, then add up. A high score means a good match.",
  },
  {
    question: "Why does attention use several heads?",
    options: [
      "So that a slow head can be skipped",
      "So that each one can look for a different kind of link",
      "So that every word gets its own head",
    ],
    answer: 1,
    why: "One head has one set of weights, so it can follow one pattern. Several heads side by side can follow grammar, meaning and order at once.",
  },
  {
    question: "Later words are hidden. What can the first word attend to?",
    options: ["Only itself", "Only the last word", "Every word in the sentence"],
    answer: 0,
    why: "All the words after it are hidden, and there is nothing before it. So its whole 100% goes to itself.",
  },
  {
    question: "Where do the weights of these four heads come from?",
    options: [
      "They were learned from millions of sentences",
      "They change every time you press Play",
      "They were written by hand for this lesson",
    ],
    answer: 2,
    why: "These weights were chosen by hand so that each pattern is easy to recognise. In a trained model they are learned, and most heads are much harder to name.",
  },
];

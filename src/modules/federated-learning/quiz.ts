import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "What does a boat carry from an island to the server?",
    options: ["A sample of the island's shells", "The island's trained model weights", "The island's test answers"],
    answer: 1,
    why: "Only the numbers inside the model travel. The shells, which are the raw data, stay on the island for the whole run.",
  },
  {
    question: "One island has 100 shells and another has 50. How does the server combine their models?",
    options: [
      "The island with 100 shells counts twice as much",
      "Both islands count exactly the same",
      "Only the island with 100 shells is used",
    ],
    answer: 0,
    why: "Federated averaging weights each model by its number of samples. A model that saw twice as much data gets twice the say.",
  },
  {
    question: "Every island holds only one kind of shell. What happens during local training?",
    options: [
      "Each model gets better at every kind",
      "The models stop changing",
      "Each model forgets the kinds it does not see",
    ],
    answer: 2,
    why: "An island that sees one kind learns to answer that kind everywhere. The copies pull in different directions, which is called client drift.",
  },
  {
    question: "All boats are lost in one round. What does the server do?",
    options: ["Starts again from a random model", "Sets every weight to zero", "Keeps the model it already had"],
    answer: 2,
    why: "With nothing to average, the shared model stays as it was. The round costs time and messages, but nothing is broken.",
  },
  {
    question: "Does federated learning alone guarantee privacy?",
    options: [
      "Yes, because the raw data never moves",
      "No, model updates can still reveal something about the data",
      "Yes, as long as there are enough rounds",
    ],
    answer: 1,
    why: "Weights are computed from the data, so they can leak hints about it. Real systems add protection such as secure aggregation or differential privacy.",
  },
];

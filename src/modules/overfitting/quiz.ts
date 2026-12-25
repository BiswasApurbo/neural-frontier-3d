import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "A curve passes exactly through every training point. What does that prove?",
    options: [
      "It has found the true shape",
      "It will also be right on new points",
      "Only that it can repeat what it was shown",
    ],
    answer: 2,
    why: "A curve with enough bends can hit any set of points, noise and all. Only points it has never seen can tell you if it learned the pattern.",
  },
  {
    question: "You raise the degree. What can the training error never do?",
    options: ["Go up", "Go down", "Stay the same"],
    answer: 0,
    why: "A higher degree can copy any lower-degree curve by leaving the extra bends flat, so the best fit is never worse on the training points. This holds as long as smoothing is off.",
  },
  {
    question: "Training error is tiny and test error is huge. What is going on?",
    options: ["Underfitting: the curve is too stiff", "Overfitting: the curve copied the noise", "Everything is working well"],
    answer: 1,
    why: "A large gap between the two errors is the sign of overfitting. The curve learned details that belong to those few points and nothing else.",
  },
  {
    question: "You must keep degree 12. Which change helps it do better on new points?",
    options: ["Collect many more training points", "Remove half of the training points", "Add more noise to the points"],
    answer: 0,
    why: "With many points, the noise pulls in all directions and mostly cancels out. The curve has no room left to swing between the points.",
  },
  {
    question: "What does smoothing (regularisation) do?",
    options: [
      "It deletes the points that look wrong",
      "It draws a fresh set of test points",
      "It lets the curve see the test points",
      "It charges a price for large weights",
    ],
    answer: 3,
    why: "Wild swings need large weights. With a price on them, the curve only swings when the data gives a strong reason. Too much smoothing makes the curve too stiff.",
  },
];

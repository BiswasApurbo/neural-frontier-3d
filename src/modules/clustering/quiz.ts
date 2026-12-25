import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "Which two moves does k-means repeat?",
    options: [
      "Points join the nearest centre, then centres move to the middle of their group",
      "Points move closer together, then the centres are counted again",
      "Centres are deleted one by one, then the points choose new ones",
    ],
    answer: 0,
    why: "The points never move. They choose the nearest centre, each centre goes to the average position of its group, and this repeats until no point changes its mind.",
  },
  {
    question: "The same points and the same k gave two different results. Why?",
    options: ["The points moved a little", "One of the runs stopped too early", "The centres started in different places"],
    answer: 2,
    why: "Each step can only improve what is there, so k-means settles in the first arrangement it cannot improve. A different start can lead to a different, sometimes worse, arrangement.",
  },
  {
    question: "Why not simply choose the k with the lowest inertia?",
    options: [
      "Because inertia is a random number",
      "Because more centres always allow a lower inertia",
      "Because inertia only works for two groups",
    ],
    answer: 1,
    why: "With one centre on every point, inertia would be zero and tell you nothing. Look for the bend instead, where one more centre stops helping much.",
  },
  {
    question: "Why does k-means cut the two moons in the wrong place?",
    options: [
      "It has not run for long enough",
      "It needs a better starting position",
      "The moons have too few points in them",
      "It only looks at the distance to a centre, not at the shape",
    ],
    answer: 3,
    why: "Nearest-centre borders are always straight lines. A straight cut cannot separate two curves that hook into each other, wherever it starts and however long it runs.",
  },
  {
    question: "You run k-means on points with no groups at all. What happens?",
    options: ["It reports that there are no groups", "It still splits them into k groups", "It never stops running"],
    answer: 1,
    why: "K-means always returns the k groups you asked for. It is up to you to check whether they mean anything.",
  },
];

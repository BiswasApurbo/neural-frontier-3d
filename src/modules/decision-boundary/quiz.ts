import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "What does the height of the ground stand for?",
    options: ["How many points are nearby", "How sure the model is of a circle", "How long the model has trained"],
    answer: 1,
    why: "High ground means the model is nearly sure a point there is a circle. Low ground means it is nearly sure of a square.",
  },
  {
    question: "Why can logistic regression not solve the checkerboard?",
    options: ["It needs more training steps", "Its learning rate is too low", "It can only draw one straight line"],
    answer: 2,
    why: "Each kind sits in two opposite corners. One straight line cannot put both circle corners on one side, however long you train.",
  },
  {
    question: "What happens when you press Play with k-nearest neighbours?",
    options: ["Nothing, it has no training", "It moves its line step by step", "It picks the best k for you"],
    answer: 0,
    why: "It only stores the points. All the work happens when you ask: it finds the k closest points and lets them vote.",
  },
  {
    question: "With k = 1, the model gets every training point right. What does that prove?",
    options: [
      "That it will be right on new points too",
      "That the points contain no noise",
      "Very little, as each point is its own nearest neighbour",
    ],
    answer: 2,
    why: "Every training point simply finds itself. Only points the model has not seen can show how good it is.",
  },
  {
    question: "Training accuracy is 99%, held-out accuracy is 75%. What is going on?",
    options: ["The model has not trained enough", "The model has memorised its examples", "The held-out points are broken"],
    answer: 1,
    why: "It learned the accidents of its own examples along with the pattern. That is overfitting, and new points reveal it.",
  },
];

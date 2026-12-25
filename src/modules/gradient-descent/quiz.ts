import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "What does the height of the landscape stand for?",
    options: ["How fast the model runs", "How wrong the model is", "How much data there is"],
    answer: 1,
    why: "Height is the loss: how wrong the model's answers are. Rolling downhill means becoming less wrong.",
  },
  {
    question: "At each step, what does the ball know?",
    options: [
      "The shape of the whole landscape",
      "Where the lowest point is",
      "Only the slope under it, right where it stands",
    ],
    answer: 2,
    why: "Gradient descent is like walking downhill in fog. It feels the slope locally and takes a step. It never sees the whole map.",
  },
  {
    question: "The ball jumps from side to side, higher each time. What should you do?",
    options: ["Lower the learning rate", "Raise the learning rate", "Wait longer"],
    answer: 0,
    why: "Each step overshoots the bottom and lands higher than before. Smaller steps fix that. Waiting only makes it worse.",
  },
  {
    question: "Why does momentum help in a narrow ravine?",
    options: [
      "It makes the walls less steep",
      "Steps across cancel out, while steps along the ravine add up",
      "It lets the ball see further ahead",
    ],
    answer: 1,
    why: "The back-and-forth pushes point in opposite directions and cancel. The small pushes along the ravine all agree, so the ball builds up speed that way.",
  },
  {
    question: "The ball has settled and the slope is zero. Is this certainly the best answer?",
    options: [
      "Yes, zero slope always means the lowest point",
      "Yes, if the learning rate was small",
      "No, it could be a shallower valley",
    ],
    answer: 2,
    why: "A flat spot is only the lowest point nearby. In Two valleys the ball can settle in the shallow one and never find the deep one.",
  },
];

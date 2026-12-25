import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "How does the explorer find out which moves are good?",
    options: ["It is shown the right route first", "From the rewards that follow its moves", "It studies the map before walking"],
    answer: 1,
    why: "Nobody tells it the way. It moves, sees what reward comes back, and adjusts what it expects from that move.",
  },
  {
    question: "Which tile turns green first, after the very first treasure?",
    options: ["The tile right before the treasure", "The tile where the explorer starts", "Every tile along the route at once"],
    answer: 0,
    why: "Each update looks only one move ahead. Value starts beside the treasure and moves back one tile at a time, on later visits.",
  },
  {
    question: "The explorer never makes random moves and always takes the small treasure. Why?",
    options: ["The big treasure is walled in", "The learning rate is too high", "It repeats the first good thing it learned"],
    answer: 2,
    why: "Without exploring it has no reason to leave a route that pays. Some random moves let it find out that something better exists.",
  },
  {
    question: "What does a low discount do?",
    options: ["It makes far rewards count for little", "It makes the explorer move faster", "It lowers the cost of falling in a trap"],
    answer: 0,
    why: "Each step into the future multiplies a reward by the discount. With 0.5, a reward ten moves away has almost vanished.",
  },
  {
    question: "Training success is 50%, yet every test run succeeds. How can that be?",
    options: ["The test maze is easier", "The test counts only the best tries", "In training it still makes random moves"],
    answer: 2,
    why: "Random moves next to a cliff often end badly. In a test run they are switched off, so you see what was really learned.",
  },
];

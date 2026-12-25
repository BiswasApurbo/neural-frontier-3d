import type { QuizQuestion } from "@/components/lesson/types";

export const quiz: readonly QuizQuestion[] = [
  {
    question: "What does the network receive when you draw a digit?",
    options: ["The name of the digit", "A list of numbers, one for each square", "The order in which you drew the lines"],
    answer: 1,
    why: "It only gets 196 brightness values. It never sees strokes, and nobody tells it which digit you meant.",
  },
  {
    question: "What does one neuron do?",
    options: [
      "Multiplies its inputs by weights, adds them up, and passes the result on",
      "Stores a copy of one digit it has seen",
      "Looks up the right answer in a table",
    ],
    answer: 0,
    why: "Each neuron is a small sum. A total below zero is passed on as zero, so the neuron stays quiet.",
  },
  {
    question: "The network says 7 with 62% and 1 with 35%. What does that mean?",
    options: [
      "It is certain the digit is a 7",
      "It made a mistake in its arithmetic",
      "It leans towards 7, but 1 looks plausible too",
    ],
    answer: 2,
    why: "The ten numbers always add up to 100%. A close second place is a useful warning that the picture is ambiguous.",
  },
  {
    question: "Why does the network with random weights read digits so badly?",
    options: [
      "It has fewer neurons than the trained one",
      "Its connections have not been adjusted to any examples yet",
      "It reads the picture upside down",
    ],
    answer: 1,
    why: "Both networks have the same shape and do the same sums. All the knowledge is in the values of the weights, and those come from training.",
  },
  {
    question: "You draw a cat. What will this network do?",
    options: ["Answer with a digit anyway", "Say that it does not know", "Give every digit exactly 10%"],
    answer: 0,
    why: "Ten digits are the only answers it has, and it must spread 100% over them. A network can sound sure about something it was never trained on.",
  },
];

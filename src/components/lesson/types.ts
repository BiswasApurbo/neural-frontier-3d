import type { ReactNode } from "react";

export interface LessonStep {
  /** Stable id, saved in the learner's progress. */
  id: string;
  title: string;
  body: ReactNode;
  /** Puts the scene in the right state for this step. Runs when the step opens. */
  setup?: () => void;
  /** The controls this step talks about, shown right under the text. */
  controls?: ReactNode;
  /** Something to achieve. `met` is read from the running algorithm. */
  goal?: { text: string; met: boolean };
}

export interface QuizQuestion {
  question: string;
  options: readonly string[];
  /** Index of the right option. */
  answer: number;
  why: string;
}

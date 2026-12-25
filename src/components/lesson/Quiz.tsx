"use client";

import Link from "next/link";
import { useState } from "react";
import { modules, moduleBySlug } from "@/content/modules";
import { actions, useAppState } from "@/lib/state/store";
import { Button } from "@/components/ui/controls";
import type { QuizQuestion } from "./types";

export function Quiz({ slug, questions }: { slug: string; questions: readonly QuizQuestion[] }) {
  const [picks, setPicks] = useState<number[]>([]);
  const [index, setIndex] = useState(0);
  const saved = useAppState((s) => s.modules[slug]);
  const done = index >= questions.length;
  const score = picks.filter((p, i) => p === questions[i].answer).length;

  if (done) {
    const next = modules[moduleBySlug(slug).number % modules.length];
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">
          {score} of {questions.length} right
        </h2>
        <p>
          {score === questions.length
            ? "Every answer correct. You have this one."
            : score >= questions.length * 0.6
              ? "Good work. Look at the ones you missed, then try again whenever you like."
              : "This one takes practice. Go back to the lesson, then try again: only your best score is kept."}
        </p>
        <ol className="space-y-3 text-sm">
          {questions.map((q, i) => (
            <li key={i} className="border-t border-line pt-3">
              <p className="font-medium">
                <span className={picks[i] === q.answer ? "text-good" : "text-bad"}>
                  {picks[i] === q.answer ? "✓ Right: " : "✗ Missed: "}
                </span>
                {q.question}
              </p>
              {picks[i] !== q.answer && <p className="mt-1 text-muted">Answer: {q.options[q.answer]}</p>}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setPicks([]);
              setIndex(0);
            }}
          >
            Try again
          </Button>
          <Link
            href={`/learn/${next.slug}`}
            className="inline-flex min-h-9 items-center rounded-md bg-amber px-3.5 text-sm font-semibold text-amber-ink hover:brightness-110"
          >
            Go to {next.place}
          </Link>
        </div>
      </div>
    );
  }

  const q = questions[index];
  const pick = picks[index] as number | undefined;
  const answered = pick !== undefined;
  return (
    <div className="space-y-4">
      <p className="tnum text-sm text-muted">
        Question {index + 1} of {questions.length}
        {saved?.quizTotal ? `. Your best so far: ${saved.quizBest} of ${saved.quizTotal}` : ""}
      </p>
      <h2 className="text-lg font-semibold">{q.question}</h2>
      <div className="space-y-2" role="group" aria-label="Answers">
        {q.options.map((option, i) => {
          const right = answered && i === q.answer;
          const wrong = answered && i === pick && i !== q.answer;
          return (
            <button
              key={i}
              type="button"
              disabled={answered}
              onClick={() => setPicks([...picks, i])}
              className={`block w-full rounded-md border px-3.5 py-2.5 text-left ${
                right
                  ? "border-data-teal bg-raised"
                  : wrong
                    ? "border-data-coral bg-raised"
                    : "border-line bg-raised enabled:hover:border-line-strong"
              }`}
            >
              {right && <span className="font-semibold text-good">✓ </span>}
              {wrong && <span className="font-semibold text-bad">✗ </span>}
              {option}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {answered && (
          <div className="space-y-3 rounded-md bg-raised p-4">
            <p>
              <strong className={pick === q.answer ? "text-good" : "text-bad"}>
                {pick === q.answer ? "Right. " : "Not quite. "}
              </strong>
              {q.why}
            </p>
            <Button
              kind="primary"
              onClick={() => {
                if (index + 1 === questions.length) actions.finishQuiz(slug, score, questions.length);
                setIndex(index + 1);
              }}
            >
              {index + 1 === questions.length ? "See my score" : "Next question"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

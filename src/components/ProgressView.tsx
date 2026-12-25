"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/controls";
import { achievements } from "@/content/achievements";
import { modules } from "@/content/modules";
import { actions, moduleFraction, useAppState } from "@/lib/state/store";

export function ProgressView() {
  const progress = useAppState((s) => s.modules);
  const have = useAppState((s) => s.achievements);
  const [asking, setAsking] = useState(false);
  const total = modules.reduce((sum, m) => sum + moduleFraction(progress[m.slug], m.steps), 0) / modules.length;
  return (
    <>
      <p className="mt-3 text-lg text-muted">
        You have finished <span className="tnum text-text">{Math.round(total * 100)}%</span> of the book. This is saved in
        this browser only.
      </p>
      <ul className="mt-8">
        {modules.map((m) => {
          const p = progress[m.slug];
          return (
            <li key={m.slug} className="grid items-baseline gap-x-6 gap-y-1 border-t border-line py-3 sm:grid-cols-[1fr_8rem_8rem_8rem]">
              <Link href={`/learn/${m.slug}`} className="font-medium hover:underline">
                {m.place}
              </Link>
              <span className="tnum text-sm text-muted">Lesson {Math.min(p?.steps.length ?? 0, m.steps)}/{m.steps}</span>
              <span className="tnum text-sm text-muted">Tasks {p?.goals.length ?? 0} done</span>
              <span className="tnum text-sm text-muted">{p?.quizTotal ? `Quiz ${p.quizBest}/${p.quizTotal}` : "Quiz not taken"}</span>
            </li>
          );
        })}
      </ul>
      <h2 className="mt-12 text-2xl font-semibold">Achievements</h2>
      <p className="tnum mt-1 text-muted">
        {achievements.filter((a) => have[a.id]).length} of {achievements.length} earned
      </p>
      <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
        {achievements.map((a) => (
          <li key={a.id} className="grid grid-cols-[1.75rem_1fr] border-t border-line py-3">
            <span aria-hidden="true" className={have[a.id] ? "text-good" : "text-line-strong"}>
              {have[a.id] ? "✓" : "○"}
            </span>
            <span>
              <span className={`font-medium ${have[a.id] ? "" : "text-muted"}`}>
                {a.name}
                <span className="sr-only">{have[a.id] ? " (earned)" : " (not earned yet)"}</span>
              </span>
              <span className="block text-sm text-muted">{a.how}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-6">
        {asking ? (
          <>
            <p className="mr-2">Erase all progress and scores? This cannot be undone.</p>
            <Button
              onClick={() => {
                actions.resetProgress();
                setAsking(false);
              }}
            >
              Erase progress
            </Button>
            <Button onClick={() => setAsking(false)}>Keep it</Button>
          </>
        ) : (
          <Button onClick={() => setAsking(true)}>Erase my progress</Button>
        )}
      </div>
    </>
  );
}

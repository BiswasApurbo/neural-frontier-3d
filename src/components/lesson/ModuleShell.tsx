"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/controls";
import { Viewport, type ViewportProps } from "@/components/viewport/Viewport";
import { moduleBySlug } from "@/content/modules";
import { shareHash } from "@/lib/state/hooks";
import { actions, useAppState } from "@/lib/state/store";
import { Quiz } from "./Quiz";
import type { LessonStep, QuizQuestion } from "./types";

const TABS = ["Lesson", "Sandbox", "Quiz", "How it works"] as const;
type Tab = (typeof TABS)[number];

export interface ModuleShellProps<S, E> {
  slug: string;
  view: ViewportProps<S, E>;
  run: {
    running: boolean;
    onToggle: () => void;
    onStep?: () => void;
    onReset: () => void;
    stepLabel?: string;
    /** Pressing play would do nothing right now, for example because the run finished. */
    disabled?: boolean;
  };
  /** One short sentence about what is happening right now. Also read to screen readers. */
  status: string;
  lesson: readonly LessonStep[];
  sandbox: ReactNode;
  quiz: readonly QuizQuestion[];
  how: ReactNode;
  /** Live numbers and charts. */
  readouts: ReactNode;
  /** The current setup, copied into a link by "Share this setup". */
  share?: Record<string, string | number | boolean>;
}

export function ModuleShell<S, E = never>(props: ModuleShellProps<S, E>) {
  const { slug, run, lesson } = props;
  const meta = moduleBySlug(slug);
  const [tab, setTab] = useState<Tab>("Lesson");
  const [index, setIndex] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const step = lesson[index];
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useAppState((s) => s.modules[slug]?.steps);
  const goalsMet = useAppState((s) => s.modules[slug]?.goals);
  const goalDone = step.goal && (step.goal.met || goalsMet?.includes(step.id));

  useEffect(() => actions.seeStep(slug, step.id), [slug, step.id]);
  useEffect(() => {
    for (const s of lesson) if (s.id === step.id && s.goal?.met) actions.meetGoal(slug, s.id);
  }, [slug, lesson, step.id]);

  const go = (to: number) => {
    setIndex(to);
    lesson[to].setup?.();
    // Once the new step is on screen, take the reader (and their screen reader) to its title.
    requestAnimationFrame(() => {
      panel.current?.scrollTo({ top: 0 });
      heading.current?.focus();
    });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === " " && !run.disabled) run.onToggle();
    else if (e.key.toLowerCase() === "n" && run.onStep) run.onStep();
    else if (e.key.toLowerCase() === "r") run.onReset();
    else return props.view.onKey?.(e) ?? false;
    return true;
  };

  const onTabKey = (e: KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!move) return;
    const next = TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <SiteHeader title={meta.place} subtitle={meta.concept} />
      <main id="main" tabIndex={-1} className="grid flex-1 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)] lg:grid-rows-[minmax(0,1fr)_auto]">
        <section
          aria-label="Scene"
          className="sticky top-0 z-10 flex h-[46dvh] min-h-72 flex-col border-b border-line bg-ink [@media(max-height:560px)]:static lg:static lg:h-auto lg:min-h-0 lg:border-b-0"
        >
          <div className="relative min-h-0 flex-1">
            <Viewport
              {...props.view}
              onKey={onKey}
              keyHelp={`Space plays or pauses. ${run.onStep ? "N takes one step. " : ""}R resets. ${props.view.keyHelp ?? ""}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-y border-line bg-surface px-3 py-2">
            <Button kind="primary" onClick={run.onToggle} disabled={run.disabled}>
              {run.running ? "Pause" : "Play"}
            </Button>
            {run.onStep && (
              <Button onClick={run.onStep} disabled={run.disabled}>
                {run.stepLabel ?? "Step"}
              </Button>
            )}
            <Button onClick={run.onReset}>Reset</Button>
            <Status text={props.status} />
          </div>
        </section>

        <section
          aria-label="Learn"
          className="flex min-h-0 flex-col border-line bg-surface lg:row-span-2 lg:border-l"
        >
          <div
            role="tablist"
            aria-label="Module sections"
            className="flex shrink-0 gap-1 border-b border-line px-2"
            onKeyDown={onTabKey}
          >
            {TABS.map((t) => (
              <button
                key={t}
                id={`tab-${t}`}
                type="button"
                role="tab"
                aria-selected={t === tab}
                aria-controls="module-panel"
                tabIndex={t === tab ? 0 : -1}
                onClick={() => setTab(t)}
                className="min-h-11 whitespace-nowrap border-b-2 border-transparent px-2.5 text-[0.95rem] text-muted -outline-offset-2 hover:text-text aria-selected:border-amber aria-selected:text-text"
              >
                {t}
              </button>
            ))}
          </div>
          <div
            ref={panel}
            id="module-panel"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
            className="min-h-0 flex-1 p-5 -outline-offset-2 lg:overflow-y-auto"
          >
            {tab === "Lesson" && (
              <div className="space-y-5">
                <StepDots seen={lesson.map((s) => !!seen?.includes(s.id))} index={index} onPick={go} />
                <div>
                  <h2
                    ref={heading}
                    tabIndex={-1}
                    className="scroll-mt-[calc(46dvh+3.5rem)] text-2xl font-semibold focus:outline-none lg:scroll-mt-0"
                  >
                    {step.title}
                  </h2>
                  <div className="prose-lesson mt-3">{step.body}</div>
                </div>
                {step.goal && (
                  <div className={`rounded-md border p-4 ${goalDone ? "border-data-teal" : "border-line-strong"}`}>
                    <p className={`text-sm font-semibold ${goalDone ? "text-good" : "text-amber"}`} aria-live="polite">
                      {goalDone ? "✓ Done" : "Your turn"}
                    </p>
                    <p className="mt-1">{step.goal.text}</p>
                  </div>
                )}
                {step.controls && <div className="space-y-4">{step.controls}</div>}
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <Button onClick={() => go(index - 1)} disabled={index === 0}>
                    Back
                  </Button>
                  {index + 1 < lesson.length ? (
                    <Button kind="primary" onClick={() => go(index + 1)}>
                      Next
                    </Button>
                  ) : (
                    <Button kind="primary" onClick={() => setTab("Quiz")}>
                      Take the quiz
                    </Button>
                  )}
                  {step.setup && <Button onClick={step.setup}>Set up again</Button>}
                </div>
              </div>
            )}
            {tab === "Sandbox" && (
              <div className="space-y-4">
                {props.sandbox}
                {props.share && <ShareButton config={props.share} />}
              </div>
            )}
            {tab === "Quiz" && <Quiz slug={slug} questions={props.quiz} />}
            {tab === "How it works" && <div className="prose-lesson space-y-1">{props.how}</div>}
          </div>
        </section>

        <section
          aria-label="Live readings"
          className="border-t border-line bg-surface p-4 lg:max-h-[42vh] lg:overflow-y-auto lg:border-t-0"
        >
          {props.readouts}
        </section>
      </main>
    </div>
  );
}

function StepDots(props: { seen: boolean[]; index: number; onPick: (i: number) => void }) {
  return (
    <nav aria-label="Lesson steps" className="flex items-center gap-1">
      {props.seen.map((seen, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Step ${i + 1}${seen ? ", read" : ""}`}
          aria-current={i === props.index ? "step" : undefined}
          onClick={() => props.onPick(i)}
          className="group grid h-7 flex-1 place-items-center"
        >
          <span
            className={`h-1 w-full rounded-full ${i === props.index ? "bg-amber" : seen ? "bg-line-strong" : "bg-line group-hover:bg-line-strong"}`}
          />
        </button>
      ))}
      <span className="tnum ml-2 text-sm text-muted">
        {props.index + 1}/{props.seen.length}
      </span>
    </nav>
  );
}

/** Shows the status at once, but reads it aloud at most every few seconds. */
function Status({ text }: { text: string }) {
  const spoken = useRef<HTMLSpanElement>(null);
  const latest = useRef(text);
  useEffect(() => {
    latest.current = text;
  }, [text]);
  useEffect(() => {
    const id = setInterval(() => {
      if (spoken.current && spoken.current.textContent !== latest.current)
        spoken.current.textContent = latest.current;
    }, 3000);
    return () => clearInterval(id);
  }, []);
  return (
    <p className="tnum min-w-0 flex-1 basis-40 text-sm text-muted" data-testid="status">
      <span aria-hidden="true">{text}</span>
      <span ref={spoken} aria-live="polite" className="sr-only" />
    </p>
  );
}

function ShareButton({ config }: { config: Record<string, string | number | boolean> }) {
  const [note, setNote] = useState("");
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}${shareHash(config)}`;
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied. It opens this module with the same settings.");
    } catch {
      window.history.replaceState(null, "", url);
      setNote("Copy the address from your browser's address bar.");
    }
  };
  return (
    <div className="border-t border-line pt-4">
      <Button onClick={share}>Share this setup</Button>
      <p role="status" className="mt-2 text-sm text-muted">
        {note}
      </p>
    </div>
  );
}

/** The maths behind a module, folded away until someone wants it. */
export function Maths({ children, title = "Show the maths" }: { children: ReactNode; title?: string }) {
  return (
    <details className="mt-4 rounded-md border border-line p-4">
      <summary className="font-medium">{title}</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

/** One formula on its own line, with an optional copy using the live numbers. */
export function Formula({ children, live }: { children: ReactNode; live?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md bg-ink px-4 py-3">
      <p className="tnum whitespace-nowrap text-lg">{children}</p>
      {live && <p className="tnum mt-1 whitespace-nowrap text-sm text-amber">{live}</p>}
    </div>
  );
}

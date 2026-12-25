"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Viewport } from "@/components/viewport/Viewport";
import { modules } from "@/content/modules";
import { moduleFraction, useAppState } from "@/lib/state/store";
import { drawHome, tapHome } from "./draw";

const loadScene = () => import("./scene").then((m) => m.createHomeScene);

const camera = {
  position: [0, 15.5, 18.5] as [number, number, number],
  target: [0, 0, -1.6] as [number, number, number],
  fov: 38,
  minDistance: 9,
  maxDistance: 34,
  fitAspect: 1.55,
  maxPolar: 1.25,
  panRadius: 0,
};

export function HomeMap() {
  const router = useRouter();
  const progress = useAppState((s) => s.modules);
  const [listed, setListed] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const done = useMemo(
    () => Object.fromEntries(modules.map((m) => [m.slug, moduleFraction(progress[m.slug], m.steps)])),
    [progress],
  );
  const state = useMemo(() => ({ done, highlight: listed }), [done, listed]);
  const started = modules.some((m) => done[m.slug] > 0);
  const next = modules.find((m) => done[m.slug] < 0.999) ?? modules[0];

  return (
    <>
      <section className="relative h-[calc(100svh-7rem)] max-h-[42rem] min-h-[34rem] sm:max-h-[60rem]" aria-label="Map of the eight places">
        <Viewport
          state={state}
          create3D={loadScene}
          draw2D={drawHome}
          tap2D={tapHome}
          onEvent={(e) => (e.type === "open" ? router.push(`/learn/${e.slug}`) : setPointed(e.slug))}
          camera={camera}
          pageScroll
          label="Map of eight places, one for each machine-learning idea. The same places are listed below as links."
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-linear-to-b from-ink via-ink/75 to-transparent px-4 pb-16 pt-6 sm:px-8 sm:pt-9">
          <h1 className="max-w-2xl text-4xl font-bold sm:text-6xl">Walk through how machines learn</h1>
          <p className="mt-3 max-w-xl text-lg text-muted">
            Eight places to explore. In each one a real learning algorithm is running, and you hold the controls.
          </p>
          <Link
            href={`/learn/${next.slug}`}
            className="pointer-events-auto mt-5 inline-flex min-h-11 items-center rounded-md bg-amber px-5 font-semibold text-amber-ink hover:brightness-110"
          >
            {started ? `Continue: ${next.place}` : "Start in the valley"}
          </Link>
        </div>
        <p className="pointer-events-none absolute bottom-3 right-3 hidden max-w-xs text-right text-sm text-muted sm:block">
          {pointed
            ? modules.find((m) => m.slug === pointed)?.tagline
            : "Drag to turn the map. Tap a place to enter, or tap open land to drop a ball."}
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-8" aria-labelledby="places">
        <h2 id="places" className="text-3xl font-semibold">
          The route
        </h2>
        <p className="mt-2 max-w-2xl text-muted">
          Each place builds on the one before, but you can start anywhere. No maths or coding needed.
        </p>
        <ol className="mt-6 grid gap-x-10 md:grid-cols-2">
          {modules.map((m) => {
            const pct = Math.round(done[m.slug] * 100);
            return (
              <li key={m.slug} className="border-t border-line">
                <Link
                  href={`/learn/${m.slug}`}
                  onMouseEnter={() => setListed(m.slug)}
                  onMouseLeave={() => setListed(null)}
                  onFocus={() => setListed(m.slug)}
                  onBlur={() => setListed(null)}
                  className="group grid grid-cols-[2.5rem_1fr] gap-x-2 py-5"
                >
                  <span className="font-display text-2xl font-semibold text-amber">{m.number}</span>
                  <span>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className="font-display text-xl font-semibold group-hover:underline">{m.place}</span>
                      <span className="tnum text-sm text-muted">
                        {pct === 0 ? `${m.minutes} minutes` : pct === 100 ? "✓ Finished" : `${pct}% done`}
                      </span>
                    </span>
                    <span className="mt-1 block text-muted">{m.tagline}</span>
                    {pct > 0 && (
                      <span className="mt-3 block h-1 rounded-full bg-line" aria-hidden="true">
                        <span
                          className={`block h-full rounded-full ${pct === 100 ? "bg-data-teal" : "bg-amber"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

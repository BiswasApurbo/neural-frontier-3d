"use client";

import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { useAppState } from "./store";

function subscribeMedia(query: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  };
}
const REDUCE = "(prefers-reduced-motion: reduce)";
const subscribeReduce = subscribeMedia(REDUCE);

/** True when the system asks for less motion, unless the learner overrode it. */
export function useReducedMotion(): boolean {
  const setting = useAppState((s) => s.settings.motion);
  const system = useSyncExternalStore(
    subscribeReduce,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
  return setting === "system" ? system : setting === "reduce";
}

const noop = () => () => {};
/** False while prerendering and hydrating, true afterwards. */
export const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

/**
 * Calls onTick with the number of simulation steps that are due.
 * Tied to animation frames, so it stops by itself in a hidden tab, and capped
 * so a slow device falls behind instead of freezing.
 */
export function useSimLoop(
  running: boolean,
  stepsPerSecond: number,
  onTick: (steps: number) => void,
) {
  const tick = useEffectEvent(onTick);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    let due = 0;
    const cap = Math.max(1, Math.ceil(stepsPerSecond / 10));
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      due += (Math.min(now - last, 250) / 1000) * stepsPerSecond;
      last = now;
      const n = Math.floor(due);
      if (n > 0) {
        due -= n;
        tick(Math.min(n, cap));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, stepsPerSecond]);
}

type Config = Record<string, number | string | boolean>;

/** Reads "#lr=0.1&momentum=1" back into a config, ignoring unknown or invalid values. */
export function parseShared<C extends Config>(hash: string, base: C, valid: (c: C) => boolean): C | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const out: Config = { ...base };
  let found = false;
  for (const [key, fallback] of Object.entries(base)) {
    const raw = params.get(key);
    if (raw === null) continue;
    const value =
      typeof fallback === "number" ? Number(raw) : typeof fallback === "boolean" ? raw === "1" : raw;
    if (typeof value === "number" && (raw === "" || !Number.isFinite(value))) continue;
    out[key] = value;
    found = true;
  }
  return found && valid(out as C) ? (out as C) : null;
}

export function shareHash(config: Config): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(config)) p.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  return `#${p}`;
}

/** Applies a setup shared as a link, once, when the page opens. */
export function useSharedSetup<C extends Config>(base: C, valid: (c: C) => boolean, apply: (c: C) => void) {
  const run = useEffectEvent(() => {
    const c = parseShared(window.location.hash, base, valid);
    if (c) apply(c);
  });
  useEffect(() => run(), []);
}

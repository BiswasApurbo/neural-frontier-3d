"use client";

import { useSyncExternalStore } from "react";

/**
 * Everything the learner owns lives in one localStorage record: progress,
 * quiz scores, achievements and display settings. Nothing leaves the browser.
 */
export const STORAGE_KEY = "neural-frontier-3d:v1";

export type QualitySetting = "auto" | "high" | "low" | "2d";
export type MotionSetting = "system" | "reduce" | "full";

export interface ModuleProgress {
  steps: string[];
  goals: string[];
  quizBest: number;
  quizTotal: number;
  quizAttempts: number;
}

export interface AppState {
  modules: Record<string, ModuleProgress>;
  achievements: Record<string, number>;
  settings: { quality: QualitySetting; motion: MotionSetting; showFps: boolean };
}

export const EMPTY_PROGRESS: ModuleProgress = {
  steps: [],
  goals: [],
  quizBest: 0,
  quizTotal: 0,
  quizAttempts: 0,
};

export const DEFAULT_STATE: AppState = {
  modules: {},
  achievements: {},
  settings: { quality: "auto", motion: "system", showFps: false },
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : [];
const count = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

/** Reads a saved record, dropping anything malformed instead of crashing on it. */
export function parseState(raw: string | null): AppState {
  if (!raw) return DEFAULT_STATE;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_STATE;
  }
  if (!isRecord(data)) return DEFAULT_STATE;
  const modules: AppState["modules"] = {};
  if (isRecord(data.modules)) {
    for (const [slug, m] of Object.entries(data.modules)) {
      if (!isRecord(m)) continue;
      const quizTotal = count(m.quizTotal);
      modules[slug] = {
        steps: strings(m.steps),
        goals: strings(m.goals),
        quizTotal,
        quizBest: Math.min(count(m.quizBest), quizTotal),
        quizAttempts: count(m.quizAttempts),
      };
    }
  }
  const achievements: AppState["achievements"] = {};
  if (isRecord(data.achievements)) {
    for (const [id, at] of Object.entries(data.achievements))
      if (typeof at === "number" && Number.isFinite(at)) achievements[id] = at;
  }
  const s = isRecord(data.settings) ? data.settings : {};
  return {
    modules,
    achievements,
    settings: {
      quality: (["auto", "high", "low", "2d"] as const).find((q) => q === s.quality) ?? "auto",
      motion: (["system", "reduce", "full"] as const).find((m) => m === s.motion) ?? "system",
      showFps: s.showFps === true,
    },
  };
}

let state: AppState = DEFAULT_STATE;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = parseState(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Storage is blocked (private mode, embedded frame): run without saving.
  }
}

function set(next: AppState) {
  if (next === state) return;
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Same as above. Progress still works for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    state = parseState(e.newValue);
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getState(): AppState {
  load();
  return state;
}

export function useAppState<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(getState()),
    () => select(DEFAULT_STATE),
  );
}

function updateModule(slug: string, change: (m: ModuleProgress) => ModuleProgress) {
  const s = getState();
  const before = s.modules[slug] ?? EMPTY_PROGRESS;
  const after = change(before);
  if (after !== before) set({ ...s, modules: { ...s.modules, [slug]: after } });
}

export const actions = {
  seeStep: (slug: string, step: string) =>
    updateModule(slug, (m) => (m.steps.includes(step) ? m : { ...m, steps: [...m.steps, step] })),
  meetGoal: (slug: string, step: string) =>
    updateModule(slug, (m) => (m.goals.includes(step) ? m : { ...m, goals: [...m.goals, step] })),
  finishQuiz: (slug: string, score: number, total: number) =>
    updateModule(slug, (m) => ({
      ...m,
      quizTotal: total,
      quizBest: Math.max(m.quizTotal === total ? m.quizBest : 0, score),
      quizAttempts: m.quizAttempts + 1,
    })),
  award: (id: string) => {
    const s = getState();
    if (!s.achievements[id]) set({ ...s, achievements: { ...s.achievements, [id]: Date.now() } });
  },
  setSettings: (patch: Partial<AppState["settings"]>) => {
    const s = getState();
    set({ ...s, settings: { ...s.settings, ...patch } });
  },
  resetProgress: () => set({ ...getState(), modules: {}, achievements: {} }),
};

/** Lesson steps count for 60% of a module, the best quiz score for 40%. */
export function moduleFraction(m: ModuleProgress | undefined, stepCount: number): number {
  if (!m) return 0;
  const steps = stepCount ? Math.min(m.steps.length / stepCount, 1) : 0;
  const quiz = m.quizTotal ? m.quizBest / m.quizTotal : 0;
  return steps * 0.6 + quiz * 0.4;
}

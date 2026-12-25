"use client";

import { useEffect, useSyncExternalStore } from "react";
import { achievements, type Achievement } from "@/content/achievements";
import { actions, useAppState } from "@/lib/state/store";

let toast: Achievement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function showToast(next: Achievement | null) {
  toast = next;
  clearTimeout(timer);
  if (next) timer = setTimeout(() => showToast(null), 6000);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Compares progress with the list of achievements and announces new ones. */
export function AchievementWatcher() {
  const progress = useAppState((s) => s.modules);
  const have = useAppState((s) => s.achievements);
  const shown = useSyncExternalStore(subscribe, () => toast, () => null);

  useEffect(() => {
    const fresh = achievements.filter((a) => !have[a.id] && a.earned(progress));
    for (const a of fresh) actions.award(a.id);
    if (fresh.length) showToast(fresh[fresh.length - 1]);
  }, [progress, have]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 lg:justify-end">
      {shown && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-lg border border-data-teal bg-raised px-4 py-3 shadow-xl shadow-ink">
          <p>
            <span className="block text-sm text-good">✓ Achievement earned</span>
            <strong className="font-display">{shown.name}</strong>
          </p>
          <button type="button" className="min-h-9 px-2 text-sm text-muted underline hover:text-text" onClick={() => showToast(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

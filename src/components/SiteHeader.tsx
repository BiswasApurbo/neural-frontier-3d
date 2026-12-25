"use client";

import Link from "next/link";
import { useRef } from "react";
import { Choice, Toggle } from "@/components/ui/controls";
import { actions, useAppState } from "@/lib/state/store";

export function SiteHeader({ title, subtitle }: { title?: string; subtitle?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const settings = useAppState((s) => s.settings);
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-line bg-ink px-3 py-1.5 sm:px-4">
      <Link href="/" className="flex min-h-10 items-center gap-2 font-display font-semibold" aria-label="Neural Frontier 3D, back to the map">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="var(--color-amber)" strokeWidth="1.6" aria-hidden="true">
          <path d="M2.5 12c0-5 4-9 9.500-9s9.500 3.500 9.500 8.500-4 9.500-9.500 9.500S2.500 17 2.500 12Z" />
          <path d="M6.500 12.200c0-3 2.300-5.200 5.500-5.200s5.500 2 5.500 4.800-2.300 5.200-5.500 5.200-5.500-2-5.500-4.800Z" />
          <circle cx="12" cy="12" r="1.600" fill="var(--color-amber)" stroke="none" />
        </svg>
        <span className={title ? "hidden md:inline" : ""}>Neural Frontier 3D</span>
      </Link>
      {title && (
        <div className="min-w-0 flex-1 border-l border-line pl-3">
          <h1 className="truncate text-base font-semibold">{title}</h1>
          <p className="truncate text-sm leading-tight text-muted">{subtitle}</p>
        </div>
      )}
      <nav aria-label="Site" className="ml-auto flex items-center text-[0.95rem] text-muted">
        <Link href="/glossary" className="hidden min-h-10 items-center px-2.5 hover:text-text sm:flex">
          Glossary
        </Link>
        <Link href="/progress" className="flex min-h-10 items-center px-2.5 hover:text-text">
          Progress
        </Link>
        <button type="button" className="min-h-10 px-2.5 hover:text-text" onClick={() => dialog.current?.showModal()}>
          Settings
        </button>
      </nav>
      <dialog
        ref={dialog}
        aria-labelledby="settings-title"
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-6 text-text backdrop:bg-ink/75"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <h2 id="settings-title" className="text-xl font-semibold">
          Settings
        </h2>
        <div className="mt-4 space-y-5">
          <Choice
            label="Picture quality"
            value={settings.quality}
            options={[
              { value: "auto", label: "Automatic" },
              { value: "high", label: "High" },
              { value: "low", label: "Low" },
              { value: "2d", label: "Flat 2D" },
            ]}
            onChange={(quality) => actions.setSettings({ quality })}
            hint="Automatic lowers the detail when your device cannot keep up. Flat 2D works without 3D graphics."
          />
          <Choice
            label="Movement"
            value={settings.motion}
            options={[
              { value: "system", label: "Follow my system" },
              { value: "reduce", label: "Less movement" },
              { value: "full", label: "Full movement" },
            ]}
            onChange={(motion) => actions.setSettings({ motion })}
          />
          <Toggle
            label="Show frame rate"
            checked={settings.showFps}
            onChange={(showFps) => actions.setSettings({ showFps })}
          />
          <div>
            <h3 className="font-medium">Keyboard</h3>
            <p className="mt-1 text-sm text-muted">
              Tab to the scene first. Arrow keys turn the camera, + and − zoom, 0 resets the view, Space plays or
              pauses, N takes one step, R resets. Scenes with things to place use W A S D to move a marker and Enter to
              place.
            </p>
          </div>
        </div>
        <form method="dialog" className="mt-6">
          <button className="min-h-10 rounded-md bg-amber px-4 font-semibold text-amber-ink">Done</button>
        </form>
      </dialog>
    </header>
  );
}

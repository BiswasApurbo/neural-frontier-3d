"use client";

import { useId, type ReactNode } from "react";

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const { value, min, max } = props;
  const shown = props.format ? props.format(value) : String(value);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-medium">
          {props.label}
        </label>
        <output htmlFor={id} className="tnum text-sm text-muted">
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="range"
        style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        min={min}
        max={max}
        step={props.step}
        value={value}
        disabled={props.disabled}
        aria-valuetext={shown}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      {props.hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function Toggle(props: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-9 items-center justify-between gap-3">
        <span className="font-medium">{props.label}</span>
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={props.checked}
          disabled={props.disabled}
          aria-describedby={props.hint ? `${id}-hint` : undefined}
          onChange={(e) => props.onChange(e.target.checked)}
        />
        <span
          aria-hidden="true"
          className="relative h-6 w-11 shrink-0 rounded-full border border-line-strong bg-ink transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-[18px] after:rounded-full after:bg-muted after:transition-transform peer-checked:border-amber peer-checked:bg-amber peer-checked:after:translate-x-5 peer-checked:after:bg-amber-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber peer-disabled:opacity-45"
        />
      </label>
      {props.hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function Choice<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{props.label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {props.options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-9 items-center rounded-md border border-line px-3 text-sm text-muted hover:border-line-strong hover:text-text has-checked:border-amber has-checked:bg-raised has-checked:text-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-amber"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={o.value === props.value}
              onChange={() => props.onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
      {props.hint && <p className="mt-1.5 text-sm text-muted">{props.hint}</p>}
    </fieldset>
  );
}

export function Button(props: {
  children: ReactNode;
  onClick: () => void;
  kind?: "primary" | "plain";
  disabled?: boolean;
  label?: string;
  pressed?: boolean;
}) {
  const look =
    props.kind === "primary"
      ? "bg-amber font-semibold text-amber-ink hover:brightness-110"
      : "border border-line bg-raised text-text hover:border-line-strong aria-pressed:border-amber";
  return (
    <button
      type="button"
      aria-label={props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`min-h-9 rounded-md px-3.5 text-sm disabled:opacity-45 ${look}`}
    >
      {props.children}
    </button>
  );
}

/** A group of controls. Later groups can start closed to keep the panel calm. */
export function ControlGroup(props: { title: string; children: ReactNode; closed?: boolean }) {
  return (
    <details open={!props.closed} className="group border-t border-line py-3 first:border-t-0">
      <summary className="flex min-h-9 list-none items-center justify-between font-display text-base font-semibold [&::-webkit-details-marker]:hidden">
        {props.title}
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="space-y-4 pt-2">{props.children}</div>
    </details>
  );
}

/** One live number with its name. `tone` adds a colour, the words carry the meaning. */
export function Stat(props: { label: string; value: string; note?: string; tone?: "good" | "bad" }) {
  const ink = props.tone === "good" ? "text-good" : props.tone === "bad" ? "text-bad" : "text-text";
  return (
    <div className="min-w-20">
      <dt className="text-sm text-muted">{props.label}</dt>
      <dd className={`tnum text-lg font-semibold leading-tight ${ink}`}>{props.value}</dd>
      {props.note && <dd className="tnum text-sm text-muted">{props.note}</dd>}
    </div>
  );
}

export function Stats({ children }: { children: ReactNode }) {
  return <dl className="flex flex-wrap gap-x-6 gap-y-2">{children}</dl>;
}

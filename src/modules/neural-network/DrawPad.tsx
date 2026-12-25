"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { hex, rampRgb } from "@/lib/colors";
import { PAD } from "@/lib/ml/digits";
type Spot = [number, number];

/** A 28 x 28 pad for drawing with a mouse, a finger or the keyboard. */
export function DrawPad({ ink, onStroke }: { ink: Float32Array; onStroke: (from: Spot, to: Spot) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<Spot | null>(null);
  const [pen, setPen] = useState<{ at: Spot; down: boolean } | null>(null);

  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    const image = g.createImageData(PAD, PAD);
    ink.forEach((v, i) => image.data.set([...rampRgb(["#18282e", hex.amber], v), 255], i * 4));
    g.putImageData(image, 0, 0);
    if (pen) {
      g.fillStyle = pen.down ? "#ffffff" : hex.blue;
      g.fillRect(pen.at[0], pen.at[1], 1, 1);
    }
  }, [ink, pen]);

  const spot = (e: PointerEvent<HTMLCanvasElement>): Spot => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * PAD - 0.5, ((e.clientY - r.top) / r.height) * PAD - 0.5];
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const now = pen ?? { at: [14, 6] as Spot, down: false };
    if (e.key === " ") {
      e.preventDefault();
      setPen({ at: now.at, down: !now.down });
      if (!now.down) onStroke(now.at, now.at);
      return;
    }
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    e.preventDefault();
    const at: Spot = [Math.min(Math.max(now.at[0] + move[0], 1), PAD - 2), Math.min(Math.max(now.at[1] + move[1], 1), PAD - 2)];
    setPen({ at, down: now.down });
    if (now.down) onStroke(now.at, at);
  };

  return (
    <div>
      <canvas
        ref={ref}
        width={PAD}
        height={PAD}
        tabIndex={0}
        role="application"
        aria-label={`Drawing pad. Arrow keys move the pen, Space puts it ${pen?.down ? "up" : "down"}.`}
        data-testid="pad"
        className="aspect-square w-full max-w-60 touch-none cursor-crosshair rounded-md border border-line-strong [image-rendering:pixelated]"
        onKeyDown={onKeyDown}
        onBlur={() => setPen(null)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = spot(e);
          onStroke(last.current, last.current);
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const to = spot(e);
          onStroke(last.current, to);
          last.current = to;
        }}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
      />
      <p className="mt-1 text-sm text-muted">Draw one large digit. By keyboard: arrows move, Space lifts or lowers the pen.</p>
    </div>
  );
}

/** A small picture of a grid of numbers. Amber is positive, blue is negative. */
export function NumberPicture({ values, columns, label }: { values: Float32Array; columns: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rows = values.length / columns;
  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    const image = g.createImageData(columns, rows);
    const top = values.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
    values.forEach((v, i) =>
      image.data.set([...rampRgb(["#1b2a30", v > 0 ? hex.amber : hex.blue], Math.abs(v) / top), 255], i * 4),
    );
    g.putImageData(image, 0, 0);
  }, [values, columns, rows]);
  return (
    <canvas
      ref={ref}
      width={columns}
      height={rows}
      role="img"
      aria-label={label}
      className="w-32 rounded border border-line [image-rendering:pixelated]"
    />
  );
}

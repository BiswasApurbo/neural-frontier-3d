"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

export interface Series {
  name: string;
  color: string;
  points: readonly { x: number; y: number }[];
  /** A second way to tell lines apart besides colour. */
  dashed?: boolean;
}

export interface LineChartProps {
  title: string;
  series: readonly Series[];
  xLabel: string;
  formatY?: (v: number) => string;
  formatX?: (v: number) => string;
  yMin?: number;
  yMax?: number;
  /** Squash large ranges, for losses that span many sizes. Values must be above zero. */
  log?: boolean;
  /** Marks the current x position. */
  markX?: number;
  height?: number;
  empty?: string;
}

const PAD = { l: 44, r: 10, t: 8, b: 20 };

const short = (v: number) =>
  v === 0 ? "0" : Math.abs(v) >= 1000 || Math.abs(v) < 0.01 ? v.toExponential(0) : String(Number(v.toPrecision(2)));

/** Keeps the shape of a long series while drawing at most `max` points. */
function thin<T>(points: readonly T[], max = 240): readonly T[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

export function LineChart(props: LineChartProps) {
  const { series, log, height = 132 } = props;
  const fy = props.formatY ?? short;
  const fx = props.formatX ?? String;
  const [at, setAt] = useState<number | null>(null);
  // Draw at the real width, so text and lines keep their size.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(320);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const ok = (p: { x: number; y: number }) =>
    Number.isFinite(p.x) && Number.isFinite(p.y) && (!log || p.y > 0);
  const lines = series.map((s) => ({ ...s, points: thin(s.points.filter(ok)) }));
  const all = lines.flatMap((s) => s.points);

  const scale = (v: number) => (log ? Math.log10(v) : v);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of all) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, scale(p.y));
    y1 = Math.max(y1, scale(p.y));
  }
  if (props.yMin !== undefined) y0 = scale(props.yMin);
  if (props.yMax !== undefined) y1 = scale(props.yMax);
  const lastX = x1;
  if (x1 - x0 < 1e-9) x1 = x0 + 1;
  if (y1 - y0 < 1e-9) y1 = y0 + (Math.abs(y0) || 1) * 0.1;

  const px = (x: number) => PAD.l + ((x - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
  const py = (y: number) =>
    PAD.t + (1 - Math.min(Math.max((scale(y) - y0) / (y1 - y0), 0), 1)) * (height - PAD.t - PAD.b);
  const ticks = [0, 0.5, 1].map((t) => {
    const v = y0 + (y1 - y0) * t;
    return log ? 10 ** v : v;
  });

  const nearest = (points: readonly { x: number; y: number }[], x: number) =>
    points.reduce<{ x: number; y: number } | null>(
      (best, p) => (!best || Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best),
      null,
    );
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    setAt(x0 + ((x - PAD.l) / (W - PAD.l - PAD.r)) * (x1 - x0));
  };
  // Read the values under the pointer, or else at the marked position, or else the latest ones.
  const wanted = at ?? props.markX;
  const focus = wanted === undefined || !all.length ? null : nearest(all, wanted)!.x;
  const values = lines.map((s) => {
    const p = focus === null ? s.points[s.points.length - 1] : nearest(s.points, focus);
    return { name: s.name, color: s.color, dashed: s.dashed, text: p ? fy(p.y) : "–" };
  });

  return (
    <figure ref={box} className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">{props.title}</span>
        <span className="tnum text-sm text-muted">
          {focus !== null ? `${props.xLabel} ${fx(focus)}` : "latest"}
        </span>
      </figcaption>
      {all.length ? (
        <svg
          viewBox={`0 0 ${W} ${height}`}
          width={W}
          height={height}
          className="block max-w-full touch-pan-y"
          role="img"
          aria-label={`${props.title}. ${values.map((v) => `${v.name}: ${v.text}`).join(", ")}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setAt(null)}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={PAD.l} x2={W - PAD.r} y1={py(t)} y2={py(t)} stroke="var(--color-line)" />
              <text x={PAD.l - 6} y={py(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
                {fy(t)}
              </text>
            </g>
          ))}
          <text x={PAD.l} y={height - 4} fontSize="11" fill="var(--color-muted)">
            {fx(x0)}
          </text>
          <text x={W - PAD.r} y={height - 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
            {`${props.xLabel} ${fx(lastX)}`}
          </text>
          {props.markX !== undefined && props.markX >= x0 && props.markX <= x1 && (
            <line
              x1={px(props.markX)} x2={px(props.markX)} y1={PAD.t} y2={height - PAD.b}
              stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4"
            />
          )}
          {lines.map((s) => (
            <g key={s.name}>
              <path
                d={s.points.map((p, i) => `${i ? "L" : "M"}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join("")}
                fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                strokeDasharray={s.dashed ? "5 4" : undefined}
              />
              {[focus === null ? s.points[s.points.length - 1] : nearest(s.points, focus)].map(
                (p) =>
                  p && (
                    <circle
                      key="end" cx={px(p.x)} cy={py(p.y)} r="4" fill={s.color}
                      stroke="var(--color-surface)" strokeWidth="2"
                    />
                  ),
              )}
            </g>
          ))}
        </svg>
      ) : (
        <p className="grid place-items-center rounded-md border border-dashed border-line text-sm text-muted" style={{ height }}>
          {props.empty ?? "Press play to start recording."}
        </p>
      )}
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
        {values.map((v) => (
          <li key={v.name} className="flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden="true">
              <line x2="16" y1="2" y2="2" stroke={v.color} strokeWidth="3" strokeDasharray={v.dashed ? "5 3" : undefined} />
            </svg>
            {v.name} <span className="tnum text-text">{v.text}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

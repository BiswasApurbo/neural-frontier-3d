/** Horizontal bars with a name and a value each, for comparing a handful of amounts. */
export function BarList(props: {
  title: string;
  items: readonly { name: string; value: number; color?: string; strong?: boolean }[];
  max?: number;
  format?: (v: number) => string;
}) {
  const max = props.max ?? Math.max(...props.items.map((i) => i.value), 1e-9);
  const format = props.format ?? ((v: number) => v.toFixed(2));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 font-medium">{props.title}</figcaption>
      <ul className="space-y-0.5 text-sm">
        {props.items.map((item, i) => (
          <li key={i} className="grid grid-cols-[minmax(1.25rem,auto)_1fr_3.25rem] items-center gap-2">
            <span className={item.strong ? "font-semibold" : "text-muted"}>{item.name}</span>
            <span className="h-2.5 rounded-r bg-raised" aria-hidden="true">
              <span
                className="block h-full rounded-r"
                style={{
                  width: `${Math.min(Math.max(item.value / max, 0), 1) * 100}%`,
                  background: item.color ?? "var(--color-data-amber)",
                }}
              />
            </span>
            <span className={`tnum text-right ${item.strong ? "font-semibold" : "text-muted"}`}>
              {format(item.value)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

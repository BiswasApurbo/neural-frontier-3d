import { CLASSES, countKinds, type Federation } from "@/lib/ml/federated";
import { KINDS, kindColor, percent, shares } from "./shared";

/** Every island in one table: its mix of shells, and how its own model is doing. */
export function IslandTable(props: { fed: Federation; selected: number; onSelect: (i: number) => void }) {
  const { fed, selected } = props;
  const share = shares(fed);
  return (
    <div>
      <table className="tnum w-full text-sm">
        <caption className="mb-1 text-left font-medium">The islands</caption>
        <thead className="text-left text-muted">
          <tr>
            <th scope="col" className="py-1 font-normal">No.</th>
            <th scope="col" className="w-2/5 py-1 font-normal">Shells it holds</th>
            <th scope="col" className="py-1 pl-2 text-right font-normal">Own</th>
            <th scope="col" className="py-1 pl-2 text-right font-normal">All</th>
            <th scope="col" className="py-1 pl-2 text-right font-normal">Drift</th>
            <th scope="col" className="py-1 pl-2 text-right font-normal">Counts</th>
          </tr>
        </thead>
        <tbody>
          {fed.islands.map((points, i) => {
            const kinds = countKinds(points);
            const m = fed.models[i];
            const mix = kinds.map((k, c) => (k ? `${k} ${KINDS[c].toLowerCase()}` : "")).filter(Boolean).join(", ");
            return (
              <tr key={i} className={`border-t border-line ${selected === i ? "bg-raised" : ""}`}>
                <th scope="row" className="py-0.5 text-left font-normal">
                  <button
                    type="button"
                    aria-pressed={selected === i}
                    aria-label={`Choose island ${i + 1}`}
                    onClick={() => props.onSelect(i)}
                    className="h-7 min-w-8 rounded border border-line bg-raised px-1.5 hover:border-line-strong aria-pressed:border-amber"
                  >
                    {i + 1}
                  </button>
                </th>
                <td className="py-0.5">
                  <span className="flex items-center gap-2">
                    <span className="w-7 text-right">{points.length}</span>
                    <span className="flex h-3 flex-1 gap-px overflow-hidden rounded-sm" role="img" aria-label={mix} title={mix}>
                      {kinds.map((k, c) => k > 0 && <span key={c} style={{ flexGrow: k, background: kindColor[c] }} />)}
                    </span>
                  </span>
                </td>
                <td className="pl-2 text-right">{m ? percent(m.localAccuracy) : "–"}</td>
                <td className="pl-2 text-right">{m ? percent(m.testAccuracy) : "–"}</td>
                <td className="pl-2 text-right">{m ? m.drift.toFixed(1) : "–"}</td>
                <td className={`pl-2 text-right ${m?.delivered === false ? "text-bad" : ""}`}>
                  {m?.delivered === false ? "lost" : percent(share[i])}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted">
        Own: right answers on the island&apos;s own shells. All: right answers on the test shells. Drift: distance from the shared model it was sent.
      </p>
    </div>
  );
}

export function KindLegend() {
  const shapes = [
    <circle key="0" cx="7" cy="7" r="5" />,
    <rect key="1" x="2.5" y="2.5" width="9" height="9" />,
    <path key="2" d="M7 1.5 13 12H1Z" />,
    <path key="3" d="M7 .5 12 7l-5 6.5L2 7Z" />,
  ];
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted" aria-label="Kinds of shell">
      {Array.from({ length: CLASSES }, (_, c) => (
        <li key={c} className="flex items-center gap-1">
          <svg width="14" height="14" fill={kindColor[c]} aria-hidden="true">{shapes[c]}</svg>
          {KINDS[c]}
        </li>
      ))}
    </ul>
  );
}

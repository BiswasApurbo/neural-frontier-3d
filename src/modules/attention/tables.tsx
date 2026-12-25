import type { AttentionResult } from "@/lib/ml/attention";
import { describeWord } from "@/lib/ml/words";
import { score, share } from "./shared";

/** The shares of one asking word, as bars that add up to 100%. */
export function Shares(props: { words: readonly string[]; weights: readonly number[]; query: number; color: string }) {
  const { words, weights, query } = props;
  if (!words.length) return null;
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex justify-between gap-3 font-medium">
        <span className="truncate">What “{words[query]}” looks at</span>
        <span className="tnum shrink-0 whitespace-nowrap font-normal text-muted">adds up to {share(weights.reduce((a, b) => a + b, 0))}</span>
      </figcaption>
      <ol className={`gap-x-5 text-sm ${words.length > 6 ? "columns-2" : ""}`}>
        {words.map((w, j) => (
          <li key={j} className="grid break-inside-avoid grid-cols-[5.2rem_1fr_2.6rem] items-center gap-2 leading-6">
            <span className={`truncate ${j === query ? "text-amber" : "text-muted"}`} title={w}>{w}</span>
            <span className="h-2.5 rounded-r bg-raised" aria-hidden="true">
              <span className="block h-full rounded-r" style={{ width: `${weights[j] * 100}%`, background: props.color }} />
            </span>
            <span className="tnum text-right">{share(weights[j])}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** Every word against every word. Rows ask, columns are looked at. */
export function HeatTable(props: {
  words: readonly string[];
  weights: readonly (readonly number[])[];
  query: number;
  color: string;
  title: string;
  onPick: (i: number) => void;
}) {
  const { words, weights, query } = props;
  if (!words.length) return null;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="tnum w-full table-fixed border-separate border-spacing-px text-center text-[11px] leading-[15px]">
        <caption className="mb-1 truncate text-left text-base leading-6 font-medium">{props.title}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-16 text-left font-normal text-muted">asks ↓</th>
            {words.map((w, j) => (
              <th key={j} scope="col" className="truncate px-0.5 font-normal text-muted" title={w}>
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weights.map((row, i) => (
            <tr key={i} className={i === query ? "outline outline-1 outline-amber" : ""}>
              <th scope="row" className="p-0 text-left font-normal">
                <button
                  type="button"
                  aria-pressed={i === query}
                  aria-label={`Let word ${i + 1}, ${words[i]}, ask`}
                  onClick={() => props.onPick(i)}
                  className="block w-full truncate rounded-sm px-1 text-left text-muted hover:bg-raised hover:text-text aria-pressed:text-amber"
                >
                  {words[i]}
                </button>
              </th>
              {row.map((v, j) => (
                <td
                  key={j}
                  className="rounded-[2px] text-text"
                  style={{ background: `color-mix(in oklab, ${props.color} ${Math.round(8 + v * 72)}%, var(--color-ink))` }}
                >
                  {v < 0.005 ? <span className="text-muted">0</span> : Math.round(v * 100)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The sum for one asking word, line by line. */
export function Working(props: { words: readonly string[]; result: AttentionResult; query: number; divide: number }) {
  const { words, result, query } = props;
  if (!words.length) return null;
  return (
    <table className="tnum w-full text-sm">
      <caption className="mb-1 text-left font-medium">The sum for “{words[query]}”</caption>
      <thead className="text-muted">
        <tr>
          <th scope="col" className="text-left font-normal">Word</th>
          <th scope="col" className="text-right font-normal">Score</th>
          <th scope="col" className="text-right font-normal">÷ {Number(props.divide.toFixed(2))}</th>
          <th scope="col" className="text-right font-normal">Share</th>
        </tr>
      </thead>
      <tbody>
        {words.map((w, j) => (
          <tr key={j} className="border-t border-line">
            <th scope="row" className="max-w-24 truncate py-0.5 text-left font-normal">{w}</th>
            <td className="text-right">{score(result.scores[query][j])}</td>
            <td className="text-right">{score(result.scaled[query][j])}</td>
            <td className="text-right">{share(result.weights[query][j])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What the module believes about one word before attention starts. */
export function WordCard({ word, place }: { word: string; place: number | null }) {
  const info = describeWord(word);
  const facts = [info.type, ...info.flags, ...(info.group ? [`meaning: ${info.group}`] : ["no known meaning group"]), ...(place === null ? [] : [`place ${place + 1}`])];
  return (
    <div className="rounded-md border border-line p-3 text-sm">
      <p className="font-medium">What the model is told about “{word}”</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {facts.map((f) => (
          <li key={f} className="rounded bg-raised px-2 py-0.5">{f}</li>
        ))}
      </ul>
      <p className="mt-1.5 text-muted">Source: {info.source}.</p>
    </div>
  );
}

/** The blended row, as named features. */
export function Blend(props: { word: string; features: readonly { name: string; value: number }[] }) {
  return (
    <div className="text-sm">
      <p className="font-medium">What “{props.word}” becomes: a blend</p>
      <ul className="mt-1.5 space-y-0.5">
        {props.features.map((f) => (
          <li key={f.name} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-2">
            <span className="text-muted">{f.name}</span>
            <span className="h-2 rounded-r bg-raised" aria-hidden="true">
              <span className="block h-full rounded-r bg-amber" style={{ width: `${f.value * 100}%` }} />
            </span>
            <span className="tnum text-right">{f.value.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

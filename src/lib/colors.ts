/** The same tokens as globals.css, for WebGL and 2D canvas code. */
export const hex = {
  ink: "#0b1418",
  surface: "#111d22",
  raised: "#18282e",
  line: "#294048",
  lineStrong: "#6b858a",
  text: "#e9f0ea",
  muted: "#a5b8b6",
  amber: "#f0b248",
  blue: "#4f93e6",
  coral: "#e0604a",
  teal: "#22a08f",
  violet: "#9a7bea",
  olive: "#7fa834",
  dataAmber: "#cb8c20",
} as const;

/** Fixed categorical order. Never cycle it: no module shows more than six groups. */
export const categorical = [
  hex.dataAmber,
  hex.blue,
  hex.coral,
  hex.teal,
  hex.violet,
  hex.olive,
] as const;

/** Map-style height tint: low ground is sea green, high ground is dry sand. */
export const heightStops = ["#123c44", "#1d5f5f", "#4d8a72", "#a3a878", "#e0c493"] as const;

const parse = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Blends along a list of hex colours. Returns 0-255 channels. */
export function rampRgb(stops: readonly string[], t: number): [number, number, number] {
  const x = Math.min(Math.max(Number.isFinite(t) ? t : 0, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  const a = parse(stops[i]);
  const b = parse(stops[i + 1]);
  const f = x - i;
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number];
}

export const rampCss = (stops: readonly string[], t: number) => `rgb(${rampRgb(stops, t).join(" ")})`;

import { hex } from "@/lib/colors";
import { dot } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { ALL, BLEND, headColor, readings, recipe, shortWord, type ObservatoryEvent, type ObservatoryState } from "./shared";

const columns = (size: { w: number; h: number }, n: number) => {
  const gap = Math.min(130, (size.w - 24) / Math.max(n, 1));
  return { gap, x: (i: number) => size.w / 2 + (i - (n - 1) / 2) * gap };
};

export const drawObservatory: Draw2D<ObservatoryState> = (g, size, state) => {
  const reads = readings(state);
  const n = reads.length;
  g.textBaseline = "middle";
  g.textAlign = "center";
  if (!n) {
    g.fillStyle = hex.muted;
    g.fillText("Type a sentence to begin.", size.w / 2, size.h / 2);
    return;
  }
  const { gap, x } = columns(size, n);
  const all = state.head === ALL;
  const words = state.sentence.words.map(shortWord);
  const longest = Math.max(...words.map((w) => g.measureText(w).width));
  const slanted = longest + 8 > gap;
  const bar = Math.min(72, size.h * 0.14);
  // Leave room under the bars for the words, and for the buttons below them.
  const under = 16 + bar + (slanted ? 40 + longest * 0.72 : 56) + 48;
  const line = Math.round(Math.min(Math.max(size.h - under, size.h * 0.4), size.h * 0.58));

  // Arcs, thin ones first so that the strong links stay on top.
  const arcs = reads
    .flatMap((r, j) => (r.shares ?? [{ head: -2, share: r.hidden ? 0 : -1 }]).map((s) => ({ ...s, j })))
    .filter((s) => s.share === -1 || s.share >= 0.015)
    .sort((p, q) => p.share - q.share);
  const top = 34;
  const room = line - 16 - top;
  for (const { j, head, share } of arcs) {
    const lane = all ? head * 5 : 0;
    g.strokeStyle = head < 0 ? hex.lineStrong : headColor[head];
    g.lineWidth = share === -1 ? 1 : 1 + share * (all ? 7 : 10);
    g.beginPath();
    if (j === state.query) g.ellipse(x(j), line - 26 - lane * 0.6, 9 + lane * 0.5, 15 + lane * 0.6, 0, 0, Math.PI * 2);
    else {
      const [from, to] = [x(state.query), x(j)];
      const rise = Math.min(room, 18 + (Math.abs(to - from) / Math.max(size.w * 0.8, 1)) * room * 1.1 + lane);
      g.moveTo(from, line - 11);
      g.bezierCurveTo(from, line - 11 - rise * 1.33, to, line - 11 - rise * 1.33, to, line - 11);
    }
    g.stroke();
  }

  reads.forEach((r, j) => {
    const asking = j === state.query;
    dot(g, x(j), line, asking ? 9 : 6, asking ? hex.amber : r.hidden ? hex.line : "#8fb4c4", hex.ink);
    const wide = Math.min(26, gap * 0.6);
    g.fillStyle = hex.raised;
    g.fillRect(x(j) - wide / 2, line + 16, wide, bar);
    for (const b of r.bars) {
      const w = all ? wide / 4 : wide;
      const h = Math.max(b.height, 0) * bar;
      g.fillStyle = r.shares ? headColor[b.head] : "#9fb3b4";
      g.fillRect(x(j) - wide / 2 + (all ? b.head * w : 0), line + 16 + bar - h, w - (all ? 1 : 0), h);
    }
    const full = g.font;
    if (gap < 40) g.font = full.replace("13px", "11px");
    g.fillStyle = r.hidden ? hex.muted : hex.text;
    g.fillText(r.hidden && gap < 48 ? "–" : r.text, x(j), line + bar + 27);
    g.font = full;
    g.fillStyle = asking ? "#ffd27d" : r.hidden ? hex.lineStrong : hex.text;
    if (slanted) {
      g.save();
      g.translate(x(j) + 5, line + bar + 40);
      g.rotate(-Math.PI / 4);
      g.textAlign = "right";
      g.fillText(words[j], 0, 0);
      g.restore();
      g.textAlign = "center";
    } else g.fillText(words[j], x(j), line + bar + 47);
  });
  if (state.stage === BLEND) {
    g.fillStyle = "#ffd27d";
    g.fillText(`${words[state.query]} = ${recipe(state)}`, size.w / 2, 18);
  }
};

export const tapObservatory: Tap2D<ObservatoryState, ObservatoryEvent> = (px, _y, size, state) => {
  const n = state.sentence.words.length;
  if (!n) return null;
  const { gap, x } = columns(size, n);
  const word = Math.round((px - x(0)) / gap);
  return word >= 0 && word < n ? { type: "pick", word } : null;
};

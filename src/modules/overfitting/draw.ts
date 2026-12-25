import { hex } from "@/lib/colors";
import { dot } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { MAX_DEGREE, predict, shapes, type Point } from "@/lib/ml/regression";
import { CLIP, health, type GardenEvent, type GardenState } from "./shared";

interface Size {
  w: number;
  h: number;
}

/** The curve gets the main area, with a row of degree buttons above it. */
function layout({ w, h }: Size) {
  const width = Math.min(w - 32, 860);
  const x = (w - width) / 2;
  const cell = width / MAX_DEGREE;
  const plotY = 74;
  return { x, width, cell, rowY: 26, rowH: 30, plotY, plotH: Math.max(60, h - plotY - 80) };
}

export const drawGarden: Draw2D<GardenState> = (g, size, state) => {
  const l = layout(size);
  const px = (x: number) => l.x + ((x + 1) / 2) * l.width;
  const py = (y: number) => l.plotY + (1 - (y + CLIP) / (2 * CLIP)) * l.plotH;
  const fit = state.beds[state.degree - 1].fit;
  const truth = shapes[state.shape].f;

  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = hex.muted;
  g.fillText("Degree (tap one)", l.x, l.rowY - 8);
  g.textAlign = "center";
  for (let d = 1; d <= MAX_DEGREE; d++) {
    const x = l.x + (d - 1) * l.cell;
    const on = d === state.degree;
    const best = state.showTest && d === state.best;
    g.fillStyle = on ? hex.amber : hex.raised;
    g.beginPath();
    g.roundRect(x + 2, l.rowY, l.cell - 4, l.rowH, 5);
    g.fill();
    if (best) {
      g.strokeStyle = "#4cc9b4";
      g.lineWidth = 2.5;
      g.stroke();
    }
    g.fillStyle = on ? "#221604" : hex.text;
    g.fillText(String(d), x + l.cell / 2, l.rowY + 20);
  }
  if (state.showTest) {
    g.fillStyle = "#4cc9b4";
    g.textAlign = "right";
    g.fillText(`Outlined: lowest test error (${state.best})`, l.x + l.width, l.rowY - 8);
  }

  g.fillStyle = "#0f1b20";
  g.fillRect(l.x, l.plotY, l.width, l.plotH);
  g.save();
  g.beginPath();
  g.rect(l.x, l.plotY, l.width, l.plotH);
  g.clip();
  const N = Math.round(l.width / 3);
  const at = (i: number) => (i / N) * 2 - 1;
  const inside = (y: number) => Math.min(Math.max(y, -CLIP * 3), CLIP * 3);
  // The ground under the curve, tinted by its distance from the truth.
  for (let i = 0; i < N; i++) {
    const x = at(i + 0.5);
    const y = predict(fit, x);
    const top = py(inside(y));
    g.fillStyle = `rgb(${health(Math.abs(y - truth(x))).join(" ")} / 0.34)`;
    const left = Math.round(px(at(i)));
    g.fillRect(left, top, Math.round(px(at(i + 1))) - left, l.plotY + l.plotH - top);
  }
  const line = (f: (x: number) => number, ink: string, width: number, dash: number[] = []) => {
    g.beginPath();
    for (let i = 0; i <= N; i++) g.lineTo(px(at(i)), py(inside(f(at(i)))));
    g.setLineDash(dash);
    g.strokeStyle = ink;
    g.lineWidth = width;
    g.lineJoin = "round";
    g.stroke();
    g.setLineDash([]);
  };
  for (const o of state.others) line((x) => predict(o, x), `${hex.violet}99`, 1.2);
  if (state.showTruth) line(truth, hex.text, 2, [7, 6]);
  const stem = (p: Point, ink: string) => {
    g.beginPath();
    g.moveTo(px(p.x), py(p.y));
    g.lineTo(px(p.x), py(inside(predict(fit, p.x))));
    g.strokeStyle = ink;
    g.lineWidth = 1.5;
    g.stroke();
  };
  if (state.showTest) state.data.test.forEach((p) => stem(p, `${hex.blue}aa`));
  state.data.train.forEach((p) => stem(p, `${hex.amber}bb`));
  line((x) => predict(fit, x), hex.amber, 3);
  if (state.showTest)
    for (const p of state.data.test) {
      const [x, y] = [px(p.x), py(p.y)];
      g.beginPath();
      g.moveTo(x, y - 6);
      g.lineTo(x + 6, y);
      g.lineTo(x, y + 6);
      g.lineTo(x - 6, y);
      g.closePath();
      g.fillStyle = hex.blue;
      g.fill();
      g.strokeStyle = hex.ink;
      g.lineWidth = 1.5;
      g.stroke();
    }
  for (const p of state.data.train) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      dot(g, px(p.x) + Math.cos(a) * 4.5, py(p.y) + Math.sin(a) * 4.5, 3.7, hex.amber);
    }
    dot(g, px(p.x), py(p.y), 3, "#5d3508");
  }
  g.restore();

  g.textAlign = "left";
  g.fillStyle = hex.muted;
  g.fillText(
    state.showTest ? "Flowers: training points. Diamonds: test points." : "Flowers: training points. Lines show each miss.",
    l.x,
    l.plotY + l.plotH + 18,
  );
};

export const tapGarden: Tap2D<GardenState, GardenEvent> = (x, y, size) => {
  const l = layout(size);
  const d = Math.floor((x - l.x) / l.cell) + 1;
  return y >= l.rowY - 8 && y <= l.rowY + l.rowH + 8 && d >= 1 && d <= MAX_DEGREE ? { type: "degree", degree: d } : null;
};

import { hex, rampCss } from "@/lib/colors";
import { dot } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { GRID } from "@/lib/ml/digits";
import { argmax } from "@/lib/ml/math";
import { strongestSignals } from "@/lib/ml/network";
import type { CathedralEvent, CathedralState } from "./model";

const GLOW = ["#24383f", hex.amber] as const;

function layout({ w, h }: { w: number; h: number }) {
  const top = 34;
  const height = Math.max(120, h - top - 62);
  const picture = Math.min(w * 0.26, height);
  const left = Math.max(12, w * 0.03);
  const columns = [left + picture, w * 0.46, w * 0.66, w * 0.83];
  const at = (layer: number, i: number): [number, number] => {
    if (layer === 0) {
      const cell = picture / GRID;
      return [left + (i % GRID) * cell + cell / 2, top + (height - picture) / 2 + Math.floor(i / GRID) * cell + cell / 2];
    }
    const n = [0, 32, 16, 10][layer];
    return [columns[layer], top + ((i + 0.5) / n) * height];
  };
  return { at, picture, height, top, left, radius: Math.min(height / 32 / 2 - 0.6, 7) };
}

export const drawCathedral: Draw2D<CathedralState> = (g, size, { net, pass, stage, selected }) => {
  const f = layout(size);
  const cell = f.picture / GRID;
  strongestSignals(net, pass, selected ? 1e9 : 60).forEach((list, l) => {
    if (stage <= l) return;
    const shown = selected
      ? list.filter((s) => (l === selected.layer - 1 && s.to === selected.index) || (l === selected.layer && s.from === selected.index)).slice(0, 60)
      : list;
    const peak = Math.max(...shown.map((s) => Math.abs(s.value)), 1e-6);
    for (const s of shown) {
      g.globalAlpha = 0.12 + 0.6 * (Math.abs(s.value) / peak);
      g.strokeStyle = s.value > 0 ? hex.amber : hex.blue;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(...f.at(l, s.from));
      g.lineTo(...f.at(l + 1, s.to));
      g.stroke();
    }
  });
  g.globalAlpha = 1;
  pass.activations[0].forEach((v, i) => {
    const [x, y] = f.at(0, i);
    g.fillStyle = rampCss(GLOW, v);
    g.fillRect(x - cell / 2 + 0.5, y - cell / 2 + 0.5, cell - 1, cell - 1);
  });
  g.textBaseline = "middle";
  const best = argmax(pass.activations[3]);
  for (let l = 1; l <= 3; l++) {
    const a = pass.activations[l];
    const top = l < 3 ? Math.max(...a, 1e-6) : 1;
    const r = l === 1 ? f.radius : Math.min(f.radius * 1.5, 9);
    a.forEach((v, i) => {
      const [x, y] = f.at(l, i);
      const on = selected?.layer === l && selected.index === i;
      dot(g, x, y, Math.max(r, 2), rampCss(GLOW, stage >= l ? v / top : 0), on ? hex.text : undefined);
      if (l === 3) {
        g.textAlign = "left";
        g.fillStyle = stage >= 3 && i === best ? hex.amber : hex.muted;
        g.fillText(stage >= 3 ? `${i}   ${(v * 100).toFixed(0)}%` : String(i), x + 16, y);
      }
    });
  }
  g.fillStyle = hex.muted;
  g.textAlign = "center";
  ["Picture", "32 neurons", "16 neurons", "Answer"].forEach((name, l) => {
    const x = l === 0 ? f.left + f.picture / 2 : f.at(l, 0)[0];
    g.fillText(name, x, 18);
  });
};

export const tapCathedral: Tap2D<CathedralState, CathedralEvent> = (x, y, size, state) => {
  const f = layout(size);
  for (let layer = 1; layer <= 3; layer++)
    for (let index = 0; index < state.pass.activations[layer].length; index++) {
      const [nx, ny] = f.at(layer, index);
      if (Math.abs(nx - x) < 16 && Math.abs(ny - y) < f.height / state.pass.activations[layer].length / 2)
        return { type: "select", at: { layer, index } };
    }
  return { type: "select", at: null };
};

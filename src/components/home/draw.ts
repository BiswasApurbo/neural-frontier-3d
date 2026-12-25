import { modules } from "@/content/modules";
import { heightStops, hex, rampCss } from "@/lib/colors";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { landHeight } from "./land";
import type { HomeEvent, HomeState } from "./scene";

function frame({ w, h }: { w: number; h: number }) {
  const s = Math.min(w / 28, h / 17);
  return { s, x: (x: number) => w / 2 + x * s, y: (z: number) => h / 2 + z * s };
}

let backdrop: { key: string; canvas: HTMLCanvasElement } | null = null;

/** The map as a flat chart, tinted by height with the same land as the 3D scene. */
export const drawHome: Draw2D<HomeState> = (g, size, state) => {
  const f = frame(size);
  const key = `${size.w}x${size.h}`;
  if (backdrop?.key !== key) {
    const canvas = document.createElement("canvas");
    const step = 4;
    canvas.width = Math.ceil(size.w / step);
    canvas.height = Math.ceil(size.h / step);
    const c = canvas.getContext("2d")!;
    for (let j = 0; j < canvas.height; j++)
      for (let i = 0; i < canvas.width; i++) {
        const y = landHeight((i * step - size.w / 2) / f.s, (j * step - size.h / 2) / f.s);
        c.fillStyle = y < 0 ? "#0f2a32" : rampCss(heightStops, Math.floor((y / 1.8) * 9) / 9);
        c.fillRect(i, j, 1, 1);
      }
    backdrop = { key, canvas };
  }
  g.imageSmoothingEnabled = true;
  g.drawImage(backdrop.canvas, 0, 0, size.w, size.h);
  g.strokeStyle = hex.amber;
  g.lineWidth = 1.5;
  g.beginPath();
  modules.forEach((m, i) => g[i ? "lineTo" : "moveTo"](f.x(m.at[0]), f.y(m.at[1])));
  g.stroke();
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const m of modules) {
    const x = f.x(m.at[0]);
    const y = f.y(m.at[1]);
    g.fillStyle = (state.done[m.slug] ?? 0) >= 0.999 ? hex.teal : hex.amber;
    g.beginPath();
    g.arc(x, y, state.highlight === m.slug ? 18 : 14, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#221604";
    g.fillText(String(m.number), x, y + 1);
  }
};

export const tapHome: Tap2D<HomeState, HomeEvent> = (x, y, size) => {
  const f = frame(size);
  const m = modules.find((p) => Math.hypot(f.x(p.at[0]) - x, f.y(p.at[1]) - y) < 26);
  return m ? { type: "open", slug: m.slug } : null;
};

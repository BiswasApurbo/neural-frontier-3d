import { hex } from "@/lib/colors";
import { dot, strokePath } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { currentWeights } from "@/lib/ml/federated";
import { MAP_REACH, islandSign, kindColor, modelMap, percent, ringPlaces, shares, type ArchipelagoEvent, type ArchipelagoState } from "./shared";

function layout(size: { w: number; h: number }, n: number) {
  const h = size.h - 56;
  const cx = size.w / 2;
  const cy = h / 2 + 16;
  const guess = Math.min(size.w / (n > 6 ? 7.4 : 6.2), h / (n > 6 ? 7.2 : 6));
  const a = size.w / 2 - guess - 10;
  const b = h / 2 - guess - 10;
  const places = ringPlaces(n, Math.min(a, b * 2.2), b).map((p) => ({ x: cx + p.x, y: cy + p.y }));
  const gap = Math.min(...places.map((p, i) => Math.hypot(p.x - places[(i + 1) % n].x, p.y - places[(i + 1) % n].y)));
  return { cx, cy, places, r: Math.max(12, Math.min(guess, gap * 0.42)), home: Math.max(16, Math.min(guess * 1.05, b * 0.62)) };
}

function mark(g: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number) {
  g.beginPath();
  if (kind === 0) g.arc(x, y, r, 0, Math.PI * 2);
  else if (kind === 1) g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else if (kind === 2) {
    g.moveTo(x, y - r * 1.15);
    g.lineTo(x + r * 1.1, y + r * 0.85);
    g.lineTo(x - r * 1.1, y + r * 0.85);
  } else {
    g.moveTo(x, y - r * 1.35);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r * 1.35);
    g.lineTo(x - r, y);
  }
  g.closePath();
  g.fillStyle = kindColor[kind];
  g.fill();
  g.strokeStyle = "rgba(11,20,24,0.65)";
  g.lineWidth = 0.8;
  g.stroke();
}

function ground(g: CanvasRenderingContext2D, picture: HTMLCanvasElement, x: number, y: number, r: number, ring: string, width: number) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.clip();
  const s = r * MAP_REACH;
  g.drawImage(picture, x - s, y - s, s * 2, s * 2);
  g.restore();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.strokeStyle = ring;
  g.lineWidth = width;
  g.stroke();
}

function sign(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, ink: string = hex.text) {
  const half = g.measureText(text).width / 2 + 5;
  const at = Math.min(Math.max(x, half + 2), w - half - 2);
  g.fillStyle = "rgba(11,20,24,0.82)";
  g.fillRect(at - half, y - 9, half * 2, 18);
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, at, y);
}

export const drawArchipelago: Draw2D<ArchipelagoState> = (g, size, { fed, selected }) => {
  const n = fed.islands.length;
  const { cx, cy, places, r, home } = layout(size, n);
  const share = shares(fed);
  const small = size.w < 520;
  if (small) g.font = g.font.replace("13px", "11px");

  places.forEach((p, i) => {
    const m = fed.models[i];
    const len = Math.hypot(p.x - cx, p.y - cy);
    const [ux, uy] = [(p.x - cx) / len, (p.y - cy) / len];
    const near = [cx + ux * (home + 6), cy + uy * (home + 6)] as const;
    const far = [p.x - ux * (r + 6), p.y - uy * (r + 6)] as const;
    const up = fed.phase === "uploaded" || fed.phase === "averaged";
    const moving = m && (fed.phase === "sent" || up);
    const lost = m?.delivered === false;
    g.setLineDash(lost || !moving ? [4, 5] : []);
    strokePath(g, [near, far], lost ? hex.coral : moving ? hex.amber : hex.line, moving && up && !lost ? Math.min(2 + share[i] * n * 1.6, 7) : 2);
    g.setLineDash([]);
    if (!moving) return;
    if (lost) {
      const [mx, my] = [(near[0] + far[0]) / 2, (near[1] + far[1]) / 2];
      strokePath(g, [[mx - 6, my - 6], [mx + 6, my + 6]], hex.coral, 3);
      strokePath(g, [[mx + 6, my - 6], [mx - 6, my + 6]], hex.coral, 3);
      return;
    }
    const [tip, s] = up ? [near, 1] : [far, -1];
    g.beginPath();
    g.moveTo(tip[0], tip[1]);
    g.lineTo(tip[0] + s * ux * 14 - uy * 8, tip[1] + s * uy * 14 + ux * 8);
    g.lineTo(tip[0] + s * ux * 14 + uy * 8, tip[1] + s * uy * 14 - ux * 8);
    g.fillStyle = hex.amber;
    g.fill();
  });

  ground(g, modelMap(fed.global), cx, cy, home, selected < 0 ? hex.amber : hex.text, selected < 0 ? 4 : 2);
  sign(g, "Shared model", cx, cy - 9, size.w, "#ffd27d");
  sign(g, `${percent(fed.history[fed.history.length - 1].accuracy)} right`, cx, cy + 9, size.w);

  places.forEach((p, i) => {
    ground(g, modelMap(currentWeights(fed, i) ?? fed.global), p.x, p.y, r, selected === i ? hex.amber : hex.lineStrong, selected === i ? 4 : 1.5);
    const dotSize = Math.max(1.8, r / 26);
    for (const s of fed.islands[i]) mark(g, s.label, p.x + s.x * r, p.y - s.y * r, dotSize);
    const { text, bad } = islandSign(fed, i);
    sign(g, small && n > 5 ? text.replace("Island ", "") : text, p.x, p.y - r - 8, size.w, bad ? "#ff8d78" : hex.text);
  });
  if (selected < 0) dot(g, cx, cy + home, 4, hex.amber);
};

export const tapArchipelago: Tap2D<ArchipelagoState, ArchipelagoEvent> = (x, y, size, { fed }) => {
  const { cx, cy, places, r, home } = layout(size, fed.islands.length);
  const island = places.findIndex((p) => Math.hypot(p.x - x, p.y - y) <= r);
  if (island >= 0) return { type: "select", island };
  return Math.hypot(x - cx, y - cy) <= home ? { type: "select", island: -1 } : null;
};

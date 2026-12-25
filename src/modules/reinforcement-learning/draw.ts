import { hex } from "@/lib/colors";
import { strokePath } from "@/lib/draw2d";
import type { Draw2D, Tap2D } from "@/lib/engine/types";
import { REWARD } from "@/lib/ml/qlearning";
import { arrowAt, tileValue, valueRgb, type MazeEvent, type MazeState } from "./world";

function layout(size: { w: number; h: number }, { columns, rows }: MazeState["maze"]) {
  const cell = Math.max(8, Math.min((size.w - 24) / columns, (size.h - 72) / rows));
  return { cell, x: (size.w - cell * columns) / 2, y: Math.max(8, (size.h - 60 - cell * rows) / 2) };
}

export const drawMaze: Draw2D<MazeState> = (g, size, state) => {
  const { maze } = state;
  const { cell: s, x: left, y: top } = layout(size, maze);
  const at = (c: number) => [left + ((c % maze.columns) + 0.5) * s, top + (Math.floor(c / maze.columns) + 0.5) * s] as const;
  const font = g.font.replace(/^[\d.]+px/, "");
  g.textAlign = "center";
  g.textBaseline = "middle";

  const gem = (x: number, y: number, r: number, text: string) => {
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r * 0.75, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r * 0.75, y);
    g.closePath();
    g.fillStyle = "#4cd9c4";
    g.fill();
    g.font = `700 ${s * 0.25}px${font}`;
    g.fillStyle = "#8ff0df";
    g.fillText(text, x, y + s * 0.36);
  };

  maze.cells.forEach((kind, c) => {
    const [x, y] = at(c);
    const v = tileValue(state, c);
    g.fillStyle = kind === "wall" ? "#5b747b" : kind === "trap" ? "#4a2422" : `rgb(${valueRgb(v).join(" ")})`;
    g.fillRect(x - s / 2 + 1, y - s / 2 + 1, s - 2, s - 2);
    if (kind === "trap") {
      g.fillStyle = hex.coral;
      for (const [dx, dy] of [[-0.22, 0.02], [0.22, 0.02], [0, -0.26]]) {
        g.beginPath();
        g.moveTo(x + dx * s, y + (dy - 0.16) * s);
        g.lineTo(x + (dx + 0.13) * s, y + (dy + 0.14) * s);
        g.lineTo(x + (dx - 0.13) * s, y + (dy + 0.14) * s);
        g.fill();
      }
      g.font = `700 ${s * 0.22}px${font}`;
      g.fillStyle = "#ffab9b";
      g.fillText(`−${-REWARD.trap}`, x, y + s * 0.37);
    }
    if (kind === "goal") gem(x, y - s * 0.13, s * 0.28, `+${REWARD.goal}`);
    if (kind === "small") gem(x, y - s * 0.08, s * 0.18, `+${REWARD.small}`);
    const a = arrowAt(state, c);
    if (a !== null) {
      g.save();
      g.translate(x, y - s * 0.06);
      g.rotate((a * Math.PI) / 2);
      g.beginPath();
      g.moveTo(0, -s * 0.22);
      g.lineTo(s * 0.15, 0);
      g.lineTo(s * 0.05, 0);
      g.lineTo(s * 0.05, s * 0.18);
      g.lineTo(-s * 0.05, s * 0.18);
      g.lineTo(-s * 0.05, 0);
      g.lineTo(-s * 0.15, 0);
      g.fillStyle = "rgba(226,238,234,0.8)";
      g.fill();
      g.restore();
    }
    // The learned value itself, where there is room to read it.
    if (kind === "floor" && s >= 38 && Math.abs(v) >= 0.05) {
      g.font = `500 ${Math.min(s * 0.21, 13)}px${font}`;
      g.fillStyle = hex.text;
      g.fillText(v.toFixed(1).replace("-", "−"), x, y + s * 0.36);
    }
  });

  const [sx, sy] = at(maze.start);
  g.font = `600 ${s * 0.2}px${font}`;
  g.fillStyle = hex.text;
  g.fillText("Start", sx, sy - s * 0.36);
  strokePath(g, state.path.map(at), hex.amber, Math.max(2, s * 0.06));

  const [ex, ey] = at(state.at);
  g.beginPath();
  g.arc(ex, ey, s * 0.26, 0, Math.PI * 2);
  g.fillStyle = hex.amber;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = state.testing ? "#a9cdf9" : hex.ink;
  g.stroke();
  // A hat, seen from above.
  g.beginPath();
  g.arc(ex, ey, s * 0.12, 0, Math.PI * 2);
  g.fillStyle = "#8a5a1c";
  g.fill();

  if (state.cursor !== null) {
    const [x, y] = at(state.cursor);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    g.strokeRect(x - s / 2 + 1.5, y - s / 2 + 1.5, s - 3, s - 3);
  }

  g.font = `13px${font}`;
  g.fillStyle = hex.muted;
  g.textBaseline = "alphabetic";
  const narrow = size.w < 520;
  g.textAlign = narrow ? "right" : "center";
  g.fillText(
    narrow ? "Amber line: best known route" : "Amber line: best known route.  Greener tile: worth more.  Redder tile: worth less.",
    narrow ? size.w - 12 : size.w / 2,
    top + s * maze.rows + 20,
    narrow ? size.w - 110 : size.w - 24,
  );
};

export const tapMaze: Tap2D<MazeState, MazeEvent> = (px, py, size, state) => {
  const { cell, x, y } = layout(size, state.maze);
  const [i, j] = [Math.floor((px - x) / cell), Math.floor((py - y) / cell)];
  return i >= 0 && j >= 0 && i < state.maze.columns && j < state.maze.rows ? { type: "tile", cell: j * state.maze.columns + i } : null;
};

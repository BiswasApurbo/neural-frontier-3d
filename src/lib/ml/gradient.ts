/** Gradient descent on two-parameter loss landscapes, with optional momentum. */

export type Vec2 = readonly [number, number];
export type LandscapeId = "bowl" | "ravine" | "valleys" | "saddle";

export interface Landscape {
  name: string;
  about: string;
  loss: (w: Vec2) => number;
  /** The exact slope in each direction, worked out by hand from the loss. */
  gradient: (w: Vec2) => Vec2;
  start: Vec2;
  minima: readonly Vec2[];
}

/** The parameters live in a square from -RANGE to +RANGE. */
export const RANGE = 3;

// "Two valleys": a deep dip and a shallower one, inside a wide bowl.
const dips = [
  { a: 2.6, x: 1.3, y: 0.9, s: 0.9 },
  { a: 1.5, x: -1.4, y: -0.9, s: 0.75 },
];

export const landscapes: Record<LandscapeId, Landscape> = {
  bowl: {
    name: "Round bowl",
    about: "One lowest point and an even slope all around. The easiest case.",
    loss: ([x, y]) => 0.5 * (x * x + y * y),
    gradient: ([x, y]) => [x, y],
    start: [-2.4, 1.8],
    minima: [[0, 0]],
  },
  ravine: {
    name: "Narrow ravine",
    about: "Steep across, almost flat along. Plain steps zigzag between the walls.",
    loss: ([x, y]) => 0.5 * (0.1 * x * x + 2 * y * y),
    gradient: ([x, y]) => [0.1 * x, 2 * y],
    start: [-2.7, 1.3],
    minima: [[0, 0]],
  },
  valleys: {
    name: "Two valleys",
    about: "A deep valley and a shallower one. Where you start decides where you end.",
    loss: ([x, y]) =>
      2.8 +
      0.12 * (x * x + y * y) -
      dips.reduce((s, d) => s + d.a * Math.exp(-((x - d.x) ** 2 + (y - d.y) ** 2) / (2 * d.s * d.s)), 0),
    gradient: ([x, y]) => {
      let gx = 0.24 * x;
      let gy = 0.24 * y;
      for (const d of dips) {
        const e = (d.a * Math.exp(-((x - d.x) ** 2 + (y - d.y) ** 2) / (2 * d.s * d.s))) / (d.s * d.s);
        gx += e * (x - d.x);
        gy += e * (y - d.y);
      }
      return [gx, gy];
    },
    start: [-2.5, -2],
    minima: [
      [1.2084, 0.8367],
      [-1.2745, -0.8191],
    ],
  },
  saddle: {
    name: "Mountain pass",
    about: "Downhill one way, uphill the other. Right on the pass the slope is zero, yet it is not the bottom.",
    // A double well along y with a bowl along x: a saddle at the origin.
    loss: ([x, y]) => 0.35 * x * x + 0.06 * y ** 4 - 0.4 * y * y + 0.7,
    gradient: ([x, y]) => [0.7 * x, 0.24 * y ** 3 - 0.8 * y],
    start: [-2.6, 0.02],
    minima: [
      [0, Math.sqrt(0.8 / 0.24)],
      [0, -Math.sqrt(0.8 / 0.24)],
    ],
  },
};

export interface OptimiserConfig {
  learningRate: number;
  /** 0 is plain gradient descent. 0.9 keeps 90% of the previous velocity. */
  momentum: number;
}

export type RunStatus = "ready" | "moving" | "settled" | "diverged";

export interface Run {
  w: Vec2;
  velocity: Vec2;
  gradient: Vec2;
  loss: number;
  steps: number;
  status: RunStatus;
  path: readonly Vec2[];
  losses: readonly number[];
}

/** Past this distance the ball has left the landscape for good. */
const LOST = RANGE * 4;
const MAX_HISTORY = 2000;

export function startRun(land: Landscape, w: Vec2 = land.start): Run {
  const loss = land.loss(w);
  return { w, velocity: [0, 0], gradient: land.gradient(w), loss, steps: 0, status: "ready", path: [w], losses: [loss] };
}

/**
 * One update:  velocity = momentum * velocity - learningRate * slope
 *              w        = w + velocity
 */
export function descend(land: Landscape, run: Run, cfg: OptimiserConfig): Run {
  if (run.status === "settled" || run.status === "diverged") return run;
  const g = land.gradient(run.w);
  const velocity: Vec2 = [
    cfg.momentum * run.velocity[0] - cfg.learningRate * g[0],
    cfg.momentum * run.velocity[1] - cfg.learningRate * g[1],
  ];
  const w: Vec2 = [run.w[0] + velocity[0], run.w[1] + velocity[1]];
  const loss = land.loss(w);
  const gradient = land.gradient(w);
  const lost = !Number.isFinite(loss) || Math.hypot(...w) > LOST;
  const still = Math.hypot(...gradient) < 1e-3 && Math.hypot(...velocity) < 1e-3;
  return {
    w,
    velocity,
    gradient,
    loss,
    steps: run.steps + 1,
    status: lost ? "diverged" : still ? "settled" : "moving",
    path: [...run.path, w].slice(-MAX_HISTORY),
    losses: [...run.losses, loss].slice(-MAX_HISTORY),
  };
}

export function descendMany(land: Landscape, run: Run, cfg: OptimiserConfig, steps: number): Run {
  let r = run;
  for (let i = 0; i < steps; i++) r = descend(land, r, cfg);
  return r;
}

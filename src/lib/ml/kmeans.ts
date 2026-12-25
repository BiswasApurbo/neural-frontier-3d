/**
 * K-means (Lloyd's algorithm), split into its two halves so each can be watched:
 *   assign: every point joins its nearest centroid
 *   move:   every centroid goes to the mean of its members
 *
 * Empty groups: a centroid that has no members when it is time to move jumps
 * onto the point that is furthest from its own centroid. That point then joins
 * it, so inertia still never goes up. If every point already sits exactly on a
 * centroid (more centroids than distinct points), the spare one stays put.
 */
import { createRng, type Rng } from "./rng";

export interface Point {
  readonly x: number;
  readonly y: number;
}
export type Start = "random" | "plusplus";
export type Phase = "assign" | "move";
export const MAX_K = 6;
/** Label of a point that has not joined a group yet. */
export const NONE = -1;

export interface KMeans {
  centroids: readonly Point[];
  /** Group of each point, or NONE. */
  labels: readonly number[];
  /** What the next step will do. */
  phase: Phase;
  steps: number;
  /** Sum of squared distances from each point to its centroid. Null before the first assignment. */
  inertia: number | null;
  /** Inertia after every step. */
  history: readonly number[];
  /** Everywhere each centroid has been. */
  trails: readonly (readonly Point[])[];
  /** Points that changed group in the last assignment. */
  changed: number;
  /** Centroids that were empty and jumped in the last move. */
  rescued: readonly number[];
  done: boolean;
}

export const distance2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** Index of the closest centroid. A tie goes to the lower index. */
export function nearest(p: Point, centroids: readonly Point[]): number {
  let best = 0;
  for (let i = 1; i < centroids.length; i++)
    if (distance2(p, centroids[i]) < distance2(p, centroids[best])) best = i;
  return best;
}

export const assign = (points: readonly Point[], centroids: readonly Point[]) =>
  points.map((p) => nearest(p, centroids));

export function inertiaOf(points: readonly Point[], centroids: readonly Point[], labels: readonly number[]): number {
  return points.reduce((s, p, i) => s + (labels[i] === NONE ? 0 : distance2(p, centroids[labels[i]])), 0);
}

export function moveCentroids(
  points: readonly Point[],
  centroids: readonly Point[],
  labels: readonly number[],
): { centroids: Point[]; rescued: number[] } {
  const sums = centroids.map(() => ({ x: 0, y: 0, n: 0 }));
  points.forEach((p, i) => {
    const s = sums[labels[i]];
    if (!s) return;
    s.x += p.x;
    s.y += p.y;
    s.n++;
  });
  const next = sums.map((s, c) => (s.n ? { x: s.x / s.n, y: s.y / s.n } : centroids[c]));
  const rescued: number[] = [];
  sums.forEach((s, c) => {
    if (s.n) return;
    let far = -1;
    let most = 1e-18;
    points.forEach((p, i) => {
      // Measured to every centroid, so two empty ones never pick the same spot.
      const d = distance2(p, next[nearest(p, next)]);
      if (labels[i] !== NONE && d > most) {
        most = d;
        far = i;
      }
    });
    if (far < 0) return;
    next[c] = { x: points[far].x, y: points[far].y };
    rescued.push(c);
  });
  return { centroids: next, rescued };
}

/** Picks k starting centroids from the points. */
export function chooseStart(points: readonly Point[], k: number, start: Start, rng: Rng): Point[] {
  if (!points.length) return Array.from({ length: k }, () => ({ x: rng.range(-0.8, 0.8), y: rng.range(-0.8, 0.8) }));
  if (start === "random") {
    const order = rng.shuffle(points);
    return Array.from({ length: k }, (_, i) => order[i % order.length]);
  }
  // k-means++: each next centroid is a random point, but far points are more
  // likely, in proportion to their squared distance from the chosen ones.
  const chosen = [points[rng.int(points.length)]];
  while (chosen.length < k) {
    const weights = points.map((p) => distance2(p, chosen[nearest(p, chosen)]));
    const total = weights.reduce((a, b) => a + b, 0);
    let ticket = rng.next() * total;
    let pick = -1;
    for (let i = 0; i < points.length && total > 0; i++) {
      if (weights[i] <= 0) continue;
      pick = i;
      ticket -= weights[i];
      if (ticket < 0) break;
    }
    chosen.push(points[pick < 0 ? rng.int(points.length) : pick]);
  }
  return chosen;
}

export function begin(points: readonly Point[], centroids: readonly Point[]): KMeans {
  return {
    centroids,
    labels: points.map(() => NONE),
    phase: "assign",
    steps: 0,
    inertia: null,
    history: [],
    trails: centroids.map((c) => [c]),
    changed: 0,
    rescued: [],
    done: false,
  };
}

export const start = (points: readonly Point[], k: number, how: Start, seed: number) =>
  begin(points, chooseStart(points, k, how, createRng(seed * 7919 + 13)));

export function step(points: readonly Point[], s: KMeans): KMeans {
  if (s.done || !points.length) return s;
  if (s.phase === "assign") {
    const labels = assign(points, s.centroids);
    const changed = labels.filter((l, i) => l !== s.labels[i]).length;
    // Nobody moved: the means would come out the same, so this is the end.
    if (!changed) return { ...s, steps: s.steps + 1, changed, rescued: [], done: true, history: [...s.history, s.inertia ?? 0] };
    const inertia = inertiaOf(points, s.centroids, labels);
    return { ...s, labels, changed, rescued: [], phase: "move", steps: s.steps + 1, inertia, history: [...s.history, inertia] };
  }
  const { centroids, rescued } = moveCentroids(points, s.centroids, s.labels);
  const inertia = inertiaOf(points, centroids, s.labels);
  return {
    ...s,
    centroids,
    rescued,
    phase: "assign",
    steps: s.steps + 1,
    inertia,
    history: [...s.history, inertia],
    trails: s.trails.map((t, i) => [...t, centroids[i]]),
  };
}

export function stepMany(points: readonly Point[], s: KMeans, n: number): KMeans {
  let r = s;
  for (let i = 0; i < n && !r.done; i++) r = step(points, r);
  return r;
}

export const solve = (points: readonly Point[], centroids: readonly Point[]) =>
  stepMany(points, begin(points, centroids), 400);

/**
 * The lowest inertia found for each k from 1 to MAX_K. Every k gets `tries`
 * k-means++ starts, plus the best answer for k - 1 with one centroid added, so
 * the curve can never go up.
 */
export function elbow(points: readonly Point[], tries = 30): number[] {
  const out: number[] = [];
  let before: readonly Point[] = [];
  for (let k = 1; k <= MAX_K; k++) {
    const starts = Array.from({ length: tries }, (_, i) => chooseStart(points, k, "plusplus", createRng(1000 * k + i)));
    if (before.length && points.length) {
      const far = points.reduce((a, b) =>
        distance2(b, before[nearest(b, before)]) > distance2(a, before[nearest(a, before)]) ? b : a,
      );
      starts.push([...before, far]);
    }
    const best = starts.map((c) => solve(points, c)).reduce((a, b) => ((b.inertia ?? 0) < (a.inertia ?? 0) ? b : a));
    before = best.centroids;
    out.push(best.inertia ?? 0);
  }
  return out;
}

/** Share of labelled points whose true kind is the most common one in their group. */
export function matchShare(labels: readonly number[], truth: readonly number[]): number {
  const counts = new Map<number, Map<number, number>>();
  let total = 0;
  labels.forEach((l, i) => {
    if (l === NONE || truth[i] === NONE) return;
    total++;
    const group = counts.get(l) ?? new Map<number, number>();
    group.set(truth[i], (group.get(truth[i]) ?? 0) + 1);
    counts.set(l, group);
  });
  let hits = 0;
  for (const g of counts.values()) hits += Math.max(...g.values());
  return total ? hits / total : 0;
}

export type DatasetId = "clear" | "uneven" | "moons" | "even";
export interface DatasetInfo {
  name: string;
  about: string;
  /** Number of real groups. */
  groups: number;
  make: (i: number, rng: Rng) => { at: [number, number]; kind: number };
}
const blob = (rng: Rng, x: number, y: number, sd: number): [number, number] => [rng.normal(x, sd), rng.normal(y, sd)];

export const datasets: Record<DatasetId, DatasetInfo> = {
  clear: {
    name: "Clear groups",
    about: "Four round groups with water between them. The easy case.",
    groups: 4,
    make: (i, rng) => {
      const kind = i % 4;
      const [x, y] = [[-0.62, -0.5], [0.56, -0.62], [-0.45, 0.58], [0.62, 0.42]][kind];
      return { at: blob(rng, x, y, 0.115), kind };
    },
  },
  uneven: {
    name: "Uneven groups",
    about: "One wide crowd and two small tight ones. K-means tends to cut the wide one.",
    groups: 3,
    make: (i, rng) => {
      const kind = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2][i % 10];
      const at = kind === 0 ? blob(rng, -0.28, 0, 0.3) : kind === 1 ? blob(rng, 0.68, -0.34, 0.05) : blob(rng, 0.68, 0.3, 0.05);
      return { at, kind };
    },
  },
  moons: {
    name: "Two moons",
    about: "Two curved groups that hook into each other. Nearest-middle grouping cannot follow a curve.",
    groups: 2,
    make: (i, rng) => {
      const kind = i % 2;
      const a = Math.PI * rng.next();
      const [x, y] = kind ? [0.28 - 0.56 * Math.cos(a), 0.2 - 0.62 * Math.sin(a)] : [-0.28 + 0.56 * Math.cos(a), -0.2 + 0.62 * Math.sin(a)];
      return { at: blob(rng, x, y, 0.05), kind };
    },
  },
  even: {
    name: "No groups",
    about: "Points scattered evenly. K-means still hands out groups, because it always does.",
    groups: 1,
    make: (_, rng) => ({ at: [rng.range(-0.9, 0.9), rng.range(-0.9, 0.9)], kind: 0 }),
  },
};

export interface Cloud {
  points: Point[];
  /** The real group of each point. The algorithm never sees this. */
  kinds: number[];
}

/** The map runs from -1 to 1 in both directions. */
export function makeCloud(id: DatasetId, count: number, seed: number): Cloud {
  const rng = createRng(seed * 6271 + 5);
  const made = Array.from({ length: count }, (_, i) => datasets[id].make(i, rng));
  const keep = (v: number) => Math.min(Math.max(v, -0.96), 0.96);
  return { points: made.map((m) => ({ x: keep(m.at[0]), y: keep(m.at[1]) })), kinds: made.map((m) => m.kind) };
}

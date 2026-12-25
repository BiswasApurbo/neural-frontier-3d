export interface ModuleMeta {
  slug: string;
  number: number;
  /** The place on the map. */
  place: string;
  /** The idea taught there, in its usual name. */
  concept: string;
  tagline: string;
  minutes: number;
  /** Number of lesson steps, used for the progress bar. */
  steps: number;
  /** Position on the home map: x runs west to east, z north to south. */
  at: [number, number];
}

export const modules: readonly ModuleMeta[] = [
  {
    slug: "gradient-descent",
    number: 1,
    place: "Gradient Descent Valley",
    concept: "Gradient descent",
    tagline: "Roll a ball downhill and see how a machine learns by taking small steps.",
    minutes: 8,
    steps: 6,
    at: [-9.2, 2.6],
  },
  {
    slug: "neural-network",
    number: 2,
    place: "Neural Network Cathedral",
    concept: "Neural networks",
    tagline: "Draw a digit and follow the signal through every layer to the answer.",
    minutes: 10,
    steps: 6,
    at: [-5.4, -2.6],
  },
  {
    slug: "federated-learning",
    number: 3,
    place: "Federated Archipelago",
    concept: "Federated learning",
    tagline: "Islands learn together without ever sending their data away.",
    minutes: 10,
    steps: 6,
    at: [-1.4, 4.4],
  },
  {
    slug: "attention",
    number: 4,
    place: "Attention Observatory",
    concept: "Attention",
    tagline: "Watch words decide which other words matter to them.",
    minutes: 9,
    steps: 6,
    at: [0.6, -3.8],
  },
  {
    slug: "overfitting",
    number: 5,
    place: "Overfitting Garden",
    concept: "Overfitting",
    tagline: "Grow a curve through your data, and find out when it has memorised too much.",
    minutes: 9,
    steps: 6,
    at: [3.4, 1.2],
  },
  {
    slug: "clustering",
    number: 6,
    place: "Clustering Islands",
    concept: "K-means clustering",
    tagline: "Lighthouses drift until every point has found its group.",
    minutes: 8,
    steps: 6,
    at: [6.2, 4.6],
  },
  {
    slug: "decision-boundary",
    number: 7,
    place: "Decision Boundary Terrain",
    concept: "Classifiers",
    tagline: "Plant two kinds of points and see where each model draws the line.",
    minutes: 10,
    steps: 6,
    at: [6.4, -2.4],
  },
  {
    slug: "reinforcement-learning",
    number: 8,
    place: "Reinforcement Maze World",
    concept: "Q-learning",
    tagline: "An explorer learns a maze from nothing but rewards and mistakes.",
    minutes: 10,
    steps: 6,
    at: [9.8, 1.4],
  },
];

export function moduleBySlug(slug: string): ModuleMeta {
  const m = modules.find((x) => x.slug === slug);
  if (!m) throw new Error(`Unknown module: ${slug}`);
  return m;
}

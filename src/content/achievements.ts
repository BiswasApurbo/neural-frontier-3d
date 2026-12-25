import type { AppState, ModuleProgress } from "@/lib/state/store";
import { modules } from "./modules";

export interface Achievement {
  id: string;
  name: string;
  /** Says how to earn it. */
  how: string;
  earned: (m: AppState["modules"]) => boolean;
}

const steps = (slug: string) => modules.find((m) => m.slug === slug)?.steps ?? Infinity;
const known = (m: AppState["modules"]) =>
  modules.flatMap(({ slug }): [string, ModuleProgress][] => (m[slug] ? [[slug, m[slug]]] : []));
const lessonDone = ([slug, p]: [string, ModuleProgress]) => p.steps.length >= steps(slug);
const perfect = ([, p]: [string, ModuleProgress]) => p.quizTotal > 0 && p.quizBest === p.quizTotal;

export const achievements: readonly Achievement[] = [
  { id: "first-task", name: "First footprint", how: "Complete one task in any lesson.", earned: (m) => known(m).some(([, p]) => p.goals.length > 0) },
  { id: "lesson", name: "Trail walked", how: "Read every step of one lesson.", earned: (m) => known(m).some(lessonDone) },
  { id: "diverge", name: "Controlled crash", how: "Make the ball fly off the map in the valley.", earned: (m) => !!m["gradient-descent"]?.goals.includes("diverge") },
  { id: "perfect", name: "Clear skies", how: "Answer every question of a quiz correctly.", earned: (m) => known(m).some(perfect) },
  { id: "again", name: "Second look", how: "Take the same quiz more than once.", earned: (m) => known(m).some(([, p]) => p.quizAttempts > 1) },
  { id: "tasks", name: "Hands on", how: "Complete 20 tasks across the map.", earned: (m) => known(m).reduce((n, [, p]) => n + p.goals.length, 0) >= 20 },
  { id: "explorer", name: "Every place on the map", how: "Visit all eight places.", earned: (m) => known(m).length === modules.length },
  { id: "all-lessons", name: "Cartographer", how: "Read every lesson to the end.", earned: (m) => known(m).filter(lessonDone).length === modules.length },
  { id: "all-perfect", name: "Frontier crossed", how: "Get a perfect score in all eight quizzes.", earned: (m) => known(m).filter(perfect).length === modules.length },
];

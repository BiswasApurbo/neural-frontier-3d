import type { Metadata } from "next";
import { ReinforcementLearning } from "@/modules/reinforcement-learning/ReinforcementLearning";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("reinforcement-learning");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <ReinforcementLearning />;
}

import type { Metadata } from "next";
import { DecisionBoundary } from "@/modules/decision-boundary/DecisionBoundary";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("decision-boundary");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <DecisionBoundary />;
}

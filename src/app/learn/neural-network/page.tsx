import type { Metadata } from "next";
import { NeuralNetwork } from "@/modules/neural-network/NeuralNetwork";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("neural-network");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <NeuralNetwork />;
}

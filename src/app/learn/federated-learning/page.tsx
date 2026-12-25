import type { Metadata } from "next";
import { FederatedLearning } from "@/modules/federated-learning/FederatedLearning";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("federated-learning");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <FederatedLearning />;
}

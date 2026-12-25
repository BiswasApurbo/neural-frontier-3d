import type { Metadata } from "next";
import { ClusteringIslands } from "@/modules/clustering/ClusteringIslands";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("clustering");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <ClusteringIslands />;
}

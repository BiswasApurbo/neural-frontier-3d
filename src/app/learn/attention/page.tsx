import type { Metadata } from "next";
import { Attention } from "@/modules/attention/Attention";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("attention");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <Attention />;
}

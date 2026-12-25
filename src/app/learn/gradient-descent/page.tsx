import type { Metadata } from "next";
import { GradientDescent } from "@/modules/gradient-descent/GradientDescent";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("gradient-descent");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <GradientDescent />;
}

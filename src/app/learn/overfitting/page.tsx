import type { Metadata } from "next";
import { OverfittingGarden } from "@/modules/overfitting/OverfittingGarden";
import { moduleBySlug } from "@/content/modules";

const m = moduleBySlug("overfitting");
export const metadata: Metadata = { title: m.place, description: m.tagline };

export default function Page() {
  return <OverfittingGarden />;
}

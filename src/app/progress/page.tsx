import type { Metadata } from "next";
import { ProgressView } from "@/components/ProgressView";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Your progress", description: "Lessons finished and best quiz scores." };

export default function Progress() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
        <h1 className="text-4xl font-bold">Your progress</h1>
        <ProgressView />
      </main>
    </>
  );
}

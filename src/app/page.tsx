import Link from "next/link";
import { HomeMap } from "@/components/home/HomeMap";
import { SiteHeader } from "@/components/SiteHeader";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <HomeMap />
        <section className="border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-8 md:grid-cols-2">
            <div>
              <h2 className="text-2xl font-semibold">Nothing here is staged</h2>
              <p className="mt-3 text-muted">
                The ball rolls because gradient descent moved it. The network reads your handwriting with weights it
                learned from real digits. Change a setting and the algorithm runs again, including when it fails.
              </p>
            </div>
            <div>
              <h2 className="text-2xl font-semibold">Using it in a class</h2>
              <p className="mt-3 text-muted">
                Every sandbox can be shared as a link that opens with the same settings, and random numbers are seeded,
                so everyone sees the same run. There are no accounts. Progress stays in the browser.{" "}
                <Link href="/glossary" className="text-text underline">
                  Open the glossary
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

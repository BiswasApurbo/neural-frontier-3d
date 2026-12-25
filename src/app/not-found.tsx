import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-20">
        <h1 className="text-4xl font-bold">This place is not on the map</h1>
        <p className="mt-4 text-lg text-muted">
          The address may be mistyped.{" "}
          <Link href="/" className="text-text underline">
            Back to the map
          </Link>
        </p>
      </main>
    </>
  );
}

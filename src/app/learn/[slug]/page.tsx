import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { modules } from "@/content/modules";

export const dynamicParams = false;
export const generateStaticParams = () => modules.map((m) => ({ slug: m.slug }));

/** Stands in for places whose own route does not exist yet. */
export default async function Page({ params }: PageProps<"/learn/[slug]">) {
  const { slug } = await params;
  const m = modules.find((x) => x.slug === slug);
  if (!m) notFound();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-4 py-20">
        <h1 className="text-4xl font-bold">{m.place} is still being built</h1>
        <p className="mt-4 text-lg text-muted">
          The rest of the map is open.{" "}
          <Link href="/" className="text-text underline">
            Back to the map
          </Link>
        </p>
      </main>
    </>
  );
}

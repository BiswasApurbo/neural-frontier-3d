import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { glossary } from "@/content/glossary";
import { moduleBySlug } from "@/content/modules";

export const metadata: Metadata = {
  title: "Glossary",
  description: "Machine-learning words in plain language, each linked to the place where you can see it happen.",
};

export default function Glossary() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
        <h1 className="text-4xl font-bold">Glossary</h1>
        <p className="mt-3 text-lg text-muted">Plain words for the terms you meet along the way.</p>
        <dl className="mt-8">
          {glossary.map((t) => (
            <div key={t.term} className="grid gap-1 border-t border-line py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
              <dt className="font-display text-lg font-semibold">{t.term}</dt>
              <dd>
                {t.meaning}{" "}
                <Link href={`/learn/${t.slug}`} className="whitespace-nowrap text-sm text-muted underline hover:text-text">
                  See it in {moduleBySlug(t.slug).place}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </main>
    </>
  );
}

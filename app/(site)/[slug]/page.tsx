import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LegalPageContent } from "@/components/legal-page-content";
import { SolutionPage } from "@/components/solutions/solution-page";
import { getLegalPage } from "@/lib/payload/get-legal-page";
import {
  getPracticeSolution,
  isKnownPracticeSolutionSlug,
} from "@/lib/payload/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/payload/practice-solution-defaults";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;

  const legalPage = await getLegalPage(slug);
  if (legalPage) {
    return {
      title: legalPage.seoTitle ?? legalPage.title,
      description: legalPage.seoDescription ?? undefined,
    };
  }

  if (!isKnownPracticeSolutionSlug(slug)) {
    return { title: "Page not found" };
  }

  const page = await getPracticeSolution(slug);
  if (!page) return { title: "Page not found" };

  return {
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? page.description,
  };
}

export default async function SlugRoute({ params }: PageProps) {
  const { slug } = await params;

  const legalPage = await getLegalPage(slug);
  if (legalPage) {
    return <LegalPageContent page={legalPage} />;
  }

  if (!defaultPracticeSolutionSlugs.includes(slug)) {
    notFound();
  }

  const page = await getPracticeSolution(slug);
  if (!page) notFound();

  return <SolutionPage page={page} />;
}

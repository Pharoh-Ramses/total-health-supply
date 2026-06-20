import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SolutionPage } from "@/components/solutions/solution-page";
import {
  getPracticeSolution,
  isKnownPracticeSolutionSlug,
} from "@/lib/sanity/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/sanity/practice-solution-defaults";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;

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

export default async function PracticeSolutionRoute({ params }: PageProps) {
  const { slug } = await params;

  if (!defaultPracticeSolutionSlugs.includes(slug)) {
    notFound();
  }

  const page = await getPracticeSolution(slug);
  if (!page) notFound();

  return <SolutionPage page={page} />;
}

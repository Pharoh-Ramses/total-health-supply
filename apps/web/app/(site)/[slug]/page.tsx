import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LegalPageContent } from "@/components/legal-page-content";
import { SolutionPage } from "@/components/solutions/solution-page";
import { getLegalPage } from "@/lib/content/get-legal-page";
import {
  getPracticeSolution,
  isKnownPracticeSolutionSlug,
} from "@/lib/content/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/content/practice-solution-defaults";
import { faqJsonLd, serializeJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";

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
    return buildPageMetadata({
      title: legalPage.seoTitle ?? legalPage.title,
      description: legalPage.seoDescription,
      path: `/${legalPage.slug}`,
    });
  }

  if (!isKnownPracticeSolutionSlug(slug)) {
    return buildPageMetadata({
      title: "Page not found",
      path: `/${slug}`,
      noIndex: true,
    });
  }

  const page = await getPracticeSolution(slug);
  if (!page) {
    return buildPageMetadata({
      title: "Page not found",
      path: `/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? page.description,
    path: `/${page.slug}`,
    image: page.heroImageUrl,
  });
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

  // Shared filtered list for FAQ JSON-LD and UI (drop empty/whitespace-only rows).
  const faqs = page.faqs
    .map((faq) => ({
      ...faq,
      question: faq.question.trim(),
      answer: faq.answer.trim(),
    }))
    .filter((faq) => faq.question.length > 0 && faq.answer.length > 0);

  return (
    <>
      {faqs.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(
              faqJsonLd(
                faqs.map(({ question, answer }) => ({ question, answer })),
              ),
            ),
          }}
        />
      )}
      <SolutionPage page={{ ...page, faqs }} />
    </>
  );
}

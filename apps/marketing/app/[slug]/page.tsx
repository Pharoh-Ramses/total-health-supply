import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { LegalPageContent } from "@/components/legal-page-content";
import { SolutionPage } from "@/components/solutions/solution-page";
import { getLegalPage } from "@/lib/content/get-legal-page";
import {
  getPracticeSolution,
  isKnownPracticeSolutionSlug,
} from "@/lib/content/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/content/practice-solution-defaults";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  jsonLdGraph,
  webPageJsonLd,
} from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { marketingRoutes } from "@/lib/routes";

export function generateStaticParams() {
  return marketingRoutes()
    .filter((route) => route.kind === "practice" || route.kind === "policy")
    .map((route) => ({ slug: route.path.slice(1) }));
}

export const dynamicParams = false;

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
    const legalPath = `/${legalPage.slug}`;
    const description =
      legalPage.seoDescription ??
      `${legalPage.title} for Total Health Supply customers.`;

    return (
      <>
        <JsonLdScript
          data={jsonLdGraph([
            webPageJsonLd({
              name: legalPage.title,
              description,
              path: legalPath,
            }),
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: legalPage.title, path: legalPath },
            ]),
          ])}
        />
        <div className="mx-auto w-full max-w-3xl px-6 pt-10">
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: legalPage.title },
            ]}
          />
        </div>
        <LegalPageContent page={legalPage} />
      </>
    );
  }

  if (!defaultPracticeSolutionSlugs.includes(slug)) {
    notFound();
  }

  const page = await getPracticeSolution(slug);
  if (!page) notFound();

  const faqs = page.faqs
    .map((faq) => ({
      ...faq,
      question: faq.question.trim(),
      answer: faq.answer.trim(),
    }))
    .filter((faq) => faq.question.length > 0 && faq.answer.length > 0);

  const solutionPath = `/${page.slug}`;
  const graphNodes = [
    webPageJsonLd({
      name: page.seoTitle ?? page.title,
      description: page.seoDescription ?? page.description,
      path: solutionPath,
    }),
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: page.title, path: solutionPath },
    ]),
  ];

  if (faqs.length > 0) {
    graphNodes.push(
      faqJsonLd(faqs.map(({ question, answer }) => ({ question, answer }))),
    );
  }

  return (
    <>
      <JsonLdScript data={jsonLdGraph(graphNodes)} />
      <div className="mx-auto w-full max-w-7xl px-6 pt-8">
        <Breadcrumbs
          items={[
            { name: "Home", href: "/" },
            { name: page.title },
          ]}
        />
      </div>
      <SolutionPage page={{ ...page, faqs }} />
    </>
  );
}

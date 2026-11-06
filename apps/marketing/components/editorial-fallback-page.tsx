import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { LegalPageContent } from "@/components/legal-page-content";
import { SolutionPage } from "@/components/solutions/solution-page";
import type { EditorialFallback } from "@/lib/content/editorial-fallback";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  jsonLdGraph,
  webPageJsonLd,
} from "@/lib/seo/json-ld";

export function EditorialFallbackPage({
  fallback,
}: {
  fallback: EditorialFallback;
}) {
  if (fallback.kind === "policy") {
    const legalPage = fallback.page;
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
            items={[{ name: "Home", href: "/" }, { name: legalPage.title }]}
          />
        </div>
        <LegalPageContent page={legalPage} />
      </>
    );
  }
  const page = fallback.page;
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
          items={[{ name: "Home", href: "/" }, { name: page.title }]}
        />
      </div>
      <SolutionPage page={{ ...page, faqs }} />
    </>
  );
}
